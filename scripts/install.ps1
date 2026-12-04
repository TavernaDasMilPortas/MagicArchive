param([Parameter(Mandatory=$true)][string]$ProjectRoot,[int]$Port=47831,[switch]$MergeWorkspaceMcp,[switch]$InstallPlugin)
$ErrorActionPreference='Stop'
$root=(Resolve-Path $ProjectRoot).Path
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node=(Get-Command node -ErrorAction Stop).Source
$version=& $node -p 'process.versions.node'
if ([version]$version -lt [version]'22.13.0') {throw 'Node.js 22.13+ required'}
$data=Join-Path $env:LOCALAPPDATA 'MagicArchive'
New-Item -ItemType Directory -Force $data | Out-Null
$sha=[System.Security.Cryptography.SHA256]::Create()
$bytes=$sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToLowerInvariant()))
$id='project-'+([BitConverter]::ToString($bytes).Replace('-','').Substring(0,16).ToLowerInvariant())
$dir=Join-Path $data 'projects'
New-Item -ItemType Directory -Force $dir | Out-Null
$config=Join-Path $dir "$id.json"
$fragment=Join-Path $dir "$id.mcp.json"
$utf8=New-Object System.Text.UTF8Encoding($false)
$settings=if(Test-Path $config){[IO.File]::ReadAllText($config,$utf8) | ConvertFrom-Json}else{$null}
if (!$settings -or !$settings.token) {
 if(Test-Path $config){Copy-Item $config ($config+'.bak') -Force}
 $random=New-Object byte[] 32
 $rng=[System.Security.Cryptography.RandomNumberGenerator]::Create();$rng.GetBytes($random);$rng.Dispose()
 $token=[BitConverter]::ToString($random).Replace('-','').ToLowerInvariant()
 [IO.File]::WriteAllText($config,(@{projectId=$id;root=$root;data=$data;port=$Port;token=$token}|ConvertTo-Json -Depth 8),$utf8)
 try {
  $user=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls $config /inheritance:r /grant:r "${user}:(F)" | Out-Null
 } catch { }
}
if (!(Test-Path $fragment)) {
 [IO.File]::WriteAllText($fragment,(@{mcpServers=@{magicarchive=@{command=$node;args=@((Join-Path $repo 'packages/mcp-server/index.mjs'));env=@{MAGICARCHIVE_CONFIG=$config}}}}|ConvertTo-Json -Depth 8),$utf8)
}
try {
 $listener=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,$Port)
 $listener.Start(); $listener.Stop()
} catch {
 Write-Warning "Port $Port is currently occupied; another MagicArchive instance or process is listening. Do not kill foreign processes; pass -Port to choose another port if needed."
}
Write-Host "Project config: $config"
Write-Host "Review MCP fragment (no host settings changed): $fragment"
Write-Host "Start service from repo: set MAGICARCHIVE_PORT to $Port if using a custom port, then npm start"
Write-Host "For diagnostics set MAGICARCHIVE_CONFIG to the project config and run npm run check."

if ($MergeWorkspaceMcp) {
 $agents=Join-Path $root '.agents'
 if (!(Test-Path $agents)) {New-Item -ItemType Directory -Force $agents | Out-Null}
 $target=Join-Path $agents 'mcp_config.json'
 $existing=if(Test-Path $target){[IO.File]::ReadAllText($target,$utf8) | ConvertFrom-Json}else{[pscustomobject]@{}}
 if (!$existing.mcpServers) {$existing | Add-Member -NotePropertyName mcpServers -NotePropertyValue ([pscustomobject]@{}) -Force}
 $entry=([IO.File]::ReadAllText($fragment,$utf8) | ConvertFrom-Json).mcpServers.magicarchive
 if ($existing.mcpServers.PSObject.Properties.Name -contains 'magicarchive') {
  $current=$existing.mcpServers.magicarchive | ConvertTo-Json -Depth 20 -Compress
  if ($current -ne ($entry | ConvertTo-Json -Depth 20 -Compress)) {throw 'Existing magicarchive entry differs; inspect manually. No replacement performed.'}
 } else {
  if(Test-Path $target){Copy-Item $target ($target+'.magicarchive.bak') -Force}
  $existing.mcpServers | Add-Member -NotePropertyName magicarchive -NotePropertyValue $entry
  [IO.File]::WriteAllText($target,($existing|ConvertTo-Json -Depth 20),$utf8)
 }
 Write-Host "Workspace MCP: $target (inspect before committing; paths are machine-specific)."
}
if ($InstallPlugin) {
 $agy=(Get-Command agy -ErrorAction Stop).Source
 $plugin=Join-Path $repo 'plugins/antigravity'
 & $agy plugin validate --strict $plugin
 if($LASTEXITCODE -ne 0){throw 'Native plugin validation failed; no install attempted.'}
 & $agy plugin install $plugin
 if($LASTEXITCODE -ne 0){throw 'Native plugin install failed.'}
 & $agy plugin list
}
