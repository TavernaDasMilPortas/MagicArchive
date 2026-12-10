import {runBoundaryStatic} from './boundary-static.mjs';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { index, safe, fingerprintAssociatedPaths } from '../knowledge.mjs';
import { loadCatalog } from '../importer.mjs';
import { getChecker } from './registry.mjs';
import { registerUnityBridgeCheckers } from './unity-bridge.mjs';
import { evaluateGuardianGate } from './guardian-gate.mjs';
import {
  CONTRACT_CANDIDATE_PATHS,
  evaluateStaticCSharpContractSignals,
  loadAndNormalizeContracts
} from './contract-schema.mjs';

const BUILTIN_GUID_PREFIXES = ['0000000000000000', 'f000000000000000', 'e000000000000000'];
const EXTERNAL_RUNNERS = new Map();
let bridgeRegistered = false;
function ensureBridge() {
  if (!bridgeRegistered) {
    bridgeRegistered = true;
    registerUnityBridgeCheckers();
  }
}

export function registerExternalRunner(runnerKey, fn) {
  EXTERNAL_RUNNERS.set(runnerKey, fn);
}

function getRevision(root) {
  try {
    const p = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 3000 });
    return p.status === 0 ? p.stdout.trim() : 'nogit';
  } catch {
    return 'nogit';
  }
}

function walkFiles(dir, root, filterFn, deadline, maxFiles = 5000) {
  if (!existsSync(dir)) return [];
  const out = [];
  const stack = [dir];
  while (stack.length && out.length < maxFiles) {
    if (Date.now() > deadline) throw Object.assign(new Error('Checker timed out'), { code: 'CHECKER_TIMEOUT' });
    const cur = stack.pop();
    for (const d of readdirSync(cur, { withFileTypes: true })) {
      if (d.isSymbolicLink() || ['Library', 'Temp', '.git', 'node_modules'].includes(d.name)) continue;
      const p = join(cur, d.name);
      if (d.isDirectory()) stack.push(p);
      else if (d.isFile() && filterFn(p, d.name)) out.push(p);
      if (out.length >= maxFiles) throw Object.assign(new Error('Checker inventory reached file limit; coverage incomplete'), {code:'CHECKER_COVERAGE_INCOMPLETE'});
    }
  }
  return out.sort();
}

