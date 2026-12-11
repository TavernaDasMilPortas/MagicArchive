# N6.1 — Paridade e inventário de migração

Base imutável: 1a1f3cefb78700d4676255b6bfcee50e098596e9. Inspeção estática; não é prova de disponibilidade ou efeito. A matriz UX oficial continua normativa, incluindo J19 offline. Reusar serviço canônico, evitar segunda autoridade e distinguir leitura, intenção, efeito e recibo. Nenhum teste nesta rodada.

| Família | Superfície existente | Lacuna / destino |
|---|---|---|
| Instalação, consentimento, identidade | Setup Windows, bridge, portal | N6.9/12/14: atualização/reparo/rebind; N7 host |
| Mesa, atenção, missão, Conselho, Guardiões | ArcaneShell, ExpeditionPanel, DomainDecision, desk | N6.13–16: ações antigas, recuperação, estados e recibos; host N7 |
| Fundação e evolução | FoundationWorkbench, FoundationEvolutionPanel | N6.15: formulários e navegação; N7 materialização e descoberta |
| Academia e Forja | LearningWorkbench, intents, gate, arsenal | N6.10: persistência 43; N6.15: revisão visual; N7 isolamento/independência |
| Conhecimento e grimórios | GrimoiresPanel, index-cache, portal library, registry | N6.2–3: catálogo paginado real, busca, leitura exata, Tear seletivo |
| Atlas | WorldViewport, SpriteIcon, atlasLoader, assets empacotados | N6.4: visual opcional sem simulação de agentes; assets offline |
| Crônica / replay | replay bar, eventos, snapshot | N6.5: navegação histórica real, não inferir eventos |
| Observatório | ObservatoryPanel, metrics | N6.6: atribuição e consentimento, unknown != zero, sem cotas |
| Configuração/diagnóstico | DiagnosticsPanel, UpdateCenter, OperationsPanel | N6.7–9 |
| Transferência | scripts/library-transfer, recovery journal, portal loopback | N6.10–12: schema 43, janela local offline, Core parado, sem browser |
| Extras | CreatorCodexPanel, ConsecrationPanels, SharedAuthorityPanel, PilotEvidencePanel, ReviewWorkbench, PersistentMissionsPanel, OperationsPanel | N6.13: inventário de operações, migração/reuso sem escopo novo |
| Contingência | LocalHttpTransport, portal legado | N6.14–16: contratos comuns, sem redirecionamento obrigatório |

## Jornadas oficiais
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

