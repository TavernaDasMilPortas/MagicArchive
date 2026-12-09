# MagicArchive V5.5.4 — A Continuidade Arcana (`magicarchive-post-pilot-v5.5.4`)

**Base congelada V5.5.3:** `magicarchive-post-pilot-v5.5` @ `7f726ef53f474458e4991f4787004469192a8dc5`  
**Branch V5.5.4:** `magicarchive-post-pilot-v5.5.4`  
**Política de preservação:** Preserva integralmente `D01–D17`, os 108 requisitos normativos (`A01–UI14`), as 30 provas (`C01–C30`), `BL01–BL06` e os requisitos `P01–P53` da V5.5.

---

## 1. Baseline M0 (Congelado antes das alterações V5.5.4)

- **Commit base:** `7f726ef53f474458e4991f4787004469192a8dc5`
- **Versões iniciais observadas:** `package.json: 0.9.0`, `plugin.json: 0.9.0`, `schemaVersion: 39`
- **Suíte baseline (`node scripts/ci-run-tests.mjs`):** `331` testes executados — `329 pass`, `0 fail`, `2 skipped` (`duration_ms: 305767`)
- **Reprodução isolada dos defeitos do piloto em M0:**
  - **Contratos MCP opacos (`definitions.mjs`):** 26 parâmetros `type: 'object'` sem propriedades + 2 arrays `items: { type: 'object' }` sem propriedades (`review_regeneration_learning.reviews`, `simulate_foundation_routing.cases`) + enums ausentes em 10+ ferramentas + 2 ferramentas duplicadas em `bridgeTools` (`get_project_activation`, `request_project_consent`) + `executar_verificador` bloqueando `timeoutMs`/`batchMethod`/`testFilter`/`testMode` + ferramenta inoperante `record_candidate_install` exposta.
  - **Verificadores (`registry.mjs` / `runner.mjs`):** `sugerir_verificadores` em `Assets/Fragmentos/Tools/PixelArtStudio/Editor/PixelArtStudioWindow.cs` sugeriu 7 checkers, dos quais 3 falharam com `SCOPE_OUTSIDE_ALLOWED_ROOTS` (`knowledge-integrity`, `unity-contract-json`, `regression-incidents`).
  - **Métricas (`metrics/index.mjs`):** `computeMetrics` retornou `executionDurationMs: 0`, `waitingDurationMs: 0`, `correctionsTotal: 0` sem execuções observadas e somou `foundation_discover` (`1.700.000` bytes) dentro de `contextBytesReturned` (`1.724.000` bytes).
  - **Hooks (`observe.mjs` / `hooks.json`):** Sem `observer-binding.json` (instalações globais via instalador) ou `MAGICARCHIVE_DATA`, eventos de hook são descartados silenciosamente e sempre gravam `runId: 'unattributed'`.
  - **Missões (`missions.mjs`) e Academia (`lifecycle.mjs` / `learning-curation.mjs`):** `STALE_BASELINE` catch-22 ao editar arquivos em `executing` para satisfazer `file_sha256`; `blocked` sem plano sem diagnóstico de recuperação; `propose_candidate` exigindo `alternatives` exclusivamente como string; `capture_learning_proposal` restrito a recibos `core_file_sha256_v1`; `record_opinion`/`record_resolution` sem detecção de parecer simulado pelo mesmo agente.
  - **Guardiões (`server.mjs` `/api/snapshot`):** `guild.guardian` (protocolo universal do serviço) aparecendo com `hostDiscovered.confirmed: false` ao lado de `guardiao-unity-contratos`.
  - **Evolução incremental (`regeneration.mjs`):** `plan_foundation_regeneration` força redescoberta/recomposição global; `getRegenerationPlan` referencia `e.kind`, `e.customizedExternally` e `plan.candidateProposalHash` inexistentes.

---

## 2. Matriz de Evidência do Piloto → Causa Raiz → Correção → Teste de Regressão

