# PROGRESS — implementação MagicArchive, revisão 2

## Estado atual

Auditoria/planejamento concluídos. Implementação multi-wave parcial. F00 COMPLETE; 95/108 requisitos funcionais IN_PROGRESS, 13/108 TODO, 0 com aceite integral declarado. Último código verificado: `1cea6e4d6eaae07a6d9fc0aa16c5785e341d7d95`, [CI 47602517431](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47602517431) — 150 pass, 0 fail, 1 skip em cada SO (Windows e Ubuntu), dashboard/atlas/packager/smoke instalador sem host aprovados. Schema 24 verificado apenas em fixtures; schemas 25–26 aguardam CI; nenhuma migração sobre dados reais. C01–C30 not_executed. BL01–BL06 abertos. Branch Companion acumulou fatias dependentes sem merge main, tag, release ou instalação real. A main permanece `4446df18c833afd8dbe9251663dbe8982e3f8dca`.

## Próximo passo

Retomar `magicarchive-v0.9.0-companion`, conferir HEAD/CI. Não reiniciar planejamento. Concluir lacunas de robustez de E01–E12 (índice retomável, entidades de qualidade, contratos, manifests e continuidade); P01/P02/P05–P12 (CLI comprovado, Roslyn, Forja, validação de tools); B03/B05–B09/B12 (curadoria, identidade/versionamento, genealogia, rollback); AC03/05/07–08/10/12–13 (reprodução, comparação controlada, avaliação e métricas). G01–G05/G12 e O03/O05–O11 dependem de revisão/isolamento e gates, mas preparar fatias independentes. UI13 continua TODO; UI08/11 parciais; UI07/12 parciais, outras parciais. Priorizar manifest/contratos/freshness de contexto e testes de integração antes de expandir autonomia. Não habilitar promoção, execução de código candidato, write leases duráveis nem publicar sem evidência/autoridade. Registrar estado por requisito, não declarar RC até cumprir a matriz.

## Ledger de execução

| Registro | Estado | Evidência / fatia | Pendências |
|---|---|---|---|
| Auditoria v2 / F00 | COMPLETE | baseline e documentos preservados | — |
| A01/A03–A10 | IN_PROGRESS | Sanctuary + regressões atuais | A02 instalação real, recovery distribuído, política independente |
| M02–M11 | IN_PROGRESS | missões, consultas, hooks opt-in, risco/preview | M01 descoberta real, M07 política completa, associação host/quota |
| E01–E12 | IN_PROGRESS | cache por bytes, histórico, Oráculo, Tear, revisão de documentos posteriores, providers DB | E05/E09 robustez/aceite, E11 e completude E12 |
| P01–P04/P08/P09/P12 | IN_PROGRESS | descoberta CLI, preview semântico, inspeção YAML e guard de recibo | CLI/Pipeline, Roslyn, Forja, Unity real |
| B01–B07/B09–B12 | IN_PROGRESS | recibos, classificação e arquivo de versões | curadoria/evolução/genealogia/continuidade, gate de promoção |
| AC01–AC04/AC06–AC12 | IN_PROGRESS | suites/trials/reprodução estáticos, observações, reserva local pesquisa | avaliação comportamental, tokens/quota real, formação e orçamento geral |
| G01–G03/G05–G12 | IN_PROGRESS | identidades globais candidatas, aliases locais, Códice, pesquisa | biblioteca global, revisão, transferência, experimentos vinculados |
| O01–O08/O10–O12 | IN_PROGRESS | preview DAG, replanejamento e guarda de lease | replanejar, worktrees, integração, evidências de host |
| UI01–UI12/UI14 | IN_PROGRESS | painéis reais parciais, estrutura existente | navegação e browser E2E; demais UI |
| RC01–RC06/V101–V105 | TODO | nenhuma prova C final | implementação restante e gates |
 
## Registro por fatia

```yaml
planRevision: 2
specRevision: 1.0
baseline: 4446df18c833afd8dbe9251663dbe8982e3f8dca
branch: magicarchive-v0.9.0-companion
lastVerifiedCommit: 1cea6e4d6eaae07a6d9fc0aa16c5785e341d7d95
activeSlice: multi-wave-foundation-context-academy-unity-learning-codex-research-orchestration
status: IN_PROGRESS
requirementsInProgress: 95
requirementsTodo: 13
requirementsFullyAccepted: 0
workingTreeOwnership: [] # GitHub commits only
migrationsApplied: [7-test-fixtures-only,8-test-fixtures-only,9-test-fixtures-only,10-test-fixtures-only,11-test-fixtures-only,12-test-fixtures-only,13-test-fixtures-only,14-test-fixtures-only,15-test-fixtures-only,16-test-fixtures-only,17-test-fixtures-only,18-test-fixtures-only,19-test-fixtures-only,20-test-fixtures-only,21-test-fixtures-only,22-test-fixtures-only,23-test-fixtures-only,24-test-fixtures-only]
tests: [CI-47602517431-Ubuntu-150pass-1skip,CI-47602517431-Windows-150pass-1skip]
evidenceRefs: [CI-47592325883,CI-47593073547,CI-47593169227,CI-47593302906,CI-47593547352,CI-47593753958,CI-47594226036,CI-47594358584,CI-47594536231,CI-47594667348,CI-47594861738,CI-47594996794,CI-47595150382,CI-47596256692,CI-47596489922,CI-47596899686,CI-47597272797,CI-47598233915,CI-47598466166,CI-47598686309,CI-47598914573,CI-47599184393,CI-47599349608,CI-47599822405,CI-47600043690,CI-47600302888,CI-47600633434,CI-47600947923,CI-47601120109,CI-47601604431,CI-47601813988,CI-47601980080,CI-47602274903,CI-47602517431]
blockedBy: [BL01,BL02,BL03,BL04,BL05,BL06]
nextCommand: "Reconcile HEAD and CI; implement E11 candidate contract evaluation and P01/P02 capability-bound Portal, then AC07/AC08 and G/O independent slices; preserve security gates"
```

Estados de código TODO/IN_PROGRESS/IMPLEMENTED/VERIFIED/BLOCKED não substituem status de testes. Atualizar a cada fatia significativa; SHA de commit final no checkpoint posterior (evitar auto-hash circular). Registrar alterações humanas separadamente sem expô-las em relatório público.

## Protocolo de interrupção

Salvar diff próprio, IDs, branch/SHA, schema/epochs, jobs e recursos temporários próprios, comandos/resultados, bloqueios e menor próxima tarefa independente. Não limpar workspace; não repetir side effects incertos. Na retomada, verificar journal/hashes antes de reenfileirar; recalcular apenas evidência afetada por HEAD/dirtyDigest. Se bloqueado por host, seguir tarefas de repo e entregar handoff concreto. Não prometer atividade em background.


## 17. Blockers e gates de liberação da revisão 2

| ID | Bloqueia | Como resolver / alternativa | Evidência de saída | Estado inicial |
|---|---|---|---|---|
| BL01 | Autonomia com código candidato e garantia contra autoelevação (P10/B08/C15/C28) | Provar sandbox e fronteira do ator no Windows; runtime alternativo local autorizado; perfil cooperativo exige limite de ameaça explícito, não elimina sandbox da Forja | T-F03/F04/F27 + relatório de permissões; nenhum canário lido/exfiltrado | BLOCKED_LOCAL |
| BL02 | Discovery/comandos/correlação/subagentes/atualização Companion (C02/C06/C08/C22) | Diagnóstico host real por variante; namespace/prompt suportado; sequencial para paralelo indisponível | Versão, discovery, bindings, receipt de hooks e aceite do fallback C06 se usado | BLOCKED_LOCAL |
| BL03 | Consulta e atribuição de cota (C23) | API oficial comprovada na versão; se só TUI, consulta assistida observada e aceite explícito da limitação | Snapshot fonte/grupo/instante/expiração, sem atribuição causal multichat | BLOCKED_LOCAL |
| BL04 | Compilação/testes/captura/profiling Unity (C11–C14/P06) | CLI/Pipeline/Editor reais; UPM complemento autorizado; investigar faltas sem simular | Command manifest, XML/relatórios/capture/profile, caso negativo real | BLOCKED_LOCAL |
| BL05 | Atualização distribuída real/publicação (C04/C26/V104) | Preparar releases/artefatos privados; obter autorização específica de publicação quando necessária; dry-run não encerra C04 | Pacote SHA/manifest, instalação real, update/recovery e activation epoch | BLOCKED_AUTH_OR_LOCAL |
| BL06 | Mudança no núcleo de segurança/avaliação e ativação da política (A09/G12) | Preparar diff concreto e testes independentes, revisão humana exigida pelo contrato; autorização de produto não é autoaprovação pelo agente | Review vinculada a digest de política/suite, T-F01/F02/F12, registro da concessão | BLOCKED_REVIEW |

Estes blockers não exigem respostas antes de começar toda implementação. Executar tarefas independentes, preparar resultado reviewable e pedir somente decisão realmente necessária. Não usar silêncio como aprovação. Não permitir que aceitação de um fallback operacional dispense D17 ou declare capacidade ausente presente.

## 18. Plano de execução e checkpoint inicial

**Wave 0:** F00, A05, inventário de dados/compat; registrar plano/especificação/PROGRESS/TRACEABILITY. **Wave 1:** A06/A08/A07, correções F01/F02/F27, base A09 e revisão BL06; A01/A04 em trilha de distribuição. **Wave 2:** M03/M06/M08/M09, AC01–AC04/AC06 determinísticos, E01–E05; M01/M02 dependem descoberta local para prova, não para contratos. **Wave 3:** E06–E12, P01–P10 e observação AC09–AC11; D08 aguarda BL01 para execução autônoma. **Wave 4:** B completo, AC05/AC07/AC08/AC12/AC13, G e O nas dependências específicas da §16. **Wave 5:** UI integrada, RC01–RC06, C01–C30, V101–V105. UI funcional começa em cada wave, não apenas no final.

Comandos/tests exigidos por fatia: testar casos T-ID-P/N indicados, testes T-F aplicáveis, regressões do perfil, schema/API transport parity e revisão de diff. Marco: suíte completa, dashboard typecheck/build, checks de atlas/release, CI no SHA integrado. Prova local contém versão real do host/Editor e artefatos. F00 não deve executar Unity no Fragmentos.

