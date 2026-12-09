# MagicArchive V5.5.4 — A Continuidade Arcana (`magicarchive-post-pilot-v5.5.4`)

**Base congelada V5.5.3:** `magicarchive-post-pilot-v5.5` @ `7f726ef53f474458e4991f4787004469192a8dc5`  
**Branch V5.5.4:** `magicarchive-post-pilot-v5.5.4`  
**Versões alinhadas V5.5.4:** `core: 0.9.1`, `plugin: 0.9.1`, `upm: 0.9.1`, `storage schemaVersion: 40`, `postPilotRelease: "V5.5.4"`  
**Política de preservação:** Preserva integralmente `D01–D17`, os 108 requisitos normativos (`A01–UI14`), as 30 provas (`C01–C30`), `BL01–BL06` e os requisitos `P01–P53` da V5.5.

---

## 1. Baseline M0 (Congelado antes das alterações V5.5.4)

- **Commit base:** `7f726ef53f474458e4991f4787004469192a8dc5`
- **Versões iniciais observadas:** `package.json: 0.9.0`, `plugin.json: 0.9.0`, `schemaVersion: 39`
- **Suíte baseline (`node scripts/ci-run-tests.mjs`):** `331` testes executados — `329 pass`, `0 fail`, `2 skipped` (`duration_ms: 305767`)
- **Reprodução isolada dos defeitos do piloto em M0:**
  - **Contratos MCP opacos (`definitions.mjs`):** 26 parâmetros `type: 'object'` sem propriedades + 2 arrays `items: { type: 'object' }` sem propriedades (`review_regeneration_learning.reviews`, `simulate_foundation_routing.cases`) + enums ausentes em 10+ ferramentas + 2 ferramentas duplicadas em `bridgeTools` (`get_project_activation`, `request_project_consent`) + `executar_verificador` bloqueando `timeoutMs`/`batchMethod`/`testFilter`/`testMode` + erro não estruturado em `record_candidate_install`.
  - **Verificadores (`registry.mjs` / `runner.mjs`):** `sugerir_verificadores` em `Assets/Fragmentos/Tools/PixelArtStudio/Editor/PixelArtStudioWindow.cs` sugeriu 7 checkers, dos quais 3 falharam com `SCOPE_OUTSIDE_ALLOWED_ROOTS` (`knowledge-integrity`, `unity-contract-json`, `regression-incidents`).
  - **Métricas (`metrics/index.mjs`):** `computeMetrics` retornou `executionDurationMs: 0`, `waitingDurationMs: 0`, `correctionsTotal: 0` sem execuções observadas e somou `foundation_discover` (`1.700.000` bytes) dentro de `contextBytesReturned` (`1.724.000` bytes).
  - **Hooks (`observe.mjs` / `hooks.json`):** Sem `observer-binding.json` (instalações globais via instalador) ou `MAGICARCHIVE_DATA`, eventos de hook eram descartados silenciosamente e gravavam `runId: 'unattributed'` sem correlação.
  - **Missões (`missions.mjs`) e Academia (`lifecycle.mjs` / `learning-curation.mjs`):** `STALE_BASELINE` catch-22 ao editar arquivos em `executing`; `blocked` sem plano sem diagnóstico de recuperação; `propose_candidate` exigindo `alternatives` exclusivamente como string; `capture_learning_proposal` restrito a recibos `core_file_sha256_v1`; `record_opinion`/`record_resolution` sem detecção de parecer simulado pelo mesmo agente; reabertura indevida de perguntas já reconhecidas em `revise_mission_plan`.
  - **Guardiões (`server.mjs` `/api/snapshot`):** `guild.guardian` (protocolo universal do serviço) aparecendo com `hostDiscovered.confirmed: false` ao lado de `guardiao-unity-contratos`.
  - **Evolução incremental (`regeneration.mjs`):** `plan_foundation_regeneration` forçava redescoberta/recomposição global; `getRegenerationPlan` referenciava `e.kind`, `e.customizedExternally` e `plan.candidateProposalHash` inexistentes.

---

## 2. Matriz de Evidência do Piloto → Causa Raiz → Correção → Teste de Regressão

