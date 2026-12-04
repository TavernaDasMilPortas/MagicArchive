$ErrorActionPreference='Stop'
$old=$env:LOCALAPPDATA
$tmp=Join-Path ([IO.Path]::GetTempPath()) ('Magic Archive ç '+[guid]::NewGuid().ToString('N'))
try {
 New-Item -ItemType Directory -Force $tmp | Out-Null
 $env:LOCALAPPDATA=Join-Path $tmp 'app data'
 $root=Join-Path $tmp 'projeto teste'
 $agents=Join-Path $root '.agents'
 New-Item -ItemType Directory -Force $agents | Out-Null
 $target=Join-Path $agents 'mcp_config.json'
 $existing='{"mcpServers":{"other":{"command":"example","args":["preserve"]}}}'
 [IO.File]::WriteAllText($target,$existing)
 & "$PSScriptRoot/../scripts/install.ps1" -ProjectRoot $root -MergeWorkspaceMcp
 $first=Get-Content -Raw $target | ConvertFrom-Json
 if($first.mcpServers.other.command -ne 'example' -or !$first.mcpServers.magicarchive){throw 'Install did not preserve config'}
 $config=$first.mcpServers.magicarchive.env.MAGICARCHIVE_CONFIG
 $token=(Get-Content -Raw $config|ConvertFrom-Json).token
 if($token.Length -ne 64){throw 'Invalid token'}
 & "$PSScriptRoot/../scripts/install.ps1" -ProjectRoot $root -MergeWorkspaceMcp
 if((Get-Content -Raw $config|ConvertFrom-Json).token -ne $token){throw 'Reinstall rotated existing token'}
 $db=Join-Path $env:LOCALAPPDATA 'MagicArchive/events.sqlite'
 [IO.File]::WriteAllText($db,'history-sentinel')
 & "$PSScriptRoot/../scripts/uninstall.ps1" -ProjectRoot $root -RemoveWorkspaceMcp
 $last=Get-Content -Raw $target|ConvertFrom-Json
 if($last.mcpServers.magicarchive -or $last.mcpServers.other.command -ne 'example'){throw 'Uninstall affected user config'}
 if((Get-Content -Raw $db) -ne 'history-sentinel'){throw 'Uninstall touched history'}
 if(Test-Path $config){throw 'Registration not removed'}
 Write-Host 'Windows bootstrap, idempotence, uninstall and history preservation passed'
} finally {
 $env:LOCALAPPDATA=$old
 if(Test-Path $tmp){Remove-Item -LiteralPath $tmp -Recurse -Force}
}
