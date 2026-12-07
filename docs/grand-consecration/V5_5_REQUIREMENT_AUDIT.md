# MagicArchive V5.5 — Auditoria dos Requisitos P01–P53

**Base:** `magicarchive-post-pilot-v5` (`9b11b48c8ba352700ba6f0df1ea4b055239e542a`)  
**Branch:** `magicarchive-post-pilot-v5.5`  
**Classificações válidas:** `implemented` | `tested_automated` | `tested_real_host` | `pending_user` | `blocked`

> Nota: `tested_automated` nunca equivale a `tested_real_host`. Os 108 requisitos normativos (`A01–UI14`) e `C01–C30` permanecem vinculados em `TRACEABILITY.md` e `V5_REQUIREMENT_AUDIT.md`.

| ID | Prio | Marco | Requisito corretivo | Implementação (arquivos) | Evidência / Teste | Estado |
|---|---|---|---|---|---|---|
| P01 | P0 | M6 | PowerShell 5.1 stderr não causa falha por warning; erros reais preservados | M6 (`scripts/*.ps1`, `scripts/pilot*.mjs`) | Pendente M6 | pending_user |
| P02 | P0 | M6 | Locks antigos, fingerprint/PID/porta e diagnóstico seguro | M6 (`scripts/service-lock.mjs`, `scripts/pilot-service-state.mjs`) | Pendente M6 | pending_user |
| P03 | P0 | M6 | Lock com identidade verificada e recuperação segura | M6 (`scripts/service-lock.mjs`, `scripts/pilot-diagnose.mjs`) | Pendente M6 | pending_user |
| P04 | P0 | M1 | Autoteste e respostas grandes sem sobrecarga | `compact-views.mjs`, `ritual.mjs`, `core-client.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P05 | P0 | M1 | MCP compacto (≤32 KiB resumo) e paginado na origem | `compact-views.mjs`, `server.mjs`, `definitions.mjs`, `core-client.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P06 | P0 | M6 | Retomada do instalador após falha ou interrupção | M6 (`installer/windows/MagicArchiveSetup.cs`, `scripts/pilot-resume.mjs`) | Pendente M6 | pending_user |
| P07 | P0 | M0 | Fixture realista >12 MiB sem dependência de Celestial Cross | `tests/helpers/v55-fixtures.mjs` | `tests/v55-m0-fixtures.test.mjs` | tested_automated |
| P08 | P0 | M6 | Preflight EBUSY antes de gravação/atualização | M6 (`installer/`, `scripts/`) | Pendente M6 | pending_user |
| P09 | P0 | M6 | Identificação de processo responsável quando observável | M6 (`scripts/service-lock.mjs`, `installer/`) | Pendente M6 | pending_user |
| P10 | P1 | M6 | Retry limitado (bounded) em falhas transitórias de arquivo | M6 (`scripts/`, `installer/`) | Pendente M6 | pending_user |
| P11 | P1 | M6 | Retomar instalação/atualização do plugin sem duplicar ativos | M6 (`scripts/pilot-install-plugin.mjs`, `installer/`) | Pendente M6 | pending_user |
| P12 | P0 | M6 | Teste Windows real/simulado de instalação, lock e fallback | M6 (`tests/v55-m6-installer-commands.test.mjs`, CI Windows) | Pendente M6 | pending_user |
| P13a | P0 | M6 | Launcher independente e lifecycle seguro do Core | M6 (`scripts/`, `installer/`) | Pendente M6 | pending_user |
| P13b | P1 | M3 | Sessão de guidance obsoleta explícita com caminho de retomada | `packages/project-kit/foundation/guidance.mjs` | `tests/v55-m3-archmage-partitioning.test.mjs` | tested_automated |
| P14 | P1 | M1 | Paginação em `guidance` e `regeneration` | `guidance.mjs`, `regeneration.mjs`, `core-client.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P15 | P0 | M6 | Fluxo oficial do plugin distinguível do diagnóstico/fallback | M6 (`plugins/antigravity/`, `project-activation.mjs`) | Pendente M6 | pending_user |
| P16 | P0 | M6/M7 | Autorização visual local confiável sem expor token | M6/M7 (`local-consent-broker.mjs`, `MagicArchiveSetup.exe`) | Pendente M6 | pending_user |
| P17 | P1 | M6 | Instrução de retomada compacta e clara por estado | M6 (`project-activation.mjs`, `SKILL.md`) | Pendente M6 | pending_user |
| P18 | P1 | M3/M6 | Continuidade sem refreshes repetitivos | `guidance.mjs` (`ARCHMAGE_PHASES`, `advancePhase`) (M6 `project-activation.mjs` pendente) | `tests/v55-m3-archmage-partitioning.test.mjs` | implemented |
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
| P34 | P1 | M5 | Rubrica ponderada (0–10, âncoras, eliminatórios) e simulação de roteamento | `operational-rubric.mjs`, `routing-simulator.mjs`, `server.mjs`, `core-client.mjs` | `tests/v55-m5-audit-preservation-routing.test.mjs`, `tests/v5-operational-rubric.test.mjs` | tested_automated |
| P35 | P2 | M4 | Revisão agrupada de `SerializeField` expandida em registros individuais | `semantic-review.mjs` (`expandSerializedContractGroups`) | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P36 | P1 | M5 | 4 eixos de validação separados sem promoção indevida | `model/coverage-axes.mjs`, `previous-proposal-review.mjs` (`FOUR_REVIEW_AXES`) | `tests/v55-m5-audit-preservation-routing.test.mjs` | tested_automated |
| P37 | P1 | M5 | Registro persistente de riscos/oportunidades e relatório sanitizado | `migration-v37.mjs`, `risk-registry.mjs`, `server.mjs`, `mcp-server` | `tests/v55-m5-audit-preservation-routing.test.mjs` | tested_automated |
| P38 | P0 | M4/M5 | Preservar refinamentos autorais ao alterar paths; zero vazamento entre projetos | `model/entity-composition.mjs`, `knowledge-model.mjs` (`applyModelRevision` preserve), `semantic-review.mjs` | `tests/v55-m4-entity-composition.test.mjs`, `tests/v55-m5-audit-preservation-routing.test.mjs` | tested_automated |
| P39 | P1 | M2/M3 | Editor aninhado separado do runtime com colaboração explícita | `discovery.mjs`, `csharp-unity.mjs`, `artifact-classifier.mjs`, `guild-plan.mjs` | `tests/v55-m2-semantic-cartography.test.mjs`, `tests/v55-m3-archmage-partitioning.test.mjs` | tested_automated |
| P40 | P1 | M4 | Skills existentes realmente vinculadas por ID/hash/versão | `model/entity-composition.mjs` (`resolveSkillBindings`), `knowledge-model.mjs` | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P41 | P1 | M3/M4 | Conselho e magos universais operacionais com gatilhos reais | `knowledge-model.mjs` (todos os 6 papéis universais operacionais) | `tests/v55-m4-entity-composition.test.mjs` | tested_automated |
| P42 | P0 | M1 | Preview imutável cacheado por hash, zero regeneração na leitura | `compact-views.mjs`, `ritual.mjs`, `migration-v36.mjs` | `tests/v55-m1-compact-mcp-jobs.test.mjs` | tested_automated |
| P43 | P0 | M7 | UX nativa baseada no mapa da Biblioteca e tema opcional | M7 (`apps/dashboard/`, `native-portal.mjs`) | Pendente M7 | pending_user |
| P44 | P0 | M1/M7 | Diagnosticar travamentos nativos, eliminar `spawnSync` bloqueante, Core responsivo | `pilot-app-bridge.mjs`, `core-client.mjs`, `POST_PILOT_V5_5.md` (UI pendente M7) | `tests/v55-m1-compact-mcp-jobs.test.mjs` | implemented |
| P45 | P0 | M7 | Controles visíveis funcionais, navegação interna, feedback e erros recuperáveis | M7 (`apps/dashboard/src/`) | Pendente M7 | pending_user |
| P46 | P0 | M1/M7/M8 | Atualização diferencial, canvas eficiente, listas paginadas e benchmark | M1/M7/M8 (`apps/dashboard/src/`, `benchmark-v55.mjs`) | Pendente M7/M8 | pending_user |
| P47 | P0 | M6/M7 | Fluxo cotidiano native-first sem navegador/PowerShell; consentimento local seguro | M6/M7 (`local-consent-broker.mjs`, `native-portal.mjs`) | Pendente M6/M7 | pending_user |
| P48 | P0 | M7/M8 | Frontend único reutilizado; fallback administrativo preservado | M7/M8 (`apps/dashboard/`, `scripts/build-native-portal.mjs`) | Pendente M7 | pending_user |
| P49 | P0 | M7/M8/M9 | Teste interativo no host Antigravity real (simulação não substitui homologação) | M7/M8/M9 (`V5_5_PILOT_RUNBOOK.md`) | Aguardando M9 real | pending_user |
| P50 | P0 | M6/M8/M9 | `/magicarchive` via skill oficial global visível no menu e invocável | M6/M8/M9 (`plugins/antigravity/skills/magicarchive/SKILL.md`) | Pendente M6/M9 | pending_user |
| P51 | P0 | M6/M7 | Ativação idempotente, retomada por comando, isolamento e consentimento | M6/M7 (`project-activation.mjs`, `pilot-app-bridge.mjs`) | Pendente M6 | pending_user |
| P52 | P1 | M3/M6/M8 | Comandos `/magicarchive-foundation`, `/magicarchive-status`, `/magicarchive-repair`, `/magicarchive-mission`, `/mission` | M3/M6/M8 (`plugins/antigravity/skills/`) | Pendente M6 | pending_user |
| P53 | P0 | M6/M8/M9 | Descoberta pós-instalação, limites de contexto e evidência real do host | M6/M8/M9 (`plugins/antigravity/`, `V5_5_PILOT_RUNBOOK.md`) | Pendente M6/M9 | pending_user |
