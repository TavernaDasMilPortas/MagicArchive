import {compareProfilerFiles} from '../packages/portal-unity/profiler-samples.mjs';
const args=process.argv.slice(2);
if(args.length!==5){console.error('Usage: node scripts/compare-unity-profiles.mjs baseline.json candidate.json scenario baselineGitSha candidateGitSha');process.exitCode=2;}
else {
 const [baseline,candidate,scenario,baselineRevision,candidateRevision]=args;
 const result=compareProfilerFiles(baseline,candidate,{scenario,baselineRevision,candidateRevision});
 console.log(JSON.stringify(result,null,2));
 if(result.status!=='descriptive_comparison')process.exitCode=1;
}
