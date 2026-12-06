# Pós-piloto V3 — Celestial Cross

Base fff58cc, MCP nativo relatado pelo Antigravity real no segundo piloto, com identidade do workspace não verificada e autorização por capacidade. Nenhuma materialização ocorreu. Piloto 2: 15.452 entradas, 2.974 elegíveis, 84 lidas em 512.000 bytes; gameplay 3/509 e 2.602 bytes. Foco manual: 142 arquivos e 82 arestas vs 11. Proposta 1: 22 especialistas, 48 arquivos, seis bloqueios; 0 revisões aplicadas, cinco timeouts inclusive uma decisão isolada. Não armazenar credenciais do piloto.

## M1 primeira fatia
- HTTP Foundation 90s, gateway externo 120s, demais requisições 10s. Mitigação temporária, não prova latência do host. Dry-run calcula preview uma vez; recibo inclui tempos por etapa. Preserva CAS, sem retries cegos.
- Corrige classificação perdida na projeção e metadados asmdef. Licença+manifesto é evidência suficiente de dependência, não prova autoria. Contratos externos ficam como propostas rejeitadas/advisory, evidência original preservada. Externalize remove especialista dedicado mas preserva escopos restantes de guardiões multi-sistema, remove dossiê próprio e invalida contratos de vendor. Gates respeitam classificação revisada e histórico de sistemas retirados.

## Próximas fatias
M2 inventário barato + delimitação assistida com confirmação de evidências e orçamento; M3 foco por raízes/pastas e classificação explícita, sem nomes do Celestial Cross hardcoded; M4 partições verificadas, recibos de cascata, revisão incremental e processamento recuperável; M5 contratos cross-layer, entidades e guardiões executáveis; M6 reinstalação segura com backup e migração explícita; M7 UI progresso e evidências; M8 fixture de 15k entradas, 500 scripts, vendors heterogêneos, payload ~2MB e medições reais Windows/Linux, smoke MCP nativo. Não marcar M1 completo antes da medição. Não promover main/tag/release nem substituir o piloto local.

## M2/M3 first slice — guided inventory

Use discover_project with inventoryOnly:true (paged root and child directory summaries, zero source content read; gitignore metadata still read). Archmage supplies rootScopes with path, classification, reason, existing safe evidenceRefs, optional systemName for authored roots, and focusPaths. Longest matching scope wins, evidence remains declared, not verified authorship. Same parameters are passed to propose_foundation and retained in completeness. Force regeneration via API denied if accepted revisions exist; no silent overwrite of learned proposals. This is an opt-in guided path, not yet a mandatory multi-stage persisted ritual. No project/vendor names hardcoded. Tests pending.

## M4/M8 initial regression

Split supports pathPrefixes against the observed source universe (exact partition, reject missing/overlap and unmatched selectors), while preserving explicit relation assignments and evidence hash requirements. Receipts report added/removed entity IDs per operation. Scale fixture contains 500 authored scripts, 900 imported scripts and 13,700 metadata files, backend and headless roots; checks guided inventory, authored focus, unresolved asmdef metadata, dry-run/CAS and timing. Synthetic, not Celestial Cross and no host acceptance. CI pending.

CI f851e82: Windows/Linux tests passed. Intermediate 300bebc Linux failed an unrelated nondeterministic observatory assertion (string '999' can occur in timestamp or identifier); replaced with exact allowlisted payload comparison and absence of top-level tokens. No production telemetry change. Final CI pending.

## Guided Ritual persistence (schema 32)
Metadata-only inventory now records an inventory hash; begin/get/submit guidance tools persist a project-scoped plan with CAS, source evidence hashes, read budget and baseline proposal hash. Composition consumes the exact persisted ID/hash. Stale inventory/evidence or reviewed baseline blocks composition. Prior unreviewed baseline is retained privately. Existing APIs remain compatible when no guidance is active. Dashboard integration and real host retest remain pending. Prior CI 47661798330: both Node suites passed (186/0/1); Windows scale fixture 407/500 source scripts, 260ms dry-run, 247ms apply, ~1.29MB; Linux Chromium smoke failed at enable-before-preview readiness assertion. Wait for actual enabled state, do not bypass approval.

## M4 durable revision jobs
Project-scoped queue with request key, exact base proposal hash, bounded input/results, one active revision per project, progress/timing, queued cancellation, worker deadline and interruption recovery. Worker thread performs computation outside HTTP request. Publication CAS and completion receipt are one SQLite transaction; dry run remains read-only to proposal. No automatic retry; inspect result and submit a new key only after reload. Maintenance and competing Foundation mutations are gated. Legacy synchronous revision remains for compatibility; new clients should queue and poll. Tests added; not yet real host verified.
