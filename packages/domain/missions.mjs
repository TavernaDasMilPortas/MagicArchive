import {assertShape,digest,fail} from './commands.mjs';
import {idPattern} from './index.mjs';
import {normalizeSafeRelPath} from '../project-kit/safe-path.mjs';
export function identifier(v){if(typeof v!=='string'||!idPattern.test(v)||['__proto__','constructor','prototype'].includes(v))fail('INVALID_INPUT','Invalid identifier');return v;}
export function shortText(v,max=2000){if(typeof v!=='string'||!v.trim()||v.length>max||/Bearer\s+[\w.-]{16,}/i.test(v))fail('INVALID_INPUT','Missing, oversized or sensitive text');return v.trim();}
export function hashValue(v){if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))fail('INVALID_INPUT','Invalid SHA-256');return v;}
function path(v){try{if(typeof v!=='string'||v.length>500)throw Error();return normalizeSafeRelPath(v)}catch{fail('INVALID_INPUT','Invalid scope path')}}
function array(v,max,min=0){if(!Array.isArray(v)||v.length>max||v.length<min)fail('INVALID_INPUT','Invalid array size');return v}
function unique(v){if(new Set(v).size!==v.length)fail('INVALID_INPUT','Duplicate identifier/path');return v}
export function normalizeScope(s){
 assertShape(s,['included','excluded']);return {included:unique(array(s.included,100,1).map(path)).sort(),excluded:unique(array(s.excluded,100).map(path)).sort()};
}
const within=(p,root)=>{if(process.platform==='win32'){p=p.toLowerCase();root=root.toLowerCase()}return p===root||p.startsWith(root+'/')};
export function scopeAllows(scope,p){return scope.included.some(root=>within(p,root))&&!scope.excluded.some(root=>within(p,root))}
function criterion(c,scope){
 assertShape(c,['id','description','type','check'],['id','description','type']);
 const common={id:identifier(c.id),description:shortText(c.description,500),type:c.type};
 if(c.type==='human'){if(c.check!==undefined)fail('INVALID_INPUT','Human criterion cannot declare technical check');return common}
 if(c.type!=='technical')fail('INVALID_INPUT','Unknown criterion type');
 assertShape(c.check,['kind','path','sha256','checkerId','suiteHash','mode','minimumTests'],['kind']);
 if(c.check.kind==='file_sha256'){
  assertShape(c.check,['kind','path','sha256']);
  const p=path(c.check.path);if(!scopeAllows(scope,p))fail('SCOPE_DENIED','Criterion file outside mission scope',403);
  return {...common,check:{kind:'file_sha256',path:p,sha256:hashValue(c.check.sha256)}};
 }
 if(c.check.kind==='unity_compile'){assertShape(c.check,['kind']);return {...common,check:{kind:'unity_compile'}};}
 if(c.check.kind==='unity_test'){
  assertShape(c.check,['kind','mode','minimumTests']);
  if(!['EditMode','PlayMode'].includes(c.check.mode)||!Number.isSafeInteger(c.check.minimumTests)||c.check.minimumTests<1||c.check.minimumTests>100000)fail('INVALID_INPUT','Unity test mode and minimum reported tests required');
  return {...common,check:{kind:'unity_test',mode:c.check.mode,minimumTests:c.check.minimumTests}};
 }
 if(c.check.kind==='pending_checker'){
  assertShape(c.check,['kind','checkerId','suiteHash']);return {...common,check:{kind:'pending_checker',checkerId:identifier(c.check.checkerId),suiteHash:hashValue(c.check.suiteHash)}};
 }
 fail('INVALID_INPUT','Unknown checker contract');
}
export function normalizeMissionPlan(input,scope,prior=null){
 assertShape(input,['tasks']);
 const tasks=array(input.tasks,100,1).map(t=>{
  assertShape(t,['id','title','weight','dependsOn','criteria','work'],['id','title','weight','dependsOn','criteria']);
  if(!Number.isFinite(t.weight)||t.weight<=0||t.weight>1)fail('INVALID_DAG','Task weight must be positive and <=1',422);
  const criteria=array(t.criteria,20,1).map(c=>criterion(c,scope));unique(criteria.map(c=>c.id));
  let work;
  if(t.work!==undefined){
   assertShape(t.work,['specialistId','mode','readScope','writeScope']);
   if(!['consultation','contribution','direct'].includes(t.work.mode))fail('INVALID_INPUT','Unknown task work mode');
   const readScope=unique(array(t.work.readScope,32).map(path)).sort(),writeScope=unique(array(t.work.writeScope,32).map(path)).sort();
   unique(readScope.map(x=>x.toLowerCase()));unique(writeScope.map(x=>x.toLowerCase()));
   if(t.work.mode==='contribution'?!writeScope.length:writeScope.length!==0)fail('INVALID_INPUT','Only contributions may declare write scope');
   if([...readScope,...writeScope].some(p=>!scopeAllows(scope,p)||scope.excluded.some(e=>within(e,p))))fail('SCOPE_DENIED','Task work scope outside mission scope',403);
   work={specialistId:identifier(t.work.specialistId),mode:t.work.mode,readScope,writeScope};
  }
  if(criteria.some(c=>['unity_test','unity_compile'].includes(c.check?.kind))&&work?.mode!=='contribution')fail('INVALID_INPUT','Unity test criterion requires contribution worktree');
  return {id:identifier(t.id),title:shortText(t.title,300),weight:t.weight,dependsOn:unique(array(t.dependsOn,100).map(identifier)).sort(),criteria,...(work?{work}:{})};
 });
 unique(tasks.map(t=>t.id));
 if(Math.abs(tasks.reduce((s,t)=>s+t.weight,0)-1)>1e-7)fail('INVALID_DAG','Task weights must sum to one',422);
 const byId=new Map(tasks.map(t=>[t.id,t])),done=new Set(),visiting=new Set();
 function visit(k){if(done.has(k))return;if(visiting.has(k)||!byId.has(k))fail('INVALID_DAG','Dependency missing or cyclic',422);visiting.add(k);for(const d of byId.get(k).dependsOn)visit(d);visiting.delete(k);done.add(k)}
 for(const t of tasks)visit(t.id);
 if(prior)for(const old of prior.tasks){
  const next=byId.get(old.id);
  if(!next||old.criteria.some(c=>!next.criteria.some(n=>n.id===c.id&&digest(n)===digest(c))))fail('POLICY_DENIED','Existing criterion cannot be removed or changed without a reviewed waiver',403);
 }
 return {tasks};
}
export const TRANSITIONS=Object.freeze({
 preparing:['blocked','suspended'],planned:['executing','blocked','suspended'],
 executing:['review','blocked','suspended'],review:['implemented','executing','blocked','suspended','awaiting_creator'],
 implemented:['review','awaiting_creator','suspended'],awaiting_creator:['review','suspended'],
 blocked:[],suspended:[],validated:['archived'],archived:[]
});

