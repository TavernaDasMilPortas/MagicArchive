# Relatório Técnico — Prova de Conceito MCP Apps no Antigravity

- **Host observado:** Antigravity (`ANTIGRAVITY_LS_VERSION = hub-2.36.0`, MCP client `antigravity-client v1.0.0`)
- **Runtime:** Windows, Node.js `v24.14.0`, npm `11.9.0`
- **Plugin experimental:** `~/.gemini/config/plugins/mcp-app-poc` (servidor MCP `mcp-app-poc_poc`)

## 1. Resumo dos Resultados

- **Inline Chat (`show_inline_approval`):** **Aprovado.** Renderiza dentro da conversa sem navegador externo, envia decisão real ao servidor via `app.callServerTool` e notifica a conversa via `app.sendMessage`. **Condição crítica:** precisa ser a última chamada de ferramenta do turno.
- **Side Panel (`aux_pane` — `open_archmage_desk`):** **Aprovado.** Abre automaticamente, mantém comunicação bidirecional, persiste decisões, bloqueia duplicatas (idempotência), atualiza o painel existente sem duplicar abas, sobrevive a outras chamadas de ferramentas e preserva estado ao fechar e reabrir.
- **Superfície Global (`global` — `open_arcane_library`):** **Não confirmada / Falhou na sessão.** Declarada corretamente conforme a especificação, mas sem confirmação visual/interativa após `RefreshMcpServers` sem reinício completo da UI.
- **MCP Elicitation (`test_mcp_elicitation`):** **Não funcional na prática.** O host anuncia `elicitation: { form: {}, url: {} }` no `initialize`, porém `server.elicitInput(...)` retorna `{ "action": "cancel" }` imediatamente (~2s) sem exibir diálogo ao usuário.

## 2. Dependências Testadas

- `@modelcontextprotocol/sdk` (servidor MCP stdio)
- `@modelcontextprotocol/ext-apps@2.0.4` (SDK oficial MCP Apps no cliente)
- `zod@^4.2.0` (peer dependency obrigatória do `ext-apps@2.0.4`)
- `esbuild@^0.25.0` (bundling single-file para cumprir CSP `default-src 'none'`)

## 3. Recomendações para o MagicArchive RC6

1. Usar **`aux_pane`** como superfície principal para a Mesa do Arquimago e painéis operacionais contínuos.
2. Usar **Inline Chat** apenas para aprovações pontuais ao final do turno, sempre como última tool call.
3. Persistir imediatamente no servidor (eager persistence) e implementar **idempotência** por `requestId`/`stepId`, pois o host não envia `ui/resource-teardown` e o storage do iframe é efêmero.
4. **Não depender de MCP Elicitation** na versão `hub-2.36.0`.
5. Tratar **`global`** como experimental e oferecer fallback via `aux_pane`.
