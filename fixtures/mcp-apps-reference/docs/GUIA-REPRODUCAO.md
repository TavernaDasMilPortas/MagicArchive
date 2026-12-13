# Guia de Reprodução — `mcp-app-poc`

## 1. Instalação do Plugin Isolado

Copie o conteúdo da pasta `plugin/` deste pacote para:
- **Windows:** `$env:USERPROFILE\.gemini\config\plugins\mcp-app-poc`
- **macOS / Linux:** `~/.gemini/config/plugins/mcp-app-poc`

Não há etapa separada de registro: o Antigravity descobre automaticamente qualquer diretório em `~/.gemini/config/plugins/<nome>/` que contenha `plugin.json` e `mcp_config.json`. O servidor será exposto com o namespace `mcp-app-poc_poc`.

## 2. Instalar Dependências e Gerar Bundles HTML

No Windows PowerShell (use `npm.cmd` se `npm.ps1` estiver bloqueado por ExecutionPolicy):

```powershell
Set-Location "$env:USERPROFILE\.gemini\config\plugins\mcp-app-poc"
npm.cmd ci --no-audit --no-fund
npm.cmd run build
```

Os 3 arquivos HTML single-file são gerados em `dist/`:
- `dist/approval.html` (Inline Chat)
- `dist/archmage-desk.html` (Side Panel `aux_pane`)
- `dist/arcane-library.html` (Superfície Global `global`)

## 3. Recarregar o Servidor MCP sem Reiniciar o Antigravity

> **AVISO IMPORTANTE (NÃO CONTRATUAL):** O endpoint interno `RefreshMcpServers` e as variáveis de ambiente `ANTIGRAVITY_LS_ADDRESS` / `ANTIGRAVITY_CSRF_TOKEN` abaixo foram observados **exclusivamente** durante a prova de conceito isolada para acelerar o ciclo manual de desenvolvimento do plugin. Eles **NÃO** constituem um contrato público, estável ou suportado do host, e o MagicArchive RC6 **NÃO deve depender nem invocar** endpoints internos não documentados em produção.

A partir de um terminal do Antigravity (onde `ANTIGRAVITY_LS_ADDRESS` e `ANTIGRAVITY_CSRF_TOKEN` são injetados pelo ambiente):

```powershell
$addr = if ($env:ANTIGRAVITY_LS_ADDRESS) { $env:ANTIGRAVITY_LS_ADDRESS } else { "localhost:5387" }
$headers = @{
  "Content-Type" = "application/json"
  "x-codeium-csrf-token" = $env:ANTIGRAVITY_CSRF_TOKEN
}
Invoke-RestMethod -Method Post `
  -Uri "http://$addr/exa.language_server_pb.LanguageServerService/RefreshMcpServers" `
  -Headers $headers `
  -Body '{"serverName": "mcp-app-poc_poc"}'
```

## 4. Roteiro de Testes

1. **Inline Chat:** invoque `show_inline_approval` como última ferramenta do turno. Clique em **Aprovar** ou **Recusar** e valide com `get_approval_status`.
2. **Side Panel (`aux_pane`):** invoque `open_archmage_desk`. Teste **Atualizar**, **Aprovar etapa**, clique duplicado (idempotência), fechar/reabrir pelo menu `+` e nova chamada `open_archmage_desk` com `progress: 95` para confirmar atualização sem duplicar abas. Valide com `get_desk_status`.
3. **Capacidades e Elicitation:** invoque `get_host_mcp_capabilities` e `test_mcp_elicitation`.
4. **Superfície Global:** verifique a entrada **Biblioteca Arcana (PoC)** na barra lateral esquerda (se necessário, reinicie a UI do Antigravity) e valide com `get_library_settings`.