Checkpoint inicial de implementação: todos os 108 IDs TODO; nenhuma branch de implementação criada; base fixada acima, HEAD revalidar. Testes da auditoria são baseline, não aceitação de código futuro. Registrar cada conclusão como `{id,status,branch,sha,paths,tests,evidence,limitations,next}`. Implantar migrador/projeção com fixtures antes dos domínios; sem reset/clean/force push. Em interrupção, salvar alterações próprias e evidências sem encobrir dirty tree humana. Próximo ID se nada existir: F00; depois A06 e A05.

## Execução iniciada — F00
- Main e base conferidas no GitHub: `4446df18c833afd8dbe9251663dbe8982e3f8dca` (CI Core checks run 47575430896: success).
- AGENTS.md revisado. Branch `magicarchive-v0.8.3-sanctuary` criada sem alterar main.
- Plano auditado, rastreabilidade, checklist e relatório importados; especificação normativa no anexo N e SPECIFICATION.md.
- Acesso ao checkout local bloqueado por DNS; trabalho via GitHub, CI remoto necessário. Working tree do usuário não foi acessado nem modificado.
- Todos os 108 IDs e C01–C30 continuam pendentes. Próximo: A06/F01, A08/F02, A05; BL01–BL06 permanecem.

## A06.1 / F01, F20 — primeira fatia (implementada, CI pendente)
- Ingress HTTP de relatos e fila observacional com allowlists. Recibos de checker e decisões de usuário marcados pelo serviço; replay legado não conta checker não verificado como validação independente. Decisão humana distinta de prova técnica.
- Store compara corpo canônico no retry e usa BEGIN IMMEDIATE para dedup, validação e append. Conflito de ID retorna HTTP 409.
- Testes T-F01/T-F20 dirigidos adicionados. Ainda não é o gate de aceitação completo: faltam schema v2, binding de critérios imutáveis, cobertura, receipts normalizados, outbox e fronteira OS. A06 e F01/F20 permanecem IN_PROGRESS; BL01/BL06 não resolvidos.

## A08.1 / F02 — containment (implemented, CI pending)
- Agent result/release can no longer write validated. Live lease, fencing epoch and expectedRevision required for renew/result/release; cross-project/reused delegation IDs rejected. Waiting retains ownership. Legacy validation retained as history, not closure evidence.
- New negative/positive regression tests; MCP definitions and native mission skill updated. This is a fail-closed containment, not full evaluateAcceptance. Missing: durable late_report, version-bound acceptance gate, persisted evidence registry, transport parity for nested schemas, replan/mission integration. F02/A08/A09 remain IN_PROGRESS. Existing leases without fencing require expiry/reconciliation; no auto-promotion enabled.

## A04.1 / F27 — exclusão de serviço (implementada, CI pendente)
- Lock exclusivo wx antes de abrir/migrar DB, identidade por nonce/bootId, fingerprint de processo no Linux; lock ambíguo ou órfão bloqueia escrita, não é removido automaticamente. Release exige ownership. Testes de dupla aquisição e release tardio adicionados.
- Windows ainda não tem fingerprint externo comprovado; estado live_identity_unverified é conservador. Recuperação offline/maintenance epoch continuam pendentes (A04/F27 parcial, BL05). A fixture S7 foi adaptada para o canal interno após CI 47588383592 detectar uso de append genérico. Não relaxamos o gate.

## A05.1 — diagnóstico de capacidades (implementado, CI pendente)
- `node scripts/diagnose.mjs --capabilities-only`: versões e ajuda de Node/Git/agy/Unity/gh, manifesto Core/Companion/UPM, projeto Unity opcional via config. Não inicia inferência, slash commands ou Editor; stdout bruto não é publicado no relatório. Distingue binário ausente, timeout, falha e anúncio de ajuda. Host discovery, permissões efetivas, CLI operacional e quota continuam not_tested.
- Teste determinístico com runner injetado; A05 permanece parcial até piloto local e diagnóstico de permissões. Sem alterações no Fragmentos.

## A07.1 / A06.2 — migration 7 and receipt persistence (implemented, CI pending)
- Schema 7 adds scopes/projects (unbound, not a filesystem grant), operations/outbox catalog, evidence and projection version table. Preserves event bytes/cursors/highwater, archives and regeneration previews; refuses unknown event schema/index/trigger/FK instead of dropping. Legacy tables remain untouched. Event+receipt atomic and replay checks receipt scope/digest. Old marks without matching receipt become legacy_unverified, no promotion.
- Retention remains explicit and offline, protects learned/checker/receipt events and supports legacy/scoped restore. New tests cover v6 with archives/unknown data, migration rollback and forged/damaged receipts. No activation epoch/complete backup, no event v2 writer or operation scheduler yet; A06/A07 remain IN_PROGRESS, BL05 prevents release. Do not install this branch over a live v0.8.2 until upgrade gates reviewed.

## Checkpoint de CI — código verificado

- `d188ceb631d27d23db1b90419f7445b7d9591860`: [Core checks 47589122796](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47589122796), 106 casos por SO: 105 passaram, 0 falharam, 1 skip; build/typecheck dashboard, atlas, dry-run release e smoke Windows sem host aprovados. O artefato portátil de CI não equivale a release liberada.
- Primeiras regressões detectadas pela CI (fixture S7 do canal genérico de checker) corrigidas sem relaxar a autoridade; 47588679450, 47588780073 e 47589122796 verdes.
- A migração 7 foi exercitada em fixtures, não nos dados do usuário. F01/F02/F20/F27 parcialmente contidos, não fechados integralmente; receipts não são fronteira OS. O gate de promoção permanece fechado. Compatibilidade de clientes legados com fencing/revisão precisa de reconciliação.
- A06.3 é próxima menor fatia independente; não reiniciar F00. Todo escopo normativo continua preservado. Não instalar a branch sobre dados reais antes dos gates de upgrade/review.

## A06.3 / A08.1 — durable operations (CI pending)
- Serviço de operações/outbox com submit idempotente, CAS de revisão/epoch, eventos v2 internos e recibo de observação atomicamente persistidos, polling/cancel HTTP e MCP. Primeira operação real: inspeção limitada de arquivos explícitos por SHA-256, sem execução de código candidato ou promoção. Recovery marca interrupção ambígua sem rerun. Manutenção bloqueada enquanto houver operações inconclusas.
- Path guard comum endurecido para prefixos, dispositivos/ADS, escapes codificados e erros de lstat. Testes de concorrência, cancelamento, crash, isolamento e replay. Limites: ainda falta scheduler de efeitos externos, política versionada, recovery explícito, eventos v2 de outros domínios e gates locais. Nenhuma prova C final encerrada.

## A08.2 / A09.1 / F08 / F25 (CI pending)
- New broker policy v1 digest: default deny, R0 explicit inspection, R1 human-only reconciliation of interrupted read-only jobs; no automatic promotion. Pending jobs whose policy digest changed go to recovery. Reconciliation discards the unpublished result, never repeats effects.
- Core now hosts incident/dossier writes formerly performed directly by new MCP; auth and maintenance gate reused, atomic safe paths and bounded legacy event payload. Legacy installed clients with terminal access and file/event crash gap remain limitations; full publisher journal pending.
- Diagnostics drawer now exposes durable operation queue/manifest/cancel/reconcile. SSE dedup uses monotonic cursor (bounded). Protected service/install roots excluded from new file hashing. Browser real E2E pending; no UI proof C marked passed.

## A04.2 / A03.1 / F07/F27 (CI pending)
- Maintenance boot freezes all API routes (except status), workers and hook drain until matching activationEpoch is persisted by updater; malformed/mismatched lock fail-closed. New target must report boot integrity, FK, schema/cursor and matching frozen job. Real-service fixture now verifies read/write rejection before activation. Existing v0.8.2 workers without this handshake still require separate migration plan; full backup/spool and old writer isolation not yet complete.
- `node scripts/recover.mjs --data <dir>` previews a dead-owner lock; `--archive-orphan --expected-hash <sha> --confirm` archives exact original bytes only if owner provably dead. No process kill or automatic removal. Ambiguous/malformed/Windows identity reuse still requires manual review; cooperative boundary only.

## A07.2 / A10.1 — local library snapshot (CI pending)
- Snapshot v2 offline under exclusive real/demo locks, SQLite v1 compatible backups + table inventory/cursor, staged candidates/journals/artifacts/suites/queue and bounded project learning files with post-capture hash/manifest verification. Unknown roots retained in place; excluded files explicit; snapshot marked partial, local-only (artifact content not secret-scanned). Worker now captures this before applying update and uses its SQLite backup for pre-activation rollback.
- Restore v1 acquires real/demo exclusive locks before swap and retains pre-swap/staging if rollback itself fails. No automatic artifact restore, no claims of complete backup, no host spool handshake or old-client writer exclusion yet. T-F06/F09 fixture captures custom table/queue/skill and aborts on concurrent human edit.

## A01.1 / A04.3 — provenance and release hold (CI pending)
- Portable build emits RELEASE_MANIFEST.json inside SHA manifest and alongside ZIP, recording distinct Core/Companion/UPM/storage versions, Git-observed SHA and tracked cleanliness, compatibility and explicit candidate/dry-run state. Release workflow calls a fail-closed gate: no tag can publish this development branch until the final independently reviewed publication authorization mechanism is implemented. No tag created.
- Restore writes durable recovery marker before swapping DB, verifies rollback bytes, keeps snapshots and blocks server startup if marker remains. Offline recovery of incomplete DB swap still needs an explicit reviewed recovery implementation; orphan lock archive does not clear this marker.
- Added backup:library/recover scripts, no version bump or host-certification claim. A01/A03/A04/A10 remain partial; BL05/BL06 outstanding.

## A04.4 / F06 — hash-bound offline DB recovery (CI pending)
- Restore journal v2 records original and incoming DB hashes before swap; rollback reconciles expected bytes, blocks unknown divergent changes, retains snapshots and marker. Explicit `recover -- --inspect-restore --data <dir>` and `--restore-db --expected-hash <sha> --confirm` support recovery only with matching hashes and exclusive locks. Human edits require manual reconciliation; no auto-kill. Test injects divergent bytes during restore, proves no overwrite, then recovers original after explicit fixture reconciliation.
- Still partial: manual recovery of unknown/malformed journals and interrupted installer file swaps, Windows process-identity proof, complete distributed artifact restore and independent security review remain.