## Inventário de condições HTTP (linha no SHA base)
| Linha | Condição |
|---|---|
| 524 | `if(req.method==='GET'&&u.pathname==='/api/companion/local-proof'){` |
| 531 | `if(req.method==='GET'&&u.pathname==='/api/health/fast'){` |
| 544 | `if(!demo&&(closingForUpdate\|\|maintenance.frozen)&&!(['/api/status','/api/update/status'].includes(u.pathname)&&req.method==='GET'))return json(res,503,{error:'Maintenance epoch: service mutations and cache-producing reads paused'});` |
| 545 | `if(req.method==='POST'&&u.pathname==='/api/service/stop'){` |
| 570 | `if(u.pathname.startsWith('/api/update/')){` |
| 572 | `if(req.method==='GET'&&u.pathname==='/api/update/status')return json(res,200,{version:currentVersion,job:updateStatus(data),reason:updateEligibility(installRoot,data),activeMissions:maintenance.frozen?true:activeMissions()});` |
| 573 | `if(req.method==='GET'&&u.pathname==='/api/update/check')return json(res,200,await checkUpdates(installRoot,data,u.searchParams.get('channel')??'stable'));` |
| 574 | `if(req.method==='POST'&&u.pathname==='/api/update/apply'){` |
| 580 | `if (req.method === 'GET' && u.pathname === '/api/status') {` |
| 595 | `if (req.method === 'POST' && u.pathname === '/api/events') {` |
| 643 | `if (req.method === 'POST' && u.pathname === '/api/validate') {` |
| 652 | `if (!actor.admin && project !== actor.project) return json(res,403,u.pathname.startsWith('/api/v1/')?{error:{code:'SCOPE_DENIED',message:'Project mismatch',retryable:false},requestId:randomUUID()}:{error:'Project mismatch'});` |
| 655 | `if(!demo&&conf&&sharedPeerExists(data,project)&&((req.method!=='GET'&&!['/api/v1/shared-authority','/api/v1/project-identity','/api/knowledge/search','/api/knowledge/context'].includes(u.pathname))\|\|/^\/api\/v1\/(?:missions\|questions\|learning\|orchestration\|council)(?:\/\|$)/.test(u.pathname)\|\|/^\/api\/foundation(?:\/\|$)/.test(u.pathname)))return json(res,409,{error:'Shared project: use the paired MCP authority; no independent local mission or Foundation state',code:'SHARED_AUTHORITY_REQ` |
| 657 | `if(req.method==='GET'&&u.pathname==='/api/v1/portal/desk'){` |
| 681 | `if(u.pathname==='/api/v1/learning-workbench'&&req.method==='GET'){` |
| 686 | `if(u.pathname==='/api/v1/learning-workbench/detail'&&req.method==='POST'){` |
| 690 | `if(u.pathname==='/api/v1/human-intents/apply-learning'&&req.method==='POST'){` |
| 694 | `if(u.pathname==='/api/v1/human-intents/apply-foundation'&&req.method==='POST'){` |
| 698 | `if(u.pathname==='/api/foundation/workbench'&&req.method==='GET'){` |
| 702 | `if(u.pathname==='/api/v1/human-intents/apply-contribution'&&req.method==='POST'){` |
| 708 | `if(u.pathname==='/api/v1/human-intents/apply-native'&&req.method==='POST'){` |
| 714 | `if(u.pathname==='/api/v1/human-intents/apply-projection'&&req.method==='POST'){` |
| 722 | `if(u.pathname==='/api/v1/human-intents'\|\|u.pathname==='/api/v1/human-intents/decide'){` |
| 736 | `if(u.pathname==='/api/v1/policy/task-authorizations'\|\|u.pathname==='/api/v1/policy/task-authorizations/revoke'){` |
| 755 | `if(u.pathname==='/api/v1/council'\|\|u.pathname.startsWith('/api/v1/council/')){` |
| 758 | `if(req.method==='GET'&&u.pathname==='/api/v1/council'){` |
| 763 | `if(req.method==='POST'&&u.pathname==='/api/v1/council'){` |
| 787 | `if(u.pathname==='/api/v1/temporary-mages'\|\|u.pathname.startsWith('/api/v1/temporary-mages/')){` |
| 790 | `if(req.method==='GET'&&u.pathname==='/api/v1/temporary-mages'){` |
| 794 | `if(req.method==='POST'&&u.pathname==='/api/v1/temporary-mages')return json(res,201,temporaryMages.spawn(ctx,await body(req)));` |
| 797 | `if(u.pathname==='/api/v1/temporary-mages/experience')return json(res,201,temporaryMages.recordExperience(ctx,a));` |
| 798 | `if(u.pathname==='/api/v1/temporary-mages/archive')return json(res,200,temporaryMages.archive(ctx,a));` |
| 799 | `if(u.pathname==='/api/v1/temporary-mages/ascension/propose')return json(res,201,temporaryMages.proposeAscension(ctx,a));` |
| 800 | `if(u.pathname==='/api/v1/temporary-mages/ascension/approve')return json(res,200,temporaryMages.approveAscension(ctx,a));` |
| 804 | `if(u.pathname==='/api/v1/questions'\|\|u.pathname.startsWith('/api/v1/questions/')){` |
| 807 | `if(u.pathname==='/api/v1/questions'&&req.method==='POST')return json(res,201,missions.openQuestion(ctx,await body(req),key));` |
| 808 | `if(u.pathname==='/api/v1/questions'&&req.method==='GET')return json(res,200,missions.questions(ctx,u.searchParams.get('missionId'),{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));` |
| 815 | `if(u.pathname==='/api/v1/expedition'\|\|u.pathname.startsWith('/api/v1/expedition/')){` |
| 818 | `if(req.method==='GET'&&u.pathname==='/api/v1/expedition/desk')return json(res,200,expeditionDesk(ctx,u.searchParams.get('missionId'),{missions,expedition,contributions:expeditionContributions,worktrees:managedWorktrees,portalCapabilities,db:store.db}));` |
| 819 | `if(req.method==='GET'&&u.pathname==='/api/v1/expedition/integration')return json(res,200,expeditionContributions.integrationPreview(ctx,u.searchParams.get('missionId')));` |
| 820 | `if(req.method==='GET'&&u.pathname==='/api/v1/expedition')return json(res,200,expedition.inspect(ctx,u.searchParams.get('missionId')));` |
| 824 | `if(u.pathname==='/api/v1/expedition/roslyn')return json(res,200,managedWorktrees.inspectExpeditionRoslyn(ctx,{missionId,...input}));` |
| 825 | `if(u.pathname==='/api/v1/expedition/compare')return json(res,200,chamber.compareExpedition(ctx,{missionId,...input}));` |
| 826 | `if(u.pathname==='/api/v1/expedition/contribution')return json(res,201,expeditionContributions.stage(ctx,missionId,input));` |
| 827 | `if(u.pathname==='/api/v1/expedition/advance')return json(res,201,expedition.reserve(ctx,missionId,input));` |
| 828 | `if(u.pathname==='/api/v1/expedition/checkpoint')return json(res,200,expedition.checkpoint(ctx,missionId,input,req.headers['idempotency-key']));` |
| 829 | `if(u.pathname==='/api/v1/expedition/release')return json(res,200,expedition.release(ctx,missionId,input));` |
| 830 | `if(u.pathname==='/api/v1/expedition/escalate')return json(res,201,expedition.escalation(ctx,missionId,input));` |
| 834 | `if(u.pathname==='/api/v1/missions'\|\|u.pathname.startsWith('/api/v1/missions/')){` |
| 837 | `if(u.pathname==='/api/v1/missions'&&req.method==='POST')return json(res,201,missions.create(ctx,await body(req),key));` |
| 838 | `if(u.pathname==='/api/v1/missions'&&req.method==='GET')return json(res,200,missions.list(ctx,{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));` |
| 868 | `if(u.pathname.startsWith('/api/v1/operations')){` |
| 871 | `if(u.pathname==='/api/v1/operations'&&req.method==='POST')return json(res,202,operations.submitOperation(ctx,await body(req),req.headers['idempotency-key']));` |
| 872 | `if(u.pathname==='/api/v1/operations'&&req.method==='GET')return json(res,200,operations.listOperations(ctx,{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));` |
| 880 | `if (req.method === 'POST' && u.pathname === '/api/decision') {` |
| 930 | `if (req.method === 'POST' && u.pathname === '/api/help/resolve') {` |
| 950 | `if (req.method === 'GET' && u.pathname === '/api/catalog') return json(res, 200, canonicalCatalog(conf?.root,project));` |
| 952 | `if (req.method === 'GET' && u.pathname === '/api/diagnostics') {` |
| 968 | `if (req.method === 'POST' && u.pathname === '/api/academy/prepare') {` |
| 975 | `if (req.method === 'GET' && u.pathname === '/api/academy/diff') {` |
| 982 | `if (req.method === 'GET' && u.pathname === '/api/academy/journal') {` |
| 986 | `if (req.method === 'POST' && u.pathname === '/api/academy/install') {` |
| 993 | `if (req.method === 'POST' && u.pathname === '/api/academy/rollback') {` |
| 1000 | `if(req.method==='GET'&&u.pathname==='/api/v1/orchestration'){` |
| 1006 | `if (req.method === 'GET' && u.pathname === '/api/delegations') {` |
| 1009 | `if (req.method === 'POST' && u.pathname === '/api/delegations/suggest') {` |
| 1013 | `if (req.method === 'POST' && u.pathname === '/api/delegations/reserve') {` |
| 1041 | `if(req.method==='POST'&&u.pathname==='/api/v1/delegation-handoff'){` |
| 1100 | `if (req.method === 'POST' && u.pathname === '/api/delegations/renew') {` |
| 1106 | `if (req.method === 'POST' && u.pathname === '/api/delegations/release') {` |
| 1110 | `if (req.method === 'POST' && u.pathname === '/api/delegations/result') {` |
| 1117 | `if (req.method === 'GET' && u.pathname === '/api/knowledge') {` |
| 1120 | `if (req.method === 'POST' && u.pathname === '/api/knowledge/search') {` |
| 1125 | `if (req.method === 'GET' && u.pathname === '/api/knowledge/read') {` |
| 1131 | `if (req.method === 'POST' && u.pathname === '/api/knowledge/context') {` |
| 1138 | `if (req.method === 'POST' && u.pathname === '/api/knowledge/reindex') {` |
| 1144 | `if(req.method==='POST'&&u.pathname==='/api/incidents/report'){` |
| 1153 | `if(req.method==='POST'&&u.pathname==='/api/dossiers/review'){` |
| 1162 | `if (req.method === 'GET' && u.pathname === '/api/incidents/search') {` |
| 1167 | `if (req.method === 'GET' && u.pathname === '/api/checkers') return json(res, 200, { checkers: listCheckers() });` |
| 1168 | `if (req.method === 'POST' && u.pathname === '/api/checkers/suggest') {` |
| 1174 | `if (req.method === 'POST' && u.pathname === '/api/checkers/run') {` |
| 1261 | `if(u.pathname==='/api/v1/tool-forge'\|\|u.pathname.startsWith('/api/v1/tool-forge/')){` |
| 1264 | `if(u.pathname==='/api/v1/tool-forge/search'&&req.method==='GET')return json(res,200,arsenal.search(ctx,{query:u.searchParams.get('query'),limit:Number(u.searchParams.get('limit')??20)}));` |
| 1265 | `if(u.pathname==='/api/v1/tool-forge/arsenal-status'&&req.method==='GET')return json(res,200,arsenal.status(ctx,{toolId:u.searchParams.get('toolId'),version:Number(u.searchParams.get('version'))}));` |
| 1266 | `if(u.pathname==='/api/v1/tool-forge/arsenal-preview'&&req.method==='POST')return json(res,200,arsenal.preview(ctx,await body(req)));` |
| 1267 | `if(u.pathname==='/api/v1/tool-forge/arsenal-promote'&&req.method==='POST'){if(forgeTrials.hasUnsettled()\|\|forgeMissionUse.hasUnsettled())throw new CommandError('RECOVERY_REQUIRED','Unsettled sandbox operation',409);return json(res,200,await arsenal.promote(ctx,await body(req)));}` |
| 1268 | `if(u.pathname==='/api/v1/tool-forge'&&req.method==='GET')return json(res,200,toolForge.list(ctx));` |
| 1269 | `if(u.pathname==='/api/v1/tool-forge'&&req.method==='POST')return json(res,201,toolForge.stage(ctx,await body(req)));` |
| 1270 | `if(u.pathname==='/api/v1/tool-forge/version'&&req.method==='GET')return json(res,200,toolForge.read(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version'))));` |
| 1271 | `if(u.pathname==='/api/v1/tool-forge/disposition'&&req.method==='POST')return json(res,200,toolForge.setDisposition(ctx,await body(req)));` |
| 1272 | `if(u.pathname==='/api/v1/tool-forge/history'&&req.method==='GET')return json(res,200,toolForge.history(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version'))));` |
| 1273 | `if(u.pathname==='/api/v1/tool-forge/reserved-suite'&&req.method==='POST')return json(res,201,forgeTrials.prepare(ctx,await body(req)));` |
| 1274 | `if(u.pathname==='/api/v1/tool-forge/trial'&&req.method==='POST'){const input=await body(req);if(forgeMissionUse.hasUnsettled()\|\|arsenal.hasUnsettled())return json(res,409,{error:'Sandbox execution active or uncertain'});return json(res,201,await forgeTrials.run(ctx,input));}` |
| 1275 | `if(u.pathname==='/api/v1/tool-forge/uses'&&req.method==='GET')return json(res,200,forgeMissionUse.list(ctx));` |
| 1276 | `if(u.pathname==='/api/v1/tool-forge/use'&&req.method==='POST')return json(res,201,forgeMissionUse.propose(ctx,await body(req)));` |
| 1277 | `if(u.pathname==='/api/v1/tool-forge/use'&&req.method==='GET')return json(res,200,forgeMissionUse.read(ctx,u.searchParams.get('useId')));` |
| 1278 | `if(u.pathname==='/api/v1/tool-forge/use/review'&&req.method==='POST')return json(res,200,forgeMissionUse.review(ctx,await body(req)));` |
| 1279 | `if(u.pathname==='/api/v1/tool-forge/use/execute'&&req.method==='POST'){const input=await body(req);if(arsenal.hasUnsettled())throw new CommandError('RECOVERY_REQUIRED','Unsettled Arsenal probe',409);return json(res,200,await forgeMissionUse.execute(ctx,input));}` |
| 1280 | `if(u.pathname==='/api/v1/tool-forge/arsenal-review'&&req.method==='POST')return json(res,200,forgeMissionUse.recommendArsenalPromotion(ctx,await body(req)));` |
| 1281 | `if(u.pathname==='/api/v1/tool-forge/reuse'&&req.method==='GET')return json(res,200,forgeMissionUse.reuse(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version')),u.searchParams.get('packageHash')));` |
| 1282 | `if(u.pathname==='/api/v1/tool-forge/trial'&&req.method==='GET')return json(res,200,forgeTrials.read(ctx,u.searchParams.get('trialId')));` |
| 1283 | `if(u.pathname==='/api/v1/tool-forge/trials'&&req.method==='GET')return json(res,200,forgeTrials.list(ctx));` |
| 1284 | `if(u.pathname==='/api/v1/tool-forge/source'&&req.method==='GET')return json(res,200,toolForge.source(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version')),u.searchParams.get('path')));` |
| 1287 | `if(u.pathname==='/api/v1/core-improvements'\|\|u.pathname.startsWith('/api/v1/core-improvements/')){` |
| 1290 | `if(req.method==='GET'&&u.pathname==='/api/v1/core-improvements')return json(res,200,coreImprovements.list(ctx));` |
| 1291 | `if(req.method==='POST'&&u.pathname==='/api/v1/core-improvements')return json(res,201,coreImprovements.propose(ctx,await body(req)));` |
| 1292 | `if(req.method==='POST'&&u.pathname==='/api/v1/core-improvements/review')return json(res,200,coreImprovements.review(ctx,await body(req)));` |
| 1293 | `if(req.method==='GET'&&u.pathname==='/api/v1/core-improvements/read')return json(res,200,coreImprovements.read(ctx,u.searchParams.get('proposalId')));` |
| 1296 | `if(u.pathname==='/api/v1/research'\|\|u.pathname.startsWith('/api/v1/research/')){` |
| 1299 | `if(u.pathname==='/api/v1/research'&&req.method==='GET')return json(res,200,scriptorium.list(ctx));` |
| 1300 | `if(u.pathname==='/api/v1/research'&&req.method==='POST')return json(res,201,scriptorium.enqueue(ctx,await body(req)));` |
| 1301 | `if(u.pathname==='/api/v1/research/budget'&&req.method==='POST')return json(res,200,scriptorium.configure(ctx,await body(req)));` |
| 1302 | `if(u.pathname==='/api/v1/research/transition'&&req.method==='POST')return json(res,200,scriptorium.transition(ctx,await body(req)));` |
| 1303 | `if(req.method==='GET'&&u.pathname.startsWith('/api/v1/research/'))return json(res,200,scriptorium.read(ctx,u.pathname.slice('/api/v1/research/'.length)));` |
| 1306 | `if(u.pathname==='/api/v1/codex'\|\|u.pathname.startsWith('/api/v1/codex/')){` |
| 1309 | `if(u.pathname==='/api/v1/codex'&&req.method==='GET')return json(res,200,codex.list(ctx,{includeDisabled:u.searchParams.get('includeDisabled')==='true'}));` |
| 1310 | `if(u.pathname==='/api/v1/codex'&&req.method==='POST')return json(res,200,codex.put(ctx,await body(req)));` |
| 1311 | `if(u.pathname==='/api/v1/codex/remove'&&req.method==='POST')return json(res,200,codex.remove(ctx,await body(req)));` |
| 1312 | `if(req.method==='GET'&&u.pathname.startsWith('/api/v1/codex/history/'))return json(res,200,codex.history(ctx,u.pathname.slice('/api/v1/codex/history/'.length)));` |
| 1315 | `if(req.method==='GET'&&u.pathname==='/api/v1/pilot/evidence'){` |
| 1335 | `if(req.method==='POST'&&['/api/v1/academy/successor/preview','/api/v1/academy/successor/prepare'].includes(u.pathname)){` |
| 1341 | `if(u.pathname==='/api/v1/learning/curation'\|\|u.pathname.startsWith('/api/v1/learning/curation/')){` |
| 1344 | `if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation')return json(res,200,learningCuration.list(ctx,{limit:Number(u.searchParams.get('limit')??50),offset:Number(u.searchParams.get('offset')??0),missionId:u.searchParams.get('missionId')\|\|undefined,targetKind:u.searchParams.get('targetKind')\|\|undefined,state:u.searchParams.get('state')\|\|undefined}));` |
| 1345 | `if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation/trace')return json(res,200,learningCuration.trace(ctx,u.searchParams.get('proposalId')));` |
| 1346 | `if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation/read')return json(res,200,learningCuration.read(ctx,u.searchParams.get('proposalId')));` |
| 1347 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation')return json(res,201,learningCuration.capture(ctx,await body(req)));` |
| 1348 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/review')return json(res,200,learningCuration.review(ctx,await body(req)));` |
| 1349 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/link-tool')return json(res,200,learningCuration.linkTool(ctx,await body(req)));` |
| 1350 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/link')return json(res,200,learningCuration.linkCandidate(ctx,await body(req)));` |
| 1353 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/continuous-signals/propose'){` |
| 1359 | `if(req.method==='GET'&&u.pathname==='/api/v1/learning/continuous-signals'){` |
| 1364 | `if(req.method==='GET'&&['/api/v1/learning','/api/v1/learning/recurrence','/api/v1/learning/classify'].includes(u.pathname)){` |
| 1370 | `if(u.pathname==='/api/v1/global-guild/summary'&&req.method==='GET'){` |
| 1375 | `if(u.pathname==='/api/v1/global-guild'\|\|u.pathname.startsWith('/api/v1/global-guild/')){` |
| 1378 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild')return json(res,200,globalGuild.list(ctx));` |
| 1379 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild')return json(res,201,globalGuild.stage(ctx,await body(req)));` |
| 1380 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/adoptions')return json(res,200,globalGuild.listAdoptions(ctx));` |
| 1381 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/approved')return json(res,200,globalGuild.listApproved(ctx));` |
| 1382 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/approve-summary')return json(res,201,globalGuild.approveSummary(ctx,await body(req)));` |
| 1383 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/revoke-summary')return json(res,200,globalGuild.revokeSummary(ctx,await body(req)));` |
| 1384 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/adopt-summary')return json(res,201,globalGuild.adoptSummary(ctx,await body(req)));` |
| 1385 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/revoke-adoption')return json(res,200,globalGuild.revokeAdoption(ctx,await body(req)));` |
| 1386 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/adapt')return json(res,201,globalGuild.adapt(ctx,await body(req)));` |
| 1388 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/version')return json(res,200,globalGuild.read(ctx,gid,v));` |
| 1389 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/origin')return json(res,200,globalGuild.readOrigin(ctx,gid,v));` |
| 1392 | `if(req.method==='GET'&&u.pathname==='/api/v1/academy/activation'){` |
| 1396 | `if(req.method==='GET'&&u.pathname==='/api/v1/academy/graduation'){` |
| 1400 | `if(u.pathname==='/api/v1/promotion-gates'\|\|u.pathname.startsWith('/api/v1/promotion-gates/')){` |
| 1403 | `if(req.method==='GET'&&u.pathname==='/api/v1/promotion-gates')return json(res,200,promotionGate.list(ctx));` |
| 1404 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates')return json(res,201,promotionGate.prepare(ctx,await body(req)));` |
| 1405 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/review')return json(res,200,promotionGate.review(ctx,await body(req)));` |
| 1406 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/prepare-variants')return json(res,200,promotionGate.prepareVariants(ctx,await body(req)));` |
| 1407 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/preregister')return json(res,200,promotionGate.preregister(ctx,await body(req)));` |
| 1408 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/record-behavior')return json(res,200,promotionGate.recordBehavior(ctx,await body(req)));` |
| 1409 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/review-behavior')return json(res,200,promotionGate.reviewBehavior(ctx,await body(req)));` |
| 1410 | `if(req.method==='GET'&&u.pathname==='/api/v1/promotion-gates/read')return json(res,200,promotionGate.read(ctx,u.searchParams.get('gateId')));` |
| 1413 | `if(u.pathname==='/api/v1/entity-evolution'\|\|u.pathname.startsWith('/api/v1/entity-evolution/')){` |
| 1416 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-evolution')return json(res,200,entityEvolution.list(ctx));` |
| 1417 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-evolution')return json(res,201,entityEvolution.propose(ctx,await body(req)));` |
| 1418 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-evolution/review')return json(res,200,entityEvolution.review(ctx,await body(req)));` |
| 1419 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-evolution/read')return json(res,200,entityEvolution.read(ctx,u.searchParams.get('proposalId')));` |
| 1422 | `if(u.pathname==='/api/v1/entity-history'\|\|u.pathname.startsWith('/api/v1/entity-history/')){` |
| 1426 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-history')return json(res,200,entityHistory.list(ctx));` |
| 1427 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-history')return json(res,201,entityHistory.register(ctx,await body(req)));` |
| 1428 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/baseline-preview')return json(res,200,entityHistory.baselinePreview(ctx,await body(req)));` |
| 1429 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/capture-baseline')return json(res,201,entityHistory.captureBaseline(ctx,await body(req)));` |
| 1430 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/genealogy')return json(res,200,entityHistory.genealogy(ctx));` |
| 1431 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/version')return json(res,200,entityHistory.read(ctx,eid,v));` |
| 1432 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/source')return json(res,200,entityHistory.source(ctx,eid,v,u.searchParams.get('path')));` |
| 1433 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/restore-preview')return json(res,200,entityHistory.restorePreview(ctx,await body(req)));` |
| 1436 | `if(u.pathname==='/api/v1/controlled-experiments'\|\|u.pathname.startsWith('/api/v1/controlled-experiments/')){` |
| 1439 | `if(req.method==='GET'&&u.pathname==='/api/v1/controlled-experiments')return json(res,200,controlledExperiments.list(ctx));` |
| 1440 | `if(req.method==='POST'&&u.pathname==='/api/v1/controlled-experiments')return json(res,201,controlledExperiments.prepare(ctx,await body(req)));` |
| 1441 | `if(req.method==='POST'&&u.pathname==='/api/v1/controlled-experiments/action')return json(res,200,controlledExperiments.action(ctx,await body(req)));` |
| 1442 | `if(req.method==='GET'&&u.pathname==='/api/v1/controlled-experiments/read')return json(res,200,controlledExperiments.read(ctx,u.searchParams.get('experimentId')));` |
| 1445 | `if(u.pathname==='/api/v1/chambers'\|\|u.pathname.startsWith('/api/v1/chambers/')){` |
| 1448 | `if(req.method==='GET'&&u.pathname==='/api/v1/chambers')return json(res,200,chamber.list(ctx));` |
| 1449 | `if(req.method==='POST'&&u.pathname==='/api/v1/chambers')return json(res,201,chamber.prepare(ctx,await body(req)));` |
| 1450 | `if(req.method==='POST'&&u.pathname==='/api/v1/chambers/action')return json(res,200,chamber.action(ctx,await body(req)));` |
| 1451 | `if(req.method==='GET'&&u.pathname==='/api/v1/chambers/read')return json(res,200,chamber.read(ctx,u.searchParams.get('chamberId')));` |
| 1454 | `if(u.pathname==='/api/v1/worktrees'\|\|u.pathname.startsWith('/api/v1/worktrees/')){` |
| 1457 | `if(req.method==='GET'&&u.pathname==='/api/v1/worktrees')return json(res,200,managedWorktrees.list(ctx));` |
| 1458 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees')return json(res,201,managedWorktrees.create(ctx,await body(req)));` |
| 1459 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/observe')return json(res,200,managedWorktrees.observe(ctx,await body(req)));` |
| 1460 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/integration')return json(res,201,managedWorktrees.createIntegration(ctx,await body(req)));` |
| 1461 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/integration/review-branch')return json(res,201,managedWorktrees.publishIntegrationReview(ctx,await body(req)));` |
| 1462 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/unity-tests')return json(res,200,await managedWorktrees.testUnity(ctx,await body(req)));` |
| 1463 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/remove')return json(res,200,managedWorktrees.remove(ctx,await body(req)));` |
| 1464 | `if(req.method==='GET'&&u.pathname==='/api/v1/worktrees/read')return json(res,200,managedWorktrees.read(ctx,u.searchParams.get('resourceId')));` |
| 1467 | `if(u.pathname==='/api/v1/experiments'\|\|u.pathname.startsWith('/api/v1/experiments/')){` |
| 1470 | `if(req.method==='GET'&&u.pathname==='/api/v1/experiments')return json(res,200,alchemist.list(ctx));` |
| 1471 | `if(req.method==='POST'&&u.pathname==='/api/v1/experiments')return json(res,201,alchemist.prepare(ctx,await body(req)));` |
| 1472 | `if(req.method==='POST'&&u.pathname==='/api/v1/experiments/action')return json(res,200,alchemist.act(ctx,await body(req)));` |
| 1473 | `if(req.method==='GET'&&u.pathname==='/api/v1/experiments/read')return json(res,200,alchemist.read(ctx,u.searchParams.get('experimentId')));` |
| 1476 | `if(u.pathname==='/api/v1/evaluations'\|\|u.pathname.startsWith('/api/v1/evaluations/')){` |
| 1479 | `if(req.method==='GET'&&u.pathname==='/api/v1/evaluations')return json(res,200,evaluations.list(ctx));` |
| 1480 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/suites')return json(res,201,evaluations.prepare(ctx,await body(req)));` |
| 1481 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/trials')return json(res,201,evaluations.trial(ctx,await body(req)));` |
| 1482 | `if(req.method==='GET'&&u.pathname==='/api/v1/evaluations/trial')return json(res,200,evaluations.read(ctx,u.searchParams.get('id')));` |
| 1483 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/competence')return json(res,200,evaluations.competenceEvidence(ctx,await body(req)));` |
| 1484 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/compare')return json(res,200,evaluations.compare(ctx,await body(req)));` |
| 1485 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/reproduce')return json(res,200,evaluations.reproduce(ctx,await body(req)));` |
| 1486 | `if(req.method==='GET'&&u.pathname==='/api/v1/evaluations/reproduction')return json(res,200,evaluations.readReproduction(ctx,u.searchParams.get('id')));` |
| 1489 | `if(u.pathname==='/api/v1/observatory/quota'){` |
| 1497 | `if(u.pathname==='/api/v1/observatory/recommend'&&req.method==='POST'){` |
| 1501 | `if(u.pathname==='/api/v1/observatory'){` |
| 1508 | `if (req.method === 'GET' && u.pathname === '/api/metrics/settings') {` |
| 1511 | `if (req.method === 'POST' && u.pathname === '/api/metrics/settings') {` |
| 1516 | `if (req.method === 'DELETE' && u.pathname === '/api/metrics/telemetry') {` |
| 1520 | `if (req.method === 'GET' && u.pathname === '/api/metrics') {` |
| 1541 | `if (req.method === 'POST' && u.pathname === '/api/metrics/outcome') {` |
| 1546 | `if(u.pathname==='/api/v1/shared-authority'){` |
| 1572 | `if(u.pathname==='/api/v1/project-identity'){` |
| 1582 | `if(req.method==='GET'&&u.pathname==='/api/foundation/progress'){` |
| 1586 | `if(req.method==='POST'&&['/api/foundation/approve','/api/foundation/materialize'].includes(u.pathname)){` |
| 1590 | `if (req.method === 'GET' && u.pathname === '/api/foundation/status') {` |
| 1599 | `if (req.method === 'GET' && u.pathname === '/api/foundation/section') {` |
| 1608 | `if (req.method === 'GET' && u.pathname === '/api/foundation/entity') {` |
| 1615 | `if (req.method === 'GET' && u.pathname === '/api/foundation/diff') {` |
| 1621 | `if (req.method === 'GET' && u.pathname === '/api/foundation/telemetry') {` |
| 1629 | `if (req.method === 'POST' && u.pathname === '/api/foundation/recover-session') {` |
| 1668 | `if (req.method === 'POST' && u.pathname === '/api/foundation/simulate-routing') {` |
| 1675 | `if (u.pathname === '/api/foundation/risks') {` |
| 1703 | `if (u.pathname === '/api/activation/status') {` |
| 1710 | `if (req.method === 'POST' && u.pathname === '/api/activation/request') {` |
| 1732 | `if (req.method === 'POST' && u.pathname === '/api/activation/confirm') {` |
| 1760 | `if (u.pathname === '/api/foundation/jobs' \|\| u.pathname === '/api/foundation/jobs/cancel') {` |
| 1762 | `if (req.method === 'GET' && u.pathname === '/api/foundation/jobs') {` |
| 1774 | `if(u.pathname==='/api/foundation/revision-jobs'\|\|u.pathname==='/api/foundation/revision-jobs/cancel'){` |
| 1776 | `if(req.method==='GET'&&u.pathname==='/api/foundation/revision-jobs')return json(res,200,foundationJobs.get(project,u.searchParams.get('jobId'),u.searchParams.get('includeResult')==='true'));` |
| 1780 | `if(req.method==='POST'&&['/api/foundation/guidance','/api/foundation/guidance/plan','/api/foundation/guidance/investigate','/api/foundation/guidance/guild/prepare','/api/foundation/guidance/guild/submit','/api/foundation/propose','/api/foundation/revise','/api/foundation/approve','/api/foundation/decision','/api/foundation/materialize','/api/foundation/activate','/api/foundation/regenerate/plan','/api/foundation/regenerate/apply','/api/foundation/regenerate/review-learning','/api/foundation/prev` |
| 1781 | `if(['/api/foundation/guidance','/api/foundation/guidance/plan','/api/foundation/guidance/investigate','/api/foundation/guidance/guild/prepare','/api/foundation/guidance/guild/submit'].includes(u.pathname)){` |
| 1783 | `if(req.method==='GET'&&u.pathname==='/api/foundation/guidance')return json(res,200,foundationGuidance.get(project,{compact:u.searchParams.get('compact')==='true',cursor:u.searchParams.get('cursor'),limit:u.searchParams.get('limit'),maxBytes:u.searchParams.get('maxBytes')}));` |
| 1810 | `if(req.method==='GET'&&u.pathname==='/api/foundation/preview/artifact'){` |
| 1816 | `if(req.method==='POST'&&u.pathname==='/api/foundation/preview/artifact'){` |
| 1824 | `if (req.method === 'GET' && u.pathname === '/api/foundation/preview') {` |
| 1831 | `if (req.method === 'POST' && u.pathname === '/api/foundation/preview') {` |
| 1840 | `if(u.pathname==='/api/v1/unity/capabilities'\|\|u.pathname==='/api/v1/unity/plan'){` |
| 1848 | `if(req.method==='POST'&&u.pathname==='/api/v1/unity/inspect'){` |
| 1853 | `if(u.pathname==='/api/v1/contracts'\|\|u.pathname.startsWith('/api/v1/contracts/')){` |
| 1856 | `if(req.method==='GET'&&u.pathname==='/api/v1/contracts')return json(res,200,contractCandidates.list(ctx));` |
| 1857 | `if(req.method==='POST'&&u.pathname==='/api/v1/contracts')return json(res,201,contractCandidates.stage(ctx,await body(req)));` |
| 1858 | `if(req.method==='GET'&&u.pathname==='/api/v1/contracts/version')return json(res,200,contractCandidates.read(ctx,u.searchParams.get('contractId'),Number(u.searchParams.get('version'))));` |
| 1859 | `if(req.method==='POST'&&u.pathname==='/api/v1/contracts/evaluate')return json(res,200,contractCandidates.evaluate(ctx,await body(req)));` |
| 1862 | `if(req.method==='POST'&&['/api/v1/oracle','/api/v1/context-pack','/api/v1/context-pack/verify'].includes(u.pathname)){` |
| 1864 | `const verify=u.pathname==='/api/v1/context-pack/verify';` |
| 1958 | `if(u.pathname==='/api/v1/oracle')return json(res,200,{impact,ranking,entitySource});` |
| 1984 | `if (req.method === 'POST' && u.pathname === '/api/foundation/discover') {` |
| 2006 | `if (req.method === 'POST' && u.pathname === '/api/foundation/propose') {` |
| 2034 | `if (req.method === 'POST' && u.pathname === '/api/foundation/revise') {` |
| 2044 | `if(req.method==='POST'&&u.pathname==='/api/foundation/decision'){` |
| 2049 | `if (req.method === 'POST' && u.pathname === '/api/foundation/approve') {` |
| 2071 | `if (req.method === 'POST' && u.pathname === '/api/foundation/materialize') {` |
| 2085 | `if (req.method === 'POST' && u.pathname === '/api/foundation/activate') {` |
| 2101 | `if (req.method === 'GET' && u.pathname === '/api/foundation/architecture-map') {` |
| 2111 | `if (req.method === 'GET' && u.pathname === '/api/foundation/quality') {` |
| 2129 | `if (req.method === 'GET' && u.pathname === '/api/foundation/regenerate/learning') {` |
| 2133 | `if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/review-learning') {` |
| 2137 | `if(req.method==='GET'&&u.pathname==='/api/foundation/learning-events'){` |
| 2141 | `if(u.pathname==='/api/foundation/previous-review'){` |
| 2146 | `if(req.method==='GET'&&u.pathname==='/api/foundation/learning-archives'){` |
| 2150 | `if(req.method==='GET'&&u.pathname==='/api/foundation/learning-archive'){` |
| 2154 | `if (req.method === 'GET' && u.pathname === '/api/foundation/regenerate/plan') {` |
| 2157 | `if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/plan') {` |
| 2165 | `if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/apply') {` |
| 2175 | `if (u.pathname === '/api/foundation/evolution/propose' && req.method === 'POST') {` |
| 2180 | `if (u.pathname === '/api/foundation/evolution/list' && req.method === 'GET') {` |
| 2189 | `if (u.pathname === '/api/foundation/evolution/preview' && req.method === 'POST') {` |
| 2193 | `if (u.pathname === '/api/foundation/evolution/rollback' && req.method === 'POST') {` |
| 2198 | `if (u.pathname === '/api/foundation/evolution/apply' && req.method === 'POST') {` |
| 2211 | `if (u.pathname === '/api/foundation/evolution/reject' && req.method === 'POST') {` |
| 2221 | `if (req.method === 'POST' && u.pathname === '/api/foundation/reconnaissance') {` |
| 2230 | `if (req.method === 'GET' && u.pathname === '/api/world/layout') {` |
| 2267 | `if (req.method === 'POST' && u.pathname === '/api/world/layout') {` |
| 2329 | `if (req.method === 'GET' && u.pathname === '/api/export') {` |
| 2353 | `if (req.method === 'GET' && u.pathname === '/api/snapshot') {` |
| 2472 | `if (req.method === 'GET' && u.pathname === '/api/history') {` |
| 2478 | `if (req.method === 'GET' && u.pathname === '/api/stream') {` |

