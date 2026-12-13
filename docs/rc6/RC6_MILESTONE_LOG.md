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

---

## Marco RC6.1 — Instalação, Atualização e Autenticação

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Identificação inequívoca do build RC6 sem quebrar contratos de versão semântica da V6/RC5 (`version: "0.9.1"` + `magicarchiveBuild` + `buildId`).
- Backup preventivo pré-atualização de `mcp_config.json` e `projects/*.json` (`createPreventiveBackup`).
- Classificação correta de entradas MCP legadas desabilitadas (`disabled: true` / `enabled: false`) para não classificar a instalação como parcial (`installStatus: 'complete'`), preservando integralmente entradas MCP de terceiros.
- Auditoria e correção de todos os atalhos e launchers Windows/PS1 (`Dashboard legado (Contingência).lnk`, `scripts/launch.ps1`, `scripts/open-authenticated-ui.mjs`) eliminando URLs sem autenticação.
- Mecanismo centralizado de autenticação local de curta duração (launch ticket single-use 60s → cookie `HttpOnly; SameSite=Strict` com expiração deslizante) e seleção de projeto/conta sem expor credenciais em URLs persistentes, chats, logs ou `argv`.
- Recuperação de autenticação sem reinstalação (`recoverLocalAuth` + `--recover-auth` no `MagicArchiveSetup.cs` e atalho dedicado).

### 2. Implementação Realizada
- `packages/diagnostics/build-identity.mjs`: leitura e consistência de `buildId` RC6 entre `package.json` e `plugins/antigravity/plugin.json`.
- `scripts/setup-runtime.mjs`: `isDisabledMcpEntry`, `classifyMcpEntries`, `createPreventiveBackup`, `buildWindowsShortcutSpecs` (substituindo `explorer.exe http://...` pelo launcher autenticado e adicionando atalho de recuperação de autenticação), atualização em `registerGlobalAntigravityMcp`, `inspectEnvironment`, `verifyInstalledRuntime` e `runPostInstall`.
- `apps/local-service/services/local-auth-session.mjs`: broker em memória de tickets single-use, sessões `ma_session`, troca multi-projeto/conta e revogação.
- `apps/local-service/services/http-authority.mjs` & `apps/local-service/server.mjs`: endpoints `/auth/exchange`, `/api/auth/launch-ticket`, `/api/auth/session`, `/api/auth/select-project`, `/api/auth/logout`, autenticação por cookie com bloqueio CSRF (`403` em `Sec-Fetch-Site` cross-site) e exposição de `buildIdentity` em `/api/health/fast` e `/api/status`.
- `apps/dashboard/src/api.ts`: suporte a `credentials: 'same-origin'` sem depender de `#token` na URL.
- `scripts/open-authenticated-ui.mjs`, `scripts/launch.ps1`, `installer/windows/MagicArchiveSetup.cs` e `packages/mcp-server/pilot-app-bridge.mjs`: fluxo unificado autenticado e recuperação `--recover-auth`.

### 3. Testes Executados e Evidências
- `node --test tests/rc6-1-install-auth.test.mjs tests/rc6-mcp-apps-reference.test.mjs tests/rc5-connectivity.test.mjs tests/companion-install.test.mjs tests/v554-m9-synthetic-mission-e2e.test.mjs`: **17/17 testes aprovados** (inclui 5 testes novos da RC6.1 cobrindo `buildId`, MCP legado desabilitado + terceiros preservados, backup preventivo, ticket single-use, replay `401`, token de projeto bloqueado `403`, CSRF cross-site `403`, troca de projeto/conta, logout, rotação/recuperação sem reinstalar e auditoria dos atalhos Windows).

### 4. Pendências
- **Humanas (RC6.12):** validar o instalador compilado e atualização real RC5 → RC6 no cenário Fragmentos na homologação final.

---

