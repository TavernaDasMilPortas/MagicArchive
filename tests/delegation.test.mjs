import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDelegations, suggestSpecialist, normalizeScopedPath, expandCompoundAssetPaths } from '../packages/project-kit/delegation/index.mjs';

test('deterministic specialist selector ranks by paths, system, competencies and flags small tasks', () => {
  const catalog = [
    { id: 'construtora-inventario', title: 'Construtora Inventário', role: 'builder', scope: 'project', paths: ['Assets/Scripts/Inventory'], competencies: ['items', 'ui'], state: 'active' },
    { id: 'guardiao-referencias', title: 'Guardião Referências', role: 'checker', scope: 'project', paths: ['Assets/Prefabs'], competencies: ['references'], state: 'active' },
    { id: 'mestra-arquitetura', title: 'Mestra Arquitetura', role: 'discipline', scope: 'project', paths: ['Assets/Scripts'], competencies: ['architecture'], state: 'active' }
  ];

  const inv = suggestSpecialist(catalog, {
    paths: ['Assets/Scripts/Inventory/SlotUI.cs'],
    system: 'inventario',
    competencies: ['items'],
    risk: 'medium'
  });
  assert.equal(inv.recommended.id, 'construtora-inventario');
  assert.equal(inv.recommendDirect, false);
  assert(inv.recommended.reasons.length >= 2);

  const small = suggestSpecialist(catalog, {
    paths: ['Assets/Scripts/Inventory/SlotUI.cs'],
    risk: 'low',
    estimatedSize: 'small'
  });
  assert.equal(small.recommendDirect, true);
});

