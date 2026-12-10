import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHonestObservatoryReport as report} from '../packages/project-kit/metrics/honest-observatory.mjs';

test('M6.4: disabled and missing observations are unavailable, not zero', () => {
  const r = report({observatorySummary:{enabled:false, observations:0, identifiedInvocations:0}, metricsSummary:{optIn:false, checkerRuns:0, contextBytesReturned:0}});
  assert.deepEqual(r.invocations.totalObservations,{status:'unavailable',value:null});
  assert.deepEqual(r.executionAndCorrections.checkerRuns,{status:'unavailable',value:null});
  assert.deepEqual(r.contextEconomy.contextBytesReturned,{status:'unavailable',value:null});
  assert.deepEqual(r.honestyAudit.observedZeroFields,[]);
  assert.equal(report().tokens.value,null);
});

test('M6.4: opt-ins remain independent; separate Core bytes, returned bytes and observed zero', () => {
  const r=report({observatorySummary:{enabled:true, observations:4, identifiedInvocations:2, unidentifiedObservations:0},metricsSummary:{optIn:true, internalCoreBytesRead:100, contextBytesReturned:20, checkerRuns:0, correctionsTotal:null, contextBreakdown:{redundantRetrievals:1}}});
  assert.equal(r.contextEconomy.internalCoreBytesRead.value,100);
  assert.equal(r.contextEconomy.contextBytesReturned.value,20);
  assert.equal(r.executionAndCorrections.checkerRuns.status,'observed');
  assert.equal(r.executionAndCorrections.correctionsTotal.status,'unavailable');
  assert.equal(r.invocations.unidentifiedObservations.value,0);
  assert.equal(r.scope,'project_history_not_mission_attribution');
  assert.equal(r.hostVerified,false);
  assert.equal(report({observatorySummary:{enabled:true,observations:3},metricsSummary:{optIn:false}}).invocations.totalObservations.value,3);
});

test('M6.4: reject synthetic, unknown, negative, malformed and mock host counters', () => {
  const caps={hostExecutionVerified:true,isMock:false};
  for(const tokens of [
    {status:'observed',value:100,derivedFromBytes:true,provenance:'host_verified_counter'},
    {status:'unknown',value:0},
    {status:'observed',value:100},
    {status:'observed',value:-1,provenance:'host_verified_counter'},
    {status:'observed',value:NaN,provenance:'host_verified_counter'},
    {status:'observed',value:null,provenance:'host_verified_counter'}
  ]) assert.equal(report({metricsSummary:{optIn:true,tokens},adapterCapabilities:caps}).tokens.status,'unavailable');
  const tokens={status:'observed',value:100,provenance:'host_verified_counter'};
  assert.equal(report({metricsSummary:{optIn:true,tokens},adapterCapabilities:{...caps,isMock:true}}).tokens.value,null);
  assert.equal(report({metricsSummary:{optIn:true,tokens},adapterCapabilities:{hostExecutionVerified:true}}).hostVerified,false);
  assert.equal(report({metricsSummary:{optIn:true,tokens},adapterCapabilities:caps}).tokens.value,100);
  assert.equal(report({metricsSummary:{optIn:true,checkerRuns:-1,contextBytesReturned:'12'}}).executionAndCorrections.checkerRuns.value,null);
});

test('M6.4: legacy token claims remain unverified; manual quota does not become provider evidence', () => {
  const tokens={status:'reported_unverified',value:1500,provenance:'legacy_outcome_claims_not_verified_host_counters'};
  const r=report({metricsSummary:{optIn:true,tokens},quotaStatus:{status:'reported_current',remaining:20,unit:'percent'}});
  assert.equal(r.tokens.status,'reported_unverified');
  assert.equal(r.tokens.value,1500);
  assert.equal(r.quota.status,'unavailable');
  assert.equal(r.quota.remaining,null);
  assert.equal(report({metricsSummary:{optIn:false,tokens}}).tokens.value,null);
  assert.equal(report({quotaStatus:{status:'expired',remaining:0,unit:'percent'},adapterCapabilities:{hostExecutionVerified:true,isMock:false}}).quota.value,undefined);
});