## Marco RC6.2 — Native Interaction System

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Infraestrutura compartilhada com os 11 componentes obrigatórios em `packages/native-interaction/`:
  1. `Interaction Manager` (`interaction-manager.mjs`)
  2. `Surface Router` (`surface-router.mjs`)
  3. `Host Capability Registry` (`host-capability-registry.mjs`)
  4. `UI Bundle Builder` (`ui-bundle-builder.mjs`)
  5. `Interaction Store` (`interaction-store.mjs`)
  6. `Authorization Gateway` (`authorization-gateway.mjs`)
  7. `Continuation Manager` (`continuation-manager.mjs`)
  8. `Session Recovery` (`session-recovery.mjs`)
  9. `Notification Bridge` (`notification-bridge.mjs`)
  10. `Audit Registry` (`audit-registry.mjs`)
  11. `Fallback Manager` (`fallback-manager.mjs`)
- Persistência imediata (eager) no Core SQLite (`v45_native_interactions`) com identidade, projeto, missão, revisão/hash da proposta, validade/expiração, cancelamento, consumo único e idempotência.
- Separação explícita entre renderização (`visibility: ["app"]`) e autorização (`local_user`), preservando todos os hard gates de segurança.
- Roteamento baseado nos contratos comprovados na RC6.0: `aux_pane` principal, Inline Chat pontual (NIC-01), `global` ignorado como opcional/experimental, `elicitation` desabilitado.

### 2. Implementação Realizada
- `apps/local-service/migration-v45.mjs` e `apps/local-service/migrations.mjs` (`LATEST_SCHEMA_VERSION = 45`): tabelas `native_interactions` e `native_interaction_audit` com verificação estrita de esquema (`verifyV45`).
- `packages/native-interaction/*`: 11 módulos + `index.mjs`.
- `apps/local-service/services/http-authority.mjs` & `apps/local-service/server.mjs`: rotas `/api/v1/interactions`, `/api/v1/interactions/hydrate`, `/api/v1/interactions/:id`, `/api/v1/interactions/:id/audit`, `/submit`, `/authorize` (restrito a `local_user`), `/consume`, `/cancel`.

### 3. Testes Executados e Evidências
- `node --test tests/rc6-2-native-interaction.test.mjs tests/rc6-1-install-auth.test.mjs tests/v6-close-02-schema.test.mjs tests/v6-n1-human-intents.test.mjs`: **15/15 testes aprovados** (inclui testes negativos de autoaprovação pelo agente, submissão `visibility: ["app"]` sem aprovação automática em R3, acesso cross-project bloqueado, replay bloqueado, expiração, divergência de revisão/hash, cadeia de auditoria íntegra e higienização de notificações).

---

## Marco RC6.3 — Reconciliação Pós-Atualização

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Preparação automática e idempotente de projetos existentes preservando integralmente Fundação, identidades, histórico, dossiês e especialistas ativos.
- Detecção automática das 9 dimensões operacionais: Fundação, Biblioteca/Identidade Portátil, Magos/Custom Agents, Capacidades do Host, Git, Unity, Configurações Ausentes, Permissões/Consentimentos Necessários e Bloqueios Operacionais.
- Fluxo unificado de consentimentos (`unifiedConsentPlan`) separando preparação padrão não-sensível das decisões sensíveis (`requiresLocalUser: true`).
- Indicador consolidado de prontidão (`readiness`: `status`, `score`, `summary`, `readinessHash`).
- Redução do atrito inicial via tool única `prepare_project`.

### 2. Implementação Realizada
- `apps/local-service/services/project-reconciliation.mjs`: `openProjectReconciliation` (`inspectProjectReadiness` + `reconcileProject`).
- `apps/local-service/services/http-authority.mjs` & `apps/local-service/server.mjs`: rotas `GET /api/v1/reconciliation/status` e `POST /api/v1/reconciliation/run`.
- `packages/mcp-server/definitions.mjs`, `packages/mcp-server/core-client.mjs` & `packages/mcp-server/pilot-app-bridge.mjs`: declaração de `prepare_project` e simplificação das instruções iniciais.

