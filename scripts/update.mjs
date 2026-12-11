import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, copyFileSync, readdirSync, lstatSync } from 'node:fs';
import { join, resolve, basename, dirname, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { sha256File, createBackup } from './backup.mjs';
import { assertServiceStopped } from './service-lock.mjs';
import { REQUIRED_RELEASE_FILES } from './release/build-release.mjs';

function encodePowershellScript(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function validateZipEntryPath(entryName) {
  const normalized = String(entryName ?? '').replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`Unsafe zip entry path: ${entryName}`);
  }
  const segments = normalized.split('/');
  if (segments.some(s => s === '..')) {
    throw new Error(`Zip path traversal detected: ${entryName}`);
  }
  return normalized;
}

function psSingleQuote(str) {
  return `'${String(str).replaceAll("'", "''")}'`;
}

export function extractZipSafe(zipPath, destDir) {
  mkdirSync(destDir, { recursive: true });
  const absZip = resolve(zipPath);
  const absDest = resolve(destDir);

  if (process.platform === 'win32') {
    const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipPath = [IO.Path]::GetFullPath(${psSingleQuote(absZip)})
$destRoot = [IO.Path]::GetFullPath(${psSingleQuote(absDest)})
if (-not $destRoot.EndsWith([IO.Path]::DirectorySeparatorChar)) {
  $destRootWithSep = $destRoot + [IO.Path]::DirectorySeparatorChar
} else {
  $destRootWithSep = $destRoot
}
$archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  foreach ($entry in $archive.Entries) {
    $name = $entry.FullName.Replace('\\', '/')
    if ($name.StartsWith('/') -or ($name -match '^[a-zA-Z]:') -or ($name.Split('/') -contains '..')) {
      throw "Unsafe zip entry path: $($entry.FullName)"
    }
    # Reject Unix symlink mode bits if recorded in ExternalAttributes (0xA000 = 40960)
    $unixMode = ($entry.ExternalAttributes -shr 16) -band 0xF000
    if ($unixMode -eq 0xA000) {
      throw "Symlink entry forbidden in zip: $($entry.FullName)"
    }
    $targetPath = [IO.Path]::GetFullPath([IO.Path]::Combine($destRoot, $name))
    if ($targetPath -ne $destRoot -and -not $targetPath.StartsWith($destRootWithSep, [System.StringComparison]::OrdinalIgnoreCase)) {
      throw "Zip entry escapes destination: $($entry.FullName)"
    }
    if ($name.EndsWith('/')) {
      [IO.Directory]::CreateDirectory($targetPath) | Out-Null
    } else {
      $parent = [IO.Path]::GetDirectoryName($targetPath)
      if ($parent) { [IO.Directory]::CreateDirectory($parent) | Out-Null }
      [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $targetPath, $true)
    }
  }
} finally {
  $archive.Dispose()
}
`;
    const p = spawnSync('powershell', ['-NoProfile', '-EncodedCommand', encodePowershellScript(psScript)], {
      encoding: 'utf8',
      timeout: 120000
    });
    if (p.status !== 0) throw new Error('Zip extract failed: ' + (p.stderr || p.stdout));
  } else {
    const list = spawnSync('unzip', ['-Z1', absZip], { encoding: 'utf8', timeout: 60000 });
    if (list.status !== 0) throw new Error('Zip inspect failed: ' + (list.stderr || list.stdout));
    for (const line of list.stdout.split(/\r?\n/)) {
      if (!line) continue;
      validateZipEntryPath(line);
    }
    const p = spawnSync('unzip', ['-o', '-q', absZip, '-d', absDest], { encoding: 'utf8', timeout: 120000 });
    if (p.status !== 0) throw new Error('Zip extract failed: ' + (p.stderr || p.stdout));
  }

  // Verify no symlinks were introduced during extraction
  const stack = [absDest];
  while (stack.length) {
    const cur = stack.pop();
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      const full = join(cur, entry.name);
      const st = lstatSync(full);
      if (st.isSymbolicLink()) {
        throw new Error('Symlink detected in extracted package: ' + relative(absDest, full));
      }
      if (st.isDirectory()) stack.push(full);
    }
  }
}

function copyDirSafe(src, dest) {
  mkdirSync(dest, { recursive: true });
  for (const d of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, d.name);
    const t = join(dest, d.name);
    if (d.isSymbolicLink()) continue;
    if (d.isDirectory()) copyDirSafe(s, t);
    else if (d.isFile()) copyFileSync(s, t);
  }
}

function listRelativeFiles(rootDir) {
  const out = [];
  const stack = [rootDir];
  while (stack.length) {
    const cur = stack.pop();
    for (const d of readdirSync(cur, { withFileTypes: true })) {
      const p = join(cur, d.name);
      if (d.isDirectory()) stack.push(p);
      else if (d.isFile()&&!lstatSync(p).isSymbolicLink()) out.push(relative(rootDir, p).split(sep).join('/'));
      else throw Error('Non-regular installation entry: '+relative(rootDir,p));
    }
  }
  return out.sort();
}

export function verifyExtractedManifest(stagingDir) {
  const stack=[stagingDir];while(stack.length){const dir=stack.pop();for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(lstatSync(p).isSymbolicLink())throw Error('Symlink forbidden in portable package: '+e.name);if(e.isDirectory())stack.push(p);}}
  for (const reqRel of REQUIRED_RELEASE_FILES) {
    if (!existsSync(join(stagingDir, reqRel))) {
      throw new Error(`Extracted package missing required file: ${reqRel}`);
    }
  }
  const sumsPath = join(stagingDir, 'SHA256SUMS.txt');
  if (!existsSync(sumsPath)) {
    throw new Error('Extracted package missing internal SHA256SUMS.txt');
  }
  const lines = readFileSync(sumsPath, 'utf8')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (!lines.length) throw new Error('Internal SHA256SUMS.txt is empty');

  const listed = new Set();
  for (const line of lines) {
    const m = line.match(/^([a-f0-9]{64})\s+(.+)$/i);
    if (!m) throw new Error(`Invalid SHA256SUMS line: ${line}`);
    const [, expectedHash, relPath] = m;
    const normalized=validateZipEntryPath(relPath);
    const key=process.platform==='win32'?normalized.toLowerCase():normalized;
    if(listed.has(key))throw Error('Duplicate manifest path: '+relPath);
    listed.add(key);
    const full = join(stagingDir, normalized);
    if (!existsSync(full)) {
      throw new Error(`Missing file listed in internal SHA256SUMS.txt: ${relPath}`);
    }
    const actualHash = sha256File(full);
    if (actualHash.toLowerCase() !== expectedHash.toLowerCase()) {
      throw new Error(`Internal SHA-256 mismatch for ${relPath}`);
    }
  }
  for(const rel of listRelativeFiles(stagingDir)){
    if(rel==='SHA256SUMS.txt')continue;
    const key=process.platform==='win32'?rel.toLowerCase():rel;
    if(!listed.has(key))throw Error('Unlisted file in release manifest: '+rel);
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

async function allocateFreePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise(r => s.close(r));
  return port;
}

export async function runLiveServiceHealthCheck(targetDir) {
  for (const reqRel of REQUIRED_RELEASE_FILES) {
    if (!existsSync(join(targetDir, reqRel))) {
      throw new Error(`Missing required file after update: ${reqRel}`);
    }
  }
  const srv = join(targetDir, 'apps', 'local-service', 'server.mjs');
  const syn = spawnSync(process.execPath, ['--check', srv], { encoding: 'utf8', timeout: 10000 });
  if (syn.status !== 0) throw new Error('Health check syntax failure: ' + syn.stderr);

  const port = await allocateFreePort();
  const tempData = join(tmpdir(), 'ma-hc-' + randomUUID().slice(0, 8));
  mkdirSync(tempData, { recursive: true });
  const child = spawn(process.execPath, [srv], {
    cwd: targetDir,
    env: { ...process.env, MAGICARCHIVE_DATA: tempData, MAGICARCHIVE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });

  try {
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && !stdout.includes('http://')) {
      if (child.exitCode !== null) {
        throw new Error(`Health check service exited prematurely (${child.exitCode}): ${stderr || stdout}`);
      }
      await new Promise(r => setTimeout(r, 50));
    }
    if (!stdout.includes('http://')) {
      throw new Error(`Health check service failed to start in time: ${stderr || stdout}`);
    }
    const token = readFileSync(join(tempData, 'token'), 'utf8').trim();
    const baseUrl = `http://127.0.0.1:${port}`;
    const htmlRes = await fetch(baseUrl + '/', { signal: AbortSignal.timeout(4000) });
    if (!htmlRes.ok) throw new Error(`Health check GET / returned HTTP ${htmlRes.status}`);
    const html = await htmlRes.text();
    if (!html.includes('<html') && !html.includes('<!doctype') && !html.includes('<!DOCTYPE')) {
      throw new Error('Health check GET / did not return compiled dashboard HTML');
    }
    const statusRes = await fetch(baseUrl + '/api/status', {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(4000)
    });
    if (!statusRes.ok) throw new Error(`Health check GET /api/status returned HTTP ${statusRes.status}`);
    const statusJson = await statusRes.json();
    if (!statusJson || !Array.isArray(statusJson.projects)) {
      throw new Error('Health check GET /api/status returned unexpected payload');
    }
  } finally {
    child.kill();
    await once(child, 'close').catch(() => {});
    rmSync(tempData, { recursive: true, force: true });
  }
}

