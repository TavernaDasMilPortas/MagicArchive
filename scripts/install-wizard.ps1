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
$form.Text = 'MagicArchive · Assistente de Instalação Local'
$form.Size = New-Object System.Drawing.Size(680, 560)
$form.StartPosition = 'CenterScreen'

$lblProj = New-Object System.Windows.Forms.Label
$lblProj.Text = 'Pasta do projeto alvo (ex.: C:\Projetos\fragmentos-tcc):'
$lblProj.Location = New-Object System.Drawing.Point(16, 16)
$lblProj.AutoSize = $true
$form.Controls.Add($lblProj)

$txtProj = New-Object System.Windows.Forms.TextBox
$txtProj.Text = $DefaultProjectRoot
$txtProj.Location = New-Object System.Drawing.Point(16, 40)
$txtProj.Size = New-Object System.Drawing.Size(530, 24)
$form.Controls.Add($txtProj)

$btnBrowse = New-Object System.Windows.Forms.Button
$btnBrowse.Text = 'Escolher...'
$btnBrowse.Location = New-Object System.Drawing.Point(556, 38)
$btnBrowse.Size = New-Object System.Drawing.Size(96, 28)
$btnBrowse.Add_Click({
  $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
  if ($dlg.ShowDialog() -eq 'OK') { $txtProj.Text = $dlg.SelectedPath }
})
$form.Controls.Add($btnBrowse)

$lblPort = New-Object System.Windows.Forms.Label
$lblPort.Text = 'Porta do serviço local:'
$lblPort.Location = New-Object System.Drawing.Point(16, 76)
$lblPort.AutoSize = $true
$form.Controls.Add($lblPort)

$numPort = New-Object System.Windows.Forms.NumericUpDown
$numPort.Minimum = 1024; $numPort.Maximum = 65535; $numPort.Value = 47831
$numPort.Location = New-Object System.Drawing.Point(160, 74)
$form.Controls.Add($numPort)

$chkMcp = New-Object System.Windows.Forms.CheckBox
$chkMcp.Text = 'Mesclar entrada MCP em .agents/mcp_config.json (com backup; preserva entradas existentes)'
$chkMcp.Location = New-Object System.Drawing.Point(16, 108)
$chkMcp.AutoSize = $true
$form.Controls.Add($chkMcp)

$chkPlugin = New-Object System.Windows.Forms.CheckBox
$chkPlugin.Text = 'Validar e instalar plugin nativo via agy CLI'
$chkPlugin.Location = New-Object System.Drawing.Point(16, 134)
$chkPlugin.AutoSize = $true
$form.Controls.Add($chkPlugin)

$chkShortcut = New-Object System.Windows.Forms.CheckBox
$chkShortcut.Text = 'Criar atalho MagicArchive na Área de Trabalho'
$chkShortcut.Location = New-Object System.Drawing.Point(16, 160)
$chkShortcut.AutoSize = $true
$form.Controls.Add($chkShortcut)

$txtPreview = New-Object System.Windows.Forms.TextBox
$txtPreview.Multiline = $true
$txtPreview.ReadOnly = $true
$txtPreview.ScrollBars = 'Vertical'
$txtPreview.Location = New-Object System.Drawing.Point(16, 196)
$txtPreview.Size = New-Object System.Drawing.Size(636, 250)
$txtPreview.Text = Check-Environment
$form.Controls.Add($txtPreview)

$btnPreview = New-Object System.Windows.Forms.Button
$btnPreview.Text = 'Validar Ambiente e Preview'
$btnPreview.Location = New-Object System.Drawing.Point(16, 462)
$btnPreview.Size = New-Object System.Drawing.Size(210, 34)
$btnPreview.Add_Click({
  $report = @(Check-Environment, '')
  $p = $txtProj.Text.Trim()
  if ($p -and (Test-Path -LiteralPath $p)) {
    $cat = Join-Path $p 'docs\colmeia\catalogo.json'
    if (Test-Path -LiteralPath $cat) {
      $report += "Catálogo Colmeia detectado: $cat"
    } else {
      $report += "Catálogo Colmeia não encontrado; usará catálogo genérico MagicArchive."
    }
    $unityVer = Join-Path $p 'ProjectSettings\ProjectVersion.txt'
    if (Test-Path -LiteralPath $unityVer) {
      $report += "Projeto Unity detectado: $((Get-Content -Raw $unityVer).Trim())"
    }
  } else {
    $report += "Selecione uma pasta de projeto válida."
  }
  $txtPreview.Text = ($report -join "`r`n")
})
$form.Controls.Add($btnPreview)

$btnInstall = New-Object System.Windows.Forms.Button
$btnInstall.Text = 'Instalar / Atualizar Registro'
$btnInstall.Location = New-Object System.Drawing.Point(442, 462)
$btnInstall.Size = New-Object System.Drawing.Size(210, 34)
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
    $txtPreview.Text = "Instalação concluída:`r`n$out"
  } catch {
    $txtPreview.Text = "Erro durante instalação:`r`n$($_.Exception.Message)"
  }
})
$form.Controls.Add($btnInstall)

[void]$form.ShowDialog()