### 3. Testes Executados e Evidências
- `node --test tests/rc6-3-reconciliation.test.mjs tests/rc6-2-native-interaction.test.mjs tests/rc6-1-install-auth.test.mjs tests/v6-n1-operation-inventory.test.mjs`: **11/11 testes aprovados** (cenário equivalente ao Fragmentos com Fundação preservada e 6 artífices intactos, detecção das 9 dimensões incluindo Unity `6000.0.23f1` e Git, bloqueio `403` para mutação sensível via agente, idempotência na preparação de consentimentos e inicialização de identidade portátil, e operação não bloqueante em projeto sem Unity).

---

## Marco RC6.4 — Redesign Profissional de UX/UI (`aux_pane`)

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento, typecheck e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Design system consistente da Guilda Arcana (`docs/rc6/RC6_DESIGN_SYSTEM.md` e `apps/dashboard/src/rc6/design-system.css`) com adaptação automática às variáveis do host.
- Aplicação única persistente em `aux_pane` (`open_magicarchive_panel`, parâmetros opcionais) construída com `@modelcontextprotocol/ext-apps@2.0.4` + `esbuild` single-file HTML (`529.431` bytes, CSP estrito `default-src 'none'`).
- Todas as 9 áreas integradas em navegação por abas acessível (`role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-live="polite"`, `:focus-visible`): Mesa do Arquimago, Biblioteca Arcana, Academia, Conselho, Forja, Observatório, Configurações (com avançadas recolhidas em `<details>`), Diagnóstico (com ação corretiva inline) e Recuperação.
- Zero visualizadores de JSON cru no fluxo principal; zero dependência cotidiana do dashboard legado (mantido apenas como contingência autenticada).

### 2. Implementação Realizada
- `apps/dashboard/package.json` & `apps/dashboard/package-lock.json`: adicionados `@modelcontextprotocol/ext-apps@2.0.4`, `zod@^4.2.0` e `esbuild@^0.25.0`.
- `docs/rc6/RC6_DESIGN_SYSTEM.md`, `apps/dashboard/src/rc6/design-system.css`, `apps/dashboard/src/rc6/aux-pane-app.ts`.
- `scripts/build-rc6-mcp-apps.mjs`, `packages/mcp-server/rc6-aux-pane.html`, `packages/mcp-server/rc6-apps.mjs` e integração em `packages/mcp-server/pilot-app-bridge.mjs` e `packages/mcp-server/core-client.mjs`.

### 3. Testes Executados e Evidências
- `node scripts/build-rc6-mcp-apps.mjs`: gerado `packages/mcp-server/rc6-aux-pane.html` (`529431` bytes, `text/html;profile=mcp-app`).
- `npm.cmd --prefix apps/dashboard run typecheck`: `tsc --noEmit` concluído com código 0.
- `node --test tests/rc6-4-aux-pane-ui.test.mjs tests/rc6-3-reconciliation.test.mjs tests/rc6-2-native-interaction.test.mjs tests/rc5-connectivity.test.mjs`: **12/12 testes aprovados**.

---

## Marco RC6.5 — Inline Chat (NIC-01)

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento, typecheck e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Cartão interativo single-file MCP Apps (`@modelcontextprotocol/ext-apps@2.0.4`, CSP estrito `default-src 'none'`) para todos os 10 cenários pontuais (`project_consent`, `mission_approval`, `critical_operation`, `human_homologation`, `adjustment_request`, `knowledge_approval`, `mage_ascension`, `contract_change`, `git_sync`, `conflict_resolution`).
- Enforcement estrutural do contrato **NIC-01**:
  - `present_inline_decision` persiste a solicitação no Core (`POST /api/v1/interactions`) ANTES de retornar o cartão (`nic01.persistedBeforePresent === true`, `nic01.mustBeLastToolCall === true`, `nic01.endTurnNow === true`).
  - Superfície exclusivamente inline (`_meta.ui.resourceUri: 'ui://magicarchive/rc6-inline-card.html'`, sem `aux_pane`).
  - Prevenção de cliques duplicados e idempotência por `idempotencyKey`.
  - Suporte completo a `Aprovar`, `Recusar` e `Solicitar Ajustes` com observação e reidratação a partir do Core (`rc6_inline_get_status`).
  - `app.sendMessage` tratado exclusivamente como notificação auxiliar não fatal; separação rigorosa entre `visibility: ['app']` (`rc6_inline_submit_decision`) e confirmação local autenticada obrigatória em R2/R3/R4 (`awaiting_local_authorization` até `/authorize` por `local_user`).

