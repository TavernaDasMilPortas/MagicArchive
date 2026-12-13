import {resolveIdentityPin} from './project-identity.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  openProjectActivations,
  readLocalAdminSecret
} from '../apps/local-service/services/project-activation.mjs';
import { id as assertId } from '../packages/domain/index.mjs';
import { writeAtomicSafe, resolveSafeProjectPath } from '../packages/project-kit/safe-path.mjs';

export function canonicalWorkspaceRoot(workspaceRoot) {
  if (!workspaceRoot || typeof workspaceRoot !== 'string') {
    throw Error('WORKSPACE_ROOT_REQUIRED');
  }
  const full = resolve(workspaceRoot);
  if (!existsSync(full)) throw Error(`WORKSPACE_ROOT_NOT_FOUND: ${full}`);
  const st = lstatSync(full);
  if (!st.isDirectory()) throw Error('WORKSPACE_ROOT_NOT_DIRECTORY');
  return realpathSync.native(full);
}

export function computeProjectId(workspaceRoot) {
  const root = canonicalWorkspaceRoot(workspaceRoot);
  const digest = createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 16);
  return `project-${digest}`;
}

// Imported libraries preserve the original ID across a clone path change.
// A non-derived ID is accepted only when the DB row and exact local project
// config agree on the same canonical root. Never guess by basename or alias.
export function resolveWorkspaceProjectId(dataDir,workspaceRoot,expectedProjectId=null){
 const root=canonicalWorkspaceRoot(workspaceRoot),derived=computeProjectId(root);
 const same=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
 let selected=derived;
 const dbPath=dataDir?join(dataDir,'events.sqlite'):null;
 if(dbPath&&existsSync(dbPath)){
  const db=new DatabaseSync(dbPath,{readOnly:true});
  try{
   const hasTable=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='project_activations'").get();
   if(hasTable){
    const rows=db.prepare('SELECT project_id,root_path FROM project_activations WHERE lower(root_path)=lower(?) LIMIT 3').all(root);
    const matches=rows.filter(row=>same(canonicalWorkspaceRoot(row.root_path),root));
    if(matches.length>1)selected=resolveIdentityPin(db,dataDir,root);
    if(matches.length===1){
     selected=matches[0].project_id;if(!/^project-[a-f0-9]{16}$/.test(selected))throw Error('PORTABLE_PROJECT_BINDING_INVALID');
     if(selected!==derived){
      const cfgPath=resolveSafeProjectPath(dataDir,'projects/'+selected+'.json',{allowMissingLeaf:false}).fullPath,st=lstatSync(cfgPath);
      if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>65536)throw Error('PORTABLE_PROJECT_BINDING_INVALID');
      const cfg=JSON.parse(readFileSync(cfgPath,'utf8'));
      if(cfg.projectId!==selected||!same(canonicalWorkspaceRoot(cfg.root),root))throw Error('PORTABLE_PROJECT_BINDING_INVALID');
     }
    }
    const conflict=db.prepare('SELECT root_path FROM project_activations WHERE project_id=?').get(selected);
    if(conflict&&!same(canonicalWorkspaceRoot(conflict.root_path),root))throw Error('PROJECT_ID_ROOT_MISMATCH');
   }
  }finally{db.close();}
 }
 if(expectedProjectId&&expectedProjectId!==selected)throw Error('PROJECT_ID_ROOT_MISMATCH');
 return selected;
}
export function detectLegacyProjectArtifacts(workspaceRoot) {
  let root;
  try {
    root = canonicalWorkspaceRoot(workspaceRoot);
  } catch {
    return { colmeiaPresent: false, magicArchiveV4V5Present: false, workspaceMcpPresent: false, existingSkillsCount: 0 };
  }
  const colmeiaPaths = ['catalogo.json', '.colmeia/catalogo.json'].filter(rel => existsSync(join(root, rel)));
  const guildCatalogPath = existsSync(join(root, 'docs/magicarchive/guild-catalog.json'))
    ? 'docs/magicarchive/guild-catalog.json'
    : null;
  const workspaceMcpPresent = existsSync(join(root, '.agents/mcp_config.json'));
  let existingSkillsCount = 0;
  const skillsDir = join(root, '.agents/skills');
  if (existsSync(skillsDir)) {
    try {
      existingSkillsCount = readdirSync(skillsDir, { withFileTypes: true })
        .filter(d => d.isDirectory() && existsSync(join(skillsDir, d.name, 'SKILL.md')))
        .length;
    } catch {
      existingSkillsCount = 0;
    }
  }
  return {
    colmeiaPresent: colmeiaPaths.length > 0,
    colmeiaPaths,
    magicArchiveV4V5Present: Boolean(guildCatalogPath),
    guildCatalogPath,
    workspaceMcpPresent,
    existingSkillsCount
  };
}

