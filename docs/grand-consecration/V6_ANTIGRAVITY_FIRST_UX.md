# Antigravity First — arquitetura, referência visual e matrizes de aceite
Revisão 2 · 10/12/2026 · complemento obrigatório a [N1–N7](V6_ANTIGRAVITY_FIRST_ROADMAP.md).
Referência visual oficial [HTML original do criador](references/MagicArchive_V6_Prototipo.html), 74.760 bytes, SHA-256 f58965532a299806da8a871b2c4602fdd22fc7573ba58a177d0b74f06db9b718. Arquivo idêntico ao recebido, não empacotar sua lógica simulada como aplicação de produção. O exemplo Fragmentos/Pixel Art Studio não autoriza operar aquele projeto. A auditoria deste documento analisa integralmente o texto/CSS/JS do protótipo; inspeção visual comparativa no host real e screenshots de produção serão executadas nos respectivos marcos.

## 1. Contrato do host e estratégia de migração
Fontes oficiais verificadas em 10/12/2026:
- https://antigravity.google/docs/mcp-apps/ — App 2.34.0+ com extensão io.modelcontextprotocol/ui; global, aux_pane, inline e file. IDE/CLI sem renderização interativa, CLI ignora app-only. Global não disponibiliza capacidades dependentes de conversa e lançamento manual passa {}.
- https://antigravity.google/docs/commands/mcp-app-development/ — comando oficial para scaffolding; não é necessário rodá-lo para reescrever plugin existente.
- https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx — transporte iframe/host JSON-RPC, recursos ui://, meta visibility, isolamento.
- https://apps.extensions.modelcontextprotocol.io/api/documents/Patterns.html — SDK ext-apps, host context e theming.
- https://apps.extensions.modelcontextprotocol.io/api/documents/authorization.html — fluxos OAuth descritos para MCP Apps; não assumir que este stdio/local host fornece prova de clique humano nem migrar automaticamente para OAuth.
Documentação confirma suporte do produto, não capacidade efetiva da versão instalada. agy CLI 1.5.27 histórico não é App 2.34.0. A prova deve registrar versão do App, plugin, protocolo negociado, capabilities/mime, entrypoints e resultado por operação. Nenhuma chamada de IA/cota nova para esta pesquisa.

### Arquitetura alvo (proposta, ainda não implementada)
```
Antigravity App (global Mesa / aux_pane missão / inline decisão)
     UI compartilhada (React + tokens + typed view models)
       | MCP App transport, ferramentas de projeção e intenções limitadas
       v
bridge MCP / sessão autorizada ---- agente MCP textual (project principal)
       | leitura e solicitação de intenção NÃO privilegiada
       v
Core HTTP / command services / policy / receipts / SQLite canônico
       ^                  |
       | confirmação      | intentId + resumo/hash, status
       |
broker humano confiável (host se houver prova, senão GUI local estreita)
       | credencial isolada no processo confiável, nunca iframe
       v
instalação/recuperação/offline: GUI local independente, Core parado quando exigido
```
Dashboard browser existente = adaptador de contingência sobre mesmos componentes e contratos; não criar segunda aplicação independente. O Core permanece serviço local, não substituir SQLite por localStorage, não permitir frontend conectar diretamente a endpoints privilegiados. No App global, seleção explícita de projeto entre os já autorizados; sem seleção válida, tela de onboarding; nunca inferir identidade de workspace só por nome. No painel lateral, a conversa é contexto de navegação, não identidade de execução. Cache de UI por projeto/sessão/versão somente para preferências e projeções, nunca autorizações. Mudança de projeto invalida seleção, intents, requisições em andamento e cache. Ações de agente e humanas continuam separadas. Se App não disponível, IDE/CLI usam ferramentas textuais para atos de agente; atos humanos usam GUI confiável. O browser continua contingência documentada, sem abrir automaticamente, sem apagar funcionalidades antes da paridade.

