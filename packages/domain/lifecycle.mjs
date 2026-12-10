// Pure policy: authoritative transitions, not a host permission boundary.
const hasText=v=>typeof v==='string'&&v.trim().length>0&&v.length<=4000;
const refs=e=>e.evidenceRefs?.length>0;
const same=(q,e)=>q.sessionId===e.sessionId&&q.runId===e.runId&&q.taskId===e.taskId;
export function validateLifecycle(e,s){
 const p=e.payload, type=e.eventType, trusted=e.source==='user'||e.source==='demo';
 if(type==='question.opened'){
  if(s.questions.some(q=>q.questionId===p.questionId))throw Error('Question already exists');
  if(!hasText(p.context)||e.runId==='unattributed')throw Error('Question requires context and run');
  const run=s.runs.find(r=>r.sessionId===e.sessionId&&r.id===e.runId);
  if(!run||['failed','reported_finished'].includes(run.state))throw Error('Run is not active');
  if(!trusted&&(!run.plan||p.planVersion!==run.plan.version))throw Error('Question must identify current plan version');
  if(p.blocking===true&&(!e.taskId||!run.plan?.tasks.some(t=>t.id===e.taskId)))throw Error('Blocking question requires planned task');
 }
 if(['question.answered','question.acknowledged','question.dismissed','question.deferred','question.closed'].includes(type)){
  const q=s.questions.find(q=>q.questionId===p.questionId);
  if(!q||!same(q,e))throw Error('Question context mismatch');
  const run=s.runs.find(r=>r.sessionId===q.sessionId&&r.id===q.runId);
  if(!['question.dismissed','question.closed'].includes(type)&&(!run||['failed','reported_finished'].includes(run.state)||q.planVersion!==run.plan?.version))throw Error('Question is stale; re-evaluate');
  if(type==='question.answered'&&(!trusted||!['open','deferred'].includes(q.state)||!hasText(p.answer)))throw Error('Requires user answer to an open or deferred question');
  if(type==='question.deferred'&&(!trusted||q.state!=='open'||!hasText(p.reason)))throw Error('Requires user defer decision and reason');
  if(type==='question.acknowledged'&&(e.source!=='agent'||q.state!=='awaiting_delivery'||p.answerEventId!==q.answerEventId))throw Error('Requires acknowledgement of current answer');
  if(type==='question.dismissed'&&(!trusted||!['open','deferred','awaiting_delivery'].includes(q.state)||!hasText(p.reason)))throw Error('Requires user dismissal and reason');
  if(type==='question.closed'&&(!(trusted||(e.source==='agent'&&q.state==='acknowledged'))||!hasText(p.reason)))throw Error('Closing question requires acknowledged state or user decision with reason');
 }
 if(type.startsWith('help.')){
  const hr=(s.helpRequests??[]).find(x=>x.helpId===p.helpId);
  if(type==='help.requested'){
   if(hr)throw Error('Help request already exists');
   if(!hasText(p.problem)||!['opinion','review','implementation'].includes(p.requestType??'opinion'))throw Error('Help request requires problem and valid requestType');
  }
  if(type==='help.opinion_recorded'){
   if(!hr||hr.state==='resolved'||hr.state==='rejected'||!hasText(p.recommendation))throw Error('Open help request and recommendation required');
   if(p.provenanceKind!==undefined&&!['skill_consultation','knowledge_retrieval','simulated_by_primary_agent','distinct_agent_opinion','real_delegation','verified_execution'].includes(p.provenanceKind))throw Error('Invalid opinion provenanceKind');
  }
  if(type==='help.resolved'){
   if(!hr||!hasText(p.decision)||!hasText(p.reason))throw Error('Help resolution requires decision and reason');
   if(!trusted&&!['guild.archmage','abelha-rainha'].includes(e.agentDefinitionId))throw Error('Only user or coordinator (agentDefinitionId: "guild.archmage" or "abelha-rainha") can record final council resolution');
  }
 }
 if(type.startsWith('candidate.')){
  const c=s.candidates.find(c=>c.candidateId===p.candidateId);
  const states={'candidate.proposed':['proposed',null],'candidate.trialed':['trialed','proposed'],'candidate.reviewed':['reviewed','trialed'],'candidate.approved':['approved','reviewed'],'candidate.installed':['installed','approved'],'candidate.activated':['activated','installed']};
  const hasAlternatives = v => hasText(v) || (Array.isArray(v) && v.length > 0 && v.length <= 20 && v.every(item => hasText(item)));
  const isSha256 = v => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);
  if(type==='candidate.proposed'&&(!hasText(p.title)||!hasText(p.reason)||!hasAlternatives(p.alternatives)))throw Error('Candidate requires title, reason and alternatives (non-empty string or array of strings)');
  if(type==='candidate.proposed'&&p.packageHash!==undefined&&p.packageHash!==null&&!isSha256(p.packageHash))throw Error('Candidate packageHash must be a valid 64-character SHA-256 hex digest');
  const successor=type==='candidate.proposed'&&c?.state==='activated';
  const priorActivation=c?.lastActivation??null;
  if(successor&&!priorActivation)throw Error('Successor requires a recorded prior activation with version and package hash');
  if(type==='candidate.proposed'&&priorActivation){
   if(!Number.isSafeInteger(priorActivation.version)||!Number.isSafeInteger(p.version)||p.version<=priorActivation.version||!isSha256(p.packageHash)||p.packageHash===priorActivation.packageHash)throw Error('Successor must identify a higher, distinct staged package version');
   if(Number.isSafeInteger(c.version)&&p.version<c.version)throw Error('Successor version cannot move backwards');
  }
  if(type!=='candidate.proposed'&&(c?.successorOf||c?.curatedSuccessor)){
   if(p.expectedCandidateRevision!==c.revision||p.version!==c.version||p.packageHash!==c.packageHash)throw Error('Successor decision requires exact candidate revision, version and packageHash');
  }
  const canRepropose = type==='candidate.proposed' && (successor||['rejected','install_failed','rolled_back'].includes(c?.state));
  if(states[type]&&(c?.state??null)!==states[type][1]&&!canRepropose&&!(type==='candidate.trialed'&&c?.state==='deferred'))throw Error('Invalid candidate transition');
  if(type==='candidate.deferred'&&(!c||!['proposed','trialed','reviewed'].includes(c.state)||!hasText(p.reason)))throw Error('Cannot defer candidate');
  if(type==='candidate.consolidated'&&(!c||!['proposed','trialed','reviewed'].includes(c.state)||!hasText(p.targetId||p.reason)))throw Error('Consolidation requires existing target or reason');
  if(type==='candidate.install_failed'&&(!c||c.state!=='approved'||!hasText(p.reason)))throw Error('Install failure requires approved candidate and reason');
  if(type==='candidate.reviewed'&&(!hasText(p.reviewer)||p.reviewer!==e.agentDefinitionId||!hasText(p.reason)))throw Error('Review needs named reviewer and reason');
  if(['candidate.trialed','candidate.reviewed','candidate.approved','candidate.installed','candidate.activated','candidate.rolled_back'].includes(type)&&!refs(e))throw Error('Evidence references required');
  if(['candidate.approved','candidate.installed','candidate.rejected','candidate.activated','candidate.retired','candidate.rolled_back'].includes(type)&&!trusted)throw Error('Requires explicit local user decision');
  if(type==='candidate.installed'&&e.source==='user'&&!e.evidenceRefs.some(r=>typeof r==='string'&&r.startsWith('academy-journal:')))throw Error('Installation requires academy-journal evidence');
  if(type==='candidate.rolled_back'&&(!c||!['installed','activated'].includes(c.state)||!hasText(p.reason)))throw Error('Rollback requires installed or activated candidate and reason');
  if(type==='candidate.approved'&&c?.decision!=='recommend_approve')throw Error('Review must recommend approval');
  if(type==='candidate.approved'&&e.agentDefinitionId===c?.proposer&&!trusted)throw Error('Self-approval forbidden');
  if(type==='candidate.approved'&&p.packageHash&&c?.packageHash&&p.packageHash!==c.packageHash)throw Error('Approved packageHash mismatches staged candidate');
  if(type==='candidate.installed'&&c?.approvedHash&&p.packageHash&&p.packageHash!==c.approvedHash)throw Error('Installed packageHash does not match approved hash');
  if(type==='candidate.rejected'&&(!c||!['proposed','trialed','reviewed','approved','installed','deferred','install_failed'].includes(c.state)))throw Error('Candidate cannot be rejected from current state');
  if(type==='candidate.retired'&&c?.state!=='activated')throw Error('Only active candidate can retire');
  if(['candidate.approved','candidate.rejected','candidate.retired','candidate.activated'].includes(type)&&!hasText(p.reason))throw Error('Decision requires reason');
  if(type==='candidate.reviewed'&&(!['recommend_approve','recommend_reject'].includes(p.decision)||p.reviewer===c?.proposer))throw Error('Independent reviewer declaration required');
  if(type==='candidate.activated'&&!hasText(p.hostDefinitionId))throw Error('Record discovered host definition ID');
 }
 if(type==='decree.changed'){
  const d=s.decrees.find(x=>x.id===p.id);
  if(!Number.isInteger(p.version)||p.version!==(d?.version??0)+1||!hasText(p.reason)||!hasText(p.title))throw Error('Decree requires next version, title and reason');
  if(!['draft','review','active','superseded','retired'].includes(p.status))throw Error('Invalid decree state');
  const allowed={draft:['draft','review'],review:['draft','review','active'],active:['review','superseded','retired'],superseded:['review','retired'],retired:['review']};
  if(d?!allowed[d.status]?.includes(p.status):p.status!=='draft')throw Error('Invalid decree transition');
  if(['active','superseded','retired'].includes(p.status)&&(!trusted||!refs(e)))throw Error('User evidence required');
 }
 if(type==='delegation.recorded'){
  if(!hasText(p.reason)||!hasText(p.goal)||!hasText(p.acceptance)||!Array.isArray(p.paths)||p.paths.some(x=>!hasText(x)))throw Error('Incomplete delegation contract');
  if(p.depth!==undefined&&p.depth!==1)throw Error('One delegation layer only');
  if(p.corrections!==undefined&&(!Number.isInteger(p.corrections)||p.corrections<0||p.corrections>2))throw Error('Replan after two corrections');
 }
 if(type==='entity.used'){
  if(!hasText(p.entityId)||!hasText(p.entityHash))throw Error('Entity usage requires entityId and entityHash');
  if(p.entityVersion!==undefined){
   const validInt=Number.isSafeInteger(p.entityVersion)&&p.entityVersion>=1;
   const validSemver=typeof p.entityVersion==='string'&&/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(p.entityVersion);
   if(!validInt&&!validSemver)throw Error('Entity usage entityVersion must be integer >= 1 or semver string');
  }
  if(p.executionMode!==undefined&&!['skill_reference_only','native_subagent','primary_agent_role','service_checker_role','local_service_allowlisted'].includes(p.executionMode)){
   throw Error('Invalid entity executionMode');
  }
  if(p.entityKind==='skill_only'&&p.executionMode==='native_subagent')throw Error('Skill-only entity cannot claim native_subagent execution');
 }
}
