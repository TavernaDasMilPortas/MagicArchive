// Bounded read-only view: no credentials, arbitrary source bodies or inferred execution.
const text=(v,max=300)=>typeof v==='string'?v.slice(0,max):null;
const list=v=>Array.isArray(v)?v:Array.isArray(v?.items)?v.items:Array.isArray(v?.results)?v.results:[];
const row=(kind,id,title,state,detail,missionId=null,taskId=null,priority=3)=>({kind,id:text(id,128),title:text(title)||text(id,128)||'Registro sem título',state:text(state,60),detail:text(detail,500),missionId:text(missionId,128),taskId:text(taskId,128),priority});
function safe(fn,project){try{return {available:true,...project(fn())}}catch{return {available:false,items:[],truncated:false,reason:'source_unavailable'}}}
const page=(v,map,limit=40)=>({items:list(v).slice(0,limit).map(map).filter(x=>x.id),truncated:Boolean(v?.nextCursor||v?.nextOffset||v?.hasMore||list(v).length>limit),nextCursor:v?.nextCursor??null});
const terminal=new Set(['archived','validated','cancelled','rejected','resolved','acknowledged','closed','applied','approved']);
export function buildArcaneDesk(ctx,sources,{cursor=null,query=''}={}){
 const missions=safe(()=>sources.missions(cursor),v=>page(v,m=>row('mission',m.missionId,m.objective,m.state,'Plano v'+(m.planVersion??'—'),m.missionId),25));
 const active=missions.items.find(m=>!terminal.has(m.state));
 const focus=active?safe(()=>sources.resume(active.id),v=>({missionId:active.id,baselineChanged:v.baselineChanged===true,planVersion:v.mission?.planVersion??null,nextAction:text(v.diagnostics?.closureGates?.nextAction,400),blockedTaskIds:(v.blockingTaskIds??[]).slice(0,60),authorityBlockedTaskIds:(v.authorityBlockedTaskIds??[]).slice(0,60),acceptedTaskIds:(v.acceptedTaskIds??[]).slice(0,60),taskCount:Array.isArray(v.mission?.plan?.tasks)?v.mission.plan.tasks.length:null,questions:page(v.questions,q=>row('question',q.questionId,q.question??q.context,q.stale?'stale':q.expired?'expired':q.state,q.blocking?'Bloqueante':'Consultiva',active.id,q.taskId,q.blocking?0:2),30),intents:(v.humanIntents??[]).filter(x=>x.state==='pending').slice(0,30).map(x=>row('intent',x.intentId,'Autorização de tarefa '+x.taskId,x.state,'Decisão humana pelo canal local',active.id,x.taskId,1))})):null;
 const council=safe(sources.council,v=>page(v,q=>row('council',q.requestId,q.title??q.question??q.problem,q.state,q.blocking?'Bloqueante':'Consulta registrada',q.missionId,q.taskId,q.blocking?0:2),30));
 const learning=safe(sources.learning,v=>page(v,m=>row('learning',m.proposalId,m.proposal?.title??m.title,m.state,m.proposal?.destination??m.targetKind,m.source?.missionId??m.missionId),30));
 const guild=safe(sources.catalog,v=>page(v.agents??[],a=>row('entity',a.id,a.title,a.state??a.availability,a.role),60));
 const tools=safe(sources.tools,v=>page(v,m=>row('tool',m.toolId,m.title??m.toolId,m.state,'Versão '+(m.version??'—')),30));
 const foundation=safe(sources.foundation,v=>({stage:text(v.stage,60),proposalHash:text(v.session?.proposal?.proposalHash,64),proposalVersion:v.session?.proposal?.proposalVersion??null,eligible:v.session?.qualityReport?.foundationSummary?.eligibleForApproval===true,materialized:Boolean(v.session?.materialization),approval:Boolean(v.session?.approval)}));
 const unity=safe(sources.unity,v=>({status:text(v.status??v.state,60),detail:'Capacidades registradas; execução no Editor não inferida'}));
 const guardians=safe(sources.guardians,v=>page(v,g=>row('guardian',g.id??g.checkerId,g.title??g.name??g.id,null,g.description),30));
 const attention=new Map();function add(x){if(x?.id)attention.set(x.kind+':'+x.id,x)}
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
 for(const m of missions.items)if(['blocked','awaiting_creator','review','implemented'].includes(m.state))add({...m,priority:m.state==='blocked'?0:2});
 for(const q of learning.items)if(!terminal.has(q.state))add(q);
 const inbox=[...attention.values()].sort((a,b)=>a.priority-b.priority||a.id.localeCompare(b.id));
 const knowledge=query?safe(()=>sources.knowledge(query),v=>page(v,k=>row('knowledge',k.id??k.path,k.title??k.path,k.status,k.relativePath??k.path),20)):null;
 const all=[...missions.items,...guild.items,...council.items,...learning.items,...tools.items,...guardians.items,...inbox,...(knowledge?.items??[])];
 const norm=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 const matches=new Map();if(query)for(const x of all)if(x.kind==='knowledge'||norm([x.title,x.id,x.detail,x.kind].join(' ')).includes(norm(query)))matches.set(x.kind+':'+x.id,x);
 return {contractVersion:1,projectId:ctx.projectId,availability:'available',generatedAt:new Date().toISOString(),scope:'read_only',missions,focus,council,learning,guild,tools,foundation,unity,guardians,attention:{available:true,items:inbox.slice(0,80),truncated:inbox.length>80||missions.truncated||attentionTruncated||council.truncated||learning.truncated,partial:!missions.available||!council.available||!learning.available||!foundation.available||Boolean(focus&&!focus.available)||attentionPartial,scope:'current_mission_page'},search:query?{query,items:[...matches.values()].slice(0,60),truncated:matches.size>60||missions.truncated||guild.truncated||council.truncated||learning.truncated||Boolean(knowledge?.truncated),knowledgeAvailable:knowledge?.available===true}:null,limitations:['Atenção e busca abrangem todas as missões da página consultada, não todo o acervo.','Relatos e definições não comprovam instâncias de execução.']};
}