export async function applyUpdate({
  zipPath,
  expectedSha256 = null,
  targetDir,
  dataDir = null,
  healthCheck = null,
  pruneManaged = false
}) {
  if (!zipPath || !existsSync(zipPath)) throw new Error('Release package not found');
  if (!targetDir || !existsSync(targetDir)) throw new Error('Target installation directory not found');
  if (dataDir) assertServiceStopped(dataDir, 'applying update');

  const absTarget = resolve(targetDir);
  const parentDir = dirname(absTarget);
  const opId = randomUUID().slice(0, 8);
  const verifiedHash = verifyPackageHash(zipPath, expectedSha256);

  const staging = join(parentDir, `.ma-update-stage-${opId}`);
  const prevBackup = join(parentDir, `.ma-update-prev-${opId}`);
  const journalPath = join(parentDir, `.ma-update-journal-${opId}.json`);
  let preserveRecovery = false;

  try {
    extractZipSafe(zipPath, staging);
    verifyExtractedManifest(staging);

    const notesPath = join(staging, 'RELEASE_NOTES.md');
    const releaseNotes = existsSync(notesPath) ? readFileSync(notesPath, 'utf8') : 'No release notes included.';

    let dataBackupDir = null;
    if (dataDir && existsSync(dataDir)) {
      dataBackupDir = createBackup({ dataDir }).target;
    }

    if(pruneManaged)verifyExtractedManifest(absTarget);
    const prevFiles = listRelativeFiles(absTarget);
    const stagedFiles = listRelativeFiles(staging);
    const prevFileSet = new Set(prevFiles);
    const addedFiles = stagedFiles.filter(f => !prevFileSet.has(f));

    const hashes=(root,files)=>Object.fromEntries(files.map(rel=>[rel,sha256File(join(root,rel))]));
    const before=hashes(absTarget,prevFiles),incoming=hashes(staging,stagedFiles);
    const exact=(root,expected)=>JSON.stringify(hashes(root,listRelativeFiles(root)))===JSON.stringify(expected);
    writeFileSync(journalPath, JSON.stringify({
      schemaVersion:2,opId,
      targetDir: absTarget,
      previousBackup:prevBackup,
      sha256: verifiedHash,
      prevFiles,
      addedFiles,
      before,incoming,pruneManaged,
      startedAt: new Date().toISOString()
    }, null, 2),{flag:'wx',mode:0o600});

    copyDirSafe(absTarget, prevBackup);
    if(!exact(prevBackup,before)||!exact(absTarget,before))throw Error('Installation changed during backup; update not applied');

    try {
      copyDirSafe(staging, absTarget);
      if(pruneManaged){const incoming=new Set(stagedFiles);for(const rel of prevFiles)if(!incoming.has(rel))rmSync(join(absTarget,rel),{force:true});verifyExtractedManifest(absTarget);}
      const checkFn = healthCheck ?? runLiveServiceHealthCheck;
      await checkFn(absTarget);
      return { updated: true, rolledBack: false, sha256: verifiedHash, dataBackupDir, releaseNotes };
    } catch (err) {
      try {
      // A concurrent human edit or unexpected file is not part of this update.
      // Inspect the complete target before touching any rollback path.
      if(!exact(prevBackup,before))throw Error('Previous installation backup changed');
      const current=hashes(absTarget,listRelativeFiles(absTarget));
      const own=(obj,key)=>Object.hasOwn(obj,key);
      const all=new Set([...Object.keys(before),...Object.keys(incoming),...Object.keys(current)]);
      const conflicts=[];
      for(const rel of all){
        const actual=own(current,rel)?current[rel]:null;
        const old=own(before,rel)?before[rel]:null;
        const next=own(incoming,rel)?incoming[rel]:(pruneManaged?null:old);
        if(actual!==old&&actual!==next)conflicts.push(rel);
      }
      if(conflicts.length)throw Error('Divergent installation files preserved; inspect journal: '+conflicts.slice(0,10).join(', '));
      for (const rel of addedFiles) {
        if(own(current,rel))rmSync(join(absTarget,rel));
      }
      copyDirSafe(prevBackup, absTarget);
      if(!exact(absTarget,before))throw Error('Rollback verification failed');
      } catch (restoreError) { preserveRecovery=true; throw Error('Rollback incomplete; keep recovery at '+prevBackup+' / '+journalPath+': '+restoreError.message); }
      return { updated: false, rolledBack: true, error: err.message, sha256: verifiedHash, dataBackupDir };
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
    if(!preserveRecovery){rmSync(prevBackup, { recursive: true, force: true });rmSync(journalPath, { force: true });}
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const getArg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  if (args.includes('--preview')) {
    const zipPath = args[0];
    const verifiedHash = verifyPackageHash(zipPath, getArg('--sha256'));
    const stage = join(tmpdir(), 'ma-preview-' + randomUUID());
    try {
      extractZipSafe(zipPath, stage);
      verifyExtractedManifest(stage);
      const pkg = JSON.parse(readFileSync(join(stage,'package.json'),'utf8'));
      const target = getArg('--target') ?? process.cwd();
      const installed = JSON.parse(readFileSync(join(target,'package.json'),'utf8'));
      console.log(JSON.stringify({preview:true,currentVersion:installed.version,newVersion:pkg.version,sha256:verifiedHash,files:listRelativeFiles(stage).length,releaseNotes:readFileSync(join(stage,'RELEASE_NOTES.md'),'utf8')},null,2));
    } finally { rmSync(stage,{recursive:true,force:true}); }
  } else {
  const res = await applyUpdate({
    zipPath: args.find(a => !a.startsWith('--')),
    expectedSha256: getArg('--sha256'),
    targetDir: getArg('--target') ?? process.cwd(),
    dataDir: getArg('--data')
  });
  console.log(JSON.stringify(res, null, 2));
  if (!res.updated) process.exitCode = 1;
  }
}
