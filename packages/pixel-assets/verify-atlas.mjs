import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function verifyAtlas(repoRoot = root) {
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
  const seen = new Set();
  for (const c of manifest.cells) {
    if (!Number.isInteger(c.index) || c.index < 0 || c.index >= manifest.cellCount || seen.has(c.index)) {
      throw new Error('Invalid or duplicate cell index: ' + c.index);
    }
    seen.add(c.index);
  }
  return { ok: true, sha256: manifest.sha256, cells: manifest.cellCount };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const res = verifyAtlas();
  console.log(JSON.stringify(res));
}