function isWithinAllowedRoots(scope, allowedRoots) {
  if (!scope || !scope.length) return true;
  return scope.every(s => {
    const clean = String(s).replaceAll('\\', '/').replace(/^\.\//, '');
    if (clean.includes('..') || clean.startsWith('/')) return false;
    return allowedRoots.some(r => clean === r || clean.startsWith(r + '/'));
  });
}

function runKnowledgeIntegrity(root) {
  const findings = [];
  const items = index(root);
  for (const x of items) {
    if (x.path.endsWith('.json')) {
      try {
        JSON.parse(x.content);
      } catch {
        findings.push({
          code: 'INVALID_JSON',
          severity: 'error',
          path: x.path,
          expected: 'Valid JSON document',
          observed: 'Parse failure',
          suggestion: 'Fix malformed JSON syntax'
        });
      }
    }
  }
  const catalogRel = existsSync(join(root, 'docs/colmeia/catalogo.json'))
    ? 'docs/colmeia/catalogo.json'
    : 'docs/magicarchive/guild-catalog.json';
  try {
    const cat = loadCatalog(root);
    const activeOrigin = cat.origin && cat.origin !== 'general' ? cat.origin : catalogRel;
    for (const w of cat.warnings ?? []) {
      findings.push({
        code: 'CATALOG_WARNING',
        severity: 'error',
        path: activeOrigin,
        expected: 'All declared dossier paths exist inside workspace',
        observed: w,
        suggestion: `Restore missing dossier or update ${activeOrigin}`
      });
    }
  } catch (err) {
    findings.push({
      code: 'CATALOG_INVALID',
      severity: 'error',
      path: catalogRel,
      expected: 'Valid catalog JSON',
      observed: err.message,
      suggestion: `Fix ${catalogRel} structure`
    });
  }
  return { status: findings.length ? 'failed' : 'passed', findings, limitations: ['Static knowledge & catalog check'] };
}

function runUnityDuplicateGuid(root, deadline) {
  const assets = join(root, 'Assets');
  if (!existsSync(assets)) {
    return { status: 'not_executed', findings: [], limitations: ['Assets/ directory not present'] };
  }
  const findings = [];
  const seen = new Map();
  const metas = walkFiles(assets, root, (p, name) => name.endsWith('.meta'), deadline);
  for (const p of metas) {
    if (Date.now() > deadline) throw Object.assign(new Error('Checker timed out'), { code: 'CHECKER_TIMEOUT' });
    if (statSync(p).size > 1_000_000) throw Object.assign(new Error('Oversized meta file; coverage incomplete'), {code:'CHECKER_COVERAGE_INCOMPLETE'});
    const rel = relative(root, p).split(sep).join('/');
    const text = readFileSync(p, 'utf8');
    const guid = text.match(/^guid:\s*([a-f0-9]{32})\s*$/m)?.[1];
    if (!guid) {
      findings.push({
        code: 'INVALID_META_GUID',
        severity: 'error',
        path: rel,
        expected: '32-hex guid line in .meta',
        observed: 'Missing or invalid guid',
        suggestion: 'Reimport or repair .meta file in Unity'
      });
      continue;
    }
    if (BUILTIN_GUID_PREFIXES.some(pref => guid.startsWith(pref))) continue;
    if (seen.has(guid)) {
      findings.push({
        code: 'DUPLICATE_GUID',
        severity: 'error',
        path: rel,
        expected: 'Unique GUID per asset',
        observed: `Duplicates ${seen.get(guid)} (${guid})`,
        suggestion: 'Regenerate duplicate .meta GUID safely in Unity'
      });
    } else {
      seen.set(guid, rel);
    }
  }
  return {
    status: findings.length ? 'failed' : 'passed',
    findings,
    limitations: ['Static .meta scan only; built-in and PackageCache GUIDs excluded to avoid false positives.']
  };
}

function runUnityContractJson(root, deadline) {
  const loaded = loadAndNormalizeContracts(root);
  if (!loaded.exists) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: [`Contract file not present (${CONTRACT_CANDIDATE_PATHS.join(' or ')})`],
      coverage: {
        analysisMode: 'static_csharp_and_schema',
        examinedAssets: [],
        examinedPrefabs: [],
        openScenesExamined: [],
        closedScenesExamined: [],
        evaluatedComponents: [],
        evaluatedProperties: [],
        appliedContracts: [],
        ignoredFiles: [],
        unexecutedChecks: ['Contract validation (no contract file present)'],
        isCompleteProjectValidation: false
      }
    };
  }
  const findings = [...loaded.validationFindings];
  let coverage = {
    analysisMode: 'static_csharp_and_schema',
    examinedAssets: [loaded.rel],
    examinedPrefabs: [],
    openScenesExamined: [],
    closedScenesExamined: [],
    evaluatedComponents: [],
    evaluatedProperties: [],
    appliedContracts: loaded.normalized?.contracts?.map(c => c.id) ?? [],
    ignoredFiles: [],
    unexecutedChecks: ['Unity Editor prefab/scene binding, EditMode/PlayMode tests'],
    isCompleteProjectValidation: false
  };
  if (findings.length === 0 && loaded.normalized) {
    const staticEval = evaluateStaticCSharpContractSignals(root, loaded.normalized, deadline);
    findings.push(...staticEval.findings);
    coverage = {
      ...staticEval.coverage,
      examinedAssets: [loaded.rel, ...staticEval.coverage.examinedAssets]
    };
  }
  const hasError = findings.some(f => f.severity === 'error');
  return {
    status: hasError ? 'failed' : 'passed',
    findings,
    coverage,
    limitations: [
      'Static schema and C# hierarchy/runtime-init analysis only; live prefab/scene SerializedObject binding requires Unity Editor runner.'
    ]
  };
}

