import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CanvasBuffer, decodePng } from './png-codec.mjs';
import { harmonizeBufferToPalette } from './palette.mjs';

function slugifySprite(packId, relPath) {
  return (
    packId +
    '.' +
    relPath
      .replace(/\.png$/i, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase()
  );
}

/**
 * Loads extracted external pack PNGs, quantizes colors onto ARCANE_PALETTE,
 * normalizes pivots/metadata, and attaches full SHA-256 + license provenance.
 * Originals under packages/pixel-assets/source/ are never modified.
 */
export function harmonizeExtractedSources(pixelAssetsRoot, sourceReport, { maxDerived = 250 } = {}) {
  const entries = Array.isArray(sourceReport?.entries) ? sourceReport.entries : [];
  const derived = [];

  for (const entry of entries) {
    if (derived.length >= maxDerived) break;
    if (!entry.width || !entry.height || entry.width > 64 || entry.height > 64) continue;
    const pngPath = join(pixelAssetsRoot, 'source', 'extracted', entry.packId, entry.relativePath);
    if (!existsSync(pngPath)) continue;

    try {
      const dec = decodePng(readFileSync(pngPath));
      const rawBuf = new CanvasBuffer(dec.width, dec.height, dec.rgba);
      const harmonized = harmonizeBufferToPalette(rawBuf);
      if (!harmonized.hasOpaquePixels()) continue;

      const id = `ext.${slugifySprite(entry.packId, entry.relativePath)}`;
      derived.push({
        id,
        category: entry.family ?? 'external_harmonized',
        width: harmonized.width,
        height: harmonized.height,
        pivot: [Math.floor(harmonized.width / 2), harmonized.height - 1],
        footprint: [1, 1],
        collision: false,
        layer: entry.family === 'architecture_reference' ? 'wall' : 'props',
        tags: ['external-source', entry.packId, entry.semanticHint ?? 'harmonized'],
        buffer: harmonized,
        provenance: {
          origin: `${entry.packId}/${entry.relativePath}`,
          originalsKeptSeparateFromDerived: true,
          sourcePack: entry.packId,
          sourceRelPath: entry.relativePath,
          sourceSha256: entry.sha256,
          license: entry.license,
          author: entry.author,
          harmonizedPalette: 'ARCANE_PALETTE'
        }
      });
    } catch {
      // skip non-8-bit or malformed image cleanly without aborting build
    }
  }

  return derived;
}
