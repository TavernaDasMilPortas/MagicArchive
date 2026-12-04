import {createHash,randomUUID} from 'node:crypto';
export const TYPES=new Set('session.started session.ended checkpoint.host_stopped run.started run.finished run.failed task.planned task.assigned task.blocked task.completed tool.started tool.finished tool.failed checkpoint.reported candidate.proposed candidate.reviewed candidate.activated candidate.retired decree.changed question.opened question.answered connection.lost connection.restored plan.registered incident.reported checker.completed delegation.recorded dossier.reviewed'.split(' '));
export const idPattern=/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
export function id(x,label='id'){if(typeof x!=='string'||!idPattern.test(x))throw Error('Invalid '+label);return x}
export function normalize(e,{demo=false}={}){
 if(!e||typeof e!=='object'||!TYPES.has(e.eventType))throw Error('Unknown event type');
 if(e.schemaVersion!==undefined&&e.schemaVersion!==1)throw Error('Unsupported schema');
 const source=e.source??'agent'; if(!['agent','hook','file','git','checker','demo','user'].includes(source)||(source==='demo')!==demo)throw Error('Invalid source for store');
 const now=new Date().toISOString();const occurredAt=e.occurredAt??now;if(typeof occurredAt!=='string'||!Number.isFinite(Date.parse(occurredAt)))throw Error('Invalid time');
 const payload=e.payload??{};if(typeof payload!=='object'||Array.isArray(payload)||JSON.stringify(payload).length>64000)throw Error('Invalid payload');
 const evidenceRefs=e.evidenceRefs??[];if(!Array.isArray(evidenceRefs)||evidenceRefs.length>30||evidenceRefs.some(x=>typeof x!=='string'||x.length>500))throw Error('Invalid evidence references');
 const out={schemaVersion:1,eventId:id(e.eventId??randomUUID()),eventType:e.eventType,projectId:id(e.projectId,'projectId'),sessionId:id(e.sessionId??'unattributed'),runId:id(e.runId??'unattributed'),agentDefinitionId:id(e.agentDefinitionId??'unattributed'),source,occurredAt,receivedAt:now,payload,evidenceRefs};
 for(const k of ['taskId','parentRunId'])if(e[k]!=null)out[k]=id(e[k],k);
 if(e.sequence!=null){if(!Number.isSafeInteger(e.sequence)||e.sequence<0)throw Error('Invalid sequence');out.sequence=e.sequence}
 if(out.eventType==='plan.registered')validatePlan(payload);
 if(out.eventType==='checkpoint.reported'){id(payload.milestoneId,'milestoneId');if(!Number.isInteger(payload.planVersion)||payload.planVersion<1||!['completed','reopened'].includes(payload.status)||!out.taskId||out.runId==='unattributed')throw Error('Invalid checkpoint');}
 for(const [prefix,key] of [['candidate.','candidateId'],['question.','questionId']])if(out.eventType.startsWith(prefix))id(payload[key],key);
 if(out.eventType==='incident.reported'||out.eventType==='decree.changed')id(payload.id);
 return out
}
export function validatePlan(p){if(!p||!Number.isInteger(p.version)||p.version<1||!Array.isArray(p.tasks)||!p.tasks.length||p.tasks.length>500)throw Error('Invalid plan');
 const ids=new Set();for(const t of p.tasks){id(t.id);if(ids.has(t.id))throw Error('Duplicate task');ids.add(t.id);if(!Number.isFinite(t.weight)||t.weight<=0||!Array.isArray(t.milestones)||!t.milestones.length)throw Error('Invalid weight/milestones');let sum=0;const seen=new Set();for(const m of t.milestones){id(m.id);if(seen.has(m.id)||!Number.isFinite(m.fraction)||m.fraction<=0)throw Error('Invalid milestone');seen.add(m.id);sum+=m.fraction}if(Math.abs(sum-1)>1e-7)throw Error('Fractions must sum to one')}
 for(const t of p.tasks){if(t.parentId&&!ids.has(t.parentId))throw Error('Missing parent');for(const d of t.dependsOn??[])if(!ids.has(d)||d===t.id)throw Error('Invalid dependency')}
 const byId=new Map(p.tasks.map(t=>[t.id,t]));for(const t of p.tasks){const visit=(k,stack)=>{if(stack.has(k))throw Error('Task cycle');const a=byId.get(k);const s=new Set([...stack,k]);for(const n of [a.parentId,...(a.dependsOn??[])].filter(Boolean))visit(n,s)};visit(t.id,new Set())}return p
}
export function progress(plan,events=[]){if(!plan)return {percent:null,coverage:null,leaves:[]};validatePlan(plan);
 const parents=new Set(plan.tasks.map(t=>t.parentId).filter(Boolean));const leaves=plan.tasks.filter(t=>!parents.has(t.id));let total=0,done=0,reported=0;
 const details=leaves.map(t=>{const states=new Map();for(const e of events){const p=e.payload??{};if(e.taskId===t.id&&p.planVersion===plan.version&&e.eventType==='checkpoint.reported'){const prior=states.get(p.milestoneId);const independent=x=>x&&(['checker','user'].includes(x.source)||(x.source==='demo'&&x.payload.demoValidated===true))&&x.evidenceRefs?.length;if(p.status==='reopened'||!independent(prior)||independent(e))states.set(p.milestoneId,e)}}
 let valid=0,claimed=0;for(const m of t.milestones){const e=states.get(m.id);if(e?.payload.status==='completed'){claimed+=m.fraction;if((['checker','user'].includes(e.source)||(e.source==='demo'&&e.payload.demoValidated===true))&&e.evidenceRefs?.length)valid+=m.fraction}}
 total+=t.weight;done+=t.weight*valid;reported+=t.weight*claimed;return {...t,validated:valid,reported:claimed}});return {percent:Math.round(100*done/total),coverage:Math.round(100*reported/total),leaves:details}}