## A06.4 / A08.3 — transport and root binding (CI pending)
- Inspection jobs pin a canonical root fingerprint at submission; a changed registration fails instead of redirecting an old job. New v1 scope errors structured; maintenance status no longer triggers active mission/cache scans while frozen.
- Real service fixture exercises HTTP + MCP same-key retry, different-input conflict, nested invalid input, two-project isolation, v2 ingress spoof and durable journal. Added root redirection negative fixture. Coverage remains limited to implemented broker, not every legacy API/schema.

## M03.1/M06.1/A09.2 — persistent mission core (CI pending)
- Companion branch derived from verified Sanctuary SHA 1a5cc4b (CI 47590873842: 115 pass/0 fail/1 skip per OS). Schema 8 creates independent missions, immutable plans, explicit primary bindings/run aliases, criterion history. Synchronous command ledger uses scoped idempotency and CAS; events/projections commit together. Legacy data/events untouched. Technical acceptance supports one deterministic exact-file SHA-256 criterion and version/baseline/scope-bound receipt only; other checkers/human criteria remain pending, no `validated` transition or promotion activated. Git-visible baseline bounded and conservative; unknown baseline blocks execution/check. This is Wave 2 preparation on a dependent branch, not completion of Wave 1 or security approval.

## M02.1/M03.2/M04.1/M05.1/M06.2 — Companion transport and mission tests (CI pending)
- MCP tools expose create/list/read/resume/branch/bind/revise/transition/check/results using the same HTTP services. Updated native mission skill with explicit identity, fallback and immutable plan rules, without claiming slash discovery. Binding replacement requires current primary binding version. Historical retry returns original response even if baseline changed; fresh checks compare live baseline. Added fixtures for restart/cross-project, cycle/weights/criteria preservation, forged receipt and baseline change, real Git tracked/untracked edits.

## M10.1 / M11.1 — versioned creator consultation (CI pending)
- Migration 9 adds mission question/answer records, preserving schema 8 fixtures; policy/artifact migration originally numbered 9 must follow at 10 or later. Core exposes structured choices/recommendation, optional expiry, deferral and human-only answer with notes. ACK requires current plan and explicit primary session binding; stale answers remain history. Task blockers propagate to DAG dependents, not unrelated tasks; mission implementation transition cannot close with unacknowledged blocking decisions. Replan deliberately invalidates old question versions. MCP has no answer-writing tool. Initial Core protocol capability advertisement added; no host handshake proof.

## M05.2/M10.2 — platform baseline diagnostics and replan blockers (CI pending)
- CI 47591706895 found Windows baseline fixture unknown. Root equivalence now uses relative path; unknown baseline includes stage reason for diagnosis. Replan reissues blocking consultations with new IDs/current version; old decisions remain history, no silent removal of blockers. No permission to promote.

## M10.3 / UI mission cards (CI pending)
- Mission drawer has real create/list/resume prompt, plan criteria and versioned decision cards. Choice/notes/defer use admin-only API. Live panel hidden in historical replay/demo; old chat projections remain separate. No native dispatch, browser E2E or host discovery claimed.

## M05.3 / M10.4 — native filesystem root and transport fixture (CI pending)
- Windows CI diagnostic `root_mismatch` in run 47592123120. Use native realpath plus nonzero filesystem directory identity when native spellings differ, and require Git show-prefix empty (not a nested directory). Linux included-scope matching remains case-sensitive. Added actual HTTP/MCP mission and decision flow with real Git fixture and exact-byte check; no host claims.

## Checkpoint verificado — Companion, Wave 2 parcial

- SHA `219328aaadd492b68813e6648656e1dd09b08445`: [CI 47592325883](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47592325883), **121 casos por SO: 120 passaram, zero falhas, 1 skip**. Windows root mismatch observado nas execuções 47591706895, 47591913931 e 47592123120 foi resolvido com realpath nativo e identidade de diretório, sem dispensar checagem de raiz. Fixture real Git + HTTP/MCP, consultas humanas, critérios, retomada, DAG e regressão da migração verdes. Dashboard typecheck/build, atlas e empacotamento aprovados; smoke Windows sem host aprovado. Provas C finais não executadas.
- M03/M04/M05/M06: persistência, vínculos explícitos, branching lógico, plano imutável e baseline observado; não equivale a roteamento automático do host, worktree, aceitação completa ou atualização incremental de evidência. M02: fachada skill/prompt e ferramentas MCP, `/mission` real não comprovado. M10: cards funcionais com resposta humana e ACK vinculado, reemissão de bloqueios em nova versão. M11: anúncio inicial de protocolo, não negociação completa nem update Companion. A09: gate estreito file_sha256, apenas critério exato; sem validated/promoção, sem isolamento OS. UI: painel live separado do legado, browser E2E pendente.
- Schema 8/9 somente fixtures, não dados reais. Faltam migração das perguntas/aliases legados, decisões por risco/waivers revisados, limites robustos de baseline para grandes Unity repos, histórico/consulta paginados completos, captura de modelo/quota, integração do scheduler e avaliação de artefatos/versionamento. Não declarar M inteiro concluído. A01/A03/A10 também parciais na Sanctuary.
- Preservar branch Sanctuary e main. Retomar na Companion, M08/M09 e restantes dependências conforme plano; revisão independente BL06 antes de qualquer promoção. Sem tags/releases, sem alterações no Fragmentos.

## M08.1/M09.1/AC09.1 — observação de invocações (CI pendente)
- Migration 10: opt-in explícito separado, mirror local de consentimento, observações de Pre/PostInvocation conforme contrato documental auditado, somente allowlist de IDs/modelName/invocationNum. Sem conteúdo de prompt, token ou quota. Dedupe fase/ID, agrupamento descritivo por sessão/invocationNum; IDs ausentes não inventados, nenhum vínculo automático de missão. Ingestão por fila separada não gera run ou recibo técnico. API scoped, escrita de consentimento/purge admin-only. Dados legacy de tokens renomeados reported_unverified. Host real ainda não comprovado; hook local não constitui autoridade OS. M08/M09/AC09 parciais.

## AC09.2 / UI observatory (CI pendente)
- Painel real no diagnóstico: consentimento por projeto, contagens descritivas, modelos desconhecidos e conflitos, atualização e exclusão confirmada. Sem ranking ou cota inventada. Snapshot inclui mirror do consentimento; restore distribuído continua parcial.

## E01.1/E02.1/E04.1/E10.1 — bounded inventory and history (CI pendente)
- Fundação reutiliza análise somente após re-leitura/hash de amostra completa, incluindo systemId; cache v2 não confiado. Leitura com path guard/fstat, cobertura completa/parcial por arquivo, erros e exclusões agregadas. Truncamento não equivale a investigação completa. Git archaeology limitada a IDs e paths já admitidos, sem mensagens ou patches. Testes de edição mesmo tamanho/mtime, truncamento e conteúdo privado. Cache reutiliza parsing, não economiza bytes de verificação. Scan retomável completo e invalidação de context packs ainda pendentes; não é prova semântica Roslyn.

## E06.1/E07.1/E08.1 — Oráculo/Tear (CI pendente)
- Live server-owned bounded discovery; reverse dependency closure tracks paths/evidence/confidence, ambiguous edges and unmapped paths stay gaps. Risk conservative; rank specialist by explicit path/system/distance with deterministic tie. Context selects mandatory immutable mission plan then source/contract candidates/gaps, exact selected serialized bytes, explicit budget failure and omissions, index/impact/pack hashes. HTTP/MCP real routes. Active contract registry not enabled, optional activeContracts in pure selector tested only; no persistent pack retrieval, full workspace baseline or auto-delegation yet. E06–E08 partial. Native Git identity/time budget corrected for history.

## AC-base.1 — AC01/AC02/AC04/AC06 deterministic staged-text trials (CI pendente)
- Schema 11 stores immutable versioned suites and idempotent hash-bound trials. Admin-only suites/heldout API; exact real staged package integrity, bounded files; evaluator runs literal positive/negative/hash/existence checks without executing candidate code. Comparator reuses legacy compareEvals with actual measured case outputs, same suite and staging environment, critical regressions block review. No promotion, no semantic competence claim, no OS heldout isolation, no model/cota data. AC03/AC05 and richer deterministic behavioral fixtures still pending. Staged integrity checks hardened before loading.

### Portal Unity: primeira fatia estática e auditoria transversal

P03/P04/P08 parciais: inspeção YAML limitada de Assets, GUIDs, ponteiros de script nulos, referências externas não resolvidas e cobertura explícita; endpoint real, sem abrir Editor. Identidade de relatório batch vinculada a nonce, checker, revisão, fingerprint e exit code; pedido de testes no fallback de compilação é not_executed. Checkers não passam silenciosamente por limite de inventário/meta. Oráculo normaliza objetos observados e valida paths contra missão antes da descoberta. BL04 continua aberto. CI pendente deste commit.

### Evolução: projeção inicial de experiências

B01/B02/B04/B10/B11 parciais: projeção paginada de tentativas de critério já persistidas pelo Core, checagem de binding e proveniência, referência de evidência/versão/baseline e distinção histórico/current plan (não freshness). Repetição entre baselines gera sugestão de revisão, não causa confirmada ou instalação. HTTP e MCP; nenhum candidato promovido, nenhuma migração adicional. CI pendente.

### Códice do Criador: fatia independente da biblioteca global

G06/G07/G08 parciais: schema 12, entradas locais de regra/preferência/hipótese/decisão contextual, edição explícita do usuário por CAS, histórico, desativação, remoção confirmada de payload ativo (retenção de backups/páginas físicas pendente). MCP somente leitura; conflito potencial por subject sinalizado, não decidido semanticamente. Nenhum conteúdo vira autorização ou é transferido para outros projetos. Ainda falta consulta integrada e UI. CI pendente.

### Códice: interface e integração contextual

