import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {startTransferPortal} from '../scripts/library-transfer-portal.mjs';
import { DatabaseSync } from 'node:sqlite';
import {digest} from '../packages/domain/commands.mjs';
import { openStore } from '../apps/local-service/store.mjs';
import { openMissions } from '../apps/local-service/services/missions.mjs';
import { openPortableProjectIdentities, rebindProjectRoot } from '../packages/project-kit/project-identity.mjs';
import { exportLibraryBundle, importLibraryBundle, inspectLibraryReconciliation, stageLibraryReconciliation } from '../packages/project-kit/portability/library-bundle.mjs';

function makeSourceLibrary(baseDir) {
  const pc1Data = join(baseDir, 'pc1-data');
  const pc1Root = join(baseDir, 'pc1-old-path', 'Fragmentos');
  const pid = 'project-1122334455667788';
  const oldToken = '9'.repeat(64);
  const adminToken = '8'.repeat(64);

  mkdirSync(join(pc1Data, 'projects'), { recursive: true });
  mkdirSync(join(pc1Data, 'staging', 'artifice-pas'), { recursive: true });
  mkdirSync(join(pc1Data, 'queue'), { recursive: true });
  mkdirSync(join(pc1Root, 'Assets'), { recursive: true });
  writeFileSync(join(pc1Root, 'Assets', 'Core.cs'), 'public class Core {}\n');
  writeFileSync(join(pc1Data, 'token'), adminToken + '\n');
  writeFileSync(join(pc1Data, 'staging', 'artifice-pas', 'SKILL.md'), '# Pixel Art Studio v2\n');
  writeFileSync(join(pc1Data, 'queue', 'pending-hook.json'), JSON.stringify({ eventId: 'h1', sessionId: 's1' }));

  const store = openStore(join(pc1Data, 'events.sqlite'));
  try {
    const ids = openPortableProjectIdentities(store.db);
    const ident = ids.initialize(pid, pc1Root, { confirm: true });
    const now = new Date().toISOString();
    store.db.prepare('INSERT INTO project_activations(project_id, root_path, status, consent_granted_at, updated_at) VALUES(?,?,?,?,?)')
      .run(pid, pc1Root, 'active', now, now);

    const missions = openMissions(store.db, {
      baselineFor: () => ({ gitHead: 'a'.repeat(40), status: 'observed', commit: 'a'.repeat(40), dirtyDigest: 'b'.repeat(64) }),
      inspectFile: () => ({ exists: false })
    });
    const userCtx = { kind: 'local_user', principalId: 'local-user', projectId: pid };
    const created = missions.create(userCtx, {
      objective: 'Portable mission preserved across PCs',
      scope: { included: ['Assets'], excluded: [] }
    }, 'port-m1');

    writeFileSync(join(pc1Data, 'projects', `${pid}.json`), JSON.stringify({
      projectId: pid,
      root: pc1Root,
      data: pc1Data,
      port: 47831,
      token: oldToken,
      projectUuid: ident.identity.projectUuid
    }));

    return { pc1Data, pc1Root, pid, oldToken, adminToken, projectUuid: ident.identity.projectUuid, missionId: created.missionId };
  } finally {
    store.close();
  }
}

