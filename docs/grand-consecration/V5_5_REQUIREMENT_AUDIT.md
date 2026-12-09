# MagicArchive V5.5 — Auditoria dos Requisitos P01–P53

**Base:** `magicarchive-post-pilot-v5` (`9b11b48c8ba352700ba6f0df1ea4b055239e542a`)  
**Branch:** `magicarchive-post-pilot-v5.5`  
**Classificações válidas:** `implemented` | `tested_automated` | `tested_real_host` | `pending_user` | `blocked`

> Nota: `tested_automated` nunca equivale a `tested_real_host`. Os 108 requisitos normativos (`A01–UI14`) e `C01–C30` permanecem vinculados em `TRACEABILITY.md` e `V5_REQUIREMENT_AUDIT.md`.

| ID | Prio | Marco | Requisito corretivo | Implementação (arquivos) | Evidência / Teste | Estado |
|---|---|---|---|---|---|---|
| P01 | P0 | M6 | PowerShell 5.1 stderr não causa falha por warning; erros reais preservados | `scripts/file-ops-hardening.mjs`, `scripts/install.ps1` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P02 | P0 | M6 | Locks antigos, fingerprint/PID/porta e diagnóstico seguro | `scripts/service-lock.mjs`, `scripts/pilot-service-state.mjs`, `MagicArchiveSetup.cs` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P03 | P0 | M6 | Lock com identidade verificada e recuperação segura | `scripts/service-lock.mjs` (`pid_identity_changed`), `MagicArchiveSetup.cs` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P04 | P0 | M1 | Autoteste e respostas grandes sem sobrecarga | `compact-views.mjs`, `ritual.mjs`, `core-client.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P05 | P0 | M1 | MCP compacto (≤32 KiB resumo) e paginado na origem | `compact-views.mjs`, `server.mjs`, `definitions.mjs`, `core-client.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P06 | P0 | M6 | Retomada do instalador após falha ou interrupção | `installer/windows/MagicArchiveSetup.cs` (`setup-journal.json`) | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P07 | P0 | M0 | Fixture realista >12 MiB sem dependência de Celestial Cross | `tests/helpers/v55-fixtures.mjs` | `tests/v55-m0-fixtures.test.mjs` | tested_automated |
| P08 | P0 | M6 | Preflight EBUSY antes de gravação/atualização | `scripts/file-ops-hardening.mjs`, `MagicArchiveSetup.cs` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P09 | P0 | M6 | Identificação de processo responsável quando observável | `scripts/file-ops-hardening.mjs` (`detectLockingProcess`), `service-lock.mjs` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P10 | P1 | M6 | Retry limitado (bounded) em falhas transitórias de arquivo | `scripts/file-ops-hardening.mjs` (`withBoundedFileRetry`) | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P11 | P1 | M6 | Retomar instalação/atualização do plugin sem duplicar ativos | `MagicArchiveSetup.cs` (`CopyTreeIdempotent`), `plugins/antigravity/` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P12 | P0 | M6 | Teste Windows real/simulado de instalação, lock e fallback | `tests/v55-m6-installer-commands.test.mjs`, `scripts/release/build-installer.mjs` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P13a | P0 | M6 | Launcher independente, autocontido e lifecycle seguro do Core | `installer/windows/MagicArchiveSetup.cs`, `scripts/setup-runtime.mjs`, `scripts/release/build-release.mjs` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P13b | P1 | M3 | Sessão de guidance obsoleta explícita com caminho de retomada | `packages/project-kit/foundation/guidance.mjs` | `tests/v55-m3-archmage-partitioning.test.mjs` | tested_automated |
| P14 | P1 | M1 | Paginação em `guidance` e `regeneration` | `guidance.mjs`, `regeneration.mjs`, `core-client.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P15 | P0 | M6 | Fluxo oficial do plugin distinguível do diagnóstico/fallback | `plugins/antigravity/{plugin.json,mcp_config.json}`, `project-activation.mjs` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P16 | P0 | M6/M7 | Autorização visual local confiável sem bypass headless nem exposição de token | `local-consent-broker.mjs`, `project-activation.mjs` (v39 HMAC), `MagicArchiveSetup.exe` (ConsentConfirmDialog), `portalApp.ts` | `tests/v55-m6-installer-commands.test.mjs`, `tests/v55-clean-bootstrap-activation.test.mjs`, `tests/v55-m7-native-portal-harness.test.mjs` | tested_automated |
| P17 | P1 | M6 | Instrução de retomada compacta e clara por estado | `project-activation.mjs`, `plugins/antigravity/skills/*/SKILL.md` | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P18 | P1 | M3/M6 | Continuidade sem refreshes repetitivos | `guidance.mjs`, `project-activation.mjs`, `MagicArchiveSetup.cs` | `tests/v55-m3-archmage-partitioning.test.mjs`, `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P19 | P0 | M2/M3 | Raiz e propriedade precisa por arquivo/inclusão/exclusão, sem desligar gate de dono | `model/ownership-scope.mjs`, `guild-plan.mjs`, `quality-gates.mjs`, `artifact-classifier.mjs`, `discovery.mjs` | `tests/v55-m2-semantic-cartography.test.mjs`, `tests/v55-m3-archmage-partitioning.test.mjs` | tested_automated |
| P20 | P1 | M2 | `subdomainLeads` reais ou estado explícito de indisponibilidade | `discovery.mjs` | `tests/v55-m2-semantic-cartography.test.mjs` | tested_automated |
| P21 | P1 | M2/M3 | Investigação focalizada para sistemas `not_analyzed` relevantes | `discovery.mjs` (`focusedInvestigationTasks`), `evidence-engine.mjs` | `tests/v55-m2-semantic-cartography.test.mjs` | tested_automated |
| P22 | P0 | M5 | Invalidação seletiva e cálculo de dependências transitivas | `semantic-review.mjs` (`computeEntityFingerprintGraph`, `computeTransitiveReviewImpact`, `scopedKeys`), `knowledge-model.mjs` | `tests/v55-m5-audit-preservation-routing.test.mjs`, `tests/v4-review-impact.test.mjs` | tested_automated |
| P23 | P0 | M1 | Jobs duráveis para operações pesadas de Fundação | `foundation-jobs.mjs`, `foundation-job-worker.mjs`, `migration-v36.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P24 | P0 | M1 | Core responsivo durante jobs (health/status rápido) | `server.mjs` (`/api/health/fast`), `foundation-jobs.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P25 | P0 | M1 | Fast-fail no enfileiramento e revalidação no worker | `foundation-jobs.mjs`, `foundation-job-worker.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P26 | P0 | M5 | Reconciliação em lote atômica/idempotente/CAS | `previous-proposal-review.mjs` (`reconcilePreviousProposalBatch`) | `tests/v55-m5-audit-preservation-routing.test.mjs`, `tests/v5-previous-proposal-review.test.mjs` | tested_automated |
| P27 | P1 | M4 | Skills sem títulos duplicados nem passos repetidos | `model/entity-composition.mjs` (`deduplicateSkillContent`), `knowledge-model.mjs` | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P28 | P0 | M2 | Parser de eventos C# não confunde `+=` aritmético com evento | `adapters/csharp-unity.mjs` | `tests/v55-m2-semantic-cartography.test.mjs` | tested_automated |
| P29 | P0 | M2 | Resolução de símbolos com namespaces/assembly/imports (homônimos) | `model/symbol-resolver.mjs`, `evidence-engine.mjs` | `tests/v55-m2-semantic-cartography.test.mjs` | tested_automated |
| P30 | P1 | M2 | Estados de leitura completa separados de compreensão/runtime | `model/coverage-axes.mjs`, `evidence-engine.mjs`, `discovery.mjs` | `tests/v55-m2-semantic-cartography.test.mjs` | tested_automated |
| P31 | P1 | M4 | Dossiês preenchem `dependsOn` e entry points a partir de evidência | `knowledge-model.mjs` (`buildRichDossier`) | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P32 | P1 | M4 | Fronteiras intra-domínio e categorias (risco != invariante) | `boundary-contracts.mjs` (`scope: 'intra_domain'`, guarda de risco) | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P33 | P1 | M4 | IDs canônicos de verificadores e aliases de migração | `checkers/registry.mjs`, `verification-references.mjs` | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P34 | P1 | M5 | Rubrica ponderada (estrutural vs intelectual vs comportamental) e simulador estratificado sem paths | `operational-rubric.mjs`, `routing-simulator.mjs`, `server.mjs`, `core-client.mjs` | `tests/v55-m5-audit-preservation-routing.test.mjs`, `tests/v5-operational-rubric.test.mjs` | tested_automated |
| P35 | P2 | M4 | Revisão agrupada de `SerializeField` expandida em registros individuais | `semantic-review.mjs` (`expandSerializedContractGroups`) | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P36 | P1 | M5 | 4 eixos de validação separados sem promoção indevida | `model/coverage-axes.mjs`, `previous-proposal-review.mjs` (`FOUR_REVIEW_AXES`) | `tests/v55-m5-audit-preservation-routing.test.mjs` | tested_automated |
| P37 | P1 | M5 | Registro persistente de riscos/oportunidades e relatório sanitizado | `migration-v37.mjs`, `risk-registry.mjs`, `server.mjs`, `mcp-server` | `tests/v55-m5-audit-preservation-routing.test.mjs` | tested_automated |
| P38 | P0 | M4/M5 | Preservar refinamentos autorais ao alterar paths; zero vazamento entre projetos | `model/entity-composition.mjs`, `knowledge-model.mjs` (`applyModelRevision` preserve), `semantic-review.mjs` | `tests/v55-m4-entity-composition.test.mjs`, `tests/v55-m5-audit-preservation-routing.test.mjs` | tested_automated |
| P39 | P1 | M2/M3 | Editor aninhado separado do runtime com colaboração explícita | `discovery.mjs`, `csharp-unity.mjs`, `artifact-classifier.mjs`, `guild-plan.mjs` | `tests/v55-m2-semantic-cartography.test.mjs`, `tests/v55-m3-archmage-partitioning.test.mjs` | tested_automated |
| P40 | P1 | M4 | Skills existentes realmente vinculadas por ID/hash/versão | `model/entity-composition.mjs` (`resolveSkillBindings`), `knowledge-model.mjs` | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P41 | P1 | M3/M4 | Conselho e magos universais operacionais com gatilhos reais | `knowledge-model.mjs` (todos os 6 papéis universais operacionais) | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P42 | P0 | M1 | Preview imutável cacheado por hash, zero regeneração na leitura | `compact-views.mjs`, `ritual.mjs`, `migration-v36.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P43 | P0 | M7 | UX nativa baseada no mapa da Biblioteca e tema opcional | `apps/dashboard/src/{transport,portal}`, `build-native-portal.mjs`, `MagicArchiveSetup.cs` | `tests/v55-m7-native-portal-harness.test.mjs`, `ci-native-portal-smoke.mjs` | tested_automated |
| P44 | P0 | M1/M7 | Diagnosticar travamentos nativos, eliminar `spawnSync` bloqueante, Core responsivo | `pilot-app-bridge.mjs`, `core-client.mjs`, `transport/index.ts`, `POST_PILOT_V5_5.md` | `tests/v55-m1-compact-mcp-jobs.test.mjs`, `tests/v55-m7-native-portal-harness.test.mjs` | tested_automated |
| P45 | P0 | M7 | Controles visíveis funcionais, navegação interna, feedback e erros recuperáveis | `apps/dashboard/src/portal/portalApp.ts`, `POST_PILOT_V5_5.md` (Inventário) | `tests/v55-m7-native-portal-harness.test.mjs` (20 ciclos, 0 inertes) | tested_automated |
| P46 | P0 | M1/M7/M8 | Atualização diferencial, canvas eficiente, listas paginadas e benchmark | `portalApp.ts`, `compact-views.mjs`, `build-native-portal.mjs`, `benchmark-v55.mjs`, `V5_5_BENCHMARKS.md` | `tests/v55-m7-native-portal-harness.test.mjs`, `scripts/benchmark-v55.mjs` | tested_automated |
| P47 | P0 | M6/M7 | Fluxo cotidiano native-first sem navegador/PowerShell; consentimento local seguro | `portalApp.ts`, `local-consent-broker.mjs`, `MagicArchiveSetup.exe` | `tests/v55-m6-installer-commands.test.mjs`, `tests/v55-m7-native-portal-harness.test.mjs` | tested_automated |
| P48 | P0 | M7/M8 | Frontend único reutilizado; fallback administrativo preservado | `NativeArcanePortal.tsx`, `LocalHttpTransport`, `vite.config.portal.ts` | `tests/v55-m7-native-portal-harness.test.mjs`, `tests/dashboard-world.test.mjs` | tested_automated |
| P49 | P0 | M7/M8/M9 | Teste real em Chromium (`ci-native-portal-smoke.mjs` Playwright + `chromium-portal-benchmark.mjs` Edge CDP 60 FPS); homologação no host desktop Antigravity pendente | `scripts/ci-native-portal-smoke.mjs`, `scripts/chromium-portal-benchmark.mjs`, `V5_5_PILOT_RUNBOOK.md` | `tests/v55-m7-chromium-real.test.mjs`; host desktop Antigravity M9 pendente | pending_user |
| P50 | P0 | M6/M8/M9 | `/magicarchive` clean-install bootstrap via skill oficial global visível no menu e invocável | `plugins/antigravity/skills/magicarchive/SKILL.md`, `scripts/project-bootstrap.mjs`, `agy plugin validate` | `tests/v55-clean-bootstrap-activation.test.mjs`, `tests/v55-m6-installer-commands.test.mjs` (aguarda host real M9) | tested_automated |
| P51 | P0 | M6/M7 | Ativação idempotente, retomada por comando, isolamento e consentimento | `migration-v38.mjs`, `project-activation.mjs`, `portalApp.ts`, `local-consent-broker.mjs` | `tests/v55-m6-installer-commands.test.mjs`, `tests/v55-m7-native-portal-harness.test.mjs` | tested_automated |
| P52 | P1 | M3/M6/M8 | Comandos `/magicarchive-foundation`, `/magicarchive-status`, `/magicarchive-repair`, `/magicarchive-mission`, `/mission` | `plugins/antigravity/skills/*/SKILL.md` (`skills: 7`, `findings: []`) | `tests/v55-m6-installer-commands.test.mjs` | tested_automated |
| P53 | P0 | M6/M8/M9 | Descoberta pós-instalação, limites de contexto e evidência real do host | `plugins/antigravity/`, `agy plugin validate --strict` (M9 host pendente) | `tests/v55-m6-installer-commands.test.mjs` | implemented |

---

## Delta V5.5.4 — A Continuidade Arcana (`0.9.1`, schema `v40`)

| Área | Marco | Entrega V5.5.4 | Evidência / Teste | Estado |
|---|---|---|---|---|
| Contratos MCP & Erros | M1 | `schema-validator.mjs`, schemas aninhados e enums completos em `definitions.mjs`, deduplicação em `pilot-app-bridge.mjs` | `tests/v554-m1-mcp-contracts.test.mjs` | tested_automated |
| Ciclo de Missões | M2 | `diagnoseRow`, plano retrospectivo, `manual-evidence`, `/validate`, `STALE_BASELINE` acionável, preservação de ACKs | `tests/v554-m2-mission-lifecycle.test.mjs` | tested_automated |
| Academia & Aprendizado | M3 | `migration-v40.mjs`, `capture_learning_proposal` estruturado com dedupe, filtro `missionId`, `alternatives` flexível | `tests/v554-m3-academy-learning.test.mjs` | tested_automated |
| Conselho & Perguntas | M4 | Proveniência anti-spoofing (`simulated_by_primary_agent` vs `distinct_agent_opinion`), preservação de divergências | `tests/v554-m4-council-questions.test.mjs` | tested_automated |
| Guardiões & Verificadores | M5 | `recommendedScope`, taxonomia 6 vereditos, `guild.guardian` vs `guardiao-*` distintos em `/api/snapshot` | `tests/v554-m5-verifiers-guardians.test.mjs` | tested_automated |
| Hooks & Telemetria | M6 | `observe.mjs` Windows/`MAGICARCHIVE_PLUGIN_DATA`, correlação de sessão, `hookDiagnostics`, `null` vs `0`, separação de bytes | `tests/v554-m6-hooks-telemetry.test.mjs`, `agy plugin validate --strict` | tested_automated |
| Evolução Incremental | M7 | `incremental-evolution.mjs`, `propose_incremental_evolution`, comparação expandir vs criar, aprovação local | `tests/v554-m7-incremental-evolution.test.mjs` | tested_automated |
| Upgrade & Missão 1 | M8 | Upgrade `v39→v40`, backup/rollback, retomada da Missão `9ed436a8-...`, guia `V5_5_4_UPGRADE_AND_RECOVERY.md` | `tests/v554-m8-upgrade-and-mission-recovery.test.mjs` | tested_automated |
| E2E Sintético & Release | M9 | Ciclo integral MCP stdio + Core HTTP (`0.9.1`), builds e distribuidor Windows `MagicArchive-Setup.exe`; host real `pending_user` | `tests/v554-m9-synthetic-mission-e2e.test.mjs` | tested_automated |
