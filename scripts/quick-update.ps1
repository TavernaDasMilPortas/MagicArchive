param([string]$ZipPath='', [string]$ExpectedSha256='', [switch]$Apply)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (Test-Path (Join-Path $repo '.git')) { throw 'Checkout Git detectado: atualize via Git, nao por ZIP.' }
if (!$ZipPath) {
  Add-Type -AssemblyName System.Windows.Forms
  $dialog=New-Object System.Windows.Forms.OpenFileDialog
  $dialog.Filter='Release MagicArchive (*.zip)|*.zip'
  if ($dialog.ShowDialog() -ne 'OK') { return }
  $ZipPath=$dialog.FileName
}
$ZipPath=(Resolve-Path -LiteralPath $ZipPath).Path
$data=Join-Path $env:LOCALAPPDATA 'MagicArchive'
$node=(Get-Command node -ErrorAction Stop).Source
$arguments=@((Join-Path $PSScriptRoot 'update.mjs'),$ZipPath,'--target',$repo,'--data',$data)
if ($ExpectedSha256) {$arguments+=@('--sha256',$ExpectedSha256)}
if (!$Apply) {$arguments+='--preview'}
& $node @arguments
if ($LASTEXITCODE -ne 0) {throw 'Atualizacao nao concluida. Consulte o diagnostico acima.'}
if (!$Apply) {Write-Host 'Previa apenas. Feche o servico MagicArchive e execute novamente com -Apply para atualizar.'}
