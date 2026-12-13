# Contratos de Comportamento Observados no Host Antigravity

Estes contratos foram comprovados experimentalmente no Antigravity `hub-2.36.0` e devem ser tratados como pré-requisitos arquiteturais no MagicArchive RC6:

1. **Regra da Última Chamada (Inline Chat):**
   - Ferramentas que renderizam apenas Inline Chat (`_meta.ui.resourceUri` sem `aux_pane`) **devem ser a última chamada de ferramenta do turno**.
   - Se o agente invocar outra ferramenta no mesmo turno após ela, o bloco inline pode colapsar/desaparecer.
2. **Atualização In-Place (`aux_pane`):**
   - Ferramentas com `_meta["com.google.antigravity/ui"].entrypoints` contendo `{ "type": "aux_pane", "title": "..." }` abrem automaticamente no painel lateral.
   - Invocações subsequentes da mesma ferramenta atualizam o painel aberto sem duplicar abas e sobrevivem a outras tool calls.
   - Todos os parâmetros da ferramenta devem ser **opcionais**, pois a abertura manual pelo menu `+` invoca a tool com `{}`.
3. **CSP Estrito e Single-File HTML:**
   - O iframe aplica `default-src 'none'` por padrão; scripts e CSS externos são bloqueados.
   - O recurso `ui://` deve retornar um único HTML (`text/html;profile=mcp-app`, < 10 MiB) com `@modelcontextprotocol/ext-apps` empacotado inline.
4. **Registro de Handlers Antes de `app.connect()`:**
   - `app.ontoolinput`, `app.ontoolresult` e `app.onhostcontextchanged` devem ser registrados **antes** de `await app.connect()`, evitando perda de notificações iniciais.
5. **Ausência de `ui/resource-teardown` e Storage Efêmero:**
   - O host não envia `ui/resource-teardown` e descarta `localStorage`/cookies ao fechar/recarregar o iframe.
   - Toda mutação do usuário deve ser persistida imediatamente no servidor MCP via `app.callServerTool` (`visibility: ["app"]`).
6. **Idempotência Obrigatória no Servidor:**
   - O servidor MCP é responsável por impedir respostas duplicadas para o mesmo `requestId`/`stepId` e por reidratar o estado já decidido quando a interface for reaberta.
7. **Não Confiar Apenas na Declaração de `elicitation`:**
   - Mesmo anunciando `elicitation: { form: {}, url: {} }` no `initialize`, o host cancela `server.elicitInput` automaticamente. Fluxos de confirmação/formulário devem usar Inline Chat ou `aux_pane`.