test('M0.6 / R-V6-11: full export excludes secrets, imports to new PC path with source offline, preserves IDs & rotates credentials', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m06-port-'));
  try {
    const src = makeSourceLibrary(dir);
    const bundleDir = join(dir, 'portable-bundle');

    const exported = exportLibraryBundle({ dataDir: src.pc1Data, targetDir: bundleDir });
    assert.equal(exported.bundleManifest.credentialsExcluded, true);
    assert.equal(exported.bundleManifest.pendingQueueCount, 1);
    assert.equal(exported.bundleManifest.projectBindings[0].projectId, src.pid);
    assert.equal(exported.bundleManifest.projectBindings[0].projectUuid, src.projectUuid);

    // Ensure source tokens/secrets NEVER appear in bundle-manifest or files
    const manifestTxt = readFileSync(join(bundleDir, 'bundle-manifest.json'), 'utf8');
    assert.equal(manifestTxt.includes(src.oldToken), false);
    assert.equal(manifestTxt.includes(src.adminToken), false);
    assert.equal(existsSync(join(bundleDir, 'local', 'token')), false);
    assert.equal(existsSync(join(bundleDir, 'local', 'projects')), false);

    // Simulate source PC offline by deleting source root and dataDir before import
    rmSync(src.pc1Root, { recursive: true, force: true });
    rmSync(src.pc1Data, { recursive: true, force: true });

    // Target PC has project cloned at a completely different path
    const pc2Data = join(dir, 'pc2-data');
    const pc2Root = join(dir, 'E_Drive_Clone', 'FragmentosTCC');
    mkdirSync(join(pc2Root, 'Assets'), { recursive: true });
    writeFileSync(join(pc2Root, 'Assets', 'Core.cs'), 'public class Core {}\n');

    // Dry-run first
    const dry = importLibraryBundle({
      bundleDir,
      dataDir: pc2Data,
      rootOverrides: { [src.pid]: pc2Root },
      confirm: false
    });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.ready, true);
    assert.equal(dry.rebinds.length, 1);
    assert.equal(dry.projectFilesRestored,false);

    // Confirm import
    const imported = importLibraryBundle({
      bundleDir,
      dataDir: pc2Data,
      rootOverrides: { [src.pid]: pc2Root },
      confirm: true
    });
    assert.equal(imported.imported, true);
    assert.equal(imported.rebinds[0].projectId, src.pid);
    assert.equal(imported.rebinds[0].projectUuid, src.projectUuid);
    assert.equal(imported.projectFilesRestored,false);
    assert.equal(existsSync(join(pc2Root,'docs','magicarchive','project-identity.json')),false,'offline import does not write workspace files');
    assert.ok(imported.rebinds[0].legacyRootAliases.length >= 1);
    assert.equal(existsSync(join(pc2Data, 'staging', 'artifice-pas', 'SKILL.md')), true);
    assert.equal(existsSync(join(pc2Data, 'queue', 'pending-hook.json')), true);

    // Fresh local credentials generated (never oldToken/adminToken)
    const newProjCfg = JSON.parse(readFileSync(join(pc2Data, 'projects', `${src.pid}.json`), 'utf8'));
    assert.notEqual(newProjCfg.token, src.oldToken);
    assert.match(newProjCfg.token, /^[a-f0-9]{64}$/);
    const newAdminToken = readFileSync(join(pc2Data, 'token'), 'utf8').trim();
    assert.notEqual(newAdminToken, src.adminToken);

    // Mission ID and project_activations.root_path preserved & officially rebound
    const store2 = openStore(join(pc2Data, 'events.sqlite'));
    try {
      const missions2 = openMissions(store2.db, { baselineFor: () => ({}), inspectFile: () => ({}) });
      const readM = missions2.read({ kind: 'local_user', principalId: 'local-user', projectId: src.pid }, src.missionId);
      assert.equal(readM.missionId, src.missionId);
      const act = store2.db.prepare('SELECT root_path FROM project_activations WHERE project_id=?').get(src.pid);
      assert.equal(act.root_path.toLowerCase(), pc2Root.toLowerCase());
    } finally {
      store2.close();
    }
  } finally {
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 50 }); } catch (e) { if (e?.code !== 'EPERM' && e?.code !== 'EBUSY') throw e; }
  }
});

