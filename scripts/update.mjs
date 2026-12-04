import { existsSync, mkdirSync, readFileSync, rmSync, cpSync, mkdtempSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sha256File, createBackup } from './backup.mjs';

function extractZip(zipPath, destDir) {
  mkdirSync(destDir, { recursive: true });
  if (process.platform === 'win32') {
    const p = spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath.replaceAll("'", "''")}' -DestinationPath '${destDir.replaceAll("'", "''")}' -Force`], { encoding: 'utf8', timeout: 60000 });
    if (p.status !== 0) throw new Error('Zip extract failed: ' + p.stderr);
  } else {
    const p = spawnSync('unzip', ['-o', zipPath, '-d', destDir], { encoding: 'utf8', timeout: 60000 });
    if (p.status !== 0) throw new Error('Zip extract failed: ' + p.stderr);
  }
}

export function verifyPackageHash(zipPath, expectedSha256) {
  const actual = sha256File(zipPath);
  if (expectedSha256) {
    if (actual.toLowerCase() !== expectedSha256.toLowerCase()) {
      throw new Error(`Package SHA-256 mismatch: expected ${expectedSha256}, got ${actual}`);
    }
    return actual;
  }
  const sumsFile = join(resolve(zipPath, '..'), 'SHA256SUMS.txt');
  if (existsSync(sumsFile)) {
    const line = readFileSync(sumsFile, 'utf8')
      .split(/\r?\n/)
      .find(l => l.trim().endsWith(basename(zipPath)));
    if (line) {
      const listed = line.trim().split(/\s+/)[0];
      if (listed.toLowerCase() !== actual.toLowerCase()) {
        throw new Error(`Package SHA-256 mismatch against SHA256SUMS.txt: expected ${listed}, got ${actual}`);
      }
      return actual;
    }
  }
  throw new Error('Expected SHA-256 hash or SHA256SUMS.txt required to verify release package');
}

export function applyUpdate({
  zipPath,
  expectedSha256 = null,
  targetDir,
  dataDir = null,
  healthCheck = null
}) {
  if (!zipPath || !existsSync(zipPath)) throw new Error('Release package not found');
  if (!targetDir || !existsSync(targetDir)) throw new Error('Target installation directory not found');

  const verifiedHash = verifyPackageHash(zipPath, expectedSha256);
  const staging = mkdtempSync(join(tmpdir(), 'ma-update-stage-'));
  const prevBackup = mkdtempSync(join(tmpdir(), 'ma-update-prev-'));

  try {
    extractZip(zipPath, staging);
    const notesPath = join(staging, 'RELEASE_NOTES.md');
    const releaseNotes = existsSync(notesPath) ? readFileSync(notesPath, 'utf8') : 'No release notes included.';

    let dataBackupDir = null;
    if (dataDir && existsSync(dataDir)) {
      dataBackupDir = createBackup({ dataDir }).target;
    }

    // Snapshot previous target files before swap
    cpSync(targetDir, prevBackup, { recursive: true });

    try {
      cpSync(staging, targetDir, { recursive: true, force: true });
      const checkFn = healthCheck ?? (() => {
        const pkg = join(targetDir, 'package.json');
        const srv = join(targetDir, 'apps', 'local-service', 'server.mjs');
        if (!existsSync(pkg) || !existsSync(srv)) throw new Error('Missing core files after update');
        const syn = spawnSync(process.execPath, ['--check', srv], { encoding: 'utf8', timeout: 10000 });
        if (syn.status !== 0) throw new Error('Health check syntax failure: ' + syn.stderr);
      });
      checkFn(targetDir);
      return { updated: true, rolledBack: false, sha256: verifiedHash, dataBackupDir, releaseNotes };
    } catch (err) {
      // Automatic rollback on failed health check
      cpSync(prevBackup, targetDir, { recursive: true, force: true });
      return { updated: false, rolledBack: true, error: err.message, sha256: verifiedHash, dataBackupDir };
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
    rmSync(prevBackup, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const getArg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const res = applyUpdate({
    zipPath: args.find(a => !a.startsWith('--')),
    expectedSha256: getArg('--sha256'),
    targetDir: getArg('--target') ?? process.cwd(),
    dataDir: getArg('--data')
  });
  console.log(JSON.stringify(res, null, 2));
  if (!res.updated) process.exitCode = 1;
}
