param([switch]$Demo,[int]$Port=0,[switch]$OpenLegacyDashboard)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $repo
$targetPort=if($Port -gt 0){$Port}elseif($env:MAGICARCHIVE_PORT){[int]$env:MAGICARCHIVE_PORT}elseif($Demo){47832}else{47831}
$occupied=$false
try{
 $listener=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,$targetPort)
 $listener.Start(); $listener.Stop()
}catch{
 $occupied=$true
}
$node=(Get-Command node -ErrorAction Stop).Source
if($occupied){
 Write-Warning "Port $targetPort is occupied. Opening via short-lived authenticated local session when requested."
 if($OpenLegacyDashboard){
  $dataDir=if($env:MAGICARCHIVE_DATA){$env:MAGICARCHIVE_DATA}elseif($Demo){Join-Path $env:LOCALAPPDATA 'MagicArchive-Demo'}else{Join-Path $env:LOCALAPPDATA 'MagicArchive'}
  & $node (Join-Path $repo 'scripts/open-authenticated-ui.mjs') --data $dataDir --port $targetPort --surface legacy-dashboard
 }
 exit 0
}
if($Port -gt 0){$env:MAGICARCHIVE_PORT=[string]$Port}
if($Demo){& $node 'apps/local-service/server.mjs' --demo}else{& $node 'apps/local-service/server.mjs'}