test('M0.6 / R-V6-11: rejects tampered bundle, traversal, occupied target, UUID collision, downgrade and rolls back mid-import failure', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m06-neg-'));
  try {
    const src = makeSourceLibrary(dir);
    const bundleDir = join(dir, 'bundle');
    exportLibraryBundle({ dataDir: src.pc1Data, targetDir: bundleDir });

    const pc2Root = join(dir, 'pc2-root');
    mkdirSync(pc2Root, { recursive: true });

    // 1. Occupied target without allowOverwrite -> dryRun ready=false, confirm throws TARGET_LIBRARY_OCCUPIED
    const occupiedDry = importLibraryBundle({
      bundleDir,
      dataDir: src.pc1Data,
      rootOverrides: { [src.pid]: pc2Root },
      confirm: false
    });
    assert.equal(occupiedDry.ready, false);
    assert.ok(occupiedDry.conflicts.some(c => c.code === 'TARGET_LIBRARY_OCCUPIED'));
    assert.throws(
      () => importLibraryBundle({ bundleDir, dataDir: src.pc1Data, rootOverrides: { [src.pid]: pc2Root }, confirm: true }),
      err => err.code === 'TARGET_LIBRARY_OCCUPIED'
    );

    // 2. UUID collision on target root
    const collidingRoot = join(dir, 'colliding-root');
    mkdirSync(join(collidingRoot, 'docs', 'magicarchive'), { recursive: true });
    writeFileSync(join(collidingRoot, 'docs', 'magicarchive', 'project-identity.json'), JSON.stringify({
      schemaVersion: 1,
      projectUuid: '00000000-0000-4000-8000-000000000099'
    }));
    const collisionDry = importLibraryBundle({
      bundleDir,
      dataDir: join(dir, 'fresh-collision'),
      rootOverrides: { [src.pid]: collidingRoot },
      confirm: false
    });
    assert.equal(collisionDry.ready, false);
    assert.ok(collisionDry.conflicts.some(c => c.code === 'PROJECT_IDENTITY_CONFLICT'));

    // 3. Downgrade rejection (target DB schema > bundle schema)
    const newerTarget = join(dir, 'newer-target');
    mkdirSync(newerTarget, { recursive: true });
    const ndb = new DatabaseSync(join(newerTarget, 'events.sqlite'));
    ndb.exec('PRAGMA user_version = 999');
    ndb.close();
    const downDry = importLibraryBundle({
      bundleDir,
      dataDir: newerTarget,
      rootOverrides: { [src.pid]: pc2Root },
      allowOverwrite: true,
      confirm: false
    });
    assert.equal(downDry.ready, false);
    assert.ok(downDry.conflicts.some(c => c.code === 'DOWNGRADE_REJECTED'));

    // 4. Mid-import failure rollback preserves pre-existing target data intact
    const existingTarget = join(dir, 'existing-target');
    mkdirSync(existingTarget, { recursive: true });
    writeFileSync(join(existingTarget, 'token'), 'preexisting-token\n');
    const preDb = openStore(join(existingTarget, 'events.sqlite'));
    preDb.close();
    assert.throws(
      () => importLibraryBundle({
        bundleDir,
        dataDir: existingTarget,
        rootOverrides: { [src.pid]: pc2Root },
        allowOverwrite: true,
        confirm: true,
        _failAfterDbCopy: true
      }),
      err => err.code === 'SIMULATED_MID_IMPORT_FAILURE'
    );
    assert.equal(readFileSync(join(existingTarget, 'token'), 'utf8'), 'preexisting-token\n');

    // Extra files must never be copied merely because their parent directory
    // was listed. A valid manifest is not an authorization for extra bytes.
    const extra=join(bundleDir,'local','staging','artifice-pas','unlisted.txt');
    writeFileSync(extra,'not in manifest');
    assert.throws(()=>importLibraryBundle({bundleDir,dataDir:join(dir,'extra-target'),confirm:false}),e=>e.code==='BUNDLE_UNLISTED_FILE');
    rmSync(extra);
    assert.throws(()=>importLibraryBundle({bundleDir,dataDir:join(bundleDir,'new-data'),confirm:false}),e=>e.code==='BUNDLE_PATH_UNSAFE');

    // Rollback restores a pre-existing receipt, and a failed validation
    // leaves the destination untouched.
    writeFileSync(join(existingTarget,'last-library-import.json'),'old receipt');
    assert.throws(()=>importLibraryBundle({
      bundleDir,dataDir:existingTarget,rootOverrides:{[src.pid]:pc2Root},
      allowOverwrite:true,confirm:true,_failAfterDbCopy:true
    }),e=>e.code==='SIMULATED_MID_IMPORT_FAILURE');
    assert.equal(readFileSync(join(existingTarget,'last-library-import.json'),'utf8'),'old receipt');

    // 5. Tampered staged file digest rejected before any write
    writeFileSync(join(bundleDir, 'local', 'staging', 'artifice-pas', 'SKILL.md'), '# TAMPERED\n');
    assert.throws(
      () => importLibraryBundle({
        bundleDir,
        dataDir: join(dir, 'tamper-target'),
        rootOverrides: { [src.pid]: pc2Root },
        confirm: false
      }),
      err => err.code === 'BUNDLE_TAMPERED'
    );

    // 6. Path traversal in manifest rejected
    const badBundle = join(dir, 'bad-bundle');
    mkdirSync(badBundle, { recursive: true });
    cpSync(join(bundleDir, 'sqlite'), join(badBundle, 'sqlite'), { recursive: true });
    const origLib = JSON.parse(readFileSync(join(bundleDir, 'library-manifest.json'), 'utf8'));
    origLib.files[0].destination = '../escape.txt';
    writeFileSync(join(badBundle, 'library-manifest.json'), JSON.stringify(origLib));
    const origBundle = JSON.parse(readFileSync(join(bundleDir, 'bundle-manifest.json'), 'utf8'));
    origBundle.libraryManifestSha256 = createHash('sha256').update(readFileSync(join(badBundle, 'library-manifest.json'))).digest('hex');
    writeFileSync(join(badBundle, 'bundle-manifest.json'), JSON.stringify(origBundle));
    assert.throws(
      () => importLibraryBundle({ bundleDir: badBundle, dataDir: join(dir, 'trav-target'), confirm: false }),
      err => err.code === 'BUNDLE_PATH_UNSAFE'
    );

    // 7. Rebind requires explicit confirm=true
    const dbOnly = openStore(join(dir, 'rebind-db.sqlite'));
    try {
      assert.throws(
        () => rebindProjectRoot(dbOnly.db, { dataDir: dir, projectId: src.pid, newRoot: pc2Root, confirm: false }),
        err => err.code === 'LOCAL_CONFIRMATION_REQUIRED'
      );
    } finally {
      dbOnly.close();
    }
  } finally {
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 50 }); } catch (e) { if (e?.code !== 'EPERM' && e?.code !== 'EBUSY') throw e; }
  }
});

