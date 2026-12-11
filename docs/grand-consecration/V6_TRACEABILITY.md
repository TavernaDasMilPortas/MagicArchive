# V6_TRACEABILITY — Matriz de Rastreabilidade V6 (M0–M7)

**Branch:** `magicarchive-post-pilot-v6`
**Base reconciliada:** `9cfac55cc0461d7d2e75e40315048c3835a513ce` (sobre `ca38e20` + hotfixes locais V5.5.4)
**Política normativa:** Preserva integralmente `D01–D17`, os 108 requisitos originais (`A01–UI14` em `TRACEABILITY.md`), `C01–C30`, `BL01–BL06` e `F01–F27`. Os marcos V6 `M0–M7` são frentes de evolução V6 e não substituem `M01–M11`.

## Matriz de Fatias V6 (M0–M7)

| Fatia V6 | ADRs V6 | Regressões / Normativos afetados | Arquivos / Testes alvo | Status | Evidência / Prova |
|---|---|---|---|---|---|
| **M0.1** | D-V6-01, D-V6-14 | A07, A10, R-V6-01 | `magicarchive-post-pilot-v6`, hotfixes V5.5.4, `tests/v554-academy-candidate-flow.test.mjs`, `tests/v554-hotfix-dashboard.test.mjs` | `implemented_tested` | Commit `9cfac55` (push confirmado), 3/3 hotfix tests pass |
| **M0.2** | D-V6-01, D-V6-06, D-V6-11, D-V6-13, D-V6-14 | A07, A10, R-V6-01, R-V6-02, R-V6-10 | `docs/grand-consecration/V6_*.md`, `tests/v6-m0-regressions.test.mjs`, `tests/v080-semantic-foundation.test.mjs` | `implemented_tested` | Dashboard `typecheck`+`build` pass; baseline `node --test --test-concurrency=4` 346 pass / 1 fail (`v080-semantic-foundation.test.mjs` dummy `'abc123'` hash, corrigido e verificado 5/5 pass) / 2 skip; `v6-m0-regressions.test.mjs` 4/4 pass |
| **M0.3** | D-V6-01, D-V6-05, D-V6-10, D-V6-14 | M03, M06, B01, R-V6-04 | `packages/mcp-server/definitions.mjs`, `packages/mcp-server/schema-validator.mjs`, `apps/local-service/services/missions.mjs`, `apps/local-service/services/learning-curation.mjs`, `packages/domain/lifecycle.mjs`, `tests/v6-m0-3-mcp-contracts.test.mjs` | `implemented_tested` | `22/22 pass` (`v6-m0-3-mcp-contracts`, `v6-m0-regressions`, `missions`, `v554-m1-mcp-contracts`, `v554-m3-academy-learning`, `v080-semantic-foundation`) |
| **M0.4** | D-V6-01, D-V6-04, D-V6-09 | M03, M06, M07, A09, R-V6-04 | `apps/local-service/services/missions.mjs`, `apps/dashboard/src/api.ts`, `apps/dashboard/src/components/PersistentMissionsPanel.tsx`, `tests/v6-m0-4-mission-closure.test.mjs` | `implemented_tested` | `10/10 pass` (`v6-m0-4-mission-closure`, `v554-m2-mission-lifecycle`, `v554-hotfix-dashboard`, `missions`) + dashboard `typecheck`/`build` exit 0 |
| **M0.5** | D-V6-01, D-V6-02, D-V6-06, D-V6-11, D-V6-14 | A05, M01, M11, UI01–UI14, R-V6-05, R-V6-10 | `docs/grand-consecration/V6_CAPABILITIES.md`, `packages/diagnostics/capabilities.mjs`, `tests/v6-m0-5-capabilities.test.mjs` | `implemented_tested` | `5/5 pass` (`v6-m0-5-capabilities`, `diagnostics`) + probes não invasivos `agy 1.5.27` (`documented_help_only`, runtime `not_tested`) |
| **M0.6** | D-V6-08, D-V6-14 | A04, A07, A08, A10, R-V6-11 | `packages/project-kit/project-identity.mjs`, `packages/project-kit/portability/library-bundle.mjs`, `tests/v6-m0-6-portability.test.mjs` | `implemented_tested` | `v6-m0-6-portability` (`2/2 pass`), `v554-m8-upgrade-and-mission-recovery` (`1/1 pass`), `v4-project-identity` (`1/1 pass`), `v4-shared-authority` (`1 skip OpenSSL`) |
| **M1.1** | D-V6-02, D-V6-03, D-V6-14 | G01–G03, M01, B05 | `packages/domain/mages.mjs`, `packages/project-kit/importer.mjs`, `tests/v6-m1-1-mage-catalog.test.mjs` | `implemented_tested` | `8/8 pass` (`v6-m1-1-mage-catalog`, `importer`, `v554-m7-incremental-evolution`, `v554-post-recovery-fixes`) |
| **M1.2** | D-V6-02, D-V6-08, D-V6-10 | E01–E12, R-V6-03 | `packages/project-kit/foundation/incremental-evolution.mjs`, `tests/v6-m1-2-entity-composition.test.mjs` | `implemented_tested` | `7/7 pass` (`v6-m1-2-entity-composition`, `v554-m7-incremental-evolution`, `v554-post-recovery-fixes`, `v554-m8-upgrade-and-mission-recovery`) |
| **M1.3** | D-V6-02, D-V6-14 | M01, M11, R-V6-05 | `packages/adapter-antigravity/agent-materializer.mjs`, `tests/v6-m1-3-agent-materializer.test.mjs` | `implemented_tested` | `5/5 pass` (`v6-m1-3-agent-materializer`, `v6-m1-1-mage-catalog`) |
| **M1.4** | D-V6-02, D-V6-03 | B05–B09, O01–O05 | `apps/local-service/services/temporary-mages.mjs`, `packages/domain/mages.mjs`, `apps/dashboard/src/types.ts`, `apps/dashboard/src/components/EntitiesPanel.tsx`, `tests/v6-m1-4-temporary-mages.test.mjs` | `implemented_tested` | `4/4 pass` (`v6-m1-4-temporary-mages`, `v554-hotfix-dashboard`) + dashboard `typecheck`/`build` exit 0 |
| **M2.1** | D-V6-04 | A09, M07, M10, BL06, R-V6-06 | `apps/local-service/services/policy.mjs`, `tests/v6-m2-1-policy-autonomy.test.mjs` | `implemented_tested` | `7/7 pass` (`v6-m2-1-policy-autonomy`, `operations`, `operations-service`) |
| **M2.2** | D-V6-05, D-V6-06 | O01–O05, AC09 | `packages/project-kit/delegation/strategy.mjs`, `tests/v6-m2-2-oracle-strategy.test.mjs` | `implemented_tested` | `10/10 pass` (`v6-m2-2-oracle-strategy`, `orchestration-dag`, `missions`) |
| **M2.3** | D-V6-07 | M10, O01–O05, R-V6-06 | `apps/local-service/services/council.mjs`, `tests/v6-m2-3-council-correspondence.test.mjs` | `implemented_tested` | `3/3 pass` (`v6-m2-3-council-correspondence`, `v554-m4-council-questions`) |
| **M2.4** | D-V6-06, D-V6-11, D-V6-13 | AC09–AC13, BL03, R-V6-12 | `apps/local-service/services/assisted-quota.mjs`, `apps/dashboard/src/components/PersistentMissionsPanel.tsx`, `tests/v6-m2-4-quota-efficiency.test.mjs` | `implemented_tested` | `5/5 pass` (`v6-m2-4-quota-efficiency`, `assisted-quota`, `v554-hotfix-dashboard`) + dashboard `typecheck`/`build` exit 0 |
| **M3.1** | D-V6-01, D-V6-14 | M04, M08, M09, R-V6-05 | `packages/adapter-antigravity/adapter.mjs`, `tests/v6-m3-1-adapter-hooks.test.mjs` | `implemented_tested` | `node --test tests/v6-m3-1-adapter-hooks.test.mjs tests/v554-m6-hooks-telemetry.test.mjs tests/communication.test.mjs` (4/4 pass) |
| **M3.2** | D-V6-01, D-V6-02, D-V6-14 | M01, M02, BL02, R-V6-05 | `packages/adapter-antigravity/dispatch.mjs`, `adapter.mjs`, `tests/v6-m3-2-dispatch.test.mjs` | `implemented_tested` | `node --test tests/v6-m3-2-dispatch.test.mjs tests/v6-m3-1-adapter-hooks.test.mjs tests/v6-m1-3-agent-materializer.test.mjs` (4/4 pass) |
| **M3.3** | D-V6-05, D-V6-06, D-V6-14 | M01, O01–O05, BL02 | `packages/adapter-antigravity/swarm-gate.mjs`, `adapter.mjs`, `tests/v6-m3-3-swarm-gate.test.mjs` | `implemented_tested` | `node --test tests/v6-m3-3-swarm-gate.test.mjs tests/v6-m3-2-dispatch.test.mjs tests/v6-m2-2-oracle-strategy.test.mjs` (5/5 pass) |
| **M3.4** | D-V6-11, D-V6-14 | M11, UI01–UI14 | `packages/adapter-antigravity/native-handshake.mjs`, `packages/mcp-server/pilot-app-bridge.mjs`, `tests/v6-m3-4-native-handshake.test.mjs` | `implemented_tested` | `node --test tests/v6-m3-4-native-handshake.test.mjs tests/v6-m3-3-swarm-gate.test.mjs tests/v6-m3-2-dispatch.test.mjs tests/v6-m3-1-adapter-hooks.test.mjs tests/v6-m0-5-capabilities.test.mjs` (7/7 pass) |
| **M4.1** | D-V6-04, D-V6-08 | O01–O08, R-V6-04 | `packages/project-kit/delegation/dag-replan.mjs`, `apps/local-service/services/dag-coordination.mjs`, `tests/v6-m4-1-dag-failover.test.mjs` | `hardening_ci_pending` | `node --test tests/v6-m4-1-dag-failover.test.mjs tests/orchestration-dag.test.mjs tests/operations.test.mjs tests/missions.test.mjs` (historical 12/12 pass); `7e6a718`, `d30cae1`: missing handler never reports success; canonical handler integration and CI pending |
| **M4.2** | D-V6-08 | A08, O06–O08, R-V6-07 | `packages/project-kit/safe-path.mjs`, `apps/local-service/services/safe-leases.mjs`, `tests/v6-m4-2-safe-leases.test.mjs` | `implemented_tested` | `node --test tests/v6-m4-2-safe-leases.test.mjs tests/delegation.test.mjs tests/v6-m4-1-dag-failover.test.mjs` (4/4 pass) |
| **M4.3** | D-V6-08 | O06–O10, R-V6-07 | `apps/local-service/services/managed-worktrees.mjs`, `tests/v6-m4-3-managed-worktrees.test.mjs` | `implemented_tested` | `node --test tests/v6-m4-3-managed-worktrees.test.mjs tests/integration-worktree.test.mjs` (2/2 pass) |
| **M4.4** | D-V6-08, D-V6-12 | P01–P06, BL04, R-V6-07 | `packages/portal-unity/coordination.mjs`, `tests/v6-m4-4-unity-coordination.test.mjs` | `implemented_tested` | `node --test tests/v6-m4-4-unity-coordination.test.mjs tests/portal-unity.test.mjs tests/unity-integration.test.mjs` (5/5 pass) |
| **M5.1** | D-V6-09 | P01–P05, R-V6-08 | `packages/project-kit/checkers/guardian-gate.mjs`, `runner.mjs`, `tests/v6-m5-1-checkers.test.mjs` | `implemented_tested` | `node --test tests/v6-m5-1-checkers.test.mjs tests/checkers.test.mjs` (4/4 pass) |
| **M5.2** | D-V6-07, D-V6-09 | A09, BL06, R-V6-06, R-V6-08 | `apps/local-service/services/evaluations.mjs`, `chamber.mjs`, `tests/v6-m5-2-chamber-evaluations.test.mjs` | `implemented_tested` | `node --test tests/v6-m5-2-chamber-evaluations.test.mjs tests/evaluations.test.mjs tests/v081-evals.test.mjs` (4/4 pass) |
| **M5.3** | D-V6-08, D-V6-09, D-V6-12 | P01–P06, P12, BL04, R-V6-08 | `packages/portal-unity/capabilities.mjs`, `tests/v6-m5-3-unity-portal.test.mjs` | `implemented_tested` | `node --test tests/v6-m5-3-unity-portal.test.mjs tests/portal-unity.test.mjs tests/unity-integration.test.mjs tests/v6-m4-4-unity-coordination.test.mjs` (6/6 pass) |
| **M5.4** | D-V6-12 | P07–P11, BL01, R-V6-09 | `apps/local-service/services/tool-forge.mjs`, `forge-mission-use.mjs`, `tests/v6-m5-4-tool-forge.test.mjs` | `implemented_tested` | `node --test tests/v6-m5-4-tool-forge.test.mjs tests/forge-mission-use.test.mjs tests/tool-forge.test.mjs tests/forge-sandbox.test.mjs` (6/6 pass) |
| **M6.1** | D-V6-03, D-V6-10 | B01–B12, R-V6-02 | `apps/local-service/services/academy-graduation.mjs`, `tests/v6-m6-1-academy-graduation.test.mjs` | `implemented_tested` | `node --test tests/v6-m6-1-academy-graduation.test.mjs tests/v6-m5-2-chamber-evaluations.test.mjs tests/evaluations.test.mjs` (3/3 pass) |
| **M6.2** | D-V6-10 | E01–E12, B01–B12, R-V6-03 | `apps/local-service/services/continuous-improvement.mjs`, `apps/local-service/server.mjs`, `LivingLibraryPanel.tsx`, targeted tests | `integrated_read_only_ci_pending` | `3d32beb`–`ec8c13f`: project-scoped evidence, read-only HTTP/UI, regression tests; mutation integration pending |
| **M6.3** | D-V6-11 | UI01–UI14, R-V6-10 | `apps/dashboard/src/v6Labels.ts`, `ActionCenterBanner.tsx`, `App.tsx`, `tests/v6-m6-3-dashboard-ux.test.mjs` | `implemented_tested` | `typecheck` + `vite build` + `v6-m6-3` + `v554-hotfix-dashboard` (3/3 pass) |
| **M6.4** | D-V6-11, D-V6-13 | AC09–AC13, BL03, R-V6-12 | `packages/project-kit/metrics/honest-observatory.mjs`, `apps/local-service/server.mjs`, `apps/dashboard/src/components/ObservatoryPanel.tsx`, `tests/v6-m6-4-observatory.test.mjs`, `tests/v554-m6-hooks-telemetry.test.mjs` | `integrated_ci_pending` | `5f04d3e`–`ae34017`: Core HTTP projection + UI + targeted regressions; CI and host proof remain pending |
| **M6.5** | D-V6-11, D-V6-14 | G01–G12, UI01–UI14, R-V6-11 | `packages/project-kit/portability/library-bundle.mjs`, `tests/v6-m0-6-portability.test.mjs`, Transfer Portal UI (pending) | `hardening_ci_pending` | `eead903`–`592a929`: manifest allowlist, verified copies, rollback snapshot, regression tests; offline UI, crash recovery and actual transfer pending |
| **M7.1** | D-V6-01–D-V6-14 | R-V6-01–R-V6-12, A07, A10 | `tests/`, `scripts/ci-run-tests.mjs`, `scripts/release/build-release.mjs` | `pending` | — |
| **M7.2** | D-V6-01, D-V6-02, D-V6-14 | BL02–BL04, C01–C30 | Host Antigravity real autorizado | `pending` | — |
| **M7.3** | D-V6-11, D-V6-14 | C01–C30, R-V6-11 | Validação UX humana e transferência entre PCs | `pending` | — |
| **M7.4** | D-V6-01–D-V6-14 | A01, BL05, BL06, C01–C30 | Auditoria final, `docs/`, candidato empacotado (sem publicar/instalar) | `pending` | — |