UI10 parcial: formulário DOM acessível no diagnóstico, editar por revisão, desativar, remoção confirmada e aviso de conflito possível; sem navegador real. Tear inclui regras explícitas do projeto como contexto obrigatório, demais preferências opcionais (hipóteses com menor relevância), sem qualquer autoridade operacional. Inventário truncado bloqueia pack, conflitos retornam separados para revisão. CI pendente.

### Scriptorium e orçamento local

G09/G10/G11/AC11 parciais: schema 13, fila priorizada por impacto/custo, validade, reservas transacionais com limite explicitamente configurado pelo usuário (default zero), liberação por cancelamento ou relato, histórico e fontes HTTPS com versão/licença/datas/compatibilidade. Relatos são hipóteses não validadas, sem fetch ou execução em background; MCP enfileira e lê, usuário reserva/relata. Unidade é reserva local, não cota de conta. Falta ligação com experimento/Academia, orçamento geral e UI. CI pendente.

### Orquestração: primeira estratégia vinculada à missão durável

O01/O02/O04/O08/O12/M07 parciais: preview determinístico com DAG, baseline, bloqueios de decisão, tentativas e reservas, recomendação sequencial/direta/investigativa/Conselho/replanejamento. A reserva cooperativa de missão durável exige versão atual, tarefa elegível, scope incluindo meta e baseline; dependentes não avançam por receipt técnico isolado. Escrita durável bloqueada até ativação independente da política. Compatibilidade de delegações legadas preservada; ainda não é fronteira OS nem scheduler/integração/worktree. HTTP/MCP, testes positivos/negativos; CI pendente.

### Auditoria transversal de serviço

Fixture real do serviço HTTP local, Git e dois projetos: integração missão/plano/Tear/Códice, escopo e isolamento, estratégia sem autorização, pesquisa sem reserva de agente, Portal estático, experiência vazia, Academia reservada ao usuário. CI pendente; não substitui piloto Windows/Unity/Antigravity.

## Checkpoint de auditoria transversal verificado

CI [47595150382](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47595150382) no SHA `73093ec98e4f8411372e86dd62b4fe8553d31228`: 134 casos por SO, 133 aprovados, 0 falhas, 1 skip. Teste `consecration-cross-service.test.mjs` executa serviço local, Git e dois projetos; comprova acesso scoped e interop missão/Tear/Códice/pesquisa/Portal/preview. Não certifica navegador real, host nem sandbox. Fase M/E/P/B/AC/G/O/UI avançada em fatias dependentes sobre Companion, sem criar uma branch por fatia para evitar fragmentar o checkpoint. Sem publicação; versão de pacote não elevada artificialmente. A execução nesta rodada não concluiu RC. Persistem lacunas de repo e validações locais; não marcar C01–C30 pass. Progresso é incremental, não atividade em background.

## E07/E10 — manifest and bounded context verification (CI pending)
- Context packs bind project, mission, scope digest and immutable plan revision; selected source manifest includes IDs, content digests, byte counts and reasons. Budget-blocked results are hashable without being reported as ready.
- HTTP `POST /api/v1/context-pack/verify` and MCP `verify_context_pack` recompute from server-owned discovery and Codex; reject malformed hashes and mismatches, return bounded match only, no execution authority. Revalidation does not count as a newly delivered context pack in metrics.
- Unit and actual-service cases cover project/mission binding, stale Codex, external source edit, malformed hash and cross-project denial. CI not yet observed for this slice. E07/E10 remain IN_PROGRESS; no full-workspace freshness, durable manifests, mandatory active contract activation, source retrieval, watcher completeness or host proof claimed. No requirement count or final C proof changed.

## E05/E08 — explicit existing-definition coverage and relevance (CI pending)
- Foundation keeps exact existing IDs and explicitly scoped builders without silently asserting competence. Omitted systems record the definition and review requirement. Similarity remains a review hint instead of dropping a system based on generic tags or adjacent path names. Existing custom skills are preserved and not promoted into native agents.
- Academy path similarity now compares segment boundaries; Oracle ranks imported builders but excludes reference-only skills from delegation candidates. Regression cases for path-prefix collisions, actual discovery and skill identity, and builder ranking added. E05 moves to IN_PROGRESS, not accepted; content-quality and behavioral evaluation gates remain open. CI for this slice not yet observed.

## Checkpoint CI — E05/E07/E08/E10
- `ba658decaffec8bea16e9ac340c609a968f9be1b`: CI 47596256692 successful, 134 pass / 0 fail / 1 skip per OS.
- `639e3900a4aafada5ce36ae693a76168ed904354`: CI 47596489922 successful, 137 pass / 0 fail / 1 skip per OS; no local host proof or full requirement acceptance.

## P09 — versioned engineering Tool Forge staging (CI pending)
- Separate SQLite v14 immutable project-scoped engineering tool versions, explicit text source, manifest and local file hashes, closed bounded input/output schema subset, declared runtime/risk/resource/permission/entrypoint/provenance/test references, CAS and retry handling. No workspace reads, source execution, import resolution, promotion, install or effective permissions. Source review via local-user-only route; agent gets bounded metadata. Separate from pixel art Forge. Limits: 24 files / 128 KiB per package / 200 versions per project; source stays local but not fully secret-scanned. No remote dependencies or network grants. Runtime and resource declarations are not enforced execution limits yet.
- HTTP and MCP staging/list/read plus service and real HTTP integration tests; upgrade test updated. P09 moves to IN_PROGRESS, not accepted; CI pending. P10–P12 and BL01/BL06 unchanged. Need reviewed publisher, runtime/sandbox, behavioral test and quarantine before any execution; never add an unguarded run route.

## P09.1 CI / E09.1 — revisão posterior de documentos (CI pendente)
- P09 registry/staging schema 14: CI 47596899686 verde, 138 pass/0 fail/1 skip por SO; execução e grants continuam negados.
- Reconhecimento compara amostras do parser documental por SHA-256/bytes/cobertura, retorna reviewId estável e evidências documentais/observadas separadas. Documento novo/alterado, baseline legado ou cobertura inconclusiva pedem revisão; ausência da amostra não prova remoção. Nada modifica fatos, dossiês, decisões ou catálogo.
- E09 IN_PROGRESS: falta entrevista opcional persistida, fluxo autorizado/CAS de aprovação e validação semântica de contradições. Provas C inalteradas.

## E09 CI / B03.1 — classificação de experiências (CI pendente)
- E09: 140 pass/0 fail/1 skip por SO no SHA 636cbf9, CI 47597272797.
- B03: projeção por recibo do Core valida evento, plano, escopo, hashes e gate; hash estável da fonte não muda quando plano vira histórico. Destinos propostos (grimório/incidente/contrato/Guardião/Forja/Conselho) referenciam a mesma fonte, sem duplicar conteúdo nem promover. Observações contraditórias na mesma página vão ao Conselho; recorrência exige baselines distintos. HTTP/MCP e testes de recibos/tampering. Limites: conflito entre páginas não detectado, nenhum fato semântico, causalidade, skill/decreto/mago/decisão ou promoção automática demonstrada. B03 IN_PROGRESS; B04/B11 continuam parciais. CI pendente.

## B05/B07/B09.1 — arquivo de versões da Academia (CI pendente)
- Schema 15 aditivo: registro explícito por usuário local de cópia imutável dos bytes de uma candidata existente, verificados pelo hash de staging, com CAS de versão e hash de snapshot. Ancestralidade só referencia versões pré-existentes no mesmo projeto; versão nova deve referenciar a última do mesmo ID; sem herança de competência. Limites: 256 KiB/versão, 200 versões/projeto, tipos/caminhos de templates existentes. Sem publicação, ativação ou edição de workspace.
- Catacumbas: leitura histórica local e prévia de restauração hash-bound dos arquivos atuais; não restaura. MCP lista metadados, HTTP local-user registra/lê fonte/gera preview. Tests: staged source adulterada após registro, conflitos, escopo, restart, ancestry e preview após edição humana. B05/B07/B09 IN_PROGRESS, sem aceite integral; publisher transacional, integração com avaliação/política e restore criando versão nova ainda faltam. CI pendente.

## B03 CI / E12/B12.1 — continuidade dos novos domínios (CI pendente)
- B03 CI 47598233915 verde, 140 pass/0 fail/1 skip por SO no SHA 02838e1.
- Inventário de regeneração passa a comparar hashes por provider DB (planos, critérios/recibos, decisões, Códice, pesquisa, suites/trials, Forja, arquivo de entidades e histórico), além de arquivos e eventos existentes. Consultas fixas por projeto, snapshot SQLite read-only lógico, sem texto bruto/heldout na resposta. Dados continuam em suas tabelas; nenhuma mesclagem ou alteração automática. Qualquer provider alterado invalida a prévia; versões de preview anteriores à mudança exigem novo preview. Limites conservadores de 50k linhas/128 MiB; exceder aborta, não trunca silenciosamente.
- E12/B12 IN_PROGRESS; falta cobertura de staging/journals fora do DB na regeneração, revisão de relações/semântica, restore distribuído. O snapshot offline existente ainda copia SQLite. Teste de mudança posterior de Códice e isolamento entre projetos, persistência após reopen. CI pendente; schema 15 ainda não confirmado em ambos os SO.

## B05/B07/B09 CI / AC03.1 — reprodução estática (CI pendente)
- CI 47598466166, SHA 418786a: 141 pass/0 fail/1 skip por SO. E12/B12 CI ainda em execução no início desta fatia.
- Academia revalida trial, suite, caso, ambiente e bytes reais de staging antes de reproduzir falha; baseline já aprovado não é evidência de correção, regressões/critical failures distinguíveis. Schema 16 armazena reprodução imutável com IDs/hashes de trials, suite, caso, bytes observados e resultado; leitura e execução estática local-user, sem heldout MCP. Provider de continuidade incluído. Testes positivos, negativos, replay, escopo, adulteração e ambiente incompatível.
- AC03 IN_PROGRESS: não há ainda fixture de incidente real vinculada à execução comportamental isolada nem prova causal; não libera promoção, execução de código ou modelo. CI pendente.

