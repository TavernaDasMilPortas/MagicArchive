# N1 — Inventário de fronteiras de autoridade

Base revisada: a08a618e9a98430541a6f5d6ea12178e3fdffa1a. Inventário estático das rotas e dos 138 comandos de domínio MCP, com proteção executável em http-authority.mjs. A listagem abaixo é rastreável ao código, não substitui testes comportamentais de cada comando. Os consumidores de domínio mantêm suas próprias verificações de escopo, estado, CAS, recibos e evidência; não se presume que todo comando legado emita um recibo homogêneo. A homologação comportamental dos módulos segue seus gates próprios.

## Regras transversais

- HTTP local: host/origem, principal autenticado, projeto exato, manutenção, peer compartilhado e registro de rotas. GETs públicos exclusivamente assets/health/local-proof; prova HMAC de desafio antes do bearer; health sem token não prova identidade. Nenhuma autoridade vem de argumentos do cliente.
- HTTP GET autenticado: inventário fechado, distinção cache/observação e leitura; verificação contextual de registros nos handlers. Consultas da Fundação não recuperam journals de escrita. Cache e indexação não autorizam mudança de workspace.
- HTTP POST/PATCH/DELETE: inventário fechado em mutationInventory; principal mínimo de transporte não substitui a autorização do serviço. R0–R4 são derivados do efeito e dos caminhos em requireCoreAction quando o comando os utiliza; comandos legados com gate humano direto permanecem restritos à conta administrativa. R4 não concede execução sem revisão independente.
- MCP: definitions.mjs (schemas), core-client.mjs (dispatch), pilot-app-bridge.mjs (binding/capability), app-only é apresentação, não autoridade. Não existe ferramenta MCP para confirmar intent. O contrato de intent é versão 1; nonce só no canal administrativo. GUI local usa a identidade do Core verificada, não uma declaração do App.
- Shared: POST /v1/shared TLS, credencial de dispositivo e época, projeto UUID e permissão, allowlist SHARED_METHODS; nenhum efeito local de workspace/execução/autoridade humana. Leituras de projeção usam principal de leitura limitado; writes somente coordenação canônica.
- Ingressão /api/events: assertAgentIngress; hooks observacionais separados, sem atribuição de run/entidade confiável; eventos humanos/checker não são aceitos do agente. Aceite canônico não deriva de checkpoint declarado.
- Jobs: input hash, receipt de sessão/política em alteração protegida, worker revalida no commit, legacy sem recibo não modifica sessão protegida. Operação interrompida não ganha sucesso por replay.
- Persistência: schema 42, migração 41 validada antes de inicializar e tabela human_intents verificada; Core é autoridade sobre grants, intents, plano, evidência, estado e escopo.

## Contratos por subsistema

| Família | Serviço e efeito | Gate contextual / persistência / replay |
|---|---|---|
| Human intents / task authorization | human-intents, policy; task.authorize | R2; plano, baseline, revisão, grant anterior, nonce, TTL, CAS; human_intents + policy_approvals na mesma transação; recibo imutável |
| Mission / questions / council | missions, council, dag-coordination | schema de comandos, transições, escopo, plan hash, expectedRevision e idempotency key; missions/mission_plans/evidence/criterion results/council; decisões humanas separadas de opinião |
| Delegations / handoff | delegation/index e strategy, policy | lease, epoch/fencing, plano, dependências, scope, task grant vigente; receipt; ausência de execução nativa não é sucesso |
| Operations / Unity | operation broker, portal-unity, checkers | allowlist e policy, lock, config local, baseline, dedupe e recibo; execução de editor sujeita a prova local N4 |
| Foundation / regeneration / evolution | ritual, guidance, regeneration, incremental-evolution, foundation jobs | proposta, hash, seleção, human gate, journals, precondições e CAS; não confundir proposta, materialização e descoberta; evolução/rollback operacional completo N5 |
| Academy / entity history | staging, academy-graduation, entity-history | pacote/hash, aprovação, versão e instalação journal; rollback sem sobrescrever customizações; registro histórico não prova ativação |
| Forge / experiments / promotion | tool-forge, forge-trials, forge-mission-use, chamber, evaluations, promotion gate | local_user para efeitos; pacote/suite/version, recibos de policy, baseline, reviewer e ambiente; execução real e promoção N5 |
| Worktrees | managed-worktrees | local_user, escopo de diff, intent/receipt, branch, hash de integração, lock, não altera main |
| Knowledge / metrics / observatory | knowledge, metrics, honest-observatory | projeto, cache e consentimento, sem prova de execução por relato; BL03 fora do escopo |
| Shared / identity / updater | shared-authority, portable identity, update | criador local, epoch, UUID/descriptor e lock/maintenance, recibos de operação; sem escrita multiwriter |
| Other learning/research/codex | learning-curation, scriptorium, codex, global-guild, core-improvements | operações de proposta/registro/revisão, principal e projeto, validação contextual; sem promoção ou execução automática |

## HTTP — referências literais de implementação

Cada linha aponta a condição e o handler encontrados no server.mjs do SHA base. As rotas que compartilham condicionais são governadas pelo registry; o número de referências não é número de endpoints únicos.

