# Matriz de Capacidades — Anunciadas vs. Comprovadas

Host avaliado: **Antigravity `hub-2.36.0`** (`antigravity-client v1.0.0`).

| Capacidade / Superfície | Anunciada pelo Host? | Comprovada na Prática? | Observações |
| --- | --- | --- | --- |
| `io.modelcontextprotocol/ui` (`text/html;profile=mcp-app`) | Sim (`initialize`) | **Sim** | Renderização em iframe isolado com handshake `@modelcontextprotocol/ext-apps`. |
| Inline Chat (`_meta.ui.resourceUri`) | Sim | **Sim** | Estável somente quando é a última tool call do turno. |
| Side Panel (`com.google.antigravity/ui` -> `aux_pane`) | Sim (`initialize`) | **Sim** | Abertura automática, atualização in-place sem duplicar aba, sobrevive a outras tools. |
| Superfície Global (`com.google.antigravity/ui` -> `global`) | Sim (`initialize`) | **Não** | Não confirmada visualmente/funcionalmente após `RefreshMcpServers` sem reinício completo. |
| File entrypoint (`com.google.antigravity/ui` -> `file`) | Sim (`initialize`) | Não testado | Fora do escopo desta PoC. |
| `app.callServerTool()` (`serverTools`) | Sim (`ui/initialize`) | **Sim** | Invoca tools `visibility: ["app"]` do próprio servidor com sucesso. |
| `app.sendMessage()` (`message.text`) | Sim (`ui/initialize`) | **Sim** | Enviou mensagem de texto do usuário automaticamente na conversa (Inline Chat). |
| `app.updateModelContext()` (`updateModelContext`) | Sim (`ui/initialize`) | Não testado | Anunciado em Inline Chat e `aux_pane`. |
| `app.openLink()` (`openLinks`) | Sim (`ui/initialize`) | Não testado | Anunciado em Inline Chat e `aux_pane`. |
| MCP Elicitation (`elicitation.form`, `elicitation.url`) | Sim (`initialize`) | **Não (falhou)** | `server.elicitInput(...)` retornou `{ "action": "cancel" }` em ~2s sem exibir diálogo. |