function runAsmdefDependencies(root, deadline) {
  const assets = join(root, 'Assets');
  if (!existsSync(assets)) return { status: 'not_executed', findings: [], limitations: ['Assets/ not present'] };
  const files = walkFiles(assets, root, (p, name) => name.endsWith('.asmdef'), deadline);
  if (!files.length) return { status: 'not_executed', findings: [], limitations: ['No .asmdef files found under Assets/'] };

  const findings = [];
  const graph = new Map();
  const pathByName = new Map();

  for (const f of files) {
    const rel = relative(root, f).split(sep).join('/');
    try {
      const def = JSON.parse(readFileSync(f, 'utf8'));
      if (!def.name) {
        findings.push({ code: 'ASMDEF_NO_NAME', severity: 'error', path: rel, expected: 'name field', observed: 'missing', suggestion: 'Set assembly name' });
        continue;
      }
      pathByName.set(def.name, rel);
      graph.set(def.name, Array.isArray(def.references) ? def.references.filter(r => typeof r === 'string' && !r.startsWith('GUID:') && !r.startsWith('Unity.') && !r.startsWith('UnityEngine.') && !r.startsWith('UnityEditor.')) : []);
    } catch (err) {
      findings.push({ code: 'ASMDEF_INVALID_JSON', severity: 'error', path: rel, expected: 'Valid JSON', observed: err.message, suggestion: 'Fix .asmdef JSON' });
    }
  }

  for (const [name, refs] of graph.entries()) {
    const visiting = new Set([name]);
    const dfs = (cur, stack) => {
      for (const next of graph.get(cur) ?? []) {
        if (!graph.has(next)) continue; // external/package assembly
        if (stack.has(next)) {
          findings.push({
            code: 'ASMDEF_CYCLE',
            severity: 'error',
            path: pathByName.get(name),
            expected: 'Acyclic assembly references',
            observed: `${[...stack, next].join(' -> ')}`,
            suggestion: 'Break circular assembly reference'
          });
          return;
        }
        dfs(next, new Set([...stack, next]));
      }
    };
    dfs(name, visiting);
  }

  return {
    status: findings.length ? 'failed' : 'passed',
    findings,
    limitations: ['Checks local named .asmdef cycles; GUID references and PackageManager assemblies are not resolved.']
  };
}

function runSerializationSignals(root, deadline) {
  const assets = join(root, 'Assets');
  if (!existsSync(assets)) return { status: 'not_executed', findings: [], limitations: ['Assets/ not present'] };
  const findings = [];
  const diff = spawnSync('git', ['-C', root, 'diff', '-U0', 'HEAD', '--', 'Assets/*.cs', 'Assets/**/*.cs'], { encoding: 'utf8', timeout: 5000 });
  if (diff.status === 0 && diff.stdout) {
    const lines = diff.stdout.split(/\r?\n/);
    let currentFile = 'Assets';
    for (let i = 0; i < lines.length; i++) {
      if (Date.now() > deadline) throw Object.assign(new Error('Checker timed out'), { code: 'CHECKER_TIMEOUT' });
      const line = lines[i];
      if (line.startsWith('+++ b/')) currentFile = line.slice(6);
      if (line.startsWith('-') && /\[SerializeField\]/.test(line) && !/FormerlySerializedAs/.test(lines.slice(Math.max(0, i - 2), i + 3).join('\n'))) {
        findings.push({
          code: 'SERIALIZE_FIELD_REMOVED_OR_RENAMED',
          severity: 'warning',
          path: currentFile,
          expected: 'Preserve field name or add [FormerlySerializedAs]',
          observed: line.slice(1).trim(),
          suggestion: 'Verify prefab/scene data migration before committing rename'
        });
      }
    }
  }
  return {
    status: 'passed', // Advisory warnings only; static diff heuristic never blocks alone
    findings,
    limitations: ['Advisory heuristic on Git diff; verify actual serialized values in Unity Inspector.']
  };
}

