import { createHash } from 'node:crypto';

function snapshot(report) {
  const index = report?.evidenceIndex;
  const result = new Map();
  for (const doc of index?.docInsights ?? []) {
    const s = doc.sourceSample;
    const sample = s && /^[a-f0-9]{64}$/.test(s.sha256 ?? '') &&
      Number.isSafeInteger(s.bytes) && s.bytes >= 0 && typeof s.complete === 'boolean'
      ? {sha256:s.sha256, bytes:s.bytes, complete:s.complete} : null;
    const systemIds = [...new Set(doc.mentionedSystems ?? [])].sort();
    const evidenceIds = (index.evidences ?? []).filter(e=>e.type==='documentation' && e.path===doc.path).map(e=>e.id).sort();
    const systemPaths = new Set((report.systems ?? []).filter(s=>systemIds.includes(s.id)).flatMap(s=>s.files ?? s.sampleFiles ?? []));
    const observedEvidenceIds = (index.evidences ?? []).filter(e=>e.type!=='documentation' && e.confidence!=='documented_only' && systemPaths.has(e.path)).map(e=>e.id).sort().slice(0,30);
    result.set(doc.path,{sample,systemIds,evidenceIds,observedEvidenceIds,confidence:'documented_only'});
  }
  return result;
}

// Comparison is bounded and read-only. Missing samples are not proof of deletion;
// document text is intent, never authority to overwrite observed evidence.
export function compareDocumentSources(previous, current) {
  const old = snapshot(previous), now = snapshot(current);
  const items = [];
  for (const [path, value] of now) {
    const before = old.get(path) ?? null;
    const a = before?.sample, b = value.sample;
    let state;
    if (!before) state = 'newly_observed';
    else if (!a || !b) state = 'provenance_unverified';
    else if (a.bytes === b.bytes && a.sha256 !== b.sha256) state = 'changed_sample';
    else if (a.complete && b.complete && (a.sha256 !== b.sha256 || a.bytes !== b.bytes)) state = 'changed_sample';
    else if (!a.complete || !b.complete) state = 'comparison_inconclusive';
    else continue;
    const reviewId = 'document-review-' + createHash('sha256').update(JSON.stringify([path,state,a??null,b??null])).digest('hex');
    items.push({reviewId,path,state,previous:before,current:value,status:'review_required',contradiction:'not_assessed',writesAuthorized:false});
  }
  return {
    baseline:previous ? 'available' : 'missing',
    coverage:'bounded_document_samples',
    items:items.sort((a,b)=>a.path.localeCompare(b.path)),
    noLongerObserved:[...old.keys()].filter(p=>!now.has(p)).sort(),
    deletionInferred:false
  };
}
