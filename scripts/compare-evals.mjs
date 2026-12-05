import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export function compareEvals(baseline,candidate){
  if(!baseline?.entityId||baseline.entityId!==candidate?.entityId||!baseline.environment||baseline.environment!==candidate.environment) throw Error('Incomparable entity/environment');
  if(!/^[a-f0-9]{64}$/i.test(baseline.entityHash??'')||!/^[a-f0-9]{64}$/i.test(candidate.entityHash??'')||baseline.entityHash===candidate.entityHash)throw Error('Require distinct version hashes');
  const index=doc=>{const m=new Map();for(const c of doc.cases??[]){if(!c.id||m.has(c.id)||!['development','heldout'].includes(c.split)||typeof c.passed!=='boolean'||typeof c.critical!=='boolean'||!Array.isArray(c.evidenceRefs)||!c.evidenceRefs.length||c.evidenceRefs.some(e=>typeof e!=='string'||!e.trim())||!Number.isFinite(c.contextBytes)||c.contextBytes<0)throw Error('Invalid evaluation case');m.set(c.id,c);}return m;};
  const b=index(baseline),n=index(candidate);if(!b.size||b.size!==n.size||[...b.keys()].some(k=>!n.has(k)))throw Error('Case sets differ');
  let heldout=0,heldoutGain=0;const regressions=[];let baselineBytes=0,candidateBytes=0;
  for(const [id,x] of b){const y=n.get(id);if(x.split!==y.split||x.critical!==y.critical)throw Error('Case criteria changed');if(x.split==='heldout'){heldout++;heldoutGain+=Number(y.passed)-Number(x.passed);}if(x.passed&&!y.passed)regressions.push({id,critical:x.critical,split:x.split});baselineBytes+=x.contextBytes;candidateBytes+=y.contextBytes;}
  if(!heldout)throw Error('Require held-out cases');
  const criticalFailed=[...n.values()].filter(c=>c.critical&&!c.passed).map(c=>c.id);
  return {entityId:baseline.entityId,baselineHash:baseline.entityHash,candidateHash:candidate.entityHash,heldout,heldoutGain,regressions,criticalFailed,baselineBytes,candidateBytes,eligibleForHumanReview:heldoutGain>0&&!regressions.length&&!criticalFailed.length,limitation:'Declared eval results; independently verify evidence before Academy promotion.'};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){const [a,b]=process.argv.slice(2);if(!a||!b)throw Error('Usage: npm run eval:compare -- baseline.json candidate.json');console.log(JSON.stringify(compareEvals(JSON.parse(readFileSync(a,'utf8')),JSON.parse(readFileSync(b,'utf8'))),null,2));}