export function provisionActivatedProjectConfig({ dataDir, projectId, rootPath, port = 47831 }) {
  assertId(projectId, 'projectId');
  const root = canonicalWorkspaceRoot(rootPath);
  const computed = resolveWorkspaceProjectId(dataDir,root,projectId);
  if (computed !== projectId) {
    throw Error('PROJECT_ID_ROOT_MISMATCH');
  }
  mkdirSync(join(dataDir, 'projects'), { recursive: true });
  const rel = `projects/${projectId}.json`;
  const cfgPath = join(dataDir, rel);
  let existing = null;
  if (existsSync(cfgPath)) {
    const st = lstatSync(cfgPath);
    if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 65536) {
      throw Error('UNSAFE_PROJECT_CONFIG');
    }
    existing = JSON.parse(readFileSync(cfgPath, 'utf8'));
  }
  const token = typeof existing?.token === 'string' && /^[a-f0-9]{64}$/.test(existing.token)
    ? existing.token
    : randomBytes(32).toString('hex');
  const next = {
    ...(existing ?? {}),
    projectId,
    root,
    data: resolve(dataDir),
    port: Number.isInteger(existing?.port) ? existing.port : port,
    token,
    allowUnityBatchmode: existing?.allowUnityBatchmode ?? false
  };
  writeAtomicSafe(resolve(dataDir), rel, JSON.stringify(next, null, 2) + '\n');
  return { configPath: cfgPath, config: next };
}

export function resolveAuthorizedProject(expectedProjectId, { dataDir, requireHmac = true } = {}) {
  assertId(expectedProjectId, 'expectedProjectId');
  if (!dataDir || !existsSync(dataDir)) {
    throw Error('PROJECT_ACTIVATION_REQUIRED: MagicArchive data directory not initialized');
  }
  const cfgPath = join(dataDir, 'projects', `${expectedProjectId}.json`);
  if (!existsSync(cfgPath)) {
    throw Error('PROJECT_ACTIVATION_REQUIRED: project is not registered/activated locally');
  }
  const st = lstatSync(cfgPath);
  if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 65536) {
    throw Error('UNSAFE_PROJECT_CONFIG');
  }
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
  if (cfg.projectId !== expectedProjectId || typeof cfg.root !== 'string' || !/^[a-f0-9]{64}$/.test(cfg.token ?? '')) {
    throw Error('INVALID_PROJECT_CONFIG');
  }
  const dbPath = join(dataDir, 'events.sqlite');
  if (!existsSync(dbPath)) {
    throw Error('PROJECT_ACTIVATION_REQUIRED: activation database missing');
  }
  const db = new DatabaseSync(dbPath);
  try {
    applyMigrations(db);
    const activations = openProjectActivations(db, { dataDir });
    const verified = activations.verifyActivationGrant(expectedProjectId, cfg.root, { requireHmac });
    return {
      schemaVersion: 2,
      mode: 'activated_project',
      projectId: expectedProjectId,
      config: cfgPath,
      root: canonicalWorkspaceRoot(cfg.root),
      data: resolve(dataDir),
      port: cfg.port ?? 47831,
      activation: verified,
      package: { sourceCommit: cfg.sourceCommit ?? 'activated' }
    };
  } finally {
    db.close();
  }
}

// Only previously granted, reverified local projects. No filesystem paths or tokens.
export function listAuthorizedProjects(dataDir){
 const dir=join(dataDir,'projects');if(!existsSync(dir))return {items:[],truncated:false};
 const entries=readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&/^project-[a-f0-9]{16}\.json$/.test(e.name)).sort((a,b)=>a.name.localeCompare(b.name));
 const items=[];for(const e of entries.slice(0,100)){try{const v=resolveAuthorizedProject(e.name.slice(0,-5),{dataDir});items.push({projectId:v.projectId,label:basename(v.root).slice(0,120)});}catch{/* no revoked, invalid or unverified projects */}}
 return {items,truncated:entries.length>100};
}