test('CLOSE-17: offline transfer CLI requires every root and exact preview, preserves existing library',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-v6-transfer-cli-'));
 try{
  const src=makeSourceLibrary(dir),bundle=join(dir,'cli-bundle'),dest=join(dir,'cli-target'),root=join(dir,'clone'),map=join(dir,'roots.json');
  mkdirSync(root);
  const run=(action,data,extra=[])=>spawnSync(process.execPath,['scripts/library-transfer.mjs',action,'--data',data,'--bundle',bundle,...extra],{encoding:'utf8',timeout:30000});
  const exported=run('export',src.pc1Data);
  assert.equal(exported.status,0,exported.stderr);
  rmSync(src.pc1Data,{recursive:true,force:true});
  rmSync(src.pc1Root,{recursive:true,force:true});
  const missing=run('preview',dest);assert.equal(missing.status,0,missing.stderr);assert.equal(JSON.parse(missing.stdout).ready,false);
  writeFileSync(map,JSON.stringify({[src.pid]:root}));
  const preview=run('preview',dest,['--roots',map]);assert.equal(preview.status,0,preview.stderr);
  const p=JSON.parse(preview.stdout);assert.equal(p.ready,true);assert.equal(p.fullyBound,true);assert.match(p.previewHash,/^[a-f0-9]{64}$/);
  const denied=run('import',dest,['--roots',map,'--expected-preview-hash','0'.repeat(64)]);assert.notEqual(denied.status,0);assert.equal(existsSync(dest),false);
  const imported=run('import',dest,['--roots',map,'--expected-preview-hash',p.previewHash]);assert.equal(imported.status,0,imported.stderr);
  const result=JSON.parse(imported.stdout);assert.equal(result.imported,true);assert.equal(result.projectFilesRestored,false);
  const cfg=JSON.parse(readFileSync(join(dest,'projects',src.pid+'.json'),'utf8'));
  assert.notEqual(cfg.token,src.oldToken);assert.ok(!imported.stdout.includes(cfg.token));
  const repeated=run('import',dest,['--roots',map,'--expected-preview-hash',p.previewHash]);assert.notEqual(repeated.status,0);
  assert.equal(JSON.parse(readFileSync(join(dest,'projects',src.pid+'.json'),'utf8')).token,cfg.token);
 }finally{rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});

