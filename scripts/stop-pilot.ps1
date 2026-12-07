param([string]$ProjectRoot='')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
$node=(Get-Command node -ErrorAction Stop).Source
if(!$ProjectRoot){$dlg=New-Object System.Windows.Forms.FolderBrowserDialog;$dlg.Description='Selecione o workspace MagicArchive a encerrar';if($dlg.ShowDialog() -ne 'OK'){return};$ProjectRoot=$dlg.SelectedPath}
$entry=(Get-Content -Raw -LiteralPath (Join-Path $ProjectRoot '.agents/mcp_config.json')|ConvertFrom-Json).mcpServers.magicarchive
if(!$entry.env.MAGICARCHIVE_CONFIG){throw 'Workspace sem configuração MagicArchive reconhecida'}
$receipt=Join-Path (Split-Path (Split-Path $entry.env.MAGICARCHIVE_CONFIG -Parent) -Parent) 'pilot-receipt.json'
$verified=& $node (Join-Path $PSScriptRoot 'pilot-resume.mjs') $receipt
if($LASTEXITCODE -ne 0){throw 'Recibo não pertence a esta distribuição; nenhum processo encerrado'}
$p=$verified|ConvertFrom-Json
if($p.root -ne (Resolve-Path -LiteralPath $ProjectRoot).Path){throw 'Workspace divergente'}
if([System.Windows.Forms.MessageBox]::Show('Encerrar cooperativamente o Core deste projeto? Missões, operações, atualização ou autoridade compartilhada ativas impedirão o encerramento.','MagicArchive','YesNo') -ne 'Yes'){return}
& $node (Join-Path $PSScriptRoot 'pilot-stop.mjs') $receipt --confirm-local
if($LASTEXITCODE -ne 0){throw 'Encerramento não confirmado; dados preservados'}
Write-Host 'Core encerrado. Reabrir o iniciador ou uma sessão autorizada pode iniciá-lo novamente.'