### 2. Implementação Realizada
- `apps/dashboard/src/rc6/inline-card-app.ts`: UI Inline Chat com registro dos handlers antes de `app.connect()`, catálogo dos 10 cenários, bloqueio pós-decisão e aviso de confirmação local R2/R3/R4.
- `scripts/build-rc6-mcp-apps.mjs`: helper unificado `buildRc6Bundle`, `buildRc6InlineCardHtml()` e `buildAllRc6Apps()` gerando `packages/mcp-server/rc6-inline-card.html` (`519.738` bytes).
- `packages/mcp-server/rc6-apps.mjs` & `packages/mcp-server/pilot-app-bridge.mjs`: exposição de `present_inline_decision`, `rc6_inline_submit_decision`, `rc6_inline_get_status` e recurso `ui://magicarchive/rc6-inline-card.html`.

### 3. Testes Executados e Evidências
- `node scripts/build-rc6-mcp-apps.mjs` & `npm.cmd --prefix apps/dashboard run typecheck`: bundles compilados e `tsc --noEmit` aprovado com código 0.
- `node --test tests/rc6-5-inline-chat-nic01.test.mjs tests/rc6-4-aux-pane-ui.test.mjs tests/rc6-2-native-interaction.test.mjs`: **10/10 testes aprovados**.

---

## Marco RC6.6 — Custom Agents

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Separação explícita entre os 5 estados reais de especialistas (`cataloged`, `isSkillOnly`, `materialized`, `hostDiscovered`, `executableVerified`), sem confundir entrada catalogada com agente executável no host.
- Preservação do Arquimago (`guild.archmage`) como agente principal e dos 6 artífices ativos no cenário equivalente ao Fragmentos sem reconstruir a Fundação.
- Reconciliação idempotente para `.agents/agents/<id>.md` e `.agents/agents/<id>.manifest.json` + registro portátil `docs/magicarchive/agents/registry.json` sem expor segredos ou duplicar arquivos.
- Isolamento rigoroso impedindo projeção de `skill_only` e impedindo reativação/duplicação de especialistas obsoletos (`retired`, `superseded`, `disabled`, `archived`).
- Sonda real `probeHostAgentDiscovery` via CLI `agy agents` com correspondência exata de IDs (`listingContains`), retornando indisponibilidade honesta quando ausente.

### 2. Implementação Realizada
- `packages/adapter-antigravity/agent-reconciler.mjs`: `probeHostAgentDiscovery`, `inspectCustomAgents`, `reconcileActiveCustomAgents` reutilizando `agent-materializer.mjs`, `cli-transport.mjs`, `mages.mjs` e `safe-path.mjs`.
- `apps/local-service/services/http-authority.mjs` & `apps/local-service/server.mjs`: rotas `GET /api/v1/agents/status` e `POST /api/v1/agents/reconcile` (exigindo autoridade `local_user`).
- `tests/rc6-6-custom-agents.test.mjs`: suíte cobrindo 6 artífices + `skill_only` + `retired` + duplicado, sonda CLI exata e proteção HTTP `403` contra `project_agent`.

### 3. Testes Executados e Evidências
- `node --test tests/rc6-6-custom-agents.test.mjs tests/rc6-5-inline-chat-nic01.test.mjs tests/rc6-4-aux-pane-ui.test.mjs tests/rc6-3-reconciliation.test.mjs`: **10/10 testes aprovados**.

