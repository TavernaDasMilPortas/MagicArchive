import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CanvasBuffer, decodePng, parseColor } from './png-codec.mjs';
import { ARCANE_PALETTE as P, harmonizeBufferToPalette } from './palette.mjs';
import { MAGE_FAMILIES } from './generators-chars.mjs';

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

function loadPackCanvas(pixelAssetsRoot, packId, relPath) {
  const full = join(pixelAssetsRoot, 'source', 'extracted', packId, relPath);
  if (!existsSync(full)) return null;
  const dec = decodePng(readFileSync(full));
  return new CanvasBuffer(dec.width, dec.height, dec.rgba);
}

function findSourceEntry(sourceReport, packId, relPath) {
  return (sourceReport?.entries ?? []).find(e => e.packId === packId && e.relativePath === relPath) ?? null;
}

function blitFitted(dest, src, { flipX = false } = {}) {
  // Trim completely transparent top/bottom padding first so crisp 28px/32px sources fit cleanly without clipping hats or plinths
  let minY = src.height;
  let maxY = -1;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      if (src.getPixel(x, y)[3] > 16) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxY < minY) return;
  const trimH = maxY - minY + 1;
  const targetH = Math.min(dest.height, trimH);
  const startY = dest.height - targetH;
  const startX = Math.floor((dest.width - Math.min(dest.width, src.width)) / 2);

  for (let dy = 0; dy < targetH; dy++) {
    const sy = trimH <= dest.height ? minY + dy : minY + Math.floor((dy * trimH) / dest.height);
    for (let dx = 0; dx < dest.width; dx++) {
      const sxRaw = src.width <= dest.width ? dx - Math.floor((dest.width - src.width) / 2) : Math.floor((dx * src.width) / dest.width);
      if (sxRaw < 0 || sxRaw >= src.width) continue;
      const sx = flipX ? src.width - 1 - sxRaw : sxRaw;
      const px = src.getPixel(sx, sy);
      if (px[3] > 16) dest.setPixel(startX >= 0 ? dx : dx, startY + dy, px);
    }
  }
}

function recolorSpriteBuffer(buf, familySpec, variantIdx) {
  const robeRgb = parseColor(familySpec.robe);
  const trimRgb = parseColor(familySpec.trim);
  const accentRgb = parseColor(familySpec.accent);
  const variantTints = [
    parseColor(P.goldBright),
    parseColor(P.violetGlow),
    parseColor(P.tealBright),
    parseColor(P.crimsonBright),
    parseColor(P.mossBright)
  ];
  const varRgb = variantTints[variantIdx % variantTints.length];

  const out = harmonizeBufferToPalette(buf);
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const idx = (y * out.width + x) * 4;
      if (out.data[idx + 3] < 16) continue;
      const r = out.data[idx];
      const g = out.data[idx + 1];
      const b = out.data[idx + 2];
      // Preserve dark outlines and skin/hair; shift main chromatic garment pixels to family robe & variant accent
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      if (maxC < 40) continue;
      if (sat > 35 && y >= 11) {
        out.data[idx] = Math.round(r * 0.25 + robeRgb[0] * 0.75);
        out.data[idx + 1] = Math.round(g * 0.25 + robeRgb[1] * 0.75);
        out.data[idx + 2] = Math.round(b * 0.25 + robeRgb[2] * 0.75);
      } else if (sat > 35 && y < 11) {
        out.data[idx] = Math.round(r * 0.35 + (variantIdx % 2 === 0 ? trimRgb[0] : accentRgb[0]) * 0.65);
        out.data[idx + 1] = Math.round(g * 0.35 + (variantIdx % 2 === 0 ? trimRgb[1] : accentRgb[1]) * 0.65);
        out.data[idx + 2] = Math.round(b * 0.35 + (variantIdx % 2 === 0 ? trimRgb[2] : accentRgb[2]) * 0.65);
      }
    }
  }
  // Distinctive variant pixel trim on shoulder/hat without distorting character silhouette
  if (variantIdx > 0) {
    out.setPixel(5 + (variantIdx % 3), 6, varRgb);
    out.setPixel(10 - (variantIdx % 2), 6, trimRgb);
  }
  return harmonizeBufferToPalette(out);
}

