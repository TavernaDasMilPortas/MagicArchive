param([string]$ProjectRoot='', [int]$Port=47841,[switch]$ConfirmDisposable,[switch]$PrepareOnly,[string]$ResumeReceipt='', [switch]$NoBrowser,[switch]$OpenLegacyDashboard,[switch]$RegisterAppMcp,[switch]$ReplaceVerifiedPilot,[switch]$TransferAcervo,[switch]$UpgradeAppMcp,[switch]$EnableWorkspaceAutostart,[switch]$AuthorizePersistentPlugin)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node=(Get-Command node -ErrorAction Stop).Source
if ([version](& $node -p 'process.versions.node') -lt [version]'22.13.0'){throw 'Node.js 22.13+ required'}
$ExplicitPort=$PSBoundParameters.ContainsKey('Port')
function Select-PilotPort([int]$RequestedPort,[bool]$AllowAlternative) {
 $flags=@()
 if($AllowAlternative){$flags+='--allow-alternative'}
 $raw=& $node (Join-Path $PSScriptRoot 'pilot-port.mjs') $RequestedPort @flags 2>&1
 if($LASTEXITCODE -ne 0){throw ($raw -join ' ')}
 $result=($raw -join "`n")|ConvertFrom-Json
 if($result.alternative){Write-Warning "Pilot port $RequestedPort unavailable ($($result.reason)); selected $($result.port). No foreign process stopped."}
 return [int]$result.port
}
$parent=Join-Path $env:LOCALAPPDATA 'MagicArchive-Pilots'
if ($ResumeReceipt) {
 if ($ProjectRoot) { throw 'Select either a new project or an existing receipt, not both' }
 $raw=& $node (Join-Path $PSScriptRoot 'pilot-resume.mjs') $ResumeReceipt
 if($LASTEXITCODE -ne 0){throw 'Resume validation failed; original data preserved'}
 $pilot=$raw|ConvertFrom-Json
 $Port=$pilot.port
} else {
if (!$ProjectRoot) {
 Add-Type -AssemblyName System.Windows.Forms
 $dialog=New-Object System.Windows.Forms.FolderBrowserDialog
 $dialog.Description='Select an isolated persistent TEST workspace (never the official production project)'
 if ($dialog.ShowDialog() -ne 'OK'){return}
 $ProjectRoot=$dialog.SelectedPath
}
if (!$ConfirmDisposable){
 Add-Type -AssemblyName System.Windows.Forms
 if([System.Windows.Forms.MessageBox]::Show('This will register and change MCP configuration in the selected isolated TEST workspace. Its archive may be retained across versions. Do not select your production project. Continue?','MagicArchive isolated pilot','YesNo') -ne 'Yes'){return}
}
# Reopening the same verified distribution resumes the selected workspace.
# Never silently create another pilot or switch to a receipt from another root.
$workspaceConfig=Join-Path $ProjectRoot '.agents/mcp_config.json'
$existingReceipt=$null
if(Test-Path -LiteralPath $workspaceConfig){
 $current=Get-Content -Raw -LiteralPath $workspaceConfig|ConvertFrom-Json
 $entry=$current.mcpServers.magicarchive
 if($entry -and $entry.args.Count -eq 1 -and $entry.args[0] -eq (Join-Path $repo 'packages/mcp-server/index.mjs') -and $entry.env.MAGICARCHIVE_CONFIG){
  $candidate=Join-Path (Split-Path (Split-Path $entry.env.MAGICARCHIVE_CONFIG -Parent) -Parent) 'pilot-receipt.json'
  $verified=& $node (Join-Path $PSScriptRoot 'pilot-resume.mjs') $candidate 2>&1
  if($LASTEXITCODE -ne 0){throw 'Existing current-package receipt failed verification; original pilot preserved'}
  $pilot=($verified -join "`n")|ConvertFrom-Json
  if($pilot.root -ne (Resolve-Path -LiteralPath $ProjectRoot).Path){throw 'Existing receipt belongs to another workspace'}
  $Port=$pilot.port
  $existingReceipt=$candidate
  Write-Host 'Verified existing pilot selected; resuming without replacement.'
 }
}
if(!$existingReceipt){
if(!$PrepareOnly){$Port=Select-PilotPort $Port (!$ExplicitPort)}
$parent=Join-Path $env:LOCALAPPDATA 'MagicArchive-Pilots'
New-Item -ItemType Directory -Force $parent | Out-Null
$workspaceConfig=Join-Path $ProjectRoot '.agents/mcp_config.json'
if((Test-Path -LiteralPath $workspaceConfig) -and !$ReplaceVerifiedPilot -and !$ConfirmDisposable){
 $existing=Get-Content -Raw -LiteralPath $workspaceConfig|ConvertFrom-Json
 if($existing.mcpServers.magicarchive){
  Add-Type -AssemblyName System.Windows.Forms
  $ReplaceVerifiedPilot=([System.Windows.Forms.MessageBox]::Show('Replace the verified previous pilot MCP entry? The old pilot database is preserved, a private config backup is created, and a NEW isolated pilot is prepared. Close the old service first. A lock whose owner is proven dead will be archived automatically; active or ambiguous owners still block replacement.','MagicArchive - Safe reinstall','YesNo') -eq 'Yes')
  if(!$ReplaceVerifiedPilot){return}
  $TransferAcervo=([System.Windows.Forms.MessageBox]::Show('Transfer the verified local archive into the new pilot? Close Antigravity and the old Core first. The original remains intact. Unsettled jobs, approvals or paired devices block transfer. Unknown data roots are reported, not silently migrated. Choose No to start an empty isolated pilot.','MagicArchive - Archive continuity','YesNo') -eq 'Yes')
 }
}
$replaceArgs=@()
if($ReplaceVerifiedPilot){$replaceArgs+= '--replace-verified-pilot'}
if($TransferAcervo){$replaceArgs+= '--transfer-acervo'}
$diagnosticFile=[IO.Path]::GetTempFileName()
try {
 $raw=& $node (Join-Path $PSScriptRoot 'pilot.mjs') $ProjectRoot $parent $Port --confirm-disposable @replaceArgs 2> $diagnosticFile
 if($LASTEXITCODE -ne 0){throw ('Pilot preparation failed: '+((Get-Content -LiteralPath $diagnosticFile) -join ' '))}
 $pilot=($raw -join "`n")|ConvertFrom-Json
} finally { Remove-Item -LiteralPath $diagnosticFile -Force -ErrorAction SilentlyContinue }
}
}
Write-Host "Pilot data: $($pilot.data)"
Write-Host "Pilot port: $Port"
Write-Host "Project configuration: $($pilot.config)"
Write-Host "Package commit: $($pilot.package.sourceCommit)"
if($pilot.previousPilot.orphanRecovery.archived){Write-Host "Dead owner lock archived; previous pilot database preserved."}
if($pilot.continuity){Write-Host "Local archive transfer report: $(Join-Path $pilot.data 'continuity-report.json') - inspect exclusions before use."}
if($PrepareOnly){return}
# Receipt and project configuration now bind the selected port. Reuse requires
# a fresh proof from the exact authorized Core, not PID or port alone.
$serviceStateRaw=& $node (Join-Path $PSScriptRoot 'pilot-service-state.mjs') (Join-Path $pilot.data 'pilot-receipt.json') --recover-dead-owner 2>&1
if($LASTEXITCODE -ne 0){throw ('Pilot service verification failed: '+($serviceStateRaw -join ' '))}
$serviceState=($serviceStateRaw -join "`n")|ConvertFrom-Json
$ready=$false
if($serviceState.mode -eq 'verified_reuse'){
 $tok=(Get-Content -Raw -LiteralPath (Join-Path $pilot.data 'token')).Trim()
 $ready=$true
 Write-Host 'Existing authorized Core verified and reused.'
}else{
$null=Select-PilotPort $Port $false
$env:MAGICARCHIVE_DATA=$pilot.data
$env:MAGICARCHIVE_PORT=[string]$Port
$env:MAGICARCHIVE_CONFIG=$pilot.config
$proc=Start-Process -FilePath $node -ArgumentList 'apps/local-service/server.mjs' -WorkingDirectory $repo -PassThru
$lock=Join-Path $pilot.data 'service.lock'
for($i=0;$i -lt 60;$i++){
 if($proc.HasExited){throw 'Pilot service exited; inspect its window. Data preserved.'}
 try{
  $owner=Get-Content -Raw -LiteralPath $lock|ConvertFrom-Json
  if($owner.pid -eq $proc.Id -and $owner.port -eq $Port){
   $proof=& $node (Join-Path $PSScriptRoot 'pilot-service-state.mjs') (Join-Path $pilot.data 'pilot-receipt.json') 2>$null
   if($LASTEXITCODE -ne 0){Start-Sleep -Milliseconds 250;continue}
   if(($proof|ConvertFrom-Json).mode -ne 'verified_reuse'){Start-Sleep -Milliseconds 250;continue}
   $tok=(Get-Content -Raw -LiteralPath (Join-Path $pilot.data 'token')).Trim()
   $status=Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/status" -Headers @{Authorization="Bearer $tok"} -TimeoutSec 2
   if(!$status.demo -and ($status.projects -contains $pilot.projectId)){
    $ready=$true
    break
   }
  }
 }catch{}
 Start-Sleep -Milliseconds 250
}
}
if(!$ready){throw 'Pilot did not confirm readiness. Data and process preserved; inspect the dedicated service console.'}
& $node (Join-Path $PSScriptRoot 'pilot-diagnose.mjs') $pilot.config
if($LASTEXITCODE -ne 0){throw 'MCP self-test failed. Service and data preserved; inspect diagnostic codes.'}
if(!$EnableWorkspaceAutostart -and !$NoBrowser -and !$ConfirmDisposable){
 Add-Type -AssemblyName System.Windows.Forms
 $EnableWorkspaceAutostart=([System.Windows.Forms.MessageBox]::Show('Allow this verified disposable workspace MCP to start its own local Core when needed? No other process will be terminated. This does not register a global binding.','MagicArchive - Local workspace activation','YesNo') -eq 'Yes')
}
if($EnableWorkspaceAutostart){
 & $node (Join-Path $PSScriptRoot 'pilot-workspace-autostart.mjs') enable (Join-Path $pilot.data 'pilot-receipt.json') --confirm-local
 if($LASTEXITCODE -ne 0){throw 'Workspace autostart authorization failed; pilot data preserved'}
}
if(!$AuthorizePersistentPlugin -and !$NoBrowser -and !$ConfirmDisposable){
 Add-Type -AssemblyName System.Windows.Forms
 $AuthorizePersistentPlugin=([System.Windows.Forms.MessageBox]::Show('Authorize this exact pilot persistently for the MagicArchive native plugin? The plugin remains pinned to this project, no token in chat. The workspace installer can configure the plugin automatically when the CLI is available.','MagicArchive - Persistent plugin','YesNo') -eq 'Yes')
}
if($AuthorizePersistentPlugin){
 & $node (Join-Path $PSScriptRoot 'pilot-app-mcp.mjs') authorize-persistent (Join-Path $pilot.data 'pilot-receipt.json') --confirm-app
 if($LASTEXITCODE -ne 0){throw 'Persistent plugin authorization failed; pilot data preserved'}
 $receipt=Join-Path $pilot.data 'pilot-receipt.json'
 $boundRoot=(Get-Content -Raw -LiteralPath $pilot.config|ConvertFrom-Json).root
 $agy=Get-Command agy -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
 $installNative=$false
 if(!$NoBrowser -and !$ConfirmDisposable){
  if($agy -and $agy.Source -match '\.exe$'){
   $installNative=([System.Windows.Forms.MessageBox]::Show('Install the verified native plugin in this workspace, automatically pinning its receipt? No global plugin changes.','MagicArchive - Workspace plugin','YesNo') -eq 'Yes')
  }else{Write-Warning 'Antigravity CLI agy.exe not found. Install the official CLI from https://antigravity.google/cli and resume this receipt, or configure the plugin manually.'}
 }
 if($installNative){
  $flags=@('--confirm-local')
  if(Test-Path -LiteralPath (Join-Path $boundRoot '.agents/plugins/magicarchive')){
   if([System.Windows.Forms.MessageBox]::Show('If the existing local MagicArchive plugin differs, replace it after strict validation and preserve a complete backup? Close Antigravity first.','MagicArchive - Plugin update','YesNo') -eq 'Yes'){$flags+='--replace-existing'}
  }
  $installed=& $node (Join-Path $PSScriptRoot 'pilot-install-plugin.mjs') $receipt $agy.Source @flags 2>&1
  if($LASTEXITCODE -eq 0){Write-Host ($installed -join "`n");Write-Host 'Workspace plugin configured. Reopen Antigravity and test the persistent MCP; host discovery is not yet verified.'}
  else{Write-Warning ('Plugin installation not completed; Core and previous files preserved: '+($installed -join ' '))}
 }else{
  Write-Host "In Antigravity plugin settings, set MAGICARCHIVE_INSTALL_ROOT to $repo"
  Write-Host "Set MAGICARCHIVE_PILOT_RECEIPT to $receipt"
 }
}
if (!$RegisterAppMcp -and !$NoBrowser -and !$ConfirmDisposable) {
 Add-Type -AssemblyName System.Windows.Forms
 $RegisterAppMcp=([System.Windows.Forms.MessageBox]::Show('Register the native Antigravity App MCP automatically? This adds an isolated pilot gateway to your global MCP config, preserving other servers. Project access requires a temporary capability.','MagicArchive - Antigravity App','YesNo') -eq 'Yes')
}
if($RegisterAppMcp){
 if(!$UpgradeAppMcp -and !$NoBrowser -and !$ConfirmDisposable -and (Test-Path -LiteralPath (Join-Path $parent 'app-mcp-install.json'))){
  Add-Type -AssemblyName System.Windows.Forms
  $UpgradeAppMcp=([System.Windows.Forms.MessageBox]::Show('Update a previously verified MagicArchive App gateway to this distribution if needed? Other servers and previous pilot databases will be preserved. Restart Antigravity after installation.','MagicArchive - App gateway update','YesNo') -eq 'Yes')
 }
 $upgradeArgs=@()
 if($UpgradeAppMcp){$upgradeArgs+='--upgrade-verified'}
 $registration=& $node (Join-Path $PSScriptRoot 'pilot-app-mcp.mjs') register --confirm-app @upgradeArgs 2>&1
 if($LASTEXITCODE -ne 0){throw ('App MCP registration failed; service and data preserved: '+($registration -join ' '))}
 $registered=($registration -join "`n")|ConvertFrom-Json
 $binding=& $node (Join-Path $PSScriptRoot 'pilot-app-mcp.mjs') issue (Join-Path $pilot.data 'pilot-receipt.json') --confirm-app
 if($LASTEXITCODE -ne 0){throw 'App MCP binding issuance failed; data preserved.'}
 $bound=$binding|ConvertFrom-Json
 Write-Host 'Native App gateway registered. Restart Antigravity, select this project, then use the prompt below. Host discovery is not yet confirmed.'
 if($registered.legacyEntryPresent){Write-Warning 'A separate global magicarchive entry exists. Disable/remove the OLD manually configured pilot entry in Customizations, preserving other servers. Use magicarchive-pilot.'}
 Write-Host "Private pilot prompt: $($bound.promptPath)"
 if(!$NoBrowser){Start-Process notepad.exe -ArgumentList ('"'+$bound.promptPath+'"')}
}
if($OpenLegacyDashboard -and !$NoBrowser){Start-Process "http://127.0.0.1:$Port/#$tok"}else{Write-Host "Abra o MagicArchive no Antigravity. O painel HTTP permanece contingencia explicita."}
Write-Host 'Pilot ready. Close the service console normally when finished. No global plugin installed; optional App MCP gateway is separate.'
