# V5 — Biblioteca Viva (trabalho antecipado, antes do piloto V4)
Base: V4 777b1cacc5cd3570ff9a8101b7e4b262b67d650a (CI 47723914216 aprovado).
Não alterar V4 ou main. Não antecipar decisões de aprendizado adaptativo dependentes do quarto piloto. Preservar 17 decisões, 108 requisitos e 30 provas. 
## Fatia 1 — curadoria persistente (B01–B05, B08, B11)
Classificação de recibos já existia. Nova migração aditiva 35 e fila de propostas imutáveis por revisão, com captura a partir do recibo reconstruído pelo Core; idempotência por ID, CAS e hash. Agente pode capturar/listar, não decidir. Usuário pode aceitar apenas para staging, rejeitar ou adiar; aceitação revalida classificação e evidências. Vínculo opcional a versão arquivada de grimoire/guardian, sem promoção, execução ou instalação. Outras destinações conservam fluxos próprios. HTTP e MCP integrados, regressão HTTP real e negativas. CI pendente.
## Próximas fatias
Genealogia consultável, competência por versão, interface Academia, oportunidades mensuráveis da Forja, protocolo para duas missões. Não liberar execução arbitrária nem promover conhecimento sem evidência. Não declarar V5 pronta antes de incorporar resultados do piloto V4.

## Fatia 2 — genealogia, Academia e Forja
Grafo determinístico de versões arquivadas com validação de hashes de pais, detecção de ciclo e ausência de herança automática de competências. UI Academia apresenta fila de curadoria e ancestralidade, inclusive quando não há candidatas legadas. Revisão local por CAS. Vínculo de proposta Forge a pacote exato de ferramenta em staging preserva origem e exige medições futuras; não declara ganho, aprovação nem execução. Testes de grafos, curadoria e limites; CI pendente. O protocolo experimental completo e o ciclo de uso/aprendizado nas duas missões continuam dependentes do piloto V4 e da conclusão posterior da V5.

## Marco P0 aprovado — Portal Arcano Nativo
Prioridade de entrega V5: [especificação, critérios de aceite e evidências V4](V5_NATIVE_PORTAL_P0.md). Preservar V4 em teste; implementar e homologar após avaliação das evidências, sem prometer superfícies não suportadas. Este marco inclui UX nativa, instalação e ciclo de vida do Core, sem reduzir Academia/Forja/aprendizado.

## V5 após quarto piloto — critérios e primeira fatia
Materialização V4 adiada pelo criador, proposta v3 preservada. [Critérios de aceite e evidências](V5_FOUNDATION_ACCEPTANCE.md). Primeira fatia corrige instalação/diagnóstico de locks, compatibilidade de plugin, orientação de subdivisão, schemas e geração contextual. Próximas fatias: instalação/atualização e ciclo de vida completos, classificação e hierarquia semântica, revisão/gates/preview integral, portal nativo real, migração segura e homologação; manter Biblioteca Viva e protocolo das duas missões. Não declarar V5 concluída.

## Workspace installer slice
Local plugin staged and strictly validated via installed agy.exe; generated config pins exact authorized receipt and distribution with no manual variables; preserves previous plugin tree on explicit replacement, rejects changed/unapproved tree, no global edits. Automated tests exercise pinning and negative validation; real Windows CLI/App discovery and migration from existing V4 remain to be homologated. Installer still requires an installed official CLI. Full lifecycle manager and Portal MCP Apps not yet implemented.

## Primeiro ajuste de UX externa
Acesso direto à Fundação no cabeçalho, distinção de revisões sem lacunas/com lacunas/pendentes no resumo, unidades legíveis com valores exatos no tooltip. Não certifica qualidade por contagem. Notificação persistente de decisão, fluxo de rejeição/adiamento e Portal Nativo ainda pendentes.

## Refinamento de investigação sem perder o ledger
Inventário agora mostra pistas de subdiretórios com código até cinco níveis, limitadas e rotuladas como metadados. Escopos nomeados podem ser refinados antes da composição com `preserveInvestigation:true`; o Core verifica todos os prefixos e preserva contagem e orçamento, invalida o planejamento de guilda e exige novo CAS. Validação de guilda sem persistência via `validateOnly:true`. Não constitui inferência semântica automática, classificação completa de legado ou autorização de propriedade sobre pastas. Testes sintéticos cobrem redivisão, evidência modificada e dry-run.