const ZEROX72_CHAR_BASE = {
  archmage: '0x72_DungeonTilesetII_v1.7/frames/wizzard_m',
  mistress: '0x72_DungeonTilesetII_v1.7/frames/wizzard_f',
  artificer: '0x72_DungeonTilesetII_v1.7/frames/doc',
  guardian: '0x72_DungeonTilesetII_v1.7/frames/knight_m',
  chronicler: '0x72_DungeonTilesetII_v1.7/frames/knight_f',
  cartographer: '0x72_DungeonTilesetII_v1.7/frames/elf_f',
  reporter: '0x72_DungeonTilesetII_v1.7/frames/elf_m',
  apprentice: '0x72_DungeonTilesetII_v1.7/frames/wizzard_f'
};

/**
 * Integrates extracted 0x72 and Kenney CC0 sprites into the canonical Arcane Library
 * assets actually consumed by the dashboard renderer and room templates,
 * harmonizing palette, scale, pivot and provenance without altering original ZIPs.
 */
export function applySourceOverridesToLibraryAssets(pixelAssetsRoot, sourceReport, libraryAssets) {
  if (!Array.isArray(libraryAssets) || !sourceReport?.entries?.length) return 0;

  const byId = new Map(libraryAssets.map(a => [a.id, a]));
  let appliedCount = 0;

  const applyEnvTile = (targetId, packId, relPath, { addOutline = false, postProcess = null } = {}) => {
    const asset = byId.get(targetId);
    const entry = findSourceEntry(sourceReport, packId, relPath);
    const srcBuf = loadPackCanvas(pixelAssetsRoot, packId, relPath);
    if (!asset || !entry || !srcBuf) return false;

    const canvas = new CanvasBuffer(asset.width, asset.height);
    if (srcBuf.width === asset.width && srcBuf.height === asset.height) {
      canvas.data.set(srcBuf.data);
    } else {
      blitFitted(canvas, srcBuf);
    }
    let harmonized = harmonizeBufferToPalette(canvas);
    if (typeof postProcess === 'function') harmonized = postProcess(harmonized);
    if (addOutline) harmonized.addOutline(P.outline);
    if (!harmonized.hasOpaquePixels()) return false;

    asset.buffer = harmonized;
    asset.provenance = {
      origin: `${packId}/${relPath}`,
      originalsKeptSeparateFromDerived: true,
      sourcePack: packId,
      sourceRelPath: relPath,
      sourceSha256: entry.sha256,
      license: entry.license,
      author: entry.author,
      transformations: ['extracted_from_original_zip', 'arcane_palette_harmonized']
    };
    appliedCount++;
    return true;
  };

  const toCoolSlate = b => {
    for (let i = 0; i < b.data.length; i += 4) {
      if (b.data[i + 3] < 16) continue;
      const lum = Math.round(b.data[i] * 0.28 + b.data[i + 1] * 0.52 + b.data[i + 2] * 0.2);
      b.data[i] = Math.min(255, Math.round(lum * 0.56));
      b.data[i + 1] = Math.min(255, Math.round(lum * 0.66));
      b.data[i + 2] = Math.min(255, Math.round(lum * 0.86));
    }
    return harmonizeBufferToPalette(b);
  };

  // 1. 0x72 Stone Floors, Columns, Doors & Sector Banners
  applyEnvTile('floor.stone.slate', '0x72-dungeon-ii', '0x72_DungeonTilesetII_v1.7/frames/floor_1.png', { postProcess: toCoolSlate });
  applyEnvTile('floor.stone.flagstone', '0x72-dungeon-ii', '0x72_DungeonTilesetII_v1.7/frames/floor_2.png', { postProcess: toCoolSlate });
  applyEnvTile('floor.stone.inlay', '0x72-dungeon-ii', '0x72_DungeonTilesetII_v1.7/frames/floor_3.png', {
    postProcess(b) {
      const s = toCoolSlate(b);
      s.setPixel(2, 2, P.goldMid);
      s.setPixel(13, 2, P.goldMid);
      s.setPixel(2, 13, P.goldMid);
      s.setPixel(13, 13, P.goldMid);
      return s;
    }
  });
  applyEnvTile('floor.stone.mosaic', '0x72-dungeon-ii', '0x72_DungeonTilesetII_v1.7/frames/floor_5.png', {
    postProcess(b) {
      const s = toCoolSlate(b);
      s.strokeRect(5, 5, 6, 6, P.violetDeep);
      s.setPixel(7, 7, P.goldBright);
      return s;
    }
  });
  applyEnvTile('arch.pillar.stone', '0x72-dungeon-ii', '0x72_DungeonTilesetII_v1.7/frames/column.png', { postProcess: toCoolSlate });
  applyEnvTile('arch.pillar.arcane', '0x72-dungeon-ii', '0x72_DungeonTilesetII_v1.7/frames/column.png', {
    postProcess(b) {
      const s = toCoolSlate(b);
      s.fillRect(6, 7, 4, 5, P.violetGlow);
      return s;
    }
  });
  applyEnvTile('door.arch.stone', '0x72-dungeon-ii', '0x72_DungeonTilesetII_v1.7/frames/doors_leaf_open.png', { postProcess: toCoolSlate });
  applyEnvTile('door.arch.violet', '0x72-dungeon-ii', '0x72_DungeonTilesetII_v1.7/frames/doors_leaf_open.png', {
    postProcess(b) {
      const s = toCoolSlate(b);
      s.drawLine(3, 1, 12, 1, P.violetGlow);
      s.setPixel(8, 2, P.goldGleam);
      return s;
    }
  });
  for (const [sector, rel] of [
    ['council', '0x72_DungeonTilesetII_v1.7/frames/wall_banner_blue.png'],
    ['workshops', '0x72_DungeonTilesetII_v1.7/frames/wall_banner_red.png'],
    ['academy', '0x72_DungeonTilesetII_v1.7/frames/wall_banner_blue.png'],
    ['archive', '0x72_DungeonTilesetII_v1.7/frames/wall_banner_green.png'],
    ['guardians', '0x72_DungeonTilesetII_v1.7/frames/wall_banner_yellow.png'],
    ['scribes', '0x72_DungeonTilesetII_v1.7/frames/wall_banner_green.png'],
    ['reporter', '0x72_DungeonTilesetII_v1.7/frames/wall_banner_red.png'],
    ['correspondence', '0x72_DungeonTilesetII_v1.7/frames/wall_banner_yellow.png']
  ]) {
    applyEnvTile(`prop.banner.${sector}`, '0x72-dungeon-ii', rel, { addOutline: false });
  }

  // 2. Kenney Tiny Dungeon Wooden Floors & Interior Props
  applyEnvTile('floor.wood.oak', 'kenney-tiny-dungeon', 'Tiles/tile_0048.png', {
    postProcess(b) {
      // Darken warm tiny-dungeon wood slightly to aged oak Arcane Library contrast
      for (let i = 0; i < b.data.length; i += 4) {
        if (b.data[i + 3] < 16) continue;
        b.data[i] = Math.round(b.data[i] * 0.45);
        b.data[i + 1] = Math.round(b.data[i + 1] * 0.36);
        b.data[i + 2] = Math.round(b.data[i + 2] * 0.30);
      }
      return harmonizeBufferToPalette(b);
    }
  });
  applyEnvTile('floor.wood.herringbone', 'kenney-tiny-dungeon', 'Tiles/tile_0050.png', {
    postProcess(b) {
      for (let i = 0; i < b.data.length; i += 4) {
        if (b.data[i + 3] < 16) continue;
        b.data[i] = Math.round(b.data[i] * 0.42);
        b.data[i + 1] = Math.round(b.data[i + 1] * 0.33);
        b.data[i + 2] = Math.round(b.data[i + 2] * 0.28);
      }
      return harmonizeBufferToPalette(b);
    }
  });
  applyEnvTile('prop.books.stack', 'kenney-tiny-dungeon', 'Tiles/tile_0073.png', { addOutline: true });
  applyEnvTile('prop.scroll.roll', 'kenney-tiny-dungeon', 'Tiles/tile_0089.png', { addOutline: true });

  // 3. Kenney Tiny Town Exterior Courtyard Floors & Foliage
  applyEnvTile('floor.courtyard.grass', 'kenney-tiny-town', 'Tiles/tile_0000.png', {
    postProcess(b) {
      for (let i = 0; i < b.data.length; i += 4) {
        if (b.data[i + 3] < 16) continue;
        b.data[i] = Math.round(b.data[i] * 0.45);
        b.data[i + 1] = Math.round(b.data[i + 1] * 0.48);
        b.data[i + 2] = Math.round(b.data[i + 2] * 0.48);
      }
      return harmonizeBufferToPalette(b);
    }
  });
  applyEnvTile('floor.courtyard.stone', 'kenney-tiny-town', 'Tiles/tile_0042.png', {
    postProcess(b) {
      for (let i = 0; i < b.data.length; i += 4) {
        if (b.data[i + 3] < 16) continue;
        b.data[i] = Math.round(b.data[i] * 0.45);
        b.data[i + 1] = Math.round(b.data[i + 1] * 0.48);
        b.data[i + 2] = Math.round(b.data[i + 2] * 0.56);
      }
      return harmonizeBufferToPalette(b);
    }
  });
  applyEnvTile('prop.fern.potted', 'kenney-tiny-town', 'Tiles/tile_0017.png', { addOutline: true });
  applyEnvTile('prop.hedge.box', 'kenney-tiny-town', 'Tiles/tile_0019.png', { addOutline: true });

  // 4. 0x72 Animated Characters across all 8 Mage Families × 5 Variants × 12 Animation States
  const familyByKey = new Map(MAGE_FAMILIES.map(f => [f.family, f]));
  for (const asset of libraryAssets) {
    if (asset.category !== 'character' || !asset.family || !asset.animState) continue;
    const basePrefix = ZEROX72_CHAR_BASE[asset.family];
    const famSpec = familyByKey.get(asset.family);
    if (!basePrefix || !famSpec) continue;

    const variantIdx = Math.max(0, Number(String(asset.variant ?? 'v1').replace('v', '')) - 1);
    const frameMatch = String(asset.id).match(/\.(\d+)$/);
    const frameZeroIdx = frameMatch ? Math.max(0, Number(frameMatch[1]) - 1) : 0;
    const isRun = asset.animState.startsWith('walk_');
    const relPath = `${basePrefix}_${isRun ? 'run' : 'idle'}_anim_f${frameZeroIdx % 4}.png`;
    const entry = findSourceEntry(sourceReport, '0x72-dungeon-ii', relPath);
    const srcBuf = loadPackCanvas(pixelAssetsRoot, '0x72-dungeon-ii', relPath);
    if (!entry || !srcBuf) continue;

    const canvas = new CanvasBuffer(asset.width, asset.height);
    blitFitted(canvas, srcBuf, { flipX: asset.animState === 'walk_w' });
    const recolored = recolorSpriteBuffer(canvas, famSpec, variantIdx);
    // Preserve state readability markers (reading book glow / arrive aura / error ember)
    if (asset.animState === 'error') {
      recolored.fillRect(11, 2, 3, 4, parseColor(P.crimsonBright));
      recolored.setPixel(12, 7, parseColor(P.goldGleam));
    } else if (asset.animState === 'arrive' || asset.animState === 'deliver') {
      recolored.setPixel(2, 3, parseColor(P.goldGleam));
      recolored.setPixel(13, 5, parseColor(P.violetGlow));
    }
    if (!recolored.hasOpaquePixels()) continue;

    asset.buffer = recolored;
    asset.provenance = {
      origin: `0x72-dungeon-ii/${relPath}`,
      originalsKeptSeparateFromDerived: true,
      sourcePack: '0x72-dungeon-ii',
      sourceRelPath: relPath,
      sourceSha256: entry.sha256,
      license: entry.license,
      author: entry.author,
      transformations: ['0x72_character_frame', 'arcane_palette_harmonized', `family_${asset.family}_${asset.variant}`]
    };
    appliedCount++;
  }

  return appliedCount;
}

/**
 * Loads extracted external pack PNGs generically (used by isolated fixture tests or custom packs).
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
      // skip malformed image cleanly
    }
  }

  return derived;
}
