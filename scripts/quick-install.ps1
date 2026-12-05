param([string]$ProjectRoot='', [switch]$InstallPlugin, [switch]$NoLaunch)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (!$ProjectRoot) {
  Add-Type -AssemblyName System.Windows.Forms
  $dialog=New-Object System.Windows.Forms.FolderBrowserDialog
  $dialog.Description='Selecione a raiz do projeto para fundar a Biblioteca Arcana'
  if ($dialog.ShowDialog() -ne 'OK') { return }
  $ProjectRoot=$dialog.SelectedPath
}
$ProjectRoot=(Resolve-Path -LiteralPath $ProjectRoot).Path
$node=(Get-Command node -ErrorAction Stop).Source
if ([version](& $node -p 'process.versions.node') -lt [version]'22.13.0') { throw 'Instale Node.js 22.13 ou superior.' }
if (!(Test-Path (Join-Path $repo 'apps/dashboard/dist/index.html'))) { throw 'Bundle ausente: use release portátil ou compile o dashboard primeiro.' }
$argsInstall=@{ProjectRoot=$ProjectRoot;MergeWorkspaceMcp=$true}
if (!$InstallPlugin -and (Get-Command agy -ErrorAction SilentlyContinue) -and !$NoLaunch) {
  Add-Type -AssemblyName System.Windows.Forms
  if ([System.Windows.Forms.MessageBox]::Show('Instalar tambem o plugin nativo Antigravity?','MagicArchive','YesNo') -eq 'Yes') { $InstallPlugin=$true }
}
if ($InstallPlugin) { $argsInstall.InstallPlugin=$true }
& (Join-Path $PSScriptRoot 'install.ps1') @argsInstall
Write-Host 'Projeto registrado. No Antigravity, execute /magicarchive-bootstrap e revise a Fundação no painel.'
if ($NoLaunch) { return }
$data=Join-Path $env:LOCALAPPDATA 'MagicArchive'
$lock=Join-Path $data 'service.lock'
$port=47831
if (Test-Path $lock) {
  $info=Get-Content -Raw -LiteralPath $lock | ConvertFrom-Json
  if (Get-Process -Id $info.pid -ErrorAction SilentlyContinue) {
    $port=[int]$info.port
    $tok=(Get-Content -Raw -LiteralPath (Join-Path $data 'token')).Trim()
    $status=Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/status" -Headers @{Authorization="Bearer $tok"} -TimeoutSec 3
    if ($null -eq $status.projects) { throw 'Servico local nao reconhecido.' }
    Start-Process "http://127.0.0.1:$port/#$tok"
    return
  }
}
$env:MAGICARCHIVE_PORT='47831'
$proc=Start-Process -FilePath $node -ArgumentList 'apps/local-service/server.mjs' -WorkingDirectory $repo -PassThru
for ($i=0;$i -lt 60;$i++) {
  if ($proc.HasExited) { throw 'Servico encerrou. Execute npm start para diagnosticar.' }
  try {
    $tok=(Get-Content -Raw -LiteralPath (Join-Path $data 'token')).Trim()
    $status=Invoke-RestMethod -Uri "http://127.0.0.1:47831/api/status" -Headers @{Authorization="Bearer $tok"} -TimeoutSec 2
    if ($null -ne $status.projects) { Start-Process "http://127.0.0.1:47831/#$tok"; return }
  } catch {}
  Start-Sleep -Milliseconds 250
}
throw 'Servico nao respondeu. Execute npm start para diagnosticar.'