export function normalizeMissionQuestion(q){
 assertShape(q,['missionId','planVersion','taskId','context','options','recommendation','blocking','expiresAt'],['missionId','planVersion','context','options','recommendation','blocking']);
 if(!Number.isSafeInteger(q.planVersion)||q.planVersion<1||typeof q.blocking!=='boolean')fail('INVALID_INPUT','Invalid plan version or blocking flag');
 const options=array(q.options,6,2).map(o=>{assertShape(o,['id','label','impact']);return {id:identifier(o.id),label:shortText(o.label,200),impact:shortText(o.impact,600)}});
 unique(options.map(o=>o.id));
 if(!options.some(o=>o.id===q.recommendation))fail('INVALID_INPUT','Recommendation must name an option');
 if(q.blocking&&q.taskId==null)fail('INVALID_INPUT','Blocking question requires a task');
 if(q.expiresAt!=null&&(typeof q.expiresAt!=='string'||q.expiresAt.length>40||!Number.isFinite(Date.parse(q.expiresAt))))fail('INVALID_INPUT','Invalid expiry');
 return {missionId:identifier(q.missionId),planVersion:q.planVersion,taskId:q.taskId==null?null:identifier(q.taskId),context:shortText(q.context,2000),options,recommendation:q.recommendation,blocking:q.blocking,expiresAt:q.expiresAt==null?null:new Date(q.expiresAt).toISOString()};
}