## Definições MCP (linha no SHA base)
```
163: get_catalog
164: inspect_expedition_roslyn
165: compare_expedition_candidates
166: get_expedition_desk
167: get_expedition
168: advance_expedition
169: checkpoint_expedition
170: escalate_expedition
171: propose_expedition_contribution
172: preview_expedition_integration
173: plan_orchestration
174: spawn_temporary_mage
175: list_temporary_mages
176: record_temporary_mage_experience
177: archive_temporary_mage
178: propose_temporary_mage_ascension
179: open_council_request
180: list_council_requests
181: submit_council_opinion
182: propose_engineering_tool_use
193: read_engineering_tool_use
194: list_engineering_tool_reuse
195: read_adopted_global_summary
196: search_engineering_arsenal
197: list_engineering_tools
198: stage_engineering_tool
233: read_engineering_tool
234: list_research
235: request_research
236: read_research
237: get_creator_codex
238: list_learning
239: classify_learning
240: capture_learning_proposal
277: list_learning_curation
284: get_entity_genealogy
285: list_entity_history
286: read_entity_version
287: inspect_unity_assets
288: analyze_impact
289: build_context_pack
299: verify_context_pack
310: list_missions
311: create_mission
318: read_mission
319: request_domain_decision_intent
320: request_task_authority_intent
321: get_arcane_desk
322: get_current_task_intent
323: get_human_intent
324: resume_mission
325: revise_mission_plan
344: record_mission_strategy
345: list_mission_strategy
346: bind_mission_session
347: branch_mission
348: transition_mission
359: check_mission_criterion
360: list_mission_results
361: get_companion_capabilities
362: open_mission_question
397: list_mission_answers
398: acknowledge_mission_answer
399: inspect_workspace
400: get_operation
401: cancel_operation
402: start_run
403: finish_run
410: get_mission
411: register_plan
414: report_checkpoint
425: report_incident
452: propose_candidate
476: prepare_candidate
515: get_candidate_diff
516: record_review
528: record_candidate_trial
537: record_candidate_install
542: record_decree
552: list_answers
553: acknowledge_answer
560: list_open_questions
561: list_pending_by_run
562: open_question
578: list_help_requests
579: request_help
594: record_opinion
609: record_resolution
626: buscar_conhecimento
627: ler_conhecimento
628: get_system_context
629: search_incidents
634: listar_resumos_desatualizados
635: registrar_revisao_sistema
636: sugerir_verificadores
642: executar_verificador
662: record_delegation
674: suggest_specialist
681: list_delegations
685: reserve_task
706: prepare_delegation_handoff
709: renew_task_lease
710: release_task
718: record_task_result
730: get_metrics
731: record_outcome
732: discover_project
744: begin_foundation_guidance
750: get_foundation_guidance
751: submit_foundation_guidance
762: advance_foundation_investigation
763: prepare_foundation_guild_plan
764: submit_foundation_guild_plan
782: propose_foundation
783: queue_foundation_revision
784: get_foundation_revision_job
785: cancel_foundation_revision_job
786: revise_foundation_proposal
787: get_foundation_status
788: get_foundation_section
795: get_foundation_entity_detail
796: get_foundation_diff
797: preview_incremental_evolution
798: preview_foundation_selection
799: get_learning_workbench
800: get_learning_workbench_detail
801: get_foundation_workbench
802: queue_foundation_job
826: get_foundation_job
827: cancel_foundation_job
828: get_foundation_telemetry
829: get_arcane_world_layout
830: get_foundation_preview
831: read_foundation_preview_artifact
832: get_foundation_quality
833: read_regeneration_learning
834: review_regeneration_learning
852: list_learning_events
853: read_previous_foundation_review
854: reconcile_previous_foundation_review
872: list_learning_archives
873: read_learning_archive
874: get_regeneration_plan
875: plan_foundation_regeneration
876: record_entity_usage
888: get_architecture_map
889: run_reconnaissance
890: simulate_foundation_routing
904: recover_foundation_session
905: list_foundation_risks
912: record_foundation_risk
927: get_project_activation
928: request_project_consent
929: propose_incremental_evolution
938: list_incremental_evolutions
```
## App-only dispatch
```
case 'portal_get_current_task_intent': {
case 'portal_learning_action': {
case 'portal_foundation_action': {
case 'portal_request_domain_decision':
case 'portal_request_task_authority':
case 'portal_get_human_intent':
case 'portal_open_human_intent': {
case 'portal_check_activation': {
case 'portal_get_expedition':
case 'portal_expedition_action': {
case 'portal_get_desk': {
case 'portal_get_summary': {
case 'portal_get_room_data': {
case 'portal_get_entity_detail': {
case 'portal_get_preview_artifact': {
case 'portal_get_job_status': {
case 'portal_request_local_consent': {
```

As rotas agrupadas e regex não são contagem de endpoints únicos. Este inventário serve para reconciliar os consumidores no N6.13–16, não para declarar paridade. N6.1–4 são leitura e visualização; não alteram política, estado de missões ou instalação.
