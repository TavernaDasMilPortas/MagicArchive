import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync, renameSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { index, safe, fingerprintAssociatedPaths } from './knowledge.mjs';
import { id, hash } from '../domain/index.mjs';
import {resolveSafeProjectPath,writeAtomicSafe} from './safe-path.mjs';

function run(root, args) {
  const p = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 10000, maxBuffer: 4e6 });
  if (p.status !== 0) throw new Error('Git review baseline unavailable');
  return p.stdout;
}

export function reviewBaseline(root) {
  const revision = run(root, ['rev-parse', 'HEAD']).trim();
  const diff = run(root, ['diff', '--binary', 'HEAD', '--']);
  const untracked = run(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
  return {
    revision,
    diffHash: hash(diff),
    untrackedCount: untracked.length,
    limitations: 'Untracked files counted; their contents are not included in the diff hash. Review is a declaration.'
  };
}

export function recordDossierReview(root, key, evidence, reviewer) {
  id(key);
  id(reviewer);
  if (!Array.isArray(evidence) || !evidence.length || evidence.length > 20 || evidence.some(x => typeof x !== 'string' || !x.trim() || x.length > 500)) {
    throw new Error('Evidence required');
  }
  const entry = index(root).find(x => (x.id === key || x.stableId === key) && x.type === 'dossier');
  if (!entry) throw new Error('Unknown dossier');
  const baseline = reviewBaseline(root);
  const associatedFilesFingerprint = fingerprintAssociatedPaths(root, entry.paths);

  const rel='docs/magicarchive/dossier-reviews/'+entry.id+'.json';
  const p=resolveSafeProjectPath(root,rel,{allowedPrefixes:['docs/magicarchive/dossier-reviews']}).fullPath;
  const previous = existsSync(p) ? JSON.parse(readFileSync(safe(root, relative(root, p)), 'utf8')) : null;
  const record = {
    type: 'dossier-review',
    title: 'Revisão: ' + entry.title,
    dossierId: entry.id,
    dossierPath: entry.path,
    dossierHash: entry.hash,
    associatedFilesFingerprint,
    reviewer,
    evidence,
    ...baseline,
    version: (previous?.version ?? 0) + 1,
    at: new Date().toISOString(),
    previous: previous
      ? [...(previous.previous ?? []), { version: previous.version, revision: previous.revision, diffHash: previous.diffHash, associatedFilesFingerprint: previous.associatedFilesFingerprint, at: previous.at, evidence: previous.evidence, reviewer: previous.reviewer }]
      : []
  };
  if(Buffer.byteLength(JSON.stringify(record),'utf8')>60000)throw Error('Dossier review exceeds legacy event budget');
  writeAtomicSafe(root,rel,JSON.stringify(record,null,2)+'\n',{allowedPrefixes:['docs/magicarchive/dossier-reviews']});
  return record;
}