## E12/B12 CI / UI03/UI04/UI09.1 — revisão operacional no dashboard (CI pendente)
- CI 47598686309, SHA d7276ba: 142 pass/0 fail/1 skip por SO. AC03 CI ainda em execução no início desta fatia.
- Painéis do projeto real ao vivo: Biblioteca Viva (classificações paginadas), Academia (trials por versão, casos estáticos, comparação/reprodução), Catacumbas (busca de versões, genealogia, leitura explícita de fonte, preview sem alteração) e Forja de Engenharia (lista, versões, manifesto, testes declarados, distinção permissões solicitadas/efetivas). Integrados aos drawers existentes, Forja de engenharia em Guardiões e não na Forja visual. Fonte/heldout continuam sob autorização do Core; requests cancelados no unmount/troca de seleção; dados não exibidos no replay/demo. Não cria novo botão de promoção/execução/restore.
- UI03/UI04/UI09 IN_PROGRESS; não há browser E2E, criação de suites/arquivamento na UI, graduação, navegação no mapa/rooms ou operações finais comprovadas. CI pendente.

## AC03 CI / B04.2 — revisão transversal (CI pendente)
- CI 47598914573 verde, 142 pass/0 fail/1 skip por SO no SHA 84a1bf4, schema 16 só fixtures. UI commit a7304cb: Ubuntu build/suite verde; Windows em execução no início desta revisão.
- Corrigida lacuna de classificação por paginação: Conselho detecta observações conflitantes dentro da página + últimas 1000 observações do projeto, retornando apenas fontes da página e limites de cobertura. Teste demonstra conflito mesmo em páginas de um item. Frontend invalida dados de consulta imediatamente ao mudar seleção/refresh, além do cancelamento da requisição. Sem novos requisitos iniciados nem aceites finais.

## AC10/AC12.1 — cota assistida e categoria de tarefa (CI pendente)
- CI anterior 47599349608 verde, 142 pass/0 fail/1 skip por SO. Schema 17 registra transcrições explícitas de observação de UI local, por grupo de modelos e projeto, com revisão CAS, origem, versão declarada, instante, expiração, hash e purge. Apenas usuário local acessa quota; não consulta TUI/API, não atribui consumo a missão, não exporta dados de conta ao MCP. Quota antiga é expired. Dados de conta não entram no inventário de aprendizado/contexto.
- Recomendação por categoria/risco/complexidade (economic/balanced/strategic) sem selecionar modelo ou ranking; sample declarado não é prova. HTTP, interface de consulta/registro e testes. AC10/AC12 IN_PROGRESS; BL03 continua, ausência de evidência real e métricas controladas. CI pendente.

## O03/O10/O11.1 — replanejamento e reconciliação de reservas (CI pendente)
- Corrigida falha transversal: omitir writeScope não pode conceder reserva de escrita por default legado. Durable mission exige readScope explícito e writeScope vazio. Revisão de plano bloqueia reserva ativa/ambígua; renovação e resultado de reserva durável exigem plano/estado executing atual. Release ainda permite encerrar tentativa. Sem auto-reaquisição; resumo de resume omite segredo de lease e distingue expiração observada.
- Replan vincula tentativa falha/expirada da versão anterior, requer mudança explícita de abordagem (título/dependências), preserva IDs, critérios, resultados e evidências declaradas; versão e CAS existentes. Journal de estratégia derivado de preview hash-bound e razão explícita, timeline paginada HTTP/MCP. Testes de bloqueio, restart, replay e escopo. O03/O10/O11 IN_PROGRESS: não despacha host, não redistribui agentes automaticamente, não adquire ownership OS, nem comprova integração/aceite. CI pendente.

## AC10/AC12 CI / E11.1 — candidatas de contrato v2 (CI pendente)
- CI 47599822405 verde, 143 pass/0 fail/1 skip por SO. O03/O10/O11 CI em execução no início desta fatia.
- Schema 18 adiciona arquivo imutável de contrato v2 e provas de fixtures; CAS/hash/parentHash e autorização local-user; subset explícito de invariantes de referência/coleção/valor/condicional, rejeita campos não suportados, cobertura positiva/negativa e condicional não aplicável; avaliação determinística de observações declaradas e persistência das provas, não Unity. Providers de continuidade incluídos. Contratos existentes não são modificados. E11 IN_PROGRESS: sem ativação, rollback ativo, integração de receipts Unity, cobertura real ou validação semântica independente. CI pendente.

## O03/O10/O11 CI / P01/P02.1 — descoberta CLI e plano semântico (CI pendente)
- CI 47600043690, 144 pass/0 fail/1 skip por SO. E11 CI pendente no início desta fatia.
- Fontes oficiais consultadas: https://docs.unity.com/en-us/unity-cli/reference/editor-project-commands ; https://docs.unity.com/en-us/unity-cli/reference/output-formats ; https://docs.unity.com/en-us/unity-cli/unity-pipeline/unity-pipeline-package (2026-12-05). CLI documenta commands --format json e command --project-path, recompile/test. Implementada captura explícita de diagnóstico local-user, sem inferência, instalação ou operações mutantes; version/help, JSON allowlist, hashes de streams, projeto/fingerprint e expiração. Env filtrado; não é sandbox. Schema 19 preserva snapshots e CAS. Comandos reais/shape não comprovados; parser desconhecido falha fechado.
- Preview semântico CLI-first compile/editmode/playmode, fallback compilation-only explícito local-user quando CLI não selecionado. Nenhuma execução, relatório de compilação, XML/test runner, dirty scene ou captura/profiler; P01/P02 IN_PROGRESS e P05/P06 TODO. CI pendente.

### Fatia UI07 / UI12 — painel Scriptorium e handoff explícito
- UI07: fila/fontes relatadas, reserva simultânea local, configuração CAS, solicitação, reserva, cancelamento e relatório de uma fonte; sem fetch externo nem afirmação de cota/execução. Experimentos vinculados e browser E2E pendentes.
- UI12: GET prepara prompt ligado à missão/revisão/plano; POST local-user grava relato de cópia após clipboard, CAS e idempotência; nenhum envio, confirmação ou execução presumida. HTTP cobre falsificação de despacho, conflito, escopo e repetição. Host real e browser E2E pendentes.
- CI anterior 47600633434: 146 pass / 0 fail / 1 skip por SO. CI desta fatia pendente.

### Fatia P12 — quarentena e aposentadoria de ferramentas
- Decisões por versão/hash, local-user, CAS, registro encadeado e persistente; sem mutação dos arquivos da ferramenta, sem restauração automática, sem execução autorizada. Lista, histórico e painel expõem estado; testes de isolamento, conflito, retry, restart e integridade. Monitoramento real de regressões e integração com seleção/rollback após sandbox ainda pendentes. Schema 20 / CI pendentes.

### G01/G02/G03/G05 — identidade global e adaptações candidatas
- Schema 21: versões globais imutáveis explícitas, origem segregada por projeto, proposta de alias local com versões/hashes fixos; atualizações globais não modificam arquivos nem emprestam competências. Compatibilidade universal ou versão Unity exata observada em ProjectVersion; desconhecida/incompatível bloqueia proposta. Prefiltro conservador de privacidade/licenças declaradas; não comprova sanitização ou licença. Global apenas local-user; sem transferência de código, acesso agente ou promoção. G04 continua TODO. Testes de escopo, CAS, restart, compatibilidade, privacidade e não sobrescrita; CI pendente. Global DB preservado in-place; inventário de origem/adaptação por projeto.

### UI08/UI11/AC07 — acervo global e provas por versão
- Painel global local-user com escopos, compatibilidade, generalização explícita, aliases e atualizações sem sobrescrita; key por projeto/token, consultas abortáveis, sem origem privada cruzada. MageInspector: consulta explícita por versão arquivada/hash, genealogia, provas estáticas reexecutadas, strata por suite/ambiente, falha de integridade exclui amostra; nenhum grau/ranking/competência herdada. Corrigida comparação estática para reexecutar ambos trials, não confiar em resultados adulterados. Treino comportamental/graduação, promoção e browser E2E pendentes. CI pendente.

### AC08 — Alquimia: experimento de comparação estática limitado
- Schema 22, preparação com baseline e 1–5 variantes vinculadas a trial/hash/suite/ambiente, orçamento de tentativas explícito, revisão CAS, retry, resultados persistentes inclusive falhas de reprodução, stop/cancelamento; única sugestão para revisão só com cobertura integral, ganho único e sem regressões/falha crítica. Não consome host, não executa candidatas nem controla cota real; nenhuma promoção. AC08 IN_PROGRESS, CI pendente. O06/O07 continuam TODO (worktrees e alternativas de execução real).

### O05 — worktrees Git próprias e conservadoras
- Schema 23; local-user cria worktree detached de commit do plano corrente, opt-in explícito para snapshot apenas committed quando origem suja. Diretório próprio derivado por hash, Git root/common-dir/fingerprint, journal antes/depois de efeitos e retry sem repetir efeito ambíguo. Hooks desabilitados, sem shell/rede; rejeita filtros customizados, submodules/symlinks e configurações não suportadas; não é sandbox. Remove sem force apenas worktree própria, HEAD intacto, status incluindo ignored vazio; erro preserva recursos para revisão. Sem stash/reset/prune. Teste com Git real em fixture, escopo, mudanças humanas, restart e falha injetada. Recuperação assistida/locks OS/integração de alternativas pendentes; O05 IN_PROGRESS, CI pendente.

### O06/O07 — Câmara com duas alternativas em worktrees próprias
- Schema 24, duas abordagens explícitas de mesmo plano/commit, IDs de worktree determinísticos e registro CAS; recuperação de retry não repete efeito ambíguo; cancelamento preserva worktrees e provas. Observações por invariantes exact-file do plano, hash de ambiente/contrato, critérios não executados explicitamente, checagem de alteração antes da comparação, falhas mantidas. Fixtures Git reais de isolamento de arquivos, regressão, cancelamento e comparação obsoleta. Não despacha host, não concede write leases, não executa código nem faz merge; critérios Unity/humanos não executados bloqueiam elegibilidade. CI pendente; O06/O07 IN_PROGRESS.

### B06 — evolução estrutural e aposentadoria de arquivo
- Schema 25; propostas create/merge/split/retire com justificativas de necessidade e reuso, IDs e versões distintas, genealogia verificada e referência explícita à amostra por sucessor. Revisão CAS local-user, aliases candidatos sem redirecionamento, nenhuma competência herdada. Aposentadoria seletiva de versão arquivada remove elegibilidade de nova generalização/adaptação, preserva fonte e prova; nunca altera entidade instalada ou catálogo ativo. Merge/split/create continuam bloqueados para ativação pelo gate B08. Testes de escopo, parentesco, rejeição e restart. CI pendente.

