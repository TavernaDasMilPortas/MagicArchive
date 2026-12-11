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
if($occupied){
 Write-Warning "Port $targetPort is occupied. No new instance or automatic browser launch. Verify identity in the local Setup or Antigravity."
 if($OpenLegacyDashboard){Start-Process "http://127.0.0.1:$targetPort/"}
 exit 0
}
$node=(Get-Command node -ErrorAction Stop).Source
if($Port -gt 0){$env:MAGICARCHIVE_PORT=[string]$Port}
if($Demo){& $node 'apps/local-service/server.mjs' --demo}else{& $node 'apps/local-service/server.mjs'}