## Persistent MCP usability
Authorized project selector is now advertised as a one-value JSON Schema enum/examples only when the exact receipt and local grant validate. Generated local bootstrap and mission skills also carry the public project ID, never credentials. Every call still requires explicit matching expectedProjectId and fresh authorization; no claim of verified host identity. Revocation removes schema hint on next listing. Real App consumption of this hint remains unverified.

## Contextual entity generation and parser preflight
Select only domain-associated documents from observed mentions or a local path; do not assign global GDD/README as mandatory to every specialist. Link scenarios to actual symbol source locations, add a second distinct source scenario when evidence exists, separate structural observations from runtime proof and remove Unity lifecycle boilerplate outside Unity scopes. Added regression fixture for mixed C#/Unity/Python project. CI parses PowerShell before expensive build/tests to catch launcher syntax regressions early. This improves templates but does not certify semantic depth or implement the full human acceptance rubric.

## Native portal first functional slice
Read-only MCP Apps resource and two entrypoints for a locally authorized persistent plugin: global Arcane Library and auxiliary Foundation panel. Real catalog and proposal summary via scoped MCP, no admin token, external connections, filesystem viewer or mutations. Menu launches may omit selector only on these two bounded read-only tools; authorization is rechecked and mismatches rejected. Standard MCP Apps 2026-01-26 handshake and Antigravity metadata, plain-text fallback. HTML is a themed list and metrics panel, not yet the pixel-art map or full Academy/Forge/mission integration. Requires real host validation on Antigravity App 2.34+. Tests cover resource allowlist and summary, not actual host rendering.

## Full artifact inspection
New `read_foundation_preview_artifact` MCP/HTTP read-only endpoint reconstructs exact planned content, compares proposal/preview hashes and pages only a named planned artifact. Offsets use UTF-16 code units; hash verifies reconstructed text. No arbitrary file read, approval or materialization. Tests cover page reconstruction, stale preview and traversal rejection. Dashboard pagination integration remains pending.

## Reopening and reusing a verified pilot
Launcher now resumes an existing same-package workspace entry instead of replacing its data, verifies a live Core with fresh cryptographic proof, and archives only locks with a provably dead owner before normal start. No foreign process kill or port stealing. Different-package upgrades continue to preserve the previous pilot database and require explicit replacement. Active/ambiguous locks fail closed. This does not migrate prior database contents, provide an idle shutdown policy, or attest host identity.

## Operational entity gate
New guided V5 foundations may request `requireQualityRubric:true` (default in the dashboard start and bootstrap instructions). The persisted quality profile enforces explicit builder scope, exclusion of managed plugin infrastructure, responsibilities/boundaries, routing, two distinct operational cases and procedures/verifications through existing deterministic approval/materialization gates. Large and root scopes are flagged for human review rather than arbitrary size-based denial. This is a structural minimum, not a security audit or proof of semantic competence. Older V4 proposals keep their original policy. Repaired duplicated bootstrap frontmatter. Full intellectual acceptance and runtime validation still require human evidence.

## Lifecycle classification and acceptance browser fixture
Legacy/temporary names surface explicit review hints in inventory and dossier hypotheses; do not assume Unity excludes scripts based on a directory name. This is not automatic proof of discard. Browser integration now checks that review coverage does not bypass operational blockers and provides two distinct fixture cases before expecting approval. CI pending.

## Artifact viewer and cooperative shutdown
Dashboard reads exact hash-bound planned artifacts one page at a time, aborts stale project/proposal requests and shows errors. Core normal shutdown stops new requests/work dispatch, closes local and shared listeners and waits for running worker/request drainage before closing SQLite and releasing lock. Signal drain exceeding 30s exits nonzero, durable interrupted jobs require reconciliation. Update waits for drain. OS-level forced termination and Windows console close still require crash recovery; no automatic idle shutdown or unsupported process kill.

## Native rooms and existing geometry
Native library shows bounded persisted world geometry (simplified pixel-grid renderer, no invented room positions). Mission/Academy/Forge read-only surfaces expose bounded scoped records and explicit source failures; genealogy remains declared ancestry. No new privileges, no simulated live activity. Full sprite renderer and native human authorization remain external-dashboard fallback; host homologation required. Tests verify scoped redaction and source errors.