### G12 — revisão de propostas de melhoria do Core
- Schema 26; Scriptorium reported source IDs, branch dedicada magicarchive-improvement/<slug> existente em checkout Git do próprio Core, base/tip e ancestralidade observados, diff hash/paths/riscos e checklist independente fixo. Revisão local-user CAS, revalida tip/diff, rejeita autorização de merge/policy/release; sem execução, checkout ou alteração de código. Distribuição ZIP sem checkout degrada; criação de branch/patch e revisão independente ainda pendentes. Fixture Git real de branch e invalidação; G12 IN_PROGRESS, CI pendente.


### G12.1 — regressão Windows do checkpoint Companion
- CI 47602985602 no SHA 4d2d5d9: Windows 151 pass/1 fail/1 skip (G12 root canonicalization), Ubuntu verde. Alinhada canonicalização nativa com managed-worktrees; teste Git real adicional rejeita subdiretório do Core. Nenhum gate relaxado. CI deste fix pendente; hipótese de correção ainda não confirmada no Windows.

### UI13.1 — navegação DOM e fidelidade do minimapa
- Seletor visível e operável por teclado cobre salas, magos, estações e artefatos do mesmo mapa, inclusive sprites sobrepostos. Inspeciona alvo atual e cancela follow anterior. Teste unitário de equivalência de IDs/geometria e estado vazio.
- Minimapa respeita preferência de movimento do dashboard, corrige coordenadas quando redimensionado, não destaca repouso ambiental, estado desconhecido ou lifecycle sem execução como trabalho. Estados observados/relatados continuam distintos no fólio.
- UI13 IN_PROGRESS, CI pendente. Sem teste real de teclado/leitor de tela, contraste em navegador, replay/demo ou prova C30; não declarar aceite visual.

### M01.1 — inventário materializado do Companion
- Diagnóstico CLI inclui inventário fixo de manifesto/hooks/skills/workflow/observer/MCP, leitura limitada com verificação de identidade, hashes e estados missing/invalid/unsupported/changed; configuração MCP local tem somente status, sem hash ou conteúdo. App/CLI/IDE continuam discovery/invocation not_tested. Teste de materialização, corrupção e não exposição de segredo. M01 IN_PROGRESS; falta descoberta real, instalação/receipt e validação das variantes, BL02 aberto. CI pendente.

### A02.1 — instalação global do Companion com recibo
- CI 47603495733 (08ba546) verde Windows/Ubuntu. Instalador explícito chama executor Node local sem shell; inventário hash de plugin, versão CLI, validação, lock exclusivo, intenção antes de instalação, recibo instalado/ambíguo. Repetição consulta lista sem reinstalar mesmo pacote; versão/digest diferente ou falha ambígua exigem revisão local. Não grava saída bruta, não declara discovery. Configurações de projeto permanecem separadas. Testes com runner injetado (não host real), inclusive timeout/retry/lock. Recibo local desconhecido em snapshot é preservado no lugar; recuperação/atualização Companion e prova real pendentes. A02 IN_PROGRESS, CI pendente.

- A02 CI 47603905815 falhou no cleanup do diretório lock (`rmSync` EISDIR); substituído por `rmdirSync` não recursivo, preservando diretório não vazio. Nova CI pendente.

### P05.1 — Unity CLI Test Runner em worktree dedicada
- Consultadas referências oficiais https://docs.unity.com/en-us/unity-cli/reference/editor-project-commands e https://github.com/Unity-Technologies/skills/blob/main/skills/unity-cli/references/build-run-test.md (modo, timeout, output NUnit e exit 0/8/14). Executor assíncrono real, exige configuração local e confirmação de código committed confiável, worktree própria limpa/manifesto/plan atuais, journal antes do efeito, CLI help observado, versão Editor explícita, sem instalação automática e sem argumentos livres. Relatório privado único, hash, contagem NUnit validada, zero/skips não passam, conflito de envelope/exit bloqueia, timeout/ambiguidade preservam worktree e bloqueiam update/removal. Sem execução de candidatas nem sandbox. HTTP local-user only. Fixtures injetadas de CLI/NUnit; Unity real não executada. P05 IN_PROGRESS; falta prova no Editor, recuperação assistida, política de processo filho e UI. CI pendente.

- A02 fix CI 47604032216 verde Windows/Ubuntu. P05.2: teste Git real + runner injetado comprova autorização, exclusão de remoção/update enquanto testing, retry sem segundo efeito e invalidação após edição do baseline. Timeout do processo CLI tem grace limitado; não alega matar árvore de Editor. Estado de evidência stale não passa. CI pendente.

### P07.1 — Roslyn real, contexto de assembly explícito
- Worker C# .NET 8 usando Roslyn do SDK (sem NuGet de terceiros, sem Emit/analyzers/generators), referências por metadata e hashes, parse com defines/language, tipos plenamente qualificados, generic inheritance, partials, membros e arestas de símbolos; diagnósticos sem mensagens privadas. Script local prepara contexto com asmdef/paths/limites/revalidação; menu UPM exporta assembly selecionada pelo CompilationPipeline no Editor ocioso. CI executa self-test Roslyn real para herança, homônimos, partial, defines, dependência, referência ausente e adulteração, além de teste Node de paths e cobertura. Não distribui binários SDK ainda (build local explícito); não é compilação Unity, não integra automaticamente Fundação, fontes de packages/response files/analyzers e Editor real ainda pendentes. P07 IN_PROGRESS, CI pendente.

- P07 CI 47604575637 falhou antes do self-test: SDK 11.0.100 selecionado pelo runner apesar de setup 8.0, Roslyn referenciava System.Runtime 10. Fix global.json no projeto + working directory explícito, tratamento de asmdef vazio em export Unity e opções adicionais como cobertura parcial. CI pendente.

### P06.1 — observação local de Profiler e comparação descritiva
- P07 fix: CI 47604677221 verde Windows/Ubuntu; self-test Roslyn real aprovado e 161 pass/0 fail/1 skip por plataforma. Editor UPM ainda não provado.
- Menu Unity explícito local coleta 120 amostras de Main Thread/GC Allocated In Frame com unidades observadas, interrompe em mudança de condições/Play Mode/reload/timeout, export privado sem overwrite. Comparador Node valida amostras distintas e contexto idêntico, hashes dos arquivos, median/p95/extremos e deltas; revisões/cenário declarados, sem causalidade, aceite ou promoção. Testes de fixtures positivas e negativas. Game View, binding de execução, autenticação, UI/Editor real e C11–C15/C27 pendentes. P06 IN_PROGRESS. CI pendente.

### P10.1 — executor rootless opcional, ensaios reservados
- CI P06 47605025857 verde. Novo schema 27, suite privada local-user vinculada a hash de pacote, intent persistido, resultado por caso com saída esperada fora do container. Backend Linux rootless local opt-in com imagem Node já aprovada por ID imutável, sem pull, rede none, rootfs RO, sem mounts, sem privilégios, limites cgroups/CPU/PID/memória e probe de controles antes de cada caso. Somente funções Node ESM JSON puras R0 sem acesso ao projeto; nenhum uso automático, gate/promoção ou Windows Sandbox. Falha/limites/cleanup ambíguo bloqueiam evidência e manutenção. Configuração manual explícita; host real ainda não verificado, BL01 aberto. CI pendente.

- P10.2: execução assíncrona do CLI de container com limites de saída e tempo, cleanup observado também em sucesso, erro/timeout de cliente conservador exige recovery. Bloqueio de trials concorrentes/ambíguos e revalidação de pacote/config entre casos; mudança de política impede continuidade. CI pendente.

- CI 47605862639: falha de regressão no teste de migração legado que fixava schema 26; corrigido para comparar LATEST_SCHEMA_VERSION sem remover verificações de preservação de eventos, tabelas, cursor e FK. Nova CI pendente.

### AC05/AC13.1 — comparação assistida em worktrees de baseline comum
- Schema 28, protocolo/objetivo/permissões/host version fixados antes da execução, dois braços Git separados, controle skill ausente/treatment hash exato e baseline limpo (apenas remoção declarada no controle), sessões locais distintas e janelas sem sobreposição, observações de hook consentidas com pares Pre/Post e modelo quando disponível. Captura e revalida critérios exatos e condição, reporta métricas estratificadas por braço, confusores e inconclusivos sem causalidade, ranking ou tokens inventados. Host dispatch/ativação e controle produto global não comprovados; nenhuma execução Antigravity real nesta entrega. AC05/AC13 IN_PROGRESS. CI pendente.

- CI 47605991460: async patch gerou trecho duplicado por interpretação de sequência `$` em replace JS, causando erro de sintaxe e boot do serviço. Reparado bloco de cleanup, mantido timeout/recovery e flags. Testes de serviço/atualização permanecem obrigatórios; nova CI pendente.

### P11.1 — uso de ferramenta por missão, mesma versão e gate humano
- Schema 29, MCP propõe uso pure JSON e consulta recibos; Core fixa missão/plan/baseline/versão/hash/input, exige suite reservada integral aprovada pelo runner, revisão local-user de código/licença/input, config e ambiente iguais, autorização única expira em 15 min. Execução somente local-user, sandbox re-probe antes do payload, journal e fencing, quarentena ou mudança de plano/config invalidam resultado; consulta reuso por missões distintas. Sem promoção automática ou prova de sessão real Antigravity/Windows. Testes injetados; P11 IN_PROGRESS. CI pendente.

### B08.1 — gate independente de promoção, replay e baseline
- Schema 30, gate versionado de sucessor exato e pai arquivado, replay de ambos trials, ganho reservado, ausência de regressões/falha crítica, todos heldout, hash de preview comparado ao baseline ativo. Risco calculado por tipo (R2, regras/decretos R4); review CAS local-user, alteração invalida. Não satisfaz ainda prova comportamental independente e nenhuma promoção/ativação automática habilitada; fluxo manual legado permanece explícito, não equivale a B08. BL01/BL06 e C17 pendentes. CI pendente.

