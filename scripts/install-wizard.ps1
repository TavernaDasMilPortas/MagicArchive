param([string]$DefaultProjectRoot='')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path

function Check-Environment {
  $lines = @()
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCmd) {
    $ver = & $nodeCmd.Source -p 'process.versions.node'
    $lines += "Node.js: $ver ($($nodeCmd.Source))"
  } else {
    $lines += "Node.js: AUSENTE (requer >= 22.13)"
  }
  $gitCmd = Get-Command git -ErrorAction SilentlyContinue
  $lines += if ($gitCmd) { "Git: $((& $gitCmd.Source --version))" } else { "Git: AUSENTE" }
  $agyCmd = Get-Command agy -ErrorAction SilentlyContinue
  $lines += if ($agyCmd) { "Antigravity CLI (agy): $($agyCmd.Source)" } else { "Antigravity CLI (agy): não encontrado no PATH (instalação de plugin manual ou após abrir IDE)" }
  return ($lines -join "`r`n")
}

$form = New-Object System.Windows.Forms.Form
$form.Text = 'MagicArchive · Assistente de Instalação e Ritual de Fundação'
$form.Size = New-Object System.Drawing.Size(740, 680)
$form.StartPosition = 'CenterScreen'

$lblProj = New-Object System.Windows.Forms.Label
$lblProj.Text = 'Pasta do projeto alvo (ex.: C:\Projetos\fragmentos-tcc):'
$lblProj.Location = New-Object System.Drawing.Point(16, 16)
$lblProj.AutoSize = $true
$form.Controls.Add($lblProj)

$txtProj = New-Object System.Windows.Forms.TextBox
$txtProj.Text = $DefaultProjectRoot
$txtProj.Location = New-Object System.Drawing.Point(16, 38)
$txtProj.Size = New-Object System.Drawing.Size(590, 24)
$form.Controls.Add($txtProj)

$btnBrowse = New-Object System.Windows.Forms.Button
$btnBrowse.Text = 'Escolher...'
$btnBrowse.Location = New-Object System.Drawing.Point(616, 36)
$btnBrowse.Size = New-Object System.Drawing.Size(96, 28)
$btnBrowse.Add_Click({
  $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
  if ($dlg.ShowDialog() -eq 'OK') { $txtProj.Text = $dlg.SelectedPath }
})
$form.Controls.Add($btnBrowse)

$lblPort = New-Object System.Windows.Forms.Label
$lblPort.Text = 'Porta do serviço local:'
$lblPort.Location = New-Object System.Drawing.Point(16, 74)
$lblPort.AutoSize = $true
$form.Controls.Add($lblPort)

$numPort = New-Object System.Windows.Forms.NumericUpDown
$numPort.Minimum = 1024; $numPort.Maximum = 65535; $numPort.Value = 47831
$numPort.Location = New-Object System.Drawing.Point(160, 72)
$form.Controls.Add($numPort)

$chkMcp = New-Object System.Windows.Forms.CheckBox
$chkMcp.Text = 'Mesclar entrada MCP em .agents/mcp_config.json (com backup; preserva entradas existentes)'
$chkMcp.Location = New-Object System.Drawing.Point(16, 104)
$chkMcp.AutoSize = $true
$form.Controls.Add($chkMcp)

$chkPlugin = New-Object System.Windows.Forms.CheckBox
$chkPlugin.Text = 'Validar e instalar plugin nativo via agy CLI'
$chkPlugin.Location = New-Object System.Drawing.Point(16, 128)
$chkPlugin.AutoSize = $true
$form.Controls.Add($chkPlugin)

$chkShortcut = New-Object System.Windows.Forms.CheckBox
$chkShortcut.Text = 'Criar atalho MagicArchive na Área de Trabalho'
$chkShortcut.Location = New-Object System.Drawing.Point(16, 152)
$chkShortcut.AutoSize = $true
$form.Controls.Add($chkShortcut)

$lblFoundation = New-Object System.Windows.Forms.Label
$lblFoundation.Text = 'Ritual de Fundação da Biblioteca: 1. Descoberta -> 2. Análise -> 3. Constituição -> 4. Aprovação -> 5. Materialização -> 6. Ativação'
$lblFoundation.Location = New-Object System.Drawing.Point(16, 184)
$lblFoundation.AutoSize = $true
$form.Controls.Add($lblFoundation)

$txtPreview = New-Object System.Windows.Forms.TextBox
$txtPreview.Multiline = $true
$txtPreview.ReadOnly = $true
$txtPreview.ScrollBars = 'Vertical'
$txtPreview.Location = New-Object System.Drawing.Point(16, 208)
$txtPreview.Size = New-Object System.Drawing.Size(696, 330)
$txtPreview.Text = Check-Environment
$form.Controls.Add($txtPreview)

