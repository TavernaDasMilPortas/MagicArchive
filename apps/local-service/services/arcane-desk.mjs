// Bounded read-only view: no credentials, arbitrary source bodies or inferred execution.
const text=(v,max=300)=>typeof v==='string'?v.slice(0,max):null;
const list=v=>Array.isArray(v)?v:Array.isArray(v?.items)?v.items:Array.isArray(v?.results)?v.results:[];
const row=(kind,id,title,state,detail,missionId=null,taskId=null,priority=3)=>({kind,id:text(id,128),title:text(title)||text(id,128)||'Registro sem título',state:text(state,60),detail:text(detail,500),missionId:text(missionId,128),taskId:text(taskId,128),priority});
function safe(fn,project){try{return {available:true,...project(fn())}}catch{return {available:false,items:[],truncated:false,reason:'source_unavailable'}}}
const page=(v,map,limit=40)=>({items:list(v).slice(0,limit).map(map).filter(x=>x.id),truncated:Boolean(v?.truncated||v?.nextCursor||v?.nextOffset||v?.hasMore||list(v).length>limit),nextCursor:v?.nextCursor??null});
// Explicit allowlist for native Guild and Council dossiers. Do not forward raw
// catalog entries, prompt bodies, tokens, filesystem roots or opinion payloads.
const facts=(pairs)=>pairs.map(([label,value])=>({label,value:text(value,500)})).filter(x=>x.value);
const strings=v=>Array.isArray(v)?v.filter(x=>typeof x==='string').slice(0,12).map(x=>x.slice(0,160)).join(' · '):null;
const version=v=>typeof v==='string'||Number.isSafeInteger(v)?String(v):null;
function mageRow(a){
 const d=a.definition??{},p=a.projection??{};
 return {...row('entity',a.id,a.title??a.name,a.lifecycleState??a.state??a.availability,a.role),
  ...(a.sync?{sync:a.sync}:{}),
  decisionAction:(a.sync?['from_skill','outdated','missing'].includes(a.sync):d.scope==='local'&&d.artifactKind==='agent_definition'&&d.executableMage===true&&(a.state??'active')==='active'&&a.routingEligible!==false)?{operationKind:'mage.projection.install',targetRevision:1}:null,
  facts:facts([['Tipo',d.artifactKind??a.entityKind],['Versão',version(d.version??a.version)],['Ciclo',d.lifecycleKind],['Escopo',d.scope],['Papel',d.role??a.role],['Competências',strings(d.competencies??a.competencies)],['Ownership',strings(d.ownershipPaths??a.paths)],['Permissões declaradas',strings(d.permissions)],['Projeção',p.hostSurface],['Descoberta do host',p.hostDiscoveryStatus??'not_tested'],['Execução','Não comprovada por uma definição ou projeção']])};
}
function temporaryRow(a){
 return {...row('entity',a.temporaryId,a.temporaryId,a.effectiveState??a.state,a.role,a.missionId,null,a.state==='ascension_proposed'?1:3),
 decisionAction:Number.isSafeInteger(a.revision)&&['ascension_proposed','ascension_approved','promoted_to_permanent'].includes(a.state)?{operationKind:a.state==='ascension_proposed'?'mage.ascension.approve':a.state==='ascension_approved'?'mage.ascension.activate':'mage.ascension.rollback',targetRevision:a.revision}:null,
 facts:facts([['Tipo','Temporário'],['Revisão',version(a.revision)],['Papel',a.role],['Competências',strings(a.competencies)],['Ownership',strings(a.paths)],['Origem',a.genealogy?.originMissionId],['Definição ancestral',a.genealogy?.parentDefinitionId],['Expiração',a.budget?.expiresAt],['Reservas',Number.isSafeInteger(a.budget?.usedRuns)&&Number.isSafeInteger(a.budget?.maxRuns)?a.budget.usedRuns+'/'+a.budget.maxRuns:null],['Ascensão proposta',a.ascensionProposal?.targetPermanentId],['Execução','Reserva cooperativa não comprova execução nativa']])};
}
function projectionRow(p){
 return {...row('entity',p.materializationId,'Projeção · '+p.definitionId,p.state,'Custom Agent: descoberta não comprovada',null,null,p.state==='recovery_required'?1:3),
 decisionAction:['materialized','materialization_intent','recovery_required','rollback_intent'].includes(p.state)?{operationKind:'mage.projection.rollback',targetRevision:1}:null,
 facts:facts([['Definição',p.definitionId],['Versão',version(p.version)],['Superfície',p.hostProjectionSurface],['Descoberta',p.hostDiscoveryStatus],['Arquivos',strings((p.files??[]).map(f=>f.path))],['Execução','Não comprovada pela projeção']])};
}
function nativeCandidateRow(d){return {...row('entity',d.delegationId,'Reservado · '+d.specialistId,'native_request_available','O Core verifica arquivos exatos, lease e autorização na solicitação',d.missionId,d.taskId,3),decisionAction:{operationKind:'native.run',targetRevision:d.revision}};}
function nativeRow(n){
 return {...row('entity',n.dispatchId,'Execução · '+n.specialistId,n.state,'CLI isolada; resultado não equivale a aceite',n.missionId,n.taskId,n.state==='recovery_required'?0:2),
 decisionAction:['dispatch_intent','running','cancel_intent'].includes(n.state)?{operationKind:'native.cancel',targetRevision:1}:n.state==='recovery_required'?{operationKind:'native.reconcile',targetRevision:1}:null,
 facts:facts([['Instância',n.instanceId],['Modo',n.executionMode],['Versão do plano',version(n.binding?.planVersion)],['Host',n.hostExecutionVerified?'Processo CLI observado':'Não comprovado'],['Sessão externa',n.receipt?.externalRunRef],['Resultado',n.receipt?.response],['Escrita','Não autorizada']])};
}
function councilRow(q){
 return {...row('council',q.requestId,q.title??q.question??q.problem,q.state,q.blocking?'Bloqueante':'Consulta registrada',q.missionId,q.taskId,q.blocking?0:2),
 decisionAction:['open','opinions_recorded','blocked_insufficient_evidence'].includes(q.state)&&Number.isSafeInteger(q.revision)?{operationKind:'council.resolve',targetRevision:q.revision}:null,
 reviewAction:q.requesterPrincipalId===('agent:'+q.projectId)&&['open','opinions_recorded','blocked_insufficient_evidence'].includes(q.state)&&Number.isSafeInteger(q.revision)?{operationKind:'council.review.attest',targetRevision:q.revision}:null,
 facts:facts([['Nível',q.tier],['Revisão',version(q.revision)],['Plano',version(q.planVersion)],['Prazo',q.deadlineAt],['Pareceres',Array.isArray(q.opinions)?String(q.opinions.length):null],['Divergências',Array.isArray(q.divergences)?String(q.divergences.length):null],['Evidências referenciadas',strings(q.evidenceRefs)],['Pareceres humanos atestados',Array.isArray(q.opinions)?String(q.opinions.filter(o=>o.humanReviewAttested===true).length):null],['Independência','Identidade declarada não comprova revisor independente'],['Decisão',q.resolution?.decision]])};
}
const terminal=new Set(['incorporated','redundant','obsolete','superseded','expired','declined','dismissed','installed','activated','archived','validated','cancelled','rejected','resolved','acknowledged','closed','applied','approved']);
export function buildArcaneDesk(ctx,sources,{cursor=null,query=''}={}){
 const missions=safe(()=>sources.missions(cursor),v=>page(v,m=>row('mission',m.missionId,m.objective,m.state,'Plano v'+(m.planVersion??'—'),m.missionId),25));
 const active=missions.items.find(m=>!terminal.has(m.state));
 const focus=active?safe(()=>sources.resume(active.id),v=>({missionId:active.id,baselineChanged:v.baselineChanged===true,planVersion:v.mission?.planVersion??null,nextAction:text(v.diagnostics?.closureGates?.nextAction,400),blockedTaskIds:(v.blockingTaskIds??[]).slice(0,60),authorityBlockedTaskIds:(v.authorityBlockedTaskIds??[]).slice(0,60),acceptedTaskIds:(v.acceptedTaskIds??[]).slice(0,60),taskCount:Array.isArray(v.mission?.plan?.tasks)?v.mission.plan.tasks.length:null,questions:page(v.questions,q=>row('question',q.questionId,q.question??q.context,q.stale?'stale':q.expired?'expired':q.state,q.blocking?'Bloqueante':'Consultiva',active.id,q.taskId,q.blocking?0:2),30),intents:(v.humanIntents??[]).filter(x=>x.state==='pending').slice(0,30).map(x=>row('intent',x.intentId,'Autorização de tarefa '+x.taskId,x.state,'Decisão humana pelo canal local',active.id,x.taskId,1))})):null;
 const council=safe(sources.council,v=>page(v,councilRow,30));
 const learning=safe(sources.learning,v=>page(v,m=>row('learning',m.proposalId,m.proposal?.title??m.title,m.state,m.proposal?.destination??m.targetKind,m.source?.missionId??m.missionId),30));
 const guild=safe(sources.catalog,v=>page(v.agents??[],mageRow,60));
 const temporary=sources.temporaryMages?safe(sources.temporaryMages,v=>page(v,temporaryRow,30)):null;
 if(temporary){
   const seen=new Set(guild.items.map(x=>x.id));
   const additional=temporary.items.filter(x=>!seen.has(x.id));
   guild.items.push(...additional);
   guild.truncated||=temporary.truncated;
   if(!temporary.available){guild.partial=true;guild.reason='temporary_source_unavailable';}
 }
 const projections=sources.projections?safe(sources.projections,v=>page(v,projectionRow,30)):null;
 if(projections){guild.items.push(...projections.items);guild.truncated||=projections.truncated;if(!projections.available){guild.partial=true;guild.reason='projection_source_unavailable';}}
 const nativeRuns=sources.nativeRuns?safe(sources.nativeRuns,v=>({...page(v,nativeRow,30),candidates:(v.candidates??[]).slice(0,12).map(nativeCandidateRow)})):null;
 if(nativeRuns){guild.items.push(...nativeRuns.items,...(nativeRuns.candidates??[]));guild.truncated||=nativeRuns.truncated;if(!nativeRuns.available){guild.partial=true;guild.reason='native_execution_source_unavailable';}}
 const tools=safe(sources.tools,v=>page(v,m=>row('tool',m.toolId,m.title??m.toolId,m.state,'Versão '+(m.version??'—')),30));
 const foundation=safe(sources.foundation,v=>({stage:text(v.stage,60),proposalHash:text(v.session?.proposal?.proposalHash,64),proposalVersion:v.session?.proposal?.proposalVersion??null,eligible:v.session?.qualityReport?.foundationSummary?.eligibleForApproval===true,materialized:Boolean(v.session?.materialization),approval:Boolean(v.session?.approval)}));
 const unity=safe(sources.unity,v=>({status:text(v.status??v.state,60),detail:'Capacidades registradas; execução no Editor não inferida'}));
 const guardians=safe(sources.guardians,v=>page(v,g=>row('guardian',g.id??g.checkerId,g.title??g.name??g.id,null,g.description),30));
 const attention=new Map();function add(x){if(x?.id&&!terminal.has(x.state))attention.set(x.kind+':'+x.id,x)}
 if(foundation.available&&foundation.eligible&&!foundation.approval)add(row('foundation',foundation.proposalHash,'Revisar proposta da Fundação','pending','Aprovação local necessária',null,null,1));
 let attentionPartial=false,attentionTruncated=false;
 for(const m of missions.items.filter(x=>!terminal.has(x.state))){
  const result=safe(()=>sources.missionAttention(m.id),v=>({questions:page(v.questions,q=>row('question',q.questionId,q.question??q.context,q.stale?'stale':q.expired?'expired':q.state,q.blocking?'Bloqueante':'Consultiva',m.id,q.taskId,q.blocking?0:2),30),intents:page(v.intents,x=>row('intent',x.intentId,'Autorização de tarefa '+x.taskId,x.state,'Decisão humana pelo canal local',m.id,x.taskId,1),30),truncated:v.intents?.truncated===true}));
  if(!result.available){attentionPartial=true;continue;}
  attentionTruncated||=result.truncated||result.questions.truncated||result.intents.truncated;
  for(const q of result.questions.items)if(!terminal.has(q.state))add(q);
  for(const q of result.intents.items)add(q);
 }
 for(const q of council.items)if(!terminal.has(q.state))add(q);
 for(const m of missions.items)if(['blocked','suspended','awaiting_creator','review','implemented','validated'].includes(m.state))add({...m,priority:['blocked','suspended'].includes(m.state)?0:2,detail:m.state==='validated'?'Homologada; arquivo é decisão separada':m.detail});
 for(const q of learning.items)if(!terminal.has(q.state))add(q);
 for(const q of temporary?.items??[])if(['ascension_proposed','ascension_approved'].includes(q.state))add(q);
 for(const q of nativeRuns?.items??[])if(['dispatch_intent','running','cancel_intent','recovery_required'].includes(q.state))add(q);
 for(const q of projections?.items??[])if(['materialization_intent','rollback_intent','recovery_required'].includes(q.state))add(q);
 const domainIntents=sources.domainIntents?safe(sources.domainIntents,v=>page(v,i=>({...row('intent',i.intentId,'Decisão: '+i.preview.operationKind,i.state,'Confirmação gráfica local',i.preview.missionId,null,1),domainIntent:true}),20)):null;
 for(const i of domainIntents?.items??[])add(i);
 const learningAttention=sources.learningAttention?safe(sources.learningAttention,v=>page(v,i=>({...row(i.kind,i.id,i.title,i.state,i.detail,null,null,i.priority),...(i.kind==='intent'?{domainIntent:true}:{})}),80)):null;
 for(const i of learningAttention?.items??[])add(i);
 attentionPartial||=Boolean(learningAttention&&!learningAttention.available);attentionTruncated||=Boolean(learningAttention?.truncated);
 const attentionOrder={question:0,council:1,intent:2,entity:3,foundation:4,learning:5,tool:6,mission:7};
 const inbox=[...attention.values()].sort((a,b)=>a.priority-b.priority||(attentionOrder[a.kind]??7)-(attentionOrder[b.kind]??7)||a.id.localeCompare(b.id));
 const knowledge=query?safe(()=>sources.knowledge(query),v=>page(v,k=>row('knowledge',k.id??k.path,k.title??k.path,k.status,k.relativePath??k.path),20)):null;
 const all=[...missions.items,...guild.items,...council.items,...learning.items,...tools.items,...guardians.items,...inbox,...(knowledge?.items??[])];
 const norm=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 const matches=new Map();if(query)for(const x of all)if(x.kind==='knowledge'||norm([x.title,x.id,x.detail,x.kind].join(' ')).includes(norm(query)))matches.set(x.kind+':'+x.id,x);
 return {contractVersion:1,...(sources.memory?{memory:safe(sources.memory,x=>x)}:{}),projectId:ctx.projectId,availability:'available',generatedAt:new Date().toISOString(),scope:'read_only',missions,focus,council,learning,guild,tools,foundation,unity,guardians,attention:{available:true,items:inbox.slice(0,80),truncated:inbox.length>80||missions.truncated||attentionTruncated||council.truncated||learning.truncated||Boolean(temporary?.truncated)||Boolean(domainIntents?.truncated)||Boolean(projections?.truncated)||Boolean(nativeRuns?.truncated),partial:!missions.available||!council.available||!learning.available||!foundation.available||Boolean(focus&&!focus.available)||attentionPartial||Boolean(temporary&&!temporary.available)||Boolean(domainIntents&&!domainIntents.available)||Boolean(projections&&!projections.available)||Boolean(nativeRuns&&!nativeRuns.available),scope:'current_mission_page'},search:query?{query,items:[...matches.values()].slice(0,60),truncated:matches.size>60||missions.truncated||guild.truncated||council.truncated||learning.truncated||Boolean(knowledge?.truncated),knowledgeAvailable:knowledge?.available===true}:null,limitations:['Atenção e busca abrangem todas as missões da página consultada, não todo o acervo.','Relatos e definições não comprovam instâncias de execução.']};
}