### Implementação incremental
1. N1: inventário de comandos e capability handshake; corrigir a suposição mcpAppSupported=true quando a extensão está ausente. Exigir negociação efetiva e verificar serverTools/contexto do host; não confiar em clientInfo ou argumentos para autenticação. Conservar modo bootstrap/persistente/piloto isolado. Não chamar tools administrativas com token do projeto.
2. N1: contrato tipado de intent/preview/status, política e receipt. Reutilizar mecanismos existentes (policy approvals, approval versions, project-bootstrap, consent WinForms) em vez de estado paralelo. Novo ledger apenas para o ciclo de intenção quando necessário, referenciando comando canônico; migração versionada com preservação de bytes. Testar uma ação real.
3. N2: extrair UI React independente de transporte. Código atual api.ts injeta token e usa fetch; App.tsx compõe drawers; native-portal.html é bundle grande com mountNativeArcanePortal, recursos e transporte próprios. Localizar fonte/bundler, extrair componentes e câmera/mapa; não editar artefato gerado como fonte. Definir interface UiTransport (query, preview, requestIntent, status, subscribe/poll/cancelRead; sem admin token), tipos compartilhados validados no runtime, invalidation e paginação. Adaptador MCP usa callServerTool/resultado structuredContent; adaptador local confiável usa HTTP somente no processo adequado. Nunca copiar lógica de risco, aceite ou autorização para JS visual. Build do mesmo código em single-file ui:// com recursos locais e CSP fechada; tema/tokens e resize do host via APIs negociadas. Incluir bundle, assets e hash no release.
4. N2–N5: migrar por jornada vertical; preservar painel legado até equivalência de dados e ações; ligar botão a commandId estável, requisitos e receipt, desabilitar com explicação e recuperação quando indisponível. Atualizar via polling/paginação curta ou assinatura suportada, sem assumir SSE dentro do iframe. Dedupe e cancelamento de leitura ao sair da página; jobs duráveis continuam no Core. Proibir window.prompt/confirm em jornadas críticas novas. Ações sem gate implementado são indisponíveis e NÃO contam como entregues.
5. N6: migrar conhecimento/Observatório/ajustes/transferência e paridade dos extras. Offline GUI chama engine existente por IPC local allowlist, sem abrir localhost no navegador, sem PowerShell obrigatório. Não confundir WebView empacotada local de recuperação com App nativo. Não introduzir dependência de WebView não verificada; WinForms existente é fallback seguro.
6. N7: package e jornada real, rastrear lançamentos de processo/links (incl. tentativa de browser) em fixture e host autorizado, comprovar ausência de uso cotidiano de dashboard. Browser só contingência explicitamente acionada.

### Protocolo humano seguro
A visibilidade app-only organiza a interface, **não é fronteira de segurança**. Nenhuma chamada de ferramenta, bool confirmHumanApproval, userId, source, sessionId, runId, nonce fornecido por modelo ou JS, título de botão, metadado MCP ou token de projeto prova ação humana. A CLI documentada expõe até helpers app-only. Requisição de intenção pode vir de agente, mas só produz uma pendência, sem conceder autoridade. Projetar:
- Intent canônico contém operationKind allowlisted, projectId do binding autenticado, targetId(s), targetHash/previewHash, expectedRevision, planVersion/hash, baseline quando aplicável, política vigente, risco calculado Core, args normalizados e digest, criado por principal real, prazo, idempotencyKey, estado. Não aceitar actor/grant/risk independente do cliente. Segredos não aparecem na representação.
- Preparação do preview pelo Core e comparação de hash/versão antes de mostrar, sem efeitos. Confirmação humana via superfície efetivamente autenticada e separada; se host fornecer somente metadado app-only, tratar como não comprovado. Broker local (processo confiável com credencial admin não acessível ao iframe/modelo) abre diálogo nativo com operação, projeto, alvo, efeito, risco, diff e alternativas exatas, confirmação explícita; negar headless e parâmetros de aprovação automáticos. Nonce/consent interno, curto, escopo e single-use, não retornado em tool payload. Rate-limit pedidos, recusar flood e intent conflitante; usuário pode recusar/expirar/revogar.
- Commit CAS reconsulta autoridade, revisão, hash, baseline, capability, estado/lock e gates. Se mudou, stale e nova revisão; não aceitar confirmação antiga. Idempotência por operação normalizada; mesma chave+payload devolve recibo; chave+payload diferente conflita. Persistir intent antes do efeito, transação quando só DB; quando disco/host, journal+receipt, falha incerta -> recovery_required e reconciliação, jamais retry cego. R4 permanece bloqueado sem revisão independente comprovada.
- Separar autorização, materialização, instalação, descoberta, execução, validação e arquivo; cada um tem gate/recibo. A revogação impede futuras ações e retomadas dependentes; não promete parar processo externo já iniciado. UI mostra estado do Core, refetch após receipt, nenhuma alteração otimista de estado canônico. CorrelationId e safeAction em erros; não expor tokens, caminhos sensíveis fora do contexto autorizado nem prompts brutos.
- Testes: raw stdio/CLI tentando app-only/confirmar via args, principal errado, fake host metadata, troca de projeto, exfiltração por erro/HTML, replay, concorrência, retry após perda de resposta, expiração, revoke/replan, crash, baseline stale; positiva por broker autenticado + persistência verificada; teste App real distinto de CDP/fixture.

