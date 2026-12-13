import { existsSync, mkdirSync, copyFileSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {releaseProvenance} from './provenance.mjs';
import {verifiedSourceFilter} from './candidate-source.mjs';
import {buildWindowsInstaller} from './build-installer.mjs';
import {buildNativePortal} from '../build-native-portal.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));

const INCLUDE_PATHS = [
  'package.json',
  'Install-MagicArchive.cmd',
  'Update-MagicArchive.cmd',
  'Start-MagicArchive-Pilot.cmd',
  'Stop-MagicArchive-Pilot.cmd',
  'Transfer-MagicArchive-Library.cmd',
  'README.md',
  'AGENTS.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'apps/local-service',
  'apps/dashboard/dist',
  'packages',
  'plugins/antigravity',
  'integrations/unity',
  'installer',
  'scripts',
  'docs'
];

export const REQUIRED_RELEASE_FILES = [
  'package.json',
  'apps/local-service/server.mjs',
  'apps/dashboard/dist/index.html',
  'packages/mcp-server/index.mjs',
  'packages/mcp-server/native-portal.html',
  'packages/mcp-server/rc6-aux-pane.html',
  'packages/mcp-server/rc6-inline-card.html',
  'packages/mcp-server/rc6-apps.mjs',
  'packages/native-interaction/index.mjs',
  'packages/adapter-antigravity/agent-reconciler.mjs',
  'packages/adapter-antigravity/adaptive-executor.mjs',
  'packages/project-kit/portability/git-library-sync.mjs',
  'packages/portal-unity/rc6-unity-coordinator.mjs',
  'plugins/antigravity/scripts/persistent-mcp.mjs',
  'plugins/antigravity/scripts/companion-binding.mjs',
  'scripts/verify-companion-package.mjs',
  'scripts/open-authenticated-ui.mjs',
  'scripts/advanced-local.mjs',
  'scripts/portal-local-window.mjs',
  'scripts/library-transfer-native.mjs',
  'scripts/library-transfer-request.mjs',
  'scripts/library-import-recovery.mjs',
  'packages/project-kit/portability/portable-preferences.mjs',
  'Transfer-MagicArchive-Library.cmd'
];

function walkFiles(dir, out = []) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name === 'node_modules' || d.name === '.git' || d.name === 'dist-release') continue;
    const p = join(dir, d.name);
    if (p.replaceAll('\\', '/').endsWith('packages/pixel-assets/source/extracted')) continue;
    if (d.isDirectory()) walkFiles(p, out);
    else if (d.isFile()) out.push(p);
  }
  return out;
}