function runLifecycleSignals(root, deadline) {
  const assets = join(root, 'Assets');
  if (!existsSync(assets)) return { status: 'not_executed', findings: [], limitations: ['Assets/ not present'] };
  const files = walkFiles(assets, root, (p, name) => name.endsWith('.cs'), deadline);
  const findings = [];
  for (const f of files) {
    if (Date.now() > deadline) throw Object.assign(new Error('Checker timed out'), { code: 'CHECKER_TIMEOUT' });
    const text = readFileSync(f, 'utf8');
    if (/\bOnEnable\s*\(/.test(text) && /\+=/.test(text) && !/-=/.test(text)) {
      findings.push({
        code: 'EVENT_SUBSCRIBE_WITHOUT_UNSUBSCRIBE',
        severity: 'warning',
        path: relative(root, f).split(sep).join('/'),
        expected: 'Matching -= unsubscribe in OnDisable/OnDestroy',
        observed: 'Found += with no -= in file',
        suggestion: 'Ensure event handler is unsubscribed to prevent leaks'
      });
    }
  }
  return {
    status: 'passed', // Advisory warning only
    findings,
    limitations: ['Static heuristic only; runtime subscription management requires EditMode/PlayMode tests.']
  };
}

function deriveVerdict(raw) {
  if (raw?.verdict) return raw.verdict;
  if (raw?.status === 'passed') {
    if (raw.partialCoverage === true || raw.coverage?.partial === true || raw.coverage?.truncated === true) {
      return 'partial_coverage';
    }
    return 'passed';
  }
  if (raw?.status === 'failed') return 'failed';
  if (raw?.status === 'not_executed') {
    const text = (raw.limitations ?? []).join(' ').toLowerCase();
    if (/not present|no incidents|no .*file|directory not present/.test(text)) return 'not_applicable';
    if (/unity|editor|authorized|cli|not configured|capability|missing|dependency/.test(text)) return 'blocked_by_dependency';
    return 'not_executed';
  }
  return 'not_executed';
}

function runRegressionIncidents(root) {
  const dir = join(root, 'docs', 'magicarchive', 'incidents');
  if (!existsSync(dir)) return { status: 'not_executed', verdict: 'not_applicable', findings: [], limitations: ['No incidents directory present'] };
  const findings = [];
  for (const name of readdirSync(dir).filter(n => n.endsWith('.json'))) {
    const rel = `docs/magicarchive/incidents/${name}`;
    try {
      const inc = JSON.parse(readFileSync(safe(root, rel), 'utf8'));
      if (['fix_verified', 'prevention_reviewed', 'closed'].includes(inc.status) && (!inc.evidence?.length || !inc.test)) {
        findings.push({
          code: 'INCIDENT_MISSING_REGRESSION_TEST',
          severity: 'error',
          path: rel,
          expected: 'Verified/closed incident references test and evidence',
          observed: `status=${inc.status}, test=${inc.test ?? 'none'}`,
          suggestion: 'Link regression test or reopen incident'
        });
      }
    } catch (err) {
      findings.push({ code: 'INCIDENT_INVALID_JSON', severity: 'error', path: rel, expected: 'Valid JSON', observed: err.message, suggestion: 'Fix incident JSON' });
    }
  }
  return { status: findings.length ? 'failed' : 'passed', findings, limitations: ['Checks incident metadata links only'] };
}

export async function runChecker(root, checkerId, opts = {}) {
  ensureBridge();
  const def = getChecker(checkerId);
  const start = Date.now();
  const executionId = 'chk-' + randomUUID().slice(0, 12);
  const scope = Array.isArray(opts.scope) ? opts.scope : [];
  const timeoutMs = Math.min(def.timeoutMs, Math.max(10, Number(opts.timeoutMs ?? def.timeoutMs)));
  const deadline = start + timeoutMs;

  if (!isWithinAllowedRoots(scope, def.allowedRoots)) {
    return {
      executionId,
      checkerId: def.checkerId,
      checkerVersion: def.version,
      projectId: opts.projectId ?? 'default',
      revision: getRevision(root),
      fingerprint: null,
      scope,
      status: 'infrastructure_error',
      verdict: 'not_executed',
      findings: [{ code: 'SCOPE_OUTSIDE_ALLOWED_ROOTS', severity: 'error', path: scope.join(','), expected: def.allowedRoots.join(', '), observed: scope.join(', '), suggestion: 'Use paths inside allowed roots' }],
      totalFindings: 1,
      durationMs: Date.now() - start,
      evidenceRefs: [`checker:${executionId}`],
      limitations: ['Requested scope outside checker allowedRoots']
    };
  }

  if (opts.signal?.aborted) {
    return {
      executionId,
      checkerId: def.checkerId,
      checkerVersion: def.version,
      projectId: opts.projectId ?? 'default',
      revision: getRevision(root),
      fingerprint: null,
      scope,
      status: 'cancelled',
      verdict: 'not_executed',
      findings: [],
      totalFindings: 0,
      durationMs: Date.now() - start,
      evidenceRefs: [`checker:${executionId}`],
      limitations: ['Execution cancelled before start']
    };
  }

  const revision = getRevision(root);
  const fpScope = scope.length ? scope : def.allowedRoots;
  const fingerprint = fingerprintAssociatedPaths(root, fpScope);
  const baselineDigest = createHash('sha256')
    .update(JSON.stringify({ revision, fingerprint, scope: fpScope }))
    .digest('hex');

  if (opts.selfAccept === true || (opts.authorPrincipalId && opts.checkerPrincipalId && opts.authorPrincipalId === opts.checkerPrincipalId)) {
    return {
      executionId,
      checkerId: def.checkerId,
      checkerVersion: def.version,
      projectId: opts.projectId ?? 'default',
      revision,
      fingerprint,
      baselineDigest,
      scope,
      status: 'blocked_self_acceptance',
      verdict: 'not_executed',
      trustClass: 'observed_not_acceptance',
      acceptanceAuthorized: false,
      findings: [{
        code: 'SELF_ACCEPTANCE_FORBIDDEN',
        severity: 'error',
        path: '.',
        expected: 'Independent reviewer/guardian distinct from author',
        observed: 'Author attempted self-check acceptance',
        suggestion: 'Assign an independent guardian or local_user review'
      }],
      totalFindings: 1,
      coverage: { complete: false, kind: 'blocked_self_acceptance' },
      durationMs: Date.now() - start,
      evidenceRefs: [`checker:${executionId}`],
      limitations: ['Self-acceptance is strictly forbidden']
    };
  }

  try {
    let raw;
    if (def.runner === 'node:boundary-contract-static') raw=runBoundaryStatic(root,deadline);
    else if (def.runner === 'node:knowledge-integrity') raw = runKnowledgeIntegrity(root);
    else if (def.runner === 'node:unity-duplicate-guid') raw = runUnityDuplicateGuid(root, deadline);
    else if (def.runner === 'node:unity-contract-json') {
      try {
        raw = runUnityContractJson(root, deadline);
      } catch (err) {
        const rel = CONTRACT_CANDIDATE_PATHS.find(c => existsSync(join(root, c))) ?? CONTRACT_CANDIDATE_PATHS[0];
        raw = {
          status: 'failed',
          findings: [{
            code: 'CONTRACT_PARSE_ERROR',
            severity: 'error',
            path: rel,
            expected: 'Valid JSON',
            observed: err.message,
            suggestion: `Repair ${rel}`
          }],
          limitations: ['Contract JSON parse error']
        };
      }
    }
    else if (def.runner === 'node:unity-asmdef-dependencies') raw = runAsmdefDependencies(root, deadline);
    else if (def.runner === 'node:unity-serialization-signals') raw = runSerializationSignals(root, deadline);
    else if (def.runner === 'node:unity-lifecycle-signals') raw = runLifecycleSignals(root, deadline);
    else if (def.runner === 'node:regression-incidents') raw = runRegressionIncidents(root);
    else if (EXTERNAL_RUNNERS.has(def.runner)) raw = await EXTERNAL_RUNNERS.get(def.runner)(root, { ...opts, def, deadline, executionId, revision, fingerprint });
    else throw new Error('Runner is not allowlisted: ' + def.runner);

    const normalizedCoverage = raw.coverage ?? { complete: raw.status !== 'partial', kind: 'explicit_checker_scope' };
    return {
      executionId,
      checkerId: def.checkerId,
      checkerVersion: def.version,
      projectId: opts.projectId ?? 'default',
      revision,
      fingerprint,
      baselineDigest,
      scope,
      status: raw.status,
      verdict: deriveVerdict(raw),
      trustClass: 'observed_not_acceptance',
      acceptanceAuthorized: false,
      findings: (raw.findings ?? []).slice(0, 100),
      totalFindings: (raw.findings ?? []).length,
      coverage: normalizedCoverage,
      durationMs: Date.now() - start,
      evidenceRefs: [`checker:${executionId}`],
      limitations: raw.limitations ?? [],
      ...(raw.meta ? { meta: raw.meta } : {})
    };
  } catch (err) {
    const isTimeout = err?.code === 'CHECKER_TIMEOUT';
    const isCancelled = err?.code === 'CHECKER_CANCELLED';
    const isIncomplete = err?.code === 'CHECKER_COVERAGE_INCOMPLETE';
    return {
      executionId,
      checkerId: def.checkerId,
      checkerVersion: def.version,
      projectId: opts.projectId ?? 'default',
      revision,
      fingerprint,
      baselineDigest,
      scope,
      status: isCancelled ? 'cancelled' : isTimeout ? 'timeout' : isIncomplete ? 'incomplete_coverage' : 'infrastructure_error',
      verdict: isCancelled || isTimeout || isIncomplete ? 'not_executed' : 'blocked_by_dependency',
      trustClass: 'observed_not_acceptance',
      acceptanceAuthorized: false,
      coverage: { complete: false, kind: isIncomplete ? 'inventory_budget_reached' : 'interrupted' },
      findings: [{
        code: isTimeout ? 'CHECKER_TIMEOUT' : isIncomplete ? 'CHECKER_COVERAGE_INCOMPLETE' : 'RUNNER_ERROR',
        severity: 'error',
        path: '.',
        expected: 'Completed checker run',
        observed: String(err?.message ?? err),
        suggestion: isTimeout || isIncomplete ? 'Narrow scope or inspect large folders' : 'Inspect checker configuration'
      }],
      totalFindings: 1,
      durationMs: Date.now() - start,
      evidenceRefs: [`checker:${executionId}`],
      limitations: ['Execution interrupted']
    };
  }
}

export { evaluateGuardianGate };
