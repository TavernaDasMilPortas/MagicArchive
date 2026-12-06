---
name: magicarchive-mission
description: Registre missões de programação, procure contexto curado, coordene delegações cooperativas, acompanhe marcos e encerre tarefas com evidências no MagicArchive quando as ferramentas estiverem conectadas.
---

# Protocolo de Missão MagicArchive (Companion em desenvolvimento)

## Missão persistente — entrada e retomada

Para um marco relevante (não uma pergunta simples), consulte `list_missions` e pergunte somente se houver ambiguidade. Crie com `create_mission` (objetivo, escopo incluído/excluído e chave de idempotência estável), ou recupere o ID existente com `resume_mission`. Não trate uma sessão como a identidade da missão. Se o host fornecer um ID de sessão confiável, vincule explicitamente com `bind_mission_session`; se não fornecer, mantenha sem vínculo. Uma submissão lógica usa `branch_mission`, não cria worktree Git. Cada mutação usa a revisão atual e uma chave nova; retry usa a mesma chave e o mesmo corpo.

Use `revise_mission_plan` com tarefas, pesos somando 1, dependências e critérios `technical` ou `human`. Apenas `file_sha256` tem executor de critérios nesta fatia; `pending_checker` não pode ser considerado passado. Preserve critérios anteriores; mudança de baseline exige revisão explícita. `transition_mission` não permite declarar `validated`. Em seguida use o contexto/fluxo legado abaixo para as execuções e eventos; sua validação histórica não ativa a nova missão. Se tools novas não estiverem disponíveis, declare modo legado, não invente IDs ou descoberta. `/mission` nativo ainda depende de prova real do host; use a skill invocável ou prompt explícito.

1. **Contexto mínimo antes de agir:** Consulte `get_catalog` e use `get_system_context` (com `system`, `paths` e `maxBytes`) ou `buscar_conhecimento` / `ler_conhecimento` por seção para ler apenas o contexto curado necessário. Verifique `search_incidents` para não repetir erros já documentados e separe hipóteses de correções comprovadas. Não presuma que uma definição do catálogo esteja ativa no host sem evidência.
2. **Início e plano ponderado:** Use `start_run` com `sessionId` e `runId` estáveis (se o ID real da conversa não estiver disponível, declare explicitamente e não alegue correlação). Registre o plano ponderado com `register_plan` (folhas somando fração 1.0, dependências acíclicas e marcos de testes/revisão/documentação).
3. **Delegação cooperativa (não é sandbox):**
   - Mudanças pequenas e localizadas: execute diretamente.
   - Quando precisar de especialidade, consulte `suggest_specialist` para ranqueamento determinístico por caminhos/sistema/competências.
   - Antes de editar arquivos com outro especialista, reserve escopo usando `reserve_task` (leases cooperativos limitam no máximo 2 trabalhadores simultâneos, 1 camada de delegação, sem sobreposição de escrita ou assets compostos Unity). Renove com `renew_task_lease` se necessário, usando sempre `leaseId`, `fencingEpoch` e `expectedRevision` da reserva ou último retorno. Atualize a revisão após cada operação. Registre resultado em `record_task_result` (estado `review` para entrega, nunca `validated`); libere com `release_task` se cancelar/falhar, antes de expirar. A validação independente futura é responsabilidade do gate, não do relato. Se a reserva legada não tiver fencing/revisão, aguarde expiração ou consulte o usuário; não tente apropriar-se da reserva.
   - Registre o contrato com `record_delegation` (objetivo, motivo, escopo, critério de aceite, máximo 2 rodadas de correção antes de replanejar). Nunca inicie subagentes apenas para aparecer na UI.
4. **Guardiões e evidências:** Use `sugerir_verificadores` para identificar verificações aplicáveis e `executar_verificador` somente para verificadores permitidos.
   - Resultados estáticos não substituem compilação Unity, EditMode/PlayMode ou playtest manual.
   - `report_checkpoint` apenas relata marco do agente (`coverage`), não valida progresso (`percent`). Validação independente requer evidência de `checker` (vinculada por `bindCheckpoint` com fingerprint/contrato) ou decisão explícita do usuário.
   - Nunca tente acionar Unity batchmode sem autorização prévia configurada pelo usuário no projeto (`not_executed` é o retorno honesto quando indisponível).
5. **Dúvidas e Conselho:**
   - Bloqueios e perguntas ao usuário: `open_question` com `planVersion` atual e `taskId` quando bloqueante (`blocking: true`). Use `list_pending_by_run` e `list_answers` nos checkpoints e confirme recebimento com `acknowledge_answer` (`questionId` + `answerEventId`) antes de retomar.
   - Para parecer técnico ou revisão entre especialistas: use `request_help` (`opinion`/`review`), `record_opinion` e `record_resolution` (decisão final pelo usuário ou coordenador). Não crie novos agentes para compor o Conselho.
6. **Dossiês, Incidentes e Academia:**
   - Verifique `listar_resumos_desatualizados` e registre revisão com `registrar_revisao_sistema` (sem sobrescrever o dossiê original). Registre falhas reais e correções verificadas com `report_incident`.
   - Para propor novo especialista/skill: use `propose_candidate`, `prepare_candidate` (staging determinístico), `get_candidate_diff`, `record_candidate_trial` e `record_review` (por revisor independente). Nunca envie `candidate.installed` ou `candidate.approved` pelo agente: aprovação, instalação transacional e rollback são ações exclusivas do usuário local com evidência em `academy-journal`.
7. **Métricas opt-in e fechamento:** Respeite o opt-in do projeto (`get_metrics`). Use `record_outcome` apenas para utilidade/falsos positivos e tokens fornecidos pelo host (nunca invente tokens a partir de bytes ou caracteres). Faça fechamento proporcional e chame `finish_run` declarando explicitamente limitações e verificações pendentes.
8. **Modo degradado:** Se o MCP estiver indisponível, siga as regras do workspace, declare perda de cobertura e nunca contorne permissões, leia tokens ou edite SQLite diretamente.

Não utilize executores externos nem APIs de inferência paralelas. Nunca registre prompts completos, pensamentos internos ou segredos em eventos.

## Aperfeiçoamento por evidência
Ao encerrar uma missão, se houver falha comprovada ou melhoria reutilizável, consulte incidentes/dossiês antes de propor uma nova skill. Registre causa, contexto, teste que reproduz a falha, correção e limites. Diferencie reflexão do agente e evidência independente. Proponha alterações pequenas na Academia, mantendo versão anterior como baseline. Compare versões em tarefas equivalentes (inclua casos negativos e casos reservados), use verificações determinísticas e revisão humana; não promova melhoria apenas por autodeclaração. Limite a duas iterações de correção e não delegue se o custo superar a utilidade. Consulte `docs/agent-evolution.md` na instalação do MagicArchive para o protocolo completo; nunca faça chamadas de inferência externas.

Ao investigar regressão ou um sistema regenerado, consulte `list_learning_archives` e `read_learning_archive` apenas para os artefatos pertinentes, além do dossiê atual e de `list_learning_events`. Trate versões antigas como histórico, não como instruções automaticamente vigentes.
