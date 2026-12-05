import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function verifyAtlas(repoRoot = root) {
  // 1. Legacy pilot atlas compatibility check
  const manifestPath = resolve(repoRoot, 'packages/pixel-assets/manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const atlasPaths = [manifest.atlasPath, manifest.publicAtlasPath].filter(Boolean);

  for (const rel of atlasPaths) {
    const abs = resolve(repoRoot, rel);
    if (!existsSync(abs)) throw new Error('Missing atlas file: ' + rel);
    const buf = readFileSync(abs);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
      throw new Error('Invalid PNG header in ' + rel);
    }
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width !== manifest.width || height !== manifest.height) {
      throw new Error(`Dimension mismatch in ${rel}: got ${width}x${height}, expected ${manifest.width}x${manifest.height}`);
    }
    if (width % manifest.tileWidth !== 0 || height % manifest.tileHeight !== 0) {
      throw new Error(`Atlas ${rel} is not aligned to ${manifest.tileWidth}x${manifest.tileHeight} grid`);
    }
    const actualSha = createHash('sha256').update(buf).digest('hex');
    if (actualSha !== manifest.sha256) {
      throw new Error(`SHA-256 mismatch in ${rel}: got ${actualSha}, expected ${manifest.sha256}`);
    }
  }

  if (!Array.isArray(manifest.cells) || manifest.cells.length !== manifest.cellCount) {
    throw new Error('Manifest cellCount mismatch');
  }

  // 2. Arcane Asset Forge multipage atlas verification (v2)
  const forgeManifestPath = resolve(repoRoot, 'packages/pixel-assets/generated/atlases/manifest.json');
  const dashManifestPath = resolve(repoRoot, 'apps/dashboard/public/atlases/manifest.json');
  let forgeStats = null;
  if (existsSync(forgeManifestPath)) {
    const fm = JSON.parse(readFileSync(forgeManifestPath, 'utf8'));
    if (fm.schemaVersion !== 2) throw new Error('Expected Forge manifest schemaVersion 2');
    if (!existsSync(dashManifestPath)) throw new Error('Dashboard public/atlases/manifest.json missing');

    const pageDims = new Map();
    for (const p of fm.pages) {
      for (const baseDir of ['packages/pixel-assets/generated/atlases', 'apps/dashboard/public/atlases']) {
        const pPath = resolve(repoRoot, baseDir, p.file);
        if (!existsSync(pPath)) throw new Error(`Missing Forge atlas page: ${baseDir}/${p.file}`);
        const buf = readFileSync(pPath);
        if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
          throw new Error(`Invalid PNG header in ${p.file}`);
        }
        const w = buf.readUInt32BE(16);
        const h = buf.readUInt32BE(20);
        if (w !== p.width || h !== p.height) {
          throw new Error(`Dimension mismatch in ${p.file}: ${w}x${h} vs ${p.width}x${p.height}`);
        }
        const sha = createHash('sha256').update(buf).digest('hex');
        if (sha !== p.sha256) {
          throw new Error(`SHA-256 mismatch in ${baseDir}/${p.file}`);
        }
      }
      pageDims.set(p.page, { width: p.width, height: p.height });
    }

    const spriteIds = Object.keys(fm.sprites);
    if (spriteIds.length < 200) {
      throw new Error(`Forge semantic bank unexpectedly small: ${spriteIds.length}`);
    }
    for (const [sid, sp] of Object.entries(fm.sprites)) {
      const dims = pageDims.get(sp.page);
      if (!dims) throw new Error(`Sprite ${sid} references missing page ${sp.page}`);
      const [rx, ry, rw, rh] = sp.rect;
      if (rx < 0 || ry < 0 || rx + rw > dims.width || ry + rh > dims.height) {
        throw new Error(`Sprite ${sid} rect out of bounds on page ${sp.page}`);
      }
      if (!sp.provenance?.license) {
        throw new Error(`Sprite ${sid} missing provenance license`);
      }
    }

    for (const [akey, anim] of Object.entries(fm.animations ?? {})) {
      for (const fid of anim.frames) {
        if (!fm.sprites[fid]) throw new Error(`Animation ${akey} missing frame ${fid}`);
      }
    }
    forgeStats = {
      pages: fm.pages.length,
      sprites: spriteIds.length,
      animations: Object.keys(fm.animations ?? {}).length
    };
  }

  return { ok: true, sha256: manifest.sha256, cells: manifest.cellCount, forge: forgeStats };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const res = verifyAtlas();
  console.log(JSON.stringify(res));
}
