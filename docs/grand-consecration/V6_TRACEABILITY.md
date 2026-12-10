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
| **M3.4** | D-V6-11, D-V6-14 | M11, UI01–UI14 | `packages/adapter-antigravity/`, host plugin/UI | `pending` | — |
| **M4.1** | D-V6-04, D-V6-08 | O01–O08, R-V6-04 | `apps/local-service/services/missions.mjs`, `operations.mjs` | `pending` | — |
| **M4.2** | D-V6-08 | A08, O06–O08, R-V6-07 | `packages/project-kit/safe-path.mjs`, `apps/local-service/services/` | `pending` | — |
| **M4.3** | D-V6-08 | O06–O10, R-V6-07 | `apps/local-service/services/managed-worktrees.mjs` | `pending` | — |
| **M4.4** | D-V6-08, D-V6-12 | P01–P06, BL04, R-V6-07 | `packages/portal-unity/`, `apps/local-service/services/` | `pending` | — |
| **M5.1** | D-V6-09 | P01–P05, R-V6-08 | `packages/project-kit/checkers/` | `pending` | — |
| **M5.2** | D-V6-07, D-V6-09 | A09, BL06, R-V6-06, R-V6-08 | `apps/local-service/services/chamber.mjs`, `evaluations.mjs` | `pending` | — |
| **M5.3** | D-V6-08, D-V6-09, D-V6-12 | P01–P06, P12, BL04, R-V6-08 | `packages/portal-unity/`, `integrations/unity/` | `pending` | — |
| **M5.4** | D-V6-12 | P07–P11, BL01, R-V6-09 | `apps/local-service/services/tool-forge.mjs`, `forge-trials.mjs`, `forge-mission-use.mjs` | `pending` | — |
| **M6.1** | D-V6-03, D-V6-10 | B01–B12, R-V6-02 | `apps/local-service/services/learning-curation.mjs`, `entity-evolution.mjs`, `packages/domain/lifecycle.mjs`, `packages/project-kit/academy/staging.mjs` | `pending` | — |
| **M6.2** | D-V6-10 | E01–E12, B01–B12, R-V6-03 | `packages/project-kit/foundation/incremental-evolution.mjs`, `apps/local-service/services/learning.mjs` | `pending` | — |
| **M6.3** | D-V6-11 | UI01–UI14, R-V6-10 | `apps/dashboard/src/` | `pending` | — |
| **M6.4** | D-V6-11, D-V6-13 | AC09–AC13, BL03, R-V6-12 | `apps/local-service/services/observatory.mjs`, `packages/project-kit/metrics/`, `apps/dashboard/` | `pending` | — |
| **M6.5** | D-V6-11, D-V6-14 | G01–G12, UI01–UI14, R-V6-11 | `apps/dashboard/src/components/LivingLibraryPanel.tsx`, Transfer Portal UI | `pending` | — |
| **M7.1** | D-V6-01–D-V6-14 | R-V6-01–R-V6-12, A07, A10 | `tests/`, `scripts/ci-run-tests.mjs`, `scripts/release/build-release.mjs` | `pending` | — |
| **M7.2** | D-V6-01, D-V6-02, D-V6-14 | BL02–BL04, C01–C30 | Host Antigravity real autorizado | `pending` | — |
| **M7.3** | D-V6-11, D-V6-14 | C01–C30, R-V6-11 | Validação UX humana e transferência entre PCs | `pending` | — |
| **M7.4** | D-V6-01–D-V6-14 | A01, BL05, BL06, C01–C30 | Auditoria final, `docs/`, candidato empacotado (sem publicar/instalar) | `pending` | — |
