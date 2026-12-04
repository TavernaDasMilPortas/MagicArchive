# MagicArchive — plano de implementação e conclusão

**Revisão:** 04/12/2026 · continuação da v0.2.0 · alvo: v1.0 utilizável e verificável

**Repositório:** https://github.com/TavernaDasMilPortas/MagicArchive

**Base de trabalho:** `magicarchive-six-stages`, PR [#1](https://github.com/TavernaDasMilPortas/MagicArchive/pull/1), commit de referência `24ad50eb91a1bd7fc2d7cb3ac721000c058c0c6f` (conferir HEAD antes de modificar). A `main` não deve receber alterações automaticamente. Primeiro consumidor: `fragmentos-tcc`, com sua Colmeia existente.

## 0. Mandato para o agente implementador

Implemente este plano, não apenas o documente. Faça primeiro uma auditoria do HEAD, das ferramentas, dos testes, do plano anterior e dos componentes já existentes. Reutilize os módulos atuais; não reescreva funcionalidades estáveis sem justificativa e testes de equivalência. Faça entregas pequenas e cumulativas, com commits, testes e registros de aceite. Se encontrar uma integração que depende do Antigravity real, entregue as partes independentes, registre a lacuna com precisão e avance nos outros itens. Não simule uma capacidade do host como se fosse real.

**Restrições inegociáveis**

- MagicArchive é uma camada local de organização, memória, qualidade e representação dos agentes. O Antigravity continua sendo o único executor de IA. Não criar executor próprio, modelo local, OpenBot/OpenClaw, API de inferência, embeddings externos, banco vetorial remoto ou assinatura adicional.
- Bibliotecas de software locais e gratuitas para a interface, testes e empacotamento são permitidas; dependências novas devem ser justificadas, fixadas por lockfile e auditáveis. Operação cotidiana offline sempre que não depender do Antigravity; instalação inicial pode baixar dependências e runtime oficiais.
- Não executar novas inferências apenas para produzir animações, atualizar status ou gerar métricas. Não prometer economia de tokens: medir quando dados reais estiverem disponíveis.
- Preservar o repositório independente. O Fragmentos possui seus agentes e regras: importar sem sobrescrever IDs, sem duplicar a Rainha/Arquimago e sem criar especialista de narrativa. Não alterar gameplay do Fragmentos durante o piloto; mudanças no pacote de integração ficam em branch própria e exigem revisão.
- Guardar dados, credenciais, filas e logs operacionais fora do Git. Definições, dossiês, decretos e decisões aprovadas permanecem versionáveis; índices são reconstruíveis. Não capturar prompts completos, pensamentos internos, tokens de autenticação nem código integral como telemetria padrão.
- Não contornar permissões do host; uma aprovação na interface não substitui confirmação do Antigravity para operações que a exijam. Não criar ações genéricas de shell via MCP. Automações de host somente por mecanismos documentados e confirmados na versão instalada.
- Não declarar uma tarefa validada com base apenas em relato do próprio agente, Stop do host, ausência de erro, animação ou fim de tool call. Não usar dados demo para preencher lacunas reais.
- Ativos artísticos: reaproveitar os pacotes enviados (0x72 DungeonTilesetII v1.7, Kenney Tiny Town e Kenney Tiny Dungeon), registrar origem/licença/hash de cada fonte utilizada, conservar originais e derivados separados; não redistribuir pacotes cuja licença não tenha sido conferida. Adaptações de sprites já autorizadas. Não exigir compra nem geração por IA.
- Manter a experiência de desenvolvimento em Windows (incluindo acentos/espaços e PowerShell) e CI Windows/Linux. Node >=22.13; fixar uma versão LTS suportada e conferir compatibilidade com `node:sqlite`. Não substituir armazenamento sem migração comprovada.

## 1. Estado de partida e limites da conclusão

A base implementada inclui serviço HTTP local autenticado, SQLite, fila, SSE, replay, MCP stdio, manifesto e hooks, importação da Colmeia, progresso ponderado, validação manual, busca local, índice persistente sob demanda, incidentes, revisão de dossiês com evidências, ciclo de candidatas, interface Canvas com quatro câmaras, respostas/ack, bootstrap Windows, backup SQLite e exportação. As três rodadas de CI da v0.2.0 passaram; isso não certifica o aplicativo real, a experiência gráfica ou todo o escopo.

| Área | Já existente | Lacuna a fechar |
|---|---|---|
| Integração | Manifesto, hooks por contrato, MCP, diagnóstico | Descoberta real, correlação, capacidades e fallback, resiliência operacional |
| Arquimago | Catálogo, propostas, revisão, aprovação, instalação declarada | Materialização de definições, fila/contratos, locks cooperativos, versões e rollback |
| Memória | SQLite, filtros, sinais Git, incidentes, revisão lateral | Watcher, contexto seletivo, dependências, revisão que reconcilia estado, prevenção e métricas |
| Guardiões | JSON, GUIDs duplicados, sugestões | Registro extensível, contratos Unity, runner seguro e evidência independente |
| Visual | HTML/JS/Canvas, 4 câmaras, fichas, animação simples | React/TS, atlas e animação, layout estável expansível, navegação, painéis completos |
| Comunicação | Pergunta/resposta/ack e bloqueio de tarefa | Ajuda/conselho, adiamento, caixa de entrada e entrega suportada |
| Produto | Bootstrap, atalho, exportação, backup | Instalador gráfico, restore, atualização, migrações e operação |

**Fronteira de v1.0:** etapas 7–12 abaixo; fechar M0/M6 do plano anterior com piloto real. M7 (MCP App) e a retomada automática de M8 só entram quando as capacidades forem confirmadas; fallback navegador + consulta de respostas + texto para colar é requisito obrigatório. M9 (outros executores) fica explicitamente fora do escopo atual; não adicionar Claude Code, VS Code ou outros agentes executores. Projetos futuros podem reutilizar o domínio genérico sem implementação desses adaptadores.

### Estados de entrega

Use `não iniciado`, `em implementação`, `implementado`, `validado em CI`, `validado em host real`, `bloqueado por capacidade externa`, `fora de escopo`. Cada item deve ter evidência e versão. Implementado não equivale a validado. Nenhuma porcentagem arbitrária de conclusão do produto.

## 2. Arquitetura-alvo e contratos compartilhados

```text
ANTIGRAVITY (única inferência; permissões próprias)
  | hooks rápidos / MCP stdio / declarações / capacidades confirmadas
  v
Adapter Antigravity -> fila durável -> serviço local autenticado
                                         |
                         +---------------+---------------+
                         |               |               |
                    domínio/eventos   conhecimento   operações locais
                    projeções SQLite  índice SQLite  instalação/checkers
                         |               ^               |
                         |         arquivos/Git      pacote Unity opcional
                         v
                    HTTP + SSE + snapshot/replay
                         |
                    React/TS + Canvas 2D
                    biblioteca / inbox / academia / diagnóstico
```

Conservar `apps/local-service`, `apps/dashboard`, `packages/domain`, `packages/mcp-server`, `packages/adapter-antigravity`, `packages/project-kit` e `plugins/antigravity`. Adicionar módulos coesos conforme necessário: `packages/project-kit/academy`, `.../delegation`, `.../checkers`, `.../knowledge`, `packages/pixel-assets`, `integrations/unity`, `fixtures`, `scripts/release`. Nomes são propostas; seguir convenções efetivas do repo. Evitar múltiplos serviços e bancos desnecessários.

- Envelope atual: `schemaVersion, eventId, eventType, projectId, sessionId, runId, taskId?, agentDefinitionId, parentRunId?, source, occurredAt, receivedAt, sequence?, payload, evidenceRefs`. Evoluir por schemas versionados e projeções compatíveis; novos tipos são contratos do MagicArchive, não eventos presumidamente nativos. Não renomear ferramentas MCP existentes sem alias/migração.
- Identificadores estáveis por projeto; definição, instância, missão, tarefa, candidato, decreto, dossiê, incidente, verificador e correspondência são entidades diferentes. O fluxo nunca usa o nome de exibição como chave.
- Camadas de evidência: declaração do agente; observação do hook; evidência de Git/arquivo; verificador efetivamente executado pelo serviço; confirmação explícita do usuário. Não confundir identidade declarada com identidade autenticada pelo host. Eventos de terceiros sem associação verificável permanecem não atribuídos.
- Progresso = 100 × soma(peso de folha × fração validada) / soma(peso de folhas). Separar relatado de validado; replanejamento versionado com motivo; reabertura invalida marco; cancelamento não é sucesso; plano sem evidência não ganha 100%. Exibir espera e dependências à parte.
- Operações mutáveis com idempotência, versionamento otimista e registro auditável. Persistir antes de transmitir. Revisar race conditions na ingestão, transições simultâneas, filas, atualização de índice, candidatos e decisões concorrentes. Tratar eventos antigos com replay e migração (não revalidar retrospectivamente por regras novas).
- API local: autenticação em todas as operações e SSE, escopo por projeto, credenciais administrativas distintas, Origin/Host, limites de entrada e saída, proteção contra traversal, symlinks/reparse points e troca de caminho. Política de retenção/exports sem credenciais. UI sem HTML arbitrário de relatórios. Segredos filtrados; exclusão por nome não é detector universal.
- Testes de contrato para schemas, APIs e MCP, fixtures versionadas, snapshot/replay determinístico. Diagnóstico estruturado, códigos de erro, registros de operação e fallback. Não incluir tokens em logs e capturas de tela.

## 3. Fase transversal T0 — auditoria, preparação e compatibilidade

**Antes de desenvolver 7–12.** Pode ser executada com o restante; teste real não é bloqueio para módulos independentes.

- [ ] Conferir HEAD/PR, arquivos modificados, versões dos manifests, scripts, testes e dependências. Revisar `docs/six-stages.md`, `docs/status.md`, `docs/section20.md`, `docs/host-validation.md`, `docs/checklist.md` e `docs/plano-implementacao-v1.2.md`. Atualizar checklist, preservando histórico de decisões.
- [ ] Criar branch a partir da v0.2.0 efetivamente aprovada. Se houver trabalho mais recente, integrar sem perder mudanças. Não forçar push nem fazer merge automático na main.
- [ ] Rodar `npm test` e smoke Windows, registrar baseline. Inventariar APIs e schemas atuais, fixture demo e tipos de dados persistidos.
- [ ] Criar matriz de capacidades: Antigravity App/IDE/CLI e versão, plugin, hooks e payload real, conversationId, correlação de subagente, MCP stdio, discovery de definições, MCP Apps, elicitation, retomada e permissões. Colunas documentado / testado / indisponível / desconhecido. Confirmar documentação oficial no momento da integração, não inferir pela palavra MCP.
- [ ] Revisar adaptador e fila: eventos duplicados, sessão encerrada, queda durante ingestão, retry com backoff e máximo de tentativas, dead-letter com motivo e reenvio idempotente, limites de disco, reinício, timestamp inválido, relógios divergentes. Nenhum hook bloqueante pesado.
- [ ] Medir latência de evento local até painel (alvo p95 <= 2 s em carga de referência, registrar ambiente), distinguir serviço conectado, sessão observada, sem atualização, erro e cobertura desconhecida.
- [ ] Criar fixture real redigida somente quando usuário executar no host; testes de fixtures atuais não comprovam mapeamento real. Não inventar parentRunId nem correlacionar magos apenas por proximidade temporal.

**Aceite:** baseline reproduzível e regressões identificadas; matriz explícita; testes de reinício, duplicação e erro de fila; host real pendente sinalizado. Artefatos: `docs/compatibility.md`, `docs/architecture.md`, fixture de capacidades e roteiro do piloto.

## 4. Etapa 7 — motor de evolução do Arquimago (P0)

**Objetivo:** transformar o registro de candidatas em evolução controlada, com arquivos reais, versões, instalação e delegação cooperativa. Nenhuma criação espontânea de inferência pelo serviço.

### 7.1 Catálogo unificado e modelos

- [ ] Consolidar importador e precedência (projeto > geral quando existe alias explícito; conflitos visíveis). ID estável, família, título, escopo, origem, versão, descrição, competências, gatilhos, exclusões, permissões esperadas, caminhos, dependências, testes, responsável e estado.
- [ ] Modelos portáveis para Arquimago, Mestra, Construtora, Combatente/Guardião, Relatora, Cronista, Cartógrafa e decreto arcano. Preservar papéis/IDs reais do Fragmentos. Não gerar agentes de narrativa.
- [ ] Adaptador materializa apenas formato suportado no host. Diferenciar agente de skill, regra ou workflow; se a plataforma não suportar uma definição, fornecer arquivo portável e instruções, sem declarar que foi carregada.
- [ ] Registrar IDs/versões de origem, hash do conteúdo, aliases e migração de definições; comparar versão instalada, versão proposta e conteúdo local modificado. Reconciliação idempotente.

### 7.2 Candidatas, ensaio e publicação

- [ ] Máquina de estados compatível com v0.2.0: proposta -> investigação/ensaio -> revisão -> aprovada -> instalada -> ativação confirmada. Alternativas: adiada, rejeitada, consolidada, aposentada, falha de instalação. Revisão deve registrar parecer, evidências e identidade declarada; independência real só é comprovada por evidência externa adequada.
- [ ] Candidata inclui problema, incidentes, alternativas (reutilizar/atualizar/criar), definição alvo e versão esperada, escopo, exemplos válido/defeituoso, critério de aceite e plano de reversão. Busca prévia de especialistas similares por tags/caminhos; sugerir fusão, nunca fundir automaticamente.
- [ ] Gerador determinístico de templates: criar pacote de candidatura em staging local, manifest/hash, diff, preview no painel, validação de schema, verificação de paths e templates. Não executar scripts embutidos vindos de projetos. Conteúdo específico vem do agente em execução ou do usuário.
- [ ] Aprovação explícita pelo usuário vinculada ao hash/versão do pacote, destino, operação e evidência. Se conteúdo mudar, invalidar aprovação. Instalação por adaptador documentado; confirmar host discovery separadamente. Mostrar aguardando ativação se descoberta não for observável.
- [ ] Instalação transacional: detectar edição humana/conflito, snapshot anterior, staging, validação, substituição segura, journal e recuperação. Não sobrescrever conteúdo personalizado sem diff/aprovação. Rollback por operação/versão com nova decisão auditável. Aposentadoria não apaga histórico; apontar substituto.
- [ ] Decretos: versões imutáveis, diff, escopo/gatilho, incidentes vinculados, testes, motivo, responsável, rascunho/revisão/ativo/substituído/aposentado. Ativar/deprecar exige decisão explícita e referência de evidência. Reverter cria nova versão; nunca reescrever histórico.

### 7.3 Delegação e concorrência

- [ ] Seletor determinístico sugere especialista por sistema, caminhos, competências, risco, disponibilidade declarada e histórico de validação; retorna motivos, alternativas e contexto mínimo. Arquimago decide se delega. Tarefa pequena vai direto, parecer pontual antes de duplicar implementação.
- [ ] Contrato de tarefa: `delegationId, missionId, planVersion, taskId, specialistId, parentRunId?, goal, paths, read/write scope, risk, prerequisites, contextRefs, deliverables, acceptance, correctionCount, state, leaseId`. Tarefa planejada/na fila/reservada/declarada em execução/aguardando/revisão/validada/falha/cancelada/expirada. Reserva não prova execução.
- [ ] Fila local: máximo dois trabalhadores por missão/projeto conforme política original, uma camada de delegação, duas correções antes de replanejar. Aplicar no dispatcher do pacote; deixar explícito que limites não impedem execução fora dele. Sem scheduler que invoque modelos.
- [ ] Reservas cooperativas por caminho/árvore de diretório/asset composto (cena, prefab e meta); excluir sobreposição de escritores, permitir leitores quando seguro. Normalizar caminhos Windows/case, prevenir symlink escape. Renovação, release, expiração, recuperação pós-crash e intervenção humana; leases não são sandbox nem bloqueio do editor.
- [ ] Relatório proporcional de fechamento: cronista/walkthrough, impacto GDD/Cartógrafa, parecer Relatora e decisão Arquimago; um mesmo agente pode registrar papéis reunidos sem fingir execuções independentes. Em risco alto, exigir revisão separada ou humana.

**API proposta:** manter `propose_candidate`, `record_candidate_trial`, `record_review`, `record_candidate_install`, `record_decree`, `record_delegation`; acrescentar `suggest_specialist`, `prepare_candidate`, `get_candidate_diff`, `list_delegations`, `reserve_task`, `release_task`, `record_task_result`. Aprovação, instalação efetiva e rollback administrativo em endpoints separados e autenticados, nunca em uma ferramenta genérica do agente.

**Aceite 7:** fixture cria Guardião novo em staging, tenta autoaprovação (negada), revisa, aprova versão, instala em workspace temporário e reverte sem alterar arquivos alheios; atualização concorrente invalida aprovação; candidata duplicada sugere alternativa; terceira reserva e escritor sobreposto negados; lease expirada recuperável; teste de importação preserva catálogo Fragmentos; nenhum nascimento confirmado sem prova de descoberta. Documentar o que é cooperativo e o que é garantido pelo pacote.

## 5. Etapa 8 — motor de conhecimento e eficiência (P0)

**Objetivo:** fornecer contexto curto, atualizado, justificável e reutilizável. Maximizar informação útil por consulta, não volume de documentos.

### 8.1 Índice incremental e busca

- [ ] Normalizar registros por ID, tipo, título, escopo geral/projeto, tags, sistema, caminhos, gatilhos, status, versão, hash, origem, fragmentos/seções e revisão. Evitar indexar credenciais e configuração MCP, ignorar diretórios temporários, arquivos fora das raízes permitidas, links inseguros, dados excessivos. Permitir allowlist/exclude local por projeto.
- [ ] Reaproveitar SQLite; índice incremental por hash/mtime com verificação, watcher com debounce e reconciliação integral no startup, alteração, exclusão, rename, Git checkout e overflow. Fallback scan quando eventos FS não forem confiáveis. Cache não pode esconder mudança crítica em leitura por ID.
- [ ] Ranking local explicável: caminhos/sistemas > título/tags > conteúdo; penalizar desatualizado, excluir aposentado por padrão, diferenciar origem e status. FTS5 opcional se disponível; fallback textual obrigatório. Filtrar por tipo, sistema, status e escopo.
- [ ] Resultado pequeno com seção/trecho, origem, motivo, hash, versão, status e próxima ação. Paginação/cursor, limites de bytes, leitura por seção. Proposta de padrão: 8 resultados, máximo 20, até 12 KiB de leitura por chamada e teto total de contexto configurável. Medir bytes e, se tokenizer local confiável estiver disponível, estimativa marcada; não confundir caracteres com tokens.
- [ ] Painel Grimórios: pesquisar, abrir ficha, copiar referência, comparar versões, ver dependências e status. Sem ler fontes não autorizadas. Identidade estável para mesmo documento, lidar com rename por manifesto ou relação registrada.

### 8.2 Dossiês vivos

- [ ] Schema versionado: responsabilidade, fronteiras, arquivos principais, integrações, contratos, dependências, decisões, riscos, incidentes, verificações, autor e baseline observado. Distinguir fato observado, decisão aprovada e hipótese.
- [ ] Git: alterações staged/unstaged/untracked, deletadas/renomeadas e commits, caminhos antigos/novos; propagação por dependência declarada com limite e ciclos tratados. Não executar Git hooks ou comandos arbitrários do projeto.
- [ ] Evoluir revisão lateral: fingerprint de arquivos associados e versão/hash do dossiê, baseline Git e evidência. Calcular atualidade com base na revisão efetivamente inspecionada, não limpar flags se arquivos mudaram após revisão; se Git indisponível, estado desconhecido. Arquivos de dossiê fonte permanecem versionados, índice só projeção. Registrar atualização por diff e não sobrescrever conteúdo automaticamente.
- [ ] Estados `atual`, `precisa revisão`, `desconhecido` (não significa incorreto). Expor alerta e motivo no painel e MCP; dependência marcada não implica que todo código do projeto mudou. Não limpar incidentes por revisar documentação.

### 8.3 Incidentes, prevenção e memória

- [ ] Preservar ciclo de incidente existente; adicionar ocorrências com ID/fingerprint, passos, esperado/observado, ambiente/revisão, causa hipotética/confirmada, correção, teste, prevenção, recorrência, reabertura e vínculo a decreto/guardião/dossiê. Atomicidade e schema; não transformar conclusão relatada em prova independente.
- [ ] Reincidência conta ocorrências distintas e evidenciadas, não logs repetidos. Busca sugere solução comprovada com limites/versão; hipóteses claramente rotuladas. Antes de criar agente novo, consultar histórico e verificar se proteção existente pode evoluir.
- [ ] Fluxo de missão: consultar contexto -> plano -> selecionar verificadores -> executar -> registrar incidentes relevantes -> revisão de dossiês afetados -> fechar com evidência e decisões. Não reescrever todo acervo a cada tarefa.

### 8.4 Métricas e avaliação

- [ ] Coleta mecânica opt-in: duração de execução/espera separada, número de delegações, replanejamentos, correções, contexto retornado em bytes, resultados úteis (marcação do agente/usuário), verificadores executados, falhas, falsos positivos identificados e incidentes recorrentes. Sem capturar prompts/respostas completos.
- [ ] Tokens/custo: registrar apenas contadores oficiais disponibilizados pelo host ou exportados voluntariamente; quando ausentes, `indisponível`. Estimativas separadas da medição. Não usar chamadas extras para coletar métricas.
- [ ] Benchmark A/B no Fragmentos com tarefas comparáveis, baseline sem pacote vs com pacote, mesmos critérios/versão de executor quando possível. Exemplos: localizar sistema, corrigir referência, integrar novo componente, mudança multissistema. Registrar ambiente, dificuldade, ordem/efeito de aprendizagem, repetições, aprovação de testes, tempo, retrabalho e tokens se fornecidos. Mostrar amostra e limitações, não alegar causalidade universal.

**API proposta:** estender `buscar_conhecimento`, `ler_conhecimento`, `listar_resumos_desatualizados`, `registrar_revisao_sistema`, `report_incident`; acrescentar `search_incidents`, `get_system_context`, `get_metrics` (agregados), `record_outcome` (declaração). Administrador controla indexação, retenção e exportação.

**Aceite 8:** watcher detecta create/edit/delete/rename, reconciliação recupera evento perdido; dois projetos isolados; dossiê A marcado por alteração relacionada e B não, revisão elimina sinal apenas se baseline coincide; incidente reaberto mantém histórico; busca fixture inventário retorna referências esperadas com limites; nenhum segredo de fixture aparece; métricas sem tokens mostram indisponível. Benchmark preparado e documentado; resultado real depende do piloto.

## 6. Etapa 9 — pacote de Guardiões e verificadores Unity (P0)

**Objetivo:** reduzir classes recorrentes de regressão com verificações executáveis, sem depender de julgamento do modelo para aquilo que código pode medir.

### 9.1 Motor genérico

- [ ] Registro de verificadores: `checkerId, version, description, category, applicability, inputSchema, allowedRoots, runner, timeout, sideEffects, requiredCapabilities, outputSchema`. Allowlist de runners/argumentos; configuração de projeto não autoriza comando arbitrário. Seleção por caminhos, contratos, tipo e risco, com motivo; execução ampla opcional em fechamento de missão.
- [ ] Resultado: `executionId, checkerId, checkerVersion, projectId, revision, fingerprint, scope, status, findings[], totalFindings, durationMs, evidenceRefs, limitations`. Status `passed`, `failed`, `not_executed`, `infrastructure_error`, `timeout` e `cancelled`. Achado com código, severidade, arquivo/localização, esperado/observado e sugestão não destrutiva.
- [ ] Serviço executa rotinas conhecidas, autentica origem e registra evidência real; separar retorno do agente de evidência do verificador. Para validação de checkpoint, vincular execução que passou ao plano/versão/marco e fingerprint correto, conforme política de evidência aprovada. Resultado antigo não valida árvore modificada; falha/incompletude nunca valida. Admin pode revisar manualmente.
- [ ] Limites de tempo, arquivos, tamanho, paralelismo e saída; cancelamento seguro e logs locais redigidos. Sem alteração de assets por padrão. Reparos são outra operação, proposta por agente e aprovada conforme host.

### 9.2 Matriz de Guardiões

| Guardião | Verificações iniciais e complementares | Limite / execução |
|---|---|---|
| Conhecimento | Schemas, IDs, versões, links internos, caminhos de catálogo/dossiê, consistência de decretos | Node, genérico |
| Assets | GUID duplicado, `.meta` inválido, referência GUID ausente quando universo conhecido, inconsistência de manifesto | Node + Unity quando necessário; pacotes e recursos built-in não são falsos positivos |
| Referências | Campos obrigatórios com contrato, Missing Scripts, referência quebrada, objeto alvo | Unity Editor; opcionais/runtime explícitos não falham |
| Integração | Componente esperado em cena/prefab, configuração exigida, evento/contrato de integração | Unity Editor e teste de projeto, não deduzir intenção pelo nome |
| Serialização | Renome de campo e `FormerlySerializedAs`, alterações arriscadas de tipo, comparação de propriedades exigidas | Sinais estáticos + inspeção real; não inferir perda universal |
| Ciclo de vida | Contratos de init/cleanup, subscriptions, coroutines e testes focados | Heurísticas só como alerta; teste Unity para conclusão |
| Compilação | Compilação de scripts, erros reais, EditMode e PlayMode selecionados | Unity instalado, versão compatível; indisponível != passou |
| Dependências | asmdefs e caminhos declarados, ciclos, impacto entre sistemas, mudanças de pacote | Node + Unity; reflexão/dinâmica não totalmente cobertas |
| Multiplayer | Contratos de autoridade, RPC/ownership, estado replicado e regressões host/cliente | Adaptador ao networking real do projeto; testes locais multi-instância quando aprovados |
| Desempenho | Orçamentos declarados, sinais de alocação/update, profiler/testes com cenário fixo | Sinal estático != problema provado; resultados por hardware/versão |
| Regressão | Casos de incidente, testes selecionados, comparação com baseline | Casos específicos por projeto |

### 9.3 Integração Unity opcional

- [ ] Criar pacote Editor isolado (UPM ou pacote local com assembly Editor; escolher após inspecionar versão Unity/estrutura real) em `integrations/unity`; não poluir domínio genérico. Reutilizar checadores Editor da Colmeia quando houver contrato compatível, não duplicar.
- [ ] Interface de contratos por projeto: ID do objeto/asset estável (GUID e seletor quando aplicável), componente esperado, propriedades obrigatórias/opcionais/runtime, cenário e severidade. Fixtures válidas e defeituosas; exemplos sem assets de produção.
- [ ] Ferramentas Editor para scan selecionado, `SerializedObject`, Missing Scripts, componentes, referências e relatórios JSON. Não abrir e salvar cenas/prefabs automaticamente, não modificar import settings. Se uma inspeção requer carregar cena, preservar e restaurar configuração de editor ou usar cópia isolada, respeitar cenas sujas.
- [ ] Execução batchmode/Unity Test Framework somente com path de Unity configurado, método allowlisted, versão compatível e autorização explícita para efeitos (importar/compilar/executar testes pode rodar código do projeto). Não competir com instância aberta no mesmo projeto; reportar indisponibilidade, permitir execução pelo Editor já aberto ou cópia local autorizada. Limitar timeout e logs. Nunca executar build/deploy/rede arbitrários.
- [ ] Multiplayer e performance: definir adaptadores conforme pacotes reais de cada jogo; não instalar networking/profiler extra automaticamente. Iniciar contratos e fixtures locais, exigir testes reais para evidência. Se Unity/licenças não estiverem disponíveis no CI, rodar contratos e fixtures Node e marcar as verificações Editor como não executadas; não maquiar cobertura.

**Aceite 9:** cada checker anunciado como pronto possui fixture boa e ruim, caso de falso positivo, ausência de ferramenta, timeout, escopo e saída estável. Um erro real de referência/integração em projeto Unity piloto é detectado e corrigido com evidência; relatório read-only; checkpoint não ganha validação com checker falho ou versão divergente. Documentar cobertura e limitações por Guardião. Guardiões que dependem de gameplay/multiplayer real só são certificados após testes correspondentes.

## 7. Etapa 10 — motor visual modular da biblioteca (P1)

**Objetivo:** tornar a biblioteca uma representação expressiva, navegável e compreensível da engenharia real; não apenas um dashboard com sprites. O mundo visual é projeção dos dados do domínio, nunca uma fonte de fatos sobre execução.

### 10.1 Migração de interface

- [ ] Migrar `apps/dashboard` para React + TypeScript, build local (Vite ou equivalente justificado), componentes reutilizáveis, tipos derivados dos contratos, validação de respostas API e estado consistente. Canvas 2D continua responsável pelo mapa e sprites. Não adicionar framework 3D ou backend paralelo. Fixar dependências e lockfile; servir build local pelo serviço, sem CDN, fontes ou analytics externos. Ajustar CSP para build real sem liberar scripts arbitrários.
- [ ] Preservar todas as funções atuais: demonstração isolada, projeto selecionado, missão, busca, histórico, replay, perguntas, decisões, candidatas, dossiês, diagnóstico, exportação. Migrar por módulos com testes de paridade. Não remover suporte de navegador local quando MCP App não estiver disponível.
- [ ] Camada de dados: snapshot inicial, SSE com cursor e dedupe, reconexão/replay, abort de requests ao trocar projeto, estado de carregamento/erro/desconectado, limites de paginação. Evitar reconsultar snapshot inteiro a cada evento; reconciliar lacunas. Nenhum dado de outro projeto em transição de tela.
- [ ] Design system: paleta pedra/madeira/violeta/dourado, tipografia legível para textos longos, painel e botões consistentes, ícones com rótulo, contraste, foco, navegação por teclado, redução de movimento, escala responsiva. Preservar tema de biblioteca e legibilidade de ferramentas de engenharia.

### 10.2 Asset pipeline e direção artística

- [ ] Inventariar atlas atual (Tiny Dungeon) e arquivos fornecidos; verificar licenças reais de 0x72, Tiny Town e Tiny Dungeon, identificar tiles e personagens úteis, hashes e origem. Tiny Town opcional para áreas exteriores. Manter fonte separada de derivados; se licença não permitir redistribuição, usar importação local pelo usuário e substituto licenciado.
- [ ] Definir guia de arte: tile base 16×16, escalas inteiras, paleta harmonizada, contorno, sombras, pivôs e grade. Produzir câmara piloto e mago piloto antes de expandir. Recolorir/adaptar os sprites autorizados, variar chapéus, capas, barba, acessórios, livros, pergaminhos, velas, móveis. Não misturar perspectivas incompatíveis. Sem geração de imagens obrigatória.
- [ ] Atlas reproduzível com manifest por sprite/tileset: origem, licença, modificação, versão, frames, duração, pivô, escala, bounding box, colisão visual e categorias. Ferramenta de build valida recortes, transparência, ausência de bleeding e hashes; não depender de editor proprietário.
- [ ] Identidades estáveis por `agentDefinitionId`: silhueta, cor, chapéu, insígnia/acessório e pose. Arquimago distinto, Mestras, Construtoras, Guardiões, Relatora e Escrivãs reconhecíveis. Mesmo mago mantém aparência entre projetos/sessões conforme namespace; instâncias simultâneas têm indicadores de execução distintos. Não depender só de cor.

### 10.3 Câmaras e layout

| Local | Função real | Conteúdo interativo |
|---|---|---|
| Câmara do Arquimago / Conselho | Coordenação | Plano, tarefas, dependências, decisões, delegação |
| Oficinas dos Artífices | Sistemas especializados | Dossiê, tarefas, alterações, evidências |
| Academia / Sala de provas | Incubação | Candidatas, ensaios, diff, aprovação, instalação |
| Arquivo de Grimórios e Códice | Conhecimento | Skills, decretos, versões e regras aprovadas |
| Posto dos Guardiões | Qualidade | Checkers, achados, logs limitados e evidência |
| Escrivãs / Cartografia | Documentação | Walkthrough, impacto GDD, revisões |
| Posto da Relatora | Revisão e fechamento | Parecer, critérios pendentes e síntese |
| Correspondência e Memorial | Decisões e falhas | Perguntas, ajuda, histórico, incidentes e replay |

- [ ] Modelo modular de sala com `roomId`, tipo, limites, portas, assentos/mesas, décor, caminhos navegáveis e vínculos de entidade. Layout determinístico por seed derivada do projeto e IDs; assentos estáveis após reload e crescimento. Não usar contagem de tokens para expansão.
- [ ] Crescimento por setores/anéis e ocupação, agrupar agentes em salas por família/sistema; instâncias ativas em estações de execução, cadastros ociosos em lista ou área de repouso claramente distinta. Muitas execuções: agregação, filtros e virtualização; não exigir abrir sala para achar uma missão.
- [ ] Câmera pan/zoom inteiro, minimapa ou mapa de câmaras, navegação por portas/abas e busca com foco automático. Clique/toque em mago, mesa, livro ou quadro abre ficha equivalente no painel; interação por teclado/lista. Hit testing consistente com câmera e escala.
- [ ] Testar 1, 10, 50 e 100 definições e várias instâncias; layout não sobrepõe estações e mantém acesso textual. Propor baseline de performance (ambiente documentado; mundo 60 fps quando viável, mínimo 30 fps em cena de referência, sem travar ingestão SSE); medir, não prometer sem benchmark.

### 10.4 Animações e linguagem de estados

- [ ] Estados visuais: repouso, caminhada, leitura, escrita, entrega, espera, revisão, erro, ingresso/aposentadoria. Derivar de estado do domínio por regras explícitas. Deslocamento e ações ornamentais são ilustrativos, nunca evidência de pensamentos, ferramentas ou etapa não observada.
- [ ] Máquina de animação, interpolações, frames consistentes, trajetos entre mesas/estantes, fila de transições e fallback para sprites estáticos. Animação de entrada apenas para nova instância/definição confirmada, não para proposta. Sem movimento intenso em modo reduzido; pausa quando aba oculta.
- [ ] Balões de diálogo mostram pergunta/ajuda real, com estado e link; efeitos mágicos discretos para marco validado, nova evidência ou verificação. Não transformar erro em pontuação, XP, competição ou incentivo a criar agentes. Sons ambientes e efeitos sonoros opcionais, desativados por padrão até haver assets e controle de volume.
- [ ] Replay controla cursor, play/pause, velocidade e navegação por eventos; não executa decisões nem altera projeto. Faixa histórica persistente, demo com marcação permanente e armazenamento isolado. Explicar lacunas de observação.

### 10.5 Painéis completos e QA

- [ ] Missão: objetivo, versão do plano, árvore de tarefas, pesos, progresso validado/relatado, evidências, bloqueios, revisão, dependências e alterações de escopo. Ficha de mago: definição, versão/origem, competências, execuções, fila, dossiês e histórico. Mago cadastrado não equivale a trabalhando.
- [ ] Academia: diff de versões, evidência, transições permitidas, aprovação vinculada ao hash, rollback e estado de descoberta. Grimórios: busca, seção, status de atualidade, diff, vínculos. Guardiões: achados por severidade e escopo, resultados e logs limitados. Inbox: filtros, correspondências e ajuda. Diagnóstico: host, serviço, cobertura, fila, versões, armazenamento e exportação.
- [ ] Testes de componentes, integração e E2E browser com fixtures isoladas. Verificar busca, foco, navegação, clique, teclado, contraste, reduzir movimento, zoom, replay, projeto trocado, desconexão, estados vazios e erro; testar resoluções desktop e tela estreita. Screenshots reais do build, não mockup apresentado como execução. Capturas sem credenciais.

**Aceite 10:** build local sem CDN; paridade com v0.2.0; atlas reprodutível; 4 câmaras existentes aprimoradas e demais áreas acessíveis; layout se expande de forma estável; animações coerentes com dados; busca e fichas operáveis sem Canvas; replay/demo não permitem decisões; comparação visual e medição de performance anexadas. Polimento artístico só encerra após verificação visual real.

## 8. Etapa 11 — comunicação avançada, ajuda e conselho (P1)

**Objetivo:** reduzir bloqueios e decisões repetidas sem criar uma segunda conversa autônoma ou consumir cota por polling contínuo.

### 11.1 Correspondência

- [ ] Enriquecer a entidade `Question`: ID, projeto/sessão/run/tarefa, versão de plano, autor, contexto, tentativas/evidências, opções, recomendação, impacto, caminhos, consultiva/bloqueante, prazo opcional e estados. Compatibilidade com eventos v0.2.0.
- [ ] Estados: aberta, adiada, respondida/aguardando entrega, reconhecida, encerrada, arquivada, desatualizada. Usuário pode responder, adiar, arquivar ou solicitar parecer. Silêncio não autoriza ação. Prazo não encerra como sucesso; só aplicar alternativa previamente autorizada e ainda válida.
- [ ] Respostas versionadas e idempotentes, confirmação explícita, verificação de sessão/run/task/planVersion, impedir entrega duplicada e reconhecer respostas atrasadas como desatualizadas. Preservar histórico quando missão termina/cancela/replaneja.
- [ ] Bloqueio afeta somente tarefa e dependências pertinentes; outras tarefas continuam. Fila ordenada por impacto e tempo, filtros por mago/missão/status, indicador de não lidas e badge de pendências. Notificações locais opcionais no navegador mediante permissão; evitar alertas excessivos e não prometer push móvel.

### 11.2 Ajuda e conselho

- [ ] `HelpRequest` com problema, contexto mínimo, o que foi tentado, especialista sugerido, tipo parecer/revisão/implementação, risco, evidências e tarefa de origem. Vincular à fila da etapa 7. Usuário/Arquimago escolhe especialista existente, prioriza ou recusa. Não criar aprendiz só porque pedido de ajuda foi aberto.
- [ ] Seletor explica por que sugeriu Mestra/Guardião. Solicitação de parecer read-only por padrão; implementação requer reserva de escrita e contrato. Respeitar limite de trabalhadores, uma camada e duas correções. Relações entre magos são arestas de delegações/pareceres registradas; sem inferir relações inexistentes.
- [ ] Conselho reúne recomendações, evidências e divergências em registro curto; decisão final com autor e motivo. Separar parecer declarado de revisão independente comprovada. Atualizar Cronista/Cartógrafa/Relatora quando relevante.

### 11.3 Transporte e retomada

- [ ] Manter `list_answers` + `acknowledge_answer`; consulta no próximo checkpoint, não polling contínuo de modelos. Adicionar `list_help_requests`, `request_help`, `record_opinion`, `record_resolution` e consulta de pendências por run. Campos novos são contratos internos.
- [ ] Fallback obrigatório: botão copiar mensagem para colar na conversa Antigravity, com ID/versão/contexto mínimo. Mostrar aguardando entrega até ack. Se resposta for reconhecida mas execução não continuar, mostrar recebido, não retomado.
- [ ] Elicitation somente se negociada e testada em cliente real; não manter tool call indefinidamente e não assumir interrupção assíncrona. Retomada programática opcional somente por API oficial da versão instalada e com consentimento do usuário quando necessário. Não automatizar cliques no host para contornar autorizações.
- [ ] MCP App (M7): servir UI compatível/reutilizada, confirmar negociação e permissões, modo compacto e navegação para navegador local quando host não renderiza. Testar CSP, transporte e ausência de capacidades. Não duplicar banco, regras ou interface inteira.

**Aceite 11:** duas tarefas paralelas, uma bloqueada por decisão; usuário responde, agente autorizado no contexto correto reconhece uma vez, tarefa sai de aguardando; resposta velha rejeitada; ajuda entra na fila sem terceiro trabalhador; fallback copia texto correto; demo/replay não enviam decisões reais. Quando host suporta retomada, demonstrar uma retomada real e idempotente; caso contrário registrar limitação e manter fluxo manual funcional.

## 9. Etapa 12 — produto instalável, atualização e operação (P1)

**Objetivo:** instalar e administrar o MagicArchive em Windows de forma previsível, sem obrigar o usuário a editar JSON, compilar frontend ou perder configurações existentes.

### 12.1 Assistente de instalação e projetos

- [ ] Preservar bootstrap CLI e automação de CI; criar assistente gráfico local (PowerShell GUI ou UI local empacotada, decisão documentada) com escolher pasta, validar projeto, selecionar/importar catálogo, preview do diff MCP, dependências, caminho de dados, porta, diagnóstico e opção de atalho. Não exigir login MagicArchive ou serviço externo.
- [ ] Verificar Node/runtime, Git e Unity opcional, versão Antigravity/CLI agy, permissões e espaço. Suportar caminhos com espaço/acentos, instalação sem admin quando possível. Runtime pode ser incluído ou instalado pelo usuário via fonte oficial; licenças e tamanho documentados. Frontend compilado acompanha release.
- [ ] Gerenciamento de projetos: cadastro, nome legível, raiz, catálogo, estado, credenciais específicas, selecionar projeto e desregistrar preservando dados. Múltiplas sessões/instâncias MCP para um serviço local por usuário; detectar porta ocupada e instância existente sem matar processos alheios. Atualizar porta/config de forma explícita e consistente.
- [ ] Importação guiada Fragmentos: preview IDs/aliases, conflitos e precedência. Não duplicar Arquimago e não substituir definições locais. Integrar workspace MCP e plugin via métodos oficiais; manter backup, preservar outras entradas, oferecer modo manual. Confirmar discovery real à parte.

### 12.2 Versões, backup e migração

- [ ] Versionar aplicação, plugin, esquema SQLite, eventos, templates e atlas. Migrações transacionais testadas de base v0.1/v0.2 para v1.0; não redefinir `user_version` cegamente; abrir DB novo ou antigo de forma controlada. Projeções reconstruíveis. Falha interrompe upgrade com mensagem clara e mantém estado recuperável.
- [ ] Backup consistente SQLite e metadados de instalação/config de forma separada, sem credenciais por padrão. Manifest com hashes, versão, timestamp, escopo e integridade. Restaurar para área temporária, verificar compatibilidade, preview e aprovação explícita antes da troca. Não copiar DB aberto de forma insegura; coordenar serviço parado/lock quando necessário. Rollback de versão com backup compatível.
- [ ] Política de retenção configurável para eventos, logs, índices e backups; não apagar dados silenciosamente. Antes de compactar/purgar eventos, garantir exportação e preservação do estado atual/replay dentro da janela retida. Exportar paginado/streaming com limites, filtro de projeto e redigido; importação/restore validados e explícitos. Demo sempre separado.
- [ ] Atualizador: detectar release local ou GitHub autorizado, verificar hash do pacote, mostrar notas de versão, backup, instalar em staging, trocar e health check; rollback se falhar. Sem autoatualização silenciosa. Verificar assinatura se houver infraestrutura de assinatura; não declarar assinatura de confiança sem chave/certificado. Publicação permanece privada; não publicar marketplace automaticamente.
- [ ] Desinstalação: remover apenas artefatos registrados do MagicArchive, preservar outras entradas MCP e dados; apagar dados somente por escolha separada e confirmação. Caso configuração tenha sido editada, mostrar conflito em vez de restaurar backup integral sobre mudanças do usuário.

### 12.3 Empacotamento e manutenção

- [ ] Release Windows portátil/instalador assistido, artefato zip com build, scripts, manifests, licença/avisos de dependências e assets, versão/hashes SHA-256, instruções, notas e diagnóstico. MSI/assinatura de código podem ser evolução caso haja infraestrutura apropriada; não exigir certificado pago para v1.0 local.
- [ ] Atalho inicia serviço e abre navegador com mecanismo seguro de bootstrap, não expõe token em URL compartilhada/logs; revisar armazenamento de credenciais e ACL Windows (usuário local). Estado do serviço, fila, DB, índice, disco, versões e conectividade em tela de diagnóstico; exportação sanitizada de relatório de suporte. Sem upload automático.
- [ ] Manual rápido, guia de desenvolvimento, troubleshooting (porta, Node, MCP, hook, plugin, Unity bloqueada, permissões), recuperação, rollback e FAQ. `AGENTS.md`, decisões arquiteturais, CONTRIBUTING, CHANGELOG e checklist versionados. Licença do próprio código decidida pelo responsável antes de distribuição pública.
- [ ] CI: lint, typecheck, build, unitários, contrato, integração, E2E browser e smoke de instalação/desinstalação Windows. Pipeline de release manual/tag, artefatos com hashes e testes; não publicar release como definitiva enquanto aceite real estiver pendente.

**Aceite 12:** instalação limpa em Windows, atualização de dados v0.2 preservando histórico, conflito MCP não sobrescrito, duas instâncias MCP coexistem, exportação/restore reproduzem estado, falha de upgrade recupera versão anterior, desinstalação mantém dados e configurações alheias. Release reproduzível com hash e manual; validação agy real e piloto registrados. Ambiente sem host executa testes de instalação sem alegar descoberta.

## 10. Ordem de execução, dependências e entregas

Esta ordem é proposta para reduzir retrabalho; não é calendário nem promessa de prazo. Cada pacote deve ser integrável sem depender de toda a etapa seguinte.

| Pacote | Conteúdo | Depende de | Marco de entrega |
|---|---|---|---|
| A | T0, contrato/migração, auditoria e baseline | v0.2.0 | Diagnóstico + critérios congelados |
| B | 7.1–7.2 catálogo, staging, publicação e rollback | A | Academia materializa definições seguras |
| C | 7.3 delegação, seleção, leases e contratos | A/B | Arquimago organiza trabalho cooperativo |
| D | 8.1–8.3 índice, dossiês, incidentes | A; pode correr junto de B/C | Memória viva e busca limitada |
| E | 9.1 registro/runner/evidência + checkers genéricos | A/D | Guardiões determinísticos |
| F | 9.2–9.3 pacote Unity e contratos | E; inspeção do Fragmentos | Checkers Editor e integração opcional |
| G | 8.4 métricas + benchmark | C/D/E | Instrumentação sem prometer economia |
| H | 10.1 migração React/TS e paridade | A; arte pode iniciar em paralelo | Dashboard compilado funcional |
| I | 10.2–10.5 mundo visual, atlas, câmaras e QA | H; contratos B–G | Biblioteca navegável e viva |
| J | 11.1–11.2 inbox, conselho e ajuda | C/H | Comunicação avançada |
| K | 11.3 adaptação ao host e MCP App condicional | J + matriz real | Fallback obrigatório, integração opcional |
| L | 12.1–12.3 instalação, backup, upgrade, release | A/H e contratos estabilizados | Candidata a release Windows |
| M | Piloto real M0/M6 e aceite final | L e partes relevantes anteriores | v1.0 certificada no escopo observado |

Versões propostas: v0.3 núcleo evolutivo (A–C), v0.4 conhecimento e Guardiões (D–G), v0.5 experiência visual e comunicação (H–J), v0.6 release candidate (K–L), v1.0 após aceite M. Não usar a numeração como prova de conclusão. Podem ser ajustadas sem perder rastreabilidade.

**Divisão de trabalho no próprio Antigravity:** Arquimago integra e controla contratos; no máximo dois especialistas trabalhadores, com escopos não sobrepostos. Mestra de arquitetura e Guardião de qualidade revisam mudanças críticas quando disponíveis; não exigir agente adicional para toda tarefa pequena. Frontend/arte pode avançar em paralelo à memória/checadores depois da estabilização do contrato. Um escritor por arquivo/cena/prefab; delegação sem concorrência de escrita.

## 11. Estratégia de testes e matriz de aceite

| Tipo | Casos mínimos |
|---|---|
| Unidade | lifecycle candidato/pergunta/decreto, pesos, impacto, ranking, seleção, regras de lease, atlas/layout |
| Contrato | schema envelope, MCP tool list/call/erros, HTTP auth, SSE cursor e replay, formatos do checker, adapter fixtures |
| Persistência | migração, crash, retry, atomicidade, dedupe, dois projetos, backup/restore e rollback |
| Segurança | traversal e symlink, escaping UI, tokens fora de logs, acesso cruzado, autoaprovação, pacote adulterado, comando não permitido, decisão desatualizada |
| Conhecimento | create/edit/delete/rename, watcher overflow, revisão Git, segredo de fixture, seção/limites, busca relevante |
| Unity | fixture boa/ruim, falso positivo conhecido, ausência do editor, versão errada, timeout, contrato obrigatório/opcional/runtime, testes reais selecionados |
| Visual/browser | snapshot e reconnect, busca, ficha, zoom/pan, teclado, reduced motion, demo/replay, troca de projeto, decisões, screenshots |
| Windows | instalação, paths Unicode/espaços, porta ocupada, idempotência, merge MCP, upgrade, restore, desinstalação, configurações personalizadas |
| Host real | plugin discovery, MCP, hook real, sessão observada, plano/validação, delegação conforme capacidade, pergunta/ack, restart, dois projetos |
| Métricas | ingestão p95, UI frame rate, contexto retornado, taxa de falso positivo, duração, retrabalho; contadores indisponíveis não inventados |

Todo teste automatizado deve registrar versão, ambiente, escopo e status; fixture sintética é identificada. Não misturar execução demo com dados reais. Para cada PR: testes pertinentes e regressão geral; erros conhecidos com ticket e impacto; revisão de alterações de segurança. Teste falho bloqueia merge de sua funcionalidade; testes não executáveis ficam marcados com motivo e não contam como aprovados.

## 12. Piloto real de ponta a ponta — Fragmentos

Este é o fechamento obrigatório do plano original (M0/M6) e da versão 1.0. O agente que implementa código sem acesso ao PC do usuário deve preparar scripts, casos, documentação e coleta redigida; não declarar executado.

1. Registrar versão Windows, Node, Git, Unity e Antigravity App/CLI. Instalar MagicArchive em pasta com espaços e acentos; backup e preview de configuração. Abrir o Fragmentos que contém catálogo da Colmeia, em branch de teste.
2. Confirmar discovery de plugin, skills e MCP no Antigravity; chamar catálogo e comparar IDs com arquivo fonte, sem duplicar Rainha. Verificar diagnóstico e sessão real, hook documentado e evento no painel. Correlação desconhecida fica não atribuída.
3. Missão sem mudança de gameplay: localizar sistemas e contratos, registrar plano ponderado (incluindo revisão e documentação), selecionar Guardiões pertinentes e executar checkers read-only. Um marco com relato deve mostrar relatado e não validado; depois anexar evidência independente adequada. Replanejar e reabrir um marco.
4. Propor melhoria de proteção em fixture temporária (não criar regressão no jogo), consultar incidentes, preparar candidata, revisar, aprovar, instalar somente em workspace autorizado, confirmar descoberta quando suportado e reverter. Conferir versão anterior e arquivos alheios preservados.
5. Abrir pergunta bloqueante e pedido de ajuda; usuário responde pelo painel, verificar ack no run correto, tentar resposta atrasada. Observar outra tarefa independente. Se retomada nativa não existir, usar copiar mensagem e confirmar recebimento manual.
6. Reiniciar serviço/navegador/host; confirmar histórico, replay, fila, dossiês e estado. Abrir segundo projeto de teste, garantir isolamento. Validar exportação, backup, restore e desinstalação em ambiente de teste.
7. Realizar benchmark com tarefas comparáveis, registrando limitações. Capturar imagens reais da biblioteca e relatório de diagnóstico sanitizado. Atualizar matriz de capacidades, bugs, cobertura, resultados e limitações no checklist.

**Prompt sugerido para o piloto:**

> Use o protocolo MagicArchive e os agentes existentes da Colmeia. Não altere gameplay. Registre uma missão curta de diagnóstico de integração do inventário, consulte somente os grimórios relevantes, registre o plano com pesos e critérios verificáveis, selecione um Guardião pertinente e execute verificações somente leitura. Mostre a diferença entre relato e evidência, registre uma dúvida consultiva e consulte a resposta no checkpoint. Termine com síntese, estado das validações e limitações. Não invente dados de atividade, não crie novos agentes sem necessidade e respeite os limites de delegação.

## 13. Definição de pronto e evidências por entrega

Cada pacote A–M exige:

- código na branch correta, sem mudanças alheias nem segredos;
- schema/contrato e migração quando pertinente;
- testes positivos, negativos e regressões com resultado real;
- documentação de uso, decisões tomadas, riscos e rollback;
- demonstração verificável (fixture, resultado de checker, diff, captura real, teste ou relatório de host conforme o caso);
- checklist atualizado com links de commit/CI e lacunas explícitas;
- PR revisável sem merge automático na main.

**v1.0 pronta:** todas as funções obrigatórias das etapas 7–12 implementadas e aceitas no ambiente pertinente, sem falhas críticas conhecidas, com distribuição privada recuperável, piloto real e matriz de capacidades. Integrações opcionais não suportadas (MCP App, elicitation/retomada automática, correlação nativa de subagentes) podem ser excluídas do aceite somente se o fallback obrigatório for funcional e a limitação aparecer na interface/documentação. Um verificador que exige Unity não pode ser certificado sem execução Unity. Um projeto que não usa multiplayer não comprova o Guardião multiplayer; manter sua cobertura específica como pendente até fixture e projeto apropriados. Nenhuma certificação global com base só em CI.

## 14. Riscos, decisões e recortes

| Risco | Mitigação / decisão |
|---|---|
| Host muda formato de plugin ou hook | Matriz por versão, adapter pequeno, fixture real, fallback manual |
| Agente ignora reserva cooperativa | Documentar limite, detectar conflitos, revisão Git, não alegar sandbox |
| Dossiê ou incidente passa informação errada | Hash, estado, revisão e evidência, hipótese rotulada |
| Checkers Unity falsos positivos | Contratos explícitos e opcionais/runtime, fixtures, severidade e limites |
| Mais especialistas aumentam consumo | Delegação seletiva, evitar chamadas decorativas, medir comparáveis |
| Frontend regressa durante migração | Paridade por módulo, E2E, release separada |
| Assets incoerentes/licenças | Guia de arte, inventário e manifesto, derivados autorizados |
| Upgrade corrompe histórico | Backup consistente, migração transacional, restore testado |
| Configuração local vaza dados | Escopo por projeto, autenticação, ACL, redigido, sem cloud |
| Requisitos crescem indefinidamente | Entregas A–M, aceite verificável; M9 e recursos não essenciais no backlog |

**Fora do escopo:** outros executores, inferência no serviço, compra de assets, hospedagem cloud, multiplayer da biblioteca, economia gamificada/XP, editor de código próprio, previsão de ETA sem amostra, Marketplace/publicação pública, pagamento ou assinatura adicional. Backlog opcional pós-v1.0: exterior Tiny Town, decoração ampliada, sons refinados, dashboards analíticos mais ricos, outros adaptadores somente após decisão do usuário.

## 15. Fontes e referências de continuidade

- [Plano original v1.2](https://github.com/TavernaDasMilPortas/MagicArchive/blob/magicarchive-six-stages/docs/plano-implementacao-v1.2.md): objetivos, M0–M9, regras de progresso, arte, recursos de qualidade seção 20.
- [Status das seis etapas](https://github.com/TavernaDasMilPortas/MagicArchive/blob/magicarchive-six-stages/docs/six-stages.md): limites reais de v0.2.0.
- [Checklist](https://github.com/TavernaDasMilPortas/MagicArchive/blob/magicarchive-six-stages/docs/checklist.md), [status](https://github.com/TavernaDasMilPortas/MagicArchive/blob/magicarchive-six-stages/docs/status.md), [validação host](https://github.com/TavernaDasMilPortas/MagicArchive/blob/magicarchive-six-stages/docs/host-validation.md).
- CI v0.2.0: [rodada 1](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47437104993), [rodada 2](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47437296276), [rodada 3](https://github.com/TavernaDasMilPortas/MagicArchive/actions/runs/47437467863). A última foi conferida como concluída com sucesso; não significa host certificado.
- Documentação oficial Antigravity indicada no repositório: https://antigravity.google/docs/build-plugins , https://antigravity.google/docs/hooks , https://antigravity.google/docs/mcp . Confirmar conteúdo e versão durante implementação de capacidades específicas. Este plano não adiciona afirmações de suporte nativo sem ensaio.

## 16. Instrução curta para acompanhar o plano em outro chat

> Continue a implementação do MagicArchive no repositório https://github.com/TavernaDasMilPortas/MagicArchive.git a partir da branch `magicarchive-six-stages` (confira HEAD). Leia este plano e os documentos existentes, preserve a v0.2.0 e implemente em branch própria os pacotes A–M das etapas 7 a 12, com commits e testes. Não se limite a produzir outro plano. O objetivo é deixar o produto pronto para uso real com o Antigravity como único executor de IA, com o Fragmentos como piloto, sem modificar gameplay. Reaproveite os assets enviados e a Colmeia existente. Não introduza IA, bot ou assinatura externa. Avance em tudo que for possível sem o host local; deixe os passos que exigem meu computador claramente preparados e registrados, sem fingir que foram validados. Entregue a branch publicada, resultados CI, instruções de teste e lista de pendências verdadeira. Não dê merge na main automaticamente.