## Matriz de fechamento V6

A matriz M0–M7 acima permanece como registro histórico de testes de módulos. A rastreabilidade de integração ponta a ponta, estado e pendências de cada CLOSE-01–24 está em [V6_CLOSE_PROGRESS.md](V6_CLOSE_PROGRESS.md), derivada do [roadmap de fechamento](V6_CLOSE_ROADMAP.md). Não confundir CI verde intermediário com homologação dos gates C01–30 nem resultados de fixture com Antigravity/Unity real. As alterações em R-V6-02 cobrem proposta sucessora com v1 preservada, revisão/versionamento e rejeição de instalação sem gate; a promoção positiva/rollback e prova host continuam pendentes.


## Emenda de organização Antigravity First — 10/12/2026
Fonte: [novo plano executivo](V6_ANTIGRAVITY_FIRST_ROADMAP.md), [matrizes de UX e dependência](V6_ANTIGRAVITY_FIRST_UX.md). Não substitui a tabela de M0–M7 nem reduz normativos/decisões/gates. Cada CLOSE tem exatamente um proprietário; as associações R-V6 abaixo são complementares, as relações originais permanecem. Status histórico de implemented_tested significa módulo/fixture, não aceite nativo.

| CLOSE | Proprietário | Regressões (complementares) | Evidência reaproveitável e pendência |
|---|---|---|---|
| CLOSE-01 | N1 | R-V6-01/10 | CI atual Ubuntu verde; Windows pendente; repetir SHA final |
| CLOSE-02 | N1 | R-V6-01/04 | schema 41 + registry; matriz exaustiva pendente |
| CLOSE-03 | N1 | R-V6-05/06 | grants/revogação; broker humano e identidade nativa pendentes |
| CLOSE-04 | N3 | R-V6-03/05 | catálogo, temporários; ativação/ascensão canônica |
| CLOSE-05 | N1 | R-V6-02/06 | gates HTTP/efeitos; cobertura contextual integral |
| CLOSE-06 | N3 | R-V6-05/12 | Oráculo/recomendação; modelo/effort real; sem quota |
| CLOSE-07 | N3 | R-V6-06/08 | Council e evidência; reviewer autenticado |
| CLOSE-08 | N3 | R-V6-04/06 | bloqueio seletivo/replan; executor e decisão nativa |
| CLOSE-09 | N3 | R-V6-05/12 | adapter/handoff; dispatch/hook reais |
| CLOSE-10 | N4 | R-V6-07 | safe leases/worktree/scope; CI final e execução integrada |
| CLOSE-11 | N4 | R-V6-04/07 | DAG/intents/compensação; handlers e recuperação |
| CLOSE-12 | N4 | R-V6-07/08 | locks e runner; Editor real |
| CLOSE-13 | N4 | R-V6-06/08 | receipts e baseline; independência e Câmara |
| CLOSE-14 | N5 | R-V6-02 | v1 preservada; ativação positiva/rollback |
| CLOSE-15 | N5 | R-V6-03 | sinais→proposta; aplicação seletiva/rollback |
| CLOSE-16 | N5 | R-V6-09 | staging/trial/reuso; promoção e sandbox |
| CLOSE-17 | N6 | R-V6-11 | journal/preview/recovery; clone e GUI offline |
| CLOSE-18 | N2 | R-V6-10 | ArchmageDesk; shell e inbox nativos |
| CLOSE-19 | N6 | R-V6-10 | painéis/ações; paridade integral e E2E |
| CLOSE-20 | N6 | R-V6-12 | métricas honestas; atribuição real sem quota |
| CLOSE-21 | N6 | R-V6-10/11 | mapa/portal loopback; App e GUI offline |
| CLOSE-22 | N7 | R-V6-01–12 | CI intermediário; auditoria integral |
| CLOSE-23 | N7 | R-V6-05/07/10/11/12 | provas locais não executadas |
| CLOSE-24 | N7 | R-V6-01/11 | package intermediário; RC do SHA aceito |