### G04.1 — publicação/adopção explícita de resumo generalizado
- Schema 31, publicação por local-user da origem, replay de suite estática exata integral, confirmação humana de privacidade/licença/generalização; somente resumo revisado (não skill, código, competência ou fatos provados). Adoção local exata e compatível em B, leitura MCP advisory com revogação de aprovação/adopção e aposentadoria da origem bloqueando consumo. Caminho cross-project consulta apenas metadados de validade, nunca lê arquivos brutos A; IDs/hashes privados não retornados. Sem injeção automática de contexto, sem promoção de agentes, avaliação semântica/privacidade independente ainda pendentes. Teste canário cross-project. G04 IN_PROGRESS; CI pendente.

- CI B08 47606681770: fixture da segunda versão não passava o pai obrigatório; corrigida chamada archive(2,two,b), sem alterar gate/validação de genealogia. CI P11 47606386366 verde Windows/Ubuntu, incluindo AC05/AC13 e Forja. Nova CI pendente.

### O09.1 — integração Git de contribuições dependentes em worktree separada
- Core exige DAG conectado de 3–8 tarefas, commits distintos filhos do mesmo baseline limpo, sem drivers/config externos ou mudanças de attributes/modules. Intent persistido antes de efeitos Git; merge-tree + commit-tree reais, ancestralidade e árvore verificadas, checkout detached separado. Conflito preservado e recovery_required, origem não movida. Observação de critérios fixos no resultado; autorização explícita CAS publica apenas nova branch local de revisão se todos critérios exatos de >=3 tarefas correspondem. Nenhum push/merge na origem ou aceite de missão automático; P05 pode rodar teste Unity na integração, mas testes runtime cruzados e merge final autorizado ainda pendentes. Teste Git real positivo/negativo, restart e preservação da origem. O09 IN_PROGRESS, CI pendente.

### UI — revisão estática e ensaios da Forja
- Painéis locais ao vivo criam gate a partir de trials/arquivos correspondentes, listam bloqueios e registram decisão CAS sem autorização de promoção; Forja prepara suite privada por versão/hash e exige confirmação de ensaio, mostra resultados persistidos. Corrigido texto que dizia não haver sandbox algum. UI não prova execução real nem substitui validação no host. CI pendente.

### Pré-Consagração 1 — robustez da Fundação e continuidade
- CI e0da5e4 (47607369584) verde. Fundação passa a orientar revisão por símbolo/caminho observado, consumidores/dependências confirmadas, lacunas e testes reais; não usa regra .meta para projeto não Unity nem caminho inventado para Guardião. Inventário de regeneração inclui stores locais dos schemas 27–31 (Forja, experimentos, gates e aprovações/adopções), mantendo somente hashes/contagens. Testes positivos/negativos e CI pendente; nenhuma certificação C03/C05.

### Pré-Consagração 2 — pacote piloto isolado
- Verificador local exige inventário SHA256 completo, candidato Git-bound e clean, sem arquivo extra/link. Novo Start-MagicArchive-Pilot.cmd usa cópia descartável, storage próprio, porta separada, configuração MCP preservada e token privado; não instala plugin global, não muda produção, não habilita Unity batchmode. Fixture de integridade, conflito e isolamento. Não autoriza release ou prova host real. CI pendente.

### Pré-Consagração 3 — Game View e prova Windows Sandbox
- Fundação fc994b9 CI 47607788822 verde Windows/Ubuntu. UPM menu Game View pede Play Mode humano/graphics/scene, captura próxima frame por API Unity, valida PNG/tamanho e exporta hash + condições; real Editor não executado. Gerador Windows Sandbox de prova sintética .wsb usa mapping read-only, networking/clipboard/devices disable e ProtectedClient; não executa candidatas nem alega BL01 resolvido. Referências oficiais registradas. CI pendente.

### Pré-Consagração 4 — integração funcional do dashboard
- CI piloto f1c1182 47607967526 verde. Novos painéis controlam experimentos AC05/13, criação/observação/integração/revisão de worktrees, uso único da Forja e aprovação/adoção/revogação de resumo global. Rotas de listagem/observação local-user; mantém todos gates do Core, sem promessa de host, sem execução automática. UI real ainda requer navegador e teste manual. CI pendente.

### Pré-Consagração 5 — navegador real e verificação do pacote
- CI Game View/probe 47608132245 verde. CI ganha Chromium headless (Playwright pinado, dependência somente de teste), serviço real, stdio MCP e repo Git temporário; percorre drawers, cria missão via UI, planeja via MCP, cria worktree, observa critério, reabre sessão UI e reconsulta mesmo plano, verifica negações de autoridade. Não é teste Antigravity/Unity ou C30 integral. Windows verifica manifest dos bytes do pacote portátil antes de upload. CI pendente.

### Pré-Consagração 6 — roteiro de piloto e auditoria estrutural
- b1181f6 CI 47608387707 verde; artifact Windows 15970751089 disponível. ba3e5d7 CI 47608562246: Ubuntu 174 pass/1 skip/0 fail em Node; browser não iniciou por Playwright 1.56.1 vs Ubuntu 26.04. Pin Ubuntu 24.04 e fail-fast false em cc39c1b; CI 47608792023 ainda não confirmado. Roteiro PILOT_RUNBOOK.md com fallback verificável, instalação/retomada isolada, 30 provas e 6 blockers. Contagem estrutural 108 IDs únicos, D01–D17 presentes; todos IN_PROGRESS. Não confundir piloto com RC homologada.

- CI 47608792023: Ubuntu 24.04 verde incluindo browser real; Windows testes e installer verdes, mas verifier portátil rejeitou trackedClean=false. Artifact anterior também tinha trackedClean=false e não deve ser usado. Dist React versionado tornava checkout dirty ao reconstruir; removido somente bundle gerado do índice e ignorado; fonte intacta, CI recompila. Gate não relaxado. Nova prova pendente.

- CI 47609047749: Windows package verifier still rejected trackedClean=false even after ignoring dist; Ubuntu browser passed. Packaging moved to a fresh Windows checkout of the exact SHA after both test jobs, with pre/post build tracked-clean gates, source commit assertion, actual ZIP extraction/hash verification and execution of pilot PrepareOnly in isolated temp storage. Test job logs tracked mutations for diagnosis. Publication gate remains blocked; new CI pending.

## Pós-piloto V2 — execução em 06/12/2026

Branch `magicarchive-post-pilot-v2`, derivada de `0daca12`. Ver `POST_PILOT_V2.md` para alterações, evidências e limites por marco. Fundação agora bloqueia aprovação sem revisão; contrato MCP/Core explícito, revisão CAS/dry-run, operações semânticas e descoberta justa em fixture >8.400 entradas. Suíte integrada inicial 178 pass / 0 fail / 1 skip em Node 24 Linux. Sem aceite C01–C30, sem conclusão integral de requisitos, sem release/tag/merge.

- Pós-piloto: 0b925ca CI 47653372580 verde Windows/Linux/package. Continuação restringe diagnóstico fora do workspace, oferece fallback terminal explicitamente local para Fundação, retomada do mesmo SHA e teste de inicialização/consulta do pacote extraído. Documentado em POST_PILOT_V2.md e PILOT_RUNBOOK.md. Nova CI pendente; host nativo não certificado.

- Pós-piloto M1: 378dc25 CI 47654665289 verde Windows/Linux/package. Novo incremento instala automaticamente gateway App global opt-in com binding temporário por chamada, sem credencial Core ou projeto fixo, cwd explícito no workspace, eager de três tools, instructions, restauração e teste stdio do ZIP extraído. Prova de App nativo real permanece pendente. CI novo pendente.

## Pós-piloto V3 — incremento de Fundação e reinstalação
Base V2 fff58cc, branch magicarchive-post-pilot-v3. M2/M3 guided metadata inventory and evidence CAS (schema 32); M4 durable async revision jobs and atomic receipts; M5 boundary contracts and executable static checker, guided per-entity review; M6 verified isolated reinstall and managed App upgrade; M7 dashboard guidance, revision progress and architecture inspection; M8 scale fixture >15k. f46e62d run 47663778553 passed all jobs. Subsequent dashboard browser regression detected built-in decree scope mismatch, corrected without lowering general review gate. See POST_PILOT_V3.md and PILOT_RUNBOOK.md. Latest CI pending; real V3 host/runtime not executed; formal 108 requirements and C01–C30/BL01–06 unchanged. No production rollout, merge, release or tag.


## Pós-piloto V5 — fechamento incremental, 07/12/2026
Base V4 777b1ca; V5 d8f912e CI 47754286543 verde Windows/Linux/package (sem host). Continuação 3d36edf CI 47755818905 test Windows/Linux aprovado, package falhou por mistura de aviso SQLite e stdout JSON do launcher. c097924 acrescenta recomposição V5 obrigatória para propostas legadas transferidas e inspeção native. Correção do parser e rastreabilidade de candidatas em curadoria nesta fatia; CI novo pendente. Ver POST_PILOT_V5.md e V5_CLOSURE_PILOT.md. Nenhum dos 108 requisitos integralmente aceito, C01–C30 não homologados; BL01–BL06 permanecem vigentes. Não autorizar materialização ou release estável por inferência.


## V5 — fechamento pós-CI 275
CI 47756592426 (89c15bf) verde e ZIP disponível. CI 47830375144 (ab1dcdd) verde: continuidade por provedor, reinstalação/rollback e risco sem revisão. b773de0 corrige fluxo de proposta V4 revisada transferida e preserva política na regeneração; CI 47830895107 falhou na asserção do código de erro da nova prova; asserção corrigida nesta fatia, novo CI obrigatório. Recibo V5 local e smoke de HTML nativo com Core/MCP fixture, além de teste de integridade D01–D17/108 IDs/C01–C30/BL01–BL06. Não são a auditoria de aceite dos 108 requisitos nem substituem provas reais. Nenhuma release estável.

