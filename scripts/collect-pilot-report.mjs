import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function probe(cmd, args) {
  try {
    const p = spawnSync(cmd, args, { encoding: 'utf8', timeout: 5000 });
    return { available: p.status === 0, output: (p.stdout || p.stderr || '').trim().split(/\r?\n/)[0] ?? '' };
  } catch {
    return { available: false, output: '' };
  }
}

export async function collectPilotReport({
  configPath = process.env.MAGICARCHIVE_CONFIG ?? null,
  outPath = null
} = {}) {
  const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const capabilitiesPath = join(repoRoot, 'fixtures', 'capabilities.json');
  const capabilities = existsSync(capabilitiesPath) ? JSON.parse(readFileSync(capabilitiesPath, 'utf8')) : null;

  const env = {
    platform: process.platform,
    arch: process.arch,
    node: process.versions.node,
    git: probe('git', ['--version']),
    agy: probe('agy', ['--version'])
  };

  let service = { reachable: false };
  let diagnostics = null;
  let metrics = null;

  if (configPath && existsSync(configPath)) {
    const conf = JSON.parse(readFileSync(configPath, 'utf8'));
    const base = 'http://127.0.0.1:' + (conf.port ?? 47831);
    const headers = { Authorization: 'Bearer ' + conf.token };
    try {
      const dRes = await fetch(base + '/api/diagnostics?project=' + encodeURIComponent(conf.projectId), { headers, signal: AbortSignal.timeout(3000) });
      if (dRes.ok) {
        service.reachable = true;
        diagnostics = await dRes.json();
      }
      const mRes = await fetch(base + '/api/metrics?project=' + encodeURIComponent(conf.projectId), { headers, signal: AbortSignal.timeout(3000) });
      if (mRes.ok) metrics = await mRes.json();
    } catch (err) {
      service.error = err.message;
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    redacted: true,
    environment: env,
    service,
    diagnostics,
    metrics,
    capabilitiesSnapshot: capabilities,
    note: 'Tokens, credentials and full prompts are strictly excluded from this report.'
  };

  if (outPath) {
    writeFileSync(resolve(outPath), JSON.stringify(report, null, 2) + '\n');
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const outPath = outIdx >= 0 ? args[outIdx + 1] : null;
  const rep = await collectPilotReport({ outPath });
  if (!outPath) console.log(JSON.stringify(rep, null, 2));
  else console.log('Sanitized pilot report written to ' + resolve(outPath));
}