test('cooperative leases enforce max 2 workers, overlapping write/compound asset exclusion, concurrent readers and expiration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-del-'));
  const root = join(dir, 'workspace');
  mkdirSync(join(root, 'Assets/Prefabs'), { recursive: true });
  mkdirSync(join(root, 'Assets/Scripts'), { recursive: true });
  writeFileSync(join(root, 'Assets/Prefabs/Player.prefab'), 'prefab');
  writeFileSync(join(root, 'Assets/Prefabs/Player.prefab.meta'), 'guid: 1234');

  const del = openDelegations(join(dir, 'delegations.sqlite'));
  try {
    const projectId = 'project-1234567890abcdef';
    const base = {
      projectId,
      missionId: 'mission-1',
      planVersion: 1,
      goal: 'Fix prefab and script',
      acceptance: 'Tests pass'
    };

    // 1st writer locks Player.prefab (implicitly covers Player.prefab.meta)
    const d1 = del.reserveTask(root, {
      ...base,
      delegationId: 'd1',
      taskId: 't1',
      specialistId: 'construtora-a',
      paths: ['Assets/Prefabs/Player.prefab'],
      writeScope: ['Assets/Prefabs/Player.prefab']
    }, { now: 1000, ttlMs: 10000 });
    assert.equal(d1.state, 'reserved');

    // Overlapping writer on .meta (with Windows backslash and mixed case) must be denied
    assert.throws(() => del.reserveTask(root, {
      ...base,
      delegationId: 'd2-conflict',
      taskId: 't2',
      specialistId: 'construtora-b',
      paths: ['assets\\Prefabs\\player.prefab.meta'],
      writeScope: ['assets\\Prefabs\\player.prefab.meta']
    }, { now: 1500 }), /Write lease conflict/);

    // 2nd worker on disjoint write path succeeds
    const d2 = del.reserveTask(root, {
      ...base,
      delegationId: 'd2',
      taskId: 't2',
      specialistId: 'construtora-b',
      paths: ['Assets/Scripts/Inventory.cs'],
      writeScope: ['Assets/Scripts/Inventory.cs']
    }, { now: 1500, ttlMs: 10000 });
    assert.equal(d2.state, 'reserved');

    // 3rd concurrent worker must be denied (max 2)
    assert.throws(() => del.reserveTask(root, {
      ...base,
      delegationId: 'd3',
      taskId: 't3',
      specialistId: 'construtora-c',
      paths: ['Assets/Scripts/Other.cs'],
      writeScope: ['Assets/Scripts/Other.cs']
    }, { now: 2000 }), /Maximum of 2 active delegated workers/);

    // Depth > 1 and corrections > 2 denied
    del.releaseTask(projectId, 'd2', d2.leaseId, { state: 'cancelled', now: 2000, fencingEpoch: d2.fencingEpoch, expectedRevision: d2.revision });
    assert.throws(() => del.reserveTask(root, {
      ...base,
      delegationId: 'd-deep',
      taskId: 't3',
      specialistId: 'construtora-c',
      depth: 2,
      paths: ['Assets/Scripts/Other.cs']
    }, { now: 2100 }), /one delegation layer/i);
    assert.throws(() => del.reserveTask(root, {
      ...base,
      delegationId: 'd-corr',
      taskId: 't3',
      specialistId: 'construtora-c',
      correctionCount: 3,
      paths: ['Assets/Scripts/Other.cs']
    }, { now: 2100 }), /two corrections/i);

    // Release d1 and verify two concurrent readers on the same read-only path are allowed
    del.releaseTask(projectId, 'd1', d1.leaseId, { state: 'review', now: 2500, fencingEpoch: d1.fencingEpoch, expectedRevision: d1.revision });
    const r1 = del.reserveTask(root, {
      ...base,
      delegationId: 'r1',
      taskId: 't4',
      specialistId: 'mestra-a',
      paths: ['Assets/Prefabs/Player.prefab'],
      readScope: ['Assets/Prefabs/Player.prefab'],
      writeScope: []
    }, { now: 3000, ttlMs: 5000 });
    const r2 = del.reserveTask(root, {
      ...base,
      delegationId: 'r2',
      taskId: 't5',
      specialistId: 'guardiao-a',
      paths: ['Assets/Prefabs/Player.prefab'],
      readScope: ['Assets/Prefabs/Player.prefab'],
      writeScope: []
    }, { now: 3100, ttlMs: 5000 });
    assert.equal(r1.state, 'reserved');
    assert.equal(r2.state, 'reserved');

    // Lease expiration frees slots automatically
    const afterExpiry = del.listDelegations(projectId, { now: 10000 });
    assert.equal(afterExpiry.filter(x => x.state === 'expired').length, 2);

    // T-F02: only a live owner with matching revision can report; review is not validation.
    const hr = del.reserveTask(root, {
      ...base, delegationId: 'hr1', taskId: 't6', specialistId: 'construtora-a',
      risk: 'high', paths: ['Assets/Scripts/Core.cs']
    }, { now: 11000, ttlMs: 10000 });
    const lease = { leaseId: hr.leaseId, fencingEpoch: hr.fencingEpoch, expectedRevision: hr.revision };
    assert.throws(() => del.recordTaskResult(projectId, 'hr1', {
      ...lease, state: 'validated', evidenceRefs: ['nonexistent:evidence'], reviewer: 'invented-reviewer'
    }, { now: 11500 }), /independent acceptance gate/);
    assert.throws(() => del.releaseTask(projectId, 'hr1', hr.leaseId, {
      ...lease, state: 'validated', now: 11500
    }), /Invalid release target/);
    assert.throws(() => del.recordTaskResult(projectId, 'hr1', {state:'review'}, {now:11500}), /Lease/);
    assert.throws(() => del.recordTaskResult(projectId, 'hr1', {...lease, fencingEpoch:0,state:'review'}, {now:11500}), /fencing/);
    assert.throws(() => del.reserveTask(root, {...base,projectId:'other',delegationId:'hr1',taskId:'x',specialistId:'x'}, {now:11500}), /ID already exists/);
    const renewed=del.renewLease(projectId,'hr1',hr.leaseId,{...lease,now:11500,ttlMs:5000});
    assert.throws(() => del.recordTaskResult(projectId,'hr1',{...lease,state:'review'},{now:11600}),/revision/);
    assert.throws(() => del.recordTaskResult(projectId,'hr1',{...lease,expectedRevision:renewed.revision,state:'review'},{now:16501}),/inactive/);
    const closure = del.buildClosureReport(projectId, 'mission-1', { archmage: 'recorded', reporter: 'recorded' });
    assert.equal(closure.highRiskIndependentReviewMet, false);
    assert.equal(closure.validatedCount, 0);

    // Traversal rejected
    assert.throws(() => normalizeScopedPath('../outside', root), /Unsafe delegation path/);
    assert(expandCompoundAssetPaths('assets/a.prefab').includes('assets/a.prefab.meta'));

    // Symlink escape rejected when symlinks are supported
    try {
      const outside = join(dir, 'outside');
      mkdirSync(outside);
      symlinkSync(outside, join(root, 'Assets/SymLink'), 'junction');
      assert.throws(() => normalizeScopedPath('Assets/SymLink/file.cs', root), /Symlink detected/);
    } catch {
      // Ignore if environment lacks symlink privilege
    }
  } finally {
    del.close();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('CLOSE-10: canonical reservation rejects unsafe aliases, paired links and invalid scope inputs',t=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-close10-')),root=join(dir,'workspace');
 mkdirSync(join(root,'Assets','UI'),{recursive:true});
 writeFileSync(join(root,'Assets','UI','HUD.PREFAB'),'fixture');
 const del=openDelegations(join(dir,'leases.sqlite'));
 const base={projectId:'project-close10',missionId:'mission-close10',taskId:'task-close10',specialistId:'mage-close10',goal:'Read fixture',acceptance:'Review'};
 try{
  for(const path of ['Assets/UI/NUL.cs','Assets/UI/HUD.PREFAB:stream','Assets/UI/PROGRA~1/a.cs','Assets/UI/trailing.','../outside']){
   assert.throws(()=>del.reserveTask(root,{...base,paths:[path]}),/Unsafe delegation path/);
  }
  assert.throws(()=>del.reserveTask(root,{...base,readScope:'Assets/UI'}),/Invalid bounded delegation/);
  assert.throws(()=>del.reserveTask(root,{...base,paths:Array.from({length:101},(_,i)=>`Assets/UI/file${i}.cs`)}),/Invalid bounded delegation/);
  assert.deepEqual(expandCompoundAssetPaths('Assets/UI/HUD.PREFAB'),['Assets/UI/HUD.PREFAB','Assets/UI/HUD.PREFAB.meta']);
  assert.deepEqual(expandCompoundAssetPaths('Assets/UI/HUD.PREFAB.META'),['Assets/UI/HUD.PREFAB.META','Assets/UI/HUD.PREFAB']);
  try{
   symlinkSync(join(dir,'absent-outside'),join(root,'Assets','UI','HUD.PREFAB.meta'),'file');
  }catch(e){
   if(!['EPERM','EACCES','ENOSYS','ENOTSUP'].includes(e?.code))throw e;
   t.diagnostic('Paired dangling-link fixture unavailable: '+e.code);
   return;
  }
  assert.throws(()=>del.reserveTask(root,{...base,paths:['Assets/UI/HUD.PREFAB'],writeScope:[]}),/Symlink detected/);
  assert.equal(del.listDelegations(base.projectId).length,0);
 }finally{del.close();rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:50});}
});

test('N7.A.03: legacy selector cannot bypass canonical routing exclusion',()=>{
 const common={title:'Fixture',state:'active',paths:['Assets/Combat'],role:'builder'};
 const result=suggestSpecialist([{...common,id:'a-quarantine',routingEligible:false},{...common,id:'b-retired',lifecycleState:'retired'},{...common,id:'c-skill',executionMode:'skill_reference_only'},{...common,id:'d-active'}],{paths:['Assets/Combat/A.cs']});
 assert.equal(result.recommended.id,'d-active');assert.equal(result.alternatives.length,0);
});
