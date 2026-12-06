import {id} from '../../../packages/domain/index.mjs';

// This creates an identity, not a filesystem grant. Only an authenticated
// project registration workflow may bind a root to it.
export function ensureProjectScope(db, projectId) {
 id(projectId,'projectId');
 const scopeId='project:'+projectId;
 db.prepare("INSERT OR IGNORE INTO scopes(scope_id,kind) VALUES(?,'project')").run(scopeId);
 db.prepare("INSERT OR IGNORE INTO projects(project_id,scope_id,state) VALUES(?,?,'unbound')").run(projectId,scopeId);
 const row=db.prepare("SELECT p.scope_id,s.kind FROM projects p JOIN scopes s ON s.scope_id=p.scope_id WHERE p.project_id=?").get(projectId);
 if(!row||row.scope_id!==scopeId||row.kind!=='project')throw Error('Project scope identity conflict');
 return scopeId;
}