## V5.5 — A Fundação de Precisão (M0 iniciado em 07/12/2026)
- Branch `magicarchive-post-pilot-v5.5` criada a partir de `origin/magicarchive-post-pilot-v5` (`9b11b48c8ba352700ba6f0df1ea4b055239e542a`) e publicada.
- M0 concluído: baseline verificado, diagnóstico M7.0 registrado em `POST_PILOT_V5_5.md`, matriz `P01–P53` iniciada em `V5_5_REQUIREMENT_AUDIT.md`, benchmarks definidos em `V5_5_BENCHMARKS.md`, runbook M9 estruturado em `V5_5_PILOT_RUNBOOK.md` e fixtures sintéticas (>12 MiB, Unity regressão, não-Unity) validadas em `tests/v55-m0-fixtures.test.mjs`.
- M1 concluído (`tested_automated`): migração aditiva v36 (`foundation_jobs`, `foundation_artifact_cache`, `foundation_compute_cache`, `foundation_telemetry`), projeção SQLite JSON1 compacta `getFoundationSummary` (≤32 KiB) e paginação na origem com cursor vinculado à versão, cache imutável de preview (0 regenerações), fila de jobs duráveis com worker dedicado (`foundation-job-worker.mjs`), fast-fail, reuso de dry-run apenas sob assinatura exata, `/api/health/fast` e eliminação do gargalo `spawnSync` no `pilot-app-bridge.mjs`. 14/14 testes aprovados (M1 + regressões V5 de jobs/service/portal/plugin).
- M2 concluído (`tested_automated`): módulos semânticos em `foundation/model/` (`semantic-graph.mjs`, `symbol-resolver.mjs`, `artifact-classifier.mjs`, `coverage-axes.mjs`), correção `P28` de eventos C# vs `+=` aritmético em `csharp-unity.mjs`, desambiguação de homônimos por `namespace`/`using`/`.asmdef` (`P29`), separação de `Editor/` aninhado com aresta `editor_tooling_for` (`P39`), `workspaceHygieneFiles` sem catch-all `.` (`P19`), `subdomainLeads` (`P20`), `focusedInvestigationTasks` (`P21`) e separação dos 4 eixos de cobertura (`P30`). 15/15 testes aprovados.
- M3 concluído (`tested_automated`): `model/ownership-scope.mjs` (exclusão `.`/traversal/symlink/junction/colisão case-insensitive Windows e suporte `primary_exclusive` vs `explicit_shared`), `split-partition.mjs` (`computeDomainArchitectureIndicators` + `generatePartitionAlternatives`), `guild-plan.mjs` (`buildCompetencyPlan` e filtro sem `.`), `knowledge-model.mjs` (`guild.council` operacional em `universalCore`, `deriveOmittedSystems` e `competencyPlan`/`ownershipScopes`), `quality-gates.mjs` (`validateOwnershipScopes` bloqueante), `guidance.mjs` (9 fases `ARCHMAGE_PHASES` com `advancePhase` e `GUIDANCE_STALE_SESSION`/`GUIDANCE_CAS_CONFLICT`) e protocolo V5.5 em `magicarchive-bootstrap/SKILL.md`. 15/15 testes aprovados (+1 skip OpenSSL preexistente).
- M4 concluído (`tested_automated`): `model/entity-composition.mjs` (grimórios em 3 camadas e vínculo real `SkillBinding` por `skillId/version/contentHash` via `resolveSkillBindings`, deduplicação de passos/cenários e sanitização anti-vazamento entre projetos), dossiês ricos com `dependsOn` confirmado e `entryPoints` (`P31`), contratos `intra_domain` e proteção `security_risk != proposed_invariant` (`P32`), expansão de grupos `[SerializeField]` em revisões individuais (`P35`), aliases canônicos de verificadores (`P33`) e todos os 6 papéis universais operacionais (`P41`). 9/9 testes aprovados.
- M5 concluído (`tested_automated`): schema v37 (`foundation_risks`, `foundation_entity_fingerprints`), preservação integral de objetivo/refinamentos autorais em patches de `paths` (`knowledge-model.mjs`) e invalidação seletiva/transitiva sem poluição global por `skillScopeHistory` (`semantic-review.mjs`), reconciliação em 4 eixos + lote CAS (`previous-proposal-review.mjs`), rubrica ponderada 0–10 (`25/25/20/15/10/5`, >=85/100 + eliminatórios), `routing-simulator.mjs` (>=90% acurácia + escalonamento ao Conselho) e `risk-registry.mjs` persistente/sanitizado expostos em HTTP e MCP. 11/11 testes aprovados (M5 + V4/V5 audit/rubric).
- M6/M6.1 concluído (`tested_automated`): schema v38 (`project_activations`), `project-activation.mjs` + `local-consent-broker.mjs` (bloqueia autoaprovação por agente e valida nonce/ator), `file-ops-hardening.mjs` (stderr PS 5.1, preflight/retry limitado EBUSY, identificação de processo), `service-lock.mjs` (`pid_identity_changed`), 6 slash commands oficiais V5.5 (`plugins/antigravity/skills/*` <24 KiB, `agy plugin validate --strict` com 0 findings e `${PLUGIN_ROOT}`/`${PLUGIN_DATA}`), e instalador Windows x64 GUI PE `MagicArchive-Setup.exe` (`installer/windows/MagicArchiveSetup.cs`, `build-installer.mjs`, integrado ao `build-release.mjs`). 9/9 testes aprovados.
- M7 concluído (`tested_automated`): transporte unificado `apps/dashboard/src/transport/index.ts` (SEP-1865 <=4 em voo + `LocalHttpTransport`), motor único `apps/dashboard/src/portal/{portalApp.ts,portalEntry.ts,NativeArcanePortal.tsx}` reaproveitando `src/world/` (`camera`, `hitTest`, `model`), `build-native-portal.mjs` gerando `packages/mcp-server/native-portal.html` em 702 KiB (<10 MiB, CSP estrito, zero `innerHTML`, atlas base64 + `drawMap` + tema arcano opcional reversível), smoke Edge headless (`ok: true`, `renderedPortalRoot: true`), Inventário de Controles em `POST_PILOT_V5_5.md` e 16/16 testes aprovados (`v55-m7-native-portal-harness`, `v5-native-portal*`, `dashboard-world`). `P49` (host desktop real) permanece `pending_user` para M9.
- M8 concluído (`0.9.0`, pós-auditoria independente): correções completas de CI (`exerciseNativePortal` restaurado em `scripts/ci-native-portal-smoke.mjs` e verificação standalone do instalador em `.github/workflows/ci.yml`), instalador x64 autocontido (`MagicArchiveSetup.cs` + `setup-runtime.mjs` com rollback transacional, `--verify-embedded`, MCP global, Core boot e atalhos `.lnk`), segurança reforçada (`migration-v39.mjs` HMAC-SHA256 + `project_consent_nonces`, bloqueio headless `CONSENT_HEADLESS_FORBIDDEN` e reparo seguro por `processFingerprint`), bootstrap clean-install `/magicarchive` (`project-bootstrap.mjs`), tema Arcano IDE real/reversível (`arcane-theme.mjs` com limitação documentada para Antigravity 2.0 desktop), benchmark CDP Chromium real (`60.2` FPS, `16.8 ms` max frame delta, `2.5 ms` clique, 4 viewports), rubrica intelectual separada (`operational-rubric.mjs`) + simulador de roteamento estratificado (`routing-simulator.mjs`). Aguarda apenas homologação humana real em M9 (`P49` / `C01–C30` permanecem não executados em host real).
- D01–D17, 108 requisitos normativos (`A01–UI14`), `C01–C30` e `BL01–BL06` integralmente preservados.

## V5.5.4 — A Continuidade Arcana (`0.9.1`, schema `v40`, branch `magicarchive-post-pilot-v5.5.4`)
- **M0 concluído (`3f726ef`):** Baseline V5.5 (`7f726ef`) congelado com 331 testes (`329 pass`, `0 fail`, `2 skip`) e defeitos do piloto reproduzidos em isolamento (`POST_PILOT_V5_5_4.md`).
- **M1 concluído (`tested_automated`):** `schema-validator.mjs`, schemas aninhados e enums em `definitions.mjs`, deduplicação em `pilot-app-bridge.mjs` e erros acionáveis (`tests/v554-m1-mcp-contracts.test.mjs`).
- **M2 concluído (`tested_automated`):** `diagnostics` em `resume_mission`, plano retrospectivo sem fabricar histórico, `manual-evidence` + `/validate`, preservação de ACKs (`tests/v554-m2-mission-lifecycle.test.mjs`).
- **M3 concluído (`tested_automated`):** Migração `v40`, `capture_learning_proposal` estruturado com dedupe por fingerprint e filtro `missionId`, `alternatives` string|array (`tests/v554-m3-academy-learning.test.mjs`).
- **M4 concluído (`tested_automated`):** Proveniência do Conselho (`sameAgentAsRequester` / `independentEvaluation`) e preservação de divergências (`tests/v554-m4-council-questions.test.mjs`).
- **M5 concluído (`tested_automated`):** `recommendedScope` compatível com `allowedRoots`, vereditos em 6 estados, distinção `guild.guardian` vs `guardiao-*` (`tests/v554-m5-verifiers-guardians.test.mjs`).
- **M6 concluído (`tested_automated`):** `observe.mjs` para plugin global/Windows, correlação `session_bindings` + `hookDiagnostics`, métricas `null` quando não observadas e separação `contextBytesReturned` vs `internalCoreBytesRead` (`tests/v554-m6-hooks-telemetry.test.mjs`).
- **M7 concluído (`tested_automated`):** `incremental-evolution.mjs` + `propose_incremental_evolution` / `list_incremental_evolutions` + correção `getRegenerationPlan` (`tests/v554-m7-incremental-evolution.test.mjs`).
- **M8 concluído (`tested_automated`):** Upgrade `v39 → v40`, backup/rollback e recuperação completa da Missão 1 em fixture isolada + guia `V5_5_4_UPGRADE_AND_RECOVERY.md` (`tests/v554-m8-upgrade-and-mission-recovery.test.mjs`).
- **M9 concluído (`tested_automated`, homologação real no host `pending_user`):** Alinhamento `0.9.1` (`postPilotRelease: "V5.5.4"`), E2E sintético MCP stdio + Core HTTP (`tests/v554-m9-synthetic-mission-e2e.test.mjs`), dashboard/portal nativo recompilados, `agy plugin validate --strict` aprovado, pacote Windows `0.9.1` gerado. Preservação integral de `D01–D17`, `A01–UI14`, `C01–C30` e `BL01–BL06`.

