import { existsSync, mkdirSync, cpSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));

const INCLUDE_PATHS = [
  'package.json',
  'README.md',
  'AGENTS.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'apps/local-service',
  'apps/dashboard/dist',
  'packages',
  'plugins/antigravity',
  'integrations/unity',
  'scripts',
  'docs'
];

function walkFiles(dir, out = []) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name === 'node_modules' || d.name === '.git' || d.name === 'dist-release') continue;
    const p = join(dir, d.name);
    if (d.isDirectory()) walkFiles(p, out);
    else if (d.isFile()) out.push(p);
  }
  return out;
}

export function buildRelease({
  outDir = join(repoRoot, 'dist-release'),
  dryRun = false,
  zip = !dryRun
} = {}) {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  const version = pkg.version;
  const stageName = `magicarchive-${version}-win-portable`;
  const stageDir = join(outDir, stageName);

  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });

  for (const rel of INCLUDE_PATHS) {
    const src = join(repoRoot, rel);
    if (!existsSync(src)) continue;
    const dest = join(stageDir, rel);
    mkdirSync(join(dest, '..'), { recursive: true });
    cpSync(src, dest, {
      recursive: true,
      filter: p => !p.includes(`${sep}node_modules`) && !p.endsWith('.sqlite')
    });
  }

  const notes = [
    `# MagicArchive Release ${version}`,
    '',
    `- Data do empacotamento: ${new Date().toISOString()}`,
    `- Node requerido: >=22.13 (testado em Node ${process.versions.node})`,
    '- Conteúdo: serviço local, dashboard compilado (`apps/dashboard/dist`), MCP server, plugin nativo Antigravity, pacote Unity Editor opcional e scripts de instalação/backup/restauração.',
    '- Nota: distribuição privada local; assinaturas de código/marketplace e certificação em host real permanecem sob responsabilidade da validação local.',
    ''
  ].join('\n');
  writeFileSync(join(stageDir, 'RELEASE_NOTES.md'), notes);

  const files = walkFiles(stageDir).sort();
  const sums = files.map(f => {
    const h = createHash('sha256').update(readFileSync(f)).digest('hex');
    const rel = relative(stageDir, f).split(sep).join('/');
    return `${h}  ${rel}`;
  });
  writeFileSync(join(outDir, 'RELEASE_NOTES.md'), notes);
  writeFileSync(join(stageDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n');

  let zipPath = null;
  let zipSha256 = null;
  if (zip) {
    zipPath = join(outDir, `${stageName}.zip`);
    rmSync(zipPath, { force: true });
    if (process.platform === 'win32') {
      const p = spawnSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${join(stageDir, '*')}' -DestinationPath '${zipPath}' -Force`], { encoding: 'utf8', timeout: 60000 });
      if (p.status !== 0) throw new Error('Compress-Archive failed: ' + p.stderr);
    } else {
      const p = spawnSync('zip', ['-r', zipPath, '.'], { cwd: stageDir, encoding: 'utf8', timeout: 60000 });
      if (p.status !== 0) throw new Error('zip failed: ' + p.stderr);
    }
    zipSha256 = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
    writeFileSync(join(outDir, 'SHA256SUMS.txt'), `${zipSha256}  ${stageName}.zip\n`);
  }

  return { version, stageDir, fileCount: files.length, zipPath, zipSha256 };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const outDir = outIdx >= 0 ? resolve(args[outIdx + 1]) : undefined;
  const dryRun = args.includes('--dry-run');
  const res = buildRelease({ outDir, dryRun, zip: !dryRun });
  console.log(JSON.stringify(res, null, 2));
}