| Linha | Condição / chamada |
|---|---|
| 371 | `if (req.method === 'GET' && (u.pathname === '/' \|\| u.pathname === '/atlas.png' \|\| u.pathname.startsWith('/assets/') \|\| u.pathname.startsWith('/atlases/'))) {` |
| 379 | `if (!existsSync(fallback) && u.pathname === '/atlas.png') fallback = join(folder, 'atlas.png');` |
| 380 | `if (!existsSync(fallback) && u.pathname.startsWith('/atlases/')) fallback = resolve(join(folder, 'public'), relPath);` |
| 390 | `if(req.method==='GET'&&u.pathname==='/api/companion/local-proof'){` |
| 397 | `if(req.method==='GET'&&u.pathname==='/api/health/fast'){` |
| 410 | `if(!demo&&(closingForUpdate\|\|maintenance.frozen)&&!(['/api/status','/api/update/status'].includes(u.pathname)&&req.method==='GET'))return json(res,503,{error:'Maintenance epoch: service mutations and cache-producing reads paused'});` |
| 411 | `if(req.method==='POST'&&u.pathname==='/api/service/stop'){` |
| 436 | `if(u.pathname.startsWith('/api/update/')){` |
| 438 | `if(req.method==='GET'&&u.pathname==='/api/update/status')return json(res,200,{version:currentVersion,job:updateStatus(data),reason:updateEligibility(installRoot,data),activeMissions:maintenance.frozen?true:activeMissions()});` |
| 439 | `if(req.method==='GET'&&u.pathname==='/api/update/check')return json(res,200,await checkUpdates(installRoot,data,u.searchParams.get('channel')??'stable'));` |
| 440 | `if(req.method==='POST'&&u.pathname==='/api/update/apply'){` |
| 446 | `if (req.method === 'GET' && u.pathname === '/api/status') {` |
| 461 | `if (req.method === 'POST' && u.pathname === '/api/events') {` |
| 497 | `if (req.method === 'POST' && u.pathname === '/api/validate') {` |
| 506 | `if (!actor.admin && project !== actor.project) return json(res,403,u.pathname.startsWith('/api/v1/')?{error:{code:'SCOPE_DENIED',message:'Project mismatch',retryable:false},requestId:randomUUID()}:{error:'Project mismatch'});` |
| 509 | `if(!demo&&conf&&sharedPeerExists(data,project)&&((req.method!=='GET'&&!['/api/v1/shared-authority','/api/v1/project-identity','/api/knowledge/search','/api/knowledge/context'].includes(u.pathname))\|\|/^\/api\/v1\/(?:missions\|questions\|learning\|orchestration\|council)(?:\/\|$)/.test(u.pathname)\|\|/^\/api\/foundation(?:\/\|$)/.test(u.pathname)))` |
| 511 | `if(u.pathname==='/api/v1/human-intents'\|\|u.pathname==='/api/v1/human-intents/decide'){` |
| 514 | `if(req.method==='POST'&&u.pathname.endsWith('/decide'))return json(res,200,humanIntents.decide(ctx,await body(req)));` |
| 515 | `if(u.pathname.endsWith('/decide'))return json(res,404,{error:'Not found'});` |
| 524 | `if(u.pathname==='/api/v1/policy/task-authorizations'\|\|u.pathname==='/api/v1/policy/task-authorizations/revoke'){` |
| 527 | `if(req.method==='POST'&&u.pathname.endsWith('/revoke')){` |
| 533 | `if(u.pathname.endsWith('/revoke'))return json(res,404,{error:'Not found'});` |
| 543 | `if(u.pathname==='/api/v1/council'\|\|u.pathname.startsWith('/api/v1/council/')){` |
| 546 | `if(req.method==='GET'&&u.pathname==='/api/v1/council'){` |
| 551 | `if(req.method==='POST'&&u.pathname==='/api/v1/council'){` |
| 556 | `const match=u.pathname.match(/^\/api\/v1\/council\/([a-zA-Z0-9._:-]{1,128})(?:\/(opinion\|resolve\|appeal\|evidence))?$/);` |
| 575 | `if(u.pathname==='/api/v1/temporary-mages'\|\|u.pathname.startsWith('/api/v1/temporary-mages/')){` |
| 578 | `if(req.method==='GET'&&u.pathname==='/api/v1/temporary-mages'){` |
| 582 | `if(req.method==='POST'&&u.pathname==='/api/v1/temporary-mages')return json(res,201,temporaryMages.spawn(ctx,await body(req)));` |
| 585 | `if(u.pathname==='/api/v1/temporary-mages/experience')return json(res,201,temporaryMages.recordExperience(ctx,a));` |
| 586 | `if(u.pathname==='/api/v1/temporary-mages/archive')return json(res,200,temporaryMages.archive(ctx,a));` |
| 587 | `if(u.pathname==='/api/v1/temporary-mages/ascension/propose')return json(res,201,temporaryMages.proposeAscension(ctx,a));` |
| 588 | `if(u.pathname==='/api/v1/temporary-mages/ascension/approve')return json(res,200,temporaryMages.approveAscension(ctx,a));` |
| 592 | `if(u.pathname==='/api/v1/questions'\|\|u.pathname.startsWith('/api/v1/questions/')){` |
| 595 | `if(u.pathname==='/api/v1/questions'&&req.method==='POST')return json(res,201,missions.openQuestion(ctx,await body(req),key));` |
| 596 | `if(u.pathname==='/api/v1/questions'&&req.method==='GET')return json(res,200,missions.questions(ctx,u.searchParams.get('missionId'),{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));` |
| 597 | `const match=u.pathname.match(/^\/api\/v1\/questions\/([a-zA-Z0-9._:-]{1,128})\/(answers\|ack)$/);` |
| 603 | `if(u.pathname==='/api/v1/missions'\|\|u.pathname.startsWith('/api/v1/missions/')){` |
| 606 | `if(u.pathname==='/api/v1/missions'&&req.method==='POST')return json(res,201,missions.create(ctx,await body(req),key));` |
| 607 | `if(u.pathname==='/api/v1/missions'&&req.method==='GET')return json(res,200,missions.list(ctx,{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));` |
| 608 | `const match=u.pathname.match(/^\/api\/v1\/missions\/([a-zA-Z0-9._:-]{1,128})(?:\/(plans\|bindings\|branches\|transitions\|resume\|diagnose\|criteria\|manual-evidence\|task-acceptance\|validate\|results\|strategy\|handoff\|compensations))?$/);` |
| 637 | `if(u.pathname.startsWith('/api/v1/operations')){` |
| 640 | `if(u.pathname==='/api/v1/operations'&&req.method==='POST')return json(res,202,operations.submitOperation(ctx,await body(req),req.headers['idempotency-key']));` |
| 641 | `if(u.pathname==='/api/v1/operations'&&req.method==='GET')return json(res,200,operations.listOperations(ctx,{cursor:u.searchParams.get('cursor'),limit:Number(u.searchParams.get('limit')??50)}));` |
| 642 | `const match=u.pathname.match(/^\/api\/v1\/operations\/([a-zA-Z0-9._:-]{1,128})(\/cancel\|\/reconcile)?$/);` |
| 649 | `if (req.method === 'POST' && u.pathname === '/api/decision') {` |
| 695 | `if (req.method === 'POST' && u.pathname === '/api/help/resolve') {` |
| 715 | `if (req.method === 'GET' && u.pathname === '/api/catalog') return json(res, 200, loadCatalog(conf?.root));` |
| 717 | `if (req.method === 'GET' && u.pathname === '/api/diagnostics') {` |
| 733 | `if (req.method === 'POST' && u.pathname === '/api/academy/prepare') {` |
| 740 | `if (req.method === 'GET' && u.pathname === '/api/academy/diff') {` |
| 747 | `if (req.method === 'GET' && u.pathname === '/api/academy/journal') {` |
| 751 | `if (req.method === 'POST' && u.pathname === '/api/academy/install') {` |
| 793 | `if (req.method === 'POST' && u.pathname === '/api/academy/rollback') {` |
| 831 | `if(req.method==='GET'&&u.pathname==='/api/v1/orchestration'){` |
| 837 | `if (req.method === 'GET' && u.pathname === '/api/delegations') {` |
| 840 | `if (req.method === 'POST' && u.pathname === '/api/delegations/suggest') {` |
| 844 | `if (req.method === 'POST' && u.pathname === '/api/delegations/reserve') {` |
| 872 | `if(req.method==='POST'&&u.pathname==='/api/v1/delegation-handoff'){` |
| 923 | `if (req.method === 'POST' && u.pathname === '/api/delegations/renew') {` |
| 929 | `if (req.method === 'POST' && u.pathname === '/api/delegations/release') {` |
| 933 | `if (req.method === 'POST' && u.pathname === '/api/delegations/result') {` |
| 940 | `if (req.method === 'GET' && u.pathname === '/api/knowledge') {` |
| 943 | `if (req.method === 'POST' && u.pathname === '/api/knowledge/search') {` |
| 948 | `if (req.method === 'GET' && u.pathname === '/api/knowledge/read') {` |
| 954 | `if (req.method === 'POST' && u.pathname === '/api/knowledge/context') {` |
| 961 | `if (req.method === 'POST' && u.pathname === '/api/knowledge/reindex') {` |
| 967 | `if(req.method==='POST'&&u.pathname==='/api/incidents/report'){` |
| 976 | `if(req.method==='POST'&&u.pathname==='/api/dossiers/review'){` |
| 985 | `if (req.method === 'GET' && u.pathname === '/api/incidents/search') {` |
| 990 | `if (req.method === 'GET' && u.pathname === '/api/checkers') return json(res, 200, { checkers: listCheckers() });` |
| 991 | `if (req.method === 'POST' && u.pathname === '/api/checkers/suggest') {` |
| 997 | `if (req.method === 'POST' && u.pathname === '/api/checkers/run') {` |
| 1084 | `if(u.pathname==='/api/v1/tool-forge'\|\|u.pathname.startsWith('/api/v1/tool-forge/')){` |
| 1087 | `if(u.pathname==='/api/v1/tool-forge'&&req.method==='GET')return json(res,200,toolForge.list(ctx));` |
| 1088 | `if(u.pathname==='/api/v1/tool-forge'&&req.method==='POST')return json(res,201,toolForge.stage(ctx,await body(req)));` |
| 1089 | `if(u.pathname==='/api/v1/tool-forge/version'&&req.method==='GET')return json(res,200,toolForge.read(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version'))));` |
| 1090 | `if(u.pathname==='/api/v1/tool-forge/disposition'&&req.method==='POST')return json(res,200,toolForge.setDisposition(ctx,await body(req)));` |
| 1091 | `if(u.pathname==='/api/v1/tool-forge/history'&&req.method==='GET')return json(res,200,toolForge.history(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version'))));` |
| 1092 | `if(u.pathname==='/api/v1/tool-forge/reserved-suite'&&req.method==='POST')return json(res,201,forgeTrials.prepare(ctx,await body(req)));` |
| 1093 | `if(u.pathname==='/api/v1/tool-forge/trial'&&req.method==='POST'){if(forgeMissionUse.hasUnsettled())return json(res,409,{error:'Mission tool execution active or uncertain'});return json(res,201,await forgeTrials.run(ctx,await body(req)));}` |
| 1094 | `if(u.pathname==='/api/v1/tool-forge/uses'&&req.method==='GET')return json(res,200,forgeMissionUse.list(ctx));` |
| 1095 | `if(u.pathname==='/api/v1/tool-forge/use'&&req.method==='POST')return json(res,201,forgeMissionUse.propose(ctx,await body(req)));` |
| 1096 | `if(u.pathname==='/api/v1/tool-forge/use'&&req.method==='GET')return json(res,200,forgeMissionUse.read(ctx,u.searchParams.get('useId')));` |
| 1097 | `if(u.pathname==='/api/v1/tool-forge/use/review'&&req.method==='POST')return json(res,200,forgeMissionUse.review(ctx,await body(req)));` |
| 1098 | `if(u.pathname==='/api/v1/tool-forge/use/execute'&&req.method==='POST')return json(res,200,await forgeMissionUse.execute(ctx,await body(req)));` |
| 1099 | `if(u.pathname==='/api/v1/tool-forge/arsenal-review'&&req.method==='POST')return json(res,200,forgeMissionUse.recommendArsenalPromotion(ctx,await body(req)));` |
| 1100 | `if(u.pathname==='/api/v1/tool-forge/reuse'&&req.method==='GET')return json(res,200,forgeMissionUse.reuse(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version')),u.searchParams.get('packageHash')));` |
| 1101 | `if(u.pathname==='/api/v1/tool-forge/trial'&&req.method==='GET')return json(res,200,forgeTrials.read(ctx,u.searchParams.get('trialId')));` |
| 1102 | `if(u.pathname==='/api/v1/tool-forge/trials'&&req.method==='GET')return json(res,200,forgeTrials.list(ctx));` |
| 1103 | `if(u.pathname==='/api/v1/tool-forge/source'&&req.method==='GET')return json(res,200,toolForge.source(ctx,u.searchParams.get('toolId'),Number(u.searchParams.get('version')),u.searchParams.get('path')));` |
| 1106 | `if(u.pathname==='/api/v1/core-improvements'\|\|u.pathname.startsWith('/api/v1/core-improvements/')){` |
| 1109 | `if(req.method==='GET'&&u.pathname==='/api/v1/core-improvements')return json(res,200,coreImprovements.list(ctx));` |
| 1110 | `if(req.method==='POST'&&u.pathname==='/api/v1/core-improvements')return json(res,201,coreImprovements.propose(ctx,await body(req)));` |
| 1111 | `if(req.method==='POST'&&u.pathname==='/api/v1/core-improvements/review')return json(res,200,coreImprovements.review(ctx,await body(req)));` |
| 1112 | `if(req.method==='GET'&&u.pathname==='/api/v1/core-improvements/read')return json(res,200,coreImprovements.read(ctx,u.searchParams.get('proposalId')));` |
| 1115 | `if(u.pathname==='/api/v1/research'\|\|u.pathname.startsWith('/api/v1/research/')){` |
| 1118 | `if(u.pathname==='/api/v1/research'&&req.method==='GET')return json(res,200,scriptorium.list(ctx));` |
| 1119 | `if(u.pathname==='/api/v1/research'&&req.method==='POST')return json(res,201,scriptorium.enqueue(ctx,await body(req)));` |
| 1120 | `if(u.pathname==='/api/v1/research/budget'&&req.method==='POST')return json(res,200,scriptorium.configure(ctx,await body(req)));` |
| 1121 | `if(u.pathname==='/api/v1/research/transition'&&req.method==='POST')return json(res,200,scriptorium.transition(ctx,await body(req)));` |
| 1122 | `if(req.method==='GET'&&u.pathname.startsWith('/api/v1/research/'))return json(res,200,scriptorium.read(ctx,u.pathname.slice('/api/v1/research/'.length)));` |
| 1125 | `if(u.pathname==='/api/v1/codex'\|\|u.pathname.startsWith('/api/v1/codex/')){` |
| 1128 | `if(u.pathname==='/api/v1/codex'&&req.method==='GET')return json(res,200,codex.list(ctx,{includeDisabled:u.searchParams.get('includeDisabled')==='true'}));` |
| 1129 | `if(u.pathname==='/api/v1/codex'&&req.method==='POST')return json(res,200,codex.put(ctx,await body(req)));` |
| 1130 | `if(u.pathname==='/api/v1/codex/remove'&&req.method==='POST')return json(res,200,codex.remove(ctx,await body(req)));` |
| 1131 | `if(req.method==='GET'&&u.pathname.startsWith('/api/v1/codex/history/'))return json(res,200,codex.history(ctx,u.pathname.slice('/api/v1/codex/history/'.length)));` |
| 1134 | `if(req.method==='GET'&&u.pathname==='/api/v1/pilot/evidence'){` |
| 1154 | `if(u.pathname==='/api/v1/learning/curation'\|\|u.pathname.startsWith('/api/v1/learning/curation/')){` |
| 1157 | `if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation')return json(res,200,learningCuration.list(ctx,{limit:Number(u.searchParams.get('limit')??50),offset:Number(u.searchParams.get('offset')??0),missionId:u.searchParams.get('missionId')\|\|undefined,targetKind:u.searchParams.get('targetKind')\|\|undefined,state:u.searchParams.get('state')\` |
| 1158 | `if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation/trace')return json(res,200,learningCuration.trace(ctx,u.searchParams.get('proposalId')));` |
| 1159 | `if(req.method==='GET'&&u.pathname==='/api/v1/learning/curation/read')return json(res,200,learningCuration.read(ctx,u.searchParams.get('proposalId')));` |
| 1160 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation')return json(res,201,learningCuration.capture(ctx,await body(req)));` |
| 1161 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/review')return json(res,200,learningCuration.review(ctx,await body(req)));` |
| 1162 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/link-tool')return json(res,200,learningCuration.linkTool(ctx,await body(req)));` |
| 1163 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/curation/link')return json(res,200,learningCuration.linkCandidate(ctx,await body(req)));` |
| 1166 | `if(req.method==='POST'&&u.pathname==='/api/v1/learning/continuous-signals/propose'){` |
| 1173 | `if(req.method==='GET'&&u.pathname==='/api/v1/learning/continuous-signals'){` |
| 1178 | `if(req.method==='GET'&&['/api/v1/learning','/api/v1/learning/recurrence','/api/v1/learning/classify'].includes(u.pathname)){` |
| 1184 | `if(u.pathname==='/api/v1/global-guild/summary'&&req.method==='GET'){` |
| 1189 | `if(u.pathname==='/api/v1/global-guild'\|\|u.pathname.startsWith('/api/v1/global-guild/')){` |
| 1192 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild')return json(res,200,globalGuild.list(ctx));` |
| 1193 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild')return json(res,201,globalGuild.stage(ctx,await body(req)));` |
| 1194 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/adoptions')return json(res,200,globalGuild.listAdoptions(ctx));` |
| 1195 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/approved')return json(res,200,globalGuild.listApproved(ctx));` |
| 1196 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/approve-summary')return json(res,201,globalGuild.approveSummary(ctx,await body(req)));` |
| 1197 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/revoke-summary')return json(res,200,globalGuild.revokeSummary(ctx,await body(req)));` |
| 1198 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/adopt-summary')return json(res,201,globalGuild.adoptSummary(ctx,await body(req)));` |
| 1199 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/revoke-adoption')return json(res,200,globalGuild.revokeAdoption(ctx,await body(req)));` |
| 1200 | `if(req.method==='POST'&&u.pathname==='/api/v1/global-guild/adapt')return json(res,201,globalGuild.adapt(ctx,await body(req)));` |
| 1202 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/version')return json(res,200,globalGuild.read(ctx,gid,v));` |
| 1203 | `if(req.method==='GET'&&u.pathname==='/api/v1/global-guild/origin')return json(res,200,globalGuild.readOrigin(ctx,gid,v));` |
| 1206 | `if(u.pathname==='/api/v1/promotion-gates'\|\|u.pathname.startsWith('/api/v1/promotion-gates/')){` |
| 1209 | `if(req.method==='GET'&&u.pathname==='/api/v1/promotion-gates')return json(res,200,promotionGate.list(ctx));` |
| 1210 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates')return json(res,201,promotionGate.prepare(ctx,await body(req)));` |
| 1211 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/review')return json(res,200,promotionGate.review(ctx,await body(req)));` |
| 1212 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/prepare-variants')return json(res,200,promotionGate.prepareVariants(ctx,await body(req)));` |
| 1213 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/preregister')return json(res,200,promotionGate.preregister(ctx,await body(req)));` |
| 1214 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/record-behavior')return json(res,200,promotionGate.recordBehavior(ctx,await body(req)));` |
| 1215 | `if(req.method==='POST'&&u.pathname==='/api/v1/promotion-gates/review-behavior')return json(res,200,promotionGate.reviewBehavior(ctx,await body(req)));` |
| 1216 | `if(req.method==='GET'&&u.pathname==='/api/v1/promotion-gates/read')return json(res,200,promotionGate.read(ctx,u.searchParams.get('gateId')));` |
| 1219 | `if(u.pathname==='/api/v1/entity-evolution'\|\|u.pathname.startsWith('/api/v1/entity-evolution/')){` |
| 1222 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-evolution')return json(res,200,entityEvolution.list(ctx));` |
| 1223 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-evolution')return json(res,201,entityEvolution.propose(ctx,await body(req)));` |
| 1224 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-evolution/review')return json(res,200,entityEvolution.review(ctx,await body(req)));` |
| 1225 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-evolution/read')return json(res,200,entityEvolution.read(ctx,u.searchParams.get('proposalId')));` |
| 1228 | `if(u.pathname==='/api/v1/entity-history'\|\|u.pathname.startsWith('/api/v1/entity-history/')){` |
| 1232 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-history')return json(res,200,entityHistory.list(ctx));` |
| 1233 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-history')return json(res,201,entityHistory.register(ctx,await body(req)));` |
| 1234 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/baseline-preview')return json(res,200,entityHistory.baselinePreview(ctx,await body(req)));` |
| 1235 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/capture-baseline')return json(res,201,entityHistory.captureBaseline(ctx,await body(req)));` |
| 1236 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/genealogy')return json(res,200,entityHistory.genealogy(ctx));` |
| 1237 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/version')return json(res,200,entityHistory.read(ctx,eid,v));` |
| 1238 | `if(req.method==='GET'&&u.pathname==='/api/v1/entity-history/source')return json(res,200,entityHistory.source(ctx,eid,v,u.searchParams.get('path')));` |
| 1239 | `if(req.method==='POST'&&u.pathname==='/api/v1/entity-history/restore-preview')return json(res,200,entityHistory.restorePreview(ctx,await body(req)));` |
| 1242 | `if(u.pathname==='/api/v1/controlled-experiments'\|\|u.pathname.startsWith('/api/v1/controlled-experiments/')){` |
| 1245 | `if(req.method==='GET'&&u.pathname==='/api/v1/controlled-experiments')return json(res,200,controlledExperiments.list(ctx));` |
| 1246 | `if(req.method==='POST'&&u.pathname==='/api/v1/controlled-experiments')return json(res,201,controlledExperiments.prepare(ctx,await body(req)));` |
| 1247 | `if(req.method==='POST'&&u.pathname==='/api/v1/controlled-experiments/action')return json(res,200,controlledExperiments.action(ctx,await body(req)));` |
| 1248 | `if(req.method==='GET'&&u.pathname==='/api/v1/controlled-experiments/read')return json(res,200,controlledExperiments.read(ctx,u.searchParams.get('experimentId')));` |
| 1251 | `if(u.pathname==='/api/v1/chambers'\|\|u.pathname.startsWith('/api/v1/chambers/')){` |
| 1254 | `if(req.method==='GET'&&u.pathname==='/api/v1/chambers')return json(res,200,chamber.list(ctx));` |
| 1255 | `if(req.method==='POST'&&u.pathname==='/api/v1/chambers')return json(res,201,chamber.prepare(ctx,await body(req)));` |
| 1256 | `if(req.method==='POST'&&u.pathname==='/api/v1/chambers/action')return json(res,200,chamber.action(ctx,await body(req)));` |
| 1257 | `if(req.method==='GET'&&u.pathname==='/api/v1/chambers/read')return json(res,200,chamber.read(ctx,u.searchParams.get('chamberId')));` |
| 1260 | `if(u.pathname==='/api/v1/worktrees'\|\|u.pathname.startsWith('/api/v1/worktrees/')){` |
| 1263 | `if(req.method==='GET'&&u.pathname==='/api/v1/worktrees')return json(res,200,managedWorktrees.list(ctx));` |
| 1264 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees')return json(res,201,managedWorktrees.create(ctx,await body(req)));` |
| 1265 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/observe')return json(res,200,managedWorktrees.observe(ctx,await body(req)));` |
| 1266 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/integration')return json(res,201,managedWorktrees.createIntegration(ctx,await body(req)));` |
| 1267 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/integration/review-branch')return json(res,201,managedWorktrees.publishIntegrationReview(ctx,await body(req)));` |
| 1268 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/unity-tests')return json(res,200,await managedWorktrees.testUnity(ctx,await body(req)));` |
| 1269 | `if(req.method==='POST'&&u.pathname==='/api/v1/worktrees/remove')return json(res,200,managedWorktrees.remove(ctx,await body(req)));` |
| 1270 | `if(req.method==='GET'&&u.pathname==='/api/v1/worktrees/read')return json(res,200,managedWorktrees.read(ctx,u.searchParams.get('resourceId')));` |
| 1273 | `if(u.pathname==='/api/v1/experiments'\|\|u.pathname.startsWith('/api/v1/experiments/')){` |
| 1276 | `if(req.method==='GET'&&u.pathname==='/api/v1/experiments')return json(res,200,alchemist.list(ctx));` |
| 1277 | `if(req.method==='POST'&&u.pathname==='/api/v1/experiments')return json(res,201,alchemist.prepare(ctx,await body(req)));` |
| 1278 | `if(req.method==='POST'&&u.pathname==='/api/v1/experiments/action')return json(res,200,alchemist.act(ctx,await body(req)));` |
| 1279 | `if(req.method==='GET'&&u.pathname==='/api/v1/experiments/read')return json(res,200,alchemist.read(ctx,u.searchParams.get('experimentId')));` |
| 1282 | `if(u.pathname==='/api/v1/evaluations'\|\|u.pathname.startsWith('/api/v1/evaluations/')){` |
| 1285 | `if(req.method==='GET'&&u.pathname==='/api/v1/evaluations')return json(res,200,evaluations.list(ctx));` |
| 1286 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/suites')return json(res,201,evaluations.prepare(ctx,await body(req)));` |
| 1287 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/trials')return json(res,201,evaluations.trial(ctx,await body(req)));` |
| 1288 | `if(req.method==='GET'&&u.pathname==='/api/v1/evaluations/trial')return json(res,200,evaluations.read(ctx,u.searchParams.get('id')));` |
| 1289 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/competence')return json(res,200,evaluations.competenceEvidence(ctx,await body(req)));` |
| 1290 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/compare')return json(res,200,evaluations.compare(ctx,await body(req)));` |
| 1291 | `if(req.method==='POST'&&u.pathname==='/api/v1/evaluations/reproduce')return json(res,200,evaluations.reproduce(ctx,await body(req)));` |
| 1292 | `if(req.method==='GET'&&u.pathname==='/api/v1/evaluations/reproduction')return json(res,200,evaluations.readReproduction(ctx,u.searchParams.get('id')));` |
| 1295 | `if(u.pathname==='/api/v1/observatory/quota'){` |
| 1303 | `if(u.pathname==='/api/v1/observatory/recommend'&&req.method==='POST'){` |
| 1307 | `if(u.pathname==='/api/v1/observatory'){` |
| 1314 | `if (req.method === 'GET' && u.pathname === '/api/metrics/settings') {` |
| 1317 | `if (req.method === 'POST' && u.pathname === '/api/metrics/settings') {` |
| 1322 | `if (req.method === 'DELETE' && u.pathname === '/api/metrics/telemetry') {` |
| 1326 | `if (req.method === 'GET' && u.pathname === '/api/metrics') {` |
| 1347 | `if (req.method === 'POST' && u.pathname === '/api/metrics/outcome') {` |
| 1352 | `if(u.pathname==='/api/v1/shared-authority'){` |
| 1378 | `if(u.pathname==='/api/v1/project-identity'){` |
| 1388 | `if(req.method==='GET'&&u.pathname==='/api/foundation/progress'){` |
| 1392 | `if(req.method==='POST'&&['/api/foundation/approve','/api/foundation/materialize'].includes(u.pathname)){` |
| 1396 | `if (req.method === 'GET' && u.pathname === '/api/foundation/status') {` |
| 1405 | `if (req.method === 'GET' && u.pathname === '/api/foundation/section') {` |
| 1414 | `if (req.method === 'GET' && u.pathname === '/api/foundation/entity') {` |
| 1421 | `if (req.method === 'GET' && u.pathname === '/api/foundation/diff') {` |
| 1427 | `if (req.method === 'GET' && u.pathname === '/api/foundation/telemetry') {` |
| 1435 | `if (req.method === 'POST' && u.pathname === '/api/foundation/recover-session') {` |
| 1474 | `if (req.method === 'POST' && u.pathname === '/api/foundation/simulate-routing') {` |
| 1481 | `if (u.pathname === '/api/foundation/risks') {` |
| 1509 | `if (u.pathname === '/api/activation/status') {` |
| 1516 | `if (req.method === 'POST' && u.pathname === '/api/activation/request') {` |
| 1538 | `if (req.method === 'POST' && u.pathname === '/api/activation/confirm') {` |
| 1566 | `if (u.pathname === '/api/foundation/jobs' \|\| u.pathname === '/api/foundation/jobs/cancel') {` |
| 1568 | `if (req.method === 'GET' && u.pathname === '/api/foundation/jobs') {` |
| 1575 | `if (u.pathname.endsWith('/cancel')) return json(res, 200, foundationJobs.cancelJob(project, a.jobId));` |
| 1580 | `if(u.pathname==='/api/foundation/revision-jobs'\|\|u.pathname==='/api/foundation/revision-jobs/cancel'){` |
| 1582 | `if(req.method==='GET'&&u.pathname==='/api/foundation/revision-jobs')return json(res,200,foundationJobs.get(project,u.searchParams.get('jobId'),u.searchParams.get('includeResult')==='true'));` |
| 1583 | `if(req.method==='POST'){const a=await body(req);if(u.pathname.endsWith('/cancel'))return json(res,200,foundationJobs.cancel(project,a.jobId));return json(res,202,foundationJobs.submit(project,a,guardFoundationJob(a,{legacy:true})));}` |
| 1586 | `if(req.method==='POST'&&['/api/foundation/guidance','/api/foundation/guidance/plan','/api/foundation/guidance/investigate','/api/foundation/guidance/guild/prepare','/api/foundation/guidance/guild/submit','/api/foundation/propose','/api/foundation/revise','/api/foundation/approve','/api/foundation/decision','/api/foundation/materialize','/api/founda` |
| 1587 | `if(['/api/foundation/guidance','/api/foundation/guidance/plan','/api/foundation/guidance/investigate','/api/foundation/guidance/guild/prepare','/api/foundation/guidance/guild/submit'].includes(u.pathname)){` |
| 1589 | `if(req.method==='GET'&&u.pathname==='/api/foundation/guidance')return json(res,200,foundationGuidance.get(project,{compact:u.searchParams.get('compact')==='true',cursor:u.searchParams.get('cursor'),limit:u.searchParams.get('limit'),maxBytes:u.searchParams.get('maxBytes')}));` |
| 1590 | `if(req.method==='POST'){const a=await body(req);const action=u.pathname.endsWith('/investigate')?'advanceInvestigation':u.pathname.endsWith('/prepare')?'prepareGuild':u.pathname.endsWith('/submit')?'submitGuild':u.pathname.endsWith('/plan')?'submit':'begin';if(action==='begin'&&getFoundationStatus(store.db,project).session?.requiresV5Recomposition&` |
| 1616 | `if(req.method==='GET'&&u.pathname==='/api/foundation/preview/artifact'){` |
| 1622 | `if(req.method==='POST'&&u.pathname==='/api/foundation/preview/artifact'){` |
| 1630 | `if (req.method === 'GET' && u.pathname === '/api/foundation/preview') {` |
| 1637 | `if (req.method === 'POST' && u.pathname === '/api/foundation/preview') {` |
| 1646 | `if(u.pathname==='/api/v1/unity/capabilities'\|\|u.pathname==='/api/v1/unity/plan'){` |
| 1649 | `if(u.pathname.endsWith('/capabilities')&&req.method==='GET')return json(res,200,portalCapabilities.read(ctx));` |
| 1650 | `if(u.pathname.endsWith('/capabilities')&&req.method==='POST')return json(res,201,portalCapabilities.capture(ctx,await body(req)));` |
| 1651 | `if(u.pathname.endsWith('/plan')&&req.method==='POST')return json(res,200,portalCapabilities.plan(ctx,await body(req)));` |
| 1654 | `if(req.method==='POST'&&u.pathname==='/api/v1/unity/inspect'){` |
| 1659 | `if(u.pathname==='/api/v1/contracts'\|\|u.pathname.startsWith('/api/v1/contracts/')){` |
| 1662 | `if(req.method==='GET'&&u.pathname==='/api/v1/contracts')return json(res,200,contractCandidates.list(ctx));` |
| 1663 | `if(req.method==='POST'&&u.pathname==='/api/v1/contracts')return json(res,201,contractCandidates.stage(ctx,await body(req)));` |
| 1664 | `if(req.method==='GET'&&u.pathname==='/api/v1/contracts/version')return json(res,200,contractCandidates.read(ctx,u.searchParams.get('contractId'),Number(u.searchParams.get('version'))));` |
| 1665 | `if(req.method==='POST'&&u.pathname==='/api/v1/contracts/evaluate')return json(res,200,contractCandidates.evaluate(ctx,await body(req)));` |
| 1668 | `if(req.method==='POST'&&['/api/v1/oracle','/api/v1/context-pack','/api/v1/context-pack/verify'].includes(u.pathname)){` |
| 1764 | `if(u.pathname==='/api/v1/oracle')return json(res,200,{impact,ranking,entitySource});` |
| 1790 | `if (req.method === 'POST' && u.pathname === '/api/foundation/discover') {` |
| 1812 | `if (req.method === 'POST' && u.pathname === '/api/foundation/propose') {` |
| 1840 | `if (req.method === 'POST' && u.pathname === '/api/foundation/revise') {` |
| 1850 | `if(req.method==='POST'&&u.pathname==='/api/foundation/decision'){` |
| 1855 | `if (req.method === 'POST' && u.pathname === '/api/foundation/approve') {` |
| 1877 | `if (req.method === 'POST' && u.pathname === '/api/foundation/materialize') {` |
| 1891 | `if (req.method === 'POST' && u.pathname === '/api/foundation/activate') {` |
| 1907 | `if (req.method === 'GET' && u.pathname === '/api/foundation/architecture-map') {` |
| 1917 | `if (req.method === 'GET' && u.pathname === '/api/foundation/quality') {` |
| 1935 | `if (req.method === 'GET' && u.pathname === '/api/foundation/regenerate/learning') {` |
| 1939 | `if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/review-learning') {` |
| 1943 | `if(req.method==='GET'&&u.pathname==='/api/foundation/learning-events'){` |
| 1947 | `if(u.pathname==='/api/foundation/previous-review'){` |
| 1952 | `if(req.method==='GET'&&u.pathname==='/api/foundation/learning-archives'){` |
| 1956 | `if(req.method==='GET'&&u.pathname==='/api/foundation/learning-archive'){` |
| 1960 | `if (req.method === 'GET' && u.pathname === '/api/foundation/regenerate/plan') {` |
| 1963 | `if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/plan') {` |
| 1971 | `if (req.method === 'POST' && u.pathname === '/api/foundation/regenerate/apply') {` |
| 1981 | `if (u.pathname === '/api/foundation/evolution/propose' && req.method === 'POST') {` |
| 1986 | `if (u.pathname === '/api/foundation/evolution/list' && req.method === 'GET') {` |
| 1995 | `if (u.pathname === '/api/foundation/evolution/apply' && req.method === 'POST') {` |
| 2007 | `if (u.pathname === '/api/foundation/evolution/reject' && req.method === 'POST') {` |
| 2017 | `if (req.method === 'POST' && u.pathname === '/api/foundation/reconnaissance') {` |
| 2026 | `if (req.method === 'GET' && u.pathname === '/api/world/layout') {` |
| 2063 | `if (req.method === 'POST' && u.pathname === '/api/world/layout') {` |
| 2125 | `if (req.method === 'GET' && u.pathname === '/api/export') {` |
| 2149 | `if (req.method === 'GET' && u.pathname === '/api/snapshot') {` |
| 2268 | `if (req.method === 'GET' && u.pathname === '/api/history') {` |
| 2274 | `if (req.method === 'GET' && u.pathname === '/api/stream') {` |

