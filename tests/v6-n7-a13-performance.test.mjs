import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePerformance} from '../scripts/benchmark-v6-gate.mjs';
test('N7.A.13: performance gate refuses missing measurements, oversized pages, slow health and unverified cache',()=>{
 const baseline={largeFixture:{sourceFixtureBytes:13*1024*1024,compactSummaryBytes:2000,sectionPageBytes:5000},previewCache:{previewHashMatch:true,warmCacheHit:true,warmRegenerated:false},healthFast:{samples:15,p95Ms:42},nativePortalHtmlBytes:700000,hostTokenTelemetry:'unavailable (no official host token counter)'};
 assert.equal(evaluatePerformance(baseline).passed,true);
 for(const bad of [{...baseline,largeFixture:{...baseline.largeFixture,sectionPageBytes:32769}},{...baseline,healthFast:{samples:15,p95Ms:1000}},{...baseline,previewCache:{...baseline.previewCache,warmRegenerated:true}},{...baseline,hostTokenTelemetry:'0'},{}])assert.equal(evaluatePerformance(bad).passed,false);
});
