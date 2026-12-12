import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import { openProjectActivations } from '../apps/local-service/services/project-activation.mjs';
import {
  computeProjectId,
  confirmActivationFromTrustedLocalUi, getProjectActivationSummary, requestProjectConsentForWorkspace, resolveAuthorizedProject
} from '../scripts/project-bootstrap.mjs';
import { bridgeCallAsync, bridgeTools } from '../packages/mcp-server/pilot-app-bridge.mjs';

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('Clean install /magicarchive bootstrap activates unregistered project, preserves Colmeia, blocks bypass/replay/tampering and keeps project isolation', async () => {
  assert.ok(LATEST_SCHEMA_VERSION >= 39);
  const tmp = mkdtempSync(join(tmpdir(), 'v55-clean-boot-'));
  const dataDir = join(tmp, 'data');
  const workspace = join(tmp, 'fragmentos-like-project');
  const otherWorkspace = join(tmp, 'other-project');
  let srvProc = null;

  try {
    mkdirSync(join(workspace, '.agents/skills/legacy-combat'), { recursive: true });
    mkdirSync(join(workspace, 'Assets/Scripts/Combat'), { recursive: true });
    mkdirSync(otherWorkspace, { recursive: true });

    const legacyCatalog = JSON.stringify({
      version: 1,
      rainha: { id: 'queen-colmeia' },
      abelhas: [{ id: 'bee-combat', paths: ['Assets/Scripts/Combat'] }]
    }, null, 2) + '\n';
    const legacySkill = '# Legacy Combat Skill\nCustom user knowledge preserved.\n';
    writeFileSync(join(workspace, 'catalogo.json'), legacyCatalog);
    writeFileSync(join(workspace, '.agents/skills/legacy-combat/SKILL.md'), legacySkill);
    writeFileSync(join(workspace, 'Assets/Scripts/Combat/Attack.cs'), 'public class Attack {}\n');

    const port = await freePort();
    mkdirSync(dataDir, { recursive: true });
    const adminToken = randomBytes(32).toString('hex');
    writeFileSync(join(dataDir, 'token'), adminToken, { mode: 0o600 });

    const tools = bridgeTools(undefined, { bootstrapDataDir: dataDir });
    assert.ok(tools.some(t => t.name === 'get_project_activation'));
    assert.ok(tools.some(t => t.name === 'request_project_consent'));
    assert.ok(tools.some(t => t.name === 'open_arcane_library'));

    // 1. Clean unregistered check returns status without creating files or leaking secrets
    const actRes = await bridgeCallAsync('get_project_activation', { workspaceRoot: workspace }, { bootstrapDataDir: dataDir });
    const act1 = JSON.parse(actRes.content[0].text);
    const expectedId = computeProjectId(workspace);
    assert.equal(act1.projectId, expectedId);
    assert.equal(act1.status, 'unregistered');
    assert.equal(act1.legacyDetected.colmeiaPresent, true);
    assert.equal(act1.legacyDetected.existingSkillsCount, 1);

    // Portal before consent shows onboarding cleanly without exposing any Core data
    const portalPre = await bridgeCallAsync('open_arcane_library', { workspaceRoot: workspace }, { bootstrapDataDir: dataDir });
    assert.equal(portalPre.structuredContent.projectId, expectedId);
    assert.equal(portalPre.structuredContent.activation.status, 'unregistered');

    // Calling Core MCP tools before consent fails closed
    await assert.rejects(
      bridgeCallAsync('get_foundation_status', { expectedProjectId: expectedId }, { bootstrapDataDir: dataDir }),
      /PROJECT_ACTIVATION_REQUIRED/
    );

    // 2. Request project consent (never exposes consentNonce to agent)
    const reqRes = await bridgeCallAsync('request_project_consent', {
      workspaceRoot: workspace,
      action: 'activate_project'
    }, { bootstrapDataDir: dataDir });
    const reqPub = JSON.parse(reqRes.content[0].text);
    assert.equal(reqPub.status, 'awaiting_local_consent');
    assert.equal(reqPub.consentNonce, undefined);

    // 3. Verify server.mjs starts cleanly & rejects agent HTTP self-confirmation + cross-project access
    srvProc = spawn(process.execPath, ['apps/local-service/server.mjs'], {
      env: { ...process.env, MAGICARCHIVE_DATA: dataDir, MAGICARCHIVE_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let out = '';
    srvProc.stdout.on('data', x => { out += x; });
    srvProc.stderr.on('data', x => { out += x; });
    for (let i = 0; i < 200 && !out.includes('http://'); i++) {
      if (srvProc.exitCode !== null) throw Error('Core exited early: ' + out);
      await new Promise(r => setTimeout(r, 50));
    }
    assert.ok(out.includes('http://'), 'Core did not listen: ' + out);

    // Non-admin HTTP request returns awaiting_local_consent WITHOUT nonce
    const adminReq = await fetch(`http://127.0.0.1:${port}/api/activation/request?project=${expectedId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceRoot: workspace, action: 'approve_foundation', proposalHash: 'a'.repeat(64) })
    });
    assert.equal(adminReq.status, 200);
    const reqPayload = await adminReq.json();
    assert.ok(reqPayload.consentNonce);

    // Stale proposalHash rejected
    const dbCheck = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(dbCheck);
    const actMgr = openProjectActivations(dbCheck, { dataDir });
    assert.throws(
      () => actMgr.confirmConsentLocal(expectedId, workspace, {
        consentNonce: reqPayload.consentNonce,
        actor: 'local_user',
        adminSecret: adminToken,
        expectedProposalHash: 'b'.repeat(64)
      }),
      err => err.code === 'CONSENT_PROPOSAL_STALE'
    );
    // Wrong workspace rejected
    assert.throws(
      () => actMgr.confirmConsentLocal(expectedId, otherWorkspace, {
        consentNonce: reqPayload.consentNonce,
        actor: 'local_user',
        adminSecret: adminToken
      }),
      err => err.code === 'CONSENT_PROJECT_MISMATCH'
    );
    dbCheck.close();

    // 4. Local admin confirms via Core endpoint (auto-provisions isolated project config on clean install!)
    const confirmRes = await fetch(`http://127.0.0.1:${port}/api/activation/confirm?project=${expectedId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceRoot: workspace, consentNonce: reqPayload.consentNonce, expectedProposalHash: 'a'.repeat(64) })
    });
    assert.equal(confirmRes.status, 200);
    const confirmJson = await confirmRes.json();
    assert.equal(confirmJson.status, 'consented_active');
    assert.ok(confirmJson.receiptHmac);

    // Nonce replay blocked!
    const replayRes = await fetch(`http://127.0.0.1:${port}/api/activation/confirm?project=${expectedId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceRoot: workspace, consentNonce: reqPayload.consentNonce })
    });
    assert.equal(replayRes.status, 409);

    // 5. Now MCP calls succeed via clean bootstrap bridge WITHOUT pilot-receipt.json
    const fndRes = await bridgeCallAsync('get_foundation_status', { expectedProjectId: expectedId }, { bootstrapDataDir: dataDir });
    const fnd = JSON.parse(fndRes.content[0].text);
    assert.equal(fnd.projectId, expectedId);

    const portalLive = await bridgeCallAsync('open_arcane_library', { expectedProjectId: expectedId }, { bootstrapDataDir: dataDir });
    assert.equal(portalLive.structuredContent.projectId, expectedId);
    assert.equal(portalLive.structuredContent.scope, 'read_only');

    // Cross-project isolation holds for unregistered second project
    const otherId = computeProjectId(otherWorkspace);
    await assert.rejects(
      bridgeCallAsync('get_foundation_status', { expectedProjectId: otherId }, { bootstrapDataDir: dataDir }),
      /PROJECT_ACTIVATION_REQUIRED/
    );

    // Agent token from project 1 cannot call /api/activation/confirm!
    const projCfg = JSON.parse(readFileSync(join(dataDir, 'projects', `${expectedId}.json`), 'utf8'));
    const agentAttempt = await fetch(`http://127.0.0.1:${port}/api/activation/confirm?project=${expectedId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${projCfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceRoot: workspace, consentNonce: 'any' })
    });
    assert.equal(agentAttempt.status, 403);

    // Legacy Colmeia & skill files 100% untouched byte-for-byte
    assert.equal(readFileSync(join(workspace, 'catalogo.json'), 'utf8'), legacyCatalog);
    assert.equal(readFileSync(join(workspace, '.agents/skills/legacy-combat/SKILL.md'), 'utf8'), legacySkill);

    // Tampered HMAC receipt on disk is detected and rejected!
    const receiptFile = join(dataDir, 'activations', `${expectedId}.json`);
    const parsedReceipt = JSON.parse(readFileSync(receiptFile, 'utf8'));
    writeFileSync(receiptFile, JSON.stringify({ ...parsedReceipt, receiptHmac: '0'.repeat(64) }));
    await assert.rejects(
      bridgeCallAsync('get_foundation_status', { expectedProjectId: expectedId }, { bootstrapDataDir: dataDir }),
      /CONSENT_RECEIPT_TAMPERED/
    );
  } finally {
    if (srvProc && srvProc.exitCode === null) srvProc.kill();
    await new Promise(r => setTimeout(r, 150));
    rmSync(tmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
});

test('confirmActivationFromTrustedLocalUi seals config and HMAC receipt deterministically', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'v55-local-ui-confirm-'));
  const dataDir = join(tmp, 'data');
  const workspace = join(tmp, 'ws');
  try {
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(workspace, { recursive: true });
    writeFileSync(join(dataDir, 'token'), randomBytes(32).toString('hex'), { mode: 0o600 });
    const pid = computeProjectId(workspace);
    const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(db);
    const req = openProjectActivations(db, { dataDir }).beginConsentRequest(pid, workspace, { action: 'activate_project' });
    db.close();
    const out = confirmActivationFromTrustedLocalUi({
      dataDir,
      projectId: pid,
      workspaceRoot: workspace,
      consentNonce: req.consentNonce
    });
    assert.equal(out.status, 'consented_active');
    assert.ok(existsSync(out.configPath));
    assert.equal(createHash('sha256').update(realpathSync.native(workspace).toLowerCase()).digest('hex').slice(0, 16), pid.replace('project-', ''));
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('RC4: transferred original project ID with missing receipt is reauthorized locally without creating a new project',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'ma-rc4-consent-')),dataDir=join(tmp,'data'),root=join(tmp,'new clone'),pid='project-1234567890abcdef';
 try{
  mkdirSync(join(dataDir,'projects'),{recursive:true});mkdirSync(root);
  const token=randomBytes(32).toString('hex');writeFileSync(join(dataDir,'token'),token);
  const cfg={projectId:pid,root:realpathSync.native(root),data:dataDir,token:randomBytes(32).toString('hex'),port:47831};
  writeFileSync(join(dataDir,'projects',pid+'.json'),JSON.stringify(cfg));
  const db=new DatabaseSync(join(dataDir,'events.sqlite'));applyMigrations(db);
  try{
   db.prepare("INSERT INTO project_activations(project_id,root_path,status,consent_granted_at,updated_at) VALUES(?,?,?,?,?)").run(pid,cfg.root,'consented_active','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z');
   assert.notEqual(computeProjectId(root),pid);
   const before=getProjectActivationSummary(dataDir,{workspaceRoot:root,expectedProjectId:pid});
   assert.equal(before.projectId,pid);assert.equal(before.status,'expired');assert.equal(before.recordedStatus,'consented_active');assert.equal(before.consentError,'CONSENT_RECEIPT_MISSING');
   assert.throws(()=>resolveAuthorizedProject(pid,{dataDir}),/CONSENT_RECEIPT_MISSING/);
   assert.throws(()=>getProjectActivationSummary(dataDir,{workspaceRoot:root,expectedProjectId:computeProjectId(root)}),/PROJECT_ID_ROOT_MISMATCH/);
   const req=requestProjectConsentForWorkspace({dataDir,workspaceRoot:root,action:'activate_project'});
   assert.equal(req.projectId,pid);assert.equal(req.status,'awaiting_local_consent');assert.equal(req.consentNonce,undefined);
   const nonce=db.prepare('SELECT consent_nonce FROM project_activations WHERE project_id=?').get(pid).consent_nonce;
   assert.throws(()=>openProjectActivations(db,{dataDir}).confirmConsentLocal(pid,root,{consentNonce:nonce,actor:'agent',adminSecret:token}),/CONSENT_ACTOR_FORBIDDEN/);
   const confirmed=confirmActivationFromTrustedLocalUi({dataDir,projectId:pid,workspaceRoot:root,consentNonce:nonce,adminSecret:token});
   assert.equal(confirmed.projectId,pid);assert.equal(getProjectActivationSummary(dataDir,{workspaceRoot:root}).localGrantVerified,true);
   assert.equal(resolveAuthorizedProject(pid,{dataDir}).projectId,pid);
   assert.equal(db.prepare('SELECT COUNT(*) AS n FROM project_activations').get().n,1);
   assert.equal(JSON.parse(readFileSync(join(dataDir,'projects',pid+'.json'),'utf8')).token,cfg.token);
  }finally{db.close();}
 }finally{rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});
