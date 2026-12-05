import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { decodePng } from './png-codec.mjs';

export const KNOWN_SOURCE_PACKS = [
  {
    packId: '0x72-dungeon-ii',
    zipName: '0x72_DungeonTilesetII_v1.7.zip',
    title: '0x72 DungeonTilesetII v1.7',
    author: '0x72 (Robert Norenberg)',
    license: 'CC0 1.0 Universal',
    url: 'https://0x72.itch.io/dungeontileset-ii',
    expectedZipSha256: 'a5b23341ebc831d7798bfb9666d864a08c079bb7aed18e3cf023a27d517c1512'
  },
  {
    packId: 'kenney-tiny-dungeon',
    zipName: 'kenney_tiny-dungeon.zip',
    title: 'Kenney Tiny Dungeon 1.0',
    author: 'Kenney',
    license: 'CC0 1.0 Universal',
    url: 'https://kenney.nl/assets/tiny-dungeon',
    expectedZipSha256: 'c109438ab06f65fd80f9b2686a4cf9c7c11dc64444b47333ec71d602f8bb5fc7'
  },
  {
    packId: 'kenney-tiny-town',
    zipName: 'kenney_tiny-town.zip',
    title: 'Kenney Tiny Town 1.1',
    author: 'Kenney',
    license: 'CC0 1.0 Universal',
    url: 'https://kenney.nl/assets/tiny-town',
    expectedZipSha256: '9768692dccff1d706408a5aedd6ca4f6cd1409506cbc84cb2f862919764be977'
  }
];

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function psSingleQuote(str) {
  return `'${String(str).replaceAll("'", "''")}'`;
}

function extractSourceZip(zipPath, destDir) {
  mkdirSync(destDir, { recursive: true });
  if (process.platform === 'win32') {
    const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::OpenRead(${psSingleQuote(resolve(zipPath))})
$root = [IO.Path]::GetFullPath(${psSingleQuote(resolve(destDir))})
try {
  foreach ($e in $z.Entries) {
    $name = $e.FullName.Replace('\\', '/')
    if ($name.StartsWith('/') -or $name.Split('/') -contains '..' -or $name -match '(^|/)__MACOSX(/|$)' -or ([IO.Path]::GetFileName($name)).StartsWith('._')) { continue }
    $out = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $name))
    if ($name.EndsWith('/')) { [IO.Directory]::CreateDirectory($out) | Out-Null }
    else {
      $p = [IO.Path]::GetDirectoryName($out)
      if ($p) { [IO.Directory]::CreateDirectory($p) | Out-Null }
      [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $out, $true)
    }
  }
} finally { $z.Dispose() }
`;
    const enc = Buffer.from(script, 'utf16le').toString('base64');
    const p = spawnSync('powershell', ['-NoProfile', '-EncodedCommand', enc], { encoding: 'utf8', timeout: 60000 });
    if (p.status !== 0) throw new Error('Source ZIP extract failed: ' + p.stderr);
  } else {
    const p = spawnSync('unzip', ['-o', '-q', resolve(zipPath), '-d', resolve(destDir)], { encoding: 'utf8', timeout: 60000 });
    if (p.status !== 0) throw new Error('Source ZIP extract failed: ' + p.stderr);
  }
}

function classifySourceFile(packId, relPath) {
  const lower = relPath.toLowerCase();
  if (lower.includes('wizzard') || lower.includes('knight') || lower.includes('elf') || lower.includes('character')) {
    return { family: 'character_reference', semanticHint: lower.includes('wizzard') ? 'mage' : 'companion' };
  }
  if (lower.includes('wall') || lower.includes('floor') || lower.includes('door') || lower.includes('column')) {
    return { family: 'architecture_reference', semanticHint: 'structure' };
  }
  if (lower.includes('chest') || lower.includes('crate') || lower.includes('table') || lower.includes('flask') || lower.includes('potion')) {
    return { family: 'prop_reference', semanticHint: 'furniture_or_prop' };
  }
  if (packId === 'kenney-tiny-town') {
    return { family: 'exterior_and_town_reference', semanticHint: 'courtyard_or_roof' };
  }
  return { family: 'tileset_reference', semanticHint: 'general' };
}

function walkPngs(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name === '__MACOSX' || d.name.startsWith('._')) continue;
    const full = join(dir, d.name);
    if (d.isDirectory()) walkPngs(full, out);
    else if (d.isFile() && d.name.toLowerCase().endsWith('.png')) out.push(full);
  }
  return out.sort();
}

export function importAndInventorySources(pixelAssetsRoot) {
  const sourceDir = join(pixelAssetsRoot, 'source');
  const extractedBase = join(sourceDir, 'extracted');
  const catalogDir = join(pixelAssetsRoot, 'catalog');
  mkdirSync(sourceDir, { recursive: true });
  mkdirSync(catalogDir, { recursive: true });

  const packs = [];
  const entries = [];

  for (const meta of KNOWN_SOURCE_PACKS) {
    const zipPath = join(sourceDir, meta.zipName);
    if (!existsSync(zipPath)) {
      packs.push({
        ...meta,
        status: 'source_zip_not_present_locally',
        zipSha256: null,
        hashMatchesExpected: null,
        fileCount: 0,
        note: `Coloque ${meta.zipName} em packages/pixel-assets/source/ para extrair e harmonizar automaticamente.`
      });
      continue;
    }

    const zipBytes = readFileSync(zipPath);
    const actualZipSha256 = sha256(zipBytes);
    const extractDir = join(extractedBase, meta.packId);
    extractSourceZip(zipPath, extractDir);

    const pngs = walkPngs(extractDir);
    for (const pngPath of pngs) {
      const relPath = relative(extractDir, pngPath).split(sep).join('/');
      const raw = readFileSync(pngPath);
      let dims = { width: null, height: null };
      try {
        const dec = decodePng(raw);
        dims = { width: dec.width, height: dec.height };
      } catch {
        // leave null if non-8-bit
      }
      const cls = classifySourceFile(meta.packId, relPath);
      entries.push({
        sourceId: `${meta.packId}:${relPath}`,
        packId: meta.packId,
        license: meta.license,
        author: meta.author,
        relativePath: relPath,
        sha256: sha256(raw),
        ...dims,
        ...cls
      });
    }

    packs.push({
      ...meta,
      status: 'extracted_and_inventoried',
      zipSha256: actualZipSha256,
      hashMatchesExpected: actualZipSha256 === meta.expectedZipSha256,
      fileCount: pngs.length,
      extractedPath: relative(pixelAssetsRoot, extractDir).split(sep).join('/')
    });
  }

  const sourcesReport = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    originalsKeptSeparateFromDerived: true,
    packs,
    entries
  };
  writeFileSync(join(catalogDir, 'sources.json'), JSON.stringify(sourcesReport, null, 2) + '\n');
  return sourcesReport;
}
