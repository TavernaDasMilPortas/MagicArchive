# CONSECRATION_CHECKLIST — revisão 2

Base auditada `4446df18c833afd8dbe9251663dbe8982e3f8dca`. Produto ainda não implementado nesta sessão. As 30 provas abaixo estão **not_executed**; 13 testes baseline não contam como Consagração.

## Regras de resultado

`pass/fail/blocked/not_executed/not_applicable` são distintos. Toda prova requer ID, ambiente, OS, Core/Companion/UPM/host/CLI/Editor, commit/dirtyDigest, comando/procedimento, executor, verificador, resultado, artefatos com hash, data, limitações e repetição. N/A não suprime requisito obrigatório. Adapters mockados, tela funcional ou documento não bastam para capacidade real.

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


## Campos de execução por prova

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
