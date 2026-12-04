param([Parameter(Mandatory=$true)][string]$ProjectRoot,[switch]$RemoveWorkspaceMcp)
$ErrorActionPreference='Stop'
$root=(Resolve-Path $ProjectRoot).Path
$sha=[System.Security.Cryptography.SHA256]::Create()
$id='project-'+([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToLowerInvariant()))).Replace('-','').Substring(0,16).ToLowerInvariant())
$dir=Join-Path $env:LOCALAPPDATA 'MagicArchive/projects'
$fragment=Join-Path $dir "$id.mcp.json"
$target=Join-Path $root '.agents/mcp_config.json'
if($RemoveWorkspaceMcp -and (Test-Path $target) -and (Test-Path $fragment)){
 $utf8=New-Object Text.UTF8Encoding($false)
 $existing=[IO.File]::ReadAllText($target,$utf8)|ConvertFrom-Json
 $entry=([IO.File]::ReadAllText($fragment,$utf8)|ConvertFrom-Json).mcpServers.magicarchive
 if($existing.mcpServers.magicarchive){
  if(($existing.mcpServers.magicarchive|ConvertTo-Json -Depth 20 -Compress) -ne ($entry|ConvertTo-Json -Depth 20 -Compress)){throw 'Entry changed; remove manually.'}
  Copy-Item $target ($target+'.magicarchive-uninstall.bak') -Force
  $existing.mcpServers.PSObject.Properties.Remove('magicarchive')
  [IO.File]::WriteAllText($target,($existing|ConvertTo-Json -Depth 20),(New-Object Text.UTF8Encoding($false)))
 }
}
foreach($p in @((Join-Path $dir "$id.json"),$fragment)){if(Test-Path $p){Remove-Item -LiteralPath $p}}
Write-Host 'Project registration removed. SQLite, logs and user project files preserved. Remove the native plugin from Antigravity Customizations if desired.'