---

## Marco RC6.7 — Executor e Orquestração Adaptativa

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Detecção conservadora de capacidade efetiva (`detectEffectiveCapacity`): considera configuração de perfil, histórico observado e verificação real do host; degrada honestamente para `effectiveWorkers = 1` quando não comprovado (jamais simula paralelismo).
- Planejamento adaptativo DAG (`planExecutionWaves`): modos `sequential`, `parallel` e `hybrid`, dependências explícitas, detecção fail-closed de ciclos (`CYCLE_DETECTED`) e serialização automática de tarefas com `writeScope` sobreposto (`scopesOverlap`).
- Execução real com 4 workers como alvo de teste em onda paralela, registrando IDs independentes (`executionId`), slots, timestamps e análise sweep-line de sobreposição temporal (`computeConcurrencyEvidence`: `peakConcurrent`, `overlappingPairs`, `verifiedParallel`).
- Controle de orçamento (`maxTasks`, `maxDurationMs`, `maxRetries`), métricas de duração/retrabalho (`reworkCount`), cancelamento via `AbortSignal` e retomada idempotente via `resumeFrom` (`checkpoint`).

### 2. Implementação Realizada
- `packages/adapter-antigravity/adaptive-executor.mjs`: `scopesOverlap`, `detectEffectiveCapacity`, `planExecutionWaves`, `computeConcurrencyEvidence` e `runAdaptiveOrchestration`.
- `apps/local-service/services/http-authority.mjs` & `apps/local-service/server.mjs`: rotas `GET /api/v1/orchestration/capacity` e `POST /api/v1/orchestration/plan-waves`.
- `tests/rc6-7-adaptive-orchestrator.test.mjs`: prova de 4 workers paralelos reais, DAG híbrido com prevenção de conflitos, degradação honesta, cancelamento/retomada e rotas Core HTTP.

### 3. Testes Executados e Evidências
- `node --test tests/rc6-7-adaptive-orchestrator.test.mjs tests/rc6-6-custom-agents.test.mjs tests/rc6-3-reconciliation.test.mjs`: **9/9 testes aprovados**.

---

## Marco RC6.8 — Biblioteca Git

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Estrutura portátil canônica sob `docs/magicarchive/library/` cobrindo integralmente as 10 categorias (`mages`, `custom-agents`, `skills`, `dossiers`, `contracts`, `decrees`, `guardians`, `knowledge`, `mission-experiences`, `memories`) + `manifest.json` determinístico.
- Matriz de política transparente (`resolveGitSyncPolicy`): opt-in automático para novos projetos, respeito explícito à desativação (`disabled_by_user`), e migração assistida obrigatória (`migration_consent_required`) para projetos existentes sem consentimento prévio (sem publicação silenciosa).
- Validação profunda por conteúdo (`scanPortableContent`) bloqueando segredos, Bearer tokens, PATs, chaves privadas, cookies de sessão `ma_session=`, credenciais e estados locais privados mesmo quando embutidos em texto de conhecimento ou dossiês.
- Backup preventivo automático antes de sobrescritas, escrita idempotente, zero `commit`/`push` automático, reconciliação segura pós-pull preservando edições locais e sinalizando conflitos divergentes (`pending_human_decision`) sem perda de conhecimento.

### 2. Implementação Realizada
- `packages/project-kit/portability/git-library-sync.mjs`: `PORTABLE_LIBRARY_CATEGORIES`, `scanPortableContent`, `resolveGitSyncPolicy`, `exportPortableLibrary` e `reconcilePortableLibrary`.
- `apps/local-service/services/http-authority.mjs` & `apps/local-service/server.mjs`: rotas `GET /api/v1/library/git-sync/status`, `POST /api/v1/library/git-sync/export` e `POST /api/v1/library/git-sync/reconcile` (exigindo `local_user`).
- `tests/rc6-8-git-library-sync.test.mjs`: roundtrip Git real entre dois clones e repositório `--bare`, conflito divergente não destrutivo, backup preventivo, matriz de consentimento e testes negativos anti-segredos.

