$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$shell=New-Object -ComObject WScript.Shell
$path=Join-Path ([Environment]::GetFolderPath('Desktop')) 'MagicArchive.lnk'
if(Test-Path $path){throw 'Shortcut exists; inspect manually.'}
$link=$shell.CreateShortcut($path)
$link.TargetPath=(Get-Command powershell).Source
$link.Arguments='-NoExit -ExecutionPolicy Bypass -File "'+(Join-Path $repo 'scripts/launch.ps1')+'"'
$link.WorkingDirectory=$repo
$link.Description='Launch local MagicArchive service'
$link.Save()
Write-Host $path