| Evidência do Piloto | Causa Raiz Confirmada no Código | Marco / Correção Implementada | Teste de Regressão |
|---|---|---|---|
| Falhas em `revise_mission_plan`, `register_plan`, `open_mission_question`, `report_checkpoint`, `request_help`, `record_opinion`, `record_resolution`, `propose_candidate`, `finish_run` | `definitions.mjs` declarava `obj` opaco (`{type:'object'}`), omitia enums e `core-client.mjs` validava só topo | **M1 (`tested_automated`):** Schemas completos + `schema-validator.mjs` recursivo + erros acionáveis (`field`, `expected`, `hint`) + deduplicação em `pilot-app-bridge.mjs` | `tests/v554-m1-mcp-contracts.test.mjs` |
| `planVersion: null` e missão em `blocked` sem caminho claro de recuperação; loop `STALE_BASELINE` | `missions.mjs:88` bloqueava revisão em `blocked`, `validated` era inalcançável e `revise` reabria perguntas já reconhecidas | **M2 (`tested_automated`):** `diagnostics` em `resume_mission`, `retrospective: true` sem fabricar histórico, `manual-evidence` + `/validate`, preservação de ACKs e mensagem acionável em `STALE_BASELINE` | `tests/v554-m2-mission-lifecycle.test.mjs` |
| 3 aprendizados identificados, 0 persistidos; erro em `propose_candidate` | `lifecycle.mjs:43` exigia `alternatives` string e `capture_learning_proposal` aceitava apenas `core_file_sha256_v1` | **M3 (`tested_automated`):** Migration `v40` (`learning_experience_proposals`), captura estruturada com deduplicação, `fact`/`hypothesis` sem auto-promoção, filtro por `missionId` e `alternatives` string\|array | `tests/v554-m3-academy-learning.test.mjs` |
| Conselho sem rastreio de parecer simulado vs independente; retomada de consultas | `lifecycle.mjs` não comparava ator/sessão/run entre solicitante e parecerista | **M4 (`tested_automated`):** Classificação `sameAgentAsRequester` / `independentEvaluation` / `simulated_by_primary_agent` e preservação de divergências após `record_resolution` | `tests/v554-m4-council-questions.test.mjs` |
| 3 de 7 verificadores sugeridos falharam com `SCOPE_OUTSIDE_ALLOWED_ROOTS`; `guild.guardian` `confirmed: false` | `suggestCheckersWithReasons` ignorava `allowedRoots`; `/api/snapshot` tratava protocolo de serviço como skill de host | **M5 (`tested_automated`):** `recommendedScope` válido + metadados completos + taxonomia de 6 vereditos + papéis distintos `universal_service_protocol` vs `project_guardian_skill` | `tests/v554-m5-verifiers-guardians.test.mjs` |
| `hookEvents: 0`, durações/correções `0`, `contextBytesReturned: 1.791.541` | `observe.mjs` descartava eventos sem `MAGICARCHIVE_DATA`; `metrics/index.mjs` zerava ausentes e somava reads internos do Core | **M6 (`tested_automated`):** Resolução `MAGICARCHIVE_PLUGIN_DATA` / `%LOCALAPPDATA%` verificado em `observe.mjs`, correlação `session_bindings`, `hookDiagnostics`, `null` para indisponíveis e separação `contextBytesReturned` vs `internalCoreBytesRead` | `tests/v554-m6-hooks-telemetry.test.mjs` |
| `gap:unmapped-impact` sem fluxo localizado para `PixelArtStudio` | `plan_foundation_regeneration` só fazia redescoberta total; bugs em `regeneration.mjs:250,257` | **M7 (`tested_automated`):** `incremental-evolution.mjs` + `propose_incremental_evolution` / `list_incremental_evolutions` + `/api/foundation/evolution/apply` + correção `getRegenerationPlan` | `tests/v554-m7-incremental-evolution.test.mjs` |
| Preservação e retomada da Missão 1 (`9ed436a8-...`, schema v39) | Necessidade de migração `v39→v40` sem fabricar histórico e guia operacional | **M8 (`tested_automated`):** Migração segura `v39→v40`, backup/rollback verificados, recuperação completa da Missão 1 em fixture isolada + guia `V5_5_4_UPGRADE_AND_RECOVERY.md` | `tests/v554-m8-upgrade-and-mission-recovery.test.mjs` |
| Homologação E2E sintética e pacote Windows V5.5.4 (`0.9.1`) | Necessidade de prova integral MCP stdio + Core HTTP + instalador atualizado | **M9 (`tested_automated`, host real `pending_user`):** Ciclo integral E2E via MCP stdio, builds, `agy plugin validate --strict` e `MagicArchive-Setup.exe` `0.9.1` | `tests/v554-m9-synthetic-mission-e2e.test.mjs` |

