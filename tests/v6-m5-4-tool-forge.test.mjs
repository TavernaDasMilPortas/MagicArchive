import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { openStore } from '../apps/local-service/store.mjs';
import { openToolForge } from '../apps/local-service/services/tool-forge.mjs';
import { openForgeTrials } from '../apps/local-service/services/forge-trials.mjs';
import { openForgeMissionUse } from '../apps/local-service/services/forge-mission-use.mjs';
import { openArsenal } from '../apps/local-service/services/arsenal.mjs';
import { digest } from '../packages/domain/commands.mjs';
import { ensureProjectScope } from '../apps/local-service/services/scopes.mjs';

test('M5.4 / P07-P11 / BL01 / R-V6-09: Tool Forge verifyPackageGate & recommendArsenalPromotion enforce hash/disposition/multi-mission evidence without automatic promotion', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m5-4-'));
  const st = openStore(join(dir, 'db'));

  try {
    const user = { projectId: 'proj_m54', kind: 'local_user', principalId: 'local-user' };
    const agent = { ...user, kind: 'project_agent', principalId: 'agent:proj_m54' };
    const schema = { type: 'object', properties: { n: { type: 'integer' } }, required: ['n'], additionalProperties: false };
    const file = (path, content) => ({
      path,
      content,
      sha256: createHash('sha256').update(content).digest('hex')
    });

    const forge = openToolForge(st.db);
    const t = forge.stage(agent, {
      expectedVersion: 0,
      manifest: {
        toolId: 'pure_add',
        title: 'Pure Add',
        purpose: 'Add one',
        runtime: 'node',
        entrypoint: 'run.mjs',
        origin: 'fixture',
        license: 'MIT',
        dependencies: [],
        permissions: { readPaths: [], writePaths: [], network: false },
        risk: 'R0',
        timeoutMs: 1000,
        maxMemoryMiB: 64,
        inputSchema: schema,
        outputSchema: schema,
        tests: ['test.mjs']
      },
      files: [file('run.mjs', 'export const run=x=>({n:x.n+1});'), file('test.mjs', '// fixture')]
    });

    // 1. Package gate checks exact hash and executionAuthorized=false
    const gateOk = forge.verifyPackageGate(agent, {
      toolId: 'pure_add',
      version: 1,
      expectedPackageHash: t.packageHash
    });
    assert.equal(gateOk.integrityVerified, true);
    assert.equal(gateOk.executionAuthorized, false);
    assert.equal(gateOk.requiresSandboxAndHumanReview, true);

    assert.throws(() => forge.verifyPackageGate(agent, {
      toolId: 'pure_add',
      version: 1,
      expectedPackageHash: 'f'.repeat(64)
    }), { code: 'REVISION_CONFLICT' });

    // 2. Multi-mission use & Arsenal recommendation gate
    const plan = { version: 1, hash: 'a'.repeat(64), baseline: { status: 'observed', commit: 'b'.repeat(40) } };
    const missions = { read: () => ({ plan, state: 'planned' }) };
    const sandboxFor = () => ({
      execute: async (_pkg, x) => ({
        status: 'observed',
        isolationVerified: true,
        evidence: { environmentHash: 'env' },
        output: { n: x.n + 1 }
      })
    });
    const configFor = () => ({ enabled: true });

    const trials = openForgeTrials(st.db, { forge, configFor, sandboxFor });
    const s = trials.prepare(user, {
      suiteId: 's_m54',
      expectedVersion: 0,
      toolId: 'pure_add',
      toolVersion: 1,
      expectedPackageHash: t.packageHash,
      cases: [
        { id: 'd', split: 'development', critical: false, input: { n: 1 }, expected: { n: 2 } },
        { id: 'h', split: 'heldout', critical: true, input: { n: 2 }, expected: { n: 3 } }
      ]
    });
    const trial = await trials.run(user, {
      trialId: 't_m54',
      suiteId: 's_m54',
      suiteVersion: 1,
      expectedSuiteHash: s.suiteHash,
      confirmLocalSandbox: true
    });

    const svc = openForgeMissionUse(st.db, { forge, trials, missions, configFor, sandboxFor });
    const useOne = svc.propose(agent, {
      useId: 'u1',
      missionId: 'm1',
      planVersion: 1,
      planHash: plan.hash,
      toolId: 'pure_add',
      toolVersion: 1,
      packageHash: t.packageHash,
      input: { n: 5 },
      purpose: 'first mission'
    });
    const app1 = svc.review(user, {
      useId: useOne.useId,
      expectedRevision: useOne.revision,
      expectedUseHash: useOne.useHash,
      trialId: trial.trialId,
      trialHash: trial.trialHash,
      confirmSourceLicenseAndInput: true,
      reason: 'ok'
    });
    await svc.execute(user, { useId: app1.useId, expectedRevision: app1.revision, expectedUseHash: app1.useHash });

    // Only 1 distinct mission -> not yet eligible for Arsenal promotion
    const recOne = svc.recommendArsenalPromotion(user, {
      toolId: 'pure_add',
      toolVersion: 1,
      expectedPackageHash: t.packageHash,
      minDistinctMissions: 2
    });
    assert.equal(recOne.distinctMissions, 1);
    assert.equal(recOne.eligibleForHumanPromotion, false);
    assert.equal(recOne.promotionAuthorized, false);
    assert.throws(()=>svc.recommendArsenalPromotion(user,{toolId:'pure_add',toolVersion:1,expectedPackageHash:t.packageHash,minDistinctMissions:1}),{code:'INVALID_INPUT'});

    // 2nd distinct mission -> eligibleForHumanPromotion=true, still promotionAuthorized=false
    const useTwo = svc.propose(agent, {
      useId: 'u2',
      missionId: 'm2',
      planVersion: 1,
      planHash: plan.hash,
      toolId: 'pure_add',
      toolVersion: 1,
      packageHash: t.packageHash,
      input: { n: 9 },
      purpose: 'second mission'
    });
    const app2 = svc.review(user, {
      useId: useTwo.useId,
      expectedRevision: useTwo.revision,
      expectedUseHash: useTwo.useHash,
      trialId: trial.trialId,
      trialHash: trial.trialHash,
      confirmSourceLicenseAndInput: true,
      reason: 'ok'
    });
    await svc.execute(user, { useId: app2.useId, expectedRevision: app2.revision, expectedUseHash: app2.useHash });

    const recTwo = svc.recommendArsenalPromotion(user, {
      toolId: 'pure_add',
      toolVersion: 1,
      expectedPackageHash: t.packageHash,
      minDistinctMissions: 2
    });
    assert.equal(recTwo.distinctMissions, 2);
    assert.equal(recTwo.eligibleForHumanPromotion, true);
    assert.equal(recTwo.promotionAuthorized, false);
    assert.equal(recTwo.automaticPromotionBlocked, true);
    assert.equal(recTwo.requiresLocalUserApproval, true);

    // Exercise the actual Arsenal effect, not just the advisory recommendation.
    let probeCount=0,releaseProbe;
    const arsenal=openArsenal(st.db,{forge,uses:svc,configFor,sandboxFor:()=>({
      probe:()=>{probeCount++;return new Promise(resolve=>{releaseProbe=resolve})}
    })});
    const key={toolId:'pure_add',version:1,packageHash:t.packageHash};
    const preview=arsenal.preview(agent,key);
    assert.equal(preview.eligibleForHumanReview,true);
    const promotion={...key,expectedPreviewHash:preview.previewHash,reason:'Exact package and two mission receipts reviewed',confirmSourceLicensePermissions:true};
    await assert.rejects(()=>arsenal.promote(agent,promotion),{code:'POLICY_DENIED'});
    await assert.rejects(()=>arsenal.promote(user,{...promotion,expectedPreviewHash:'f'.repeat(64)}),{code:'POLICY_DENIED'});
    const busy={projectId:'other',trialId:'uncertain',status:'recovery_required'};
    ensureProjectScope(st.db,busy.projectId);
    st.db.prepare('INSERT INTO forge_sandbox_trials VALUES(?,?,?,?)').run(busy.projectId,busy.trialId,JSON.stringify(busy),digest(busy));
    await assert.rejects(()=>arsenal.promote(user,promotion),{code:'RECOVERY_REQUIRED'});
    st.db.prepare('DELETE FROM forge_sandbox_trials WHERE project_id=? AND trial_id=?').run(busy.projectId,busy.trialId);
    const inFlight=arsenal.promote(user,promotion);
    assert.equal(probeCount,1);
    assert.equal(arsenal.pending(user)[0].state,'running');
    await assert.rejects(()=>trials.run(user,{trialId:'concurrent',suiteId:s.suiteId,suiteVersion:1,expectedSuiteHash:s.suiteHash,confirmLocalSandbox:true}),{code:'RECOVERY_REQUIRED'});
    await assert.rejects(()=>arsenal.promote(user,promotion),{code:'RECOVERY_REQUIRED'});
    releaseProbe({status:'controls_observed',isolationVerified:true,environmentHash:'env'});
    const registered=await inFlight;
    assert.equal(registered.state,'arsenal_registered');assert.equal(registered.executionAuthorized,false);
    assert.equal(registered.requiresFreshSandboxAndMissionApproval,true);
    assert.equal((await arsenal.promote(user,promotion)).record.recordHash,registered.record.recordHash);
    assert.equal(probeCount,1);

    // A missing intermediate receipt cannot count as verified reuse.
    st.db.prepare('DELETE FROM forge_mission_uses WHERE project_id=? AND use_id=? AND revision=?').run(user.projectId,'u2',3);
    const broken=svc.recommendArsenalPromotion(user,{toolId:'pure_add',toolVersion:1,expectedPackageHash:t.packageHash});
    assert.equal(broken.distinctMissions,1);assert.equal(broken.unverifiedUses,1);assert.equal(broken.eligibleForHumanPromotion,false);
    assert.equal(arsenal.status(user,key).state,'promotion_stale_or_inactive');

    // Quarantine blocks gate and Arsenal recommendation
    forge.setDisposition(user, {
      toolId: 'pure_add',
      version: 1,
      expectedPackageHash: t.packageHash,
      expectedRevision: 0,
      action: 'quarantine',
      reason: 'regression discovered'
    });
    assert.throws(() => svc.recommendArsenalPromotion(user, {
      toolId: 'pure_add',
      toolVersion: 1,
      expectedPackageHash: t.packageHash
    }), { code: 'POLICY_DENIED' });
  } finally {
    st.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