## MCP — cobertura individual dos 138 comandos

Cada entrada mapeia a definição ao bloco de dispatch real em core-client.mjs. O handler HTTP correspondente e o contrato de subsistema acima definem autoridade, persistência e efeito. Eventos passam por emit → /api/events. As chamadas compartilhadas têm sua allowlist separada.

| Tool | Linha | Dispatch |
|---|---:|---|
| `queue_foundation_revision` | 122 | `return api('/api/foundation/revision-jobs' + projectQuery, a);` |
| `get_foundation_revision_job` | 123 | `return api('/api/foundation/revision-jobs' + projectQuery + '&jobId=' + encodeURIComponent(a.jobId) + '&includeResult=' + (a.includeResult === true));` |
| `cancel_foundation_revision_job` | 124 | `return api('/api/foundation/revision-jobs/cancel' + projectQuery, a);` |
| `queue_foundation_job` | 125 | `return api('/api/foundation/jobs' + projectQuery, a);` |
| `get_foundation_job` | 126 | `return api('/api/foundation/jobs' + projectQuery + '&jobId=' + encodeURIComponent(a.jobId) + '&includeResult=' + (a.includeResult === true));` |
| `cancel_foundation_job` | 127 | `return api('/api/foundation/jobs/cancel' + projectQuery, a);` |
| `get_foundation_telemetry` | 128 | `return api('/api/foundation/telemetry' + projectQuery + '&limit=' + encodeURIComponent(a.limit ?? 50));` |
| `get_foundation_section` | 129 | `return api('/api/foundation/section' + projectQuery + '&section=' + encodeURIComponent(a.section) + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : '') + (a.maxBytes !== undefined ? '&maxBytes=' + encodeURIComponent(a.maxBytes) : '') + (a.versionHash ? '&versionHas` |
| `get_foundation_entity_detail` | 130 | `return api('/api/foundation/entity' + projectQuery + '&entityId=' + encodeURIComponent(a.entityId) + (a.entityKind ? '&entityKind=' + encodeURIComponent(a.entityKind) : '') + (a.maxBytes !== undefined ? '&maxBytes=' + encodeURIComponent(a.maxBytes) : ''));` |
| `get_foundation_diff` | 131 | `return api('/api/foundation/diff' + projectQuery + '&cursor=' + encodeURIComponent(a.cursor ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 20));` |
| `begin_foundation_guidance` | 132 | `return api('/api/foundation/guidance' + projectQuery, a);` |
| `get_foundation_guidance` | 133 | `return api('/api/foundation/guidance' + projectQuery + (a.full === true ? '' : '&compact=true') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : '') + (a.maxBytes !== undefined ? '&maxBytes=' + encodeURIComponent(a.maxBytes) : ''));` |
| `submit_foundation_guidance` | 134 | `return api('/api/foundation/guidance/plan' + projectQuery, a);` |
| `advance_foundation_investigation` | 135 | `return api('/api/foundation/guidance/investigate' + projectQuery, a);` |
| `prepare_foundation_guild_plan` | 136 | `return api('/api/foundation/guidance/guild/prepare' + projectQuery, a);` |
| `submit_foundation_guild_plan` | 137 | `return api('/api/foundation/guidance/guild/submit' + projectQuery, a);` |
| `plan_orchestration` | 138 | `return api('/api/v1/orchestration' + projectQuery + '&missionId=' + encodeURIComponent(a.missionId));` |
| `spawn_temporary_mage` | 139 | `return api('/api/v1/temporary-mages'+projectQuery,a);` |
| `list_temporary_mages` | 140 | `return api('/api/v1/temporary-mages'+projectQuery+'&missionId='+encodeURIComponent(a.missionId));` |
| `record_temporary_mage_experience` | 141 | `return api('/api/v1/temporary-mages/experience'+projectQuery,a);` |
| `archive_temporary_mage` | 142 | `return api('/api/v1/temporary-mages/archive'+projectQuery,a);` |
| `propose_temporary_mage_ascension` | 143 | `return api('/api/v1/temporary-mages/ascension/propose'+projectQuery,a);` |
| `open_council_request` | 144 | `return api('/api/v1/council'+projectQuery,a);` |
| `list_council_requests` | 145 | `return api('/api/v1/council'+projectQuery+'&missionId='+encodeURIComponent(a.missionId)+'&limit='+encodeURIComponent(a.limit??100));` |
| `submit_council_opinion` | 146 | `return api('/api/v1/council/'+encodeURIComponent(requestId)+'/opinion'+projectQuery,input);` |
| `propose_engineering_tool_use` | 150 | `return api('/api/v1/tool-forge/use' + projectQuery, a);` |
| `read_engineering_tool_use` | 151 | `return api('/api/v1/tool-forge/use' + projectQuery + '&useId=' + encodeURIComponent(a.useId));` |
| `list_engineering_tool_reuse` | 152 | `return api('/api/v1/tool-forge/reuse' + projectQuery + '&toolId=' + encodeURIComponent(a.toolId) + '&version=' + encodeURIComponent(a.version) + '&packageHash=' + encodeURIComponent(a.packageHash));` |
| `read_adopted_global_summary` | 153 | `return api('/api/v1/global-guild/summary' + projectQuery + '&globalId=' + encodeURIComponent(a.globalId) + '&version=' + encodeURIComponent(a.version));` |
| `list_engineering_tools` | 154 | `return api('/api/v1/tool-forge' + projectQuery);` |
| `stage_engineering_tool` | 155 | `return api('/api/v1/tool-forge' + projectQuery, a);` |
| `read_engineering_tool` | 156 | `return api('/api/v1/tool-forge/version' + projectQuery + '&toolId=' + encodeURIComponent(a.toolId) + '&version=' + encodeURIComponent(a.version));` |
| `list_research` | 157 | `return api('/api/v1/research' + projectQuery);` |
| `request_research` | 158 | `return api('/api/v1/research' + projectQuery, a);` |
| `read_research` | 159 | `return api('/api/v1/research/' + encodeURIComponent(a.researchId) + projectQuery);` |
| `get_creator_codex` | 160 | `return api('/api/v1/codex' + projectQuery);` |
| `list_learning` | 161 | `return api('/api/v1/learning' + projectQuery + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : '') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : ''));` |
| `classify_learning` | 162 | `return api('/api/v1/learning/classify' + projectQuery + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : '') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : ''));` |
| `capture_learning_proposal` | 163 | `return api('/api/v1/learning/curation' + projectQuery, a);` |
| `list_learning_curation` | 164 | `return api('/api/v1/learning/curation' + projectQuery + '&limit=' + encodeURIComponent(a.limit ?? 50) + '&offset=' + encodeURIComponent(a.offset ?? 0) + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : '') + (a.targetKind ? '&targetKind=' + encodeURIComponent(a.targetKind) : '') + (a.state ? '&state=' + encodeURIComponent(a.state) : ''));` |
| `get_entity_genealogy` | 165 | `return api('/api/v1/entity-history/genealogy' + projectQuery);` |
| `list_entity_history` | 166 | `return api('/api/v1/entity-history' + projectQuery);` |
| `read_entity_version` | 167 | `return api('/api/v1/entity-history/version' + projectQuery + '&entityId=' + encodeURIComponent(a.entityId) + '&version=' + encodeURIComponent(a.version));` |
| `inspect_unity_assets` | 168 | `return api('/api/v1/unity/inspect' + projectQuery, a);` |
| `analyze_impact` | 169 | `return api('/api/v1/oracle' + projectQuery, a);` |
| `build_context_pack` | 170 | `return api('/api/v1/context-pack' + projectQuery, a);` |
| `verify_context_pack` | 171 | `return api('/api/v1/context-pack/verify' + projectQuery, a);` |
| `list_missions` | 172 | `return api('/api/v1/missions' + projectQuery + (a.cursor ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : ''));` |
| `create_mission` | 173 | `return api('/api/v1/missions' + projectQuery, { objective: a.objective, scope: a.scope }, a.idempotencyKey);` |
| `read_mission` | 174 | `return api(missionPath(a.missionId) + projectQuery);` |
| `request_task_authority_intent` | 175 | `return api('/api/v1/human-intents'+projectQuery,{operationKind:'task.authorize',...a});` |
| `get_current_task_intent` | 176 | `return api('/api/v1/human-intents'+projectQuery+'&missionId='+encodeURIComponent(a.missionId)+'&taskId='+encodeURIComponent(a.taskId));` |
| `get_human_intent` | 177 | `return api('/api/v1/human-intents'+projectQuery+'&intentId='+encodeURIComponent(a.intentId));` |
| `resume_mission` | 178 | `return api(missionPath(a.missionId) + '/resume' + projectQuery);` |
| `list_mission_results` | 179 | `return api(missionPath(a.missionId) + '/results' + projectQuery);` |
| `get_companion_capabilities` | 180 | `const status = await api('/api/status'); return {` |
| `open_mission_question` | 191 | `return api('/api/v1/questions' + projectQuery, a.question, a.idempotencyKey);` |
| `list_mission_answers` | 192 | `return api('/api/v1/questions' + projectQuery + '&missionId=' + encodeURIComponent(a.missionId) + (a.cursor ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : ''));` |
| `acknowledge_mission_answer` | 193 | `return api('/api/v1/questions/' + encodeURIComponent(questionId) + '/ack' + projectQuery, body, idempotencyKey);` |
| `revise_mission_plan` | 197 | `return missionWrite('plans');` |
| `record_mission_strategy` | 198 | `return missionWrite('strategy');` |
| `list_mission_strategy` | 199 | `return api(missionPath(a.missionId) + '/strategy' + projectQuery + '&cursor=' + encodeURIComponent(a.cursor ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 50));` |
| `bind_mission_session` | 200 | `return missionWrite('bindings');` |
| `branch_mission` | 201 | `return missionWrite('branches');` |
| `transition_mission` | 202 | `return missionWrite('transitions');` |
| `check_mission_criterion` | 203 | `return missionWrite('criteria');` |
| `inspect_workspace` | 204 | `return api('/api/v1/operations' + projectQuery, { kind: 'workspace.inspect', input: { paths: a.paths } }, a.idempotencyKey);` |
| `get_operation` | 205 | `return api('/api/v1/operations/' + encodeURIComponent(a.operationId) + projectQuery);` |
| `cancel_operation` | 206 | `return api('/api/v1/operations/' + encodeURIComponent(a.operationId) + '/cancel' + projectQuery, { expectedRevision: a.expectedRevision });` |
| `get_catalog` | 207 | `const value = await api('/api/catalog' + projectQuery); return diagnostic ? { connected: true, scope: 'diagnostic_only', catalogAccessible: true, hostDiscovery: 'not_tested' } : value;` |
| `start_run` | 211 | `return emit('run.started', a, { title: a.title });` |
| `finish_run` | 212 | `if (!['finished', 'failed'].includes(a.status)) throw Error('Invalid status'); return emit('run.' + a.status, a, { summary: a.summary });` |
| `get_mission` | 216 | `return snapshot();` |
| `register_plan` | 217 | `return emit('plan.registered', a, a.plan);` |
| `report_checkpoint` | 218 | `return emit('checkpoint.reported', a, a.checkpoint, a.evidenceRefs);` |
| `report_incident` | 219 | `return api('/api/incidents/report' + projectQuery, a);` |
| `propose_candidate` | 220 | `return emit('candidate.proposed', a, a.candidate);` |
| `prepare_candidate` | 221 | `return api('/api/academy/prepare' + projectQuery, a.spec);` |
| `get_candidate_diff` | 222 | `return api('/api/academy/diff' + projectQuery + '&candidateId=' + encodeURIComponent(a.candidateId) + (a.version !== undefined ? '&version=' + a.version : ''));` |
| `record_review` | 223 | `return emit('candidate.reviewed', a, { ...a.review, reviewer: a.agentDefinitionId }, a.evidenceRefs);` |
| `record_candidate_trial` | 224 | `return emit('candidate.trialed', a, a.candidate, a.evidenceRefs);` |
| `record_candidate_install` | 225 | `throw new McpValidationError({ code: 'POLICY_DENIED', tool: n, field: '$', message: 'candidate.installed cannot be claimed by an agent; use the local user Academy install action (/api/academy/install)', hint: 'Ask the local user to install the approved candidate via /api/academy/install or the Academy UI.' });` |
| `record_decree` | 226 | `return emit('decree.changed', a, a.decree);` |
| `list_answers` | 227 | `return s.questions.filter(q => q.sessionId === a.sessionId && q.runId === a.runId && q.state === 'awaiting_delivery' && s.runs.some(r => r.sessionId === q.sessionId && r.id === q.runId && r.plan?.version === q.planVersion && !['failed', 'reported_finished'].includes(r.state)));` |
| `acknowledge_answer` | 231 | `return emit('question.acknowledged', a, a.question);` |
| `list_open_questions` | 232 | `return (await snapshot()).questions.filter(q => ['open', 'deferred'].includes(q.state));` |
| `list_pending_by_run` | 233 | `return {` |
| `open_question` | 240 | `return emit('question.opened', a, a.question);` |
| `list_help_requests` | 241 | `return (s.helpRequests ?? []).filter(h => !a.state \|\| h.state === a.state);` |
| `request_help` | 245 | `return emit('help.requested', a, a.help);` |
| `record_opinion` | 246 | `return emit('help.opinion_recorded', a, a.opinion, a.evidenceRefs ?? []);` |
| `record_resolution` | 247 | `return emit('help.resolved', a, a.resolution, a.evidenceRefs ?? []);` |
| `buscar_conhecimento` | 248 | `return api('/api/knowledge/search' + projectQuery, a);` |
| `ler_conhecimento` | 249 | `return api('/api/knowledge/read' + projectQuery + '&id=' + encodeURIComponent(a.id) + (a.version ? '&version=' + encodeURIComponent(a.version) : '') + (a.section ? '&section=' + encodeURIComponent(a.section) : '') + (a.maxBytes ? '&maxBytes=' + a.maxBytes : ''));` |
| `get_system_context` | 250 | `return api('/api/knowledge/context' + projectQuery, a);` |
| `search_incidents` | 251 | `return api('/api/incidents/search' + projectQuery + '&q=' + encodeURIComponent(a.query ?? '') + (a.status ? '&status=' + encodeURIComponent(a.status) : '') + (a.dossier ? '&dossier=' + encodeURIComponent(a.dossier) : ''));` |
| `sugerir_verificadores` | 252 | `return api('/api/checkers/suggest' + projectQuery, a);` |
| `listar_resumos_desatualizados` | 253 | `return stale(config.root, a.base);` |
| `registrar_revisao_sistema` | 254 | `return api('/api/dossiers/review' + projectQuery, a);` |
| `executar_verificador` | 255 | `return api('/api/checkers/run' + projectQuery, a);` |
| `record_delegation` | 256 | `if (!d.reason \|\| !d.goal \|\| !d.acceptance \|\| !Array.isArray(d.paths)) throw Error('Delegation contract required'); return emit('delegation.recorded', a, d);` |
| `suggest_specialist` | 261 | `return api('/api/delegations/suggest' + projectQuery, a);` |
| `list_delegations` | 262 | `return api('/api/delegations' + projectQuery + (a.state ? '&state=' + encodeURIComponent(a.state) : '') + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : ''));` |
| `reserve_task` | 263 | `return api('/api/delegations/reserve' + projectQuery, a.contract);` |
| `prepare_delegation_handoff` | 264 | `return api('/api/v1/delegation-handoff'+projectQuery,a);` |
| `renew_task_lease` | 265 | `return api('/api/delegations/renew' + projectQuery, a);` |
| `release_task` | 266 | `return api('/api/delegations/release' + projectQuery, a);` |
| `record_task_result` | 267 | `return api('/api/delegations/result' + projectQuery, { delegationId: a.delegationId, ...a.result });` |
| `get_metrics` | 268 | `return api('/api/metrics' + projectQuery + (a.optIn === false ? '&optIn=false' : ''));` |
| `record_outcome` | 269 | `return api('/api/metrics/outcome' + projectQuery, a);` |
| `discover_project` | 270 | `return api('/api/foundation/discover' + projectQuery, a);` |
| `propose_foundation` | 271 | `return api('/api/foundation/propose' + projectQuery, a);` |
| `revise_foundation_proposal` | 272 | `return api('/api/foundation/revise' + projectQuery, a);` |
| `get_foundation_status` | 273 | `const value = await api('/api/foundation/status' + projectQuery + viewSuffix); return diagnostic ? { connected: true, scope: 'diagnostic_only', foundationEndpointAccessible: true, hostDiscovery: 'not_tested' } : value;` |
| `get_arcane_world_layout` | 278 | `return api('/api/world/layout' + projectQuery);` |
| `get_foundation_preview` | 279 | `return api('/api/foundation/preview' + projectQuery);` |
| `read_foundation_preview_artifact` | 280 | `return api('/api/foundation/preview/artifact' + projectQuery + '&path=' + encodeURIComponent(a.path) + '&expectedProposalHash=' + encodeURIComponent(a.expectedProposalHash) + '&expectedPreviewHash=' + encodeURIComponent(a.expectedPreviewHash) + '&offset=' + encodeURIComponent(a.offset ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 12000));` |
| `get_foundation_quality` | 281 | `return api('/api/foundation/quality' + projectQuery + (a.full === true ? '&full=true' : '&compact=true') + (a.recompute === true ? '&recompute=true' : '') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : ''));` |
| `read_regeneration_learning` | 282 | `return api('/api/foundation/regenerate/learning' + projectQuery + '&path=' + encodeURIComponent(a.path) + '&offset=' + encodeURIComponent(a.offset ?? 0));` |
| `review_regeneration_learning` | 283 | `return api('/api/foundation/regenerate/review-learning' + projectQuery, a);` |
| `list_learning_events` | 284 | `return api('/api/foundation/learning-events' + projectQuery + '&cursor=' + encodeURIComponent(a.cursor ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 20));` |
| `read_previous_foundation_review` | 285 | `return api('/api/foundation/previous-review' + projectQuery + '&offset=' + encodeURIComponent(a.offset ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 20));` |
| `reconcile_previous_foundation_review` | 286 | `return api('/api/foundation/previous-review' + projectQuery, a);` |
| `list_learning_archives` | 287 | `return api('/api/foundation/learning-archives' + projectQuery);` |
| `read_learning_archive` | 288 | `return api('/api/foundation/learning-archive' + projectQuery + '&archiveId=' + encodeURIComponent(a.archiveId) + '&path=' + encodeURIComponent(a.path) + '&offset=' + encodeURIComponent(a.offset ?? 0));` |
| `get_regeneration_plan` | 289 | `return api('/api/foundation/regenerate/plan' + projectQuery + (a.full === true ? '' : '&compact=true') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : ''));` |
| `plan_foundation_regeneration` | 290 | `return api('/api/foundation/regenerate/plan' + projectQuery, a);` |
| `record_entity_usage` | 291 | `return emit('entity.used', a, { entityId: a.entityId, entityVersion: a.entityVersion ?? 1, entityHash: a.entityHash, executionMode: a.executionMode ?? 'skill_reference_only', entityKind: a.entityKind ?? 'skill', summary: a.summary ?? '' });` |
| `get_architecture_map` | 292 | `return api('/api/foundation/architecture-map' + projectQuery);` |
| `run_reconnaissance` | 293 | `return api('/api/foundation/reconnaissance' + projectQuery, a);` |
| `simulate_foundation_routing` | 294 | `return api('/api/foundation/simulate-routing' + projectQuery, a ?? {});` |
| `recover_foundation_session` | 295 | `return api('/api/foundation/recover-session' + projectQuery, a ?? {});` |
| `list_foundation_risks` | 296 | `return api('/api/foundation/risks' + projectQuery + (a.report === true ? '&report=true' : '') + (a.state ? '&state=' + encodeURIComponent(a.state) : '') + (a.severity ? '&severity=' + encodeURIComponent(a.severity) : '') + '&limit=' + encodeURIComponent(a.limit ?? 50) + '&offset=' + encodeURIComponent(a.offset ?? 0));` |
| `record_foundation_risk` | 297 | `return api('/api/foundation/risks' + projectQuery, a ?? {});` |
| `get_project_activation` | 298 | `return api('/api/activation/status' + projectQuery);` |
| `request_project_consent` | 299 | `return api('/api/activation/request' + projectQuery, a ?? {});` |
| `propose_incremental_evolution` | 300 | `return api('/api/foundation/evolution/propose' + projectQuery, a ?? {});` |
| `list_incremental_evolutions` | 301 | `return api('/api/foundation/evolution/list' + projectQuery + (a.state ? '&state=' + encodeURIComponent(a.state) : '') + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : '') + '&limit=' + encodeURIComponent(a.limit ?? 50) + '&offset=' + encodeURIComponent(a.offset ?? 0)); return { call, diagnosticOnly, assertDiagnosticLifetime, base, diagnosti` |

