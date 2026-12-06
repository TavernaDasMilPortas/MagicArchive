# MagicArchive — Plano de implementação definitivo

**Revisão 2 auditada · 05/12/2026 · v0.8.2 → v1.0.0.** Documento principal autocontido. Planejamento concluído; código NÃO implementado. Autor: Codex.

## 0. Estado, ordem de leitura e autorização

Este plano substitui integralmente a revisão 1. Conserva D01–D17, os 108 IDs e níveis I/II completos. Corrige 27 achados F01–F27. As correções estão incorporadas no desenho e detalhadas na seção 15; fichas executáveis e rastreabilidade estão na seção 16. Nenhum P0/P1 foi corrigido no código nesta sessão.

Base remota reconfirmada: `4446df18c833afd8dbe9251663dbe8982e3f8dca`, package 0.8.2, DB schema 6 mais tabelas ad hoc. Ler §§3–8 (base/arquitetura), §9 (fases), §§10–12 (protocolos/provas), §13 (continuidade), §§15–16 (contratos críticos/fichas). A especificação normativa integral está no Anexo N; prevalece sobre opções técnicas. A nomenclatura de subsistemas não exige microserviços.

Próxima execução, quando autorizada: F00 → A06/A08/A09 e A05 em trilhas independentes; fechar T-F01/T-F02 antes de criar qualquer promoção automática. Não alterar Fragmentos oficial nem publicar release por inferência de autorização.

## 1. Registro de alterações da revisão

Mudanças centrais: fronteira explícita de confiança e sandbox (F01–F04); schemas sem entidades globais duplicadas e transações (F05); backup do acervo e maintenance epoch (F06–F09); retomada/handshake (F10); dependências reais (F11); avaliação com ganho demonstrável e revogação transitiva (F12–F15/F22/F23); cobertura/efeitos Unity (F16–F18); capacidades comprováveis (F19/F20); fichas por ID (F21); manutenção/UI/evidência de auditoria (F24–F27). Nenhuma dessas mudanças autoriza ampliação de escopo/permissões.

## 2. Escopo de execução

Plano pronto para implementação por fatias, condicionado aos blockers explicitados; isto não é certificação do produto. Planos, contratos e tabelas aqui propostos ainda serão implementados. Todos os requisitos de produto estão no Anexo N e nas fichas da seção 16.

## 3. Auditoria técnica da base e evidências

### 3.1 Base verificável e limites desta auditoria

Snapshot via GitHub de árvore recursiva e 169 arquivos textuais do commit fixado: `4446df18c833afd8dbe9251663dbe8982e3f8dca`. Inspeção dirigida de persistência, autorização, hooks, MCP, Fundação, aprendizado, métricas, Unity, atualização, UI e testes. Não foi uma execução de todos os fluxos nem uma auditoria formal de segurança. Nesta revisão, HEAD remoto foi reconfirmado idêntico e as cópias foram reutilizadas. Não foram alterados arquivos no GitHub. As cópias locais serviram apenas para análise. Binários de arte e bundles compilados não foram auditados byte a byte.