## 2. Design System Arcano — leitura integral do protótipo
CSS :root e body.light fornecem tokens; fonte base system-ui/Segoe UI 14px/1.55, Georgia 20px apenas marca, mono 12px em código. H1 34px/1.2 (29px compacto), H2 20, H3 15; eyebrow 11 maiúscula espaçada, microtexto 11–13. Marca estrela, ícones SVG stroke 1.6, avatares pixel art, dourado para ação primária e lilás para destaque contextual. Cards superfície de painel, borda 1px, raio 12px, padding 20px (16 compacto), controles raio 8px, spacing predominante 8/12/16/20/24/28/32. Shell sidebar 244px (215 abaixo 1100), topbar sticky 66px (58 abaixo 850), conteúdo max 1440, padding 32x36 (22x16 compacto). Grid two 1.65:1, equal, three/four, empilhamento abaixo 850, sidebar overlay 260 e botão menu; 450 compacta mapa, números e stepper. Preservar coerência com o host quando CSS tokens disponíveis, sem forçar tamanho de página inteira no side pane. Preferir container queries quando possível.
| Token | Escuro | Claro |
|---|---|---|
| bg | #101216 | #f5f4f0 |
| panel | #191c23 | #ffffff |
| panel2 | #20242d | #f1efe9 |
| border | #30343e | #dedbd3 |
| text | #edf0f5 | #272933 |
| muted | #a7afbc | #616570 |
| accent | #d3bb8a | #765722 |
| accent2 | #a89adc | #65539a |
| green | #83c3a7 | #216e53 |
| amber | #e8b977 | #8c5c12 |
| red | #eaa0a0 | #a63f43 |