export function getProjectActivationSummary(dataDir, { workspaceRoot = null, expectedProjectId = null, port = 47831 } = {}) {
  let root = null;
  let projectId = expectedProjectId ?? null;
  if (workspaceRoot) {
    root = canonicalWorkspaceRoot(workspaceRoot);
    const computed = resolveWorkspaceProjectId(dataDir,root,projectId);
    if (projectId && projectId !== computed) {
      throw Error('PROJECT_ID_ROOT_MISMATCH');
    }
    projectId = computed;
  } else if (projectId) {
    assertId(projectId, 'expectedProjectId');
  } else {
    throw Error('WORKSPACE_ROOT_OR_PROJECT_ID_REQUIRED');
  }

  const legacyDetected = root ? detectLegacyProjectArtifacts(root) : null;
  const dbPath = dataDir ? join(dataDir, 'events.sqlite') : null;
  if (!dataDir || !dbPath || !existsSync(dbPath)) {
    return {
      projectId,
      rootPath: root,
      status: 'unregistered',
      consentExpiresAt: null,
      consentGrantedAt: null,
      legacyDetected,
      localDashboardUrl: `http://127.0.0.1:${port}/`,
      resumeHint: 'Projeto ainda não registrado; chame request_project_consent e peça confirmação local interativa do usuário (sem expor tokens).'
    };
  }
  const db = new DatabaseSync(dbPath);
  try {
    applyMigrations(db);
    const activations = openProjectActivations(db, { dataDir });
    let status = activations.getActivation(projectId, root);
    if(status.status==='consented_active'){
      try{resolveAuthorizedProject(status.projectId,{dataDir});status={...status,localGrantVerified:true};}
      catch(err){
        // The persisted row is history, not a locally verified grant.
        status={...status,recordedStatus:'consented_active',status:'expired',localGrantVerified:false,consentRepairRequired:true,consentError:err.code??'LOCAL_GRANT_UNVERIFIED',resumeHint:'Renove o consentimento local deste mesmo projeto. Não recrie Fundação nem importe credenciais antigas.'};
      }
    }
    const cfgPath = join(dataDir, 'projects', `${projectId}.json`);
    return {
      ...status,
      configPresent: existsSync(cfgPath),
      legacyDetected: legacyDetected ?? (status.rootPath ? detectLegacyProjectArtifacts(status.rootPath) : null),
      localDashboardUrl: `http://127.0.0.1:${status.corePort ?? port}/`
    };
  } finally {
    db.close();
  }
}

export function requestProjectConsentForWorkspace({
  dataDir,
  workspaceRoot,
  action = 'activate_project',
  proposalHash = null,
  previewHash = null,
  port = 47831,
  ttlSeconds = 900
} = {}) {
  if (!dataDir) throw Error('MAGICARCHIVE_DATA_REQUIRED');
  if(!['activate_project','approve_foundation','materialize_foundation','open_repair','revoke_project'].includes(action))throw Error('INVALID_CONSENT_ACTION');
  const root = canonicalWorkspaceRoot(workspaceRoot);
  const projectId = resolveWorkspaceProjectId(dataDir,root);
  const legacyDetected = detectLegacyProjectArtifacts(root);
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  try {
    applyMigrations(db);
    const activations = openProjectActivations(db, { dataDir });
    const req = activations.beginConsentRequest(projectId, root, {
      ttlSeconds,
      action,
      proposalHash,
      previewHash,
      corePort: port
    });
    const { consentNonce: _neverExposeToAgent, ...publicView } = req;
    return {
      ...publicView,
      legacyDetected,
      localDashboardUrl: `http://127.0.0.1:${port}/`,
      consentCommandHint: `MagicArchive-Setup.exe --consent --project-id ${projectId} --project "${root}" --data "${resolve(dataDir)}" --action ${action}`
    };
  } finally {
    db.close();
  }
}

export function confirmActivationFromTrustedLocalUi({
  dataDir,
  projectId,
  workspaceRoot,
  consentNonce,
  adminSecret = null,
  expectedProposalHash = null,
  expectedPreviewHash = null,
  port = 47831
} = {}) {
  if (!dataDir) throw Error('MAGICARCHIVE_DATA_REQUIRED');
  const root = canonicalWorkspaceRoot(workspaceRoot);
  const computed = resolveWorkspaceProjectId(dataDir,root,projectId);
  if (projectId && projectId !== computed) {
    throw Error('CONSENT_PROJECT_MISMATCH');
  }
  const secret = adminSecret ?? readLocalAdminSecret(dataDir);
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  try {
    applyMigrations(db);
    const activations = openProjectActivations(db, { dataDir });
    const confirmed = activations.confirmConsentLocal(computed, root, {
      consentNonce,
      actor: 'local_user',
      adminSecret: secret,
      expectedProposalHash,
      expectedPreviewHash,
      corePort: port
    });
    const { configPath } = provisionActivatedProjectConfig({ dataDir, projectId: computed, rootPath: root, port });
    return {
      ...confirmed,
      configPath,
      legacyDetected: detectLegacyProjectArtifacts(root)
    };
  } finally {
    db.close();
  }
}
