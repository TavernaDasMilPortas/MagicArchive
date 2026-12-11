import {fail} from '../../../packages/domain/commands.mjs';

// Call in the transaction persisting the new intent. Uncertain work remains
// fenced across restarts and across projects and entry points.
export function requireForgeExecutionIdle(db){
 const trial=db.prepare("SELECT 1 FROM forge_sandbox_trials WHERE json_extract(body,'$.status') IN ('running','recovery_required') LIMIT 1").get();
 const use=db.prepare("SELECT 1 FROM forge_mission_uses a WHERE a.revision=(SELECT MAX(b.revision) FROM forge_mission_uses b WHERE b.project_id=a.project_id AND b.use_id=a.use_id) AND json_extract(a.body,'$.state') IN ('running','recovery_required') LIMIT 1").get();
 const probe=db.prepare("SELECT 1 FROM arsenal_promotion_attempts WHERE state IN ('running','recovery_required') LIMIT 1").get();
 if(trial||use||probe)fail('RECOVERY_REQUIRED','Another sandbox execution is active or requires reconciliation',409);
}