Componentes do protótipo: sidebar/brand/project selector/status/breadcrumb/search, head/eyebrow, hero de próxima ação, cards de métrica/progresso, actionrow/symbol, listrow, tag/status, steps, notice, checkrow, kv, tabs, table/scroll, details/diff/pre/code, formfield/radio choice, avatar, timeline, empty, dialog/overlay, toast, mapgrid/room. Reaproveitar linguagem visual, não os handlers inline. Componentes de produção: ArcaneShell, PageHeader, ProjectContext, Breadcrumbs, CommandSearch, ActionCard, MetricCard/UnknownMetric, Status, Stepper, EvidenceList, DiffViewer, EntityCard/Inspector, Timeline, AccessibleDialog, FormField, AsyncAction, Error/Empty/Loading/Stale/Recovery, ResponsiveGrid, MapViewport. Nomes novos propostos; reutilizar equivalentes existentes sempre que possível.
Comportamento HTML: localStorage magicarchive-v6-demo-20261209, S/initial/mutate, toasts 4s, go preserva seleção em storage, tabs, modais, reset, Ctrl/Cmd+K, Escape, click fora, copy/export feedback, histórico limitado 20. Produção: preferências não críticas podem persistir localmente por projeto, histórico e operações no Core, não importar S nem demo. Toast só após confirmação real e status live; operações longas mostram progresso de job (desconhecido se não fornecido), botão em voo com mesma chave de retry. Busca demo só títulos — produção busca entidades/knowledge/missões/decisões com autorização, paginação e debounce; nenhum dado cruzado.
Acessibilidade presente no protótipo: focus-visible 3px lilás, aria-current/aria-label/aria-modal/aria-live, ESC e reduced motion, tema contrast. Melhorias obrigatórias: dialog focus trap e restaurar foco no acionador, inert background, label/descrição associada (alguns labels do HTML não têm for), contraste WCAG 2.2 AA texto e estados, não depender só de cor, landmarks/heading, tabs roving focus e aria-selected, foco após navegação, sem perda de foco por rerender, live regions sem flood, zoom 200%, tamanho de alvo adequado, navegação por teclado e leitor de tela. Host pode consumir Ctrl+K: fallback botão buscar. Testar largura estreita, longas strings e zoom; sem overflow horizontal fora de tabelas/diff que tenham scroll próprio. Alto contraste real e reduced motion do host/SO, não apenas classe. 
Fidelidade: mesmas proporções quando espaço permite, ordem e hierarquia, dark/light e estados; não exigir cópia pixel-perfect em host estreito. Registrar desvios justificados. Capturar protótipo nos tamanhos 360,450,640,850,1100,1440 e UI real com fixtures equivalentes, mesma página/tema/estado, revisar por screenshot e teste de semântica (não comparar dados fictícios). Revisão visual App real separada. Anexar evidência visual ao CI sem gravar dados de produção. Não criar Quota card novo; remover da navegação habitual ou manter campo legado indisponível sem investimento, pois BL03 excluído. Feedback do protótipo não é requisito de operação do Core: manter arquivo original para usabilidade e oferecer export de diagnóstico/redação de feedback em página Sistema sem inventar telemetria ou envio automático.

## 3. Matriz dos ambientes do protótipo (14/14)
Legenda: R=leitura parcial nativa observada no contrato de portal, D=fluxo ou componente no dashboard/Core, A=agente MCP disponível para parte, —=não mapeado como jornada nativa completa. Nenhum ambiente aqui declarado homologado. Números/IDs e métricas do HTML são exemplo, não estado real.
| Ambiente / função HTML | Base reaproveitável atual | Lacuna e entrega (dono) | Prova UI |
|---|---|---|---|
| Mesa home | ArchmageDesk/ActionCenterBanner, snapshot/missões, resumo portal R | N2 página inicial global; próximo passo, projeto, critérios, bloqueios, Unity, especialistas, aprendizados e histórico real | navegar→ação→receipt, estado desconhecido |
| Minha atenção inbox/attentionRows | InboxPanel, perguntas/Council, ações de Academy e missão D | N2 projeção unificada/dedupe/prioridade; N3–5 plugam decisions de domínio | pendências mudam só após persistência; independentes continuam |
| Missões missions/missionBody/openNewMission/openArchive | open_arcane_missions, Core missions e PersistentMissionsPanel R/D/A | N4 tabs overview, critérios, plano/escopo, histórico, recovery, criação e validação/arquivo separados | mission lifecycle, stale/negativas |
| Evolução evolution/proposalBody/openReview/confirmProposal | FoundationPanel, AcademyPanel, evolution/list, preview e ReviewWorkbench D/R | N5 proposta→revisão→autorizar→materializar→verificar, diffs/impacto, rejeição histórica, rollback | version/hash CAS, v1 ativa |
| Guilda guildPage/showMage | EntitiesPanel, catálogo, entity detail, magos R/D/A | N3 fichas, ownership/competências/skills/dossiês/versões/genealogia/projeção/instância | descobrir vs executar, temporário |
| Biblioteca library/showKnowledge | GrimoiresPanel, knowledge search/read, WorldViewport/atlas/portal library R/D/A | N6 catálogo e mapa opcional, fontes/versões, Tear e replay real | busca/inspeção, mapa zoom/pan, nenhuma falsa atividade |
| Academia academy/openLearning | open_arcane_academy, AcademyPanel, learning-curation/evaluations D/R/A | N5 experiência→curadoria→proposta→ativação, incorporar/arquivar sem redundância | promoção positiva/negativa, rollback |
| Conselho council | open_arcane_missions, council/questions, InboxPanel D/R/A | N3 níveis, argumentos, evidências, recomendação, Correspondência, consequências | bloqueio/recurso/retomada |
| Guardiões guardians | GuardiansPanel, checkers, evaluations D/A | N4 resultado/escopo/checker/baseline/cobertura/revisão/homologação | tipagem dos resultados, stale/forged |
| Observatório observatory/showDiagnostics | ObservatoryPanel, honest-observatory, hooks/metrics D/A | N6 medidas observadas/relatadas/inferidas/indisponíveis, correlação e crônica, sem quota | unknown != 0, nenhuma falsa economia |
| Forja e Unity toolsPage | open_arcane_forge, ReviewWorkbench/ConsecrationPanels, Unity inspect/capabilities R/D/A | N4 editor/lock/testes, N5 Arsenal/proposta/trial/uso/revisão | não segunda instância, sandbox e receipt |
| Fundação foundation | open_arcane_foundation, FoundationPanel, preview/jobs, ritual R/D/A | N5 descoberta→proposta→approve→materialize→verify e evolução localizada | jobs, versão, diff, não regeneração |
| Configurações settings | setup/consent, UpdateCenter, DiagnosticsPanel, perfis em estratégia D/A | N6 tema, preferências independentes, modelos, autoridade, host, update, transfer/repair | config persistida, política não reduzida |
| Feedback feedback/exportFeedback | demo localStorage/download; DiagnosticsPanel real D | N6 substituir aba operacional por Diagnóstico e recuperação; preservar notas/export de usabilidade como referência/teste local opcional, não fazer dados de demo produção | diagnóstico sanitizado, export voluntário |