Gate adicional de aceite D-V6-11: as 18 jornadas sem navegador da matriz UX (J01–18) são critérios de fechamento, não novos IDs normativos substitutivos. N7 liga cada uma a execução Core, teste de UI/MCP e prova App real. A matriz de 108 requisitos, F01–27, C01–30 e BL existentes deve permanecer integral; BL03 fora de escopo por emenda anterior. Nenhum outro requisito dispensado.


## Encerramento de implementação N1 — 10/12/2026
N1 concluído para avanço de implementação, **homologation_pending** por decisão expressa do criador (testes finais no N7). Relatório [V6_N1_IMPLEMENTATION_CLOSE.md](V6_N1_IMPLEMENTATION_CLOSE.md), inventário [V6_N1_AUTHORITY_INVENTORY.md](V6_N1_AUTHORITY_INVENTORY.md). SHA de código `0bcbb4d9a6a264dcca0e316a22f46744ad5688f8`; baseline `7085aad` CI Windows/Ubuntu/package verde, final CI 48618385396 ainda em execução na última consulta. Schema 42, política 3, broker e fluxo task.authorize, proteção de jobs, inventário e contratos implementados. CLOSE-01/02/03/05 ainda sujeitos a aceite N7, nenhum requisito dispensado. Próxima etapa de implementação N2; nenhum release ou instalação real.


