import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAdaptiveStrategy } from '../packages/project-kit/delegation/strategy.mjs';

function makeResume({ tasks, baselineChanged = false, blockingTaskIds = [] }) {
  return {
    baselineChanged,
    blockingTaskIds,
    mission: {
      missionId: 'm-oracle-1',
      revision: 2,
      plan: {
        version: 1,
        hash: 'a'.repeat(64),
        tasks
      }
    }
  };
}

test('M2.2: Oracle chooses lowest-cost deterministic_first single strategy for simple R1 task', () => {
  const resume = makeResume({
    tasks: [{
      id: 't1',
      title: 'Check file hash',
      weight: 1,
      dependsOn: [],
      criteria: [{ id: 'c1', type: 'technical' }]
    }]
  });
  const out = selectAdaptiveStrategy({
    resume,
    impact: { risk: 'R1' },
    efficiencyProfile: 'balanced'
  });
  assert.equal(out.topology, 'single');
  assert.equal(out.reasoning, 'deterministic_first');
  assert.equal(out.flow, 'direct');
  assert.equal(out.deterministicFirst, true);
  assert.equal(out.executionAuthorized, false);
  assert.ok(out.adaptiveHash);
});

test('M2.2: parallel_independent requires verified capability AND sufficient known quota; degrades conservatively otherwise', () => {
  const resume = makeResume({
    tasks: [
      { id: 't1', title: 'Task A', weight: 0.5, dependsOn: [], criteria: [{ id: 'c1', type: 'human' }] },
      { id: 't2', title: 'Task B', weight: 0.5, dependsOn: [], criteria: [{ id: 'c2', type: 'human' }] }
    ]
  });

  // 1. Unknown quota + unverified parallel -> conservative sequential fallback
  const unknownQuota = selectAdaptiveStrategy({
    resume,
    impact: { risk: 'R1' },
    capabilities: { parallelSupported: false },
    quotaState: null
  });
  assert.equal(unknownQuota.topology, 'specialist_sequential');
  assert.match(unknownQuota.degradedReason, /not verified/i);

  // 2. Parallel verified, but quota unknown -> still conservative sequential fallback
  const capNoQuota = selectAdaptiveStrategy({
    resume,
    impact: { risk: 'R1' },
    capabilities: { parallelSupported: true },
    quotaState: { status: 'unknown' }
  });
  assert.equal(capNoQuota.topology, 'specialist_sequential');
  assert.match(capNoQuota.degradedReason, /quota unknown/i);

  // 3. Parallel verified AND current quota > 20% -> parallel_independent enabled
  const readyParallel = selectAdaptiveStrategy({
    resume,
    impact: { risk: 'R1' },
    capabilities: { parallelSupported: true },
    quotaState: { status: 'reported_current', remainingPercent: 65 }
  });
  assert.equal(readyParallel.topology, 'parallel_independent');
  assert.equal(readyParallel.degradedReason, null);

  // 4. Cannot manually override into parallel_independent when capability is unverified
  const refusedOverride = selectAdaptiveStrategy({
    resume,
    impact: { risk: 'R1' },
    capabilities: { parallelSupported: false },
    manualOverride: { topology: 'parallel_independent', reason: 'Force parallel' }
  });
  assert.equal(refusedOverride.topology, 'specialist_sequential');
  assert.equal(refusedOverride.appliedOverride, null);
});

test('M2.2: critical R3/R4 risk escalates to council_review + deep_review and stale baseline forces investigate', () => {
  const resume = makeResume({
    tasks: [
      { id: 't1', title: 'Edit Policy', weight: 0.5, dependsOn: [], criteria: [{ id: 'c1', type: 'human' }] },
      { id: 't2', title: 'Edit Schema', weight: 0.5, dependsOn: ['t1'], criteria: [{ id: 'c2', type: 'human' }] }
    ]
  });

  const critical = selectAdaptiveStrategy({
    resume,
    impact: { risk: 'R4' },
    capabilities: { parallelSupported: true },
    quotaState: { status: 'reported_current', remainingPercent: 80 }
  });
  assert.equal(critical.topology, 'council_review');
  assert.equal(critical.reasoning, 'deep_review');

  const stale = selectAdaptiveStrategy({
    resume: makeResume({
      baselineChanged: true,
      tasks: [{ id: 't1', title: 'Task', weight: 1, dependsOn: [], criteria: [{ id: 'c1', type: 'human' }] }]
    }),
    impact: { risk: 'R1' }
  });
  assert.equal(stale.flow, 'investigate_stale_baseline');
  assert.equal(stale.cacheEligible, false);
});

test('CLOSE-06: override cannot bypass missing quota, critical risk or unknown strategy names',()=>{
 const resume=makeResume({tasks:[{id:'t1',title:'A',weight:.5,dependsOn:[],criteria:[{id:'c1',type:'human'}]},{id:'t2',title:'B',weight:.5,dependsOn:[],criteria:[{id:'c2',type:'human'}]}]});
 const noQuota=selectAdaptiveStrategy({resume,capabilities:{parallelSupported:true},manualOverride:{topology:'parallel_independent'}});
 assert.equal(noQuota.appliedOverride,null);
 assert.equal(noQuota.topology,'specialist_sequential');
 const critical=selectAdaptiveStrategy({resume,impact:{risk:'R4'},manualOverride:{topology:'single',reasoning:'standard'}});
 assert.equal(critical.topology,'council_review');
 assert.equal(critical.reasoning,'deep_review');
 assert.equal(critical.appliedOverride,null);
 assert.equal(selectAdaptiveStrategy({resume,manualOverride:{topology:'invented'}}).appliedOverride,null);
});


test('CLOSE-06 V6 scope: no quota requirement for model reasoning; parallel still requires verified host and policy',()=>{
 const resume=makeResume({tasks:[{id:'t1',title:'A',weight:.5,dependsOn:[],criteria:[{id:'c1',type:'human'}]},{id:'t2',title:'B',weight:.5,dependsOn:[],criteria:[{id:'c2',type:'human'}]}]});
 const base={resume,impact:{risk:'R1'},quotaManagementEnabled:false};
 const noProof=selectAdaptiveStrategy({...base,capabilities:{parallelSupported:false,parallelAuthorized:true},quotaState:{status:'reported_current',remainingPercent:99}});
 assert.equal(noProof.topology,'specialist_sequential');
 const noAuthorization=selectAdaptiveStrategy({...base,capabilities:{parallelSupported:true},manualOverride:{topology:'parallel_independent'}});
 assert.equal(noAuthorization.appliedOverride,null);
 assert.equal(noAuthorization.topology,'specialist_sequential');
 const capabilities={parallelSupported:true,parallelAuthorized:true};
 const permitted=selectAdaptiveStrategy({...base,capabilities,quotaState:{status:'expired'}});
 assert.equal(permitted.topology,'parallel_independent');
 assert.equal(permitted.cacheEligible,true);
 assert.equal(permitted.executionAuthorized,false);
 assert.equal(permitted.quotaManagementEnabled,false);
 const economic=selectAdaptiveStrategy({...base,capabilities,efficiencyProfile:'economic',manualOverride:{topology:'parallel_independent'}});
 assert.equal(economic.topology,'specialist_sequential');
 assert.equal(economic.appliedOverride,null);
 const critical=selectAdaptiveStrategy({...base,capabilities,impact:{risk:'R4'}});
 assert.equal(critical.topology,'council_review');
 assert.equal(critical.reasoning,'deep_review');
});