| Evidência do Piloto | Causa Raiz Confirmada no Código | Marco / Correção Alvo | Teste de Regressão |
|---|---|---|---|
| Falhas em `revise_mission_plan`, `register_plan`, `open_mission_question`, `report_checkpoint`, `request_help`, `record_opinion`, `record_resolution`, `propose_candidate`, `finish_run` | `definitions.mjs` declarava `obj` opaco (`{type:'object'}`), omitia enums e `core-client.mjs` validava só topo | M1: Schemas completos + validador recursivo + erros estruturados + deduplicação `pilot-app-bridge.mjs` | `tests/v554-m1-mcp-contracts.test.mjs` |
| `planVersion: null` e missão em `blocked` sem caminho claro de recuperação | `missions.mjs:88` bloqueia revisão em `blocked`, `checkCriterion` cria catch-22 de `STALE_BASELINE` e `validated` é inalcançável | M2: Diagnóstico em `resume_mission`, revisão retrospectiva segura, resolução `STALE_BASELINE` intra-escopo, fechamento auditável | `tests/v554-m2-mission-lifecycle.test.mjs` |
| 3 aprendizados identificados, 0 persistidos; erro em `propose_candidate` | `lifecycle.mjs:43` exige `alternatives` string e `capture_learning_proposal` aceita apenas `core_file_sha256_v1` | M3: Migration v40 (`learning_experience_proposals`), captura estruturada com deduplicação e filtro por `missionId`, suporte string/array em `alternatives` | `tests/v554-m3-academy-learning.test.mjs` |
| Conselho sem rastreio de parecer simulado vs independente; perguntas persistentes | `lifecycle.mjs` não compara ator/sessão/run entre solicitante e parecerista | M4: Classificação de proveniência (`simulated_by_primary_agent` vs `distinct_agent_opinion`), preservação de divergências e retomada cross-session | `tests/v554-m4-council-questions.test.mjs` |
| 3 de 7 verificadores sugeridos falharam com `SCOPE_OUTSIDE_ALLOWED_ROOTS`; `guild.guardian` `confirmed: false` | `suggestCheckersWithReasons` ignora `allowedRoots`; `/api/snapshot` trata protocolo de serviço como skill de host | M5: `recommendedScope` compatível + metadados completos + taxonomia de 6 vereditos + distinção de protocolo de serviço vs skill | `tests/v554-m5-verifiers-guardians.test.mjs` |
| `hookEvents: 0`, durações/correções `0`, `contextBytesReturned: 1.791.541` | `observe.mjs` descarta eventos sem `MAGICARCHIVE_DATA`; `metrics/index.mjs` zera ausentes e soma reads internos do Core | M6: Resolução segura em `observe.mjs`, correlação de sessão/missão, `null` explícito para indisponíveis, separação `contextBytesReturned` vs `internalCoreBytesRead` | `tests/v554-m6-hooks-telemetry.test.mjs` |
| `gap:unmapped-impact` sem fluxo localizado para `PixelArtStudio` | `plan_foundation_regeneration` só faz redescoberta total; bugs em `regeneration.mjs:250,257` | M7: Motor `incremental-evolution.mjs` com análise comparativa (expandir vs novo especialista) e aprovação local | `tests/v554-m7-incremental-evolution.test.mjs` |
| Preservação e retomada da Missão 1 (`9ed436a8-...`, schema v39) | Necessidade de migração v39→v40 sem fabricar histórico e guia operacional | M8: Migração segura v39→v40, backup/restore e suíte de recuperação da Missão 1 | `tests/v554-m8-upgrade-and-mission-recovery.test.mjs` |
| Homologação E2E sintética e pacote Windows V5.5.4 (`0.9.1`) | Necessidade de prova integral MCP stdio + Core HTTP + instalador atualizado | M9: Suíte E2E sintética, docs atualizados e `dist-release/` v0.9.1 | `tests/v554-m9-synthetic-mission-e2e.test.mjs` |

---

## 3. Estado dos Marcos (M0–M9)

- **M0:** Concluído (`7f726ef`, 329 pass / 0 fail / 2 skip, defeitos reproduzidos em isolamento).
- **M1–M9:** Pendentes / em execução sequencial.