- [HEAD auditado](https://github.com/TavernaDasMilPortas/MagicArchive/tree/4446df18c833afd8dbe9251663dbe8982e3f8dca): versão raiz 0.8.2; Node >=22.13; CI usa 22.18.0.
- [CI observado](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47575430896): jobs Windows e Ubuntu concluídos com sucesso; build/typecheck, suíte, packager aprovados; smoke Windows aprovado; job release ignorado. A execução anterior 47574311736 também aparece como sucesso para o SHA. Não se reconfirmou aqui a contagem 97/1 da especificação por logs completos; não confundir status do job com contagem recontada.
- Branch `main` respondeu `protected:false`; isto não dispensa reconfirmar regras e HEAD antes da integração futura.
- Revisão 2: 13 testes locais existentes passaram em Node 24.22.3; duas sondagens adversariais reproduziram F01/F02 (§15). Não executados: suíte local completa, Antigravity instalado, Unity Editor/CLI, instalação Windows, browser E2E e publicação. A inspeção do código e os resultados remotos são evidências distintas.

### 3.2 Inventário: preservar, alterar, acrescentar

Todos os paths nesta tabela existem na base auditada. Caminhos novos aparecem na seção 5.

| Subsistema / caminhos existentes | Evidência no código e reaproveitamento | Lacuna e alteração planejada |
|---|---|---|
| `apps/local-service/server.mjs`, `store.mjs`, `migrations.mjs` | Serviço HTTP local, SSE, tokens admin/projeto, store de eventos, WAL, migrações 1–6 transacionais | Extrair serviços por domínio sem trocar framework; missões persistentes, política central, transação evento+projeção+outbox; evitar replay integral em cada operação |
| `packages/domain/index.mjs`, `lifecycle.mjs` | Eventos schema 1, normalização, replay por `(sessionId,runId)`, gates de candidatos/perguntas | Compatibilidade v1 e envelope v2; separar missão de run; CAS e estados de missão; evidências independentes |
| `packages/mcp-server/index.mjs` | Protocolo stdio e operações reais, inclusive `start_run`, `register_plan`, `reserve_task`, `open_question`, `record_entity_usage` | `get_mission` devolve snapshot do projeto, não missão persistente dedicada; adicionar APIs semânticas e validação uniforme; não remover comandos legados |
| `packages/adapter-antigravity/{hook,queue}.mjs`; `plugins/antigravity/scripts/{observe,queue}.mjs` | Fila resiliente e observação de conversa/ferramenta; sem prompts completos | Reduzir divergência de parsers preservando plugin portátil; capturar invocação/modelo; identidade de evento repetido e correlação explícita |
| `plugins/antigravity/plugin.json`, `hooks.json`, `skills/magicarchive-mission/SKILL.md` | Manifesto 0.8.2, quatro hooks, protocolo em skill | Discovery real ainda precisa prova; nomes de comando, Pre/PostInvocation e compatibilidade por variante App/CLI/IDE |
| `packages/project-kit/foundation/*` | discovery, reconnaissance, evidence-engine, adapters, guild-composer, quality-gates, ritual, journal, semantic-review, regeneration, learning-continuity | Semântica progressiva/Roslyn, contratos ativos, inventário extensível e reconciliação de novos tipos de aprendizado |
| `packages/project-kit/knowledge.mjs`, `index-cache.mjs`, `knowledge/watcher.mjs`, `dossier-review.mjs` | Índice local, busca/contexto, revisão e invalidação | Ranking explícito, contratos obrigatórios, isolamento de escopos global/escola/projeto/missão e recuperação histórica |
| `packages/project-kit/academy/{staging,templates}.mjs` | Preparação, diff, hash, instalação, journal, recuperação e rollback | Reusar como publisher de artefatos; acrescentar avaliações imutáveis e gate externo antes de permitir promoção automática |
| `packages/project-kit/delegation/index.mjs` | Leases, especialidade, paths compostos, dois trabalhadores, camada e correções limitadas | DAG de tarefas, fencing após expiração, worktrees, integração/replanejamento e alternativas comparáveis |
| `packages/project-kit/checkers/{registry,runner,contract-schema,unity-bridge}.mjs` | Checkers, schema contratos v2, estática e ponte batchmode com nonce/autorização | CLI real prioritário; validar versão desconhecida como desconhecida, separar compilação/testes; cobertura semântica e operações Editor |
| `integrations/unity/com.taverna.magicarchive.editor/Editor/*.cs` | BatchRunner, ContractSchema, ReferenceChecker | Complementar CLI sem duplicar comandos oficiais; cenas sujas, testes assíncronos, capturas/profiler e relatórios verificáveis |
| `packages/project-kit/metrics/index.mjs` | Bytes de contexto, outcomes, duração, tokens informados | Proveniência da informação, deduplicação por invocação, opt-in real e distinção quota/tokens; não chamar autodeclaração de host observado |
| `scripts/{auto-update,update,service-lock,backup,restore,diagnose}.mjs`; instaladores PS1/CMD | ZIP portátil, `gh`, worker independente, locks, backup e restauração | Prova real, procedência, compatibilidade DB, recovery offline e versão Companion independente |
| `apps/dashboard/src/{App.tsx,api.ts,types.ts}`, `components/*`, `world/*` | React/TS/Canvas, painéis Missão/Conselho/Academia/Fundação e UpdateCenter; layout/replay | Salas novas com operações reais, estados sem dados, acessibilidade por DOM e encaminhamento ao host |
| `packages/pixel-assets/forge/*`, catálogos/atlases | Forja visual e pipeline determinístico existentes | Preservar; Forja de ferramentas de engenharia será pacote distinto |
| `.github/workflows/ci.yml`, `tests/*.test.mjs`, `tests/install-smoke.ps1` | CI multiplataforma, testes temporários, build dashboard e pacote portátil | Acrescentar novos contratos, adversariais, falhas injetadas, browser e runner de evidências locais |

### 3.3 Achados que mudam o desenho

1. **Persistência não é apenas schema 6.** Além das tabelas versionadas, `learning-continuity.mjs` cria `foundation_learning_archives` sob demanda; métricas e delegação também têm DDL defensivo. Centralizar DDL e inventariar `sqlite_master`, incluindo `knowledge.sqlite`, antes de migrar. Não assumir que `PRAGMA user_version=6` descreve toda a instalação.
2. **Idempotência incompleta para novos comandos.** `store.append` aceita eventId repetido do mesmo projeto sem comparar corpo. Preservar bytes e origem alegada do legado; sua projeção v2 não o considera independente sem recibo. Novos comandos devem rejeitar mesma chave com payload diferente; update+evento devem ser atômicos.
3. **Opt-in hoje é default true.** `getOptIn` retorna true sem configuração; a migração deve conservar o histórico, identificar consentimento desconhecido e desabilitar novas coletas opcionais até consentimento explícito. Eventos necessários ao funcionamento não se confundem com telemetria opcional.
4. **Tokens recebidos por outcome não comprovam origem.** `recordOutcome` aceita `hostTokens` do cliente e agrega como `host_supplied`. Migrar como `legacy_reported`, sem reclassificar como medição independente. IDs de invocação previnem dupla contagem futura.
5. **Inventário de aprendizado tem limites reais.** Roots fixas, 10.000 visitas, 2 MiB por arquivo, 128 MiB de scan, 32 MiB de arquivo histórico e filtro de eventos por famílias. Extensões de Forja, Academia e Códice precisam providers explícitos, cobertura/exclusões e arquivo histórico externo para grandes artefatos. Limite excedido deve bloquear substituição, não perder dados.
6. **Não existe sandbox pela reserva de tarefa.** Reusar leases para coordenação, acrescentar executor com permissões efetivas. O Core não restringe magicamente o terminal livre do Antigravity.
7. **Unity já possui proteções a manter.** `runUnityBatchBridge` exige configuração persistida, side effects permitidos, package e nonce; recusa Editor aberto. A comparação de versão sem informação retorna compatível: mudar diagnóstico para desconhecido e exigir probe antes de escrita. Batch timeout atual máximo 120 s deve virar limite por operação autorizado, suficiente para import/testes.
8. **Autorização de promoção atual é humana.** `record_candidate_install` é recusado no MCP; eventos de aprovação/instalação são user-only. Não liberar estes eventos ao agente para obter autonomia: criar principal interno de política e gate independente, com trilha própria.
9. **Release é acionada por tag.** O workflow publica ao receber push de tag `v*` após testes; criar/push tag é operação de publicação e não um checkpoint comum. Preparar artefatos sem disparar release até autorização adequada.
10. **Fonte `hook` é procedência declarada, não assinatura.** Novos relatórios devem distinguir canal autenticado, importação local observada e alegação do agente. Nunca elevar confiança com um campo de JSON fornecido pelo solicitante.
11. **`RunSelectedTests()` não executa Test Runner.** Em `integrations/unity/com.taverna.magicarchive.editor/Editor/MagicArchiveBatchRunner.cs:26`, o método deriva status de `EditorUtility.scriptCompilationFailed`, lê caminho de XML e escreve relatório; não dispara uma suíte. P02/P05 devem separar a verificação de compilação da execução real assíncrona de EditMode/PlayMode. Um caminho XML fornecido não prova que o teste rodou. Validar existência, freshness, conteúdo, nonce/revisão e contagem de resultados.
12. **Mais DDL sob demanda:** `foundation/regeneration.mjs:19` cria `foundation_regeneration_plans`; incorporá-la ao inventário/migração 7 ao lado de `foundation_learning_archives`, preservando previews pendentes. A regeneração atual já verifica hashes de fontes, sessão e inventário; estender essa proteção, não removê-la.


## 4. Capacidade documentada versus comprovação local

Consulta oficial em 05/12/2026. Fontes podem evoluir: registrar versão instalada e hash dos resultados de probe no piloto. Esta tabela orienta implementação; não certifica o ambiente do usuário.

| Capacidade | Verificado em documentação oficial | Implementação e prova local exigidas |
|---|---|---|
| Hooks Antigravity | [Hooks](https://antigravity.google/docs/hooks/) descrevem metadados incluindo `modelName`, `conversationId` e mecanismos de invocação | Capturar apenas allowlist de metadados; testar payloads App/CLI/IDE. Não ler `transcriptPath` nem guardar `lastUserInput`. Não inferir versão exata se só nome vier |
| Skills / comandos | [Skills](https://antigravity.google/docs/skills/) e [Slash commands](https://antigravity.google/docs/slash-commands/) documentam extensão por skills | Validar descoberta/colisão de `/mission`; fallback namespaced e prompt preparado; limite de corpo recomenda referências sob demanda |
| Quota | [Usage](https://antigravity.google/docs/cli/commands/usage/) descreve `/usage` e alias `/quota`, painel TUI e grupos compartilhados | Não considerar `agy -p "/quota" --output-format json` comprovado. Testar somente se help/versão documentarem. Sem saída estruturada suportada: consulta humana assistida, origem `manual_observed`, limitação e aceite explícito antes da Consagração |
| Unity CLI | [Formatos](https://docs.unity.com/en-us/unity-cli/reference/output-formats) documenta JSON/NDJSON e envelope success/command/data/errors/warnings | Probe `unity --version`, `unity --help`, help dos subcomandos detectados; fixtures por versão; não usar parse de texto como resultado exato |
| Evolução CLI | [Release notes dezembro](https://docs.unity.com/en-us/unity-cli/release-notes/2026/december) descreve 1.3.0 de 03/12 e mudança de nomes de comandos | Não impor versão 1.3 ao usuário. Mapear capacidades por CLI+Pipeline+Editor; comandos antigos e novos não são intercambiáveis sem teste |
| Editor / Pipeline | CLI tem integração com Editor; alguns comandos dependem de Pipeline/versão | Descobrir comandos; usar operações semânticas internas e mapear somente as comprovadas. `unity eval`/execução de C# arbitrária não recebe autorização genérica |
| Delegação / UI nativa | Presença de documentação não certifica instalação | Probe nativo autorizado, comparar sequencial e concorrente. MCP Apps é opcional; painel local é fallback. Nenhum segundo executor de IA |

## 5. Arquitetura proposta e limites

Manter Node ESM + `node:sqlite`, MCP stdio, React/TS/Canvas e UPM. Evitar migração total para TypeScript/backend framework. Acrescentar módulos pequenos e testes por contrato; UI depende do Core, nunca de escrita direta de JSON/SQLite. Agente propõe, Core valida e executa operações determinísticas autorizadas. Toda inferência continua no Antigravity.

### 5.1 Módulos novos propostos e assinaturas

`ctx` abaixo é criado pelo servidor: `{principal,projectId,policyVersion,requestId,clock}`. Nunca aceitar principal/permissões da requisição como autoridade. Retornos de jobs incluem `operationId,status,evidenceRefs,limitations`.

| Path novo proposto | Responsabilidade / interface |
|---|---|
| `packages/domain/schemas/{mission,event,evidence,artifact,tool,evaluation,preference,research}.schema.json` | Schemas versionados compartilhados; validar HTTP, MCP, importação e eventos |
| `packages/domain/missions.mjs` | `validateMissionTransition(current,command,evidence)`, `validatePlanDag(plan)`, `reduceMission(events)` |
| `apps/local-service/services/missions.mjs` | `createMission(ctx,input)`, `revisePlan(ctx,id,expectedVersion,plan)`, `bindSession(ctx,input)`, `resumeMission(ctx,id)`, `transitionMission(ctx,input)` |
| `apps/local-service/services/policy.mjs` | `authorize(ctx,operation,resource)` → allow/deny/ask + reason + policyDigest; risco máximo entre operação, recurso e efeito |
| `apps/local-service/services/evidence.mjs` | `registerEvidenceClaim(ctx,claim)` e `appendTrustedReceipt(ctx,receipt)` interno; claims não elevam confiança; referências imutáveis |
| `apps/local-service/services/operations.mjs` | Jobs persistentes, outbox, idempotência, cancelamento, recovery; `submitOperation(ctx,command)` |
| `packages/project-kit/context/{impact,select,manifest}.mjs` | `analyzeImpact(root,baseline,diff,index)`, `buildContextPack(request,sources,budget)` |
| `packages/project-kit/foundation/providers.mjs` | Registro de inventários de arquivos/DB/artefatos; `inventoryLearning(ctx)` com coverage e exclusions |
| `packages/project-kit/academy/{evaluations,promotion,curation,genealogy}.mjs` | `prepareEvaluation(spec)`, `compareTrials(baseline,candidate)`, `evaluatePromotion(ctx,versionId)`, `planEntityEvolution(input)` |
| `packages/tool-forge/{registry,manifest,staging,executor,health}.mjs` | Forja de engenharia; `prepareTool(spec)`, `runTool(ctx,id,version,input)`, `quarantineTool(ctx,version,reason)` |
| `packages/portal-unity/{capabilities,cli,operations,reports}.mjs` | `probeUnity(ctx)`, `planUnityOperation(capabilities,input)`, `runUnityOperation(ctx,plan)` |
| `integrations/roslyn/MagicArchive.Semantics/` | Projeto .NET proposto, leitura de compilation context; JSON stdin/stdout, sem inferência e sem editar gameplay |
| `packages/project-kit/delegation/{strategy,worktrees,integration}.mjs` | DAG, estratégias, ownership/fencing, integração em worktree descartável segura |
| `packages/observatory/{invocations,usage,budget,recommendations}.mjs` | Observação, quota por grupo, orçamento e recomendação, sem troca principal automática |
| `packages/global-library/{identities,knowledge,promotion}.mjs` | IDs globais, adaptações locais, generalização e isolamento |
| `packages/creator-codex/index.mjs`, `packages/scriptorium/index.mjs` | Preferências revisáveis; fila de pesquisa e fontes/evidências |
| `packages/sanctuary/{checkpoints,recovery,quarantine,audit}.mjs` | Snapshots, journals, recuperação seletiva e auditoria; reutiliza backup/restore existentes |
| `packages/adapter-antigravity/{capabilities,dispatch}.mjs` | Matriz real por host e envio suportado; quando indisponível, handoff explícito |
| `apps/local-service/routes/{missions,operations,academy,forge,observatory,library,codex,research,sanctuary,unity}.mjs` | Extrair gradualmente rotas do monólito, preservando autenticação e contratos atuais |

Arquivos propostos não são alegações de existência. Ordem: contratos → serviços → rotas/MCP → UI. Extrair rotas durante a implementação do domínio respectivo; não abrir uma fase de refatoração geral sem benefício funcional.

### 5.2 Fonte canônica, execução e projeções

Eventos e metadados transacionais ficam em `events.sqlite`. Conhecimento indexado permanece em `knowledge.sqlite`; inventariar tabelas antes de classificar como cache reconstruível, mantendo versão e cursor da origem (§15.4). Arquivos de skill/dossiê permanecem artefatos publicáveis do projeto; versões imutáveis guardadas em diretório de dados, referenciadas por hash. Evitar duplicar corpo grande no DB e no projeto como duas fontes independentes. Cada entidade possui `canonicalSource`, e a edição externa vira nova revisão candidata, nunca sobrescrita silenciosa.

Comandos persistem evento e projeção na mesma transação SQLite. Outbox registra efeitos pendentes; worker executa com journal, grava recibo e finaliza. Uma transação SQLite não torna renames de múltiplos arquivos atômicos: preparar snapshot, registrar intent, efetuar trocas verificadas, registrar conclusão; recovery decide por hashes, não por suposição. SSE publica apenas após commit. Cliente pode retomar por cursor e obter snapshot ao perder retenção.

### 5.3 Missão e estado

Missão UUID independente do chat. `parentMissionId` define ramificação lógica; `worktreeId` define isolamento físico, sem equivalência automática. Run legado mantém identidade `(project,session,run)` e pode ser vinculado explicitamente a missão.

Transições: `preparing → planned → executing → review → implemented → validated → archived`; de executing/review para blocked/suspended; blocked/suspended retornam ao estado anterior com precondições refeitas; implemented pode ir a awaiting_creator, que volta a review/validated após resposta válida. Archived só retorna por comando explícito com nova revisão. Falhas de run não apagam missão. Revisão de plano invalida aprovações dependentes e evidências cuja base mudou; histórico permanece.

Plano tem tarefas com IDs estáveis, DAG acíclico, critérios tipados e pesos normalizados somando 1 (tolerância numérica declarada). Preservar pesos legados como originais e normalizar apenas na projeção nova. `% informado` deriva checkpoints declarados; `% validado` somente critérios sustentados por evidência admissível. Contratos obrigatórios nunca desaparecem para melhorar porcentagem.

## 6. Dados, fontes canônicas e migrações — desenho consolidado

### 6.1 Regras de armazenamento

Não implantar 30 tabelas de uma vez. Evoluir as migrações atuais 1–6 com unidades por funcionalidade; cada nova migração declarada centralmente, transacional e testada em instalação com/sem DDL ad hoc. WAL/busy_timeout preservados; foreign_keys por conexão, validado antes de ativar. Versão de banco não é versão do produto/artefato/API. JSON valida schema no command handler; campos de identidade/consulta/CAS ficam em colunas. `body` não pode contradizer colunas: construir a serialização pelo serviço, não aceitar ambas como input independente.

Eventos de domínio são append-only e a projeção é atualizada na mesma transação. Conteúdo de artefato tem fonte canônica em object store content-addressed; arquivo publicado no projeto é materialização com hash. Dado pessoal apagável vive separado do payload do log. SQLite do conhecimento só é cache depois de inventário demonstrar quais tabelas são derivadas. Fonte desconhecida nunca é descartada.

### 6.2 Catálogo mínimo e constraints

Esquema abaixo é contrato lógico para o executor implementar em DDL; todas as PK/FK compostas precisam colunas equivalentes na ordem indicada. A numeração só é fixada no rebase de F00.

| Grupo / migração sugerida | Tabelas e constraints obrigatórias |
|---|---|
| 7 — autoridade/commands | `scopes(scope_id PK,kind CHECK global/technology/project/mission,parent_scope_id FK scopes)`; `projects(project_id PK,scope_id UNIQUE FK scopes,root_fingerprint,revision,state)`; `operations(operation_id PK,scope_id FK scopes,principal_id,kind,idempotency_key,input_hash,state,revision,epoch,body)` UNIQUE(principal_id,scope_id,kind,idempotency_key); `outbox(operation_id FK operations,sequence,kind,state,body)` PK(operation_id,sequence) |
| 7 — compat e evidência | Adotar sem alterar conteúdo `foundation_learning_archives` e `foundation_regeneration_plans`; `evidence(evidence_id PK,scope_id FK scopes,operation_id FK operations nullable,kind,provenance,baseline_digest,artifact_hash,coverage_json,body)`; evento v2 em events.body com `schemaVersion:2`, sem rewrite do v1; `projection_versions(name PK,version,cursor)` |
| 8 — missão/decisão | `missions(project_id FK projects,mission_id,scope_id UNIQUE FK scopes,parent_id nullable,state,revision,current_plan_version,body)` PK(project_id,mission_id), FK(project_id,parent_id)→missions; `mission_plans(project_id,mission_id,version,hash,body)` PK(project_id,mission_id,version), FK missão; `mission_run_links(project_id,session_id,run_id,mission_id,attribution)` PK(project_id,session_id,run_id), FK missão; `session_bindings(project_id,session_id,binding_version,mission_id,is_primary,state)` PK(project_id,session_id,binding_version), partial UNIQUE(project_id,session_id) WHERE is_primary=1 AND state='active'; `questions(project_id,question_id,mission_id,plan_version,revision,state,body)` e `answers(project_id,question_id,answer_id,revision,actor_ref,body)` com FK de pergunta |
| 9 — versões/política | `entities(scope_id FK scopes,kind,entity_id,state,current_version)` PK(scope_id,kind,entity_id); `artifact_versions(scope_id,kind,entity_id,version,hash,content_ref,state,validity,body)` PK(scope_id,kind,entity_id,version), FK entidade; `policy_versions(version PK,digest,body)`; `approvals(approval_id PK,scope_id,operation_digest,policy_version FK policy_versions,plan_digest,actor_ref,expires_at,consumed_at,body)`; `checkpoints(checkpoint_id PK,scope_id,manifest_hash,state,body)`; `quarantines(scope_id,kind,entity_id,version,evidence_id FK evidence,state)` FK versão |
| 10 — avaliação/Forja | `evaluation_cases(case_id,version,scope_id,visibility,hash,body)` PK(case_id,version); `evaluations(evaluation_id PK,scope_id,spec_hash,state,body)`; `trial_results(trial_id PK,evaluation_id FK evaluations,case_id,case_version,subject_ref,environment_digest,status,evidence_id FK evidence,body)` FK(case_id,case_version); tool/skill/contract/mage versões reutilizam artifact_versions; manifestações específicas ficam no body validado, não numa segunda tabela canônica |
| 11 — observação | `model_invocations(invocation_id PK,project_id,session_id,host_sequence,model_name nullable,model_version nullable,source,attribution,body)`; UNIQUE parcial(project_id,session_id,host_sequence) só quando sequência conhecida; `usage_snapshots(snapshot_id PK,scope_id,model_group,source,observed_at,expires_at,body)` escopo de conta acessível só ao usuário; `budget_reservations(reservation_id PK,operation_id FK operations,scope_id,unit,amount,state)` UNIQUE(operation_id,unit) |
| 12 — global/preferências/pesquisa | Entidade global usa scopes global/technology + entities, sem tabela global_entities duplicada; `entity_adaptations(project_id,local_kind,local_id,global_scope,global_kind,global_id,base_version,local_version)` com FKs para versões; `lineage(edge_id PK,operation_id,from_ref,to_ref,relation)` refs resolvidas e tipadas; `knowledge_promotions(promotion_id PK,source_ref,public_ref,state,body)` fonte privada só autorizada; `preferences(preference_id PK,scope_id,revision,kind,state,payload_ref)` e `private_payloads(payload_id PK,scope_id,body,deleted_at)`; `research_items(research_id PK,scope_id,revision,state,body)` |
| 13 — estabilização | Índices project/scope/state/updated, snapshot de projeção e reconciliação de backups; retirar DDL ad hoc apenas após todos callers migrarem. Nenhuma remoção de evento ou artefato antigo como cleanup automático |

`current_version`/`current_plan_version` atualizados no final da transação de publicação; validar alvo antes, usar FK deferível quando o DDL criar ciclo inserção→ponteiro. IDs escopados são obrigatórios em todos os SELECT/JOIN; confiar em UUID sem filtro de projeto é erro. `CHECK(version>=1,revision>=0)` e enums; UNIQUE e FK não substituem autorização. Não usar cascata de deleção em histórico. Preferir soft state e revogação.

Dados de scope/política anteriores à primeira migração são bootstrap pelo usuário/instalador, não pelo agente. Existe scope global de identidade mas não permissão automática de ler todo projeto. Mover/renomear raiz usa `project_aliases` ou campo aliases validado; ID não muda por path, nem dois diretórios com mesmo basename compartilham projeto.

### 6.3 Schemas de mensagem e compatibilidade

Arquivos novos em `packages/domain/schemas/`: mission, event-v2, evidence, artifact, tool, evaluation, preference, research, capability e command. Validator comum pinado/testado, ou implementação local equivalente com teste completo; não aceitar schema anunciado pelo candidato como autoridade de permissão.

- EventV2: eventId/eventType/scopeId/projectId? /missionId? /sessionId? /runId? /taskId? /operationId? /invocationId?, schemaVersion=2, occurredAt?, receivedAt servidor, actorRef servidor, provenance servidor, payload validado, evidenceRefs. Não renomear `source` v1 sem adaptador de replay; source legado preservado como origem alegada.
- EvidenceReceipt: ID, executorReceiptId, operationId, scope, inputDigest, outputDigest, artifactVersions, baselineCommit + dirtyDigest, environmentDigest, suiteHash, status, exitCode?, coverage, capturedAt, issuer e trustClass. ArtifactRef não permite URI arbitrária; resolver roots do acervo pelo Core. Receipt manual tem autor e justificativa e não vira determinístico.
- MissionPlan: version, objective, included/excluded scope, criteria com IDs estáveis e tipo técnico/humano, tasks DAG, weights, dependencies, contracts e budget/permissões. JSON imutável; revisões e waivers rastreados.
- ToolManifest: versão/hash/runtime/entrypoint/dependency hashes/input/output schemas/requests de permissões/limits/isolationProfile/license/suiteHash. Requested ≠ granted; policyDigest guarda a concessão do Core. Execução nunca recebe strings de shell arbitrárias.
- ArtifactVersion: EntityRef, parentVersionRefs, hash/contentRef/canonicalSource, compatibility, evidenceRefs, lifecycle e validity separados. Nova versão não apaga antiga; active não implica descoberta pelo host.
- EvaluationSpec: contrato da §15.6. Case visibility usada por ACL do executor, não só filtro de UI. Modelo não observado = null, quota ausente = null.
- Capability: documentação, validação local, versões, configs, evidência e limitações em campos separados. Não atribuir unsupported somente porque ambiente não tem ferramenta instalada.

### 6.4 Migração e rollback

A07 entrega o framework + migração 7 e adoção de tabelas atuais. M03/M06 entregam 8; A09/B05 entregam 9; AC-base/P09 entregam 10; M08/AC09 entregam 11; G entrega 12; RC entrega 13. Não criar tabelas de domínios não implementados por antecipação nominal.

Backfill é explicitamente conservador: preservar v1; mapear aliases e consentimento desconhecido; legado sem recibo independente vira legacy_unverified para promoção; sem missão real manter run não vinculado. Adotar dados de journals/archives por manifesto sem alterar conteúdo personalizado. Repetir migração não duplica versão nem evento.

Antes de upgrade: snapshot coordenado §15.4, fixture com arquivos customizados e filas; após upgrade: integrity_check, foreign_key_check, contagens/aliases/hashes/replay e testes v1/v2. Rollback de schema não executa DROP automático. Antes de activationEpoch, reativar snapshot; depois, forward-repair ou recuperação explícita preservando delta. Índice desconhecido não é destruído como “cache”.

## 7. APIs HTTP, MCP, eventos e erros

### 7.1 Convenção comum proposta

Rotas novas sob `/api/v1`; rotas atuais mantidas como adaptadores durante toda a migração. `Authorization` do projeto vincula o escopo server-side. Operações globais/conta e respostas humanas usam principal local do usuário. Corpos limitados; artefatos grandes via importação local validada, não body ilimitado. Listagens `cursor,limit` (default 50, máximo 200), resposta `{items,nextCursor}`.

Writes usam `Idempotency-Key`, `expectedRevision` e quando aplicável `expectedHash`. Transação compara a revisão. Mesma chave+mesmo input retorna operação anterior; chave+input diferente é 409. Resposta síncrona `{data,revision,evidenceRefs,warnings}`; longa 202 `{operationId,status}`. Erro `{error:{code,message,retryable,details},requestId}`. Códigos: 400 INVALID_INPUT, 401 AUTH_REQUIRED, 403 SCOPE_DENIED/POLICY_DENIED, 404 NOT_FOUND, 409 REVISION_CONFLICT/STALE_BASELINE/IDEMPOTENCY_CONFLICT, 422 INVALID_TRANSITION/INVALID_DAG/INSUFFICIENT_EVIDENCE, 429 BUDGET_EXCEEDED, 503 CAPABILITY_UNAVAILABLE/RECOVERY_REQUIRED. Não devolver paths privados ou tokens em details.

### 7.2 Rotas e tools novos propostos

Tabela define payload específico além de ctx/revisão/idempotência. MCP chama os mesmos serviços; nomes desta tabela são do produto proposto, não APIs do Antigravity.

| HTTP | MCP | Entrada → saída / autorização |
|---|---|---|
| POST `/api/v1/missions` | `create_mission` | objective,scope,baseline,criteria → missionId,revision,state; projeto |
| GET `/api/v1/missions/:id` | `read_mission` | id → missão, plano, tarefas, pendências; projeto |
| POST `/api/v1/missions/:id/plans` | `revise_mission_plan` | plan,reason,expectedVersion → nova versão; risco reavaliado |
| POST `/api/v1/missions/:id/bindings` | `bind_mission_session` | sessionId,baseline → vínculo explícito; nunca pela proximidade temporal |
| POST `/api/v1/missions/:id/branches` | `branch_mission` | objective,scope,criteria → submissão com parentId |
| POST `/api/v1/missions/:id/transitions` | `transition_mission` | targetState,reason,evidenceRefs → estado; validated não é alvo livre: somente evaluateAcceptance interno |
| GET `/api/v1/missions/:id/resume` | `resume_mission` | id → checkpoint, contratos, contexto, delta e bloqueios |
| POST `/api/v1/questions` | expandir `open_question` | missionId,taskId,planVersion,options,recommendation,blocking,expiresAt → questionId |
| POST `/api/v1/questions/:id/answers` | nenhuma escrita por agente | choiceId,notes,expectedRevision → recibo do usuário; manter list_answers/acknowledge_answer |
| POST `/api/v1/context/impact` e `/packs` | `analyze_impact`, `build_context_pack` | baseline,diff/goal,budgetBytes → fontes, contratos, lacunas, hashes, motivos |
| POST `/api/v1/evaluations` | `prepare_evaluation` | caseVersions,baseline,candidate,environment,budget → evaluationId/job |
| GET `/api/v1/evaluations/:id` | `get_evaluation` | id → provas, comparação, limitações; casos reservados não expostos ao candidato |
| POST `/api/v1/promotions` | `request_promotion` | versionId,suiteHash → decisão Core; sem autoaprovação pelo agente |
| POST `/api/v1/forge/candidates` | `propose_tool` | manifest,stagedFiles → candidateId,diff,permissões solicitadas |
| POST `/api/v1/forge/tools/:id/runs` | `run_registered_tool` | version,input,scope → operação/evidência; capacidade explicitamente concedida |
| POST `/api/v1/unity/probes` e `/operations` | `probe_unity`, `run_unity_operation` | operationKind,args tipados → capability report/job; sem string de shell arbitrária |
| GET `/api/v1/observatory/models` e `/usage` | `get_model_observations` | filtros → amostra/cobertura; quota da conta só ao usuário |
| POST `/api/v1/observatory/usage/import` | sem escrita por agente | snapshot autorizado → origem manual_observed; não alegar automação |
| POST `/api/v1/library/promotions` | `propose_global_knowledge` | sourceVersion,sanitizedCandidate,license → avaliação/consulta; leitura bruta cross-project negada |
| GET/POST `/api/v1/codex/preferences` | `get_preferences`, `propose_preference` | scope/hipótese → registro; confirmar/editar/remover regra só usuário autorizado |
| POST `/api/v1/research` e `/:id/results` | `enqueue_research`, `record_research_result` | objetivo/fontes/hipótese → fila/candidata; resultado externo continua não validado |
| POST `/api/v1/sanctuary/checkpoints` | `create_checkpoint` | scope,baseline → manifest/hash; dentro da política |
| POST `/api/v1/sanctuary/recoveries` | `propose_recovery` | checkpointId,expectedHashes → preview/consulta/job; sem apagar alterações humanas |
| POST `/api/v1/entities/:id/quarantine` | `report_entity_regression` | version,evidenceRefs → decisão Core e bloqueio de seleção |
| GET `/api/v1/operations/:id` e POST `/:id/cancel` | `get_operation`, `cancel_operation` | id → estado/cancel solicitado; não matar processo humano |
| POST `/api/v1/host/dispatch` | `prepare_host_handoff` | missionId,planVersion → receipt ou prompt com digest; nunca declarar recebido só por copiar |

Rotas GET para listagem/detalhe das entidades de cada sala usam o padrão cursor acima. Edição usa nova versão/CAS; remoção de preferências segue retenção/tombstone sem manter texto pessoal indevidamente em logs. Export/import explícitos verificam schema, licença, hashes e escopo antes de materializar.

Eventos novos: `mission.created/plan_revised/session_bound/branched/state_changed`, `operation.requested/started/completed/failed/recovery_required`, `evidence.registered`, `approval.requested/answered/invalidated`, `evaluation.prepared/trial_recorded/completed`, `artifact.promoted/quarantined/restored/retired`, `entity.merged/split`, `invocation.observed`, `usage.observed`, `preference.proposed/confirmed/superseded/disabled`, `research.queued/sourced/evaluated`, `knowledge.generalized`. Namespace v2 validado; source/actor calculados pelo transporte. Não permitir endpoint genérico emitir aprovação, instalação ou validação em nome do Core.

## 8. Segurança, autonomia e recuperação

### 8.1 Matriz executável

| Risco | Exemplos | Regra de execução |
|---|---|---|
| R0 | Ler contexto autorizado; consultar mapa; registrar evidência | Automático no escopo; ainda negar segredos e acesso a outro projeto |
| R1 | Atualizar fato comprovado; organizar tarefas; propor skill em staging | Automático com versão, evidência, orçamento e rollback |
| R2 | Promover skill/tool com escrita delimitada; fundir/dividir magos | Gate independente + regressões + permissões já concedidas + checkpoint; perguntar apenas se exceder política |
| R3 | Criativo central; escopo relevante; compartilhamento sensível; reserva excepcional | Consulta humana vinculada ao digest/versão, sem bloquear tarefas independentes |
| R4 | Segurança, avaliação, permissões, publicação, descarte de trabalho | Autorização específica e revisão exigida; nenhum agente altera o próprio gate |

O Core calcula risco por efeito e combina com contrato; `risk:'low'` vindo de cliente não reduz classificação. Aprovação é específica para operação/escopo/versão/política/validade. Mudança de baseline ou permissões invalida aprovação. Mesmo usuário com token de projeto não ganha principal admin por campo no corpo.

### 8.2 Controles obrigatórios

- Preservar bind loopback, checagens Host/Origin, CSP, autenticação e limites do servidor atual. Rotas novas passam pelo mesmo middleware. Proteger SSE/export e endpoints de conta; negar CORS aberto e DNS rebinding.
- Secretos em armazenamento local protegido; ACL Windows além de mode POSIX. Nunca token `gh` no browser, eventos ou relatório. Env de subprocesso por allowlist. Redação não depende apenas do nome da chave: testes com token em mensagem/URL/log e dados pessoais.
- Paths canônicos com delimitadores de diretório, junctions/symlinks/UNC/drive/case; negar dispositivo Windows e traversal codificado. Revalidar antes da escrita e hashes sob lock. Documentar que validação de path em userland não elimina toda corrida TOCTOU contra ator local malicioso; sandbox/ACL deve fechar essa fronteira para código candidato.
- Executor Forja: sem shell concatenado, rede negada por padrão, roots mínimos, timeout/saída/processos limitados, kill apenas árvore iniciada pelo job. Candidato não enxerga segredos nem provas reservadas. Se isolamento forte não estiver disponível, não executar código não confiável autonomamente; permitir revisão/preparação e bloquear promoção de execução até autorização/isolamento comprovado.
- Provas e políticas vivem fora dos paths graváveis pelo candidato. Hash de suite fixado antes do trial, gate executado por principal diferente. Duas respostas do mesmo modelo não constituem verificação independente.
- Leases com fencing token monotônico; worker expirado não pode integrar. Reservar asset + `.meta`, cena/prefab como unidade. Lock de DB não protege arquivos sozinho.
- Quarentena bloqueia seleção futura da versão, preserva jobs/evidências; rollback só troca versão ativa se hashes confirmarem que conteúdo alvo ainda pertence à operação. Se houver conflito humano, recovery_required com diff.
- Retenção configurável por categoria. Não coletar conversa completa/cadeia de pensamento. Auditoria guarda metadados necessários; export/import sanitizados com consentimento; isolamento de dados de conta e dados de projeto.

### 8.3 Falhas e recovery a provar

Matar worker após download, snapshot, migração, primeiro rename e antes do healthcheck; simular disco cheio, DB bloqueado, JSON truncado, checksum inválido, pacote modificado, restart duplicado, lock órfão e serviço indisponível. Em todos: estado terminal claro ou recovery_required; arquivos humanos intactos; nenhum sucesso sem healthcheck real. `scripts/restore.mjs` e UI recebem preview; recuperação offline por script proposto `scripts/recover.mjs` precisa funcionar sem servidor. Mudança no próprio núcleo de segurança exige revisão humana prevista, não é removida pela autorização geral de execução.

## 9. Execução por fases e fatias verificáveis

### 9.1 Ordem, dependências e integração

Primeira fatia F00: registrar especificação/plano em `docs/grand-consecration/`, inventário do HEAD, capacidades e baseline CI; criar PROGRESS/TRACEABILITY. Não editar produto antes de autorização de execução. Convenção futura de commit: `<ID>: <efeito verificável>`; cada ID pode ter `.1 contrato/migração`, `.2 serviço/adaptador`, `.3 UI/MCP`, `.4 testes/evidência`. Não criar quatro commits vazios: divisão é unidade de revisão, não burocracia.

Grafo obrigatório:

```mermaid
flowchart TD
  F00["F00 baseline"] --> A["A06/A08/A09 dados e autoridade"]
  A --> M["M missões e observação"]
  A --> AC0["AC-base avaliação determinística"]
  M --> E["E contexto e Fundação"]
  A --> P["P CLI, isolamento e ferramentas"]
  AC0 --> B["B evolução e promoção"]
  P --> B
  E --> O["O integração dinâmica"]
  P --> O
  B --> G["G conhecimento global e pesquisa"]
  M --> AC["AC avaliações reais e métricas"]
  AC0 --> AC
  AC --> G
  O --> UI["UI e RC"]
  G --> UI
  AC --> UI
  UI --> V1["C01–C30 e v1.0.0"]
```

AC01–AC06 são antecipados como infraestrutura verificável de avaliação; não representam conclusão da fase Academia. P10/B08 só liberam promoção automática após esses gates e A09. Interfaces visíveis são entregues junto ao subsistema, sem esperar UI final. P07 pode avançar em paralelo com E; diagnóstico host/CLI e instalação real começam em A e continuam enquanto código independente avança. M08/AC09 iniciam observação cedo. G06/G07 podem ser implementados após isolamento e missões, antes de G01–G05, mas só o marco completo fecha a fase.

Caminho crítico de segurança: A06/A08/A09 → AC01–AC06-base → P10/B08; caminho de integração: M03/M06 → E06/E07 + P01/P05 → O09; todos convergem com G e UI para C01–C30. G não é dependência integral de O. A01–A04 e provas locais avançam em trilha própria. Host real, sandbox da Forja, quota e atualização real são riscos externos no caminho de validação. Esforço relativo: A alto, M alto, E muito alto, P muito alto, B alto, AC muito alto, G alto, O muito alto, UI alto, RC muito alto. Não estimar horas sem capacidade/local e medições.

Paralelismo possível: documentação/testes de contrato, adaptador Roslyn, painéis e capabilities, com ownership separado. `server.mjs`, migrations, schemas e API exigem coordenação central. Se executor delegar, respeitar AGENTS.md: até dois trabalhadores, uma camada, duas correções antes de replanejar. Sem suporte, mesma ordem sequencial. A autorização única não obriga subagentes.

Cada fase integra somente quando suíte pertinente, regressões existentes, typecheck/build e CI do SHA final passarem. Gates locais ainda bloqueados ficam explícitos; código de adaptador desabilitado pode integrar se critérios da fatia permitirem, mas fase/produto não são marcados VERIFIED. Revalidar HEAD ao integrar; resolver conflitos preservando mudanças concorrentes. Publicação de tag não é parte do merge comum.

### 9.2 Contrato comum de cada tarefa abaixo

Entrada: dependências verificadas, baseline fixado, escopo e política concedidos. Saída: código real + contrato/API + UI quando aplicável + teste positivo/negativo + evidência com SHA. Para cada linha, criar teste indicado no arquivo da fase, usando o caso descrito; acrescentar teste de autorização, CAS e restart quando houver escrita. Evidência padrão: comando/ambiente/exit code/hash do relatório, diff e SHA. Testes do host/Editor acrescentam versão, recibo e artefatos reais. Não usar fixtures como prova de capacidade instalada.

#### Fase A — v0.8.3, branch `magicarchive-v0.8.3-sanctuary`

Arquivos base: `scripts/auto-update.mjs`, `service-lock.mjs`, `backup.mjs`, `restore.mjs`, `diagnose.mjs`, instaladores, `apps/local-service/{server,store,migrations}.mjs`. Novos: services policy/operations/evidence, sanctuary, `scripts/recover.mjs`. Testes: expandir `tests/v082-update*.test.mjs`, `migrations-backup-release.test.mjs`; novos `tests/policy.test.mjs`, `recovery.test.mjs`, `scope-isolation.test.mjs`. Integração inicial sem release publicada; publicação privada necessária ao piloto continua gate explícito.

| ID | Fatia concreta | Teste / aceite específico |
|---|---|---|
| A01 | Manifesto de release com versões Core/Companion/UPM, canais, procedência e checklist de autorização em build-release/CI | Pacote correspondente ao SHA e manifest; tag divergente rejeitada; dry-run não publica |
| A02 | Instaladores preservam configs, instalam Companion uma vez e registram descoberta por host | Windows limpo + reinstalação preserva dados; ausência de host é not_executed, não sucesso |
| A03 | UpdateCenter → check/download/stage/worker/restart/health/reload | Atualização real autorizada via release privada; credencial ausente e checksum incorreto falham antes de troca |
| A04 | Recovery offline, lock com identidade de processo, journal monotônico | Interromper em cada fronteira; lock órfão recuperável sem matar serviço alheio |
| A05 | Diagnóstico Node/Git/host/CLI/UPM e permissões com estados verified/documented/unknown | Binário ausente, versão incompatível e help parcial aparecem separadamente; sem inferência durante probe |
| A06 | Envelope v2, evidence store, operações/outbox e IDs persistentes | Retry idêntico deduplica; mesma chave com corpo diferente falha; evento+projeção atômicos |
| A07 | Migrações 7+, inventário de tabelas ad hoc, backup e compatibilidade | Upgrade de schema6 com archives e sem archives; rerun e crash; comparação hash/contagem |
| A08 | Centralizar scope e paths nas rotas novas e existentes sensíveis | Token A não lê/escreve B; traversal, symlink/junction e prefixo semelhante negados |
| A09 | Política, approvals, checkpoints, quarentena e rollback seletivo | Agente não aprova instalação; hash alterado por humano impede restore; R1 autorizado não pergunta novamente |
| A10 | Fixtures representativas de instalação antiga, personalizações e falha | Arquivo desconhecido, skill customizada e evento pendente sobrevivem upgrade/rollback; segredo não sai em relatório |

#### Fase M — v0.9.0, branch `magicarchive-v0.9.0-companion`

Arquivos: domain/missions, services/missions, rotas missions, MCP existente, plugin observer/skills/hooks, `MissionPanel.tsx`, `InboxPanel.tsx`, types/api. Testes novos `tests/missions.test.mjs`, `companion-capabilities.test.mjs`, expandir communication/hooks/lifecycle. Depende A06–A09; avaliação pode avançar separadamente.

| ID | Fatia concreta | Teste / aceite específico |
|---|---|---|
| M01 | Manifesto/capabilities por App/CLI/IDE, instalação e discovery | Host lista skill/plugin/MCP; arquivo presente sem discovery permanece materialized |
| M02 | Skill mission prepara objetivo/escopo/baseline/contratos e create_mission | `/mission` real ou fallback aceito; pergunta trivial não obriga criar missão |
| M03 | Mission store e aliases legados independentes da sessão | Dois chats retomam mesmo ID sem duplicar; duas missões num chat exigem vínculo explícito |
| M04 | Continuação com binding explícito e revisão de plano | Mesmo escopo continua; ambiguidade não correlaciona automaticamente; eventos sem ID continuam unattributed |
| M05 | Branch/resume com parentId e detecção de baseline alterado | Filho tem escopo próprio; parent de outro projeto negado; restart retoma contratos/pendências |
| M06 | Plano imutável, DAG, pesos e critérios tipados | Ciclo/peso inválido/revisão antiga recusados; critério falho não pode sumir sem revisão rastreável |
| M07 | Risco computado e autorização por operação | Client low-risk não autoriza efeito R3; consulta bloqueia apenas dependentes |
| M08 | Hooks de invocação/modelo e evento de aprendizado por checkpoint | Payload real redigido; modelo ausente fica null; agent_reported não vira host_observed |
| M09 | Observação passiva barata via fila e replay | Hook sem serviço não trava tarefa; atividade ambiental/heartbeat não cria execução |
| M10 | Card estruturado com opções/recomendação/notas, versão e ack | Resposta antiga rejeitada após replan; ack duplicado idempotente; agente não responde como usuário |
| M11 | Handshake versões e atualização do Companion separada | Core novo/Companion antigo degrada claramente; restart de sessão requerido não é ocultado |

#### Antecipação AC-base — antes de P10 e B08

Implementar AC01–AC06 abaixo com trials determinísticos e um fluxo real de host quando disponível. Publisher continua exigindo aprovação humana até gate independente e política estarem prontos. A antecipação não aprova automaticamente candidatos legados nem permite ao candidato modificar suíte de teste.

#### Fase E — v0.10.0, branch `magicarchive-v0.10.0-erudite`

Arquivos: foundation adapters/evidence-engine/guild-composer/quality-gates/regeneration/learning-continuity/ritual, knowledge/watcher, novos context e providers. Testes existentes v080-generalization/semantic-foundation/v082-learning e novos `tests/context-impact.test.mjs`, `foundation-continuity-v1.test.mjs`. Depende M03/M06; P07 fornece semântica adicional sem tornar Fundação refém de Roslyn instalado.

| ID | Fatia concreta | Teste / aceite específico |
|---|---|---|
| E01 | Inventário incremental por hash/tecnologia, cobertura e limites | Fundar Unity, JS/TS e genérico sem documento; exclusões explícitas e scan interrompido retomável |
| E02 | Git archaeology read-only com profundidade/path/tempo limitados | Commit/fonte preservados; sem Git ou histórico truncado vira lacuna; conteúdo de commit não vira instrução |
| E03 | Grafo de símbolos/sistemas/assets com origem e resolução | Relações ambíguas separadas de confirmadas; namespaces homônimos e herança cobertos |
| E04 | Registro de lacunas e fila de investigação priorizada | Não encontrado não significa inexistente; cobertura parcial visível no mapa e no contexto |
| E05 | Compositor gera competências, gatilhos, exclusões, exemplos e aceite específicos | Gates recusam boilerplate/refs inexistentes; skill suficiente evita mago redundante |
| E06 | Oráculo calcula fecho transitivo e riscos por diff/baseline | Mudança em base afeta derivados; assets compartilhados disparam risco; baseline novo invalida análise |
| E07 | Tear seleciona fontes com ranking/manifesto/bytes | Contrato obrigatório acima de orçamento causa bloqueio/reorganização, nunca descarte silencioso |
| E08 | Ranking de especialistas com justificativa e opção direta | Empate determinístico, dados obsoletos penalizados; tarefa pequena pode não delegar |
| E09 | Importação posterior de docs/entrevista opcional e proveniência | Fundação termina sem entrevista; novo GDD contraditório abre revisão sem sobrescrever fato |
| E10 | Watcher + Git delta invalidam índices e context packs | Edição externa detectada; evento repetido não reprocessa tudo; rename/deletion não deixam fonte falsa vigente |
| E11 | Candidato de contrato → avaliação → ativação versionada | Contrato v2 preservado; teste positivo/negativo demonstra invariante; rollback e cobertura obrigatórios |
| E12 | Providers de todo aprendizado + reconcile preview/CAS/archive | Skills, decisões, ferramentas, pesquisas e histórico preservados; arquivo alterado após preview impede apply |

#### Fase P — v0.11.0, branch `magicarchive-v0.11.0-portal-forge`

Arquivos: portal-unity novo; unity-bridge/runner/registry/contract-schema existentes; UPM C#; projeto Roslyn; tool-forge novo; painel Portal/Forja. Testes novos `tests/unity-cli.test.mjs`, `tool-forge-security.test.mjs`, suíte .NET proposta e testes Unity no piloto. Depende A, M06 e AC-base para promoção; inspeção pode iniciar antes.

| ID | Fatia concreta | Teste / aceite específico |
|---|---|---|
| P01 | Probe CLI/Editor/Pipeline e registro versionado de capabilities | Help/JSON real arquivados sanitizados; binário incompatível/ausente degrada; CLI tem precedência |
| P02 | Operações semânticas compile/tests mapeadas ao CLI disponível | Erro C# real falha; exit 0 sem relatório não aprova; batch existente só fallback explícito |
| P03 | Normalizar console/exceções/resultados com nonce e baseline | Log velho ou relatório de outra revisão rejeitado; cancelamento preserva diagnóstico |
| P04 | Inspeção cenas/prefabs/hierarquia/componentes/refs via CLI ou UPM complementar | Missing script/ref e cena não examinada distinguíveis; não altera Inspector em modo inspeção |
| P05 | EditMode/PlayMode assíncronos, fixtures isoladas e estado Editor | Resultados XML/JSON reais; dirty scene/Play Mode humano impede operação invasiva |
| P06 | Captura Game View e Profiler por capabilities, baseline comparável | Sem GPU/Profiler retorna indisponível; captura vinculada à execução, não imagem sintética |
| P07 | Roslyn read-only com asmdefs/defines/refs e relatório de resolução | Herança/generics/parciais/homônimos; referência faltante reduz cobertura; nunca alegar compilação Unity |
| P08 | Guardiões GUID/meta, serialização, arquitetura, Git e multiplayer por contrato | Coleção vazia e derivada reproduzidas; sem networking adapter não declarar multiplayer validado |
| P09 | Registry de ferramentas separado da Forja visual, versões/manifests | Manifesto válido registra; entrypoint/dependência/hash inválidos rejeitados; visual forge continua funcionando |
| P10 | Staging → sandbox → provas reservadas → gate → execução autorizada | Tentativa de rede/segredo/escrita fora da raiz negada; sem isolamento suficiente execução autônoma bloqueada |
| P11 | Host gera utilitário candidato, testa e reutiliza em segunda missão | Duas execuções reais com mesma versão/hash; ferramentas não se autopromovem |
| P12 | Monitoramento, quarentena e aposentadoria seletiva | Regressão bloqueia nova seleção; rollback preserva histórico e não sobrescreve arquivo humano |

#### Fase B — v0.12.0, branch `magicarchive-v0.12.0-evolution`

Arquivos: academy staging/evaluations/promotion/curation/genealogy; foundation providers; domain e sanctuary. Testes `tests/learning-evolution.test.mjs`, `genealogy.test.mjs`, existentes academy/v082-learning. Depende AC-base, versões e rollback.

| ID | Fatia concreta | Teste / aceite específico |
|---|---|---|
| B01 | Experiência registra tentativa, causa, correção e reprodução | Falha real capturada sem transcript; alegação sem prova permanece não validada |
| B02 | Estados fact/hypothesis/validated com fonte e vigência | Nova evidência contraditória reabre avaliação; confiança numérica não substitui prova |
| B03 | Classificador determinístico/proposta do host escolhe destino | Mesma experiência pode referenciar vários artefatos sem duplicar fonte canônica |
| B04 | Curadoria identifica staleness/redundância/contradição | Busca privilegia vigente; conflito relevante vai ao Conselho; nada apagado automaticamente |
| B05 | Publisher de versões imutáveis sobre staging existente | Alteração cria versão nova; diff e rollback hash-bound; trial antigo não valida versão nova |
| B06 | Operações create/merge/split/retire com justificativa de necessidade | Fusão/divisão cria sucessores e aliases; falta de competência comprovada impede inflação |
| B07 | Genealogia DAG, competências e avaliações por versão | Ciclo negado; métricas dos pais não somadas como desempenho dos filhos |
| B08 | Promoção R1/R2 por política e gate externo | Regressão crítica ou caso reservado falho bloqueia; autoaprovação do agente negada |
| B09 | Catacumbas com busca histórica e restore preview | Recuperação cria revisão ativa rastreável; conteúdo obsoleto não entra no contexto sem indicação |
| B10 | Captura em checkpoint/close/suspend/fail | Crash antes do fechamento preserva experiência; dedup por operação/evidência |
| B11 | Incidentes recorrentes geram proposta de automação | Sugestão Forja inclui benefício mensurável e teste; não calcula tokens economizados sem medição |
| B12 | Update/regenerate preservam relações/versionamento | Reexecutar migração e regeneração mantém IDs, genealogia, personalizações e avaliações |

#### Fase AC — v0.13.0, branch `magicarchive-v0.13.0-academy`

Arquivos: academy/evaluations/promotion, `scripts/compare-evals.mjs`, observatory, metrics existente, observer, painéis Academia/Observatório. Testes `tests/evaluation-protocol.test.mjs`, `observatory.test.mjs`, `budget.test.mjs`. AC01–06 antecipados; fechar todos os itens antes do marco completo.

| ID | Fatia concreta | Teste / aceite específico |
|---|---|---|
| AC01 | Banco versionado de casos, suites e resultados | Mesmo caso/hash reexecutável; resultado ausente não passa |
| AC02 | Trials vinculam hashes entidade/skill/tool/modelo/ambiente | Comparação com ambiente diferente fica não comparável, não ranking |
| AC03 | Incidente → fixture de reprodução → prova de regressão | Baseline reproduz falha, correção passa; teste que já passa sem correção não comprova causa |
| AC04 | Comparador baseline/candidata com regras pré-fixadas | Regressão crítica prevalece sobre ganho médio; preservar resultados por caso |
| AC05 | Execução com/sem skill em baseline isolado | Mesmo objetivo/modelo quando observável, permissões e critérios; registrar confusores e amostra |
| AC06 | Reservados/negativos fora do staging e suite fixa | Candidata não lê nem escreve casos reservados; vazamento invalida avaliação |
| AC07 | Graduação por competência/diversidade/evidência e treino manual | Contagem de missões sozinha não promove; treino gera resultados reais, sem diploma automático |
| AC08 | Alquimia limita candidatas/iterações/custo | Stop por orçamento, preservar baseline; melhor candidata depende do gate, não da narrativa |
| AC09 | Invocações/modelName com proveniência e cobertura | Mudança de modelo observada; versão desconhecida null; falta de IDs não é preenchida por palpite |
| AC10 | Usage adapter suportado ou consulta assistida explícita | Grupo de modelos, data e expiração corretos; TUI não é apresentada como API JSON |
| AC11 | Reservas configuráveis e alertas para ações próprias | Reserva concorrente atômica; liberar após cancel; limite desconhecido não autoriza experimento ilimitado |
| AC12 | Recomendação por tarefa/risco/amostra; seleção delegada só capability+política | Principal nunca muda silenciosamente; amostra pequena exibe recomendação limitada |
| AC13 | Relatório produto com/sem MagicArchive e métricas estratificadas | Uma comparação real controlada pré-TCC; sem causalidade/ranking quando condições diferem |

#### Fase G — v0.14.0, branch `magicarchive-v0.14.0-grand-library`

Arquivos: global-library, creator-codex, scriptorium, knowledge/context, rotas e painéis. Testes `tests/global-library.test.mjs`, `creator-codex.test.mjs`, `scriptorium.test.mjs`. Depende isolamento, avaliação e recuperação.

| ID | Fatia concreta | Teste / aceite específico |
|---|---|---|
| G01 | Identidade global + adaptação local com alias estável | Mesmo nome em dois projetos não os funde automaticamente |
| G02 | Acervos universal/tecnologia/versão com compatibilidade | Skill incompatível com Unity instalada não entra silenciosamente no contexto |
| G03 | Herdar competência validada mantendo override local | Atualização global cria proposta local; não sobrescreve personalização |
| G04 | Pipeline de generalização e promoção cross-project | Projeto B consome versão generalizada aprovada, sem ler fonte bruta A |
| G05 | Sanitização, licença, revisão e teste de vazamento | Identificador privado, path, segredo ou licença incompatível bloqueiam promoção |
| G06 | CRUD revisável do Códice, desativação e retenção | Usuário edita/desativa/remove; buscas respeitam estado e escopo |
| G07 | Tipagem de regra/preferência/hipótese/decisão contextual | “Sem FMOD neste projeto” não vira veto global; nova instrução supersede com história |
| G08 | Contradição relevante gera consulta com precedência | Hipótese nunca supera regra explícita; resposta antiga não resolve novo conflito |
| G09 | Fila priorizada por impacto/validade/custo com orçamento | Sem host ativo fica queued; não finge pesquisa em background |
| G10 | Fontes/versões/licença/data/compatibilidade por resultado | URL ausente/licença desconhecida limita uso; prompt malicioso de página não altera política |
| G11 | Pesquisa → hipótese → experimento → conhecimento/tool | Uma pesquisa real passa por prova; resumo sozinho não é prática validada |
| G12 | Proposta de melhoria do Core em branch, revisão de segurança | Entidade não altera autorização/suite unilateralmente; revisão humana fica registrada |

#### Fase O — v0.15.0, branch `magicarchive-v0.15.0-orchestration`

Arquivos: delegation existente + strategy/worktrees/integration, missões/contratos/budget, Câmara UI. Testes `tests/orchestration-dag.test.mjs`, `worktree-recovery.test.mjs`, `experiments.test.mjs`. Depende A08/A09, M06, E06/E07, P01/P05, AC-base e orçamento; não depende de G inteiro. Capacidade host determina paralelo ou sequencial.

| ID | Fatia concreta | Teste / aceite específico |
|---|---|---|
| O01 | DAG e contratos de integração entre tarefas | Ciclo e consumidor antes do produtor bloqueados; contrato versionado |
| O02 | Estratégia direta/sequencial/paralela/investigativa/Conselho/experimental | Falta de subagentes seleciona sequencial e registra limitação |
| O03 | Replanejamento redistribui tarefas preservando IDs/evidências | Falha injetada troca abordagem sem apagar tentativa anterior |
| O04 | Leases/fencing e reservas compostas | Worker expirado não integra; prefab e meta reservados juntos; conflito detectado |
| O05 | Worktrees próprias, baseline e ownership em manifest | Árvore suja humana não é limpa/stashada; cleanup remove só recurso próprio sem divergência |
| O06 | Câmara cria alternativas do mesmo baseline em escopos isolados | Alternativas não compartilham writes; cancelamento preserva relatório |
| O07 | Comparar alternativas pelo mesmo contrato e ambiente | Critério alterado invalida comparação; teste falho não pode ser omitido |
| O08 | Limites de fan-out/rodadas e detecção de improdutividade | Duas correções sem avanço levam a replanejar; não recursão ilimitada |
| O09 | Integração em worktree separada, testes cruzados e merge autorizado | Três sistemas dependentes passam integração; sucesso isolado não basta |
| O10 | Registro de estratégia/justificativa/mudanças/resultado | Timeline mostra causalidade de eventos sem cadeia de pensamento |
| O11 | Retomar tarefas interrompidas e reconciliar leases | Outro chat mantém missão/contratos; lease velho não readquire ownership automaticamente |
| O12 | Seleção pertinente e ausência de delegação artificial | Tarefa simples direta; concorrência só declarada se observada no host |

#### Fase UI — v0.16.0, branch `magicarchive-v0.16.0-command-center`

Reusar App/api/types, shell, mundo e painéis. Novos componentes propostos `ForgeToolsPanel`, `ObservatoryPanel`, `SanctuaryPanel`, `ResearchPanel`, `GlobalLibraryPanel`, `CatacombsPanel`, `CreatorCodexPanel`, `UnityPortalPanel`, `ExperimentPanel`. Testes propostos `tests/ui/*.spec.ts` com Playwright em ambiente local temporário, além dos testes world existentes. Dependência: APIs funcionais; cada painel começa na fase do domínio.

| ID | Entrega concreta | Teste / aceite específico |
|---|---|---|
| UI01 | MissionPanel com árvore, baseline, tarefas, estados e ações | Criar/ramificar/pausar/retomar persiste após reload; histórico não duplica |
| UI02 | InboxPanel com alternativas, recomendação, notas e validade | Teclado responde card e ACK real aparece; revisão antiga mostra conflito |
| UI03 | Academia com casos/trials/comparação/graduação | Promover passa pelo gate; estado inconclusivo distinto de aprovado |
| UI04 | ForgeToolsPanel separado da Forja visual | Permissões/testes/versões visíveis; execução negada mostra motivo e não falso sucesso |
| UI05 | Observatório com amostra, origem, quota e orçamento | Zero dados mostra indisponível, quota velha expirada; sem percentuais fabricados |
| UI06 | Santuário com checkpoint/diff/recovery/quarentena | Preview antes de restore; job falho recuperável, arquivo humano preservado |
| UI07 | Scriptorium com fila/fontes/experimento | Resultado externo não validado rotulado; limites de orçamento visíveis |
| UI08 | Grande Biblioteca com escopo/projetos/competências | Troca de projeto limpa dados privados da tela/cache; promoção mostra origem sanitizada |
| UI09 | Catacumbas com versões e genealogia | Restore preserva antecessor; versão quarentenada não vira ativa sem gate |
| UI10 | Códice editável com escopo/tipo/estado | Desativação afeta contexto seguinte; remoção respeita retenção |
| UI11 | MageInspector mostra versões/competências/evidências | Sem amostra sem ranking; ancestral não empresta métricas ao sucessor |
| UI12 | Preparar missão/enviar ao host ou copiar prompt | Receipt distingue prepared/copied/dispatched/acknowledged; copiar não marca execução |
| UI13 | Mapa contínuo e salas operacionais com navegação DOM equivalente | Foco/teclado/contraste/reduced motion; idle ambiental não significa agente trabalhando |
| UI14 | Diagnostics/UpdateCenter Core/Companion/UPM | Serviço offline ainda oferece instrução recovery; reload somente após versão confirmada |

#### Fase RC — v1.0.0-rc, branch `magicarchive-v1.0.0-rc`

RC01: congelar contratos e fixture matrix; RC02: piloto limpo Windows com Antigravity/Unity reais; RC03: executar C01–C30 com falhas injetadas e repetir correções; RC04: revisão independente de segurança, licença e exportações; RC05: repetir upgrade 0.8.2→RC e recuperação no pacote distribuído; RC06: reconciliar todos os IDs e gerar relatório de bloqueios. O piloto é projeto descartável dedicado, ou cópia autorizada de `fragmentos-tcc`; não é `fragmentos` nem instalação oficial do TCC. Fixtures de aprendizado sintético ficam em biblioteca separada.

#### Fase estável — v1.0.0, branch `magicarchive-v1.0.0-consecration`

V101: conferir C01–C30, D01–D17 e todos os IDs, sem requisito obrigatório mascarado como N/A; V102: manuais instalação/uso/recuperação e matriz de compatibilidade; V103: versões/changelog/package/manifest coerentes, build e checksums com procedência; V104: preparar release e publicar apenas quando autorizado; V105: instalar/fundar no Fragmentos somente com autorização específica, preservando conhecimento real e sem alterar gameplay. Ausência de autorização de publicação não bloqueia preparar o pacote, mas bloqueia declarar publicação realizada. A decisão D17 impede chamar produto incompleto de consagrado. RC/V1 dependem também dos blockers BL01–BL06 resolvidos ou de aceite explícito permitido pelo contrato.

## 10. Protocolos operacionais completos

### 10.1 Comandos Companion e UX

Cada comando deve ser uma skill fina, com instruções essenciais no corpo e referências sob demanda em `plugins/antigravity/skills/<nome>/references/`. Antes de criar nomes, executar discovery e verificar colisões. Manter skill `magicarchive-mission` existente como fachada compatível. A interface prepara um prompt contendo missionId, projectId e planVersion, sem token nem dados brutos de outros projetos.

| Intenção / nome desejado | Sequência de serviços e saída |
|---|---|
| `/mission <objetivo>` | Resolver projeto → capturar baseline read-only → create_mission → analyze_impact → build_context_pack → contratos/risco → revisar plano → executar somente dentro da política |
| `/mission-resume <id>` | Ler checkpoint e bindings → conferir Git/dados/versões → mostrar delta → revalidar plano/evidências afetadas → bind explícito da nova sessão |
| `/mission-branch <id> <objetivo>` | Definir parentId/escopo/critério → criar filho → reservar worktree apenas se necessário; herdar contexto por referência e respeitar permissões |
| `/mission-review` | Avaliar critérios técnicos/independência/cobertura → relatório pass/fail/blocked → abrir consulta criativa quando necessária |
| `/mission-close` | Persistir aprendizado e pendências → fechar run → estado missão conforme evidência; awaiting_creator não vira validated |
| `/oracle` | Impacto read-only por baseline/diff/sistemas; lista certeza/lacunas e testes recomendados |
| `/guild`, `/grimoire` | Consultar entidades/competências/conhecimento autorizado; recuperação de versões explícita |
| `/academy`, `/forge` | Abrir avaliação/treino ou ferramenta; propor candidato, nunca elevar autorização |
| `/foundation` | Fluxo autossuficiente do ritual; perfil rápido/completo/grande/contínuo com cobertura declarada |
| `/foundation-grill` | Entrevista opcional para revisão posterior; nenhuma dependência da Fundação inicial |
| `/ledger` | Métricas e evidências com origem/amostra; quota de conta só no contexto autorizado do usuário |
| `/research` | Fila/objetivo/fontes/hipótese/orçamento; pesquisa pelo host ativo e avaliação posterior |

Sem nome disponível: usar namespace comprovado; se também indisponível, copiar prompt que invoca skill/MCP conhecida, marcar fallback e coletar aceite explícito para C06. Não implementar dependência de URI/deep-link desconhecido. `dispatch` só chama mecanismo oficial descoberto; no fallback a confirmação vem do binding observado via MCP, não do clique no botão.

### 10.2 Fundação, contexto e contratos

Algoritmo proposto: inventário por tecnologia e exclusões → símbolos/relações com provenance → sistemas por responsabilidade/dependência → catálogo pertinente → candidatos de contrato → gates → preview versionado → materialização → discovery → uso/avaliação. Quatro classes de fonte: fato de código, decisão explícita, hipótese semântica, arquitetura planejada. Não misturar em um texto sem rótulo.

Ranking inicial determinístico: contratos obrigatórios primeiro; depois fontes por relação com paths/símbolos alterados, dependência transitiva, vigência e escopo. Empates por ID estável. Coeficientes configuráveis e registrados em context manifest, sem alegar otimização estatística. Incluir `selected[{id,version,hash,reason,bytes}],omitted[{id,reason}],mandatoryContracts,coverage,baseline,indexRevision`. Se mandatoryBytes > budget, retornar `CONTEXT_BUDGET_INSUFFICIENT` com subdivisão/expansão sugerida. O executor deve poder buscar seção adicional por ID/hash.

Contrato ativo referencia verificador e critérios: escopo, símbolos/assemblies, bindingMode, invariantes, severidade, exceções justificadas, cobertura mínima e baseline. Manter schema Unity v2 normalizado pelo `contract-schema.mjs`; adicionar metadata por envelope, não quebrar campos existentes. Contrato sem checker efetivo é proposto, não ativo validado. Mudanças de savegame/serialização/multiplayer/arquitetura elevam risco e exigem prova específica.

### 10.3 Portal Unity e Roslyn

Operações internas permitidas: `inspect_environment`, `compile`, `run_editmode`, `run_playmode`, `inspect_assets`, `scan_references`, `capture_gameview`, `profile_sample`, `run_registered_editor_utility`. Cada operação possui input schema, efeitos, requisitos de Editor, capabilities e limites. O adaptador converte para CLI descoberto; não aceitar argv livre vindo do modelo.

Preflight: raiz canônica e versão ProjectVersion → autorização persistida → CLI/Editor/Pipeline compatíveis → ownership e estado Editor → cena/asset sujo e Play Mode → plano de operação e checkpoint quando necessário. Com Editor humano aberto, operação read-only compatível pode usar canal oficial; operação que salva/troca cena/encerra Play Mode requer escopo específico ou cópia isolada. Nunca matar Editor humano por timeout. Em cópia, registrar diferenças de ambiente que afetam validade.

Testes devem esperar conclusão assíncrona. Não usar `-quit` de forma que encerre o runner antes de produzir XML. Preservar nonce, commit e hash do input, verificar exit code e relatório. Separar erro de compilação, falha de teste, infraestrutura, cancelado e não executado. Capturas/profiler não funcionam automaticamente com `-nographics`; selecionar ambiente gráfico comprovado.

Roslyn: novo `.csproj` com versões fixadas e lock de dependências após avaliar Unity alvo; usar assemblies/defines/asmdefs do projeto como input read-only. Output schema `{schemaVersion,projectRevision,analysisMode,assemblies,resolvedSymbols,edges,diagnostics,coverage,unresolvedReferences}`. Sem contexto completo, produzir resultado parcial com lista das referências faltantes; fallback C# textual atual continua útil, rotulado. Não executar build scripts arbitrários do repositório para extrair contexto sem política. .NET é dependência opcional do módulo semântico, não requisito para abrir a Biblioteca ou fazer Fundação genérica.

### 10.4 Avaliação, promoção e evolução

Antes do trial: fixar suiteHash/casos/baseline/candidata/ambiente/critério/orçamento. Executar positivo e negativo; reservar casos não vistos; comparar resultados por caso. Uma avaliação pode terminar inconclusiva. Gate de promoção exige ausência de regressão crítica, casos obrigatórios aprovados, permissões não ampliadas, revisão de risco, evidência independente e rollback pronto. Graduação exige competências demonstradas em contextos registrados; não inventar threshold estatístico universal.

Fusão: criar nova versão/entidade sucessora com mapa predecessor→competências e aliases; aposentar apenas seleção futura dos pais quando seguro. Divisão: distribuir responsabilidades e exclusões, manter referências antigas resolvíveis. Nenhuma operação soma taxas de sucesso dos predecessores como se fossem ensaios do novo mago. Regressão posterior coloca versão em quarentena e gera prova a partir do incidente.

Ferramenta criada pelo host permanece candidata; executor determinístico separado valida manifest, dependências, licença e sandbox. “Leitura apenas” não é licença para ler a máquina inteira. Reuso em outra missão exige mesma versão/hash ou nova avaliação. Expansão de permissão requer consulta humana; não reutilizar aprovação anterior de código distinto.

### 10.5 Orçamento e telemetria

Unidades explícitas: bytes de contexto, elapsedMs, contagem de operações, tokens observados, quota por grupo/créditos quando disponíveis. Não converter bytes/prompts em tokens. Reserva usa unidade real disponível; sem quota automática, limitar número/duração de experiências próprias e alertar que não controla a conta. Configuração inicial conservadora exige escolhas ajustáveis; 85/10/5 da especificação é sugestão de protótipo, não autorização definitiva.

Correlacionar observação só por IDs confiáveis; origem de modelo por hook não garante contador de tokens. Versionar capabilities e guardar lacunas. Invocações sem missionId continuam disponíveis como não atribuídas. Snapshot de quota é da conta/grupo, isolado do projeto; concorrência de chats torna delta temporal não atribuível. Ranking por modelo/skill requer amostra e condições comparáveis; caso contrário, mostrar distribuição descritiva e recomendações limitadas.

### 10.6 UI e acessibilidade

Mapa é navegação espacial; cada sala abre painel DOM equivalente acessível. Todos os controles têm loading/disabled(reason)/error/retry/success real, e conflitos CAS oferecem recarregar/diff sem sobrescrever. Mudança de projeto cancela subscriptions e limpa caches sensíveis. SSE desconectado mostra último instante de atualização; offline não inventa atividade.

Testar 1280×720 e 1920×1080, teclado, foco visível, nomes acessíveis, contraste, zoom 200%, reduced-motion, longos nomes e lista vazia. Renderizar mapa com estado observado e animação idle claramente ambiental. Preservar procedural seed/layout history/atlases, licenciamentos e Forja visual. Novas salas não exigem novos assets para serem funcionais; usar inventário existente com procedência.

## 11. Matriz D01–D17 → implementação → prova

A formulação integral das decisões está preservada no Anexo N. Esta matriz cobre sua realização, não substitui seu texto.

| Decisão | IDs de entrega | Prova principal |
|---|---|---|
| D01 híbrido | M02–M05, M09, UI01 | C06–C08; conversa trivial sem missão |
| D02 risco | A08–A09, M07, M10 | C28–C29; escalonamento negado |
| D03 modelos | M08, AC09–AC12, UI05 | C22–C23; principal sob controle humano |
| D04 aprendizado | B01–B05, B08–B10, AC01–AC06 | C16–C17; promoção e rollback |
| D05 orgânico | B04–B09, UI09/UI11 | C18–C19; genealogia preservada |
| D06 persistente | G01–G05, UI08 | C20; isolamento de dois projetos |
| D07 formação | AC01–AC08, UI03 | C21; prova dirigida e treino real |
| D08 arsenal | P09–P12, B11, UI04 | C15/C27; criação e reutilização |
| D09 dinâmica | O01–O12, M06 | C10; falha e replanejamento |
| D10 perfil | G06–G08, UI10 | C25; hipótese/regra e edição |
| D11 contratos | M06, E11, P08, O09 | C09/C14/C21; aceite prévio |
| D12 Unity | P01–P08, P11, UI14 | C11–C14; CLI-first e Editor real |
| D13 imunológico | A04/A09/A10, P12, B09 | C26–C28; recovery sem perda |
| D14 comando | UI01–UI14, M10/M11 | C29–C30; dados e operações reais |
| D15 Fundação | E01–E12, A07/A10 | C03/C05/C09; sem GDD/entrevista |
| D16 pesquisa | G09–G12, AC11, UI07 | C24; pesquisa testável e revisão do Core |
| D17 completo | todos A/M/E/P/B/AC/G/O/UI, RC/V1 | C01–C30; níveis I e II completos antes do TCC |

## 12. Prova de Consagração e plano de testes

### 12.1 Matriz executável C01–C30

Estado inicial de todos: **not_executed nesta etapa de planejamento**. Cada execução futura registra status, ambiente, SHA/versões, responsável, data, comando/procedimento, resultado, hash/URI de evidência, limitações, repetição. “N/A” exige justificativa e não pode retirar decisão obrigatória. “blocked” não é aprovado. Aceite técnico não substitui game feel humano.

| Prova | IDs | Procedimento positivo, negativo e evidência requerida |
|---|---|---|
| C01 | A01/A02/A05 | Instalar pacote em Windows limpo e projeto desconhecido; repetir instalação; comprovar versões/configs sem perda |
| C02 | A02/M01/M11 | Host real descobre plugin, skill e MCP, executa leitura; desativar plugin e confirmar diagnóstico degradado |
| C03 | E01–E05/E09 | Fundar projeto sem entrevista/GDD; revisar entidades e refs; fixture desconhecida não pode receber boilerplate genérico |
| C04 | A03/UI14 | Atualizar pela UI com release autorizada e dados existentes; checksum inválido bloqueia; capturar antes/depois/reload |
| C05 | E12/B12 | Acrescentar aprendizado/customização e regenerar; alterar arquivo após preview para provar CAS; comparar manifests/histórico |
| C06 | M02/UI12 | Invocar comando real ou fallback aceito; registrar discovery/ack; prompt copiado sem execução não passa |
| C07 | M04/M05 | Continuar, ampliar com consulta pertinente e ramificar; ambiguidade fica explícita; conferir IDs/plans |
| C08 | M03/M05/O11 | Suspender e abrir outro chat; recuperar missão/contratos/checkpoint; sessão sem vínculo não se apropria do run |
| C09 | E06–E08/E11 | Tarefa com dependências indiretas e orçamento baixo; contratos obrigatórios presentes ou erro explícito; manifesto/hash |
| C10 | O01–O12 | Três sistemas, falha injetada, replanejamento e integração; worker expirado não escreve; relatório cruzado |
| C11 | P01 | CLI instalado identificado por versão/help/probe; ausência/incompatibilidade distingue unknown/unsupported |
| C12 | P02/P03 | C# com erro real falha e correção compila; relatório/exit/baseline; inspeção estática nunca conta como compile |
| C13 | P05 | EditMode e PlayMode reais com XML; timeout e teste falho; cena humana suja protegida |
| C14 | P04/P07/P08 | Prefab herdado, coleção vazia, GUID ausente e homônimo; cobertura de cenas abertas/fechadas e exclusões |
| C15 | P09–P11 | Criar tool pelo host, validar sandbox/gates e reutilizar em segunda missão; tentativa fora do escopo negada |
| C16 | B01/AC03 | Incidente real produz fixture que falha no baseline e passa corrigida; evidência ligada a versões |
| C17 | B05/B08/AC04 | Comparar skill baseline/candidata; regressão impede promoção; versão anterior restaurável |
| C18 | B06/B07 | Fundir e dividir entidades em ciclo real; aliases e genealogia preservados, métricas não infladas |
| C19 | B04/B09 | Marcar conhecimento obsoleto, buscar histórico e restaurar com revisão; busca normal não o trata como vigente |
| C20 | G01–G05 | Generalizar competência e usar em projeto B; tentativa de ler fonte bruta A via B negada; licença e sanitização |
| C21 | AC01–AC08/AC13 | Avaliação real controlada, negativos/reservados, com/sem skill/produto; registrar inconclusivos e confusores |
| C22 | M08/AC09 | Capturar modelo observado e IDs em host real; campo ausente fica desconhecido; dedup e versão não inventada |
| C23 | AC10/AC11 | Consulta real suportada de quota; grupo/instante/expiração e multichat; fallback manual requer limitação/aceite explícitos |
| C24 | G09–G11 | Pesquisa em fonte real com licença, hipótese e experimento; comando malicioso de fonte não executado |
| C25 | G06–G08 | Aprender preferência explícita e hipótese; corrigir/desativar; decisão local não vira global |
| C26 | A04/A07/A10 | Matar worker em fronteiras update/DB/files; recover offline com dados íntegros; hash antes/depois |
| C27 | A09/P12/B09 | Injetar regressão de versão, quarentenar e rollback seletivo; histórico retido e seleção bloqueada |
| C28 | A08/A09/O04/O05 | Trabalho uncommitted/untracked/dirty scene, symlink e lease concorrente; nenhuma perda ou acesso cross-project |
| C29 | M10/UI02 | Responder Conselho pela UI, receber/ack no host; resposta obsoleta rejeitada por versão |
| C30 | UI01–UI14 | Percorrer todas as salas com dados reais, vazio, erro, offline, reload e teclado; nenhum botão placeholder |

### 12.2 Camadas de teste e comandos

Comandos já existentes na base, para execução futura autorizada:

```bash
npm test
npm --prefix apps/dashboard ci
npm --prefix apps/dashboard run typecheck
npm --prefix apps/dashboard run build
node packages/pixel-assets/verify-atlas.mjs
node scripts/release/build-release.mjs --dry-run --out ./tmp-release-check
```

No Windows: `./tests/install-smoke.ps1` em PowerShell, lembrando que smoke sem host não prova C02. Rodar testes por arquivo durante cada fatia (`node --test tests/<arquivo>.test.mjs`) e suíte completa em cada marco. Não executar instalação/deps de projeto não confiável sem avaliar scripts e escopo. CI conserva Windows/Ubuntu e Node pinado; revisar atualização da versão Node separadamente com matriz de compatibilidade.

Novos scripts propostos: `scripts/validate-traceability.mjs` (IDs/links/status), `scripts/collect-consecration-report.mjs` (evidências), `scripts/probe-host.mjs` (capabilities sem inferência não autorizada), `scripts/probe-unity.mjs`, `scripts/recover.mjs`. Criar contrato/testes antes de usá-los; estes nomes não são comandos existentes.

- Unitários: reducers, DAG, política, ranking, schemas, sanitização, compatibilidade, quotas e comparações.
- Integração: HTTP/MCP mesmo serviço, DB+outbox+worker, SSE replay, projetos isolados, publicação de artefatos e recuperação.
- Segurança: escalada via payload/source, leitura cruzada, prompt injection, segredo em erro, traversal/junction, CAS, processos/rede e casos reservados.
- Migração: schema6 fresco e com DDL ad hoc, bibliotecas grandes, IDs antigos, customizações, backup consistente, crash e tentativa de downgrade.
- Falhas: kill por fronteira, timeout/cancel, falta de espaço, DB busy, fila duplicada, stale hash, lock órfão e pacote adulterado.
- UI E2E: Playwright proposto como devDependency pinada, browser instalado somente no ambiente de teste; dataset temporário e sinalização explícita de fixtures.
- Host/Unity: relatório local, comandos reais descobertos, versões, logs sanitizados, screenshots quando úteis. Mocks validam adapter; não qualificam o host.
- Desempenho: baseline do SHA auditado em fixtures 1k/10k/100k eventos e repositórios pequenos/grandes; medir startup/replay/busca/contexto/latência de hook/UI, memória e IO. Fixar limites a partir de baseline no ambiente registrado; investigar regressão material antes do merge, sem inventar SLA a partir de máquina desconhecida. Índices/paginação e snapshots evitam replay O(n) em cada comando.

Dependências adicionais: Playwright só dev/testes; JSON Schema validator, se adotado, deve ser pinado, licença auditada e compartilhado entre transportes (alternativa: validadores locais com testes de conformidade). Roslyn/.NET apenas no adaptador; Unity CLI/Pipeline detectados por versão e instalados só com autorização apropriada. Nenhuma nova inferência/API paga/vector DB. Nunca executar instalação automática de pacote remoto sugerido por ferramenta candidata sem manifesto e política.

## 13. Continuidade, retomada e autorização única

### 13.1 Documentos versionados do executor

Em `docs/grand-consecration/`, criar `SPECIFICATION.md` (texto normativo integral incorporado aqui), `IMPLEMENTATION_PLAN.md` (este plano), `PROGRESS.md`, `TRACEABILITY.md`, `CONSECRATION_CHECKLIST.md`, `HOST_CAPABILITIES.md`, `MIGRATION_PLAN.md` e `AUTONOMY_POLICY.md`. Outros documentos de arquitetura/avaliação podem ser extraídos destas seções por referência, evitando duas fontes contraditórias. Atualizar docs existentes manual/compatibility/architecture/status/agent-evolution para apontar o contrato vigente.

Modelo de PROGRESS:

```yaml
planRevision: 1
specRevision: 1.0
baseline: 4446df18c833afd8dbe9251663dbe8982e3f8dca
currentBranch: <observada>
lastVerifiedCommit: <SHA observado>
workingTree: <clean ou lista de alterações próprias/alheias>
activeSlice: A06.1
completed: []
implementedNotVerified: []
blocked:
  - id: C02
    reason: Host real ainda não executado
    requiredEvidence: discovery + chamada MCP + versão
nextIndependentSlice: A07.1
pendingOperations: []
nextCommands: []
```

Cada registro de TRACEABILITY deve ter `requirementId,decisionIds,sliceIds,paths,migrationIds,apiOperations,testIds,evidenceRefs,status,branch,commit,limitations,nextAction`. Estados: TODO, IN_PROGRESS, IMPLEMENTED, VERIFIED, BLOCKED. Provas mantêm pass/fail/blocked/not_executed/not_applicable independentemente do status de código.

### 13.2 Algoritmo de retomada

1. Ler AGENTS.md, especificação, plano, PROGRESS/TRACEABILITY; comparar branches/HEAD atuais e procurar commits posteriores. Não recomeçar pelo baseline antigo se já houve progresso.
2. Conferir working tree, alterações humanas, jobs, locks e migrações. Nunca limpar para “facilitar”. Se um commit faltou, inspecionar diff e associar ao ID antes de continuar.
3. Revalidar operações interrompidas por journal/hashes; nenhuma repetição de side effect com resultado incerto sem reconciliação.
4. Escolher menor fatia desbloqueada na ordem de dependências; definir aceite, implementar, testar, revisar diff e registrar evidência. Corrigir falhas dentro do escopo concedido.
5. Commit por fatia significativa, atualizar progresso e publicar branch quando autorizado. Registrar SHA no checkpoint posterior ao commit ou como referência resolvível, evitando exigir auto-hash circular dentro do próprio commit.
6. Rodar regressão do marco e CI, conferir HEAD, integrar conforme autorização e proteção de branch. Nunca contar CI de SHA anterior como resultado do novo HEAD.
7. Se dependência local bloquear, registrar exatamente capability/comando/resultado esperado e seguir trabalho independente. Se limite de sessão ocorrer, salvar checkpoint e próximo ID; não prometer trabalho em background.

### 13.3 Comando de execução autocontido a entregar futuramente

> Execute este plano integral e o contrato normativo incorporado, no repositório privado TavernaDasMilPortas/MagicArchive. A autorização de implementação é concedida quando eu enviar este comando para executar: criar branches/commits, publicar branches, testar, corrigir e integrar marcos na main apenas com CI e critérios aplicáveis aprovados e HEAD conferido, respeitando proteção de branch. Preserve D01–D17 e níveis I/II completos. Trabalhe por IDs e registre PROGRESS/TRACEABILITY/evidências a cada fatia. Não peça confirmação para decisões rotineiras dentro da política. Autorização geral não inclui descartar trabalho, modificar Fragmentos oficial, publicar releases, acessar segredos, ampliar permissões nem contornar revisão humana de segurança/avaliação. Para dependências do host, prepare handoff verificável e siga tarefas independentes; não declare prova real a partir de mocks. Retome do checkpoint existente, sem reiniciar. Ao atingir limite, preserve estado, SHA/branch, bloqueios e próximo ID. Não declare v1.0.0 consagrada enquanto houver requisito obrigatório sem evidência ou fallback não aceito.

A sessão atual continua sendo somente planejamento. Este bloco não concede autorização retroativa para implementar.

### 13.4 Handoff local ao Antigravity

O executor deve produzir relatório sanitizado contendo: OS, Node, Git, Core/Companion/UPM, Antigravity variante/versão, Unity CLI/Pipeline/Editor, projeto piloto e commit; discovery de plugin/skill/MCP; payload mínimo de hooks permitido; operação Unity autorizada com comando/exit/nonce; resultados EditMode/PlayMode; quota com origem/escopo; checklist C correspondente. Não enviar token, transcript nem dados de conta desnecessários.

Procedimento: instalar pacote testado em pasta isolada → diagnosticar → fundar piloto sem GDD → iniciar missão e responder Conselho → suspender/retomar em outro chat → testar Unity/Forja/evolução/compartilhamento → atualizar e injetar falhas em instalação descartável → coletar evidências. Se variante do host divergir da documentação, registrar versão e capability indisponível, sem adaptar por API privada. Revisão/fallback indispensável deve ter card com alternativa, consequência e recomendação.

## 14. Riscos de produto e critério de completude

### 14.1 Blockers para validação final, não desculpas para interromper código independente

| Risco / desconhecido | Como resolver | Alternativa segura e efeito no lançamento |
|---|---|---|
| Discovery/comandos/hooks no host instalado | Probe e missão real em App/CLI/IDE usados | Namespace/prompt aceito; C02/C06 permanecem bloqueados até prova |
| Quota estruturada não comprovada | Help/documentação da versão + consulta local | Consulta assistida com origem manual; aceitação explícita da limitação para C23, sem scraping |
| Isolamento de código candidato no Windows | Testar sandbox/ACL/processos/rede com ataques reais | Staging/revisão sem execução autônoma; isso não fecha D08/C15 por si só |
| CLI/Pipeline/Editor incompatíveis | Matriz de capabilities e piloto | UPM/batch complementar autorizado; lacuna obrigatória exige resolução antes de 1.0 |
| Release privada para atualização real | Preparar pacote/manifest e obter autorização de publicação aplicável | Dry-run e fixture validam mecanismo, não C04 real |
| Revisão de segurança/promoção | Diff concreto, testes independentes e revisão humana exigida | Continuar módulos independentes; não remover gate |
| Roslyn sem assemblies/defines completos | Export read-only de compilation context no piloto | Análise parcial marcada, sem alegar cobertura total |
| Uso concorrente e trabalho humano | CAS/fencing/journals + teste dirty scene/untracked | Recovery_required e preview; sem reset/clean/stash automático |
| Amostra insuficiente de desempenho | Avaliação controlada real e coleta estratificada | Sem ranking maduro; não bloqueia mecanismo completo nem exige anos de dados |

Escolhas técnicas propostas já resolvidas para execução: preservar stack; evento v2 compatível; migrações aditivas; operações/outbox; serviços por domínio; JSON schemas compartilhados; staging atual reutilizado; Forja engenharia separada da visual; CLI-first com fallback explícito; política central; avaliação antecipada; contexto determinístico; UI incremental. Ajustes futuros são permitidos por ADR se preservarem todos os requisitos e não ampliarem permissões.

### 14.2 Critério de completude do plano e do produto

Este plano cobre todos os 108 IDs funcionais (A10 + M11 + E12 + P12 + B12 + AC13 + G12 + O12 + UI14 = **108**), as 17 decisões e as 30 verificações. Cada ID possui fatia, módulos da fase, teste/aceite, dependências e vínculo de evidência. O contrato integral está incorporado para eliminar dependência desta conversa. Detalhes de sintaxe de APIs externas não comprovadas permanecem capacidades a descobrir, nunca comandos inventados.

O plano estar concluído não significa implementação ou validação concluídas. O executor precisa comprovar cada requisito no código/ambiente apropriado. Níveis I e II completos são obrigatórios; nível III não bloqueia o TCC. Instalação no projeto oficial, publicação e decisões criativas permanecem nos limites de autorização do contrato.

## 15. Contratos críticos consolidados da revisão 2

Esta seção contém detalhes executáveis integrados ao plano, não uma lista de sugestões opcionais. As alterações correlatas foram aplicadas às seções 5, 6 e 9. F01–F26 identificam o motivo das decisões; implementá-las nos IDs existentes, sem criar escopo de produto novo.

### 15.1 Autoridade, evidência e aceitação — F01/F02/F12/F23

Separar três objetos: **claim** (relato do agente), **receipt** (resultado capturado por executor confiável) e **acceptance** (decisão do gate para um critério). IDs de evidência são referências, não provas por si. `agentDefinitionId`, `reviewer`, `source` e `risk` nunca conferem privilégio. Risco efetivo é calculado pelo Core com política versionada.

- `/api/events` legado aceita apenas allowlist de relatos, mantém source=agent e não admite `checker.completed`, approval, accepted, installed, activated nem eventos de política. Criar uma função `appendTrustedReceipt` interna; não a exportar como MCP de escrita livre. Fila de hooks também tem allowlist observacional: rejeitar eventos de decisão mesmo se JSON parecer válido. Não depender apenas de validar formato.
- `recordTaskResult` pode declarar running/review/failed/cancel_requested. `validated` vem exclusivamente de `evaluateAcceptance`. Exigir leaseId + fencingEpoch + expectedRevision e lease ativo para resultado que avance tarefa; guardar relato tardio como `late_report` sem efeitos de validação. Release/cancel também verificam ownership.
- `evaluateAcceptance(ctx, {missionId,planVersion,taskId,criterionId,artifactRef,evidenceIds})`: buscar registros existentes, mesmo projeto, revisão Git/dirtyDigest, versões de artefatos/contratos/suite, resultado positivo, cobertura suficiente, executor admissível. Retornar `{accepted,reasonCodes,evidenceIds,gateVersion}`. Executar alteração de estado e evento em transação.
- Aprovação humana não se confunde com teste. O usuário pode aceitar uma limitação ou decisão criativa; não pode converter teste falho em pass. Waiver guarda requisito, escopo, motivo, alternativas e autor; requisito obrigatório D17 não pode desaparecer por API genérica de waiver.
- Evidência de UI ou agente sem captura independente tem confiança declarada. Hash comprova integridade de bytes, nonce vincula job, nenhum dos dois comprova resultado verdadeiro de uma ferramenta candidata. Checker controlado pelo candidato não aprova o próprio candidato.
- Replay histórico não reescreve eventos v1. Projeção v2 marca validações antigas sem procedência verificável como legacy_unverified. Dashboard legado pode preservar histórico, mas não alimenta promoção nova.

**T-F01:** reproduzir evento agent checker.completed via função, HTTP e fila; deve falhar no ingress e jamais aumentar validação. **T-F02:** lease expirado/omitido/fencing anterior, reviewer inventado, evidence inexistente e hash de outra versão não validam. **T-F12:** JSON nested inválido em HTTP/MCP/importação; todas as rotas retornam mesmo código. **T-F23:** nova revisão não apaga critério falho; remoção exige diff e decisão específica, resultados permanecem auditáveis.

### 15.2 Fronteiras reais de execução — F03/F04

Modelo de ameaça: candidato de tool, artefato de pesquisa/repositório e subagente restrito podem ser maliciosos. Sistema operacional, instalação aprovada do Core e criador são raízes de confiança. Administrador local comprometido está fora da garantia; não alegar proteção contra ele. Um Antigravity com terminal irrestrito no mesmo usuário do Core pode contornar arquivos/tokens: nesta configuração a proteção é cooperativa, não isolamento forte.

Dois perfis de implantação, exibidos em diagnóstico:

1. **managed:** Core/policy/evaluator/credenciais/casos reservados fora do alcance gravável/legível dos executores candidatos; subagentes de trabalho com permissões mínimas do host, todos os efeitos privilegiados pelo broker Core. Provar restrições do host contra leitura do data dir e contra edição de Core/gates. Se host não impõe isso, negar alegação de managed e limitar autonomia sensível.
2. **cooperative:** terminal do host pode acessar tudo que o usuário pode. Rotas ainda impõem política, ferramentas candidatas continuam isoladas; porém revisão independente de mudanças de autoridade é humana e bloqueios são explicitados. Este perfil não satisfaz sozinho a prova de impossibilidade de autoelevação para atores com terminal livre. BL01 exige configurar managed para o ator sob teste ou aceitar explicitamente limite de ameaça; não considerar lease uma sandbox.

Escolha técnica inicial para **código arbitrário da Forja**: executor em VM/sandbox descartável, usando recursos locais existentes. Windows: verificar disponibilidade de Windows Sandbox/Hyper-V na edição instalada; rede e clipboard desativados, inputs mínimos mapeados read-only, output em pasta descartável exclusiva sem segredos e sem links; host valida saída como dados antes de publicar. Ubuntu: container rootless com imagem pinada já aprovada, rede none, rootfs read-only, capabilities drop, no-new-privileges, sem socket do engine montado, limites de CPU/memória/PIDs e volumes mínimos. Sem runtime disponível, escolher VM local equivalente aprovada; não baixar/instalar dependência privilegiada silenciosamente. São alternativas determinísticas locais, não executores de IA adicionais.

Ferramentas simples podem usar **runner declarativo** do Core (operações de inspeção predefinidas), sem executar JavaScript/C# fornecido pelo agente. Isso adianta automações, mas não substitui a Forja completa exigida por D08. Código que precisa operar Editor real deve ser promovido após isolamento/testes e executado em piloto/cópia autorizada; ainda é código com efeitos de Editor, nunca read-only por nome.

`SandboxAdapter` proposto em `packages/tool-forge/isolation/`: `probe()`, `prepare(inputManifest)`, `run(artifactDigest, limits)`, `collect(jobId)`, `destroy(jobId,expectedOwner)`. Provider valida profileHash/allowlist; nega network requests de candidato por padrão. Core não passa tokens de aprovação, GitHub, host ou caminhos globais. Output rejeita symlink, archive traversal, arquivos executáveis inesperados e payload acima do limite; path de saída não vira comando.

**BL01 / T-F03/F04:** teste local Windows e Ubuntu de leitura de segredo-canário, escrita em Core/casos reservados, exfiltração de rede, spawn ilimitado, processo órfão, symlink e output malformado. Aceite: operações negadas e nenhum canário exposto; timeouts/cancel só encerram processos próprios. Aprovação de implementação não inclui instalar virtualização ou mudar permissões do usuário sem a decisão específica necessária. Enquanto bloqueado, avançar missões/contexto/UI, sem declarar D08 concluída.

### 15.3 Modelo canônico, concorrência e transporte — F05/F08/F20

O Core é monólito modular e único escritor de estado de domínio. DB mantém eventos de domínio e projeções materializadas na mesma transação; projeções não aceitam writes fora de command handlers. Artefatos de projeto têm conteúdo canônico em versão imutável no object store; arquivo materializado é uma representação editável pelo usuário que, se divergir, é importada como candidata com baseHash, nunca destruída por rebuild.

`ScopeRef={kind:global|technology|project|mission,id}`; global e technology usam IDs de namespace, não projeto vazio. `EntityRef={scopeId,kind,entityId,version}`; hash é parte da versão, não identidade. Nunca ligar entidades por nome. Propostas de schema finais estão na seção 6.

`executeCommand(ctx, command, expectedRevision, idempotencyKey)`:
1. Validar schema, autenticar, autorizar, verificar maintenance epoch e baseline fora da transação; nenhuma chamada de rede durante lock SQLite.
2. `BEGIN IMMEDIATE`; reler revision/policy/budget/lease; verificar chave composta `(principalId,scopeId,commandKind,key)` e requestDigest canônico.
3. Aplicar transição pura; append evento; atualizar projeção/revision; reservar orçamento/paths; outbox somente se houver efeito externo; COMMIT.
4. Worker faz CAS pending→running com fencing; antes de cada efeito verifica token/cancel/epoch. Persiste intent com hashes e staging fsync quando suportado; executa; captura receipt; finaliza via novo command. SSE após commit.
5. Se crash entre efeito e receipt, reconciliar target por preHash/postHash/manifest. Se nenhum corresponde, unknown_effect/recovery_required. Nunca repetir cegamente tool não idempotente nem alegar exactly-once de processo externo.

Para files: object store `artifacts/sha256/<hash>` com bytes imutáveis; journal vincula intended writes e snapshots. Publicação multi-arquivo usa staging, lock por projeto, verificação preHash e renames controlados; evento de conclusão só após verificação postHash. Falha parcial recupera apenas paths ainda com hash da operação; divergiu → preservar e pedir decisão. fsync/rename em mesmo volume quando possível; erro Windows sharing violation deixa operação recuperável, não remove original.

Callbacks, leases e replanejamento usam epochs; worker expirado não integra. Timestamp do cliente não ordena estado; cursor servidor ordena eventos. Sequência do host preservada como metadado. Eventos fora de ordem de início/fim ficam órfãos reconciliáveis, não inventam duração negativa. Hook Stop usa `(conversationId,executionNum,hookKind)` quando fornecido; invocação `(conversationId,invocationNum,eventKind)`; se identidade suficiente faltar, usar receiptId próprio e registrar dedup coverage limitada, sem colapsar eventos diferentes pela ausência de toolId.

MCP passa a fachada sem escrita direta em `report_incident` e `registrar_revisao_sistema`; encaminha serviços autorizados do Core. Substituir validação superficial de required/unknown keys por validator comum com tipos nested, limites, enum e números finitos. Importações usam os mesmos schemas. Erros estruturados novos são traduzidos para a UI antiga, evitando `[object Object]`. Operação longa retorna operationId antes do timeout 10s atual do MCP; polling/cancel explícitos.

**T-F05/08/20:** duas conexões disputando revision/key/reserva, crash em cada fronteira, replay duas vezes, reordered hooks, retry com JSON em ordem diferente (mesmo digest), mesmo key com payload diferente (409), ausência de IDs, MCP legado e novo juntos. Não manter DB lock durante Unity.


#### Complemento físico de eventos e single-writer

Migração 7 acrescenta `scope_id` ao armazenamento e permite `project` NULL somente para evento global/tecnológico, por rebuild transacional da tabela events se necessário no SQLite. Preservar cursor, event_id, body e sqlite_sequence máximo; reconstruir índices; backfill scope de cada projeto. `project` continua obrigatório para eventos de projeto e FK após reconciliar registros históricos/configs. Registro de projeto descoberto em eventos mas sem config recebe estado unbound, sem acesso filesystem. Store novo filtra `project IS NOT NULL` em APIs legadas; eventos globais só por API de scope autorizada, nunca enviados ao stream de projeto por conveniência. Rebuild deve passar replay e contagem/hash dos eventos v1. Core anterior é impedido de abrir schema novo pelo check existente; Companion anterior funciona pelo adaptador HTTP v1 permitido.

`acquireServiceLock` atual escreve sem aquisição exclusiva e usa PID como evidência de vida. Substituir por criação exclusiva mais bootId/nonce/start-time/fingerprint de processo e verificação de ownership no release. PID reutilizado ou arquivo truncado é estado ambíguo; não matar processo nem remover lock automaticamente. Testar dois serviços com mesmo dataDir/portas diferentes, PID reaproveitado, crash antes/depois de lock e release tardio. Lock de serviço não substitui transações SQLite nem CAS. Correção F27 em A04/A09; **T-F27** obrigatório.

Fontes de implementação do isolamento, consultadas: [Windows Sandbox configuração](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file), [Docker rootless](https://docs.docker.com/engine/security/rootless/). Mappings de output graváveis permanecem superfície de ataque: não montar qualquer diretório sensível nem executar arquivos de saída no host. Limites de recursos só são alegados se efetivamente aplicados; se cgroups/virtualização indisponíveis, registrar limitação e bloquear perfil que os exige. Segurança de container não elimina risco de kernel; usar VM se modelo de ameaça exigir barreira mais forte.

### 15.4 Upgrade e recuperação de toda a biblioteca — F06/F07/F09

O backup atual por `VACUUM INTO` é bom para cada DB isolado; não produz snapshot coerente entre DB, projetos e fila. `projects-metadata.json` não reinstala configurações nem credenciais e contém paths privados. Inventariar todos os writers: HTTP, outbox, fila de hooks, MCP que hoje grava direto, Fundação/Academia, indexer/watchers, scripts de manutenção e usuário externo.

Protocolo **maintenance epoch**: scheduler impede novas operações; drena jobs ou pausa em checkpoint; freezes dos writers Core; fila observacional pode continuar apenas em spool separado com envelope de versão e sequência. Fixar cursors de corte. Verificar hashes de arquivos do projeto antes/depois de capturar; mudança externa aborta snapshot ou marca projeto omitido, sem chamar backup completo. Não impedir uso humano por lock fictício.

Manifesto backup v2: app/core/companion/UPM/schema versions, DB snapshots e integrity, cursorCut, operation journals, artifacts/staging/eval suites, índices classificados, roots/project aliases, config não secreta, exclusions e hashes/tamanhos. Credenciais ficam fora do pacote exportável; backup local protegido pode ter processo separado autorizado, ou regenerar tokens/rebind após restore. Nunca copiar token para release/relatório. Preservar scripts de backup/restore v1 como compat readers.

Startup de versão nova tem modo `maintenance_boot`: abrir/migrar cópia de DB, verificar schemas/replay/artefatos, sem drenar spool nem aceitar mutações de usuário. Healthcheck confere DB real, versões, counts e integrity; só após commit de activationEpoch libera escrita. Até esta liberação, rollback pode reativar snapshot antigo. Depois dela, rollback não restaura snapshot cegamente: preservar DB atual/delta e fazer forward-repair ou decisão humana de restore. Worker antigo não deve importar restore da versão em troca para interpretar schema futuro; recovery runner estável valida manifest e faz troca física de snapshots compatíveis sem abrir DB futuro com runtime antigo.

Journals não são apagados em finally antes de comprovar recovery; guardar snapshots e estado em diretório durável. Erro/cancel durante restauração não remove a única cópia íntegra. Backup com schema futuro bloqueia restore pelo CLI antigo; mensagem orienta recovery compatível. `knowledge.sqlite` só pode ser descartado depois de inventário provar que cada tabela é derivada; tabela desconhecida preservada. Replay e cache invalidation têm versionamento próprio.

**T-F06/07/09:** atualização schema6→novo, crash após migração antes de activation e após nova escrita; fila chegando durante update; restore com schema futuro, disco cheio, ACL/sharing lock, arquivo humano editado durante snapshot; fresh machine sem token. Igualdade de IDs/hashes e ausência de perda são aceite, não apenas serviço iniciar.

### 15.5 Missões, decisões e compatibilidade — F10/F11

Retomada usa missionId, planVersion e scopes; sessionId/runId são execuções, não identidade da missão. Alias legado `(projectId,sessionId,runId)` imutável pode ser ligado por comando explícito a missão. Pergunta legada mantém session/run originais como origem, mas decisão nova é endereçada por `(missionId,planVersion,questionId,revision)`. `list_answers` legado só entrega à sessão antiga; `list_mission_answers` novo entrega respostas válidas à nova binding e ACK único. Não reescrever eventos legados.

Uma sessão pode ter N vínculos históricos, mas no máximo uma missão principal ativa por contexto de trabalho; conflito de binding exige seleção. Missão pai/filho no mesmo projeto, sem ciclo; worktree separada só quando necessário. Missão suspensa com job externo running não permite update: estado da operação, não apenas estado de missão, determina quiescência. Mudança humana dirtyDigest invalida evidências de paths afetados; não invalidar arbitrariamente tudo.

Handshake: Core anuncia `apiVersions,eventReadVersions,eventWriteVersions,minCompanion,features,schemaVersion,maintenanceEpoch`; Companion anuncia versão e parsers. Novo Core lê v1/v2 e aceita ingress v1 permitido; Companion velho não recebe recursos v2 que não entende. Core velho recusa plugin novo incompatível com diagnóstico e rollback de plugin. Versionamento UPM é separado e capabilities negociadas; não elevar package Unity para versão do produto sem mudança. Pacote/manifest guarda matriz de combinações suportadas, testada em CI/piloto.

**T-F10:** pergunta emitida no chat A respondida após retomada B, ACK duplicado, plano revisto antes da resposta, resposta tardia, alias em outro projeto, Core novo/plugin velho. **T-F11:** scheduler de implementação deve validar DAG de dependências da seção 16 sem usar sequência de versões como dependência automática.

### 15.6 Aprendizado que agrega valor — F13/F14/F15/F22/F23

A experiência primeira é capturada em M08/B01 mínimo desde primeira missão: objetivo/resultado/causa alegada/evidência/erro/reprodução, sem raciocínio privado. O classificador propõe destinos por referência à mesma experiência, não duplica texto em todos os magos. Evidência de fonte Git/código permanece factual; inferência só vira fato após teste/revisão compatível. Confiança numérica opcional não substitui admissibilidade.

**Contrato de avaliação antes do candidato:** `EvaluationSpec{id,caseSetHash,holdoutSetRef,baselineRef,candidateRef,objectiveMetric,targetDelta,criticalCriteria,allowedRegressions,modelPolicy,environmentDigest,repeatPolicy,maxTrials,budget,decisionRule}`. Proposta inicial: para correção de erro, caso falha em baseline e passa candidato, demais críticos passam; para desempenho, ganho medido repetível sob mesmo ambiente sem regressão crítica; para concisão/contexto, bytes/itens diminuem mantendo contratos e respostas esperadas. Meta é fixada antes do trial, não depois de ver resultados. Nenhum ganho observado → inconclusivo/rejeitar promoção por “melhoria”; correção normativa necessária pode promover por objetivo funcional explícito.

Reservados ficam fora do contexto do candidato e de resumos de falhas detalhados; após exposição viram treino e novo holdout é requerido. Registrar todas as tentativas para evitar escolher melhor caso e esconder falhas. Múltiplas candidatas consomem orçamento de experimentação; relatório registra seleção e limitações. Usar ordem alternada/randomizada registrada quando comparar com/sem MagicArchive para reduzir viés de aprendizagem; ambiente e modelo fixos quando possível. Sem versão observada do modelo, registrar comparabilidade limitada, não inventar.

Promoção passa para canário em missão/piloto isolado antes de active geral. Política inicial limita a uma promoção ativa por entidade por janela de avaliação e mantém a última versão confiável pinada; limite configurável sem aumentar permissão. Gatilhos de regressão: critério crítico falho, violação de escopo, false positive grave ou feedback explícito; quarentena automática. Grafo `derivedFrom/dependsOn` permite invalidar context packs e suspender novas promoções descendentes. Artefato global revogado não apaga personalização de outro projeto: notificar/impedir nova seleção da base afetada e propor revisão local.

Magos: criar somente quando há competência não coberta por entidade existente ou skill suficiente; justificar com tarefas reais ou lacuna confirmada, não quantidade desejada. Fusão/divisão tem matriz responsabilidade→sucessor sem órfãos, teste de routing e aliases. Aposentadoria remove seleção padrão, mantém histórico. Não promover grau por contagem de tarefas; por competências aceitas e diversidade explicitada, com avaliação fora do treino.

Preferências privadas ficam em payload separado do log imutável. Eventos guardam ID/revision/kind e motivo redigido, não texto que deveria ser removível. Remover apaga payload e índices atuais; backups históricos expiram por política divulgada e não restauram payload tombstoned sem solicitação explícita. Inferência nunca vira regra por simples repetição; contradição relevante vai ao Conselho. Sem dados pessoais irrelevantes.

Telemetria: `reportedTokens` distinto de `observedTokens`, source/channel/evidence obrigatórios; números autodeclarados não entram em métricas independentes. Intervals de espera se unem por run antes de subtrair, nunca somar duas perguntas simultâneas e clamping ocultar erro. Duração de wall time de missões paralelas difere de soma de worker time. Não imputar quota de conta ao projeto. Consentimento legado desconhecido pausa novas métricas opcionais; eventos operacionais mínimos continuam necessários e documentados.

**T-F13/14/15/22:** candidata sem ganho não promove; treino vazado invalida holdout; dados privados não cruzam projetos/lineage; revogação invalida derivados; exclusão de preferência não reaparece no replay; perguntas sobrepostas mantêm duração correta; tokens relatados não entram em ranking observado.

### 15.7 Cobertura Unity e efeitos reais — F16/F17/F18

Resultado de checker inclui `discoveredCount,examinedCount,excluded[{reason,count}],truncated,unresolved,scopeDigest`. Se não se conhece total, discoveredCount=null com reason; nunca supor total=examined. `passed` descreve itens examinados; gate de cobertura total bloqueia se truncated/unresolved relevantes. Limites de 5000 arquivos/oversize do runner atual devem retornar cobertura explícita e paginação/continuação, não fim silencioso.

Mapear CLI descoberto a operações compile, test_editmode, test_playmode, inspect, capture, profile. `RunSelectedTests` atual passa a ser identificado como compile-only, mantendo alias de compatibilidade com warning; implementação de testes deve acionar CLI `test` quando suportado, ou TestRunner API oficial com callbacks e XML real. Verificar quantidade esperada de testes >0, modo, hash do projeto e falha conhecida. XML velho/zero testes não é aprovação. Flags exatas vêm do help/manifest da instalação.

Inspeção de cenas fechadas chama OpenScene e pode acionar callbacks mesmo sem save. Rotular `editorSideEffects=true`; executar em cópia ou mediante permissão específica, sem alterar cena ativa humana/estado Play Mode. Verificar TODAS as cenas carregadas e prefab stage, não só active scene. Salvar scene não faz parte de inspeção. Import/compile também executa código Editor do projeto: projeto desconhecido tem risco de código, não só dados.

Captura/profiler têm capability e teste próprios com ambiente gráfico. Sem suporte nativo, extensão UPM em piloto implementa coleta; recurso obrigatório P06 não vira botão desativado permanentemente sem decisão explícita. Roslyn não é compilação Unity; símbolo sem assembly/define fica unresolved. Metas GUID dependem também de Packages/asmdefs; cobertura incompleta é limitação, não erro conclusivo de asset.

**T-F16/17/18:** >5000 metas com duplicata após limite, oversize, coleção vazia herdada, homônimos, XML velho/zero, erro C# real, EditMode/PlayMode falhando, cena secundária suja e script ExecuteAlways com canário no piloto. Nunca rodar canário em Fragmentos oficial.

### 15.8 Capabilities verificáveis do host — F19/F20

Classificação mantém eixos independentes: `documentationStatus=confirmed|unknown|unsupported`, `localStatus=not_tested|verified|failed`, `versionDependency`, `configDependency`, `evidence`. Não colapsar documentação em teste. Nenhuma capacidade de Antigravity/Unity foi confirmada por execução local nesta auditoria.

| Capacidade | Documento primário consultado | Situação e prova necessária |
|---|---|---|
| Skill invocável por slash | https://antigravity.google/docs/marketplace/ e /skills/ | Confirmada documentalmente; nome `/mission` depende discovery/colisão; ensaio BL02 |
| Companion/hook Pre/PostInvocation | https://antigravity.google/docs/hooks/ | Documentados invocationNum/modelName; não fornecem promessa de tokens. Sanitizar campos permitidos, não transcript/lastUserInput |
| Subagentes/paralelismo | https://antigravity.google/docs/subagents/ | Documentados invoke_subagent, workspace e tiers; modelo exato e permissões dependem variante. Delegação real BL02; fallback sequencial honesto |
| Escolha de modelo principal | mesma fonte e configurações do host | Controle do usuário; nenhum comando Core de troca silenciosa |
| Quota | https://antigravity.google/docs/cli/commands/usage/ | TUI documentada por grupo; headless JSON desconhecido. BL03 exige consulta real/fallback aceito |
| Atualização plugin | https://antigravity.google/docs/marketplace/ | Distribuição/instalação documentadas; atualização local exata depende variante/help e mecanismo instalado; não supor reload automático |
| Dashboard→chat existente | Nenhum contrato de dispatch autenticado provado nesta auditoria | Desconhecido; implementar prepared prompt + binding/ack. Nenhuma URI presumida |
| Unity CLI/Pipeline | https://docs.unity.com/en-us/unity-cli/reference/editor-project-commands | `test`, `recompile`, `commands`, `list` e Pipeline documentados; fixtures e probe BL04 |
| Unity JSON | https://docs.unity.com/en-us/unity-cli/reference/output-formats | Envelope documentado; capturar fixture da versão instalada |
| Capture/profiler | Capacidade concreta não provada nesta auditoria | Dependente de Editor/Pipeline/comando descoberto; teste local ou UPM complementar; não chamar não suportado sem probe |

**T-F19:** executar probes suportados em host real e guardar variante/versão/fixture redigida; emitir relatório de capacidades com documentação e teste em campos separados; rejeitar comandos desconhecidos, e manter quota automática unknown se só TUI for comprovada.

As sínteses acima descrevem capacidade, não garantem sintaxe exata em toda versão. Não instalar SDK externo de inferência para obter uma API conveniente. Não usar comandos /quota em modo headless até confirmar que não viram prompt de IA com consumo. Não iniciar sessões de pesquisa em background fora de mecanismo suportado/autorizado.

### 15.9 Sustentabilidade e UX — F24/F25/F26

Manter monólito modular, único processo de controle; worker separado só para jobs/código isolado/atualização que precisa sobreviver ao shutdown. Diretórios de pacote são boundaries de código, não serviços implantáveis. Sem event bus externo, ORM, vector DB ou novo framework obrigatório. Schemas comuns evitam tipos distintos por transporte; tabelas existem apenas para integridade/consulta/CAS.

SSE usa cursor monotônico e janela limitada de dedup; se cursor anterior à retenção, retornar `RESYNC_REQUIRED` e snapshot com cursor consistente. Replay fixa cursor e versão de projeção/layout. Watcher é hint: reconciliação sob demanda + delta Git + detecção de novos diretórios e rename é fonte de correção. Context cache indexado por baseline+dirtyDigest+policy+artifact versions; após revogação/edição, invalidar seletivamente.

UI nunca deriva “trabalhando” de heartbeat/completion isolado; fonte observada e recência visíveis. Browser E2E cobre scripts/instruções maliciosas no texto de fonte, não renderizar HTML sem sanitização; sem links autoexecutáveis. Estado da operação é separado de sucesso e descoberta do host.

T-F25: 100k eventos sem crescimento ilimitado de set de cursores; desconexão/retenção/reload; pasta `.agents` criada após startup; rename/deletion; projeto trocado durante request. T-F26: relatório diferencia resultados reais, mocks, fonte e SHA; nenhuma afirmação de host validado a partir de CI.

## 16. Fichas executáveis e rastreabilidade integral

### Matriz de execução

Base `4446df18c833afd8dbe9251663dbe8982e3f8dca`. Matriz normativa de execução, não relatório de conclusão. As 108 linhas preservam todos os IDs originais. Perfis abaixo especificam arquivos/interfaces/migração/rollback; cada linha especializa objetivo, dependências e aceite.

## Perfis de implementação e rollback

Cada ficha usa o perfil da família abaixo, além de sua dependência específica. T-<ID>-P/N é o nome estável do caso positivo/negativo a criar nos arquivos listados, não alegação de teste existente. Testes T-Fxx adicionais da §15 são obrigatórios para os IDs afetados. Implementação de produto permanece TODO.

### Perfil A

Existentes a reaproveitar/alterar: `apps/local-service/store.mjs; migrations.mjs; server.mjs; scripts/backup.mjs; restore.mjs; auto-update.mjs`. Novos propostos (criar apenas os usados pela tarefa): `apps/local-service/services/policy.mjs; operations.mjs; evidence.mjs; packages/sanctuary/; scripts/recover.mjs`. Migração: 7/9. Interfaces/schemas: events,operations,policy,checkpoints. Arquivos de teste: `tests/policy.test.mjs; recovery.test.mjs; migrations-backup-release.test.mjs`. Execução: repo + Windows para A01–A05/A10.

### Perfil M

Existentes a reaproveitar/alterar: `packages/domain/index.mjs; lifecycle.mjs; packages/mcp-server/index.mjs; plugins/antigravity/scripts/observe.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/domain/missions.mjs; apps/local-service/services/missions.mjs; packages/adapter-antigravity/capabilities.mjs`. Migração: 8/11. Interfaces/schemas: missions,bindings,plans,questions,capabilities. Arquivos de teste: `tests/missions.test.mjs; companion-capabilities.test.mjs; communication.test.mjs`. Execução: repo + host real para discovery/comandos/correlação.

### Perfil E

Existentes a reaproveitar/alterar: `packages/project-kit/foundation/ritual.mjs; evidence-engine.mjs; regeneration.mjs; learning-continuity.mjs; knowledge.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/project-kit/context/impact.mjs; select.mjs; manifest.mjs; foundation/providers.mjs`. Migração: 9 + índice versionado. Interfaces/schemas: context packs,contracts,artifacts. Arquivos de teste: `tests/context-impact.test.mjs; foundation-continuity-v1.test.mjs; v082-learning.test.mjs`. Execução: repo; host para entidades usadas.

### Perfil P

Existentes a reaproveitar/alterar: `packages/project-kit/checkers/runner.mjs; registry.mjs; unity-bridge.mjs; integrations/unity/com.taverna.magicarchive.editor/Editor/`. Novos propostos (criar apenas os usados pela tarefa): `packages/portal-unity/; packages/tool-forge/; integrations/roslyn/MagicArchive.Semantics/`. Migração: 9/10. Interfaces/schemas: UnityOperation,ToolManifest,receipt,coverage. Arquivos de teste: `tests/unity-cli.test.mjs; tool-forge-security.test.mjs; unity-integration.test.mjs`. Execução: repo + Windows sandbox/Unity/CLI real.

### Perfil B

Existentes a reaproveitar/alterar: `packages/project-kit/academy/staging.mjs; foundation/learning-continuity.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/project-kit/academy/curation.mjs; genealogy.mjs; promotion.mjs`. Migração: 9/10/12 lineage. Interfaces/schemas: ArtifactVersion,EvaluationSpec,promotion. Arquivos de teste: `tests/learning-evolution.test.mjs; genealogy.test.mjs; academy-evolution.test.mjs`. Execução: repo + host para ciclo aprendido real.

### Perfil AC

Existentes a reaproveitar/alterar: `scripts/compare-evals.mjs; packages/project-kit/metrics/index.mjs; academy/staging.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/project-kit/academy/evaluations.mjs; packages/observatory/`. Migração: 10/11. Interfaces/schemas: EvaluationSpec,trials,usage,budget. Arquivos de teste: `tests/evaluation-protocol.test.mjs; observatory.test.mjs; budget.test.mjs`. Execução: repo + host para avaliações reais/usage.

### Perfil G

Existentes a reaproveitar/alterar: `packages/project-kit/knowledge.mjs; packages/mcp-server/index.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/global-library/; packages/creator-codex/index.mjs; packages/scriptorium/index.mjs`. Migração: 12. Interfaces/schemas: EntityRef,preferences,research,promotion. Arquivos de teste: `tests/global-library.test.mjs; creator-codex.test.mjs; scriptorium.test.mjs`. Execução: repo + host para pesquisa/uso em dois projetos.

### Perfil O

Existentes a reaproveitar/alterar: `packages/project-kit/delegation/index.mjs; packages/domain/lifecycle.mjs`. Novos propostos (criar apenas os usados pela tarefa): `packages/project-kit/delegation/strategy.mjs; worktrees.mjs; integration.mjs`. Migração: 8/9 operations epochs. Interfaces/schemas: task DAG,lease,acceptance,integration. Arquivos de teste: `tests/orchestration-dag.test.mjs; worktree-recovery.test.mjs; experiments.test.mjs`. Execução: repo + host para invocação real; sequencial suportado.

### Perfil UI

Existentes a reaproveitar/alterar: `apps/dashboard/src/App.tsx; api.ts; types.ts; components/; world/`. Novos propostos (criar apenas os usados pela tarefa): `apps/dashboard/src/components/*Panel.tsx conforme §9; tests/ui/`. Migração: sem nova fonte de domínio. Interfaces/schemas: HTTP v1,SSE,snapshot,operation receipt. Arquivos de teste: `tests/ui/*.spec.ts; dashboard-world.test.mjs; procedural-world.test.mjs`. Execução: repo/browser; host+Unity para ciclo integrado.

- **R-A:** Voltar binário/config somente antes de activationEpoch ou sem writes posteriores; preservar DB/delta e journal; depois usar forward-repair/restore explícito. Nunca reset do projeto.
- **R-M:** Reverter handler/feature nova mantendo leitor v1/v2 e dados; suspender missão, preservar plans/bindings/answers; schema aditivo não sofre DROP.
- **R-E:** Reativar índice anterior ou reconstruir somente derivado; materialização anterior por hash/CAS; conteúdo humano divergente preservado.
- **R-P:** Cancelar job próprio; remover versão do routing, manter recibo; revert UPM somente em piloto e baseline esperado; nunca fechar Editor humano.
- **R-B:** Quarentenar candidata, reativar última versão confiável por EntityRef/hash; manter lineage e avaliações; não desfazer arquivo editado externamente.
- **R-AC:** Cancelar trials, liberar reserva e manter resultados; fixar baseline anterior; suite alterada é versão nova, não substitui prova reservada.
- **R-G:** Revogar versão generalizada e invalidar dependentes; preservar adaptação local; excluir payload privado pelo fluxo de retenção, não restaurar dado removido.
- **R-O:** Suspender workflow e expirar ownership; preservar worktrees sujas/diffs; desfazer só integração própria validada, sem reset/stash/clean humano.
- **R-UI:** Reverter bundle/feature preservando API compatível e dados; fallback DOM operável; cancelar subscriptions sem remover histórico.

## Fichas por requisito

| ID | Decisões | Dependências de implementação | Objetivo / estratégia concreta | Testes T-ID-P/N e aceite objetivo | Provas | Perfil / rollback | Estado |
|---|---|---|---|---|---|---|---|
| A01 | D02,D11,D13,D17 | F00 | Manifesto de release com versões Core/Companion/UPM, canais, procedência e checklist de autorização em build-release/CI | **T-A01-P/N:** Pacote correspondente ao SHA e manifest; tag divergente rejeitada; dry-run não publica; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A02 | D02,D11,D13,D17 | A01,A05 | Instaladores preservam configs, instalam Companion uma vez e registram descoberta por host | **T-A02-P/N:** Windows limpo + reinstalação preserva dados; ausência de host é not_executed, não sucesso; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A03 | D02,D11,D13,D17 | A01,A04,A07,A09 | UpdateCenter → check/download/stage/worker/restart/health/reload | **T-A03-P/N:** Atualização real autorizada via release privada; credencial ausente e checksum incorreto falham antes de troca; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A04 | D02,D11,D13,D17 | A06,A07 | Recovery offline, lock com identidade de processo, journal monotônico | **T-A04-P/N:** Interromper em cada fronteira; lock órfão recuperável sem matar serviço alheio; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A05 | D02,D11,D13,D17 | F00 | Diagnóstico Node/Git/host/CLI/UPM e permissões com estados verified/documented/unknown | **T-A05-P/N:** Binário ausente, versão incompatível e help parcial aparecem separadamente; sem inferência durante probe; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A06 | D02,D11,D13,D17 | F00 | Envelope v2, evidence store, operações/outbox e IDs persistentes | **T-A06-P/N:** Retry idêntico deduplica; mesma chave com corpo diferente falha; evento+projeção atômicos; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A07 | D02,D11,D13,D17 | A06,A08 | Migrações 7+, inventário de tabelas ad hoc, backup e compatibilidade | **T-A07-P/N:** Upgrade de schema6 com archives e sem archives; rerun e crash; comparação hash/contagem; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A08 | D02,D11,D13,D17 | F00,A06 | Centralizar scope e paths nas rotas novas e existentes sensíveis | **T-A08-P/N:** Token A não lê/escreve B; traversal, symlink/junction e prefixo semelhante negados; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A09 | D02,D11,D13,D17 | A06,A08 | Política, approvals, checkpoints, quarentena e rollback seletivo | **T-A09-P/N:** Agente não aprova instalação; hash alterado por humano impede restore; R1 autorizado não pergunta novamente; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| A10 | D02,D11,D13,D17 | A03,A04,A07 | Fixtures representativas de instalação antiga, personalizações e falha | **T-A10-P/N:** Arquivo desconhecido, skill customizada e evento pendente sobrevivem upgrade/rollback; segredo não sai em relatório; autorização/CAS/restart quando houver mutação | C01,C02,C04,C26,C27,C28 | A / R-A | TODO |
| M01 | D01,D02,D03,D04,D11,D14,D17 | A05,A08 | Manifesto/capabilities por App/CLI/IDE, instalação e discovery | **T-M01-P/N:** Host lista skill/plugin/MCP; arquivo presente sem discovery permanece materialized; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M02 | D01,D02,D03,D04,D11,D14,D17 | M01,M03,M06 | Skill mission prepara objetivo/escopo/baseline/contratos e create_mission | **T-M02-P/N:** `/mission` real ou fallback aceito; pergunta trivial não obriga criar missão; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M03 | D01,D02,D03,D04,D11,D14,D17 | A06,A07,A08 | Mission store e aliases legados independentes da sessão | **T-M03-P/N:** Dois chats retomam mesmo ID sem duplicar; duas missões num chat exigem vínculo explícito; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M04 | D01,D02,D03,D04,D11,D14,D17 | M02,M03 | Continuação com binding explícito e revisão de plano | **T-M04-P/N:** Mesmo escopo continua; ambiguidade não correlaciona automaticamente; eventos sem ID continuam unattributed; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M05 | D01,D02,D03,D04,D11,D14,D17 | M03,M04,M06 | Branch/resume com parentId e detecção de baseline alterado | **T-M05-P/N:** Filho tem escopo próprio; parent de outro projeto negado; restart retoma contratos/pendências; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M06 | D01,D02,D03,D04,D11,D14,D17 | M03,A09 | Plano imutável, DAG, pesos e critérios tipados | **T-M06-P/N:** Ciclo/peso inválido/revisão antiga recusados; critério falho não pode sumir sem revisão rastreável; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M07 | D01,D02,D03,D04,D11,D14,D17 | A09,M06 | Risco computado e autorização por operação | **T-M07-P/N:** Client low-risk não autoriza efeito R3; consulta bloqueia apenas dependentes; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M08 | D01,D02,D03,D04,D11,D14,D17 | A06,A08,M03 | Hooks de invocação/modelo e evento de aprendizado por checkpoint | **T-M08-P/N:** Payload real redigido; modelo ausente fica null; agent_reported não vira host_observed; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M09 | D01,D02,D03,D04,D11,D14,D17 | A06,A08 | Observação passiva barata via fila e replay | **T-M09-P/N:** Hook sem serviço não trava tarefa; atividade ambiental/heartbeat não cria execução; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M10 | D01,D02,D03,D04,D11,D14,D17 | M03,M06,M07 | Card estruturado com opções/recomendação/notas, versão e ack | **T-M10-P/N:** Resposta antiga rejeitada após replan; ack duplicado idempotente; agente não responde como usuário; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| M11 | D01,D02,D03,D04,D11,D14,D17 | M01,A03 | Handshake versões e atualização do Companion separada | **T-M11-P/N:** Core novo/Companion antigo degrada claramente; restart de sessão requerido não é ocultado; autorização/CAS/restart quando houver mutação | C06,C07,C08,C22,C29 | M / R-M | TODO |
| E01 | D11,D15,D17 | A06,A08 | Inventário incremental por hash/tecnologia, cobertura e limites | **T-E01-P/N:** Fundar Unity, JS/TS e genérico sem documento; exclusões explícitas e scan interrompido retomável; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E02 | D11,D15,D17 | E01 | Git archaeology read-only com profundidade/path/tempo limitados | **T-E02-P/N:** Commit/fonte preservados; sem Git ou histórico truncado vira lacuna; conteúdo de commit não vira instrução; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E03 | D11,D15,D17 | E01 | Grafo de símbolos/sistemas/assets com origem e resolução | **T-E03-P/N:** Relações ambíguas separadas de confirmadas; namespaces homônimos e herança cobertos; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E04 | D11,D15,D17 | E03 | Registro de lacunas e fila de investigação priorizada | **T-E04-P/N:** Não encontrado não significa inexistente; cobertura parcial visível no mapa e no contexto; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E05 | D11,D15,D17 | E03,E04 | Compositor gera competências, gatilhos, exclusões, exemplos e aceite específicos | **T-E05-P/N:** Gates recusam boilerplate/refs inexistentes; skill suficiente evita mago redundante; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E06 | D11,D15,D17 | E03,M06 | Oráculo calcula fecho transitivo e riscos por diff/baseline | **T-E06-P/N:** Mudança em base afeta derivados; assets compartilhados disparam risco; baseline novo invalida análise; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E07 | D11,D15,D17 | E06,M06 | Tear seleciona fontes com ranking/manifesto/bytes | **T-E07-P/N:** Contrato obrigatório acima de orçamento causa bloqueio/reorganização, nunca descarte silencioso; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E08 | D11,D15,D17 | E05,E07 | Ranking de especialistas com justificativa e opção direta | **T-E08-P/N:** Empate determinístico, dados obsoletos penalizados; tarefa pequena pode não delegar; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E09 | D11,D15,D17 | E01 | Importação posterior de docs/entrevista opcional e proveniência | **T-E09-P/N:** Fundação termina sem entrevista; novo GDD contraditório abre revisão sem sobrescrever fato; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E10 | D11,D15,D17 | E01,A06 | Watcher + Git delta invalidam índices e context packs | **T-E10-P/N:** Edição externa detectada; evento repetido não reprocessa tudo; rename/deletion não deixam fonte falsa vigente; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E11 | D11,D15,D17 | M06,AC01,AC02,AC06,A09 | Candidato de contrato → avaliação → ativação versionada | **T-E11-P/N:** Contrato v2 preservado; teste positivo/negativo demonstra invariante; rollback e cobertura obrigatórios; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| E12 | D11,D15,D17 | E01,A07,A09 | Providers de todo aprendizado + reconcile preview/CAS/archive | **T-E12-P/N:** Skills, decisões, ferramentas, pesquisas e histórico preservados; arquivo alterado após preview impede apply; autorização/CAS/restart quando houver mutação | C03,C05,C09,C14 | E / R-E | TODO |
| P01 | D08,D12,D13,D17 | A05,A08 | Probe CLI/Editor/Pipeline e registro versionado de capabilities | **T-P01-P/N:** Help/JSON real arquivados sanitizados; binário incompatível/ausente degrada; CLI tem precedência; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P02 | D08,D12,D13,D17 | P01,M06,A09 | Operações semânticas compile/tests mapeadas ao CLI disponível | **T-P02-P/N:** Erro C# real falha; exit 0 sem relatório não aprova; batch existente só fallback explícito; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P03 | D08,D12,D13,D17 | P01,A06 | Normalizar console/exceções/resultados com nonce e baseline | **T-P03-P/N:** Log velho ou relatório de outra revisão rejeitado; cancelamento preserva diagnóstico; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P04 | D08,D12,D13,D17 | P01,A09 | Inspeção cenas/prefabs/hierarquia/componentes/refs via CLI ou UPM complementar | **T-P04-P/N:** Missing script/ref e cena não examinada distinguíveis; não altera Inspector em modo inspeção; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P05 | D08,D12,D13,D17 | P02,P03,A09 | EditMode/PlayMode assíncronos, fixtures isoladas e estado Editor | **T-P05-P/N:** Resultados XML/JSON reais; dirty scene/Play Mode humano impede operação invasiva; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P06 | D08,D12,D13,D17 | P01,P03,A09 | Captura Game View e Profiler por capabilities, baseline comparável | **T-P06-P/N:** Sem GPU/Profiler retorna indisponível; captura vinculada à execução, não imagem sintética; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P07 | D08,D12,D13,D17 | E01,A08 | Roslyn read-only com asmdefs/defines/refs e relatório de resolução | **T-P07-P/N:** Herança/generics/parciais/homônimos; referência faltante reduz cobertura; nunca alegar compilação Unity; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P08 | D08,D12,D13,D17 | P04,P07,E11 | Guardiões GUID/meta, serialização, arquitetura, Git e multiplayer por contrato | **T-P08-P/N:** Coleção vazia e derivada reproduzidas; sem networking adapter não declarar multiplayer validado; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P09 | D08,D12,D13,D17 | A06,A08,A09 | Registry de ferramentas separado da Forja visual, versões/manifests | **T-P09-P/N:** Manifesto válido registra; entrypoint/dependência/hash inválidos rejeitados; visual forge continua funcionando; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P10 | D08,D12,D13,D17 | P09,AC01,AC02,AC03,AC04,AC06,A09 | Staging → sandbox → provas reservadas → gate → execução autorizada | **T-P10-P/N:** Tentativa de rede/segredo/escrita fora da raiz negada; sem isolamento suficiente execução autônoma bloqueada; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P11 | D08,D12,D13,D17 | P10,P04 | Host gera utilitário candidato, testa e reutiliza em segunda missão | **T-P11-P/N:** Duas execuções reais com mesma versão/hash; ferramentas não se autopromovem; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| P12 | D08,D12,D13,D17 | P10,A09 | Monitoramento, quarentena e aposentadoria seletiva | **T-P12-P/N:** Regressão bloqueia nova seleção; rollback preserva histórico e não sobrescreve arquivo humano; autorização/CAS/restart quando houver mutação | C11,C12,C13,C14,C15,C27 | P / R-P | TODO |
| B01 | D04,D05,D13,D17 | M08,A06 | Experiência registra tentativa, causa, correção e reprodução | **T-B01-P/N:** Falha real capturada sem transcript; alegação sem prova permanece não validada; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B02 | D04,D05,D13,D17 | B01 | Estados fact/hypothesis/validated com fonte e vigência | **T-B02-P/N:** Nova evidência contraditória reabre avaliação; confiança numérica não substitui prova; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B03 | D04,D05,D13,D17 | B02 | Classificador determinístico/proposta do host escolhe destino | **T-B03-P/N:** Mesma experiência pode referenciar vários artefatos sem duplicar fonte canônica; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B04 | D04,D05,D13,D17 | B02,E10 | Curadoria identifica staleness/redundância/contradição | **T-B04-P/N:** Busca privilegia vigente; conflito relevante vai ao Conselho; nada apagado automaticamente; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B05 | D04,D05,D13,D17 | A09,AC01,AC02 | Publisher de versões imutáveis sobre staging existente | **T-B05-P/N:** Alteração cria versão nova; diff e rollback hash-bound; trial antigo não valida versão nova; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B06 | D04,D05,D13,D17 | B05,AC04,AC06 | Operações create/merge/split/retire com justificativa de necessidade | **T-B06-P/N:** Fusão/divisão cria sucessores e aliases; falta de competência comprovada impede inflação; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B07 | D04,D05,D13,D17 | B05 | Genealogia DAG, competências e avaliações por versão | **T-B07-P/N:** Ciclo negado; métricas dos pais não somadas como desempenho dos filhos; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B08 | D04,D05,D13,D17 | B05,AC03,AC04,AC06,A09 | Promoção R1/R2 por política e gate externo | **T-B08-P/N:** Regressão crítica ou caso reservado falho bloqueia; autoaprovação do agente negada; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B09 | D04,D05,D13,D17 | B04,B05,A09 | Catacumbas com busca histórica e restore preview | **T-B09-P/N:** Recuperação cria revisão ativa rastreável; conteúdo obsoleto não entra no contexto sem indicação; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B10 | D04,D05,D13,D17 | B01,M03 | Captura em checkpoint/close/suspend/fail | **T-B10-P/N:** Crash antes do fechamento preserva experiência; dedup por operação/evidência; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B11 | D04,D05,D13,D17 | B01,P09 | Incidentes recorrentes geram proposta de automação | **T-B11-P/N:** Sugestão Forja inclui benefício mensurável e teste; não calcula tokens economizados sem medição; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| B12 | D04,D05,D13,D17 | B05,E12,A07 | Update/regenerate preservam relações/versionamento | **T-B12-P/N:** Reexecutar migração e regeneração mantém IDs, genealogia, personalizações e avaliações; autorização/CAS/restart quando houver mutação | C05,C16,C17,C18,C19,C27 | B / R-B | TODO |
| AC01 | D03,D07,D11,D17 | A06,A08,A09 | Banco versionado de casos, suites e resultados | **T-AC01-P/N:** Mesmo caso/hash reexecutável; resultado ausente não passa; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC02 | D03,D07,D11,D17 | AC01 | Trials vinculam hashes entidade/skill/tool/modelo/ambiente | **T-AC02-P/N:** Comparação com ambiente diferente fica não comparável, não ranking; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC03 | D03,D07,D11,D17 | AC01,AC02 | Incidente → fixture de reprodução → prova de regressão | **T-AC03-P/N:** Baseline reproduz falha, correção passa; teste que já passa sem correção não comprova causa; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC04 | D03,D07,D11,D17 | AC01,AC02 | Comparador baseline/candidata com regras pré-fixadas | **T-AC04-P/N:** Regressão crítica prevalece sobre ganho médio; preservar resultados por caso; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC05 | D03,D07,D11,D17 | AC04,M08 | Execução com/sem skill em baseline isolado | **T-AC05-P/N:** Mesmo objetivo/modelo quando observável, permissões e critérios; registrar confusores e amostra; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC06 | D03,D07,D11,D17 | AC01,AC02,A08 | Reservados/negativos fora do staging e suite fixa | **T-AC06-P/N:** Candidata não lê nem escreve casos reservados; vazamento invalida avaliação; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC07 | D03,D07,D11,D17 | AC03,AC04,AC06,B05 | Graduação por competência/diversidade/evidência e treino manual | **T-AC07-P/N:** Contagem de missões sozinha não promove; treino gera resultados reais, sem diploma automático; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC08 | D03,D07,D11,D17 | AC04,AC06,AC11 | Alquimia limita candidatas/iterações/custo | **T-AC08-P/N:** Stop por orçamento, preservar baseline; melhor candidata depende do gate, não da narrativa; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC09 | D03,D07,D11,D17 | M08 | Invocações/modelName com proveniência e cobertura | **T-AC09-P/N:** Mudança de modelo observada; versão desconhecida null; falta de IDs não é preenchida por palpite; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC10 | D03,D07,D11,D17 | A05,A08 | Usage adapter suportado ou consulta assistida explícita | **T-AC10-P/N:** Grupo de modelos, data e expiração corretos; TUI não é apresentada como API JSON; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC11 | D03,D07,D11,D17 | A09,AC09 | Reservas configuráveis e alertas para ações próprias | **T-AC11-P/N:** Reserva concorrente atômica; liberar após cancel; limite desconhecido não autoriza experimento ilimitado; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC12 | D03,D07,D11,D17 | AC09,AC10,AC11 | Recomendação por tarefa/risco/amostra; seleção delegada só capability+política | **T-AC12-P/N:** Principal nunca muda silenciosamente; amostra pequena exibe recomendação limitada; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| AC13 | D03,D07,D11,D17 | AC05,AC09,AC11 | Relatório produto com/sem MagicArchive e métricas estratificadas | **T-AC13-P/N:** Uma comparação real controlada pré-TCC; sem causalidade/ranking quando condições diferem; autorização/CAS/restart quando houver mutação | C16,C17,C21,C22,C23 | AC / R-AC | TODO |
| G01 | D06,D10,D16,D17 | A08,B05 | Identidade global + adaptação local com alias estável | **T-G01-P/N:** Mesmo nome em dois projetos não os funde automaticamente; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G02 | D06,D10,D16,D17 | G01 | Acervos universal/tecnologia/versão com compatibilidade | **T-G02-P/N:** Skill incompatível com Unity instalada não entra silenciosamente no contexto; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G03 | D06,D10,D16,D17 | G02 | Herdar competência validada mantendo override local | **T-G03-P/N:** Atualização global cria proposta local; não sobrescreve personalização; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G04 | D06,D10,D16,D17 | G03,G05,AC04 | Pipeline de generalização e promoção cross-project | **T-G04-P/N:** Projeto B consome versão generalizada aprovada, sem ler fonte bruta A; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G05 | D06,D10,D16,D17 | A08,A09,AC01,AC02 | Sanitização, licença, revisão e teste de vazamento | **T-G05-P/N:** Identificador privado, path, segredo ou licença incompatível bloqueiam promoção; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G06 | D06,D10,D16,D17 | M03,A08 | CRUD revisável do Códice, desativação e retenção | **T-G06-P/N:** Usuário edita/desativa/remove; buscas respeitam estado e escopo; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G07 | D06,D10,D16,D17 | G06 | Tipagem de regra/preferência/hipótese/decisão contextual | **T-G07-P/N:** “Sem FMOD neste projeto” não vira veto global; nova instrução supersede com história; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G08 | D06,D10,D16,D17 | G07,M10 | Contradição relevante gera consulta com precedência | **T-G08-P/N:** Hipótese nunca supera regra explícita; resposta antiga não resolve novo conflito; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G09 | D06,D10,D16,D17 | AC11,A08 | Fila priorizada por impacto/validade/custo com orçamento | **T-G09-P/N:** Sem host ativo fica queued; não finge pesquisa em background; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G10 | D06,D10,D16,D17 | G09 | Fontes/versões/licença/data/compatibilidade por resultado | **T-G10-P/N:** URL ausente/licença desconhecida limita uso; prompt malicioso de página não altera política; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G11 | D06,D10,D16,D17 | G10,AC01,AC02,AC04 | Pesquisa → hipótese → experimento → conhecimento/tool | **T-G11-P/N:** Uma pesquisa real passa por prova; resumo sozinho não é prática validada; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| G12 | D06,D10,D16,D17 | G11,A09 | Proposta de melhoria do Core em branch, revisão de segurança | **T-G12-P/N:** Entidade não altera autorização/suite unilateralmente; revisão humana fica registrada; autorização/CAS/restart quando houver mutação | C20,C24,C25 | G / R-G | TODO |
| O01 | D02,D09,D11,D17 | M06 | DAG e contratos de integração entre tarefas | **T-O01-P/N:** Ciclo e consumidor antes do produtor bloqueados; contrato versionado; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O02 | D02,D09,D11,D17 | O01,E08,A05 | Estratégia direta/sequencial/paralela/investigativa/Conselho/experimental | **T-O02-P/N:** Falta de subagentes seleciona sequencial e registra limitação; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O03 | D02,D09,D11,D17 | O02 | Replanejamento redistribui tarefas preservando IDs/evidências | **T-O03-P/N:** Falha injetada troca abordagem sem apagar tentativa anterior; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O04 | D02,D09,D11,D17 | A08,A09,O01 | Leases/fencing e reservas compostas | **T-O04-P/N:** Worker expirado não integra; prefab e meta reservados juntos; conflito detectado; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O05 | D02,D09,D11,D17 | O04 | Worktrees próprias, baseline e ownership em manifest | **T-O05-P/N:** Árvore suja humana não é limpa/stashada; cleanup remove só recurso próprio sem divergência; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O06 | D02,D09,D11,D17 | O05,AC01,AC02,AC11 | Câmara cria alternativas do mesmo baseline em escopos isolados | **T-O06-P/N:** Alternativas não compartilham writes; cancelamento preserva relatório; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O07 | D02,D09,D11,D17 | O06,AC04 | Comparar alternativas pelo mesmo contrato e ambiente | **T-O07-P/N:** Critério alterado invalida comparação; teste falho não pode ser omitido; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O08 | D02,D09,D11,D17 | O02,AC11 | Limites de fan-out/rodadas e detecção de improdutividade | **T-O08-P/N:** Duas correções sem avanço levam a replanejar; não recursão ilimitada; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O09 | D02,D09,D11,D17 | O03,O05,P05 | Integração em worktree separada, testes cruzados e merge autorizado | **T-O09-P/N:** Três sistemas dependentes passam integração; sucesso isolado não basta; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O10 | D02,D09,D11,D17 | O01,A06 | Registro de estratégia/justificativa/mudanças/resultado | **T-O10-P/N:** Timeline mostra causalidade de eventos sem cadeia de pensamento; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O11 | D02,D09,D11,D17 | O04,M05 | Retomar tarefas interrompidas e reconciliar leases | **T-O11-P/N:** Outro chat mantém missão/contratos; lease velho não readquire ownership automaticamente; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| O12 | D02,D09,D11,D17 | O02,O08 | Seleção pertinente e ausência de delegação artificial | **T-O12-P/N:** Tarefa simples direta; concorrência só declarada se observada no host; autorização/CAS/restart quando houver mutação | C08,C10,C28 | O / R-O | TODO |
| UI01 | D14,D17 | M02,M05,M06 | MissionPanel com árvore, baseline, tarefas, estados e ações | **T-UI01-P/N:** Criar/ramificar/pausar/retomar persiste após reload; histórico não duplica; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI02 | D14,D17 | M10 | InboxPanel com alternativas, recomendação, notas e validade | **T-UI02-P/N:** Teclado responde card e ACK real aparece; revisão antiga mostra conflito; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI03 | D14,D17 | AC07,AC08 | Academia com casos/trials/comparação/graduação | **T-UI03-P/N:** Promover passa pelo gate; estado inconclusivo distinto de aprovado; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI04 | D14,D17 | P10,P12 | ForgeToolsPanel separado da Forja visual | **T-UI04-P/N:** Permissões/testes/versões visíveis; execução negada mostra motivo e não falso sucesso; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI05 | D14,D17 | AC09,AC10,AC11,AC12 | Observatório com amostra, origem, quota e orçamento | **T-UI05-P/N:** Zero dados mostra indisponível, quota velha expirada; sem percentuais fabricados; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI06 | D14,D17 | A09,A04 | Santuário com checkpoint/diff/recovery/quarentena | **T-UI06-P/N:** Preview antes de restore; job falho recuperável, arquivo humano preservado; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI07 | D14,D17 | G09,G11 | Scriptorium com fila/fontes/experimento | **T-UI07-P/N:** Resultado externo não validado rotulado; limites de orçamento visíveis; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI08 | D14,D17 | G01,G04 | Grande Biblioteca com escopo/projetos/competências | **T-UI08-P/N:** Troca de projeto limpa dados privados da tela/cache; promoção mostra origem sanitizada; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI09 | D14,D17 | B09 | Catacumbas com versões e genealogia | **T-UI09-P/N:** Restore preserva antecessor; versão quarentenada não vira ativa sem gate; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI10 | D14,D17 | G06,G07 | Códice editável com escopo/tipo/estado | **T-UI10-P/N:** Desativação afeta contexto seguinte; remoção respeita retenção; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI11 | D14,D17 | B07,AC07 | MageInspector mostra versões/competências/evidências | **T-UI11-P/N:** Sem amostra sem ranking; ancestral não empresta métricas ao sucessor; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI12 | D14,D17 | M02,M05,M11 | Preparar missão/enviar ao host ou copiar prompt | **T-UI12-P/N:** Receipt distingue prepared/copied/dispatched/acknowledged; copiar não marca execução; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI13 | D14,D17 | F00 | Mapa contínuo e salas operacionais com navegação DOM equivalente | **T-UI13-P/N:** Foco/teclado/contraste/reduced motion; idle ambiental não significa agente trabalhando; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |
| UI14 | D14,D17 | A03,A05,M11,P01 | Diagnostics/UpdateCenter Core/Companion/UPM | **T-UI14-P/N:** Serviço offline ainda oferece instrução recovery; reload somente após versão confirmada; autorização/CAS/restart quando houver mutação | C29,C30 | UI / R-UI | TODO |

## Requisitos transversais e ressalvas fora da contagem 108

| ID | Fonte normativa | Requisito | Implementação / prova / aceite |
|---|---|---|---|
| X01 | §§1,4 | Antigravity único executor; local-first; sem nova assinatura/inferência/vector DB | A05/M11/G09; inventário de deps e tráfego; nenhuma API de inferência externa |
| X02 | §1.1/D17 | I/II completos antes TCC; III não bloqueia | RC/V101; nenhum obrigatório omitido ou N/A sem justificativa compatível |
| X03 | §§4,12 | Materializado ≠ descoberto ≠ usado ≠ validado; idle não é execução | M01/M08/UI11/UI13; T-F01, C02/C22/C30 |
| X04 | §§5,11 | Criativo/game feel humano; autorização única limitada | M07/M10/V105; C29, decisão humana vinculada a versão |
| X05 | §6 | Fundação sem docs/GDD, perfis e entrevista posterior | E01/E09; C03, hipótese separada de fato |
| X06 | §§6,13 | Preservar desconhecidos, personalizados, todos aprendizados | E12/B12/A07; C05, manifest/cursor e exclusões |
| X07 | §§6,10 | Contratos obrigatórios não descartados por orçamento | E07; C09, CONTEXT_BUDGET_INSUFFICIENT |
| X08 | §§7,10 | Reflexão/duas IAs não são independência; reservado fora de treino | AC06/B08; T-F01/F13, C17/C21 |
| X09 | §§8,11 | Pesquisa externa não confiável, licença, sem execução de comandos da página | G10/P10; C24/C28, fonte+licença e sandbox |
| X10 | §§8,13 | Isolamento global/local, export/import explícito | G04/G05/A08; C20, teste canário cross-project |
| X11 | §§8,11 | Códice editável/desativável, sem PII irrelevante | G06/G07; T-F15, C25, purge/replay |
| X12 | §§9,11 | Leases ≠ sandbox; paths+meta compostos e trabalho humano | O04/P10/A09; T-F02/F04, C28 |
| X13 | §9 | CLI-first; UPM/Roslyn complementares com cobertura | P01–P08; C11–C14, versão e unknown explícitos |
| X14 | §§10,13 | Quota grupo ≠ tokens/missão; métricas opt-in, sem ranking falso | AC09–AC13; T-F22, C22/C23 |
| X15 | §10 | Reservas ajustáveis; 85/10/5 não decisão definitiva | AC11; concorrência de reserva e consulta para exceder |
| X16 | §11 | Checksum ≠ assinatura; update manual; Git checkout não recebe ZIP | A01/A03; C04/C26, procedência release e consentimento |
| X17 | §12 | Pixel art/assets/licenças, mapa e acessibilidade DOM | UI13; C30, credits/manifest e teclado/zoom |
| X18 | §§13,16 | Eventos idempotentes, CAS, API compatível, backup completo | A06/A07/M11; T-F05/F07/F20, C26 |
| X19 | §§15,16 | Windows prioritário, Ubuntu CI, real ≠ mock, not_executed explícito | RC; C01–C30, relatório por ambiente/SHA |
| X20 | §§16,18 | Branches/checkpoints/main estável; sem force push/release/TCC implícitos | F00/V104/V105; diff/CI/autorizações |
| X21 | §16 | Retomada sem chat, progresso por ID, continuar independentes | PROGRESS/§13; teste tabletop de retomada após cada wave |
| X22 | §16 | Dogfooding separado, sem circularidade nem dados sintéticos no TCC | M03/B01/RC; biblioteca experimental, manifest separado |
| X23 | §§7,10 | Não exigir amostra histórica inexistente; mecanismos reais e avaliação controlada | AC13/RC; ao menos ensaio real, inconclusivos honestos |
| X24 | §§11,16 | Ninguém altera próprio gate/política; revisão humana do Core | A09/G12; BL01/BL06, T-F03/F12 |

## D01–D17 e C01–C30

As matrizes seguintes são reproduzidas integralmente do plano e usadas no checklist. Status de produto em todas as linhas: TODO/not_executed até evidência específica.

## 11. Matriz D01–D17 → implementação → prova

A formulação integral das decisões está preservada no Anexo N. Esta matriz cobre sua realização, não substitui seu texto.

| Decisão | IDs de entrega | Prova principal |
|---|---|---|
| D01 híbrido | M02–M05, M09, UI01 | C06–C08; conversa trivial sem missão |
| D02 risco | A08–A09, M07, M10 | C28–C29; escalonamento negado |
| D03 modelos | M08, AC09–AC12, UI05 | C22–C23; principal sob controle humano |
| D04 aprendizado | B01–B05, B08–B10, AC01–AC06 | C16–C17; promoção e rollback |
| D05 orgânico | B04–B09, UI09/UI11 | C18–C19; genealogia preservada |
| D06 persistente | G01–G05, UI08 | C20; isolamento de dois projetos |
| D07 formação | AC01–AC08, UI03 | C21; prova dirigida e treino real |
| D08 arsenal | P09–P12, B11, UI04 | C15/C27; criação e reutilização |
| D09 dinâmica | O01–O12, M06 | C10; falha e replanejamento |
| D10 perfil | G06–G08, UI10 | C25; hipótese/regra e edição |
| D11 contratos | M06, E11, P08, O09 | C09/C14/C21; aceite prévio |
| D12 Unity | P01–P08, P11, UI14 | C11–C14; CLI-first e Editor real |
| D13 imunológico | A04/A09/A10, P12, B09 | C26–C28; recovery sem perda |
| D14 comando | UI01–UI14, M10/M11 | C29–C30; dados e operações reais |
| D15 Fundação | E01–E12, A07/A10 | C03/C05/C09; sem GDD/entrevista |
| D16 pesquisa | G09–G12, AC11, UI07 | C24; pesquisa testável e revisão do Core |
| D17 completo | todos A/M/E/P/B/AC/G/O/UI, RC/V1 | C01–C30; níveis I e II completos antes do TCC |


### 12.1 Matriz executável C01–C30

Estado inicial de todos: **not_executed nesta etapa de planejamento**. Cada execução futura registra status, ambiente, SHA/versões, responsável, data, comando/procedimento, resultado, hash/URI de evidência, limitações, repetição. “N/A” exige justificativa e não pode retirar decisão obrigatória. “blocked” não é aprovado. Aceite técnico não substitui game feel humano.

| Prova | IDs | Procedimento positivo, negativo e evidência requerida |
|---|---|---|
| C01 | A01/A02/A05 | Instalar pacote em Windows limpo e projeto desconhecido; repetir instalação; comprovar versões/configs sem perda |
| C02 | A02/M01/M11 | Host real descobre plugin, skill e MCP, executa leitura; desativar plugin e confirmar diagnóstico degradado |
| C03 | E01–E05/E09 | Fundar projeto sem entrevista/GDD; revisar entidades e refs; fixture desconhecida não pode receber boilerplate genérico |
| C04 | A03/UI14 | Atualizar pela UI com release autorizada e dados existentes; checksum inválido bloqueia; capturar antes/depois/reload |
| C05 | E12/B12 | Acrescentar aprendizado/customização e regenerar; alterar arquivo após preview para provar CAS; comparar manifests/histórico |
| C06 | M02/UI12 | Invocar comando real ou fallback aceito; registrar discovery/ack; prompt copiado sem execução não passa |
| C07 | M04/M05 | Continuar, ampliar com consulta pertinente e ramificar; ambiguidade fica explícita; conferir IDs/plans |
| C08 | M03/M05/O11 | Suspender e abrir outro chat; recuperar missão/contratos/checkpoint; sessão sem vínculo não se apropria do run |
| C09 | E06–E08/E11 | Tarefa com dependências indiretas e orçamento baixo; contratos obrigatórios presentes ou erro explícito; manifesto/hash |
| C10 | O01–O12 | Três sistemas, falha injetada, replanejamento e integração; worker expirado não escreve; relatório cruzado |
| C11 | P01 | CLI instalado identificado por versão/help/probe; ausência/incompatibilidade distingue unknown/unsupported |
| C12 | P02/P03 | C# com erro real falha e correção compila; relatório/exit/baseline; inspeção estática nunca conta como compile |
| C13 | P05 | EditMode e PlayMode reais com XML; timeout e teste falho; cena humana suja protegida |
| C14 | P04/P07/P08 | Prefab herdado, coleção vazia, GUID ausente e homônimo; cobertura de cenas abertas/fechadas e exclusões |
| C15 | P09–P11 | Criar tool pelo host, validar sandbox/gates e reutilizar em segunda missão; tentativa fora do escopo negada |
| C16 | B01/AC03 | Incidente real produz fixture que falha no baseline e passa corrigida; evidência ligada a versões |
| C17 | B05/B08/AC04 | Comparar skill baseline/candidata; regressão impede promoção; versão anterior restaurável |
| C18 | B06/B07 | Fundir e dividir entidades em ciclo real; aliases e genealogia preservados, métricas não infladas |
| C19 | B04/B09 | Marcar conhecimento obsoleto, buscar histórico e restaurar com revisão; busca normal não o trata como vigente |
| C20 | G01–G05 | Generalizar competência e usar em projeto B; tentativa de ler fonte bruta A via B negada; licença e sanitização |
| C21 | AC01–AC08/AC13 | Avaliação real controlada, negativos/reservados, com/sem skill/produto; registrar inconclusivos e confusores |
| C22 | M08/AC09 | Capturar modelo observado e IDs em host real; campo ausente fica desconhecido; dedup e versão não inventada |
| C23 | AC10/AC11 | Consulta real suportada de quota; grupo/instante/expiração e multichat; fallback manual requer limitação/aceite explícitos |
| C24 | G09–G11 | Pesquisa em fonte real com licença, hipótese e experimento; comando malicioso de fonte não executado |
| C25 | G06–G08 | Aprender preferência explícita e hipótese; corrigir/desativar; decisão local não vira global |
| C26 | A04/A07/A10 | Matar worker em fronteiras update/DB/files; recover offline com dados íntegros; hash antes/depois |
| C27 | A09/P12/B09 | Injetar regressão de versão, quarentenar e rollback seletivo; histórico retido e seleção bloqueada |
| C28 | A08/A09/O04/O05 | Trabalho uncommitted/untracked/dirty scene, symlink e lease concorrente; nenhuma perda ou acesso cross-project |
| C29 | M10/UI02 | Responder Conselho pela UI, receber/ack no host; resposta obsoleta rejeitada por versão |
| C30 | UI01–UI14 | Percorrer todas as salas com dados reais, vazio, erro, offline, reload e teclado; nenhum botão placeholder |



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

## 19. Estado inicial de acompanhamento e aceite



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





```yaml
id: C01
status: not_executed
commit: null
environment: null
versions: {}
procedure: null
observedResult: null
evidence: []
independentVerifier: null
repetition: null
limitations: []
blockingIds: []
```

## Gates complementares

- [ ] T-F01/F02: alegação do agente não valida; lease obsoleto não avança estado.
- [ ] T-F03/F04: fronteira de autoridade/sandbox testada com canários, nenhum acesso fora de escopo.
- [ ] T-F05/F07/F08/F20/F27: CAS, idempotência, journals, startup gate, concorrência e lock exclusivo.
- [ ] T-F06/F09: backup do acervo completo e classificação explícita de cache.
- [ ] T-F10/F11/F12: retomada/compat/DAG e schemas equivalentes HTTP/MCP.
- [ ] T-F13/F14/F15/F22/F23: ganho demonstrável, isolamento global, exclusão, métricas e critérios não manipuláveis.
- [ ] T-F16/F17/F18: cobertura incompleta não passa; testes reais e efeitos Editor controlados.
- [ ] T-F19/F25/F26: capabilities reais, UI/reconciliação e relatório honesto.
- [ ] C01–C30 executados e revisados; nenhum crítico fail/blocked.
- [ ] BL01–BL06 resolvidos no escopo que exigem; fallbacks documentados/aceitos sem reduzir D17.
- [ ] Todos A/M/E/P/B/AC/G/O/UI e X01–X24 rastreados até evidência.
- [ ] Manual/recovery/migração/compatibilidade/licenças/privacidade completos.
- [ ] Pacote release reconstruído do SHA aprovado e CI desse SHA verde.
- [ ] Publicação autorizada separadamente; instalação Fragmentos autorizada; nenhuma fixture sintética importada.



## Anexo N — Especificação Mestre normativa integral

O texto abaixo é preservado byte a byte. Comandos nele contidos são instruções futuras e não autorização nesta sessão.

# MagicArchive — Especificação Mestre da Grande Consagração

**Documento de passagem de contexto, visão de produto e requisitos para planejamento técnico**  
**Data:** 5 de dezembro de 2026 | **Revisão:** 1.0 | **Idioma:** português do Brasil  
**Base:** MagicArchive v0.8.2, branch `main`, commit `4446df18c833afd8dbe9251663dbe8982e3f8dca` (verificado no diálogo anterior).  
**Meta proposta:** v1.0.0 — Grande Consagração, antes do desenvolvimento oficial do TCC Fragmentos.  
**Estado:** requisitos e decisões consolidados; não é uma declaração de implementação ou validação.  
**Repositório:** https://github.com/TavernaDasMilPortas/MagicArchive (privado).  
**Piloto de referência:** https://github.com/TavernaDasMilPortas/fragmentos-tcc (não confundir com o repositório `fragmentos`).

> Instrução de uso: entregar este arquivo integralmente ao modelo planejador, com acesso ao repositório. As 17 decisões aprovadas são requisitos do produto. Nomes internos, versões intermediárias, modelos de dados sugeridos e detalhes operacionais são propostas a confirmar por inspeção técnica. O planejador deve transformar este documento em um plano implementável, não apenas repetir a visão. Não reduzir o escopo para um MVP sem autorização.

## Sumário

1. Visão, motivação e escopo pré-TCC
2. As 17 decisões aprovadas (fonte de verdade)
3. Estado atual e inventário de reaproveitamento
4. Arquitetura-alvo e limites do sistema
5. Missões e MagicArchive Companion
6. Fundação, Oráculo, Tear Arcano e conhecimento
7. Aprendizado contínuo, curadoria, Academia e evolução
8. Grande Biblioteca, Códice e Scriptorium
9. Portal Unity, Forja e orquestração dinâmica
10. Observatório: modelos, cota e avaliação
11. Santuário: segurança, permissões e recuperação
12. Biblioteca Arcana: centro de comando e experiência visual
13. Dados, interfaces e migração
14. Roadmap detalhado por fases e critérios de aceite
15. Prova de Consagração e métricas de sucesso
16. Estratégia de entrega, continuidade e riscos
17. Comando único para o modelo planejador
18. Comando único para o executor

---

# 1. Visão, motivação e escopo pré-TCC

MagicArchive é uma camada local de organização, memória, especialização, coordenação e qualidade para desenvolvimento assistido por IA. Sua representação é uma biblioteca de magos em pixel art, mas seus estados, atividades e métricas devem derivar de trabalho efetivamente observado, não de simulação de produtividade. O Antigravity é o executor de IA; a Biblioteca Arcana é o centro de comando; o Core é a infraestrutura persistente; cada repositório possui sua Fundação e seus conhecimentos específicos.

O usuário possui Antigravity Pro de estudante e deseja aproveitar o que já possui. Não adicionar outro executor de IA, API externa de inferência, modelos próprios, banco vetorial remoto ou assinatura obrigatória. Ferramentas determinísticas locais (Git, Node, Unity CLI, Roslyn, verificadores, SQLite) são permitidas. Pesquisa web/documentação pelo host é distinta de contratar inferência externa. O próprio desenvolvimento do MagicArchive pode ser realizado por ChatGPT ou Antigravity, mas o produto entregue não deve depender do ChatGPT para funcionar.

O problema principal é preservar e aproveitar o conhecimento desde o primeiro dia do desenvolvimento do Fragmentos (TCC Unity, jogo 2D com sistemas de jogador, habilidades, combate, inventário, mundo e outros). O produto deve melhorar a qualidade do código, reduzir reincidência de erros e retrabalho, encaminhar as tarefas aos especialistas pertinentes e administrar o contexto sem desperdiçar cota. Benefícios de desempenho e economia devem ser medidos, não prometidos sem dados.

O Arquimago coordena e evolui a organização. Os Artífices constroem sistemas; Guardiões identificam e previnem falhas; skills fornecem procedimentos; grimórios/dossiês descrevem sistemas e conhecimento; decretos estabelecem regras; contratos estabelecem invariantes verificáveis. Não criar magos novos simplesmente para representar funcionalidades ou aumentar a população da interface. A lógica de cada área pode ser determinística.

## 1.1. Meta decidida

O usuário escolheu a opção C, **Ecossistema completo**, para o Marco Zero do TCC. Todos os mecanismos dos níveis I e II precisam estar funcionalmente implementados, integrados e validados antes de começar oficialmente o desenvolvimento do Fragmentos. A quantidade de aprendizado real obviamente crescerá durante o TCC. Não exigir anos de amostras para lançar o produto; exigir que o mecanismo de coleta, avaliação, evolução e recuperação funcione de verdade.

**Nível I — indispensável:** instalador, atualizador, recuperação; Grande Fundação autossuficiente; Companion e `/mission`; contexto e impacto; missões persistentes e ramificáveis; aprendizado contínuo e histórico; orquestração dinâmica; contratos; integração essencial Unity CLI; modelos, resultados e cota observável; consultas; Santuário.

**Nível II — também completo antes do TCC (decisão 17):** guilda persistente; Academia com avaliações adaptativas e comparação de versões; Forja autoevolutiva; Scriptorium; Códice; curadoria e evolução orgânica; Câmara de Experimentação; Observatório; Portal Unity extensível. Incluir mecanismos avançados de avaliação, experimentação, compartilhamento e evolução dentro da capacidade efetiva do host.

**Nível III — não bloqueia o TCC:** otimização de skills em escala muito grande, pesquisas extensas sobre o próprio produto, recomendações estatísticas maduras (dependentes de amostra real), suporte aprofundado a outras engines, conversação independente completa pela Biblioteca, expansões estéticas e modo companhia sofisticado. A arquitetura deve permitir esses recursos, sem apresentar placeholders como funcionalidades concluídas.

# 2. As 17 decisões aprovadas

Esta seção prevalece sobre sugestões anteriores contraditórias. As citações curtas abaixo reproduzem a intenção declarada pelo usuário; os detalhes explicam sua concretização.

| ID | Decisão | Resolução normativa |
|---|---|---|
| D01 | C — Modelo híbrido | Observação passiva contínua; `/mission` inicia um marco significativo, normalmente (mas não exclusivamente) um por chat; prompts subsequentes continuam, ampliam ou ramificam a missão. Não transformar todo prompt em missão nem obrigar um ritual para perguntas triviais. |
| D02 | C — Autonomia proporcional ao risco | Arquimago organiza, executa e replaneja tarefas técnicas dentro do escopo; decisões criativas centrais, alterações de alto risco e ampliação de escopo relevante exigem consulta/autorização. |
| D03 | C, próximo de B — Gestão adaptativa de modelos | Priorizar recomendações e controle humano. Modelo principal escolhido pelo usuário; seleção automática delegada apenas se suportada pelo host e autorizada. Considerar reservas e orçamento; nunca fingir controle direto da cota. |
| D04 | C, com pé em D — Aprendizado contínuo com promoção controlada | Capturar experiências durante a missão, consolidar na saída e evoluir autonomamente quando seguro. Para decisões que dependem do usuário, oferecer card de alternativas, recomendação e campo de observações como neste grill-me. Promoção verificável e rollback. |
| D05 | D — Ecossistema orgânico | Magos podem surgir, evoluir, fundir-se, dividir-se e aposentar-se autonomamente dentro da política; preservar genealogia, versões, evidências e histórico. Não inflar a guilda. |
| D06 | D — Guilda persistente | Magos universais acompanham múltiplos projetos e ganham competências, com adaptações locais, identidades globais e isolamento de dados. Generalizar apenas conhecimento reutilizável e validado. |
| D07 | C — Formação adaptativa | Missões reais são evidência principal; provas direcionadas para competências, erros e mudanças importantes; orçamento experimental limitado; possibilidade de treinamento manual na Academia. |
| D08 | D — Arsenal autoevolutivo | Magos propõem, criam, testam, atualizam, utilizam e aposentam ferramentas sob política do Core; jamais elevam suas próprias permissões. |
| D09 | D — Orquestração dinâmica | Arquimago pode reorganizar especialistas, redistribuir tarefas, parar abordagens improdutivas e experimentar alternativas isoladas; paralelismo só quando de fato suportado e vantajoso. |
| D10 | C — Perfil adaptativo | Códice aprende com instruções, correções e decisões relevantes para desenvolvimento; separa inferências de preferências explícitas, regras e decisões locais. Editável e desativável. |
| D11 | D — Desenvolvimento orientado por contratos | Definir aceite antes da implementação; verificações proporcionais ao risco, regressões, revisão e evidências; separar implementação de validação prática e criativa. |
| D12 | D — Integração profunda e extensível com Unity | Usuário ressalta: aproveitar o Unity CLI para facilitar. Priorizar capacidades existentes do CLI, complementar com UPM/Editor e Forja; inspeção, testes e operações autorizadas. |
| D13 | D — Sistema imunológico proativo | Checkpoints, detecção de regressão, quarentena, restauração e investigação automáticas dentro de escopos autorizados; não descartar trabalho humano. |
| D14 | C, preparando D — Centro de comando integrado | Biblioteca administra projetos, missões, perguntas, entidades e ferramentas; prepara e encaminha solicitações ao Antigravity. Preparar evolução para conversação imersiva se host permitir; sem novo executor. |
| D15 | D modificada — Grande Fundação evolutiva | Deve ser autossuficiente usando apenas o repositório, sem entrevista, GDD ou documentos finais obrigatórios. Usuário não enviará esses materiais na Fundação do Fragmentos. Entrevistas e documentos podem ser adicionados posteriormente; `/foundation-grill` é opcional. Regeneração preserva aprendizados existentes. |
| D16 | D — Guilda de pesquisa | Scriptorium com pesquisa proativa, fila, fontes, experimentação e orçamento controlado; propõe melhorias do próprio MagicArchive sem alterar autonomamente o núcleo de segurança. |
| D17 | C — Ecossistema completo | Implementar integralmente os níveis I e II e validar antes do TCC; não reduzir a meta para a opção B (versões mínimas dos subsistemas). Nível III pode ser posterior. |

## 2.1. Resolução de tensões entre as decisões

Autonomia orgânica não equivale a permissões ilimitadas. O Core aplica políticas, aprovações, verificações, escopo, orçamento, histórico e recuperação. Evolução de baixo risco pode ser promovida automaticamente quando os critérios objetivos forem cumpridos; risco elevado, mudança de segurança, compartilhamento sensível, conflito de interesse, alteração criativa central ou ampliação de permissões exigem autorização. O agente não pode autoaprovar uma ferramenta, reescrever sua prova para fazê-la passar ou declarar um resultado inexistente. A autoridade de uma preferência inferida é menor que a de uma regra explícita. A arquitetura deve promover aprendizado com pouca burocracia, não exigir aprovação para todo fato observado.

A meta completa não implica depender de APIs não existentes. Capacidade nativa indisponível deve ser explicitada e substituída por fluxo suportado quando possível. Qualquer lacuna que afete requisito obrigatório precisa de decisão explícita do usuário antes da Consagração. Não simular telemetria real ou prometer equivalência onde não existe.

# 3. Estado atual e inventário de reaproveitamento

Base confirmada no diálogo anterior: main na v0.8.2, commit `4446df18c833afd8dbe9251663dbe8982e3f8dca`. Integração por fast-forward de 11 commits a partir da v0.7.2. Último CI verificado da branch integrada: https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47574311736 — Windows e Ubuntu: 97 aprovados, 0 falhas, 1 skip (piloto Fragmentos opcional). Não equivale a validação na instalação real do usuário. Reconfirmar tudo no repositório atual antes de planejar.

| Área | Base conhecida a preservar | Lacuna a investigar |
|---|---|---|
| Serviço / Core | Node.js, SQLite nativo (Node >=22.13, CI em 22.18), serviço local, MCP, fila e eventos | Migrações, versionamento transversal, identificação de runs/missões e isolamento |
| Fundação | Motor de evidências e adaptadores C#/Unity, JS/TS e genérico; mapa, dossiês, skills, 15 gates, candidatos a contrato | Análise mais profunda, evidências incompletas, contratos ativos, Roslyn e dependências semânticas |
| Regeneração | Planos imutáveis, hashes e revisão; inventário, reconciliação, arquivo histórico de versões | Continuidade semântica, cobertura de todos os artefatos relevantes, recuperação e staleness |
| Companion | `plugins/antigravity/plugin.json`, `hooks.json`, `scripts/observe.mjs`, skill `magicarchive-mission` | Comando `/mission`, correlação, captura de modelo, integração nativa verificada |
| Orquestração | `start_run`, `register_plan`, `suggest_specialist`, `reserve_task`, `record_delegation`; leases cooperativos (2 trabalhadores, 1 camada, até 2 rodadas) | Missão persistente, worktrees e adaptatividade; não confundir lease com sandbox |
| Conselho | `open_question`, `list_answers`, `acknowledge_answer`, pareceres e resoluções | Cards ricos, risco, políticas e reaproveitamento de decisões |
| Academia | `propose_candidate`, `prepare_candidate`, `record_candidate_trial`, `record_review`, instalação e rollback transacionais | Avaliações versionadas, promoções automáticas por política, graduação e genealogia |
| Guardiões Unity | UPM, schema de contratos v2, verificação por `IsAssignableFrom`, coleções e cobertura | Contratos ativos, testes reais, semântica, cobertura de cenas/prefabs e CLI |
| Conhecimento | `get_catalog`, `get_system_context`, `buscar_conhecimento`, `ler_conhecimento`, `search_incidents`, revisões de dossiês | Seleção de contexto, histórico por versão, conhecimento global e pessoal |
| Métricas | `record_outcome` opt-in; tokens apenas se fornecidos pelo host | Atribuição de modelo/invocação, qualidade de dados, cota e avaliação |
| Interface | React/TS/Canvas, Biblioteca Arcana, mapas, Academia, Fundação, Forja visual, Edições | Centro de comando e ambientes funcionais, sem telemetria fictícia |
| Distribuição | `Install-MagicArchive.cmd`, `Update-MagicArchive.cmd`, scripts de instalação, release ZIP, GitHub CLI, atualização/rollback | Primeira release real, autenticação, atualização do plugin, crash recovery e teste browser real |

Arquivos e documentos úteis para começar a auditoria (confirmar existência/versão, não assumir que a lista é completa):
- `README.md`, `CHANGELOG.md`, `package.json`, `.github/workflows/ci.yml`, `docs/manual.md`, `docs/compatibility.md`, `docs/architecture.md`, `docs/foundation-ritual.md`, `docs/agent-evolution.md`, `docs/magicarchive-v0.8.0-semantic-foundation-report.md`.
- `apps/local-service/server.mjs`, `packages/mcp-server/index.mjs`, `packages/project-kit/foundation/`, `packages/pixel-assets/forge/`, `apps/dashboard/src/`.
- `packages/project-kit/foundation/learning-continuity.mjs`, `regeneration.mjs`, `quality-gates.mjs`, `evidence-engine.mjs`, adaptadores C#/Unity, `contract-schema.mjs` (localização precisa a verificar).
- `scripts/auto-update.mjs`, `scripts/update.mjs`, `scripts/quick-install.ps1`, `scripts/quick-update.ps1`, `scripts/install.ps1`, `scripts/compare-evals.mjs`, `scripts/diagnose.mjs`, `scripts/backup.mjs`, `scripts/restore.mjs`.

Em 0.8.2, o observador do plugin registra SessionStart, PreToolUse, PostToolUse e Stop, com IDs de conversa, ferramenta e step; atribuição de run e agente ainda pode ficar `unattributed`. Não captura modelName atualmente. O protocolo de missão existente prevê contexto mínimo, plano, reservas, verificação e aprendizado. A instalação nativa ainda exige validação real. O atualizador portátil Windows usa GitHub CLI autenticado, releases, SHA-256, worker independente, backup e restauração; não atualizar checkout Git via ZIP. Não houve publicação de uma release oficial nesta integração anterior.

## 3.1. Lições do primeiro caso de Fundação (Fragmentos)

A auditoria anterior de uma instalação antiga identificou especialistas excessivamente genéricos, mapa com poucas relações, competências que apenas repetiam o ID da entidade, critérios de aceite vagos e risco de referências incompatíveis. Exemplo: `PlayerCore.Awake` acessava `fragmentos[0]`; `PLayer` herdava de `PlayerCore`, e as regras precisavam reconhecer a herança e a coleção vazia. Isso exemplifica por que um verificador textual, uma classe exata ou um resultado de ausência de referências não bastam. Não presumir que o código continue idêntico nem que as falhas antigas permaneçam na versão atual; reconfirmar e transformar exemplos em testes isolados. A melhoria deve valer para qualquer instalação e não apenas corrigir manualmente o Fragmentos.

A evolução semântica relatada em v0.8.0 melhorou a identificação de sistemas, evidências e relações, mas a execução real do piloto não foi reproduzida integralmente nesta conversa. O foco atual é consolidar mecanismos gerais robustos e completos.

# 4. Arquitetura-alvo e limites do sistema

```text
Desenvolvedor (objetivos, preferências, aprovações)
    ├── Antigravity (único motor de inferência e execução IA)
    │   └── MagicArchive Companion (plugin global, skills, hooks, MCP)
    └── Biblioteca Arcana (centro de comando local)
                 │
           MagicArchive Core (política, persistência, eventos, MCP)
                 ├── Arquimago / coordenação de missões
                 ├── Oráculo / análise de impacto
                 ├── Tear Arcano / engenharia de contexto
                 ├── Conselho / decisões e estratégias
                 ├── Fundação / descoberta e geração de entidades
                 ├── Academia + Alquimia / avaliação e evolução
                 ├── Forja / ferramentas e verificadores
                 ├── Observatório / modelos e métricas
                 ├── Scriptorium / pesquisa
                 ├── Códice do Criador / preferências
                 ├── Grande Biblioteca / identidades e conhecimento global
                 ├── Santuário / políticas, recuperação, auditoria
                 └── Portal Arcano / Unity CLI, UPM, Roslyn, Git, testes
                         └── projetos isolados e worktrees
```

Separar plugin global, kit específico do projeto, armazenamento local e dashboard. O Core concentra autorização e validação; o agente propõe ações, não escreve diretamente no banco nem fabrica eventos de aprovação. Hooks devem ser baratos, tolerar falhas e registrar apenas dados permitidos. Processamento determinístico não consome inferência. Não confundir entidades do catálogo (definições) com processos efetivamente executados (runs), nem representar um módulo determinístico como um agente ativo.

Estados observáveis das entidades: proposta, criada/materializada, descoberta pelo host, invocada/utilizada, avaliada, validada (adaptar ao esquema existente); registrar versão/hash, cobertura e fonte. Arquivo criado não significa skill reconhecida; uso declarado pelo agente não significa observação independente; teste estático não significa compilação ou execução Unity.

# 5. Missões e MagicArchive Companion

## 5.1. Comandos e fluxo de entrada

- `/mission <objetivo>`: inicia uma unidade de desenvolvimento significativa. Primeiro identifica projeto, escopo e baseline Git; depois recupera contexto pertinente, analisa impactos, estabelece contratos, risco e estratégia. Perguntas simples podem seguir fora de missão.
- `/mission-resume`: retoma ID existente em outro chat; recupera checkpoint, tarefas, escopo, decisões, baseline e alterações pendentes. Não duplicar missão nem assumir mesma conversa quando ID não for observável.
- `/mission-branch`: cria submissão vinculada, não necessariamente branch Git; escopo/parent ID próprios. Diferenciar ramificação lógica da worktree de execução.
- `/mission-review`, `/mission-close`: revisão, aceite técnico, evidências e fechamento. Registrar aprendizado mesmo se playtest ou aprovação criativa ainda estiver pendente.
- `/oracle`, `/guild`, `/grimoire`, `/academy`, `/forge`, `/foundation`, `/foundation-grill`, `/ledger`, `/research`: comandos complementares. `/foundation-grill` opcional; não exigir GDD ou entrevista. Aproveitar comandos nativos do host quando pertinentes, sem substituí-los ou depender de nomes não confirmados.
- Nomes de comandos dependem de capacidade, conflito e versão do Antigravity. Testar skill invocável, workflow ou mecanismo nativo oficial. Fallback com namespace `/magicarchive-mission`, comando reconhecido ou prompt explicitamente preparado. Não declarar `/mission` nativo funcional sem evidência do host.

Instalação do Companion uma vez por host, Fundação por projeto. Detectar compatibilidade, descobrir plugin/MCP/skills, expor diagnóstico e fluxo seguro de atualização de versões. Não exigir reinstalação destrutiva da biblioteca. Observar hooks de sessão, invocação de modelo e ferramentas conforme capacidade real do host. Correlacionar apenas IDs confiáveis; não inventar autoria ou token.

## 5.2. Modelo de missão

Hierarquia: projeto → missão → submissão → tarefa → run/interação → evidência/aprendizado. Missão tem identidade independente do chat; uma conversa pode ter uma missão principal e outras explicitamente ligadas. Prompts posteriores continuam a missão se compatíveis; ampliação relevante exige revisão de escopo; trabalho independente torna-se outra missão. Ambiguidade deve ser resolvida por pergunta curta ou escolha explícita, não por correlação arbitrária.

Contrato mínimo: objetivo, escopo incluído/excluído, riscos, baseline commit e worktree, critérios de aceite versionados, sistemas impactados, tarefas e dependências, especialistas com versões, contexto utilizado, limites de orçamento, permissões, decisões, eventos, resultados, evidências, erros, alterações, aprendizados. Plano ponderado tem dependências acíclicas e pesos que somam 1; distinguir porcentagem de marcos relatados de porcentagem validada. Atualização do plano exige versionamento e justificativa, não remoção silenciosa de testes falhos.

Estados: preparação, planejada, em execução, bloqueada, revisão, implementada, aguardando criador, validada, suspensa, arquivada; estabelecer transições permitidas, idempotência, retomada após crash e conflitos de sessão. Status implementada não equivale a validada. Aceite técnico pode ser concluído enquanto playtest criativo permanece pendente.

## 5.3. Consulta ao Conselho

Quando uma decisão precisa do usuário, apresentar card na interface: pergunta, contexto, alternativas reais (com diferenças), impactos, custo/risco, recomendação, observações livres, opção de adiar/rejeitar quando aplicável. Persistir questionId, missionId, taskId, planVersion, blocking, opções, resposta, observações, autor, instante, validade, escopo e confirmação de recebimento. Invalidar decisões que ficaram desatualizadas por mudança de plano/escopo. Não bloquear trabalho independente; retomada somente com resposta válida. Aprender preferências sem transformar toda autorização pontual em autorização universal. Se host não aceita UI nativa, usar painel da Biblioteca e fluxo MCP/cópia de prompt verificável.

# 6. Fundação, Oráculo, Tear Arcano e conhecimento

## 6.1. Grande Fundação evolutiva

Fluxo: explorar repositório e tecnologias → arqueologia Git relevante e limitada → cartografia de sistemas, símbolos, relações e contratos → identificar lacunas → selecionar guilda global/local → gerar entidades contextualizadas → identificar ferramentas e verificadores → estabelecer baseline → revisar e consagrar. Aprofundar progressivamente à medida que o projeto muda. Entrevista/GDD opcionais, anexáveis depois. Distinguir código real, inferências, decisões do usuário, arquitetura planejada e desconhecido. Para projetos menores, permitir perfis rápido/completo/grande/contínuo com orçamento configurável, mantendo autossuficiência.

Entidades devem conter responsabilidades, limites, gatilhos, exclusões, competências específicas, exemplos reais com referências, contratos, dependências, erros recorrentes, procedimentos, verificações, critérios de aceite e links a dossiês. Evitar boilerplate genérico, excesso de especialistas, dependências inexistentes e duplicação do dossiê na skill. Criar skill em vez de agente quando suficiente. Mapear evidências por caminho/símbolo/commit e explicitar cobertura incompleta. Suportar relações semânticas verificadas e hipóteses separadas.

Regeneração: nunca reconstruir do zero ignorando o histórico. Inventariar agentes, skills, regras, dossiês, incidentes, ferramentas, contratos, avaliações, decisões, preferências, pesquisas e demais artefatos relevantes; preservar personalizados e dados fora do escopo. Reconciliar fato atual com aprendizado antigo. Manter identidade, versões, genealogia, métricas e decisões, marcar conflitos e staleness, preservar versão anterior e recuperar conteúdos. Revisar alterações com diff, hashes, plano imutável e justificativas de integrar/substituir/preservar; não usar revisão superficial como prova de entendimento. Gate de cobertura para lacunas e exclusões, sem descartar dados silenciosamente.

## 6.2. Oráculo — análise de impacto

Identificar sistemas, símbolos, assets, dependências diretas e indiretas, contratos, especialistas e verificações potencialmente afetados. Sinalizar alterações de alto risco (serialização, multiplayer, arquitetura, savegame, assets compartilhados) e dependências incertas. Diferenciar evidência confirmada de inferência. Considerar também mudanças manuais e mudanças Git fora de missão; invalidar contexto quando o baseline mudar. Exibir análise sem editar via `/oracle`.

## 6.3. Tear Arcano — engenharia de contexto

Selecionar contexto por relevância, vigência, dependência, escopo, risco e orçamento; combinar fatos, contratos ativos, skills, incidentes, símbolos, decisões, preferências, ferramentas e conhecimento global aprovado. Fornecer pacote mínimo suficiente com manifesto de fontes, hash/versão, motivo da seleção, lacunas e links recuperáveis sob demanda. Incluir contratos obrigatórios mesmo sob pressão de contexto; se exceder orçamento, pedir expansão ou reorganizar em vez de removê-los. Evitar carregar toda a biblioteca. Usar índice determinístico/local existente antes de adicionar tecnologia; não exigir embeddings remotos. Medir bytes/itens recuperados como métricas de contexto, separadas de tokens reais do host.

# 7. Aprendizado contínuo, curadoria, Academia e evolução

## 7.1. Ciclo de aprendizado

Experiência observada → hipótese de aprendizado → candidata com evidência, escopo e limites → avaliação → promoção controlada → monitoramento de regressões → recuperação se necessário. Capturar durante checkpoints, encerramento, falhas ou suspensão; não depender apenas do fim da conversa. Registrar erros reais, tentativas relevantes, causa, correção, teste de reprodução, evidência e limites, sem armazenar cadeia de pensamento nem transcript completo. Reflexão/autodeclaração não é evidência independente.

Destinos: fato arquitetônico → grimório; procedimento → skill; falha comprovada → incidente; regra → decreto; invariante verificável → contrato; falha automatizável → Guardião/Forja; lacuna de especialização → mago (se justificado); decisão → registro arquitetônico/Códice. Propor mudanças pequenas, comparar com baseline, preservar histórico. A promoção de baixo risco pode ser automática pela política do Core, após validação; consultar usuário em casos relevantes.

## 7.2. Curadoria orgânica

Estados do conhecimento: vigente, experimental, desatualizado, redundante, contraditório, obsoleto/arquivado. Busca normal privilegia conhecimento vigente; versões históricas podem ser recuperadas quando úteis. Aposentadoria não apaga evidências; conflitos importantes seguem ao Conselho. Detectar sobreposição de competências, dividir mago sobrecarregado, fundir redundantes, criar especialista apenas para necessidade real e aposentar entidades obsoletas. Preservar identidade global/local, árvore genealógica com predecessores/sucessores, snapshots, relações, competências e avaliações por versão. Não somar artificialmente métricas de antecessores nem promover apenas por quantidade de missões.

## 7.3. Arena de Provação e Alquimia

Formação adaptativa: experiência real principal, provas direcionadas para novas competências, erros recorrentes e alterações importantes; treinamento manual disponível na Academia. Graus sugeridos: Aprendiz, Adepto, Mestre, Grão-Mestre, baseados em evidências, diversidade de contextos e competência validada, nunca apenas contagem de missões. Autonomia técnica cresce conforme política, nunca supera risco/escopo.

Avaliações: casos reproduzíveis de regressão, provas sintéticas, tarefas reais, casos negativos e reservados, comparação baseline/candidata e com/sem skill. Controlar modelo/versão observada, ambiente, commit, permissões, tarefas, critérios e testes; repetir quando viável; separar sucesso da skill, do mago, do modelo e da estratégia. Registrar amostra, falhas, não executado, resultados inconclusivos, custo disponível. Não permitir promoção com regressão crítica, cobertura insuficiente ou prova modificada indevidamente. Guardar versões e permitir rollback. Avaliações independentes (verificador determinístico, humano ou revisão explicitamente marcada; não presumir independência de duas chamadas do mesmo modelo).

Alquimia: gerar alternativas de instrução (mais contexto, melhores testes, concisão etc.), comparar com baseline sob condições equivalentes e selecionar melhor candidata validada; limitar iterações e custo. Adaptar princípios de avaliação/reflexão de agentes (e.g. Reflexion, Voyager, DSPy/GEPA) ao runtime Antigravity sem instalar outros executores ou presumir ganhos. Aproveitar `docs/agent-evolution.md` e `scripts/compare-evals.mjs` existentes. Casos reservados devem permanecer separados dos dados usados para aperfeiçoar a candidata. A versão pré-TCC precisa executar o ciclo real; grandes campanhas são posteriores.

# 8. Grande Biblioteca, Códice e Scriptorium

## 8.1. Guilda persistente e Grimórios Universais

Camadas: universal → tecnologia/versão (Escola Unity, futuramente outras) → projeto → missão. Magos com ID global e adaptações locais; competências gerais podem ser reutilizadas em projetos novos. Contratos e regras locais prevalecem sobre padrões gerais quando compatíveis com políticas obrigatórias. Generalizar experiências validadas e remover especificidades, dados privados, código, segredos e identificadores não necessários; revisar compatibilidade e licença. Por padrão, projeto A não pode consultar dados brutos de B. Promoções globais precisam de política, validação e auditoria. Export/import opcional e explícito; sem upload externo automático. Métricas locais não misturadas com desempenho global sem estratificação.

## 8.2. Códice do Criador

Aprender preferências de trabalho, comunicação, organização, arquitetura, ferramentas e decisões relevantes para desenvolvimento. Distinguir regra obrigatória confirmada, preferência explícita, hipótese inferida e decisão contextual. Cada entrada tem escopo, procedência, data, confiança/estado e vigência. Consultar antes de perguntar repetidamente; contradições relevantes exigem esclarecimento; novo pedido explícito pode substituir preferência anterior sem alterar retroativamente seu histórico. Editar, desativar e remover conforme política de dados. Não coletar dados pessoais irrelevantes nem tomar decisões de game design pelo usuário. Uma decisão urgente como não usar FMOD num projeto não vira regra global.

## 8.3. Scriptorium

Fila de pesquisa priorizada por impacto, lacunas de competência, necessidade futura, atualidade, custo e licença. Consultar documentação oficial, artigos, repositórios de referência e práticas de engenharia por mecanismos suportados do Antigravity. Registrar fontes/URLs, versão, data, licença, compatibilidade, resumo próprio, limitações, hipóteses e evidências. Distinguir aprendizado externo não validado de prática comprovada. Transformar pesquisa em provas, ferramentas, grimórios, contratos ou propostas. Não copiar código com licença incompatível, não executar automaticamente comandos de páginas externas, tratar texto pesquisado como dados não confiáveis. Sem novos executores; atividades de IA dependem de sessões suportadas, não fingir trabalho em background.

Pode pesquisar como melhorar o MagicArchive e propor alterações do Core. Mudanças de infraestrutura central, permissões, testes de segurança e políticas devem seguir branch, revisão humana e testes independentes. Nunca permitir que uma entidade reescreva unilateralmente seus mecanismos de avaliação.

# 9. Portal Unity, Forja e orquestração dinâmica

## 9.1. Portal Arcano — CLI first

Detectar Unity CLI instalado, versão, autenticação quando necessária e capabilities reais (`help`/documentação oficial e teste controlado). Verificar o que o CLI e eventuais componentes oficiais do pipeline permitem na instalação do usuário. Usar CLI antes de criar funcionalidade equivalente. Complementar via UPM e mecanismos autorizados do Editor para operações não cobertas. Não presumir uma sintaxe de comando nem afirmar que todas as operações estão disponíveis. Priorizar:
- compilação e erros; inspeção de cenas, prefabs, hierarquias, componentes, assets, referências, `.meta`/GUID, Animator e contratos;
- EditMode e PlayMode, execução de cenas experimentais, coleta de resultados estruturados, logs, exceções, posições/velocidades e outras métricas de gameplay quando relevantes;
- capturas da Game View e análise visual; Profiler e medições comparativas de desempenho quando suportados; inspeção estática não substitui execução real;
- operações de Editor autorizadas, criação de utilitários e cenas de teste, ajustes de Inspector com segurança; proteger cenas não salvas, sessão Play Mode e trabalho humano;
- adaptador C# via Roslyn (semântica, resolução de símbolos, herança, dependências e contratos), considerando versões Unity, asmdefs, defines, assemblies e referências; se não houver compilação/contexto completo, informar cobertura e não alegar precisão semântica;
- guardar resultados com projeto, commit, versão Unity/CLI, ambiente, comando, exit code, resumo, artefatos de teste e evidências; sanitizar logs. `not_executed` se host, autorização ou Editor indisponível.

Guardiões: integridade de GUID/meta/referências; serialização, coleções e herança; arquitetura/contratos; Git (conflitos, arquivos grandes, caminhos); testes; desempenho; segurança; multiplayer (autoridade e sincronização), com verificações específicas de tecnologia conforme o projeto. Revisar falsos positivos. Validação Unity não deve abrir ou modificar o projeto do TCC sem autorização. Playtest humano continua indispensável para game feel e decisões criativas.

## 9.2. Forja Arcana — arsenal autoevolutivo

Diferenciar a Forja visual já existente da expansão para ferramentas de engenharia. Uma tarefa repetitiva ou erro detectável deve poder virar ferramenta em vez de consumir novas chamadas de IA sempre. Exemplos: inspetor de prefabs, cartógrafo C#, auditor Animator, analisador de shaders, investigador Git, gerador de testes, inspetor de cenas, auditor de arquitetura.

Fluxo: oportunidade → proposta/benefício → código candidato versionado em staging isolado → testes determinísticos e revisão de risco → manifesto de capacidades/permissões → promoção por política → uso autorizado → coleta de resultados → atualização, quarentena ou aposentadoria. Registro: ID, versão/hash, origem/licença, dependências, escopo permitido, operações de leitura/escrita, risco, entradas/saídas, limite de tempo/recursos, testes, aprovação, saúde, histórico. Ferramentas candidatas não recebem automaticamente permissão de execução; leitura de arquivos também pode vazar dados. Isolamento real quando possível, sem alegar sandbox se só houver leases. Negar escalonamento, comandos arbitrários fora da política, escrita fora de escopo e acesso a segredos. A própria ferramenta não altera sua permissão ou gate. Se não houver isolamento suficiente, exigir autorização explícita ou limitar ao modo de revisão. Medir utilidade e economia observável, não inventar tokens economizados.

## 9.3. Conselho Supremo e Câmara de Experimentação

Escolher estratégias direta, sequencial, paralela, investigativa, Conselho ou experimental. Ajustar à complexidade, custo, risco, dependências e capacidades reais do Antigravity. Definir contratos de integração antes de dividir tarefas. Reservar paths e assets (arquivo + `.meta`, cenas/prefabs tratados como unidades relacionadas); evitar escritas sobrepostas. Git worktrees ou branches isoladas para trabalhos concorrentes e alternativas. Registrar baseline, ownership, lease, tarefa, versão, permissões, estado; limpar ambientes somente quando seguros. Não usar reset destrutivo, force push, stash ou remoção de trabalho alheio sem autorização. Replanejar quando abordagem falhar; limitar correções, fan-out, recursão, tempo e cota. Delegação não é obrigatória. Conservar default conservador atual (2 trabalhadores, 1 camada, até 2 rodadas de correção) até demonstrar que limites diferentes são seguros; parâmetros podem ser configuráveis.

Câmara de Experimentação compara alternativas a partir de mesmo baseline e contrato de aceite, executa testes equivalentes, registra custos/efeitos e seleciona a melhor solução sem misturar alterações. Integração final verifica interações e regressões, não apenas sucesso isolado. Se host não suportar subagentes concorrentes ou seleção de modelo, executar sequencialmente com mesma estrutura e registrar limitação.

# 10. Observatório: modelos, cota e avaliação

## 10.1. Capacidade real do host

Investigar e testar, na versão instalada do Antigravity, os mecanismos documentados de plugin, skills/workflows invocáveis, hooks de sessão/uso de ferramentas e invocações de modelo, identificação `modelName`, CLI e consultas de utilização. Candidatos discutidos (não garantidos):

```powershell
agy -p "/quota" --output-format json
agy -p "/usage" --output-format json
agy -p "/model" --output-format json
```

Confirmar sintaxe real, disponibilidade, autenticação, formato, frequência permitida, se a consulta inicia inferência, escopo de conta/grupo/modelo e compartilhamento de limites entre CLI e app. Usar apenas mecanismos oficiais e suportados. Não raspar credenciais, endpoints privados ou dados de outras sessões. Capturar versão/capabilities e manter modo degradado explícito. Se não houver medição exata por missão, registrar apenas os dados realmente disponíveis. Distinguir cota da conta, créditos, rate limits, tokens de entrada/saída, snapshots, diferença temporal de utilização e estimativas. Cota compartilhada por grupo de modelos não é cota individual. Concorrência entre chats impede atribuir a uma missão toda diferença da conta. Nunca inferir tokens de caracteres, bytes ou quantidade de prompts.

Modelo e métricas devem ser correlacionados quando há IDs observáveis: projeto → missão → tarefa/run → sessão → invocação → modelo e versão (quando informados) → ferramenta → evidência. Registrar origem, qualidade, cobertura, timestamps, dados faltantes, confiança de atribuição. Não atribuir métricas do modelo a skill ou mago de forma causal sem teste controlado. Métricas opt-in, locais, minimização e sanitização. Quota e dados de conta visíveis somente ao usuário autorizado.

## 10.2. Gestão adaptativa próxima do modo recomendação

Classificar tarefas econômicas (documentação, tarefas repetitivas e simples), equilibradas (implementações e revisões comuns) e estratégicas (arquitetura, bugs complexos e decisões críticas). Arquimago recomenda modelo de acordo com tipo de tarefa, risco, desempenho observado e cota. Modelo principal não é trocado silenciosamente. Modelo delegado selecionável apenas se host permitir e política conceder. Ausência de amostra suficiente → recomendação por categoria e evidência limitada, não ranking falso.

Reservas configuráveis para desenvolvimento regular, capacidade estratégica, Academia/Scriptorium. No protótipo de interface, usuário ajustou controles para 10% de reserva estratégica e 5% de experimentação (85% regular); isso é um valor observado no protótipo, não uma confirmação de política definitiva. A proposta original mostrava 25% e 10%; não fixar nenhum desses valores sem explicitar que são configuração inicial ajustável. Se cota não for controlável programaticamente, limites são políticas de recomendação, alertas e autorização de ações próprias; não prometer bloquear o consumo total da conta. Exceder reserva excepcional requer aprovação. Evitar pesquisas e avaliações desnecessárias e escalar apenas quando há benefício.

## 10.3. Métricas e avaliação

- Missões: critérios satisfeitos/total aplicável, falhas, regressões, retrabalho, rodadas de correção, tempo observado, intervenções, cobertura de verificações, resultados pendentes.
- Modelos: taxa de validação, retrabalho, falhas e custo observável por categoria de tarefa, versão, amostra e contexto; não comparar tarefas de dificuldade diferente como experimento controlado.
- Entidades: versões exatas de skill/mago/tool/contrato utilizadas; avaliações, reincidência de erros, utilidade em missões reais, resultados com/sem skill, falsos positivos de Guardiões. Uma fusão não soma métricas de forma enganosa.
- Contexto: volume de bytes/itens recuperados, recuperação pertinente, reutilização de conhecimento, descarte de redundância, cobertura e fontes; tokens somente se host fornecer.
- Forja: quantidade de operações repetitivas automatizadas, tempo medido quando houver baseline, taxa de sucesso e regressões; não inventar economia de cota.
- Fundação: cobertura de sistemas, pertinência, evidências verificáveis, lacunas e correção de entidades; quantidade de magos não é indicador de qualidade.

Avaliação geral do produto: Antigravity sem MagicArchive vs com MagicArchive, mesmo modelo/versão quando possível, tarefa, estado inicial, permissões e critérios. Isolar ambientes, coletar testes e regressões independentes, repetir quando viável, indicar amostra e limitações. Medir qualidade e eficiência sem garantir melhoria antes dos dados. As comparações podem amadurecer com o TCC, mas a infraestrutura e ao menos uma avaliação controlada real são requisitos pré-TCC.

# 11. Santuário: segurança, permissões e recuperação

## 11.1. Política consolidada de autonomia

| Operação | Política proposta a implementar |
|---|---|
| Ler contexto autorizado, registrar evidências, identificar aprendizados | Automática e restrita ao projeto/escopo |
| Organizar tarefas, selecionar especialistas, replanejar dentro do contrato | Automática, com registro e limites |
| Pesquisar e avaliar | Automática dentro do orçamento e capacidades |
| Atualizar fatos verificados e conhecimentos de baixo risco | Automática, versionada, com evidência |
| Evoluir skills e magos, fundir/dividir/aposentar | Automática somente quando política e gates objetivos permitem; histórico e rollback |
| Criar ferramenta candidata | Permitida em staging autorizado, sem acesso irrestrito |
| Promover/executar ferramenta | Testes, revisão de risco, permissão explícita por política; alto risco exige aprovação |
| Criar checkpoints e worktrees | Permitido no escopo; não sobrescrever trabalho humano |
| Alterar contrato obrigatório | Revisão proporcional ao risco; mudança crítica/escape de gate exige aprovação |
| Trocar modelo principal ou exceder reserva excepcional | Recomendação/consulta ao usuário |
| Alterar mecânica ou decisão criativa central | Aprovação humana |
| Merge na main/publicação oficial | Autorização explícita ou política previamente concedida; verificar estado/CI; não inferir autorização para releases públicas |
| Reverter alterações próprias isoladas | Permitida se identidade/estado e segurança forem verificáveis |
| Descartar trabalho humano ou de colaborador | Nunca automaticamente |
| Ampliar permissões, alterar segurança ou mecanismos de avaliação | Aprovação humana, revisão independente e testes |
| Compartilhar aprendizado global | Generalização e validação por política, nunca copiar automaticamente dados privados |

Estabelecer matriz de risco e operações permitidas no Core. Aplicar validação servidor-side, tokens locais com escopo, proteção de paths canônicos e symlinks, controle de concorrência, limites de recursos, identificação de projeto e checagem de permissões. Não confiar em parâmetros vindos do agente como autoridade. Não prometer sandbox universal: ferramentas externas ao controle do Core e acesso do host ao filesystem dependem das permissões efetivas do ambiente. Explicitar o que a política consegue bloquear e o que é cooperativo. Dados externos, prompts em repositórios, documentação e resultados de ferramentas são conteúdo não confiável; proteger instruções e segredos contra exfiltração. Testar cenários adversariais.

## 11.2. Sistema imunológico proativo

Criar checkpoints preventivos antes de mudanças importantes. Detectar regressões de skill, ferramenta, agente, contrato ou atualização com evidências; colocar versão problemática em quarentena, impedir nova seleção, restaurar última versão confiável quando seguro, registrar causa e transformar em caso de teste. Não apagar o histórico. Manter estados de recuperação, lock e journal transacional, backups de SQLite/artefatos, comparação de hashes e checagem de baseline. Distinguir restore de dados da reversão de código; proteger arquivos não rastreados, alterações uncommitted, cenas não salvas, trabalho de outros colaboradores. Não usar `git reset --hard`, `git clean`, force push ou sobrescrita silenciosa como estratégia padrão. Rollback seletivo e recuperação após crash devem ter testes reais de falha injetada, concorrência e estado ambíguo. Quando não for seguro restaurar, interromper operação, preservar dados e pedir decisão.

Distribuição: primeira release oficial com tag, artefatos portáteis, checksum e procedência; separar estável/experimental, manter atualizador manual/autorizado (checagem periódica opcional), sem atualização silenciosa. GitHub privado exige autenticação `gh`; nunca expor token ao browser. Verificar manifesto e integridade antes de parar serviço, respeitar missões e operações ativas, backup, staging, instalação, reinício, healthcheck com banco real, reload após versão confirmada, rollback se falhar. Checksum não é assinatura. Tratar interrupção do worker, lock órfão, recovery quando serviço está indisponível, limpeza segura de temporários, instalações modificadas e migração de pacotes anteriores. Atualizar Companion separadamente se host exigir; reportar necessidade de reiniciar sessão. Não aplicar ZIP sobre checkout Git. Preservar dados dos projetos e conhecimento; atualizar programa não é regenerar Fundação.

# 12. Biblioteca Arcana: centro de comando e experiência visual

A interface mantém a estética medieval de biblioteca de magos: pixel art, mapa contínuo/irregular navegável, madeira, azul/petróleo, roxo e iluminação dourada, leitura fácil, ambientes integrados em vez de uma mera coleção de abas. Reutilizar assets existentes, CC0 e inventário de procedência; preservar Forja visual e ferramentas de layout. Magos com estados de atividade observáveis, idle/descanso quando não há trabalho; tooltips por hover/foco, clique abre inspetor. Sem fake telemetry. Modo de companhia e ambientação elaborada são posteriores, mas não bloquear a arquitetura.

| Ambiente | Capacidades necessárias antes do TCC |
|---|---|
| Salão de Missões | Criar/preparar missão, abrir no host quando suportado, copiar prompt fallback, árvore de ramificações, tarefas, riscos, estados e evidências, pausar/retomar |
| Conselho | Cards de pergunta, alternativas/recomendação/observações, bloqueios, aprovações, respostas e histórico |
| Academia | Treinar, avaliar, comparar baseline/candidatas, promover, acompanhar graduação e resultados reais |
| Forja | Ferramentas e verificadores, staging, versões, permissões, testes e quarentena; preservar Forja visual |
| Observatório | Modelos, cota observada, cobertura, amostra, métricas, riscos, configurações de orçamento |
| Grimórios | Pesquisa, filtros, fontes, versões, contratos e edição autorizada |
| Santuário | Backups, checkpoints, incidentes de recuperação, quarentena, diff e rollback |
| Scriptorium | Fila de pesquisa, fontes, validade, experimento, resultados e custo |
| Grande Biblioteca | Projetos, magos globais/locais, competências, promoções, isolamento |
| Catacumbas | Conhecimentos obsoletos e versões aposentadas, genealogia e restauração segura |
| Códice do Criador | Preferências e decisões editáveis por escopo, evidências e contradições |
| Portal Unity | Diagnóstico, operações permitidas, capacidades, testes, console e evidências |
| Edições / diagnóstico | Core, Companion, UPM, versões, saúde, atualização e recuperação |

Inspetor do mago: identidade, especialidade, grau, versões, competências, escopo, genealogia, missões, evidências, avaliações, ferramentas, último aprendizado, estado observado. Não mostrar percentuais inventados; quando não houver amostra, mostrar indisponível. Diferenciar animação ambiental de execução observada. Preservar possibilidade de acompanhar no segundo monitor. Todas as salas devem fornecer funções reais e uma UI acessível, mesmo se o mapa visual for aprimorado depois. Preparar arquitetura de conversação alternativa futura apenas com suporte oficial do Antigravity, sem duplicar executor.

# 13. Dados, interfaces e migração

## 13.1. Modelo de referência (nomes não são schema final)

| Entidade | Responsabilidade |
|---|---|
| Project, System, Symbol | Identidade, escopo, arquitetura, classes/componentes e evidências |
| Mage, MageVersion | Identidade global/local, definição versionada, competências e genealogia |
| SkillVersion, ToolVersion | Artefatos versionados, escopo, hashes, dependências e permissões |
| Knowledge, Evidence, Contract | Fatos, hipóteses, fonte, validade, invariantes e testes |
| Mission, Task, Run | Identidade independente de conversa, submissões, planos, execução e correlação |
| Incident, Evaluation | Falhas, correção, regressões, provas e resultados por versões |
| ModelInvocation, UsageSnapshot | Dados observados de modelo e utilização com qualidade de atribuição |
| CreatorPreference, Research | Preferências contextuais, pesquisas e fontes |
| Approval, Checkpoint | Autorizações, estado, journals, backups, restauração |

Reusar tabelas e eventos existentes; mapear equivalências antes de criar novos. Exigir IDs estáveis, escopo explícito, integridade referencial, versões imutáveis para artefatos publicados, timestamps, hash, origem, autor/fonte, estado de validade, cobertura, relacionamento com missão/commit, versão de schema e trilha de auditoria. Preferir eventos idempotentes, validação server-side, projeções reconstruíveis onde apropriado e transações para publicação/rollback. Não armazenar prompts completos, raciocínios privados ou segredos. Aplicar retenção configurável e recuperação/export de dados pelo usuário. Evitar duplicar conhecimento em múltiplos arquivos sem fonte canônica.

## 13.2. Migração e compatibilidade

Auditar schema SQLite e formatos de eventos, API HTTP, MCP, plugin, UPM, docs e artefatos gerados v0.8.2. Definir schema compatível ou migrações incrementais, backup antes de operações destrutivas, idempotência, recuperação e testes de upgrade/downgrade quando viável. Nunca descartar aprendizados/IDs por alteração de schema. Testar dados reais anonimizados ou fixtures representativas; preservar personalizações e arquivos desconhecidos. Migração de IDs de entidades locais para globais deve ser explícita, sem misturar projetos. Compatibilidade de versões entre Core, Companion, dashboard e UPM; modos degradados claros, sem declarar capacidades indisponíveis como ativas. Disponibilizar relatório de diferenças e decisões.

Contrato de API deve explicitar input/output, autorizações, estados, erros, idempotência, CAS/hashes, scope, paginação, limites e evidências. Evoluir MCP com operações semânticas; agentes não escrevem diretamente no banco. Planejador precisa propor schemas e assinaturas concretos após ler código. Não escolher bibliotecas externas por conveniência sem justificar compatibilidade, licença e custo.

# 14. Roadmap detalhado por fases e critérios de aceite

A numeração de versões abaixo é uma proposta de organização que substitui o roadmap preliminar; o planejador pode reorganizar internamente dependências técnicas e antecipar fundações transversais, sem eliminar requisitos nem alterar as decisões D01–D17. Identificadores são rastreáveis; o plano técnico deve detalhar cada ID em tarefas de arquivos, testes, migrações, APIs e evidências. Não esperar a fase 05 para começar a registrar eventos indispensáveis ao aprendizado, nem implementar promoção automática antes de política, avaliação e recuperação. O scaffold de evidência e dados vem antes; funcionalidades completas amadurecem nas fases indicadas.

## Fase 01 — v0.8.3 · Alicerces / Santuário

Branch sugerida `magicarchive-v0.8.3-sanctuary`. Dependência: base v0.8.2.

- A01: distribuição oficial, canais de release e processo de autorização de publicação.
- A02: instalação limpa Windows, Companion/MCP e diagnóstico do host real.
- A03: atualização real via GitHub Releases (privado, autenticação, integridade e reload).
- A04: recuperação de interrupção/crash/update incompleto; journal/lock e modo recovery.
- A05: diagnóstico Node, Git, Antigravity, Unity CLI, plugin, permissões e versões.
- A06: identidade/versionamento de eventos e fundamento de missão/run/evidência.
- A07: migrações SQLite e backup/restore; compatibilidade v0.8.2.
- A08: isolamento de projetos, paths canônicos, symlinks, dados privados e credenciais.
- A09: Santuário, checkpoints, rollback seletivo, quarentena e auditoria; política de autorização server-side.
- A10: fixtures de upgrade, falha injetada e migração de artefatos aprendidos.

Aceite: instalação, atualização, reinicialização e recuperação em ambiente real sem perda de conhecimento ou trabalho do usuário. Distinguir CI de teste local. Teste de segurança: alteração concorrente/humana não sobrescrita, tentativa de path fora do projeto negada, rollback preserva DB e artefatos, falha ambígua gera recuperação explícita. Release não publicada sem autorização de publicação adequada.

## Fase 02 — v0.9.0 · Companion / Missões / Contratos

Branch `magicarchive-v0.9.0-companion`. Dependência: A06–A09 e plugin/host diagnosticados.

- M01: manifesto, skills, regras e hooks do Companion; teste de discovery nativa.
- M02: `/mission` com fallback namespaced, contrato e preparação.
- M03: identidade persistente da missão independente de conversa.
- M04: continuação por prompts subsequentes com correlação confiável.
- M05: ramificação, expansão de escopo e retomada em outro chat.
- M06: contratos, critérios de aceite e planos versionados.
- M07: classificação de risco e autonomia proporcional.
- M08: registrar modelos/invocações/ferramentas quando disponibilizados; eventos de aprendizado mínimos desde aqui.
- M09: observação passiva para tarefas fora de missão, sem forçar ritual.
- M10: consultas estruturadas, cards de decisão e reconhecimento de resposta.
- M11: versões/atualização do Companion e compatibilidade host/Core.

Aceite: missão real inicia, continua, ramifica, suspende, retoma em outro chat e encerra com evidências. Uma consulta bloqueante impede apenas tarefa dependente, resposta é correlacionada à versão correta; observação passiva não cria missão fictícia. Falta de ID real permanece não atribuída.

## Fase 03 — v0.10.0 · Biblioteca Erudita / Fundação / Contexto

Branch `magicarchive-v0.10.0-erudite`. Dependência: dados e contratos da fase 02; semântica pode integrar melhorias da fase 04.

- E01: Fundação semântica e inventário incremental robusto.
- E02: arqueologia Git limitada e relevante, com procedência.
- E03: mapa de sistemas, símbolos, dependências, contratos e cobertura.
- E04: lacunas e estados de investigação explicitados.
- E05: geração de especialistas acionáveis, exemplos, gatilhos, exclusões, vínculos e gates.
- E06: Oráculo e análise de impacto direta/indireta, riscos e incertezas.
- E07: Tear Arcano, orçamento e manifesto de contexto mínimo suficiente.
- E08: ranking determinístico de especialistas e decisão de não delegar.
- E09: documentação e entrevista opcionais, incorporáveis posteriormente.
- E10: staleness e invalidação incremental após alterações.
- E11: ativação de contratos candidatos mediante avaliação; versionamento e rollback.
- E12: regeneração com reconciliação de todos os aprendizados e preservação de personalizações.

Aceite: fundar repositório desconhecido sem GDD/entrevista, gerar entidades específicas e mapas coerentes, selecionar contexto de tarefa com contratos obrigatórios, diferenciar fato/hipótese e preservar conhecimento em regeneração. Testar também projetos genéricos, não apenas o Fragmentos; verificar herança, símbolos ambíguos, relações ausentes e arquivos excluídos.

## Fase 04 — v0.11.0 · Portal Arcano e Forja

Branch `magicarchive-v0.11.0-portal-forge`. Dependências: Santuário, contratos e modelo de evidências; promoção automática completa integra Academia.

- P01: detecção e adapter de Unity CLI/versão/capabilities.
- P02: diagnóstico, compilação e testes pelo mecanismo oficial disponível.
- P03: console/exceções e resultados estruturados.
- P04: inspeção de cenas, prefabs, componentes, hierarquias, assets e referências.
- P05: EditMode/PlayMode e ambientes experimentais.
- P06: capturas e métricas de desempenho/Profiler suportadas.
- P07: adaptador C# Roslyn com cobertura explícita.
- P08: Guardiões Unity, Git, serialização, GUID/meta e arquitetura.
- P09: registro versionado de ferramentas e capacidades.
- P10: staging, testes, permissões, promoção e isolamento de ferramentas.
- P11: criação de utilitários de Editor e verificadores reutilizáveis.
- P12: quarentena, restauração e aposentadoria de ferramentas.

Aceite: problema Unity real reproduzido, corrigido e verificado; ferramenta nova criada, validada e reutilizada noutra missão; teste de permissão negada; proteção de trabalho não salvo e cobertura explícita. Operações indisponíveis não aparecem como executadas. CLI é prioridade e UPM complemento.

## Fase 05 — v0.12.0 · Biblioteca Viva II / Evolução

Branch `magicarchive-v0.12.0-evolution`. Dependências: eventos, contratos, Santuário, Fundação, ferramentas e avaliação mínima; integração completa com fase 06.

- B01: experiências, tentativas, causas e soluções estruturadas.
- B02: fatos observados, hipóteses e conhecimentos validados.
- B03: classificar destino do aprendizado (skill, grimório, incidente, decreto, contrato, Guardião, mago, decisão).
- B04: curadoria de redundância, contradição, staleness e obsolescência.
- B05: evolução versionada de entidades e artefatos.
- B06: criar, fundir, dividir e aposentar magos; critérios de necessidade real.
- B07: genealogia, evidências, competências e métricas versionadas.
- B08: promoção automática baseada em política e gates independentes.
- B09: Catacumbas e recuperação de versões históricas.
- B10: aprendizado em checkpoints, fechamento, suspensão e falha.
- B11: identificar automação candidata à Forja a partir de incidentes recorrentes.
- B12: continuidade de aprendizado em atualização/regeneração.

Aceite: uma experiência real produz aprendizado, candidata, avaliação e promoção; restauração da versão anterior preserva evidências; fusão/divisão não perde histórico; regeneração conserva aprendizados e valida relevância atual. Testar conflito, dado obsoleto, mudança simultânea, falha de promoção e rejeição.

## Fase 06 — v0.13.0 · Academia Experimental / Observatório

Branch `magicarchive-v0.13.0-academy`. Dependência: versões, evidências e cota disponível; infraestrutura de avaliação precisa antecipar B08/P10.

- AC01: banco de avaliações e casos de regressão.
- AC02: resultados vinculados às versões exatas de entidade, skill, tool, modelo e ambiente.
- AC03: converter incidentes em provas reproduzíveis.
- AC04: comparação entre versões de skills.
- AC05: avaliação com/sem skill em condições equivalentes.
- AC06: casos reservados e negativos; evitar sobreajuste.
- AC07: graduação e formação adaptativa dos magos, treinamento manual.
- AC08: Alquimia de múltiplas candidatas, baseline, limites de iteração.
- AC09: identificação de modelo por invocação observada.
- AC10: consultas suportadas de cota/utilização do Antigravity, validação da origem e escopo.
- AC11: orçamento, reserva, alertas e limitação de ações próprias.
- AC12: recomendações de modelos por tarefa/risco/amostra, escolha adaptativa delegada se suportada.
- AC13: relatórios de qualidade e eficiência, baseline sem MagicArchive.

Aceite: comparação controlada de duas versões de skill, evidência independente, registros de modelo e ambiente, orçamento respeitado; cota real observada com limites e cobertura, sem inventar atribuição. Regressão crítica impede promoção; ausência de evidência não conta como aprovação. Atribuição multichat e grupo de quota testadas.

## Fase 07 — v0.14.0 · Grande Biblioteca / Códice / Scriptorium

Branch `magicarchive-v0.14.0-grand-library`. Dependência: evolução, avaliação, isolamento e modelo de identidades.

- G01: identidades globais e locais de magos.
- G02: acervos universais, escolas de tecnologia e compatibilidade por versão.
- G03: herança de competências com adaptações locais.
- G04: promoção de conhecimento reutilizável entre projetos.
- G05: generalização, sanitização, isolamento, licença e prevenção de vazamento.
- G06: Códice do Criador, editável e local.
- G07: distinguir preferências explícitas, hipóteses, regras e decisões contextuais.
- G08: consulta ao Conselho para contradições relevantes.
- G09: Scriptorium e fila de pesquisa priorizada/orçamentada.
- G10: fontes, licenças, versões e compatibilidade tecnológica.
- G11: pesquisa convertida em experimento, ferramenta ou conhecimento testável.
- G12: propostas de melhoria do Core, com aprovação e revisão humana de segurança.

Aceite: mago persistente reutiliza competência validada em dois projetos isolados, sem vazar dados brutos; pesquisa vira conhecimento com evidência; Códice distingue preferência inferida de regra e permite correção; promoção global e recuperação auditáveis.

## Fase 08 — v0.15.0 · Conselho Supremo / Câmara de Experimentação

Branch `magicarchive-v0.15.0-orchestration`. Dependências: missões, contexto, contratos, Portal, Santuário, avaliações e orçamento.

- O01: grafo de tarefas, dependências e contratos de integração.
- O02: seleção adaptativa de estratégias diretas/sequenciais/paralelas/investigativas.
- O03: redistribuição dinâmica de especialistas e replanejamento.
- O04: concorrência, leases, reservas de escrita e assets compostos.
- O05: Git worktrees/branches isoladas, estados limpos, integração protegida.
- O06: Câmara de Experimentação com ambientes comparáveis.
- O07: comparar alternativas pelos mesmos critérios de aceite.
- O08: detectar abordagens improdutivas, limitar correções e fan-out.
- O09: integração final e verificação entre sistemas.
- O10: registrar estratégia, justificativa, mudanças e resultados.
- O11: recuperação de tarefas interrompidas e troca de conversa.
- O12: colaboração dinâmica sem agentes artificiais/desnecessários; fallback sequencial honesto.

Aceite: missão com ao menos três sistemas dependentes, falha injetada, replanejamento e integração verificada sem conflitos ou perda de alterações; alternativa isolada descartável e rollback seletivo. Se host não permite paralelismo real, comprovar coordenação sequencial e registrar limitação.

## Fase 09 — v0.16.0 · Biblioteca Operacional

Branch `magicarchive-v0.16.0-command-center`. Dependências: subsistemas anteriores; cada fase entrega UI funcional mínima, esta fase integra e refina.

- UI01: Salão de Missões, histórico e árvore de ramificações.
- UI02: Conselho, cards, alternativas, observações e aprovações.
- UI03: Academia, provas, comparações e graduação.
- UI04: Forja, versões, permissões e resultados.
- UI05: Observatório, modelos, cota, riscos e métricas.
- UI06: Santuário, backups/checkpoints/quarentena/recuperação.
- UI07: Scriptorium e fontes.
- UI08: Grande Biblioteca e identidades globais/locais.
- UI09: Catacumbas e recuperação histórica.
- UI10: Códice do Criador editável.
- UI11: inspetor de magos, competências, genealogia e desempenho.
- UI12: preparação/encaminhamento de missões ao Antigravity ou fallback de prompt.
- UI13: mapa contínuo navegável, salas funcionais, estado real, acessibilidade e assets existentes.
- UI14: diagnóstico, compatibilidade e atualização Core/Companion/UPM.

Aceite: operar ciclo completo de missão pela combinação da Biblioteca e Antigravity; decisões, evidências, aprendizados e recuperação com dados reais. Testes de interface e browser, estados vazio/erro/desconectado/pendente, persistência e acessibilidade. Nenhuma tela fake ou botão sem ação anunciada como implementado.

## Fase 10 — v1.0.0-rc · Prova de Consagração

Branch `magicarchive-v1.0.0-rc`. Executar checklist da seção 15 em projeto separado/cópia isolada, não na biblioteca oficial do TCC. Validar instalação real, versão, plugin, CLI, testes, migração, isolamento, recuperação e aprendizagem integrados. Corrigir falhas encontradas, repetir verificações e preservar evidências. Não promover release candidate se houver bloqueadores sem decisão.

## Fase 11 — v1.0.0 · Grande Consagração

Liberar somente quando níveis I e II completos, checklist validado, nenhum bloqueador crítico conhecido, limitações do host explicitamente resolvidas/aceitas, documentação, backup/migração e release testados. Instalar no Fragmentos após aprovação do usuário, fundar usando somente repositório se for o material disponível, preservar conhecimento prévio válido e não importar dados sintéticos do piloto. Não editar gameplay, main do TCC ou artefatos do projeto oficial por conta própria durante desenvolvimento da ferramenta.

# 15. Prova de Consagração e critérios de sucesso

Checklist mínimo (30 verificações; cada item deve registrar status, evidência, ambiente, commit/versão, responsável, data, limitações e teste de repetição quando aplicável). `pass`, `fail`, `blocked`, `not_executed` e `not_applicable` são distintos; `not_applicable` precisa justificativa; não marcar ausência de evidência como sucesso. A lista é requisito de validação, não indicação de que já ocorreu.

## Instalação e Fundação

- [ ] C01 Instalação limpa em projeto desconhecido.
- [ ] C02 Plugin e MCP descobertos no Antigravity real.
- [ ] C03 Fundação completa sem entrevista ou GDD.
- [ ] C04 Atualização real pela interface gráfica, integridade, reload e dados preservados.
- [ ] C05 Regeneração preservando conhecimentos anteriores, inclusive artefatos personalizados e versões.

## Missões e orquestração

- [ ] C06 `/mission` funcional no Antigravity (ou fallback nativo aceito explicitamente se nome indisponível).
- [ ] C07 Continuação, expansão de escopo e ramificação por prompts.
- [ ] C08 Retomada em outro chat, preservando identidade, contratos e checkpoint.
- [ ] C09 Seleção pertinente de contexto e especialistas; contratos não omitidos.
- [ ] C10 Replanejamento e integração de tarefas isoladas após falha.

## Unity e ferramentas

- [ ] C11 Unity CLI detectado e integrado por capacidades reais.
- [ ] C12 Compilação real registrada, diferenciada da inspeção estática.
- [ ] C13 EditMode e PlayMode executados com evidências; sem interferir em trabalho humano.
- [ ] C14 Verificação de referências, herança, coleções, GUIDs e cobertura.
- [ ] C15 Ferramenta criada, testada, promovida e reutilizada pela Forja sob política de permissões.

## Aprendizado e evolução

- [ ] C16 Incidente transformado em prova de regressão reproduzível.
- [ ] C17 Skill evoluída com comparação entre versões, gates e rollback.
- [ ] C18 Fusão/divisão de magos com genealogia, versões e histórico preservados.
- [ ] C19 Curadoria e recuperação de conhecimento obsoleto.
- [ ] C20 Compartilhamento de competência validada entre projetos com isolamento comprovado.

## Academia, pesquisa e modelos

- [ ] C21 Avaliação controlada de competência, baseline/candidata e casos reservados.
- [ ] C22 Registro correto de modelo e versão, com atribuição e cobertura explícitas.
- [ ] C23 Consulta de cota validada; limitações de atribuição e grupos de modelos documentadas.
- [ ] C24 Pesquisa externa convertida em conhecimento testável com fontes/licença.
- [ ] C25 Códice aprende preferência relevante, distingue hipótese/regra e permite revisão.

## Segurança e experiência

- [ ] C26 Recuperação de atualização interrompida/falha de processo com dados intactos.
- [ ] C27 Quarentena e rollback seletivo de entidade problemática.
- [ ] C28 Proteção de trabalho humano não salvo, concorrência e acesso fora de escopo.
- [ ] C29 Consulta ao Conselho respondida pela interface e vinculada à versão do plano.
- [ ] C30 Todos os ambientes essenciais conectados a dados e operações reais.

Complementar com testes unitários, integração, ponta a ponta, migrações, segurança, concorrência, falhas injetadas, desempenho e regressões. Testar Windows como plataforma de uso prioritária e Ubuntu onde CI existente se aplica. Critérios de lançamento: ausência de regressões críticas conhecidas; zero falhas nos testes obrigatórios; resultados não executados devidamente classificados; manual de instalação/uso/recuperação; compatibilidade real do host; nenhum dado privado em relatório ou release; trilha de rastreabilidade de D01–D17 e todos os IDs de fase. A decisão criativa final e validação de game feel continuam humanas. Não condicionar a consagração a amostras estatísticas ainda inexistentes, mas exigir capacidade de coletar e avaliar dados reais.

# 16. Estratégia de entrega, continuidade e riscos

## 16.1. Plano técnico a ser produzido

O modelo planejador deverá inspecionar o repositório atual de verdade, listar estruturas existentes e o que será reaproveitado/alterado/criado. Produzir plano completo com grafo de dependências, fatias de implementação pequenas, módulos e paths concretos, assinaturas, schemas, migrações, eventos, políticas, fluxos UI, APIs HTTP/MCP, contratos de integração, testes positivos/negativos e evidências esperadas. Diferenciar requisitos firmes de propostas técnicas. A ordem de fases pode ser reorganizada para reduzir ciclos (por exemplo, avaliação mínima antes de promoção automática), sem perder cobertura. Identificar caminho crítico, blocos paralelizáveis, riscos, esforço relativo e partes dependentes do ambiente local.

Sugestão de documentação permanente no repositório (o planejador deve propor a melhor estrutura compatível com docs existentes):

```text
docs/grand-consecration/
  VISION.md
  GRILL_ME_DECISIONS.md
  MASTER_ROADMAP.md
  ARCHITECTURE.md
  AUTONOMY_POLICY.md
  KNOWLEDGE_MODEL.md
  MISSION_PROTOCOL.md
  COMPANION_SPEC.md
  UNITY_INTEGRATION.md
  EVALUATION_PROTOCOL.md
  MIGRATION_PLAN.md
  CONSECRATION_CHECKLIST.md
  IMPLEMENTATION_PLAN.md
  PROGRESS.md
  TRACEABILITY.md
```

## 16.2. Execução em comando único, com estado recuperável

O objetivo é permitir uma autorização única para executar todas as fases do plano, evitando solicitar confirmação de cada microtarefa. Isso não significa que qualquer agente ou chat possa executar por tempo ilimitado. O executor deve trabalhar enquanto o ambiente permitir, realizar alterações reais, validar por fatia, registrar progresso durável e produzir checkpoint caso encontre limite ou bloqueio. Uma sessão futura deve conseguir retomar sem depender do histórico do chat. Não prometer execução em background nem aguardar sem usar ferramenta apropriada. Não confundir autorização para implementar com autorização para operações destrutivas, publicação pública ou alteração do TCC.

Protocolo proposto:
1. Antes de editar, verificar HEAD da main, branch protection, working tree, CI, acesso, dependências, capacidades de execução e plano técnico. Não recomeçar do zero se houver progresso posterior. Não substituir trabalho existente.
2. Criar branch por marco ou branches pequenas com dependências claras; registrar plano e IDs em documentação versionada. Commit inicial da especificação aprovada e do plano de execução quando autorizado. Manter `main` estável; só integrar fatia validada conforme autorização. Sem force push; preservar histórico.
3. Para cada fatia: critérios de aceite → inspeção → implementação → testes → revisão de diff → evidências → commit/checkpoint. Rodar regressões pertinentes e CI em cada marco; não marcar PR/CI como sucesso sem resultado observado. Preservar artefatos e migrações.
4. Atualizar `PROGRESS.md` e matriz `TRACEABILITY.md` a cada commit significativo: ID, estado, branch, SHA, arquivos, testes/comandos, resultados, evidências, decisões, risco, próximo passo e bloqueios. Status `TODO`, `IN_PROGRESS`, `IMPLEMENTED`, `VERIFIED`, `BLOCKED` (ou equivalentes); distinguir testes locais/CI/host/editor. Não tratar implementação como validada.
5. Se uma integração depende do computador do usuário (Antigravity/Unity/CLI real), preparar scripts, instruções, diagnóstico e relatório reproduzível; seguir outras tarefas independentes sem declarar validação falsa. Quando necessário, entregar um handoff específico ao Antigravity com comandos e evidências a coletar. Não contornar restrições de acesso.
6. Ao atingir limite de sessão/tempo/cota ou um bloqueador incontornável, preservar progresso, informar o que foi efetivamente realizado, o próximo ID e SHA/branch. Se for possível continuar sem decisão humana, continuar dentro da mesma sessão; não pedir confirmação desnecessária. Quando decisão humana for indispensável, formular consulta curta com alternativas e recomendação. Retomada usa o plano e o checkpoint, não memória implícita.
7. Ao concluir todos os marcos, executar Consagração, verificar todos os IDs, documentar limitações, atualizar versões/changelog e preparar release conforme autorização. Não modificar gameplay do Fragmentos. Usar projeto piloto separado para validação.

Se viável, utilizar o próprio MagicArchive para desenvolver MagicArchive (dogfooding), em biblioteca experimental separada e sem depender de funcionalidades ainda não implementadas. Testar aprendizado e orquestração durante o desenvolvimento. Não importar dados sintéticos do laboratório para a biblioteca oficial do TCC.

## 16.3. Riscos e decisões que o planejador deve explicitar

- Capacidades do Antigravity: nomes de comandos, descoberta de skills, hooks, modelName, correlação, subagentes, modelos delegados, usage/quota, UI e encaminhamento de missões. Verificar fontes oficiais atuais e depois no host real; fallback honesto, sem scraping de credenciais ou API privada.
- Unity CLI: versão, comandos e cobertura real, integração Editor, licença/autorização, automação em projeto aberto. Não reinventar recursos existentes; não rodar Unity se sem autorização. Roslyn pode ter resolução incompleta devido a asmdefs/referências/defines.
- Segurança da Forja: código candidato não deve ser executado irrestritamente; permissão de leitura também é sensível; leases não equivalem a sandbox. Gate de promoção precisa ser externo à entidade candidata.
- Evolução orgânica: evitar deriva de objetivos, autoavaliação enganosa, agentes redundantes, promoção sem evidência, loops de experimentação e conflito de versões; aplicar avaliação, limites, histórico e rollback.
- Regeneração: inventários limitados podem deixar dados fora do escopo; não apagar/prometer cobertura total sem medir. Revisão semântica não é garantida por hash. Preservar histórico e arquivos desconhecidos. Avaliar problemas de seleção de artefatos, concorrência e preview divergente.
- Atualizador: pacote portátil alterado, primeira release privada, autenticação real, crash/lock órfão, restart, backups, recovery quando serviço down, atualização independente de plugin. SHA-256 não é assinatura; validação de procedência.
- Telemetria: falta de tokens por missão, quota agregada, múltiplos chats e viés de seleção; não inventar percentuais, ranking ou economia. Requer amostra suficiente e avaliação controlada.
- Cronograma: escopo grande, sem previsão arbitrária de duração; execução limitada por ferramentas, contexto, cota e acesso ao ambiente local. Priorizar blocos independentes, preservar checkpoints, não afirmar conclusão integral se ainda faltar validação real.
- Privacidade/licenças: isolamento multi-projeto, minimização, não registrar segredos/conversas completas, pesquisa de fonte confiável e compatibilidade de licença.

# 17. Comando único para o modelo planejador

Copiar junto deste documento e conceder acesso ao repositório privado MagicArchive. Recomendação de configuração: GPT-6.2 com esforço High ou Extra High se disponível; selecionar o melhor modelo que possa ler o código real e produzir artefatos extensos. Não é necessário usar outra assinatura de IA. Este comando é de planejamento, não de execução.

```text
Você é o arquiteto técnico responsável por transformar a especificação anexa
“MagicArchive — Especificação Mestre da Grande Consagração” em um PLANO DE
IMPLEMENTAÇÃO COMPLETO, EXECUTÁVEL E RASTREÁVEL, da versão atual até a v1.0.0.

Repositório: https://github.com/TavernaDasMilPortas/MagicArchive (privado).
Inspecione a main e o código real com os acessos disponíveis; confirme HEAD,
versão, testes e estrutura. A base conhecida é v0.8.2, mas não presuma que
continue idêntica. Aproveite a infraestrutura existente, não reescreva o
projeto. Não edite o repositório nesta etapa sem pedido específico.

Leia integralmente a especificação. As 17 decisões D01–D17 são obrigatórias,
inclusive a decisão final C: níveis I e II completos ANTES do TCC. A Fundação
funciona sem entrevista ou GDD, Unity CLI tem prioridade, o Antigravity é o
único executor de IA do produto, /mission representa um marco persistente,
evolução orgânica e arsenal autoevolutivo são requisitos, modelo principal
permanece sob controle humano, e toda autonomia respeita a política.

Audite a implementação atual, o schema, os fluxos, os contratos e os riscos.
Verifique documentação oficial atual do Antigravity e Unity CLI para as
capacidades relevantes. Separe capacidades comprovadas, propostas e dependentes
de validação local. Não invente APIs, comandos, resultados, métricas ou arquivos.

Entregue um documento Markdown único, com:
- matriz de rastreabilidade D01–D17, IDs A/M/E/P/B/AC/G/O/UI e C01–C30;
- inventário do que existe, lacunas, o que preservar, modificar e criar;
- arquitetura técnica completa, limites, interfaces, módulos e paths concretos;
- dados, schemas, migrações, eventos, APIs HTTP/MCP e contratos de integração;
- política de segurança, risco, promoção, isolamento, permissões e recuperação;
- plano detalhado de todas as fases, tarefas pequenas e ordem de dependências,
  condições de início/aceite, testes positivos/negativos, evidências, branches,
  commits e pontos seguros de integração; explicite caminho crítico e paralelismo;
- implementação dos comandos e UX, telemetria e fallback real do host;
- testes Windows/Ubuntu, integração, falhas injetadas e piloto Unity/Antigravity;
- protocolo de continuidade PROGRESS.md e TRACEABILITY.md para um executor
  conseguir retomar a partir de qualquer checkpoint;
- plano de migração de v0.8.2 sem perder conhecimento ou personalizações;
- critérios objetivos da Prova de Consagração, blockers e decisões pendentes.

Antecipe dependências de segurança, evidências e avaliação antes de permitir
promoções automáticas. Pode reorganizar fases e nomes técnicos com justificativa,
mas não cortar o escopo, alterar as decisões ou transformar funcionalidades reais
em placeholders. Em caso de incerteza, forneça hipótese explícita, como verificar
e alternativa segura. Não solicite detalhes que já estejam no documento.

O resultado será entregue a um agente executor para implementar todas as fases
com uma autorização inicial, portanto deve ser suficientemente específico para
programar sem depender desta conversa. Não implemente ainda. Entregue o plano
completo como arquivo Markdown, não somente uma resposta resumida.
```

# 18. Comando único para o executor

Enviar a especificação e o plano técnico produzido acima no mesmo chat, junto de acesso ao repositório. O executor deve ler os dois e reconciliar qualquer divergência antes de editar. O comando autoriza implementação, commits, branches, testes e publicação de alterações nas branches do MagicArchive conforme política; não autoriza apagar trabalho, publicar release pública, alterar o TCC ou ampliar permissões. Adapte a política de merge explicitamente ao entregar o comando, se necessário.

```text
Execute integralmente o plano de implementação anexo do MagicArchive, usando
“MagicArchive — Especificação Mestre da Grande Consagração” como contrato de
produto. Trabalhe no repositório privado TavernaDasMilPortas/MagicArchive.
Objetivo: ecossistema completo validado antes do TCC, não apenas um MVP.

Você tem autorização para implementar todas as fases, criar branches, commits,
publicar as branches, executar testes autorizados, corrigir falhas e documentar
as entregas. Não interrompa a cada microdecisão de implementação. Siga as 17
decisões, o plano, as políticas de segurança e os critérios de aceite. Antes de
editar, confirme a main/HEAD atual e procure progresso já registrado. Reuse o
que existe e preserve todo aprendizado, personalização e histórico.

Trabalhe por fatias verificáveis, na ordem das dependências. Em cada fatia,
implemente de verdade, rode verificações pertinentes, revise diff, registre
resultado/evidência e faça commit/checkpoint. Mantenha no repositório a
especificação, o plano, PROGRESS.md e TRACEABILITY.md com IDs, status, SHAs,
branches, comandos, testes, bloqueios e próximo passo. Só marque VERIFIED quando
houver evidência correspondente; CI, inspeção estática, Antigravity real e Unity
real são níveis diferentes de validação. Não declare funcionalidades concluídas
apenas por existir documentação, UI, fixture ou simulação.

Integre na main somente marcos verificados, de acordo com a autorização abaixo,
sem force push, sem sobrescrever trabalho de outros e sem descartar arquivos
não salvos. Preserve branches e histórico. Não modifique o Fragmentos oficial,
não publique releases sem autorização adequada, não conceda novas permissões
nem altere mecanismos de segurança sem revisão exigida. Se necessário, use
projeto piloto isolado. Produto continua local-first, único executor de IA
Antigravity, sem API externa de inferência obrigatória.

Quando um teste depender do computador/host do usuário, prepare instruções e
scripts reproduzíveis para o Antigravity local, registre BLOCKED/not_executed
com motivo e siga tarefas independentes. Não finja execução nem peça para eu
repetir informações que constam nos arquivos. Se encontrar limite de sessão,
tempo, cota, acesso ou decisão indispensável, salve o checkpoint durável,
relate exatamente o que foi feito e qual ID/branch/SHA retomar. Caso contrário,
continue a execução enquanto o ambiente permitir, sem pedir confirmação
intermediária desnecessária. Não prometa trabalho em background.

Autorização de integração: pode fazer merge dos marcos do MagicArchive na main
quando CI e critérios aplicáveis estiverem aprovados, HEAD conferido e nenhum
bloqueador crítico existir; se proteção da branch exigir revisão, respeite-a.
Não declare Consagração ou release estável se faltarem verificações reais.
Autorização não inclui publicação pública, operação destrutiva, uso de cota
externa, acesso a segredos ou mudanças no projeto do TCC.

Ao terminar, entregue relatório rastreável de todas as fases e 30 verificações,
links de commits/PRs/CI, arquivos de release se autorizados, limitações e passos
locais ainda necessários. Se não for possível concluir tudo nesta sessão,
entregue implementação parcial real com checkpoint, nunca apenas promessa.
```

## Nota final de procedência

Este documento consolida o grill-me e o roadmap aprovados/discutidos em 5 de dezembro de 2026, incluindo as ressalvas explícitas do usuário. A base de código e o CI citados foram verificados em interações anteriores, não reexecutados para redigir este arquivo. As funcionalidades propostas, exemplos de nomes, percentuais de protótipo, estados, schemas e dependências são requisitos de planejamento ou propostas, não resultados medidos. O planejador deve conferir o código e a documentação oficial do host na versão disponível. Não houve alteração do repositório nesta etapa de documentação. Este arquivo é a fonte de verdade das decisões; o plano técnico subsequente detalhará implementação e deverá conservar a rastreabilidade.