### 3. Testes Executados e Evidências
- `node --test tests/rc6-8-git-library-sync.test.mjs tests/rc6-7-adaptive-orchestrator.test.mjs tests/rc6-6-custom-agents.test.mjs tests/rc6-3-reconciliation.test.mjs`: **13/13 testes aprovados**.

---

## Marco RC6.9 — Forja e Unity

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Detecção real da versão do Unity Editor (`ProjectSettings/ProjectVersion.txt`), detecção e vinculação segura de múltiplas instâncias (`bindUnityEditorInstance`), bloqueio fail-closed para alvo de projeto errado (`UNITY_WRONG_PROJECT_BLOCKED`) e exigência de confirmação local em `compile`/`editmode`/`playmode`.
- Detecção somente-leitura de divergências na documentação (`detectUnityDocDivergences`) sem sobrescrever documentos do usuário.
- Operação degradada clara e não bloqueante quando o Editor está fechado (`degraded_editor_closed`) ou quando o workspace não é Unity (`non_unity_workspace`).
- Disponibilidade explícita da Forja operacional (`inspectForgeOperationalStatus`) distinguindo staging/ensaios ativos do sandbox opcional.

### 2. Implementação Realizada
- `packages/portal-unity/rc6-unity-coordinator.mjs`: `detectUnityDocDivergences`, `bindUnityEditorInstance`, `inspectUnityEnvironment` e `authorizeUnityOperation`.
- `packages/tool-forge/rc6-forge-status.mjs`: `inspectForgeOperationalStatus`.
- `apps/local-service/services/http-authority.mjs` & `apps/local-service/server.mjs`: rotas `GET /api/v1/unity/status`, `POST /api/v1/unity/authorize-operation` (`local_user`) e `GET /api/v1/forge/status`.

### 3. Testes Executados e Evidências
- `node --test tests/rc6-9-forge-unity.test.mjs tests/rc6-8-git-library-sync.test.mjs tests/rc6-4-aux-pane-ui.test.mjs`: **10/10 testes aprovados**.

---

## Marco RC6.10 — Integração do Fluxo de Missão

- **Estado de conclusão:** `CONCLUÍDO` (desenvolvimento e verificação automatizada concluídos em `2026-12-13`).

### 1. Requisitos Atendidos
- Fluxo único natural ponta a ponta sem exigir múltiplos prompts prévios de diagnóstico (`POST /api/v1/rc6/missions/natural-start`): recupera prontidão automática, seleciona especialistas por escopo preservando `guild.archmage`, planeja ondas DAG adaptativas, verifica Unity/Git e cria missão durável + cartão Inline Chat NIC-01 (`mission_approval`).
- Reflexo automático na Mesa do Arquimago (`open_magicarchive_panel` / `rc6_aux_pane_hydrate`).
- Apresentação de homologação (`presentHomologation` com `human_homologation` NIC-01), retomada da **mesma missão** após ajustes ou reinício (`resumeOrAdjustMission` com `sameMissionPreserved: true`) sem obrigar repetição de contexto.
- Arquivamento protegido por autoridade `local_user` (`archiveAndSyncMission`) com consumo único da homologação, captura de conhecimentos/experiências e exportação para a Biblioteca Git portátil.

### 2. Implementação Realizada
- `apps/local-service/services/rc6-mission-flow.mjs`: `openRc6MissionFlow` (`startNaturalMission`, `presentHomologation`, `resumeOrAdjustMission`, `archiveAndSyncMission`).
- `apps/local-service/services/http-authority.mjs` & `apps/local-service/server.mjs`: rotas `/api/v1/rc6/missions/{natural-start,homologation,resume,archive}` (`archive` restrita a `local_user`).
- `tests/rc6-10-mission-flow-e2e.test.mjs`: teste ponta a ponta real no Core cobrindo início natural, hidratação da Mesa do Arquimago, solicitação de ajustes na mesma missão, homologação autorizada, bloqueio `403` para agente no arquivamento, exportação Git e bloqueio de replay `409`.