Mapa conceitual de navegação final: Operação (Mesa, Minha atenção, Missões, Evolução e aprovações); Conhecimento (Guilda, Biblioteca Arcana, Academia); Coordenação (Conselho Supremo, Guardiões, Observatório, Forja e Portal Unity); Sistema (Fundação, Configurações, Diagnóstico e recuperação). O mapa pixel art do HTML é estático; preservar engine procedural/sprites/câmera/zoom/salas existentes em vez de substituí-lo por tiles HTML. Salas como atalhos reais, Crônica/replay rotulados e opcionais.

## 4. Matriz de dependência de navegador (18 critérios D-V6-11)
Base: portal nativo atual read_only, dashboard tem token administrativo local e formulários; alguns fluxos acessíveis via agente ou Setup não tornam jornada visual nativa completa. Classificação de dependência: D=dashboard tem superfície principal ou equivalente ainda incompleto; C=consent/setup/CLI alternativa, não jornada nativa comprovada; P=portal leitura/preview parcial; A=ferramentas MCP de agente; F=funcionalidade interna parcial ou bloqueada. Não inferir que todas ações D estejam integralmente implementadas. Alvo A=App, H=humano via broker integrado/GUI estreita se necessário, L=GUI local de instalação/offline/recuperação. Cada linha deve provar resultado canônico e zero browser na jornada normal; teste host real N7.
| ID / operação | Hoje / evidência de código | Alvo / proprietário | Critério de aceite concreto |
|---|---|---|---|
| J01 Instalar/ativar | C/P: setup Windows --consent, portal_check_activation/request_local_consent, dashboard link | L+A N1/N6 | instalação descartável, plugin enabled, consent ativo, project bind, UI abre sem browser |
| J02 Iniciar/acomp. Fundação | P/A/D: foundation jobs/guidance/discover, FoundationPanel | A N5 | job durável com estados, restart/status e progresso real |
| J03 Revisar/autorizar propostas | P/C/D: preview artifact, approve e setup consent | A+H N5 | preview exato, CAS hash, negar agente e stale, receipt |
| J04 Materializar/verificar entidades | C/D/F: /api/foundation/materialize/activate; agent-materializer | A+H N5/N3 | bytes/manifest, catálogo e descoberta separadas, rollback |
| J05 Consultar Guilda/Biblioteca | P/A/D: portal rooms, /api/catalog, knowledge | A N3/N6 | ficha completa, busca, fonte/versão, projeto isolado |
| J06 Criar/planejar missões | A/D/P: /api/v1/missions, plans, strategy, PersistentMissionsPanel | A N4 | plano durável prévio e scope, estratégia persistida |
| J07 Acompanhar execuções | P/A/F: handoff/adapter, operations, events | A N3/N4 | run/tarefa correlacionados, receipt e fallback honesto |
| J08 Responder Conselho | A/D/P: council, questions/answers, InboxPanel | A+H N3 | opinião/decisão tipadas, autoridade humana e evidência |
| J09 Resolver bloqueios | D/A/F: resume, blockers, policy task grants | A+H N3/N4 | replan/revoke não contornam, dependentes aguardam, independentes elegíveis |
| J10 Homologar tarefas | D: mission task-acceptance/manual-evidence | A+H N4 | critérios atuais, baseline, recibos e negativa técnica falha |
| J11 Validar e arquivar | D: mission validate/transitions | A+H N4 | validação e arquivo distintos, história e CAS |
| J12 Criar/evoluir especialistas | P/A/D/F: temporary-mages, evolution/approve, agent-materializer | A+H N3/N5 | sem duplicação, versão, ownership, materialização e descoberta |
| J13 Avaliar/ativar aprendizado | P/A/D/F: AcademyPanel, /api/academy/install/rollback, evaluation/curation | A+H N5 | v1 ativa até v2 comprovada, rollback |
| J14 Consultar Guardiões/evidência | A/D: checkers run/suggest, GuardiansPanel | A N4 | recibos e cobertura, distinção revisão independente/humana |
| J15 Acompanhar Observatório | D/A: ObservatoryPanel/metrics | A N6 | correlação real ou indisponível, consent, sem tokens inferidos |
| J16 Preferências operacionais | D/C/F: strategy/metrics settings, installer | A+H N6 | persistência por projeto, perfis independentes, gates preservados |
| J17 Atualizar/reparar | C/D: Setup EXE, UpdateCenter | A→L N6 | preview/backup/compatibilidade, atualização/reparo GUI, recuperação |
| J18 Missão completa sem dashboard | F: componentes e partes de lifecycle, não prova ponta a ponta | A+H/L apenas quando genuinamente necessário N7 | instalar→fundação→missão→evidências→homologar→arquivo→nova missão, sem browser/PowerShell |

