import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, rmSync,lstatSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash, id } from '../../domain/index.mjs';
import { resolveSafeProjectPath,ensureSafeDirectory } from '../safe-path.mjs';
import {archivePaths,observedArchivePaths} from './promotion-paths.mjs';
import { renderTemplate } from './templates.mjs';

function resolveTarget(projectRoot, relPath) {
  return resolveSafeProjectPath(projectRoot, relPath).fullPath;
}

function writeAtomic(targetPath, content) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmp = targetPath + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, content, typeof content === 'string' ? 'utf8' : undefined);
  renameSync(tmp, targetPath);
}

function stagingRoot(dataDir, projectId, candidateId) {
  return join(dataDir, 'staging', id(projectId, 'projectId'), id(candidateId, 'candidateId'));
}

function journalFile(dataDir, projectId) {
  return join(dataDir, 'academy-journal', id(projectId, 'projectId'), 'journal.json');
}

function readJournal(dataDir, projectId) {
  const f = journalFile(dataDir, projectId);
  if (!existsSync(f)) return [];
  return JSON.parse(readFileSync(f, 'utf8'));
}

function appendJournal(dataDir, projectId, entry) {
  const f = journalFile(dataDir, projectId);
  const items = readJournal(dataDir, projectId);
  items.push(entry);
  writeAtomic(f, JSON.stringify(items, null, 2) + '\n');
  return entry;
}

function computePackageHash({ candidateId, version, role, targetKind, baseHashes, files }) {
  const sortedBase = Object.keys(baseHashes ?? {})
    .sort()
    .map(k => [k, baseHashes[k] ?? null]);
  const sortedFiles = [...files]
    .sort((a, b) => a.relativePath.localeCompare(b.relativePath))
    .map(f => ({ relativePath: f.relativePath, sha256: f.sha256 }));
  return hash(JSON.stringify({
    candidateId,
    version,
    role,
    targetKind,
    baseHashes: sortedBase,
    files: sortedFiles
  }));
}

export function findSimilarSpecialists(catalog, candidate) {
  const agents = Array.isArray(catalog?.agents) ? catalog.agents : Array.isArray(catalog) ? catalog : [];
  const tags = new Set([
    ...(candidate.competencies ?? []),
    ...(candidate.triggers ?? []),
    ...(candidate.tags ?? []),
    ...String(candidate.title ?? '').toLowerCase().split(/\W+/).filter(w => w.length > 2)
  ].map(x => String(x).toLowerCase()));
  const paths = new Set((candidate.paths ?? []).map(p => String(p).toLowerCase()));

  const matches = [];
  for (const a of agents) {
    const reasons = [];
    let score = 0;
    if (candidate.role && a.role === candidate.role) {
      score += 2;
      reasons.push('same role (' + a.role + ')');
    }
    const aTokens = new Set([
      ...(a.competencies ?? []),
      ...(a.triggers ?? []),
      ...String(a.title ?? '').toLowerCase().split(/\W+/).filter(w => w.length > 2),
      ...String(a.description ?? '').toLowerCase().split(/\W+/).filter(w => w.length > 3)
    ].map(x => String(x).toLowerCase()));

    const sharedTags = [...tags].filter(t => aTokens.has(t));
    if (sharedTags.length) {
      score += sharedTags.length * 2;
      reasons.push('overlapping terms: ' + sharedTags.slice(0, 5).join(', '));
    }

    const aPaths = (a.paths ?? []).map(p => String(p).toLowerCase());
    const sharedPaths = [...paths].filter(p => aPaths.some(ap => ap === p || p.startsWith(ap.replace(/\/+$/,'')+'/') || ap.startsWith(p.replace(/\/+$/,'')+'/')));
    if (sharedPaths.length) {
      score += sharedPaths.length * 4;
      reasons.push('overlapping paths: ' + sharedPaths.slice(0, 3).join(', '));
    }

    if (score >= 3) {
      matches.push({
        id: a.id,
        title: a.title,
        role: a.role,
        scope: a.scope,
        score,
        reasons,
        suggestion: 'Consider reusing or updating existing specialist instead of creating a duplicate.'
      });
    }
  }
  return matches.sort((a, b) => b.score - a.score || (a.id<b.id?-1:a.id>b.id?1:0));
}