export function project(events){const runs=Object.create(null),questions=Object.create(null),candidates=Object.create(null),decrees=Object.create(null),incidents=Object.create(null),tools=Object.create(null);for(const e of events){const p=e.payload??{};const key=JSON.stringify([e.sessionId,e.runId]);
 if(e.runId!=='unattributed'){const r=runs[key]??={id:e.runId,sessionId:e.sessionId,agent:e.agentDefinitionId,state:'unknown',events:[],plan:null};r.events.push(e);r.last=e.receivedAt;if(e.eventType==='run.started')r.state='working';if(e.eventType==='run.finished')r.state='reported_finished';if(e.eventType==='run.failed')r.state='failed';if(e.eventType==='task.blocked')r.state='blocked';if(e.eventType==='plan.registered'&&(!r.plan||p.version>r.plan.version))r.plan=p}
 if(e.eventType.startsWith('tool.'))tools[e.eventId]={type:e.eventType,source:e.source,runId:e.runId};
 if(e.eventType.startsWith('question.')&&p.questionId)questions[p.questionId]={...questions[p.questionId],...p,state:e.eventType==='question.answered'?'awaiting_delivery':'open'};
 if(e.eventType.startsWith('candidate.')&&p.candidateId)candidates[p.candidateId]={...candidates[p.candidateId],...p,state:e.eventType.split('.')[1]};
 if(e.eventType==='decree.changed'&&p.id)decrees[p.id]=p;
 if(e.eventType==='incident.reported'&&p.id)incidents[p.id]=p;
 }return {runs:Object.values(runs).map(r=>{const {events,...rest}=r;return {...rest,progress:progress(r.plan,events)}}),questions:Object.values(questions),candidates:Object.values(candidates),decrees:Object.values(decrees),incidents:Object.values(incidents),tools:Object.values(tools),unattributed:events.filter(e=>e.runId==='unattributed').length,lastEvent:events.at(-1)?.receivedAt??null}}
export const hash=s=>createHash('sha256').update(s).digest('hex');
