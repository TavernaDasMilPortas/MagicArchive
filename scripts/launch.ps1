param([switch]$Demo)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if($Demo){npm run demo}else{npm start}