## Encerramento de implementação N2 — 10/12/2026
A Casa do Arquimago implementada no SHA `b812a922f53ec19e30c3c495fb8ce72c59256485`, relatório [V6_N2_IMPLEMENTATION_CLOSE.md](V6_N2_IMPLEMENTATION_CLOSE.md). Estado **implementation_complete / homologation_pending**: avanço permitido conforme a decisão de reservar testes finais ao N7; CLOSE-18, M6.3/M3.4, UI01–14 e R-V6-10 não aceitos por declaração. CI 48624367245 passou as etapas de compilação React/TS e geração/smoke do bundle nos dois sistemas; suíte completa em andamento na consulta. Não há prova real do Antigravity App, fidelidade visual por screenshots ou jornada integral ainda. Corrigida a regressão sintática do registro HTTP de N1 em `acf56fc`. Próxima etapa: N3; nenhum release, merge main, instalação real, alteração de biblioteca ou projeto de usuário.


## N5 — checkpoint N5.1–N5.4 (10/12/2026)

O desdobramento aprovado das cinco subetapas do N5 em N5.1–N5.12 preserva CLOSE-14/15/16. [Relatório de desenvolvimento N5.1–4](V6_N5_1_4_IMPLEMENTATION_CLOSE.md) e [inventário N5.1](V6_N5_1_INTEGRATION_INVENTORY.md). Código publicado até `a7b06e3b48195e81ecdf2b619047fe2e4aa16190`, acrescido deste ajuste de preflight. N5.1–4 têm entrega de implementação e regressões preparadas, homologação pendente. Core receipt e relato são distintos; curadoria e candidatura não são promoção. O serviço de sucessoras preserva bytes da predecessora, arquiva versão/hash, liga decisão e projeta Custom Agents documentados read-only sem escrever no host. Dossiês e Custom Agents nativos estão explicitamente bloqueados no instalador genérico até gate de domínio. Próxima etapa N5.5: avaliação e graduação; N5.6: ativação/rollback; N5.7–8 Fundação; N5.9–10 Arsenal/Forja; N5.11 UI/UX nativa; N5.12 auditoria. Não encerrar CLOSE-14/15/16 ou marcar PASS. CI `48662413376` em execução na consulta; homologação N7. Falha Chromium N4 continua pendente. Nenhum release, merge main ou alteração de dados reais.