test('N7.A.10 J19: native JSON transfer preserves source and clone, requires reviewed preview and rotates credentials',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-native-transfer-'));
 try{
  const src=makeSourceLibrary(dir),bundle=join(dir,'bundle'),dest=join(dir,'target'),root=join(dir,'clone');
  mkdirSync(root);writeFileSync(join(root,'human.txt'),'preserve clone');
  const sourceConfig=readFileSync(join(src.pc1Data,'projects',src.pid+'.json'),'utf8');
  const sourceSkill=readFileSync(join(src.pc1Data,'staging','artifice-pas','SKILL.md'),'utf8');
  const sourceQueue=readFileSync(join(src.pc1Data,'queue','pending-hook.json'),'utf8');
  const run=input=>spawnSync(process.execPath,['scripts/library-transfer-native.mjs'],{input:JSON.stringify(input),encoding:'utf8',timeout:30000,windowsHide:true});
  const exp={action:'export',data:src.pc1Data,bundle};
  assert.notEqual(run(exp).status,0);assert.equal(existsSync(bundle),false);
  const exported=run({...exp,confirm:true});assert.equal(exported.status,0,exported.stderr);
  assert.equal(JSON.parse(exported.stdout).sourcePreserved,true);
  const input={data:dest,bundle,roots:{[src.pid]:root}};
  const pre=run({action:'preview',...input});assert.equal(pre.status,0,pre.stderr);
  const preview=JSON.parse(pre.stdout);assert.equal(preview.ready,true);
  assert.notEqual(run({action:'import',...input,confirm:true,previewHash:'0'.repeat(64)}).status,0);
  assert.notEqual(run({action:'import',...input,previewHash:preview.previewHash}).status,0);
  assert.equal(existsSync(dest),false);
  const applied=run({action:'import',...input,confirm:true,previewHash:preview.previewHash});assert.equal(applied.status,0,applied.stderr);
  const receipt=JSON.parse(applied.stdout);assert.equal(receipt.imported,true);assert.equal(receipt.projectFilesRestored,false);
  const cfg=JSON.parse(readFileSync(join(dest,'projects',src.pid+'.json'),'utf8'));
  assert.notEqual(cfg.token,src.oldToken);assert(!applied.stdout.includes(cfg.token));assert(!exported.stdout.includes(src.oldToken));
  assert.equal(readFileSync(join(src.pc1Data,'projects',src.pid+'.json'),'utf8'),sourceConfig);
  assert.equal(readFileSync(join(src.pc1Data,'staging','artifice-pas','SKILL.md'),'utf8'),sourceSkill);
  assert.equal(readFileSync(join(src.pc1Data,'queue','pending-hook.json'),'utf8'),sourceQueue);
  assert.equal(readFileSync(join(root,'human.txt'),'utf8'),'preserve clone');
  assert.notEqual(run({action:'import',...input,confirm:true,previewHash:preview.previewHash}).status,0);
 }finally{rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});

test('CLOSE-21: offline transfer portal uses exact preview, root bindings and authenticated loopback POST',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-v6-transfer-ui-'));
 const portal=await startTransferPortal();
 try{
  const src=makeSourceLibrary(dir),bundle=join(dir,'bundle'),dest=join(dir,'target'),root=join(dir,'clone');
  mkdirSync(root);
  const base=portal.origin;
  const send=(payload,overrides={})=>fetch(base+'/api/transfer',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+portal.token,'Origin':base,...overrides},body:JSON.stringify(payload)});
  assert.equal((await fetch(base)).status,200);
  assert.equal((await send({action:'export',data:src.pc1Data,bundle,confirm:true},{Authorization:'Bearer wrong'})).status,403);
  assert.equal((await send({action:'export',data:src.pc1Data,bundle,confirm:true},{Origin:'https://example.invalid'})).status,403);
  assert.equal(existsSync(bundle),false);
  const exported=await send({action:'export',data:src.pc1Data,bundle,confirm:true});
  assert.equal(exported.status,200,await exported.clone().text());
  const missing=await send({action:'preview',data:dest,bundle,roots:{}});
  assert.equal(missing.status,200);assert.equal((await missing.json()).ready,false);
  const input={data:dest,bundle,roots:{[src.pid]:root}};
  const pre=await send({action:'preview',...input});
  assert.equal(pre.status,200);const result=await pre.json();assert.equal(result.ready,true);
  assert.equal((await send({action:'import',...input,confirm:true,previewHash:'0'.repeat(64)})).status,409);
  assert.equal(existsSync(dest),false);
  const imported=await send({action:'import',...input,confirm:true,previewHash:result.previewHash});
  assert.equal(imported.status,200,await imported.clone().text());
  const receipt=await imported.json();assert.equal(receipt.imported,true);assert.equal(receipt.projectFilesRestored,false);
  const config=JSON.parse(readFileSync(join(dest,'projects',src.pid+'.json'),'utf8'));
  assert.notEqual(config.token,src.oldToken);assert.equal(JSON.stringify(receipt).includes(config.token),false);
  assert.equal((await send({action:'import',...input,confirm:true,previewHash:result.previewHash})).status,409);
 }finally{await portal.close();rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});