## Local creator decision history
Local administrator-only Foundation decisions support request changes, defer, reject and reopen, with reason, exact proposal/preview hashes and monotonic decision revision. Clear unmaterialized approval, preserve proposal bytes/history, block approval of deferred/rejected/requested proposal. Deferred/rejected state requires explicit local reopening before revision or forced rediscovery. A changed requested proposal can be reviewed anew. V5 operational profile requires exact hashes for approval. Dashboard controls expose history. No agent MCP action grants decision authority.

## Boundary claim classification and review dimensions
New V5 boundary claims require explicit classification, rationale and structural/behavioral verification scope. Risks, debt, obsolete behavior and hypotheses require handling and are excluded from generated preservation obligations; unclassified claims block the V5 gate. Runtime requirements produce explicit gaps; semantic review coverage does not infer execution or independent security proof. Legacy proposals keep original profile. This is not an automated vulnerability detector and does not certify manually authored semantic overrides; inspect those before human approval.

## Observer routing and process identity
Generated workspace plugin includes a public/path-only observer binding; hooks validate reported workspace, current MCP entry, receipt and persistent grant before queuing into that pilot's data. Revocation or replacement fails closed. Unbound plugin without explicit data env no longer guesses production storage. Invocation metadata keeps existing opt-in policy; actual host hook delivery remains unverified. Windows PID start-time identity uses bounded system PowerShell; failure is unverified, not permission to remove any live lock. No process termination on recovery.

## Native pixel atlas integration
Native map embeds the packaged local pixel atlas and renders the persisted world tiles, furnishings, stations and resting slots. Clicks identify recorded rooms/stations; no invented working mage state. No network/resource domains required, fallback without assets is explicit. This is a static pixel-art view of the actual layout, not full dashboard camera/simulation/animation parity; real host rendering still untested. Automated resource test checks atlas packaging.

## Local Core stop and startup proof
Packaged Stop-MagicArchive-Pilot.cmd selects exact workspace receipt and requests an authenticated local cooperative stop. The Core denies active work, other active requests, shared authority, update and mismatched boot/project identity. No foreign kill, stop waits for own lock disappearance. Startup launcher now proves Core identity before sending the admin bearer. Authorized workspace autostart may archive only proven dead locks. Reopening authorized sessions may restart Core; no automatic idle shutdown policy.

## Fechamento adicional V5 — continuidade e operação da Biblioteca Viva
- Commits 3d36edf e c097924: transferência local opt-in com backup SQLite, schema validado, locks cooperativos, verificação de artefatos conhecidos, preservação da fonte e credenciais novas. Propostas antigas exigem nova composição V5 antes de aprovação. Escopo incompleto: desconhecidos e caminhos históricos não são reescritos; não certificar recuperação distribuída nem writers externos.
- Native: diagnóstico, leitura paginada de artefatos com hashes e URL loopback derivada de recibo autorizado; fallback humano pelo launcher, sem credencial no HTML. Host real ainda não exercitado.
- Fundação: cenário de relação observada não presume vínculo de símbolo ou contrato legítimo; segundo símbolo distinto pode existir no mesmo arquivo. Não constitui avaliação intelectual independente.
- Novo incremento: painel de curadoria permite vínculo explícito de candidata exata em staging e consulta local de classificação, estado, gates registrados e recibos de uso. Sem promoção automática ou inferência de ganho. Correção da mistura de stderr/JSON observada no CI 47755818905, que passou nos dois jobs test mas falhou no smoke do ZIP; novo CI obrigatório.

## Candidata de fechamento — Academia, Portal e auditoria
As fatias posteriores incluem preparação de variantes em worktrees dedicadas, gate de comportamento atestado localmente, instalação hash-bound e rollback de skill; inspeção de planos/resultados/consultas no portal, fallback autenticado e reconciliação histórica da Fundação. O CI de 69881fe (47835127405) aprovou Windows/Linux/package; após isso novas mudanças exigem novo CI. A matriz V5_REQUIREMENT_AUDIT.md inventaria os 108 itens individualmente, sem aprovar C01–C30. Ver V5_CLOSURE_PILOT.md para o roteiro atual. A certificação intelectual da Fundação, host/Editor reais, promoção comportamental real e as duas missões continuam dependentes da execução do piloto. Não publicar release estável.