## N5.9–N5.12 — checkpoint de desenvolvimento (10/12/2026)
[Relatório N5 completo](V6_N5_IMPLEMENTATION_CLOSE.md). Arsenal, Forja, workbenches nativos, confirmação local, journals de recuperação e migração 43 publicados. CLOSE-14/15/16: implementação entregue, aceite pendente N7; nenhuma suíte executada nesta rodada por decisão do criador. BL01/BL06 e Chromium anterior permanecem pendentes. Próximo marco: N6; transportar novos recibos/journals no planejamento da biblioteca portátil, preservando a confidencialidade e a identidade de workspace. Não declarar PASS ou release.


## N6.1–N6.4 — desenvolvimento (10/12/2026)
[Relatório de implementação](V6_N6_1_4_IMPLEMENTATION_CHECKPOINT.md) e [inventário de paridade](V6_N6_1_PARITY_INVENTORY.md). Catálogo canônico, busca/Tear e Atlas nativo publicados; homologação integral N7. Próximo N6.5 Crônica/replay. Não declarar PASS nem encerrar CLOSE-17/19/20/21. Nenhum teste, build, release ou alteração de projeto real nesta rodada.


## N6.5–N6.8 — desenvolvimento (10/12/2026)
[Checkpoint de implementação](V6_N6_5_8_IMPLEMENTATION_CHECKPOINT.md). Crônica/replay, Observatório, preferências schema 44 e diagnóstico/recuperação nativos entregues em ordem. 8/16 subetapas N6; homologation_pending. CLOSE-17/19/20/21 e R-V6-10/11/12 aguardam aceite. Próximo N6.9; N6.10 deve incluir as revisões de preferências do schema 44. Sem testes/builds/probes reais ou consulta de CI nesta rodada; não declarar PASS.


## N6.13–N6.16 — encerramento de desenvolvimento (11/12/2026)
[Checkpoint N6.13–16](V6_N6_13_16_IMPLEMENTATION_CHECKPOINT.md) e [matriz de jornadas N6.16](V6_N6_16_JOURNEY_AUDIT.md). 16/16 subetapas com entrega de implementação, **homologation_pending**. CLOSE-17/19/20/21, R-V6-01/10/11/12, UI01–14 e J01–19 aguardam prova e correções no N7. Nenhum teste, build, prova real ou release executado nesta rodada. Próxima etapa N7; nenhuma dispensa de requisitos.