$btnPreview = New-Object System.Windows.Forms.Button
$btnPreview.Text = '1. Validar Ambiente'
$btnPreview.Location = New-Object System.Drawing.Point(16, 552)
$btnPreview.Size = New-Object System.Drawing.Size(160, 34)
$btnPreview.Add_Click({
  $report = @(Check-Environment, '')
  $p = $txtProj.Text.Trim()
  if ($p -and (Test-Path -LiteralPath $p)) {
    $cat = Join-Path $p 'docs\colmeia\catalogo.json'
    if (Test-Path -LiteralPath $cat) {
      $report += "Catálogo Colmeia detectado (preservação garantida): $cat"
    } else {
      $report += "Catálogo Colmeia não encontrado; Ritual de Fundação criará Guilda adaptativa."
    }
    $unityVer = Join-Path $p 'ProjectSettings\ProjectVersion.txt'
    if (Test-Path -LiteralPath $unityVer) {
      $report += "Projeto Unity detectado: $((Get-Content -Raw $unityVer).Trim())"
    }
    $fStatus = node (Join-Path $PSScriptRoot 'foundation-cli.mjs') status --project-root $p 2>&1 | Out-String
    $report += "`r`nEstado atual do Ritual de Fundação:`r`n$fStatus"
  } else {
    $report += "Selecione uma pasta de projeto válida."
  }
  $txtPreview.Text = ($report -join "`r`n")
})
$form.Controls.Add($btnPreview)

$btnInstall = New-Object System.Windows.Forms.Button
$btnInstall.Text = '2. Instalar / Atualizar'
$btnInstall.Location = New-Object System.Drawing.Point(186, 552)
$btnInstall.Size = New-Object System.Drawing.Size(160, 34)
$btnInstall.Add_Click({
  $p = $txtProj.Text.Trim()
  if (!$p -or !(Test-Path -LiteralPath $p)) {
    [System.Windows.Forms.MessageBox]::Show('Informe uma pasta de projeto válida.', 'MagicArchive') | Out-Null
    return
  }
  try {
    $args = @{ ProjectRoot = $p; Port = [int]$numPort.Value }
    if ($chkMcp.Checked) { $args['MergeWorkspaceMcp'] = $true }
    if ($chkPlugin.Checked) { $args['InstallPlugin'] = $true }
    $out = & (Join-Path $PSScriptRoot 'install.ps1') @args 6>&1 | Out-String
    if ($chkShortcut.Checked) {
      & (Join-Path $PSScriptRoot 'shortcut.ps1') | Out-Null
    }
    $txtPreview.Text = "Instalação concluída (idempotente):`r`n$out"
  } catch {
    $txtPreview.Text = "Erro durante instalação:`r`n$($_.Exception.Message)"
  }
})
$form.Controls.Add($btnInstall)

$btnFoundation = New-Object System.Windows.Forms.Button
$btnFoundation.Text = '3. Iniciar / Retomar Fundação'
$btnFoundation.Location = New-Object System.Drawing.Point(356, 552)
$btnFoundation.Size = New-Object System.Drawing.Size(190, 34)
$btnFoundation.Add_Click({
  $p = $txtProj.Text.Trim()
  if (!$p -or !(Test-Path -LiteralPath $p)) {
    [System.Windows.Forms.MessageBox]::Show('Informe uma pasta de projeto válida.', 'MagicArchive') | Out-Null
    return
  }
  try {
    $res = node (Join-Path $PSScriptRoot 'foundation-cli.mjs') start --project-root $p 2>&1 | Out-String
    $txtPreview.Text = "Ritual de Fundação (Descoberta -> Constituição):`r`n$res"
  } catch {
    $txtPreview.Text = "Erro no Ritual de Fundação:`r`n$($_.Exception.Message)"
  }
})
$form.Controls.Add($btnFoundation)

$btnApproveMat = New-Object System.Windows.Forms.Button
$btnApproveMat.Text = '4. Aprovar e Materializar'
$btnApproveMat.Location = New-Object System.Drawing.Point(556, 552)
$btnApproveMat.Size = New-Object System.Drawing.Size(156, 34)
$btnApproveMat.Add_Click({
  $p = $txtProj.Text.Trim()
  if (!$p -or !(Test-Path -LiteralPath $p)) { return }
  try {
    $a1 = node (Join-Path $PSScriptRoot 'foundation-cli.mjs') approve --project-root $p 2>&1 | Out-String
    $a2 = node (Join-Path $PSScriptRoot 'foundation-cli.mjs') materialize --project-root $p 2>&1 | Out-String
    $txtPreview.Text = "Aprovação e Materialização concluídas:`r`n$a1`r`n$a2"
  } catch {
    $txtPreview.Text = "Erro na Materialização (rollback executado):`r`n$($_.Exception.Message)"
  }
})
$form.Controls.Add($btnApproveMat)

$btnCopyPrompt = New-Object System.Windows.Forms.Button
$btnCopyPrompt.Text = 'Copiar Comando /magicarchive-bootstrap para o Antigravity'
$btnCopyPrompt.Location = New-Object System.Drawing.Point(16, 594)
$btnCopyPrompt.Size = New-Object System.Drawing.Size(696, 32)
$btnCopyPrompt.Add_Click({
  $p = if ($txtProj.Text.Trim()) { $txtProj.Text.Trim() } else { $repo }
  $promptText = (node (Join-Path $PSScriptRoot 'foundation-cli.mjs') prompt --project-root $p 2>&1 | Out-String).Trim()
  [System.Windows.Forms.Clipboard]::SetText($promptText)
  $txtPreview.Text = "Comando copiado para a área de transferência:`r`n`r`n$promptText"
})
$form.Controls.Add($btnCopyPrompt)

[void]$form.ShowDialog()
