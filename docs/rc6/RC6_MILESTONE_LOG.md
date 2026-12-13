# Registro Progressivo de Implementação — MagicArchive RC6

---

## Marco RC6.0 — Auditoria e Referência Experimental

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).
- **Commit base:** `ff2fd61` (`origin/feat/rc5-biblioteca-arcana`) → branch `feat/rc6-operational-consolidation`.

### 1. Requisitos Atendidos
- Auditar HEAD atual, branches locais/remotas e histórico recente sem destruir trabalho existente.
- Criar a branch exclusiva `feat/rc6-operational-consolidation`.
- Consolidar os 15 defeitos reais da RC5 mapeando arquivos, símbolos e causas raiz exatas.
- Localizar e ler integralmente `MagicArchive-RC6-MCP-Apps-Reference.zip` e `%USERPROFILE%\.gemini\config\plugins\mcp-app-poc` sem modificar os originais.
- Incorporar referência experimental sanitizada e reproduzível em `fixtures/mcp-apps-reference/` removendo artefatos compilados (`dist/*.html`), `node_modules/`, estado privado (`.data/state.json`), caminhos pessoais e dados de projeto local.
- Conferir versões exatas no `package-lock.json` da PoC.
- Produzir Matriz de Capacidades (`Anunciada` × `Implementada` × `Configurada` × `Comprovada`), Plano Mestre oficial da RC6 e Matriz de Rastreabilidade.

### 2. Implementação Realizada
- Criada a branch `feat/rc6-operational-consolidation` a partir de `origin/feat/rc5-biblioteca-arcana` (`ff2fd61`).
- Extraída e sanitizada a referência MCP Apps para `fixtures/mcp-apps-reference/` (código-fonte TS/MJS, `package.json`, `package-lock.json`, `plugin.json`, `mcp_config.json` e 5 documentos técnicos).
- Adicionado aviso explícito em `fixtures/mcp-apps-reference/docs/GUIA-REPRODUCAO.md` marcando `RefreshMcpServers` como observação não contratual de desenvolvimento.
- Sanitizados identificadores pessoais/locais (`DemoProject` no lugar de nomes de projeto real do usuário).
- Redigidos:
  - `docs/rc6/RC6_MASTER_PLAN.md`
  - `docs/rc6/RC5_DEFECTS_AUDIT.md`
  - `docs/rc6/RC6_CAPABILITY_MATRIX.md`
  - `docs/rc6/RC6_TRACEABILITY_MATRIX.md`
  - `docs/rc6/RC6_MILESTONE_LOG.md`
- Criada suíte automatizada de contrato em `tests/rc6-mcp-apps-reference.test.mjs`.

### 3. Arquivos Relevantes
- `fixtures/mcp-apps-reference/README.md`
- `fixtures/mcp-apps-reference/docs/*`
- `fixtures/mcp-apps-reference/plugin/{package.json,package-lock.json,plugin.json,mcp_config.json,server.mjs,build-html.mjs,src/app.ts,src/desk.ts,src/library.ts}`
- `docs/rc6/RC6_MASTER_PLAN.md`
- `docs/rc6/RC5_DEFECTS_AUDIT.md`
- `docs/rc6/RC6_CAPABILITY_MATRIX.md`
- `docs/rc6/RC6_TRACEABILITY_MATRIX.md`
- `docs/rc6/RC6_MILESTONE_LOG.md`
- `tests/rc6-mcp-apps-reference.test.mjs`

### 4. Decisões Arquiteturais
1. **SDK oficial obrigatório:** adotar `@modelcontextprotocol/sdk@1.32.2`, `@modelcontextprotocol/ext-apps@2.0.4`, `zod@4.6.7` e `esbuild@0.25.12` (confirmados no `package-lock.json` do experimento) em substituição ao transporte artesanal `McpAppTransport` da RC5.
2. **Hierarquia de superfícies:** `aux_pane` como aplicação principal persistente; Inline Chat exclusivamente sob contrato NIC-01 (última chamada do turno); `global` apenas experimental/opcional; proibição de depender de MCP Elicitation na versão atual do host.
3. **Eager persistence + separação de autoridade:** toda ação da UI persiste imediatamente no Core com idempotência; `visibility: ["app"]` e `app.sendMessage` nunca substituem verificação real de autorização no Core.
4. **Higiene de repositório:** manter `fixtures/mcp-apps-reference/plugin/` sem blobs HTML compilados de ~578 KB cada (reproduzíveis via `npm run build`).

### 5. Alternativas Descartadas
- **Manter `McpAppTransport` manual da RC5:** descartado porque não segue integralmente o ciclo de handshake/tema/contexto do `@modelcontextprotocol/ext-apps@2.0.4` comprovado no host.
- **Usar MCP Elicitation para formulários/confirmações:** descartado porque falhou empiricamente no Antigravity `hub-2.36.0` (`action: "cancel"` automático).
- **Depender da superfície `global` como portal primário:** descartado porque não foi comprovada sem reinício completo da UI.

### 6. Evidências e Testes Executados
- Lockfile inspecionado diretamente (`@modelcontextprotocol/sdk@1.32.2`, `@modelcontextprotocol/ext-apps@2.0.4`, `zod@4.6.7`, `esbuild@0.25.12`).
- Auditoria direta do código RC5 em `ff2fd61` confirmando os 15 defeitos.
- `node --test tests/rc6-mcp-apps-reference.test.mjs`: **5/5 testes aprovados** (existência dos arquivos sem blobs/node_modules, versões exatas no lockfile, sanitização de caminhos/segredos/projeto local, contratos MCP Apps e cobertura dos 15 defeitos + 13 marcos).
- `node --test tests/companion-install.test.mjs`: **2/2 testes aprovados** (saúde da suíte base na branch RC6).

### 7. Riscos, Limitações e Pendências
- **Limitações reais do host confirmadas:** ausência de `ui/resource-teardown`, armazenamento de iframe efêmero, falha de MCP Elicitation, superfície `global` não confirmada sem reinício e risco de colapso de Inline Chat se não for a última chamada do turno.
- **Pendências de desenvolvimento (próximos marcos):** `RC6.1` a `RC6.11`.
- **Pendências exclusivamente humanas:** `RC6.12` (homologação final pelo Criador após `RC6.11`).

### 8. Critérios de Aceite da RC6.0
- [x] Branch exclusiva criada sem alterar histórico ou branches existentes.
- [x] PoC original e ZIP intactos.
- [x] Referência sanitizada incorporada ao repositório sem segredos, caminhos pessoais ou blobs compilados.
- [x] Os 15 defeitos da RC5 mapeados a arquivos e causas raiz exatas.
- [x] Plano Mestre, Matriz de Capacidades, Matriz de Rastreabilidade e Log publicados.
- [x] Testes automatizados da RC6.0 passando 100%.