Complemento obrigatório J19 (transferência offline, não substitui J01–18): C/D hoje Transfer-MagicArchive-Library.cmd e scripts/library-transfer-portal.mjs abrem loopback web; engine offline existente. Alvo L N6: janela gráfica offline, Core e demo parados, export/preview/import/recover com confirmação hash, paths e UUID, origem intacta, reconciliação de clone/segredos/credenciais, destino ocupado, journal e recuperação. Verificação em dois PCs N7; não utilizar biblioteca real.

Paridade de funcionalidades antigas não explícitas no HTML: manter acesso a global-guild, Scriptorium, Creator Codex, catacumbas, contratos, Chamber/ControlledExperiments (só autorizados, isolados), Worktrees, PilotEvidence, SharedAuthority (sem introduzir multiwriter), replay/Chronicle, UpdateCenter, recovery e export. Realocar por contexto, inventário 1:1 de ação/rota e teste positivo/negativo antes de retirar caminho antigo. Nenhuma funcionalidade removida para cumprir aparência.

## 5. Plano de testes e comprovação local (N7; incrementais desde N1)
| Classe | O que comprova | O que NÃO comprova |
|---|---|---|
| Unitário / DB fixture | invariantes, CAS, schema, receipt, política, regressão | host real |
| Core HTTP + MCP stdio | integração canônica e negativas de autoridade/escopo/replay | humano real no host |
| Host mock/transport fixture | protocolo, renderer, estados/fallback, handshake negativo | execução ou confirmação nativa |
| Chromium CDP com Core descartável | clique→efeito→persistência e visual responsivo | App Antigravity |
| Windows/Ubuntu CI + package | código/ambiente CI, bundle/installer checks | instalação real no PC do criador |
| Antigravity App real autorizado | superfícies, sessão, capability, diálogo, ações e recibos | outros hosts/versões não testados |
| Unity real / sandbox / outro PC | integração e limites observados no ambiente exato | segurança universal |

