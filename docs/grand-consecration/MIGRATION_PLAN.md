# Referência derivada do plano auditado (revisão 2)

Fonte normativa: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Em divergência, prevalece o plano e seu Anexo N.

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

