import {randomUUID,createHash} from 'node:crypto';
import {lstatSync,mkdtempSync,mkdirSync,writeFileSync,realpathSync} from 'node:fs';
import {join,isAbsolute,win32} from 'node:path';
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&apos;");
export function windowsSandboxProbeConfig(mappedFolder){
 if(typeof mappedFolder!=='string'||!win32.isAbsolute(mappedFolder)||! /^[A-Za-z]:\\/.test(mappedFolder)||/[%\x00-\x1f]/.test(mappedFolder))throw Error('Explicit local Windows path required');
 return '<Configuration>\n<vGPU>Disable</vGPU>\n<Networking>Disable</Networking>\n<AudioInput>Disable</AudioInput>\n<VideoInput>Disable</VideoInput>\n<ProtectedClient>Enable</ProtectedClient>\n<PrinterRedirection>Disable</PrinterRedirection>\n<ClipboardRedirection>Disable</ClipboardRedirection>\n<MemoryInMB>2048</MemoryInMB>\n<MappedFolders><MappedFolder><HostFolder>'+xml(mappedFolder)+'</HostFolder><SandboxFolder>C:\\MAProbe</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder></MappedFolders>\n<LogonCommand><Command>powershell.exe -NoProfile -NoExit -ExecutionPolicy Bypass -File C:\\MAProbe\\probe.ps1</Command></LogonCommand>\n</Configuration>\n';
}
export function prepareWindowsSandboxProbe({parent,confirm=false,platform=process.platform}={}){
 if(platform!=='win32'||confirm!==true||!parent||!isAbsolute(parent))throw Error('Explicit local Windows probe confirmation required');
 const st=lstatSync(parent);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Unsafe probe destination');
 const root=mkdtempSync(join(realpathSync.native(parent),'ma-wsb-probe-')),mapped=join(root,'input'),privateDir=join(root,'unmapped');
 mkdirSync(mapped);mkdirSync(privateDir);
 const nonce=randomUUID(),marker=join(privateDir,'canary.txt');
 writeFileSync(marker,nonce,{flag:'wx'});writeFileSync(join(mapped,'canary.txt'),nonce,{flag:'wx'});
 // Only a synthetic canary folder is mapped. Never include project, Core,
 // credentials, candidate code, or writable output. Guest result is visual.
 const ps=String.raw`$ErrorActionPreference='Stop'
$read=Get-Content -Raw -LiteralPath 'C:\MAProbe\canary.txt'
$wrote=$false
try{[IO.File]::WriteAllText('C:\MAProbe\write-probe.txt','synthetic');$wrote=$true}catch{}
$network=@(Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object {$_.Status -eq 'Up'}).Count
$private=Test-Path -LiteralPath 'HOST_MARKER'
[pscustomobject]@{probeNonce=$read;readOnlyWriteDenied=(-not $wrote);activeNetworkAdapters=$network;unmappedCanaryVisible=$private;status='guest_observation_only';candidateExecuted=$false}|ConvertTo-Json
Write-Host 'Close this Sandbox when finished. No candidate code was executed.'
`.replace('HOST_MARKER',()=>marker.replaceAll("'","''"));
 writeFileSync(join(mapped,'probe.ps1'),ps,{flag:'wx'});
 const config=windowsSandboxProbeConfig(mapped);
 const path=join(root,'isolation-probe.wsb');writeFileSync(path,config,{flag:'wx'});
 return {status:'prepared_not_executed',path,nonce,configHash:createHash('sha256').update(config).digest('hex'),candidateExecutionAuthorized:false,isolationVerified:false,limitations:['Synthetic read-only mapping; no guest output channel, timeout enforcement or candidate execution.','Human observation only; BL01 requires independent adversarial verification and resource controls.']};
}