function encodePowershellScript(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function psSingleQuote(str) {
  return `'${String(str).replaceAll("'", "''")}'`;
}

export function createZipArchive(sourceDir, zipPath) {
  rmSync(zipPath, { force: true });
  mkdirSync(resolve(zipPath, '..'), { recursive: true });
  if (process.platform === 'win32') {
    const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$src = [IO.Path]::GetFullPath(${psSingleQuote(resolve(sourceDir))}).TrimEnd([IO.Path]::DirectorySeparatorChar)
$dst = [IO.Path]::GetFullPath(${psSingleQuote(resolve(zipPath))})
$zip = [System.IO.Compression.ZipFile]::Open($dst, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($f in Get-ChildItem -LiteralPath $src -Recurse -File -Force) {
    $rel = $f.FullName.Substring($src.Length + 1).Replace('\\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
  }
} finally {
  $zip.Dispose()
}
`;
    const p = spawnSync('powershell', ['-NoProfile', '-EncodedCommand', encodePowershellScript(psScript)], {
      encoding: 'utf8',
      timeout: 120000
    });
    if (p.status !== 0) throw new Error('Zip creation failed: ' + (p.stderr || p.stdout));
  } else {
    const p = spawnSync('zip', ['-r', '-q', zipPath, '.'], { cwd: sourceDir, encoding: 'utf8', timeout: 120000 });
    if (p.status !== 0) throw new Error('zip failed: ' + (p.stderr || p.stdout));
  }
}

function copyDirSafe(src, dest, filter = null) {
  const st = statSync(src);
  if (st.isFile()) {
    mkdirSync(resolve(dest, '..'), { recursive: true });
    copyFileSync(src, dest);
    return;
  }
  mkdirSync(dest, { recursive: true });
  for (const d of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, d.name);
    const t = join(dest, d.name);
    if (filter && !filter(s)) continue;
    if (d.isSymbolicLink()) continue;
    if (d.isDirectory()) copyDirSafe(s, t, filter);
    else if (d.isFile()) copyFileSync(s, t);
  }
}

export function buildRelease({
  outDir = join(repoRoot, 'dist-release'),
  dryRun = false,
  zip = !dryRun,
  rootDir = repoRoot,
  expectedCommit = null
} = {}) {
  for (const reqRel of REQUIRED_RELEASE_FILES) {
    const reqFull = join(rootDir, reqRel);
    if (!existsSync(reqFull)) {
      throw new Error(`Missing required release artifact: ${reqRel} (build dashboard before packaging)`);
    }
  }

  const provenance=releaseProvenance(rootDir,{dryRun});
  const sourceFilter=expectedCommit===null?null:verifiedSourceFilter(rootDir,provenance,expectedCommit);
  const version=provenance.version;
  const stageName = `magicarchive-${version}-win-portable`;
  const stageDir = join(outDir, stageName);

  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });

  for (const rel of INCLUDE_PATHS) {
    const src = join(rootDir, rel);
    if (!existsSync(src) || (sourceFilter&&!sourceFilter(src))) continue;
    const dest = join(stageDir, rel);
    mkdirSync(join(dest, '..'), { recursive: true });
    copyDirSafe(src, dest, p => {
      const norm = p.replaceAll('\\', '/');
      return (!sourceFilter||sourceFilter(p)) && !p.includes(`${sep}node_modules`) &&
        !norm.endsWith('/packages/pixel-assets/source/extracted') &&
        !/\/packages\/portal-unity\/roslyn\/(?:bin|obj)(?:\/|$)/.test(norm) &&
        !p.endsWith('.sqlite') &&
        !p.endsWith('.sqlite-wal') &&
        !p.endsWith('.sqlite-shm');
    });
  }

  // Always build the shipped MCP UI from source when packaging this checkout.
  // Do not rewrite the tracked bundle: provenance remains the checked-out SHA.
  if(resolve(rootDir)===repoRoot&&existsSync(join(rootDir,'apps/dashboard/src/portal/portalApp.ts'))){
    buildNativePortal({outputPath:join(stageDir,'packages/mcp-server/native-portal.html')});
  }
  if (
    resolve(rootDir) === repoRoot &&
    existsSync(join(rootDir, 'apps/dashboard/node_modules/esbuild')) &&
    existsSync(join(rootDir, 'apps/dashboard/src/rc6/aux-pane-app.ts'))
  ) {
    const builtRc6 = spawnSync(
      process.execPath,
      [
        join(rootDir, 'scripts/build-rc6-mcp-apps.mjs'),
        '--aux-out',
        join(stageDir, 'packages/mcp-server/rc6-aux-pane.html'),
        '--inline-out',
        join(stageDir, 'packages/mcp-server/rc6-inline-card.html')
      ],
      { cwd: rootDir, encoding: 'utf8', timeout: 60000, windowsHide: true }
    );
    if (builtRc6.status !== 0) {
      throw new Error('RC6 MCP Apps build failed: ' + (builtRc6.stderr || builtRc6.stdout));
    }
  }
  for (const reqRel of REQUIRED_RELEASE_FILES) {
    if (!existsSync(join(stageDir, reqRel))) {
      throw new Error(`Staged release missing required file: ${reqRel}`);
    }
  }

  const notes = [
    `# MagicArchive V6-RC6 — candidato ${version}`,
    '',
    `- Data do empacotamento: ${new Date().toISOString()}`,
    `- Node requerido: >=22.13 (testado em Node ${process.versions.node})`,
    '- Conteúdo: serviço local, dashboard compilado (`apps/dashboard/dist`), MCP server, plugin nativo Antigravity, pacote Unity Editor opcional e scripts de instalação/backup/restauração.',
    '- Candidato de homologação, não release: consultar docs/grand-consecration/V6_RC1_RUNBOOK.md e recibo externo da CI. O número nominal não é prova de identidade; conferir SHA do commit e do pacote.',
    '- Nota: distribuição privada local; assinaturas de código/marketplace e certificação em host real permanecem sob responsabilidade da validação local.',
    ''
  ].join('\n');
  writeFileSync(join(stageDir, 'RELEASE_NOTES.md'), notes);

  writeFileSync(join(stageDir,'RELEASE_MANIFEST.json'),JSON.stringify(provenance,null,2)+'\n');
  const files = walkFiles(stageDir).sort();
  const sums = files.map(f => {
    const h = createHash('sha256').update(readFileSync(f)).digest('hex');
    const rel = relative(stageDir, f).split(sep).join('/');
    return `${h}  ${rel}`;
  });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'RELEASE_NOTES.md'), notes);
  writeFileSync(join(outDir,'RELEASE_MANIFEST.json'),JSON.stringify(provenance,null,2)+'\n');
  writeFileSync(join(stageDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n');

  let zipPath = null;
  let zipSha256 = null;
  let installerPath = null;
  let installerSha256 = null;
  const sumLines = [];
  if (zip) {
    zipPath = join(outDir, `${stageName}.zip`);
    createZipArchive(stageDir, zipPath);
    zipSha256 = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
    sumLines.push(`${zipSha256}  ${stageName}.zip`);
    if (process.platform === 'win32') {
      const built = buildWindowsInstaller({
        sourceCs: join(rootDir, 'installer/windows/MagicArchiveSetup.cs'),
        outExe: join(outDir, 'MagicArchive-Setup.exe'),
        payloadZip: zipPath,
        runHeadlessSmoke: true
      });
      if (built.ok) {
        installerPath = built.outExe;
        installerSha256 = createHash('sha256').update(readFileSync(installerPath)).digest('hex');
        sumLines.push(`${installerSha256}  MagicArchive-Setup.exe`);
      }
    }
    writeFileSync(join(outDir, 'SHA256SUMS.txt'), sumLines.join('\n') + '\n');
  }

  return { version, stageDir, fileCount: files.length, zipPath, zipSha256, installerPath, installerSha256, provenance };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const outDir = outIdx >= 0 ? resolve(args[outIdx + 1]) : undefined;
  const dryRun = args.includes('--dry-run');
  const commitIdx=args.indexOf('--expected-commit');
  if(commitIdx>=0&&!args[commitIdx+1])throw Error('Missing --expected-commit value');
  const res = buildRelease({ outDir, dryRun, zip: !dryRun, expectedCommit:commitIdx>=0?args[commitIdx+1]:null });
  console.log(JSON.stringify(res, null, 2));
}