Roteiro local a entregar com candidato (sem testar em produção):
- Instalar/atualizar/reparar pacote do SHA auditado em diretórios de teste; validar plugin, consentimento, backup/rollback, iniciar App e conferir global/aux_pane/inline, tema/resize/teclado. Registrar versão real App/IDE/CLI e plugin. Não usar agy --version como prova App.
- CLI/IDE textual: tentar forjar ação humana por tools/call/app-only/metadata; negar; confirmar ação exata por diálogo confiável, recusar e revogar; troca de projeto, replay e restart. Verificar que nenhuma credencial é exposta. Registrar somente resultado sanitizado.
- Projeto Unity descartável: Fundação, aprovação, materialização, descoberta real do catálogo/skill/mago; missão pré-registrada com duas sessões, tarefa bloqueada/dependente/independente, execução e callbacks/hook correlation, seleção de modelo/effort quando oficialmente suportada, pausa/cancel/retomada, worktree e preservação de alterações humanas; verificação técnica, homologação e arquivo, segunda missão recupera aprendizado. Não consumir chamadas desnecessárias nem iniciar M3 Pixel Art Studio. Swarm somente se prova e autorização. Não criar nova conta ou quota.
- Unity: Editor existente detectado com raiz/versão; segunda instância gerenciada negada; executar teste autorizado no ambiente exato, obter relatório XML atual, critério e baseline; testar indisponibilidade sem Editor. Nenhum processo humano encerrado.
- Sandbox BL01: confirmar ambiente isolado e negativas de acesso a rede/fs/segredos, sem executar candidata não confiável sem prova; teste de Forja e reuso distinto. Se capacidade obrigatória não comprovada, registrar bloqueio.
- V2 sucessora: verificar v1 ativa antes da instalação/descoberta; mudança canônica e rollback; evolução seletiva preserva entidades não afetadas. Relacionar recibos e versões, não nome declarado.
- Transferência offline em duas máquinas autorizadas ou cópias antes de prova física: origem parada, export, clone com caminho diferente, preview, import, recuperação de falha e rotação, validação de conteúdo. Não misturar bibliotecas reais. Prova física distinta da fixture.
- Jornada J01–J18 na interface App; registrar recibos dos cliques, tempos de espera e erros, screenshots dark/light/estreito, acessibilidade por teclado e verificação de processos/URLs sem abrir navegador; J19 offline em GUI. Diagnóstico voluntário redigido/sanitizado. Se alguma etapa exigir browser, a independência falhou.
- N7: amarrar cada prova C01–30/BL01–06/F01–27/108 normativos aos artefatos/commit/versão. Não declarar pass quando apenas declarado ou indisponível. Relatório separa código restante (responsabilidade de implementação), teste local obrigatório e limitações de capacidade reais. Cota BL03 fora de escopo, todos os demais gates preservados.

## 6. Modelo de aceite por ação (para checklist executável)
Cada ação terá: página/rota; actionId e label; operação canônica; modo leitura/declaração/humano/efeito offline; capability; principal e projeto; risk/escopo; input schema; pré-condições e hashes; preview/diff; confirmação e revogação; idempotency key; receipt/status; erro/recuperação; teste positivo, negativo e replay; evidência de Core, Chromium e host quando aplicável; fallback seguro; estado de migração e origem legada. O inventário exaustivo em N1 e paridade N6 são gates, não tarefas opcionais. Ações indisponíveis devem explicar razão e próximo passo seguro; não substituir funcionalidades obrigatórias por texto. O protótipo é contrato de experiência e organização, não de dados ou autorização.
