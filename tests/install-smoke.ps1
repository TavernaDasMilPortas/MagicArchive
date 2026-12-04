$ErrorActionPreference='Stop'
$old=$env:LOCALAPPDATA
$tmp=Join-Path ([IO.Path]::GetTempPath()) ('Magic Archive '+[char]0x00E7+' '+[guid]::NewGuid().ToString('N'))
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
 $first=Get-Content -Raw -Encoding UTF8 $target | ConvertFrom-Json
 if($first.mcpServers.other.command -ne 'example' -or !$first.mcpServers.magicarchive){throw 'Install did not preserve config'}
 $config=$first.mcpServers.magicarchive.env.MAGICARCHIVE_CONFIG
 $token=(Get-Content -Raw -Encoding UTF8 $config|ConvertFrom-Json).token
 if($token.Length -ne 64){throw 'Invalid token'}
 & "$PSScriptRoot/../scripts/install.ps1" -ProjectRoot $root -MergeWorkspaceMcp
 if((Get-Content -Raw -Encoding UTF8 $config|ConvertFrom-Json).token -ne $token){throw 'Reinstall rotated existing token'}

 # Conflict preservation: customized magicarchive entry must NOT be silently overwritten
 $first.mcpServers.magicarchive.args = @('custom-override.mjs')
 [IO.File]::WriteAllText($target, ($first | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding($false)))
 $conflictCaught=$false
 try {
  & "$PSScriptRoot/../scripts/install.ps1" -ProjectRoot $root -MergeWorkspaceMcp
 } catch {
  $conflictCaught=$true
 }
 if(!$conflictCaught){throw 'Customized MCP entry should raise conflict instead of overwriting'}
 $afterConflict=Get-Content -Raw -Encoding UTF8 $target | ConvertFrom-Json
 if($afterConflict.mcpServers.magicarchive.args[0] -ne 'custom-override.mjs'){throw 'Customized MCP entry was overwritten'}

 # Restore original entry so uninstall can verify clean removal
 $afterConflict.mcpServers.magicarchive = (Get-Content -Raw -Encoding UTF8 ($config -replace '\.json$','.mcp.json') | ConvertFrom-Json).mcpServers.magicarchive
 [IO.File]::WriteAllText($target, ($afterConflict | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding($false)))

 $db=Join-Path $env:LOCALAPPDATA 'MagicArchive/events.sqlite'
 [IO.File]::WriteAllText($db,'history-sentinel')
 & "$PSScriptRoot/../scripts/uninstall.ps1" -ProjectRoot $root -RemoveWorkspaceMcp
 $last=Get-Content -Raw -Encoding UTF8 $target|ConvertFrom-Json
 if($last.mcpServers.magicarchive -or $last.mcpServers.other.command -ne 'example'){throw 'Uninstall affected user config'}
 if((Get-Content -Raw $db) -ne 'history-sentinel'){throw 'Uninstall touched history'}
 if(Test-Path $config){throw 'Registration not removed'}
 Write-Host 'Windows bootstrap, idempotence, conflict preservation, uninstall and history preservation passed'
} finally {
 $env:LOCALAPPDATA=$old
 if(Test-Path $tmp){Remove-Item -LiteralPath $tmp -Recurse -Force}
}
