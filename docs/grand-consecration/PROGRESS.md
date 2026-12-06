# PROGRESS — implementação MagicArchive, revisão 2

## Estado atual

Auditoria/planejamento: CONCLUÍDOS. Implementação: NÃO INICIADA. Nenhum commit/branch/release criado nesta sessão. Todos os 108 IDs funcionais em TRACEABILITY: TODO. C01–C30: not_executed. Snapshot base `4446df18c833afd8dbe9251663dbe8982e3f8dca`. Testes de auditoria: 13 pass/0 fail em Node 24.22.3; sondagens F01/F02 reproduzidas. Esses testes não verificam a implementação futura.

## Próximo passo

Quando autorizado, executar F00: ler AGENTS.md e plano definitivo, conferir main/HEAD/branches/CI/working tree e progresso posterior. Se houver implementação posterior, reconciliar em vez de reiniciar. Depois A06 e A05; nenhum gate de promoção automática antes de F01/F02/BL01/BL06. Usar waves e dependências da seção 16/18 do plano.

## Ledger inicial

| Registro | Estado | Evidência | Próximo passo |
|---|---|---|---|
| Auditoria v2 | COMPLETE | 27 achados; fontes/código/testes documentados | Entregar plano ao executor |
| F00 | TODO | nenhuma | Registrar baseline e docs em branch autorizada |
| A01–A10 | TODO | nenhuma de nova implementação | A06/A08/A07/A09 e A05 |
| M01–M11 | TODO | nenhuma | cumprir dependências específicas |
| E01–E12 | TODO | nenhuma | inventário/Fundação/contexto |
| P01–P12 | TODO | nenhuma | probes + isolamento + CLI-first |
| B01–B12 | TODO | nenhuma | experiência/evolução após gates |
| AC01–AC13 | TODO | nenhuma | antecipar AC-base determinístico |
| G01–G12 | TODO | nenhuma | isolamento/global/Códice/pesquisa |
| O01–O12 | TODO | nenhuma | DAG/leases/worktrees, sem depender de G inteiro |
| UI01–UI14 | TODO | nenhuma | UI junto a cada API |
| RC01–RC06/V101–V105 | TODO | nenhuma | Consagração e release autorizada |

## Registro por fatia

```yaml
planRevision: 2
specRevision: 1.0
baseline: 4446df18c833afd8dbe9251663dbe8982e3f8dca
branch: null
lastVerifiedCommit: null
activeSlice: F00
status: TODO
files: []
dependencies: []
workingTreeOwnership: []
migrationsApplied: []
operationsPending: []
tests: []
evidenceRefs: []
blockedBy: []
nextCommand: null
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