test('N6.10–12: schema 44 preferences are preserved and reconciliation stages exact selected file pairs without touching clones',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-v6-n6-'));
 try{
  const src=makeSourceLibrary(dir),sourceDoc=join(src.pc1Root,'README.md');
  writeFileSync(sourceDoc,'# From PC 1\n');
  const store=openStore(join(src.pc1Data,'events.sqlite'));
  let expected;
  try{
   const settings={autonomy:'balanced',efficiency:'balanced',theme:'arcane',nativeParallelWorkers:1,defaultModel:{modelId:'test-model',effort:'high'},specialistModels:[],taskModels:[]};
   const body={projectId:src.pid,revision:1,settings,priorHash:'a'.repeat(64),reason:'private fixture',at:new Date().toISOString(),actor:'local-user'};
   expected=digest(body);
   store.db.prepare('INSERT INTO project_operational_settings VALUES(?,?,?,?)').run(src.pid,1,JSON.stringify(body),expected);
  }finally{store.close();}
  const bundleDir=join(dir,'bundle'),dataDir=join(dir,'target'),clone=join(dir,'clone');
  mkdirSync(clone);writeFileSync(join(clone,'README.md'),'# Human PC 2 edits\n');
  const exported=exportLibraryBundle({dataDir:src.pc1Data,targetDir:bundleDir});
  assert.equal(exported.bundleManifest.operationalSettings['events.sqlite'].revisions,1);
  assert.equal(JSON.stringify(exported.bundleManifest).includes('private fixture'),false);
  const input={bundleDir,dataDir,rootOverrides:{[src.pid]:clone},requireEmptyDestination:true};
  const preview=importLibraryBundle(input);
  assert.equal(preview.ready,true);
  assert.throws(()=>importLibraryBundle({...input,confirm:true,expectedManifestHash:'0'.repeat(64)}),/manifest changed/i);
  const imported=importLibraryBundle({...input,confirm:true,expectedManifestHash:preview.bundleManifestHash});
  assert.equal(imported.transferReceipt.operationalSettings['events.sqlite'].revisions,1);
  const db=new DatabaseSync(join(dataDir,'events.sqlite'),{readOnly:true});
  try{assert.equal(db.prepare('SELECT body_hash FROM project_operational_settings WHERE project_id=?').get(src.pid).body_hash,expected)}finally{db.close();}
  const comparison=inspectLibraryReconciliation({bundleDir,dataDir}),row=comparison.files.find(x=>x.path==='README.md');
  assert.equal(row.status,'different');
  const reviewDir=join(dir,'review'),stage={bundleDir,dataDir,reviewDir,selection:[row.id],confirm:true,expectedPreviewHash:comparison.previewHash};
  writeFileSync(join(clone,'README.md'),'# Changed after preview\n');
  assert.throws(()=>stageLibraryReconciliation(stage),/changed|stale/i);
  const updated=inspectLibraryReconciliation({bundleDir,dataDir});
  const receipt=stageLibraryReconciliation({...stage,expectedPreviewHash:updated.previewHash});
  assert.equal(receipt.cloneFilesModified,false);
  assert.equal(readFileSync(join(reviewDir,'from-bundle',src.pid,'README.md'),'utf8'),'# From PC 1\n');
  assert.equal(readFileSync(join(reviewDir,'from-clone',src.pid,'README.md'),'utf8'),'# Changed after preview\n');
  assert.equal(readFileSync(join(clone,'README.md'),'utf8'),'# Changed after preview\n');
  assert.equal(readFileSync(sourceDoc,'utf8'),'# From PC 1\n');
 }finally{rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:50});}
});
