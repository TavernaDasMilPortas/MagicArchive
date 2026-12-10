// Route admission is a coarse transport boundary; contextual services retain
// their exact risk, state, scope, evidence, CAS and idempotency gates.
// Project-scoped does NOT mean that every action in that service is allowed.
import {timingSafeEqual} from 'node:crypto';
import {fail} from '../../../packages/domain/commands.mjs';
const groups=[
  {
    "role": "local_user",
    "effect": "service_or_security",
    "paths": [
      "/api/service/stop",
      "/api/update/apply",
      "/api/v1/shared-authority",
      "/api/v1/project-identity",
      "/api/activation/confirm",
      "/api/v1/policy/task-authorizations",
      "/api/v1/policy/task-authorizations/revoke",
      "/api/v1/human-intents/decide"
    ]
  },
  {
    "role": "local_user",
    "effect": "reviewed_entity_or_workspace_effect",
    "paths": [
      "/api/decision",
      "/api/validate",
      "/api/help/resolve",
      "/api/academy/install",
      "/api/academy/rollback",
      "/api/foundation/decision",
      "/api/foundation/approve",
      "/api/foundation/materialize",
      "/api/foundation/activate",
      "/api/foundation/regenerate/apply",
      "/api/foundation/evolution/apply",
      "/api/foundation/evolution/reject",
      "/api/v1/temporary-mages/ascension/approve",
      "/api/v1/tool-forge/disposition",
      "/api/v1/tool-forge/reserved-suite",
      "/api/v1/tool-forge/trial",
      "/api/v1/tool-forge/use/review",
      "/api/v1/tool-forge/use/execute",
      "/api/v1/worktrees",
      "/api/v1/worktrees/observe",
      "/api/v1/worktrees/integration",
      "/api/v1/worktrees/integration/review-branch",
      "/api/v1/worktrees/unity-tests",
      "/api/v1/worktrees/remove",
      "/api/v1/contracts",
      "/api/v1/contracts/evaluate"
    ]
  },
  {
    "role": "local_user",
    "effect": "consent_or_presentation",
    "paths": [
      "/api/v1/observatory",
      "/api/v1/observatory/quota",
      "/api/metrics/settings",
      "/api/world/layout"
    ]
  },
  {
    "role": "project_scoped",
    "effect": "declaration_or_proposal",
    "paths": [
      "/api/events",
      "/api/v1/council",
      "/api/v1/temporary-mages",
      "/api/v1/temporary-mages/experience",
      "/api/v1/temporary-mages/archive",
      "/api/v1/temporary-mages/ascension/propose",
      "/api/v1/questions",
      "/api/v1/human-intents",
      "/api/v1/missions",
      "/api/v1/operations",
      "/api/academy/prepare",
      "/api/incidents/report",
      "/api/dossiers/review",
      "/api/v1/tool-forge",
      "/api/v1/tool-forge/use",
      "/api/v1/tool-forge/arsenal-review",
      "/api/v1/core-improvements",
      "/api/v1/core-improvements/review",
      "/api/v1/research",
      "/api/v1/research/budget",
      "/api/v1/research/transition",
      "/api/v1/codex",
      "/api/v1/codex/remove",
      "/api/v1/learning/curation",
      "/api/v1/learning/curation/review",
      "/api/v1/learning/curation/link-tool",
      "/api/v1/learning/curation/link",
      "/api/v1/learning/continuous-signals/propose",
      "/api/v1/global-guild",
      "/api/v1/global-guild/approve-summary",
      "/api/v1/global-guild/revoke-summary",
      "/api/v1/global-guild/adopt-summary",
      "/api/v1/global-guild/revoke-adoption",
      "/api/v1/global-guild/adapt",
      "/api/v1/promotion-gates",
      "/api/v1/promotion-gates/review",
      "/api/v1/promotion-gates/prepare-variants",
      "/api/v1/promotion-gates/preregister",
      "/api/v1/promotion-gates/record-behavior",
      "/api/v1/promotion-gates/review-behavior",
      "/api/v1/entity-evolution",
      "/api/v1/entity-evolution/review",
      "/api/v1/entity-history",
      "/api/v1/entity-history/baseline-preview",
      "/api/v1/entity-history/capture-baseline",
      "/api/v1/entity-history/restore-preview",
      "/api/v1/controlled-experiments",
      "/api/v1/controlled-experiments/action",
      "/api/v1/chambers",
      "/api/v1/chambers/action",
      "/api/v1/experiments",
      "/api/v1/experiments/action",
      "/api/metrics/outcome",
      "/api/foundation/risks",
      "/api/activation/request",
      "/api/foundation/guidance",
      "/api/foundation/guidance/plan",
      "/api/foundation/guidance/investigate",
      "/api/foundation/guidance/guild/prepare",
      "/api/foundation/guidance/guild/submit",
      "/api/foundation/propose",
      "/api/foundation/revise",
      "/api/foundation/regenerate/plan",
      "/api/foundation/regenerate/review-learning",
      "/api/foundation/previous-review",
      "/api/foundation/evolution/propose"
    ]
  },
  {
    "role": "project_scoped",
    "effect": "cooperative_continuation",
    "paths": [
      "/api/delegations/reserve",
      "/api/delegations/renew",
      "/api/delegations/release",
      "/api/delegations/result",
      "/api/v1/delegation-handoff",
      "/api/foundation/recover-session",
      "/api/foundation/jobs",
      "/api/foundation/jobs/cancel",
      "/api/foundation/revision-jobs",
      "/api/foundation/revision-jobs/cancel"
    ]
  },
  {
    "role": "project_scoped",
    "effect": "bounded_inspection_or_advice",
    "paths": [
      "/api/delegations/suggest",
      "/api/knowledge/search",
      "/api/knowledge/context",
      "/api/knowledge/reindex",
      "/api/checkers/suggest",
      "/api/checkers/run",
      "/api/v1/evaluations/suites",
      "/api/v1/evaluations/trials",
      "/api/v1/evaluations/competence",
      "/api/v1/evaluations/compare",
      "/api/v1/evaluations/reproduce",
      "/api/v1/observatory/recommend",
      "/api/foundation/simulate-routing",
      "/api/foundation/preview/artifact",
      "/api/foundation/preview",
      "/api/v1/unity/capabilities",
      "/api/v1/unity/plan",
      "/api/v1/unity/inspect",
      "/api/v1/oracle",
      "/api/v1/context-pack",
      "/api/v1/context-pack/verify",
      "/api/foundation/discover",
      "/api/foundation/reconnaissance"
    ]
  }
];
// These service families already require creator authority in their handlers.
// Mirror that boundary here rather than exposing misleading project-scoped entries.
const creatorFamilies=['/api/v1/core-improvements','/api/v1/promotion-gates','/api/v1/entity-evolution','/api/v1/controlled-experiments','/api/v1/chambers','/api/v1/experiments','/api/v1/evaluations','/api/v1/worktrees','/api/v1/contracts','/api/v1/global-guild'];
const creatorFamily=path=>path!=='/api/v1/global-guild/summary'&&creatorFamilies.some(x=>path===x||path.startsWith(x+'/'));
const creatorExact=new Set(['/api/v1/learning/continuous-signals/propose']);
const creatorReads=new Set(['/api/export','/api/v1/pilot/evidence','/api/v1/policy/task-authorizations','/api/v1/shared-authority','/api/v1/project-identity','/api/v1/observatory/quota']);
// Authenticated reads are explicitly enumerated; caches and metrics are not
// equivalent to authority for workspace writes. Health/proof/assets are handled
// by the server's dedicated pre-authentication boundary.
const fixedReads=new Set([
  "/api/academy/diff",
  "/api/academy/journal",
  "/api/activation/status",
  "/api/catalog",
  "/api/checkers",
  "/api/diagnostics",
  "/api/delegations",
  "/api/export",
  "/api/foundation/architecture-map",
  "/api/foundation/diff",
  "/api/foundation/entity",
  "/api/foundation/evolution/list",
  "/api/foundation/guidance",
  "/api/foundation/jobs",
  "/api/foundation/learning-archive",
  "/api/foundation/learning-archives",
  "/api/foundation/learning-events",
  "/api/foundation/preview",
  "/api/foundation/preview/artifact",
  "/api/foundation/previous-review",
  "/api/foundation/progress",
  "/api/foundation/quality",
  "/api/foundation/regenerate/learning",
  "/api/foundation/regenerate/plan",
  "/api/foundation/revision-jobs",
  "/api/foundation/risks",
  "/api/foundation/section",
  "/api/foundation/status",
  "/api/foundation/telemetry",
  "/api/history",
  "/api/incidents/search",
  "/api/knowledge",
  "/api/knowledge/read",
  "/api/metrics",
  "/api/metrics/settings",
  "/api/snapshot",
  "/api/status",
  "/api/stream",
  "/api/update/check",
  "/api/update/status",
  "/api/v1/chambers",
  "/api/v1/chambers/read",
  "/api/v1/codex",
  "/api/v1/contracts",
  "/api/v1/contracts/version",
  "/api/v1/controlled-experiments",
  "/api/v1/controlled-experiments/read",
  "/api/v1/core-improvements",
  "/api/v1/core-improvements/read",
  "/api/v1/council",
  "/api/v1/entity-evolution",
  "/api/v1/entity-evolution/read",
  "/api/v1/entity-history",
  "/api/v1/entity-history/genealogy",
  "/api/v1/entity-history/source",
  "/api/v1/entity-history/version",
  "/api/v1/evaluations",
  "/api/v1/evaluations/reproduction",
  "/api/v1/evaluations/trial",
  "/api/v1/experiments",
  "/api/v1/experiments/read",
  "/api/v1/global-guild",
  "/api/v1/global-guild/adoptions",
  "/api/v1/global-guild/approved",
  "/api/v1/global-guild/origin",
  "/api/v1/global-guild/summary",
  "/api/v1/global-guild/version",
  "/api/v1/human-intents",
  "/api/v1/learning",
  "/api/v1/learning/classify",
  "/api/v1/learning/continuous-signals",
  "/api/v1/learning/curation",
  "/api/v1/learning/curation/read",
  "/api/v1/learning/curation/trace",
  "/api/v1/learning/recurrence",
  "/api/v1/missions",
  "/api/v1/observatory",
  "/api/v1/observatory/quota",
  "/api/v1/operations",
  "/api/v1/orchestration",
  "/api/v1/pilot/evidence",
  "/api/v1/portal/desk",
  "/api/v1/policy/task-authorizations",
  "/api/v1/project-identity",
  "/api/v1/promotion-gates",
  "/api/v1/promotion-gates/read",
  "/api/v1/questions",
  "/api/v1/research",
  "/api/v1/shared-authority",
  "/api/v1/temporary-mages",
  "/api/v1/tool-forge",
  "/api/v1/tool-forge/history",
  "/api/v1/tool-forge/reuse",
  "/api/v1/tool-forge/source",
  "/api/v1/tool-forge/trial",
  "/api/v1/tool-forge/trials",
  "/api/v1/tool-forge/use",
  "/api/v1/tool-forge/uses",
  "/api/v1/tool-forge/version",
  "/api/v1/unity/capabilities",
  "/api/v1/worktrees",
  "/api/v1/worktrees/read",
  "/api/world/layout"
]);
const readId='[a-zA-Z0-9._:-]{1,128}';
const dynamicReads=[
 new RegExp('^/api/v1/council/'+readId+'(?:/evidence)?
const exact=new Map();
for(const g of groups)for(const path of g.paths){
 if(exact.has('POST '+path))throw Error('Duplicate mutation route '+path);
 exact.set('POST '+path,Object.freeze({role:creatorFamily(path)||creatorExact.has(path)?'local_user':g.role,effect:g.effect}));
}
for(const path of ['/api/v1/observatory','/api/v1/observatory/quota','/api/metrics/telemetry'])exact.set('DELETE '+path,Object.freeze({role:'local_user',effect:'consent_or_presentation'}));
exact.set('PATCH /api/foundation/risks',Object.freeze({role:'project_scoped',effect:'declaration_or_proposal'}));
const id='[a-zA-Z0-9._:-]{1,128}';
const dynamic=[
 [new RegExp('^/api/v1/council/'+id+'/resolve$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/council/'+id+'/(opinion|appeal)$'),'project_scoped','declaration_or_proposal'],
 [new RegExp('^/api/v1/questions/'+id+'/answers$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/questions/'+id+'/ack$'),'project_scoped','cooperative_continuation'],
 [new RegExp('^/api/v1/missions/'+id+'/(manual-evidence|task-acceptance|validate|handoff)$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/missions/'+id+'/(plans|strategy|bindings|branches|transitions|criteria|compensations)$'),'project_scoped','contextual_mission_command'],
 [new RegExp('^/api/v1/operations/'+id+'/reconcile$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/operations/'+id+'/cancel$'),'project_scoped','cooperative_continuation']
];
export function mutationRule(method,path){
 const fixed=exact.get(method+' '+path);if(fixed)return fixed;
 if(method!=='POST')return null;
 const rule=dynamic.find(([pattern])=>pattern.test(path));
 return rule?{role:rule[1],effect:rule[2]}:null;
}
export function mutationInventory(){return {fixed:[...exact].map(([route,r])=>({route,...r})),dynamic:dynamic.map(([pattern,role,effect])=>({method:'POST',pattern:pattern.source,role,effect}))};}
export function authorizeMutation(actor,method,path){
 if(method==='GET'||method==='HEAD'){
  const r=readRule(path);
  if(!r)fail('NOT_FOUND','No registered read route',404);
  if(r.role==='local_user'&&actor?.admin!==true)fail('POLICY_DENIED','Local creator authority required for this read',403);
  return null;
 }
 const rule=mutationRule(method,path);
 if(!rule)fail('NOT_FOUND','No registered mutation route',404);
 if(!actor||(rule.role==='local_user'&&actor.admin!==true)||(!actor.admin&&typeof actor.project!=='string'))fail('POLICY_DENIED','Local creator authority required for this route',403);
 return rule;
}
function equal(header,token){
 if(typeof header!=='string'||typeof token!=='string'||!token.length)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function authenticateHttpPrincipal(header,adminToken,configs){
 if(typeof header!=='string'||!header.startsWith('Bearer '))return null;
 const isAdmin=equal(header,adminToken),matches=configs.filter(c=>typeof c.token==='string'&&c.token.length===64&&equal(header,c.token));
 // A duplicate credential must not select an arbitrary project or silently
 // become the administrator. Preserve config bytes; require local rotation.
 if(matches.length>1||(isAdmin&&matches.length))return null;
 if(isAdmin)return {admin:true};
 return matches.length===1?{admin:false,project:matches[0].projectId}:null;
}
),
 new RegExp('^/api/v1/missions/'+readId+'(?:/(resume|diagnose|handoff|results|compensations|strategy))?
const exact=new Map();
for(const g of groups)for(const path of g.paths){
 if(exact.has('POST '+path))throw Error('Duplicate mutation route '+path);
 exact.set('POST '+path,Object.freeze({role:creatorFamily(path)||creatorExact.has(path)?'local_user':g.role,effect:g.effect}));
}
for(const path of ['/api/v1/observatory','/api/v1/observatory/quota','/api/metrics/telemetry'])exact.set('DELETE '+path,Object.freeze({role:'local_user',effect:'consent_or_presentation'}));
exact.set('PATCH /api/foundation/risks',Object.freeze({role:'project_scoped',effect:'declaration_or_proposal'}));
const id='[a-zA-Z0-9._:-]{1,128}';
const dynamic=[
 [new RegExp('^/api/v1/council/'+id+'/resolve$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/council/'+id+'/(opinion|appeal)$'),'project_scoped','declaration_or_proposal'],
 [new RegExp('^/api/v1/questions/'+id+'/answers$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/questions/'+id+'/ack$'),'project_scoped','cooperative_continuation'],
 [new RegExp('^/api/v1/missions/'+id+'/(manual-evidence|task-acceptance|validate|handoff)$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/missions/'+id+'/(plans|strategy|bindings|branches|transitions|criteria|compensations)$'),'project_scoped','contextual_mission_command'],
 [new RegExp('^/api/v1/operations/'+id+'/reconcile$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/operations/'+id+'/cancel$'),'project_scoped','cooperative_continuation']
];
export function mutationRule(method,path){
 const fixed=exact.get(method+' '+path);if(fixed)return fixed;
 if(method!=='POST')return null;
 const rule=dynamic.find(([pattern])=>pattern.test(path));
 return rule?{role:rule[1],effect:rule[2]}:null;
}
export function mutationInventory(){return {fixed:[...exact].map(([route,r])=>({route,...r})),dynamic:dynamic.map(([pattern,role,effect])=>({method:'POST',pattern:pattern.source,role,effect}))};}
export function authorizeMutation(actor,method,path){
 if(method==='GET'||method==='HEAD'){
  const r=readRule(path);
  if(r.role==='local_user'&&actor?.admin!==true)fail('POLICY_DENIED','Local creator authority required for this read',403);
  return null;
 }
 const rule=mutationRule(method,path);
 if(!rule)fail('NOT_FOUND','No registered mutation route',404);
 if(!actor||(rule.role==='local_user'&&actor.admin!==true)||(!actor.admin&&typeof actor.project!=='string'))fail('POLICY_DENIED','Local creator authority required for this route',403);
 return rule;
}
function equal(header,token){
 if(typeof header!=='string'||typeof token!=='string'||!token.length)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function authenticateHttpPrincipal(header,adminToken,configs){
 if(typeof header!=='string'||!header.startsWith('Bearer '))return null;
 const isAdmin=equal(header,adminToken),matches=configs.filter(c=>typeof c.token==='string'&&c.token.length===64&&equal(header,c.token));
 // A duplicate credential must not select an arbitrary project or silently
 // become the administrator. Preserve config bytes; require local rotation.
 if(matches.length>1||(isAdmin&&matches.length))return null;
 if(isAdmin)return {admin:true};
 return matches.length===1?{admin:false,project:matches[0].projectId}:null;
}
),
 new RegExp('^/api/v1/operations/'+readId+'
const exact=new Map();
for(const g of groups)for(const path of g.paths){
 if(exact.has('POST '+path))throw Error('Duplicate mutation route '+path);
 exact.set('POST '+path,Object.freeze({role:creatorFamily(path)||creatorExact.has(path)?'local_user':g.role,effect:g.effect}));
}
for(const path of ['/api/v1/observatory','/api/v1/observatory/quota','/api/metrics/telemetry'])exact.set('DELETE '+path,Object.freeze({role:'local_user',effect:'consent_or_presentation'}));
exact.set('PATCH /api/foundation/risks',Object.freeze({role:'project_scoped',effect:'declaration_or_proposal'}));
const id='[a-zA-Z0-9._:-]{1,128}';
const dynamic=[
 [new RegExp('^/api/v1/council/'+id+'/resolve$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/council/'+id+'/(opinion|appeal)$'),'project_scoped','declaration_or_proposal'],
 [new RegExp('^/api/v1/questions/'+id+'/answers$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/questions/'+id+'/ack$'),'project_scoped','cooperative_continuation'],
 [new RegExp('^/api/v1/missions/'+id+'/(manual-evidence|task-acceptance|validate|handoff)$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/missions/'+id+'/(plans|strategy|bindings|branches|transitions|criteria|compensations)$'),'project_scoped','contextual_mission_command'],
 [new RegExp('^/api/v1/operations/'+id+'/reconcile$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/operations/'+id+'/cancel$'),'project_scoped','cooperative_continuation']
];
export function mutationRule(method,path){
 const fixed=exact.get(method+' '+path);if(fixed)return fixed;
 if(method!=='POST')return null;
 const rule=dynamic.find(([pattern])=>pattern.test(path));
 return rule?{role:rule[1],effect:rule[2]}:null;
}
export function mutationInventory(){return {fixed:[...exact].map(([route,r])=>({route,...r})),dynamic:dynamic.map(([pattern,role,effect])=>({method:'POST',pattern:pattern.source,role,effect}))};}
export function authorizeMutation(actor,method,path){
 if(method==='GET'||method==='HEAD'){
  const r=readRule(path);
  if(r.role==='local_user'&&actor?.admin!==true)fail('POLICY_DENIED','Local creator authority required for this read',403);
  return null;
 }
 const rule=mutationRule(method,path);
 if(!rule)fail('NOT_FOUND','No registered mutation route',404);
 if(!actor||(rule.role==='local_user'&&actor.admin!==true)||(!actor.admin&&typeof actor.project!=='string'))fail('POLICY_DENIED','Local creator authority required for this route',403);
 return rule;
}
function equal(header,token){
 if(typeof header!=='string'||typeof token!=='string'||!token.length)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function authenticateHttpPrincipal(header,adminToken,configs){
 if(typeof header!=='string'||!header.startsWith('Bearer '))return null;
 const isAdmin=equal(header,adminToken),matches=configs.filter(c=>typeof c.token==='string'&&c.token.length===64&&equal(header,c.token));
 // A duplicate credential must not select an arbitrary project or silently
 // become the administrator. Preserve config bytes; require local rotation.
 if(matches.length>1||(isAdmin&&matches.length))return null;
 if(isAdmin)return {admin:true};
 return matches.length===1?{admin:false,project:matches[0].projectId}:null;
}
),
 new RegExp('^/api/v1/research/'+readId+'
const exact=new Map();
for(const g of groups)for(const path of g.paths){
 if(exact.has('POST '+path))throw Error('Duplicate mutation route '+path);
 exact.set('POST '+path,Object.freeze({role:creatorFamily(path)||creatorExact.has(path)?'local_user':g.role,effect:g.effect}));
}
for(const path of ['/api/v1/observatory','/api/v1/observatory/quota','/api/metrics/telemetry'])exact.set('DELETE '+path,Object.freeze({role:'local_user',effect:'consent_or_presentation'}));
exact.set('PATCH /api/foundation/risks',Object.freeze({role:'project_scoped',effect:'declaration_or_proposal'}));
const id='[a-zA-Z0-9._:-]{1,128}';
const dynamic=[
 [new RegExp('^/api/v1/council/'+id+'/resolve$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/council/'+id+'/(opinion|appeal)$'),'project_scoped','declaration_or_proposal'],
 [new RegExp('^/api/v1/questions/'+id+'/answers$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/questions/'+id+'/ack$'),'project_scoped','cooperative_continuation'],
 [new RegExp('^/api/v1/missions/'+id+'/(manual-evidence|task-acceptance|validate|handoff)$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/missions/'+id+'/(plans|strategy|bindings|branches|transitions|criteria|compensations)$'),'project_scoped','contextual_mission_command'],
 [new RegExp('^/api/v1/operations/'+id+'/reconcile$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/operations/'+id+'/cancel$'),'project_scoped','cooperative_continuation']
];
export function mutationRule(method,path){
 const fixed=exact.get(method+' '+path);if(fixed)return fixed;
 if(method!=='POST')return null;
 const rule=dynamic.find(([pattern])=>pattern.test(path));
 return rule?{role:rule[1],effect:rule[2]}:null;
}
export function mutationInventory(){return {fixed:[...exact].map(([route,r])=>({route,...r})),dynamic:dynamic.map(([pattern,role,effect])=>({method:'POST',pattern:pattern.source,role,effect}))};}
export function authorizeMutation(actor,method,path){
 if(method==='GET'||method==='HEAD'){
  const r=readRule(path);
  if(r.role==='local_user'&&actor?.admin!==true)fail('POLICY_DENIED','Local creator authority required for this read',403);
  return null;
 }
 const rule=mutationRule(method,path);
 if(!rule)fail('NOT_FOUND','No registered mutation route',404);
 if(!actor||(rule.role==='local_user'&&actor.admin!==true)||(!actor.admin&&typeof actor.project!=='string'))fail('POLICY_DENIED','Local creator authority required for this route',403);
 return rule;
}
function equal(header,token){
 if(typeof header!=='string'||typeof token!=='string'||!token.length)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function authenticateHttpPrincipal(header,adminToken,configs){
 if(typeof header!=='string'||!header.startsWith('Bearer '))return null;
 const isAdmin=equal(header,adminToken),matches=configs.filter(c=>typeof c.token==='string'&&c.token.length===64&&equal(header,c.token));
 // A duplicate credential must not select an arbitrary project or silently
 // become the administrator. Preserve config bytes; require local rotation.
 if(matches.length>1||(isAdmin&&matches.length))return null;
 if(isAdmin)return {admin:true};
 return matches.length===1?{admin:false,project:matches[0].projectId}:null;
}
),
 new RegExp('^/api/v1/codex/history/'+readId+'
const exact=new Map();
for(const g of groups)for(const path of g.paths){
 if(exact.has('POST '+path))throw Error('Duplicate mutation route '+path);
 exact.set('POST '+path,Object.freeze({role:creatorFamily(path)||creatorExact.has(path)?'local_user':g.role,effect:g.effect}));
}
for(const path of ['/api/v1/observatory','/api/v1/observatory/quota','/api/metrics/telemetry'])exact.set('DELETE '+path,Object.freeze({role:'local_user',effect:'consent_or_presentation'}));
exact.set('PATCH /api/foundation/risks',Object.freeze({role:'project_scoped',effect:'declaration_or_proposal'}));
const id='[a-zA-Z0-9._:-]{1,128}';
const dynamic=[
 [new RegExp('^/api/v1/council/'+id+'/resolve$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/council/'+id+'/(opinion|appeal)$'),'project_scoped','declaration_or_proposal'],
 [new RegExp('^/api/v1/questions/'+id+'/answers$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/questions/'+id+'/ack$'),'project_scoped','cooperative_continuation'],
 [new RegExp('^/api/v1/missions/'+id+'/(manual-evidence|task-acceptance|validate|handoff)$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/missions/'+id+'/(plans|strategy|bindings|branches|transitions|criteria|compensations)$'),'project_scoped','contextual_mission_command'],
 [new RegExp('^/api/v1/operations/'+id+'/reconcile$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/operations/'+id+'/cancel$'),'project_scoped','cooperative_continuation']
];
export function mutationRule(method,path){
 const fixed=exact.get(method+' '+path);if(fixed)return fixed;
 if(method!=='POST')return null;
 const rule=dynamic.find(([pattern])=>pattern.test(path));
 return rule?{role:rule[1],effect:rule[2]}:null;
}
export function mutationInventory(){return {fixed:[...exact].map(([route,r])=>({route,...r})),dynamic:dynamic.map(([pattern,role,effect])=>({method:'POST',pattern:pattern.source,role,effect}))};}
export function authorizeMutation(actor,method,path){
 if(method==='GET'||method==='HEAD'){
  const r=readRule(path);
  if(r.role==='local_user'&&actor?.admin!==true)fail('POLICY_DENIED','Local creator authority required for this read',403);
  return null;
 }
 const rule=mutationRule(method,path);
 if(!rule)fail('NOT_FOUND','No registered mutation route',404);
 if(!actor||(rule.role==='local_user'&&actor.admin!==true)||(!actor.admin&&typeof actor.project!=='string'))fail('POLICY_DENIED','Local creator authority required for this route',403);
 return rule;
}
function equal(header,token){
 if(typeof header!=='string'||typeof token!=='string'||!token.length)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function authenticateHttpPrincipal(header,adminToken,configs){
 if(typeof header!=='string'||!header.startsWith('Bearer '))return null;
 const isAdmin=equal(header,adminToken),matches=configs.filter(c=>typeof c.token==='string'&&c.token.length===64&&equal(header,c.token));
 // A duplicate credential must not select an arbitrary project or silently
 // become the administrator. Preserve config bytes; require local rotation.
 if(matches.length>1||(isAdmin&&matches.length))return null;
 if(isAdmin)return {admin:true};
 return matches.length===1?{admin:false,project:matches[0].projectId}:null;
}
)
];
const cacheReads=new Set(['/api/foundation/preview','/api/foundation/preview/artifact','/api/knowledge','/api/knowledge/read','/api/metrics','/api/v1/pilot/evidence']);
export function readRule(path){
 if(!fixedReads.has(path)&&!dynamicReads.some(p=>p.test(path)))return null;
 return {role:creatorFamily(path)||creatorReads.has(path)||path.startsWith('/api/update/')?'local_user':'project_scoped',effect:cacheReads.has(path)?'bounded_cache_or_observation':'contextual_read'};
}
export function readInventory(){return {fixed:[...fixedReads].map(path=>({path,...readRule(path)})),dynamic:dynamicReads.map(pattern=>({pattern:pattern.source,role:'project_scoped',effect:'contextual_read'}))};}
const exact=new Map();
for(const g of groups)for(const path of g.paths){
 if(exact.has('POST '+path))throw Error('Duplicate mutation route '+path);
 exact.set('POST '+path,Object.freeze({role:creatorFamily(path)||creatorExact.has(path)?'local_user':g.role,effect:g.effect}));
}
for(const path of ['/api/v1/observatory','/api/v1/observatory/quota','/api/metrics/telemetry'])exact.set('DELETE '+path,Object.freeze({role:'local_user',effect:'consent_or_presentation'}));
exact.set('PATCH /api/foundation/risks',Object.freeze({role:'project_scoped',effect:'declaration_or_proposal'}));
const id='[a-zA-Z0-9._:-]{1,128}';
const dynamic=[
 [new RegExp('^/api/v1/council/'+id+'/resolve$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/council/'+id+'/(opinion|appeal)$'),'project_scoped','declaration_or_proposal'],
 [new RegExp('^/api/v1/questions/'+id+'/answers$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/questions/'+id+'/ack$'),'project_scoped','cooperative_continuation'],
 [new RegExp('^/api/v1/missions/'+id+'/(manual-evidence|task-acceptance|validate|handoff)$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/missions/'+id+'/(plans|strategy|bindings|branches|transitions|criteria|compensations)$'),'project_scoped','contextual_mission_command'],
 [new RegExp('^/api/v1/operations/'+id+'/reconcile$'),'local_user','reviewed_decision'],
 [new RegExp('^/api/v1/operations/'+id+'/cancel$'),'project_scoped','cooperative_continuation']
];
export function mutationRule(method,path){
 const fixed=exact.get(method+' '+path);if(fixed)return fixed;
 if(method!=='POST')return null;
 const rule=dynamic.find(([pattern])=>pattern.test(path));
 return rule?{role:rule[1],effect:rule[2]}:null;
}
export function mutationInventory(){return {fixed:[...exact].map(([route,r])=>({route,...r})),dynamic:dynamic.map(([pattern,role,effect])=>({method:'POST',pattern:pattern.source,role,effect}))};}
export function authorizeMutation(actor,method,path){
 if(method==='GET'||method==='HEAD'){
  const r=readRule(path);
  if(r.role==='local_user'&&actor?.admin!==true)fail('POLICY_DENIED','Local creator authority required for this read',403);
  return null;
 }
 const rule=mutationRule(method,path);
 if(!rule)fail('NOT_FOUND','No registered mutation route',404);
 if(!actor||(rule.role==='local_user'&&actor.admin!==true)||(!actor.admin&&typeof actor.project!=='string'))fail('POLICY_DENIED','Local creator authority required for this route',403);
 return rule;
}
function equal(header,token){
 if(typeof header!=='string'||typeof token!=='string'||!token.length)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function authenticateHttpPrincipal(header,adminToken,configs){
 if(typeof header!=='string'||!header.startsWith('Bearer '))return null;
 const isAdmin=equal(header,adminToken),matches=configs.filter(c=>typeof c.token==='string'&&c.token.length===64&&equal(header,c.token));
 // A duplicate credential must not select an arbitrary project or silently
 // become the administrator. Preserve config bytes; require local rotation.
 if(matches.length>1||(isAdmin&&matches.length))return null;
 if(isAdmin)return {admin:true};
 return matches.length===1?{admin:false,project:matches[0].projectId}:null;
}