function buildDiff(projectRoot, fileEntries, baseHashes = {}) {
  return fileEntries.map(f => {
    const target = resolveTarget(projectRoot, f.relativePath);
    const exists = existsSync(target);
    const currentContent = exists ? readFileSync(target, 'utf8') : null;
    const currentHash = currentContent !== null ? hash(currentContent) : null;
    const expectedBase = baseHashes[f.relativePath] ?? null;
    const conflict = expectedBase !== undefined && expectedBase !== currentHash && currentHash !== f.sha256;
    return {
      relativePath: f.relativePath,
      action: !exists ? 'create' : currentHash === f.sha256 ? 'unchanged' : 'modify',
      currentHash,
      stagedHash: f.sha256,
      conflict,
      preview: f.content.slice(0, 1200)
    };
  });
}

export function prepareCandidate(dataDir, projectId, projectRoot, spec, catalog = []) {
  id(projectId, 'projectId');
  const rendered = renderTemplate(spec);
  id(rendered.candidateId, 'candidateId');
  const baseDir = stagingRoot(dataDir, projectId, rendered.candidateId);
  mkdirSync(baseDir, { recursive: true });

  const existingVersions = readdirSync(baseDir)
    .map(n => n.match(/^v(\d+)$/)?.[1])
    .filter(Boolean)
    .map(Number);
  const version = spec.version ?? ((existingVersions.length ? Math.max(...existingVersions) : 0) + 1);
  if (!Number.isInteger(version) || version < 1) {
    throw new Error('Invalid candidate version: ' + version);
  }
  const verDir = join(baseDir, 'v' + version);
  if (existsSync(verDir)) {
    throw new Error(`Staged version v${version} already exists for ${rendered.candidateId}; cannot overwrite approved/staged package`);
  }
  mkdirSync(verDir, { recursive: true });

  const baseHashes = {};
  for (const f of rendered.files) {
    const target = resolveTarget(projectRoot, f.relativePath);
    baseHashes[f.relativePath] = existsSync(target) ? hash(readFileSync(target, 'utf8')) : null;
    const stagedPath = join(verDir, 'files', f.relativePath);
    writeAtomic(stagedPath, f.content);
  }

  const packageHash = computePackageHash({
    candidateId: rendered.candidateId,
    version,
    role: rendered.role,
    targetKind: rendered.targetKind,
    baseHashes,
    files: rendered.files
  });

  const similarSpecialists = findSimilarSpecialists(catalog, {
    ...spec,
    role: rendered.role,
    title: rendered.title
  });

  const manifest = {
    schemaVersion: 1,
    projectId,
    candidateId: rendered.candidateId,
    version,
    role: rendered.role,
    targetKind: rendered.targetKind,
    title: rendered.title,
    scope: rendered.scope,
    portableNote: rendered.portableNote,
    packageHash,
    baseHashes,
    files: rendered.files.map(({ content, ...meta }) => meta),
    similarSpecialists,
    createdAt: new Date().toISOString()
  };

  writeAtomic(join(verDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const diff = buildDiff(projectRoot, rendered.files, baseHashes);
  return { manifest, diff };
}

// Exact local snapshot staging, not generated template and not an install.
// Caller binds the expected bytes to the reviewed preview.
export function stageObservedBaseline(dataDir,projectId,projectRoot,{candidateId,targetKind,role,version,files}){
 const allowed=observedArchivePaths(targetKind,candidateId).sort();
 if(JSON.stringify(files.map(f=>f.relativePath).sort())!==JSON.stringify(allowed)||!Number.isSafeInteger(version)||version<1)throw Error('Invalid observed baseline bundle');
 const baseRel='staging/'+id(projectId,'projectId')+'/'+id(candidateId,'candidateId');
 const dir=ensureSafeDirectory(dataDir,baseRel),target=resolveSafeProjectPath(dataDir,baseRel+'/v'+version).fullPath;
 if(existsSync(target))throw Error('Observed baseline staging version already exists');
 const entries=files.map(f=>{
  const full=resolveTarget(projectRoot,f.relativePath),stat=lstatSync(full);
  if(!stat.isFile()||stat.nlink!==1||stat.size>262144)throw Error('Unsafe baseline artifact');
  const bytes=readFileSync(full),content=bytes.toString('utf8');
  if(!Buffer.from(content).equals(bytes)||hash(bytes)!==f.sha256)throw Error('Observed baseline changed');
  return {relativePath:f.relativePath,sha256:f.sha256,bytes:bytes.length,content};
 });
 if(entries.reduce((n,f)=>n+f.bytes,0)>262144)throw Error('Baseline budget exceeded');
 const baseHashes=Object.fromEntries(entries.map(f=>[f.relativePath,f.sha256]));
 const packageHash=computePackageHash({candidateId,version,role,targetKind,baseHashes,files:entries});
 const manifest={schemaVersion:1,projectId,candidateId,version,role,targetKind,title:candidateId,scope:'project',packageHash,baseHashes,files:entries.map(({content,...meta})=>meta),similarSpecialists:[],createdAt:new Date().toISOString(),observedBaseline:true};
 const tmp=join(dir,'.baseline-'+randomUUID());mkdirSync(tmp);
 try{
  for(const e of entries)writeAtomic(join(tmp,'files',e.relativePath),e.content);
  writeAtomic(join(tmp,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  for(const e of entries)if(hash(readFileSync(resolveTarget(projectRoot,e.relativePath)))!==e.sha256)throw Error('Observed baseline changed before staging');
  if(existsSync(target))throw Error('Observed baseline staging version already exists');
  renameSync(tmp,target);
 }catch(e){rmSync(tmp,{recursive:true,force:true});throw e}
 return manifest;
}
// Review-only successor derived from exact archived/live predecessor bytes.
// No project files are written; publish the complete immutable staging bundle.
export function planExactSuccessor(projectRoot,parent,files){
 const candidateId=id(parent.entityId,'candidateId'),version=parent.version+1,role=parent.role,targetKind=parent.kind;
 if(!Number.isSafeInteger(version)||version<2)throw Error('Invalid successor version');
 const paths=archivePaths(targetKind,candidateId).sort();
 if(!Array.isArray(files)||JSON.stringify(files.map(f=>f.relativePath).sort())!==JSON.stringify(paths)||JSON.stringify(parent.files.map(f=>f.path).sort())!==JSON.stringify(paths))throw Error('Exact complete successor bundle required');
 const entries=files.map(f=>{
  if(typeof f.content!=='string'||!f.content.trim()||Buffer.byteLength(f.content,'utf8')>262144)throw Error('Invalid successor artifact content');
  return {relativePath:f.relativePath,content:f.content,sha256:hash(f.content),bytes:Buffer.byteLength(f.content,'utf8')};
 });
 if(entries.reduce((n,f)=>n+f.bytes,0)>262144)throw Error('Successor package exceeds archive budget');
 const baseHashes={};
 for(const f of parent.files){
  const full=resolveSafeProjectPath(projectRoot,f.path,{allowMissingLeaf:false}).fullPath,stat=lstatSync(full);
  if(!stat.isFile()||stat.nlink!==1||stat.size>262144||hash(readFileSync(full))!==f.sha256)throw Error('Archived predecessor no longer matches workspace: '+f.path);
  baseHashes[f.path]=f.sha256;
 }
 if(entries.every(f=>f.sha256===baseHashes[f.relativePath]))throw Error('No changes in successor');
 const packageHash=computePackageHash({candidateId,version,role,targetKind,baseHashes,files:entries});
 return {candidateId,version,role,targetKind,packageHash,baseHashes,entries,diff:buildDiff(projectRoot,entries,baseHashes)};
}
export function stageExactSuccessor(dataDir,projectId,projectRoot,parent,files,expectedPackageHash){
 const plan=planExactSuccessor(projectRoot,parent,files);
 if(plan.packageHash!==expectedPackageHash)throw Error('Successor package changed');
 const {candidateId,version,role,targetKind,packageHash,baseHashes,entries}=plan;
 const baseRel='staging/'+id(projectId,'projectId')+'/'+candidateId;
 const dir=ensureSafeDirectory(dataDir,baseRel),target=resolveSafeProjectPath(dataDir,baseRel+'/v'+version).fullPath;
 if(existsSync(target)){
  const old=readEvaluationPackage(dataDir,projectId,candidateId,version,packageHash);
  return {manifest:old.manifest,diff:plan.diff,replayed:true};
 }
 const manifest={schemaVersion:1,projectId,candidateId,version,role,targetKind,title:candidateId,scope:'project',packageHash,baseHashes,files:entries.map(({content,...f})=>f),similarSpecialists:[],createdAt:new Date().toISOString()};
 const tmp=join(dir,'.successor-'+randomUUID());mkdirSync(tmp);
 try{
  for(const f of entries)writeAtomic(join(tmp,'files',f.relativePath),f.content);
  writeAtomic(join(tmp,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  if(planExactSuccessor(projectRoot,parent,files).packageHash!==packageHash)throw Error('Baseline changed before staging');
  if(existsSync(target))throw Error('Successor version already staged');
  renameSync(tmp,target);
 }catch(e){rmSync(tmp,{recursive:true,force:true});throw e}
 return {manifest,diff:plan.diff,replayed:false};
}
function loadStaged(dataDir, projectId, candidateId, version) {
  id(projectId, 'projectId');
  id(candidateId, 'candidateId');
  const baseDir = stagingRoot(dataDir, projectId, candidateId);
  if (!existsSync(baseDir)) throw new Error('No staged package for candidate ' + candidateId);
  const versions = readdirSync(baseDir)
    .map(n => n.match(/^v(\d+)$/)?.[1])
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b);
  if (!versions.length) throw new Error('No staged versions for candidate ' + candidateId);
  const targetVer = version ?? versions.at(-1);
  if (!Number.isInteger(targetVer) || targetVer < 1) throw new Error('Invalid version: ' + targetVer);
  const verDir = join(baseDir, 'v' + targetVer);
  const manifestPath = join(verDir, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error('Staged version not found: v' + targetVer);
  const safeManifest=resolveSafeProjectPath(dataDir,'staging/'+projectId+'/'+candidateId+'/v'+targetVer+'/manifest.json',{allowMissingLeaf:false}).fullPath;
  const stat=lstatSync(safeManifest);if(!stat.isFile()||stat.nlink!==1||stat.size>256000)throw Error('Unsafe staged manifest');
  const manifest = JSON.parse(readFileSync(safeManifest, 'utf8'));
  if(manifest.projectId!==projectId||manifest.candidateId!==candidateId||manifest.version!==targetVer||!Array.isArray(manifest.files)||manifest.files.length>100||new Set(manifest.files.map(f=>f.relativePath)).size!==manifest.files.length)throw Error('Invalid staged manifest identity');
  let total=0;
  const files = manifest.files.map(meta => {
    const stagedFile = resolveSafeProjectPath(dataDir,'staging/'+projectId+'/'+candidateId+'/v'+targetVer+'/files/'+meta.relativePath,{allowMissingLeaf:false}).fullPath;
    const stat=lstatSync(stagedFile);if(!stat.isFile()||stat.nlink!==1||stat.size>512000||(total+=stat.size)>2000000)throw Error('Staged file budget exceeded');
    const content = readFileSync(stagedFile, 'utf8');
    if(hash(content)!==meta.sha256)throw Error('Staged package integrity check failed; package tampered');
    return {
      ...meta,
      content,
      actualSha256: hash(content)
    };
  });
  const computedHash = computePackageHash({
    candidateId: manifest.candidateId,
    version: manifest.version,
    role: manifest.role,
    targetKind: manifest.targetKind,
    baseHashes: manifest.baseHashes,
    files: files.map(f => ({ relativePath: f.relativePath, sha256: f.actualSha256 }))
  });
  return { manifest, files, integrityOk: computedHash === manifest.packageHash, computedHash };
}

export function readEvaluationPackage(dataDir,projectId,candidateId,version,expectedHash){
 const staged=loadStaged(dataDir,projectId,candidateId,version);
 if(!staged.integrityOk||staged.computedHash!==expectedHash)throw Error('Evaluation package hash mismatch');
 return staged;
}

export function getCandidateDiff(dataDir, projectId, projectRoot, candidateId, version) {
  const { manifest, files, integrityOk, computedHash } = loadStaged(dataDir, projectId, candidateId, version);
  const diff = buildDiff(projectRoot, files, manifest.baseHashes);
  return { manifest, integrityOk, computedHash, diff };
}

// The journal may have been transferred from a different installation. Never
// follow a historical absolute path; operation identity is the portable key.
function snapshotFor(dataDir, projectId, op) {
  const rel='academy-journal/'+id(projectId,'projectId')+'/snapshots/'+id(op.operationId,'operationId');
  const snapshotDir=resolveSafeProjectPath(dataDir,rel,{allowMissingLeaf:false}).fullPath;
  const manifestPath=resolveSafeProjectPath(snapshotDir,'_snapshot.json',{allowMissingLeaf:false}).fullPath;
  const snapshotManifest=JSON.parse(readFileSync(manifestPath,'utf8'));
  if(!Array.isArray(snapshotManifest)||!Array.isArray(op.files)||snapshotManifest.length!==op.files.length||
     new Set(snapshotManifest.map(x=>x.relativePath)).size!==snapshotManifest.length||
     snapshotManifest.some(x=>!op.files.some(f=>f.relativePath===x.relativePath)))
    throw Error('Snapshot manifest does not match journal operation');
  if(op.snapshotHash&&hash(JSON.stringify(snapshotManifest))!==op.snapshotHash)throw Error('Snapshot manifest hash mismatch');
  return {snapshotDir,snapshotManifest};
}
function revertFromSnapshot(projectRoot, snapshotDir, snapshotManifest, writtenPaths = null) {
  // Validate all backup bytes and targets before making the first change.
  const restores=[];
  for (const item of snapshotManifest) {
    if (writtenPaths && !writtenPaths.has(item.relativePath)) continue;
    const target=resolveTarget(projectRoot,item.relativePath);
    if(typeof item.existed!=='boolean')throw Error('Invalid snapshot state');
    let content=null;
    if(item.existed){
      const backup=resolveSafeProjectPath(snapshotDir,item.relativePath,{allowMissingLeaf:false}).fullPath;
      const st=lstatSync(backup);
      if(!st.isFile()||st.nlink!==1)throw Error('Unsafe snapshot backup');
      content=readFileSync(backup);
      if(hash(content)!==item.priorHash)throw Error('Snapshot backup hash mismatch: '+item.relativePath);
    }else if(item.priorHash!==null)throw Error('Invalid absent snapshot hash');
    restores.push({item,target,content});
  }
  for (const {item,target,content} of restores) {
    if (item.existed) {
      writeAtomic(target, content);
    } else if (existsSync(target)) {
      rmSync(target, { force: true });
    }
  }
}

export function installCandidate(dataDir, projectId, projectRoot, candidateId, opts = {}) {
  const { manifest, files, integrityOk } = loadStaged(dataDir, projectId, candidateId, opts.version);
  if (!integrityOk) throw new Error('Staged package integrity check failed; package tampered');
  if(['custom_agent','dossier'].includes(manifest.targetKind)){
    const g=opts.promotionGate;
    if(!g||g.kind!==manifest.targetKind||g.version!==manifest.version||g.packageHash!==manifest.packageHash||!['gateHash','receiptHash','snapshotHash'].every(k=>/^[a-f0-9]{64}$/.test(g[k]??'')))throw Error('Domain-specific promotion gate required; this archive is review-only');
    if(opts.overwriteConflicts===true)throw Error('Domain-specific successor cannot force overwrite');
  }
  if (!opts.expectedHash || opts.expectedHash !== manifest.packageHash) {
    throw new Error('Approval hash mismatch; package changed after approval or expectedHash missing');
  }

  const diff = buildDiff(projectRoot, files, manifest.baseHashes);
  const conflicts = diff.filter(d => d.conflict);
  if (conflicts.length && !opts.overwriteConflicts) {
    throw new Error('Target modified externally since staging: ' + conflicts.map(c => c.relativePath).join(', '));
  }

  // A reviewed replacement must still match the exact baseline, including
  // the case where a file already equals the candidate (unrecorded effect).
  if(opts.promotionGate&&diff.some(f=>f.currentHash!==manifest.baseHashes[f.relativePath]))throw Error('Promotion baseline changed before installation');
  const operationId = 'op-' + randomUUID().slice(0, 12);
  const snapshotDir = join(dataDir, 'academy-journal', id(projectId, 'projectId'), 'snapshots', operationId);
  mkdirSync(snapshotDir, { recursive: true });

  const snapshotManifest = [];
  for (const f of files) {
    const target = resolveTarget(projectRoot, f.relativePath);
    const existed = existsSync(target);
    let priorHash = null;
    if (existed) {
      const priorContent = readFileSync(target);
      priorHash = hash(priorContent);
      const snapFile = join(snapshotDir, f.relativePath);
      mkdirSync(dirname(snapFile), { recursive: true });
      writeFileSync(snapFile, priorContent);
    }
    snapshotManifest.push({ relativePath: f.relativePath, existed, priorHash });
  }
  writeAtomic(join(snapshotDir, '_snapshot.json'), JSON.stringify(snapshotManifest, null, 2) + '\n');
  const snapshotHash=hash(JSON.stringify(snapshotManifest));
  if(opts.promotionGate&&snapshotManifest.some(f=>f.priorHash!==manifest.baseHashes[f.relativePath]))throw Error('Promotion baseline changed during snapshot');

  appendJournal(dataDir, projectId, {
    operationId,
    type: 'install_pending',
    candidateId: manifest.candidateId,
    version: manifest.version,
    packageHash: manifest.packageHash,
    foundationOperationId: opts.foundationOperationId ?? null,
    ...(opts.promotionGate?{promotionGate:opts.promotionGate}:{}),
    actor: opts.actor ?? 'local-user',
    files: files.map(f => ({ relativePath: f.relativePath, sha256: f.sha256 })),
    snapshotDir,
    snapshotHash,
    at: new Date().toISOString()
  });

  const writtenPaths = new Set();
  try {
    for (let idx = 0; idx < files.length; idx++) {
      const f = files[idx];
      const target = resolveTarget(projectRoot, f.relativePath);
      writeAtomic(target, f.content);
      writtenPaths.add(f.relativePath);
      if (typeof opts._afterWriteFile === 'function') {
        opts._afterWriteFile(f.relativePath, idx);
      }
      const writtenHash = hash(readFileSync(target, 'utf8'));
      if (writtenHash !== f.sha256) {
        throw new Error(`Post-write verification mismatch on ${f.relativePath}`);
      }
    }
  } catch (err) {
    revertFromSnapshot(projectRoot, snapshotDir, snapshotManifest, writtenPaths);
    appendJournal(dataDir, projectId, {
      operationId: 'fail-' + randomUUID().slice(0, 12),
      type: 'install_reverted',
      targetOperationId: operationId,
      candidateId: manifest.candidateId,
      version: manifest.version,
      error: err.message,
      at: new Date().toISOString()
    });
    throw err;
  }

  return appendJournal(dataDir, projectId, {
    operationId,
    type: 'install',
    candidateId: manifest.candidateId,
    version: manifest.version,
    packageHash: manifest.packageHash,
    foundationOperationId: opts.foundationOperationId ?? null,
    ...(opts.promotionGate?{promotionGate:opts.promotionGate}:{}),
    actor: opts.actor ?? 'local-user',
    files: files.map(f => ({ relativePath: f.relativePath, sha256: f.sha256 })),
    snapshotDir,
    snapshotHash,
    at: new Date().toISOString()
  });
}

export function recoverPendingAcademyJournal(dataDir, projectId, projectRoot) {
  const journal = readJournal(dataDir, projectId);
  const completed = new Set(
    journal
      .filter(x => x.type === 'install' || x.type === 'install_reverted' || x.type === 'install_recovered')
      .map(x => x.targetOperationId ?? x.operationId)
  );
  const recovered = [];
  for (const op of journal) {
    if (op.type !== 'install_pending' || completed.has(op.operationId)) continue;
    const {snapshotDir,snapshotManifest}=snapshotFor(dataDir,projectId,op);
    const written=new Set();
    for(const item of snapshotManifest){
      const target=resolveTarget(projectRoot,item.relativePath);
      const current=existsSync(target)?hash(readFileSync(target)):null;
      if(current===item.priorHash)continue;
      if(current!==op.files.find(f=>f.relativePath===item.relativePath)?.sha256)throw Error('Pending Academy recovery conflict: '+item.relativePath);
      written.add(item.relativePath);
    }
    revertFromSnapshot(projectRoot,snapshotDir,snapshotManifest,written);
    const entry = appendJournal(dataDir, projectId, {
      operationId: 'rec-' + randomUUID().slice(0, 12),
      type: 'install_recovered',
      targetOperationId: op.operationId,
      candidateId: op.candidateId,
      version: op.version,
      at: new Date().toISOString()
    });
    recovered.push(entry);
  }
  return recovered;
}

export function rollbackCandidate(dataDir, projectId, projectRoot, operationId, opts = {}) {
  const journal = readJournal(dataDir, projectId);
  const op = journal.find(x => x.operationId === operationId && x.type === 'install');
  if (!op) throw new Error('Unknown install operation: ' + operationId);
  if (journal.some(x => x.type === 'rollback' && x.targetOperationId === operationId)) {
    throw new Error('Operation already rolled back: ' + operationId);
  }

  const {snapshotDir,snapshotManifest}=snapshotFor(dataDir,projectId,op);

  // Detect post-install user customizations before touching any target file
  const conflicts = [];
  for (const f of op.files ?? []) {
    const target = resolveTarget(projectRoot, f.relativePath);
    const currentHash = existsSync(target) ? hash(readFileSync(target, 'utf8')) : null;
    if (currentHash !== f.sha256) {
      conflicts.push({
        relativePath: f.relativePath,
        expectedInstalledHash: f.sha256,
        currentHash
      });
    }
  }
  if (conflicts.length && opts.force !== true) {
    const err = new Error('Rollback conflict: installed files were modified after installation (' + conflicts.map(c => c.relativePath).join(', ') + ')');
    err.code = 'ROLLBACK_CONFLICT';
    err.conflicts = conflicts;
    throw err;
  }

  // The journal exposes the predecessor bytes actually restored, rather
  // than inferring an earlier active host definition.
  revertFromSnapshot(projectRoot, snapshotDir, snapshotManifest);
  const restoredFiles=snapshotManifest.map(f=>({relativePath:f.relativePath,sha256:f.priorHash}));
  for(const f of restoredFiles){const target=resolveTarget(projectRoot,f.relativePath);if((existsSync(target)?hash(readFileSync(target)):null)!==f.sha256)throw Error('Rollback verification failed: '+f.relativePath);}

  return appendJournal(dataDir, projectId, {
    operationId: 'rb-' + randomUUID().slice(0, 12),
    type: 'rollback',
    targetOperationId: operationId,
    candidateId: op.candidateId,
    version: op.version,
    packageHash:op.packageHash,
    restoredFiles,
    ...(op.promotionGate?{promotionGate:op.promotionGate}:{}),
    reason: String(opts.reason ?? 'User requested rollback'),
    actor: opts.actor ?? 'local-user',
    at: new Date().toISOString()
  });
}

export function listAcademyJournal(dataDir, projectId) {
  return readJournal(dataDir, projectId);
}