---

## 3. Estado dos Marcos (M0–M9)

| Marco | Estado | Evidência Principal | Limitação / Nota |
|---|---|---|---|
| M0 | Concluído | `3f726ef`, suíte baseline `329 pass / 0 fail / 2 skip` | — |
| M1 | `tested_automated` | `667d693`, `tests/v554-m1-mcp-contracts.test.mjs` | Host Antigravity real `pending_user` |
| M2 | `tested_automated` | `79308a4`, `tests/v554-m2-mission-lifecycle.test.mjs` | Critério técnico nativo continua `file_sha256` + `manual-evidence` |
| M3 | `tested_automated` | `390afbc`, `tests/v554-m3-academy-learning.test.mjs` | Propostas aguardam revisão humana; sem auto-promoção |
| M4 | `tested_automated` | `78a9b0c`, `tests/v554-m4-council-questions.test.mjs` | Subagentes independentes reais ficam para V6 |
| M5 | `tested_automated` | `57c0178`, `tests/v554-m5-verifiers-guardians.test.mjs` | Batchmode Unity depende de Editor local |
| M6 | `tested_automated` | `223d477`, `tests/v554-m6-hooks-telemetry.test.mjs`, `agy plugin validate --strict` | `tokens`/`quota` permanecem `unavailable` sem API oficial do host |
| M7 | `tested_automated` | `2b63974`, `tests/v554-m7-incremental-evolution.test.mjs` | Materialização exige decisão humana local |
| M8 | `tested_automated` | `c5ca61e`, `tests/v554-m8-upgrade-and-mission-recovery.test.mjs`, `V5_5_4_UPGRADE_AND_RECOVERY.md` | Retomada do DB ativo do Fragmentos ocorre após instalação pelo usuário |
| M9 | `tested_automated` | `tests/v554-m9-synthetic-mission-e2e.test.mjs`, `ci-run-tests.mjs`, `build-release.mjs` | Homologação no host desktop Antigravity + Unity 2022 é `pending_user` |

---

## 4. Auditoria de Preservação Normativa

- **17 Decisões (`D01–D17`):** Preservadas integralmente (nenhum executor externo, nenhuma API de inferência, nenhum vector DB, nenhum auto-aprovamento ou auto-promoção).
- **108 Requisitos (`A01–UI14`) e 30 Provas (`C01–C30`):** Preservados sem regressões; `C01–C30` permanecem `not_executed` até homologação em host real.
- **Requisitos `P01–P53` da V5.5:** Preservados integralmente e estendidos pelo delta V5.5.4.
- **Isolamento:** Nenhuma modificação no repositório ativo `Fragmentos` / Pixel Art Studio nem no banco de dados local ativo do usuário.

---

## 5. Backlog Fundamentado para V6 — O Conselho Supremo

1. **Orquestração multiagente nativa & Custom Agents (V6):** Integrar o rastreio de proveniência criado no M4 (`independentEvaluation`, `effectiveProvenanceKind`) ao despacho real de Custom Agents / Swarm com workspaces isolados (`O05`–`O09`).
2. **Avaliação comportamental automática na Academia (V6/V7):** Conectar os itens `accepted_for_staging` de `learning_experience_proposals` (M3) a suítes reservadas (`AC06`) e gate de promoção (`B08`) com comparação controlada A/B.
3. **Verificadores EditMode/PlayMode integrados ao critério de missão (`pending_checker`, M2/M5):** Permitir que `check_mission_criterion` valide recibos assinados de `unity-editor-compile` e `unity-editor-references` além de `file_sha256`.
4. **UI do Dashboard / Portal Nativo para Evolução Incremental e Curadoria de Experiências:** Expor cartões de aprovação local para `foundation_incremental_proposals` (M7) e `learning_experience_proposals` (M3) dentro da Biblioteca Arcana nativa.
5. **Telemetria oficial de tokens/cota do host (`AC09`–`AC10`):** Consumir contadores oficiais caso o Antigravity passe a expor API JSON verificável de uso por sessão/modelo.
