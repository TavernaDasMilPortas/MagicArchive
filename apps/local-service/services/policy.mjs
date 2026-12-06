import {digest,fail} from '../../../packages/domain/commands.mjs';
// This policy applies to the new operation broker only. Legacy routes retain
// their existing explicit checks until migrated; no claim of OS isolation.
const rules=Object.freeze({
 'workspace.inspect':Object.freeze({risk:'R0',effect:'bounded_read',roles:Object.freeze(['local_user','project_agent'])}),
 'operation.reconcile_readonly':Object.freeze({risk:'R1',effect:'discard_interrupted_result',roles:Object.freeze(['local_user'])})
});
const definition={version:1,rules,profile:'cooperative',default:'deny',automaticPromotion:false};
export const policyDigest=digest(definition);
export function authorizeOperation(ctx,kind){
 const rule=Object.hasOwn(rules,kind)?rules[kind]:null;
 if(!rule||!rule.roles.includes(ctx?.kind))fail('POLICY_DENIED','Operation not granted by current broker policy',403);
 return {version:definition.version,digest:policyDigest,risk:rule.risk,effect:rule.effect,profile:definition.profile};
}