## Shared authority

- `case 'get_companion_capabilities':return {mode:'shared_coordination',projectUuid:r.project_uuid,deviceId:r.device_id,permission:r.permission,hostDiscovery:'not_tested',remoteExecution:false,offlineWrites:false};`
- `case 'get_foundation_status':return foundationFor(r.project_id);`
- `case 'list_missions':return missions.list(ctx,page);`
- `case 'read_mission':return missions.read(ctx,a.missionId);`
- `case 'resume_mission':{const v=missions.resume(readCtx,a.missionId);return {...v,authorityBaseline:v.liveBaseline,liveBaseline:null,baselineChanged:true,remoteExecution:false,limitations:[...v.limitations,'Authority workspace is not the device clone; remote execution and ownership remain blocked.']};}`
- `case 'list_mission_results':return {items:missions.results(ctx,a.missionId)};`
- `case 'list_mission_answers':return missions.questions(ctx,a.missionId,page);`
- `case 'list_learning':return learning.list(readCtx,{...page,...(a.missionId?{missionId:a.missionId}:{})});`
- `case 'classify_learning':return learning.classify(readCtx,{...page,...(a.missionId?{missionId:a.missionId}:{})});`
- `case 'create_mission':return missions.create(ctx,input,idempotencyKey);`
- `case 'revise_mission_plan':return missions.revise(ctx,missionId,input,idempotencyKey);`
- `case 'bind_mission_session':return missions.bind(ctx,missionId,input,idempotencyKey);`
- `case 'open_mission_question':return missions.openQuestion(ctx,a.question,idempotencyKey);`
- `case 'acknowledge_mission_answer':return missions.acknowledgeQuestion(ctx,questionId,input,idempotencyKey);`

## Limite da evidência

O inventário enumera rotas, comandos, fronteiras e famílias. Não é prova formal de ausência de vulnerabilidades, nem certificação de execução real. Testes de segurança e integração, revisão de serviços legados que evoluem em N3–N6 e prova de isolamento do SO/host integram a homologação N7. O mesmo usuário Windows que possui acesso arbitrário ao filesystem não é isolado pelo broker. A matriz não dá ao agente permissão de ler credenciais.