### 3. Testes Executados e Evidências
- `node --test tests/rc6-10-mission-flow-e2e.test.mjs tests/rc6-9-forge-unity.test.mjs tests/rc6-8-git-library-sync.test.mjs tests/rc6-7-adaptive-orchestrator.test.mjs tests/rc6-5-inline-chat-nic01.test.mjs`: **16/16 testes aprovados**.

---

## Marco RC6.11 — Qualidade, Regressões e Entrega

- **Estado de conclusão:** `CONCLUÍDO` (verificação automatizada, testes negativos de segurança, empacotamento oficial RC6, documentação final e roteiro RC6.12 concluídos em `2026-12-13`, sem publicar `v1.0.0`).

### 1. Requisitos Atendidos
- Testes negativos de segurança (`tests/rc6-11-security-regressions.test.mjs`): cross-project `403`, bypass `local_user` em todas as rotas protegidas RC6 (`403`), replay de ticket `401`, CSRF `403`, drift de revisão/hash `409`, aprovação duplicada/reuso `409` e expiração real pós-TTL `409`.
- Atualização do empacotador oficial (`scripts/release/build-release.mjs` + `scripts/build-rc6-mcp-apps.mjs`) incluindo os artefatos `rc6-aux-pane.html`, `rc6-inline-card.html`, `rc6-apps.mjs`, `native-interaction`, `agent-reconciler`, `adaptive-executor`, `git-library-sync` e `rc6-unity-coordinator`.
- Publicação do Relatório de Segurança ([RC6_SECURITY_REPORT.md](./RC6_SECURITY_REPORT.md)), Relatório de Regressões e Limitações ([RC6_REGRESSION_REPORT.md](./RC6_REGRESSION_REPORT.md)), Guia de Atualização RC5 → RC6 ([RC6_UPGRADE_GUIDE.md](./RC6_UPGRADE_GUIDE.md)) e Roteiro Objetivo de Homologação Humana RC6.12 ([RC6_HUMAN_HOMOLOGATION.md](./RC6_HUMAN_HOMOLOGATION.md)).

### 2. Testes Executados e Artefatos Gerados
- Builds verificados: PowerShell syntax check (`exit 0`), `tsc --noEmit` (`exit 0`), `vite build` (`105` módulos), `rc6-aux-pane.html` (`529.431` bytes), `rc6-inline-card.html` (`519.738` bytes), `native-portal.html` (`1.136.600` bytes).
- `node --test tests/rc6-*.test.mjs tests/v6-n1-*.test.mjs tests/v6-n2-*.test.mjs tests/v6-close-02-schema.test.mjs tests/migrations-backup-release.test.mjs tests/rc2-hardening.test.mjs tests/companion-install.test.mjs tests/rc5-connectivity.test.mjs tests/v6-n7-a14-traceability.test.mjs`: **70/70 testes aprovados**.
- `node scripts/benchmark-v6-gate.mjs`: **`gates.passed: true`** (`9/9` checks).
- Pacotes oficiais em `dist-release/` (`535` arquivos no stage, `publication.state: "blocked"`):
  - `magicarchive-0.9.1-win-portable.zip` (SHA-256: `049ed1ed19b77b15b45e4c4552c3d4591e3486262a90efccf356cdad3577ba5b`)
  - `MagicArchive-Setup.exe` (SHA-256: `238745b926689a8268d579c59e6ce957972408c2d6971d45b5f308f1af0ae1bc`)

### 3. Pendências Exclusivamente Humanas (RC6.12)
- Execução dos 13 passos em [RC6_HUMAN_HOMOLOGATION.md](./RC6_HUMAN_HOMOLOGATION.md) no ambiente Antigravity real do Criador com o projeto *Fragmentos*.











