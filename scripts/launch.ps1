param([switch]$Demo,[int]$Port=0)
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
 Write-Warning "Port $targetPort is already in use. Opening browser to existing service or choose another port with -Port."
 Start-Process "http://127.0.0.1:$targetPort/"
 exit 0
}
$node=(Get-Command node -ErrorAction Stop).Source
if($Port -gt 0){$env:MAGICARCHIVE_PORT=[string]$Port}
if($Demo){& $node 'apps/local-service/server.mjs' --demo}else{& $node 'apps/local-service/server.mjs'}
