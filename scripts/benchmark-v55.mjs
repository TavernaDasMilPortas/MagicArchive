import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  getFoundationStatus,
  getFoundationSummary,
  getFoundationSection,
  buildFoundationPreview,
  startOrResumeFoundation
} from '../packages/project-kit/foundation/ritual.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import { buildUnifiedKnowledgeModel, projectProposalFromModel } from '../packages/project-kit/foundation/knowledge-model.mjs';
import { operationalEntityRubric } from '../packages/project-kit/foundation/operational-rubric.mjs';
import { simulateFoundationRouting } from '../packages/project-kit/foundation/routing-simulator.mjs';
import {
  createLargeScaleFoundationFixture,
  createUnityRegressionFixture
} from '../tests/helpers/v55-fixtures.mjs';

function pct(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))].toFixed(2));
}

export async function runBenchmarks() {
  const root = mkdtempSync(join(tmpdir(), 'ma-bench-root-'));
  const data = mkdtempSync(join(tmpdir(), 'ma-bench-data-'));
  const unityRoot = mkdtempSync(join(tmpdir(), 'ma-bench-unity-'));
  createUnityRegressionFixture(unityRoot);

  const pid = 'project-fedcba9876543210';
  const token = 'd'.repeat(64);
  mkdirSync(join(data, 'projects'), { recursive: true });

  const sock = createServer();
  sock.listen(0, '127.0.0.1');
  await once(sock, 'listening');
  const port = sock.address().port;
  await new Promise(r => sock.close(r));
  const cfgPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(cfgPath, JSON.stringify({ data, root, projectId: pid, token, port }));

  let db;
  let srv;
  try {
    db = new DatabaseSync(join(data, 'events.sqlite'));
    applyMigrations(db);
    const fixture = createLargeScaleFoundationFixture(db, pid, root);

    // 1. Full vs compact summary size on >12 MiB fixture
    const tFull0 = performance.now();
    const fullStatus = getFoundationStatus(db, pid, { root, dataDir: data });
    const fullBytes = Buffer.byteLength(JSON.stringify(fullStatus), 'utf8');
    const fullMs = Number((performance.now() - tFull0).toFixed(2));

    const summaryTimings = [];
    let summaryBytes = 0;
    for (let i = 0; i < 10; i++) {
      const t0 = performance.now();
      const s = getFoundationSummary(db, pid);
      summaryTimings.push(performance.now() - t0);
      summaryBytes = Buffer.byteLength(JSON.stringify(s), 'utf8');
    }

    // 2. Section pagination bytes & speed
    const tSec0 = performance.now();
    const secPage = getFoundationSection(db, pid, { section: 'specialists', cursor: 0, limit: 20 });
    const secMs = Number((performance.now() - tSec0).toFixed(2));
    const secBytes = Buffer.byteLength(JSON.stringify(secPage), 'utf8');

    // 3. Preview cold vs warm cache (regenerations on hit = 0) on realistic Unity Foundation session
    const disc = discoverProject(unityRoot, { useCache: false, pageSize: 100 });
    const unityPid = 'project-0011223344556677';
    const { session: unitySession } = startOrResumeFoundation(db, data, unityPid, unityRoot, {
      rootScopes: disc.systems
        .filter(s => s.rootPath !== '.' && s.sampleFiles?.length)
        .map(s => ({ path: s.rootPath, classification: 'authored_candidate', reason: 'bench', evidenceRefs: [s.sampleFiles[0]] }))
    });
    const tPrevCold0 = performance.now();
    const prev1 = buildFoundationPreview(unityRoot, unitySession, {}, null, { db });
    const prevColdMs = Number((performance.now() - tPrevCold0).toFixed(2));
    const tPrevWarm0 = performance.now();
    const prev2 = buildFoundationPreview(unityRoot, unitySession, {}, null, { db });
    const prevWarmMs = Number((performance.now() - tPrevWarm0).toFixed(2));
    const previewHashMatch = prev1.previewHash === prev2.previewHash;

    db.close();
    db = null;

    // 4. HTTP /api/health/fast P50/P95
    srv = spawn(process.execPath, ['apps/local-service/server.mjs'], {
      env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: cfgPath },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let out = '';
    srv.stdout.on('data', d => { out += d; });
    srv.stderr.on('data', d => { out += d; });
    for (let i = 0; i < 200 && !out.includes('http://'); i++) {
      if (srv.exitCode !== null) throw Error('Server exited: ' + out);
      await new Promise(r => setTimeout(r, 50));
    }
    if(!out.includes('http://'))throw Error('Benchmark Core did not start');
    const healthLatencies = [];
    for (let i = 0; i < 15; i++) {
      const h0 = performance.now();
      const r = await fetch(`http://127.0.0.1:${port}/api/health/fast`, { headers: { Authorization: `Bearer ${token}` }, signal:AbortSignal.timeout(5000) });
      const result=await r.json();
      if(!r.ok||result.identityVerified!==true)throw Error('Health benchmark did not verify project identity');
      healthLatencies.push(performance.now() - h0);
    }

    // 5. Unity regression fixture rubric & routing simulation
    const model = buildUnifiedKnowledgeModel(disc, { agents: [], skills: [] }, { projectRoot: unityRoot });
    const proposal = projectProposalFromModel(model);
    const rubric = operationalEntityRubric(proposal);
    const sim = simulateFoundationRouting(proposal);

    // 6. Native portal HTML single-file size
    const portalBytes = statSync(resolve('packages/mcp-server/native-portal.html')).size;

    return {
      measuredAt: new Date().toISOString(),
      environment: {
        os: process.platform,
        arch: process.arch,
        node: process.versions.node
      },
      largeFixture: {
        sourceFixtureBytes:fixture.serializedBytes,
        fullStatusBytes: fullBytes,
        fullStatusMs: fullMs,
        compactSummaryBytes: summaryBytes,
        compactSummaryP50Ms: pct(summaryTimings, 0.5),
        compactSummaryP95Ms: pct(summaryTimings, 0.95),
        sectionPageBytes: secBytes,
        sectionPageMs: secMs
      },
      previewCache: {
        coldMs: prevColdMs,
        warmMs: prevWarmMs,
        previewHashMatch,
        warmCacheHit:prev2.cached===true,
        warmRegenerated:prev2.regenerated!==false
      },
      healthFast: {
        samples: healthLatencies.length,
        p50Ms: pct(healthLatencies, 0.5),
        p95Ms: pct(healthLatencies, 0.95)
      },
      unityQuality: {
        weightedRubricScore: rubric.weightedScore,
        rubricPassed: rubric.rubricPassed,
        routingUnambiguousAccuracy: sim.unambiguousAccuracy,
        routingCases: sim.totalCases
      },
      nativePortalHtmlBytes: portalBytes,
      hostTokenTelemetry: 'unavailable (no official host token counter)'
    };
  } finally {
    db?.close?.();
    if (srv && srv.exitCode === null) srv.kill();
    await new Promise(r => setTimeout(r, 150));
    rmSync(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
    rmSync(data, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
    rmSync(unityRoot, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  console.log(JSON.stringify(await runBenchmarks(), null, 2));
}
