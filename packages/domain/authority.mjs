// Ingress classification is a transport boundary, not an OS sandbox.
// No source, actor name or authority marker received from JSON confers privilege.
const AGENT_REPORTS = new Set([
  'session.started','session.ended','run.started','run.finished','run.failed',
  'task.planned','task.assigned','task.blocked','task.completed',
  'plan.registered','checkpoint.reported','candidate.proposed','candidate.trialed',
  'candidate.reviewed','candidate.deferred','candidate.consolidated',
  'decree.changed','question.opened','question.acknowledged','question.closed',
  'help.requested','help.opinion_recorded','help.resolved','incident.reported',
  'delegation.recorded','dossier.reviewed','entity.used'
]);
const HOOK_OBSERVATIONS = new Set([
  'session.started','session.ended','checkpoint.host_stopped',
  'tool.started','tool.finished','tool.failed','connection.lost','connection.restored'
]);
export function assertAgentIngress(event) {
  if (!event || event.source !== 'agent' || !AGENT_REPORTS.has(event.eventType)) {
    throw new Error('Event not permitted at agent ingress');
  }
}
export function assertHookIngress(event) {
  if (!event || event.source !== 'hook' || !HOOK_OBSERVATIONS.has(event.eventType)
      || (event.runId ?? 'unattributed') !== 'unattributed'
      || (event.agentDefinitionId ?? 'unattributed') !== 'unattributed') {
    throw new Error('Event not permitted at observational hook ingress');
  }
}
export function isCoreReceipt(event) {
  return event?.source === 'checker' && event.authority === 'core_receipt_v1'
    && Array.isArray(event.evidenceRefs) && event.evidenceRefs.length > 0;
}
export function isHumanAcceptance(event) {
  return event?.source === 'user' && event.authority === 'local_user_decision_v1'
    && Array.isArray(event.evidenceRefs) && event.evidenceRefs.length > 0;
}
export function isAcceptedCheckpoint(event) {
  return isCoreReceipt(event) || isHumanAcceptance(event)
    || (event?.source === 'demo' && event.payload?.demoValidated === true
      && event.evidenceRefs?.length > 0);
}
