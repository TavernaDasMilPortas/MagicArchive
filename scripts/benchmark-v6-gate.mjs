import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runBenchmarks} from './benchmark-v55.mjs';

export function evaluatePerformance(report){
 const checks=[];
 const check=(id,actual,expected,passed)=>checks.push({id,actual,expected,passed:Boolean(passed)});
 const l=report?.largeFixture??{},p=report?.previewCache??{},h=report?.healthFast??{};
 const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
 check('fixture_min_bytes',l.sourceFixtureBytes,'>12 MiB',positive(l.sourceFixtureBytes)&&l.sourceFixtureBytes>12*1024*1024);
 check('summary_bytes',l.compactSummaryBytes,'1..32768',positive(l.compactSummaryBytes)&&l.compactSummaryBytes<=32768);
 check('page_bytes',l.sectionPageBytes,'1..32768',positive(l.sectionPageBytes)&&l.sectionPageBytes<=32768);
 check('health_samples',h.samples,'>=15',Number.isInteger(h.samples)&&h.samples>=15);
 check('health_p95_ms',h.p95Ms,'<1000',positive(h.p95Ms)&&h.p95Ms<1000);
 check('preview_cache_identity',p.previewHashMatch,true,p.previewHashMatch===true);
 check('preview_cache_no_regeneration',p.warmRegenerated,false,p.warmCacheHit===true&&p.warmRegenerated===false);
 check('portal_size',report?.nativePortalHtmlBytes,'1..10485759',positive(report?.nativePortalHtmlBytes)&&report.nativePortalHtmlBytes<10*1024*1024);
 check('host_tokens_unavailable',report?.hostTokenTelemetry,'unavailable (no official host token counter)',report?.hostTokenTelemetry==='unavailable (no official host token counter)');
 return {passed:checks.every(x=>x.passed),checks};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const i=process.argv.indexOf('--out');
 if(i>=0&&!process.argv[i+1])throw Error('Missing --out path');
 const measured=await runBenchmarks();
 const result={schemaVersion:1,sourceCommit:process.env.GITHUB_SHA??null,runId:process.env.GITHUB_RUN_ID??null,scope:'synthetic_disposable_fixture_not_host',measured,gates:evaluatePerformance(measured),limitations:['Timing is runner-specific; no causal claim about V5 versus V6, no token savings inferred.','Real host and Unity not exercised.']};
 const json=JSON.stringify(result,null,2)+'\n';
 if(i>=0)writeFileSync(resolve(process.argv[i+1]),json);
 console.log(json);if(!result.gates.passed)process.exitCode=1;
}
