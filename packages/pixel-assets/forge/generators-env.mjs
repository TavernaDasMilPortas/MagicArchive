import { CanvasBuffer } from './png-codec.mjs';
import { ARCANE_PALETTE as P } from './palette.mjs';

function makeAsset(id, category, buf, meta = {}) {
  return {
    id,
    category,
    width: buf.width,
    height: buf.height,
    buffer: buf,
    pivot: meta.pivot ?? [Math.floor(buf.width / 2), Math.floor(buf.height / 2)],
    footprint: meta.footprint ?? [Math.max(1, Math.round(buf.width / 16)), Math.max(1, Math.round(buf.height / 16))],
    collision: meta.collision ?? false,
    connectivity: meta.connectivity ?? null,
    layer: meta.layer ?? 'props',
    tags: meta.tags ?? [],
    provenance: {
      origin: 'arcane-asset-forge:deterministic-pixel-synthesis',
      license: 'CC0-1.0 (MagicArchive Original)',
      author: 'MagicArchive Arcane Asset Forge',
      sourceRef: meta.sourceRef ?? null,
      transformations: meta.transformations ?? ['pixel_synthesis', 'arcane_palette_harmonized']
    }
  };
}

function seededNoise(seed, x, y) {
  let h = (seed ^ Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function buildFloorTile(id, variant, seed) {
  const b = new CanvasBuffer(16, 16);
  if (variant === 'stone_slate' || variant === 'stone_flagstone' || variant === 'stone_inlay' || variant === 'stone_mosaic') {
    b.fillRect(0, 0, 16, 16, P.stoneDark);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = seededNoise(seed, x, y) % 16;
        const isMortar = y % 8 === 0 || (x + (Math.floor(y / 8) * 4)) % 8 === 0;
        if (isMortar) {
          b.setPixel(x, y, P.void);
        } else if (n < 3) {
          b.setPixel(x, y, P.stoneLight);
        } else if (n < 12) {
          b.setPixel(x, y, P.stoneMid);
        }
      }
    }
    if (variant === 'stone_inlay') {
      b.strokeRect(2, 2, 12, 12, P.violetDeep);
      b.setPixel(2, 2, P.goldMid);
      b.setPixel(13, 2, P.goldMid);
      b.setPixel(2, 13, P.goldMid);
      b.setPixel(13, 13, P.goldMid);
    } else if (variant === 'stone_mosaic') {
      b.fillRect(5, 5, 6, 6, P.tealDeep);
      b.strokeRect(6, 6, 4, 4, P.goldDark);
      b.setPixel(7, 7, P.violetGlow);
      b.setPixel(8, 8, P.violetGlow);
    } else if (variant === 'stone_flagstone') {
      b.drawLine(1, 1, 6, 1, P.stoneHighlight);
      b.drawLine(9, 9, 14, 9, P.stoneHighlight);
    }
  } else if (variant === 'wood_oak' || variant === 'wood_herringbone') {
    b.fillRect(0, 0, 16, 16, P.woodMid);
    if (variant === 'wood_oak') {
      for (let y = 0; y < 16; y++) {
        if (y % 4 === 0) b.drawLine(0, y, 15, y, P.woodDark);
        else if (y % 4 === 1) b.drawLine(0, y, 15, y, P.woodLight);
        const plankSplit = (Math.floor(y / 4) * 7 + 5) % 14 + 1;
        b.setPixel(plankSplit, y, P.woodDark);
      }
      b.setPixel(3, 2, P.woodHighlight);
      b.setPixel(11, 6, P.woodHighlight);
    } else {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const diag = (x + y) % 4 === 0 || (x - y + 16) % 8 === 0;
          if (diag) b.setPixel(x, y, P.woodDark);
          else if ((x + y) % 4 === 1) b.setPixel(x, y, P.woodLight);
        }
      }
    }
  } else if (variant === 'courtyard_stone') {
    b.fillRect(0, 0, 16, 16, P.stoneMid);
    b.strokeRect(0, 0, 8, 8, P.stoneDark);
    b.strokeRect(8, 8, 8, 8, P.stoneDark);
    b.setPixel(2, 2, P.stoneHighlight);
    b.setPixel(10, 10, P.stoneHighlight);
    b.setPixel(7, 8, P.mossMid);
    b.setPixel(8, 7, P.mossLight);
  } else if (variant === 'courtyard_grass') {
    b.fillRect(0, 0, 16, 16, P.mossDeep);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = seededNoise(seed + 77, x, y) % 10;
        if (n < 4) b.setPixel(x, y, P.mossMid);
        else if (n === 8) b.setPixel(x, y, P.mossLight);
      }
    }
    b.setPixel(3, 4, P.mossBright);
    b.setPixel(11, 10, P.mossBright);
    b.setPixel(12, 9, P.goldBright);
  }
  return makeAsset(id, 'floor', b, { layer: 'floor', collision: false, tags: ['floor', variant] });
}

function buildWallMask(mask) {
  // mask bits: 1=N, 2=E, 4=S, 8=W (connected wall neighbors)
  const b = new CanvasBuffer(16, 16);
  b.fillRect(0, 0, 16, 16, P.stoneDark);
  // Top cut-away face
  b.fillRect(1, 1, 14, 10, P.stoneMid);
  b.fillRect(2, 2, 12, 8, P.stoneLight);
  // Warm upper-left highlight on cut-away wall lip
  b.drawLine(1, 1, 14, 1, P.stoneHighlight);
  b.drawLine(1, 1, 1, 11, P.stoneHighlight);
  // Front vertical masonry face on south edge when no south wall
  if (!(mask & 4)) {
    b.fillRect(0, 11, 16, 5, P.stoneDark);
    b.fillRect(1, 11, 6, 4, P.stoneMid);
    b.fillRect(8, 11, 7, 4, P.stoneMid);
    b.drawLine(0, 15, 15, 15, P.outline);
  }
  if (mask & 1) b.fillRect(3, 0, 10, 4, P.stoneLight);
  if (mask & 2) b.fillRect(12, 2, 4, 9, P.stoneLight);
  if (mask & 8) b.fillRect(0, 2, 4, 9, P.stoneLight);
  // Arcane carved trim line along top
  b.drawLine(3, 5, 12, 5, P.violetDeep);
  return makeAsset(`wall.stone.mask_${String(mask).padStart(2, '0')}`, 'architecture', b, {
    layer: 'wall',
    collision: true,
    connectivity: { mask, n: Boolean(mask & 1), e: Boolean(mask & 2), s: Boolean(mask & 4), w: Boolean(mask & 8) },
    tags: ['wall', 'autotile']
  });
}

export function generateEnvironmentAssets(seed = 7071) {
  const assets = [];

  // 1. Floors (8)
  const floorVariants = [
    ['floor.stone.slate', 'stone_slate'],
    ['floor.stone.flagstone', 'stone_flagstone'],
    ['floor.stone.inlay', 'stone_inlay'],
    ['floor.stone.mosaic', 'stone_mosaic'],
    ['floor.wood.oak', 'wood_oak'],
    ['floor.wood.herringbone', 'wood_herringbone'],
    ['floor.courtyard.stone', 'courtyard_stone'],
    ['floor.courtyard.grass', 'courtyard_grass']
  ];
  for (let i = 0; i < floorVariants.length; i++) {
    assets.push(buildFloorTile(floorVariants[i][0], floorVariants[i][1], seed + i * 19));
  }

  // 2. Wall Autotile 16 masks + 4 wall caps + 4 columns + 6 doors/arches + 4 windows/stairs (34)
  for (let m = 0; m < 16; m++) assets.push(buildWallMask(m));

  const capH = new CanvasBuffer(16, 16);
  capH.fillRect(0, 2, 16, 12, P.void);
  capH.fillRect(0, 3, 16, 9, P.stoneDark);
  capH.drawLine(0, 3, 15, 3, P.stoneHighlight);
  capH.drawLine(0, 12, 15, 12, P.goldDark);
  assets.push(makeAsset('wall.cap.h', 'architecture', capH, { layer: 'ceiling', collision: false }));

  const capV = new CanvasBuffer(16, 16);
  capV.fillRect(2, 0, 12, 16, P.void);
  capV.fillRect(3, 0, 10, 16, P.stoneDark);
  capV.drawLine(3, 0, 3, 15, P.stoneHighlight);
  capV.drawLine(12, 0, 12, 15, P.goldDark);
  assets.push(makeAsset('wall.cap.v', 'architecture', capV, { layer: 'ceiling', collision: false }));

  const capCorner = new CanvasBuffer(16, 16);
  capCorner.fillRect(2, 2, 12, 12, P.stoneDark);
  capCorner.strokeRect(2, 2, 12, 12, P.stoneHighlight);
  capCorner.fillRect(5, 5, 6, 6, P.violetDeep);
  assets.push(makeAsset('wall.cap.corner', 'architecture', capCorner, { layer: 'ceiling', collision: false }));

  const capArch = new CanvasBuffer(16, 16);
  capArch.fillRect(0, 0, 16, 7, P.stoneDark);
  capArch.fillRect(2, 1, 12, 5, P.stoneMid);
  capArch.drawLine(1, 6, 14, 6, P.goldMid);
  assets.push(makeAsset('wall.cap.arch', 'architecture', capArch, { layer: 'ceiling', collision: false }));

  // 4 Columns
  for (const [cid, cMain, cTrim] of [
    ['arch.pillar.stone', P.stoneLight, P.stoneHighlight],
    ['arch.pillar.wood', P.woodMid, P.woodHighlight],
    ['arch.pillar.arcane', P.violetMid, P.violetGlow],
    ['arch.pillar.courtyard', P.stoneMid, P.mossLight]
  ]) {
    const c = new CanvasBuffer(16, 24);
    c.fillEllipse(8, 21, 5, 2, '#0b0c12aa', true);
    c.fillRect(4, 3, 8, 18, P.outline);
    c.fillRect(5, 4, 6, 16, cMain);
    c.fillRect(4, 2, 8, 3, cTrim);
    c.fillRect(4, 18, 8, 3, cTrim);
    c.drawLine(6, 5, 6, 17, P.parchmentLight);
    assets.push(makeAsset(cid, 'architecture', c, { layer: 'tall', pivot: [8, 21], footprint: [1, 1], collision: true }));
  }

  // 6 Doors & Arches
  for (const [did, open, tint] of [
    ['door.arch.stone', true, P.stoneHighlight],
    ['door.arch.violet', true, P.violetGlow],
    ['door.oak.closed', false, P.woodLight],
    ['door.oak.open', true, P.woodLight],
    ['door.iron.closed', false, P.steelMid],
    ['door.portal.arcane', true, P.arcane ?? P.violetBright]
  ]) {
    const d = new CanvasBuffer(16, 16);
    d.fillRect(1, 0, 14, 16, P.stoneDark);
    d.fillRect(2, 1, 12, 15, P.stoneMid);
    d.drawLine(3, 1, 12, 1, tint);
    if (!open) {
      d.fillRect(4, 3, 8, 12, tint);
      d.strokeRect(4, 3, 8, 12, P.outline);
      d.setPixel(10, 9, P.goldGleam);
    } else {
      d.fillRect(4, 3, 8, 13, P.void);
      if (did.includes('portal')) {
        d.fillEllipse(8, 9, 3, 5, P.violetMid);
        d.setPixel(8, 8, P.goldGleam);
      }
    }
    assets.push(makeAsset(did, 'architecture', d, { layer: open ? 'floor' : 'wall', collision: !open }));
  }

  // 4 Stained windows & stairs
  for (const [wid, glow] of [
    ['window.stained.violet', P.violetGlow],
    ['window.stained.gold', P.candleGlow]
  ]) {
    const w = new CanvasBuffer(16, 16);
    w.fillRect(2, 1, 12, 14, P.stoneDark);
    w.fillRect(4, 3, 8, 10, glow);
    w.drawLine(8, 3, 8, 12, P.outline);
    w.drawLine(4, 7, 11, 7, P.outline);
    assets.push(makeAsset(wid, 'architecture', w, { layer: 'wall', collision: true }));
  }
  for (const [sid, up] of [['arch.stairs.up', true], ['arch.stairs.down', false]]) {
    const s = new CanvasBuffer(16, 16);
    s.fillRect(1, 1, 14, 14, P.stoneDark);
    for (let i = 0; i < 5; i++) {
      const shade = up ? (i % 2 ? P.stoneHighlight : P.stoneLight) : (i % 2 ? P.stoneMid : P.stoneDark);
      s.fillRect(2, 2 + i * 2 + (up ? 0 : 2), 12, 2, shade);
    }
    s.strokeRect(1, 1, 14, 14, P.goldDark);
    assets.push(makeAsset(sid, 'architecture', s, { layer: 'floor', collision: false }));
  }

  // 13 Ornate Carpets (9-slice burgundy/gold + 4 runners/courtyard edges)
  const carpetParts = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'];
  for (const part of carpetParts) {
    const cp = new CanvasBuffer(16, 16);
    cp.fillRect(0, 0, 16, 16, P.crimsonMid);
    if (part.includes('t')) cp.fillRect(0, 0, 16, 2, P.goldBright);
    if (part.includes('b')) cp.fillRect(0, 14, 16, 2, P.goldBright);
    if (part.includes('l')) cp.fillRect(0, 0, 2, 16, P.goldBright);
    if (part.includes('r')) cp.fillRect(14, 0, 2, 16, P.goldBright);
    if (part === 'c') {
      cp.strokeRect(5, 5, 6, 6, P.goldDark);
      cp.setPixel(7, 7, P.goldGleam);
      cp.setPixel(8, 8, P.goldGleam);
    }
    assets.push(makeAsset(`carpet.burgundy.${part}`, 'architecture', cp, { layer: 'carpet', collision: false }));
  }
  for (const [rid, c1, c2, horiz] of [
    ['carpet.runner.v', P.violetDeep, P.goldBright, false],
    ['carpet.runner.h', P.violetDeep, P.goldBright, true],
    ['carpet.violet.c', P.violetMid, P.goldMid, true],
    ['carpet.courtyard.edge', P.stoneHighlight, P.mossMid, true]
  ]) {
    const r = new CanvasBuffer(16, 16);
    r.fillRect(0, 0, 16, 16, c1);
    if (horiz) {
      r.fillRect(0, 1, 16, 1, c2);
      r.fillRect(0, 14, 16, 1, c2);
    } else {
      r.fillRect(1, 0, 1, 16, c2);
      r.fillRect(14, 0, 1, 16, c2);
    }
    assets.push(makeAsset(rid, 'architecture', r, { layer: 'carpet', collision: false }));
  }

  // 3. Furniture & Instruments (~38 distinct items)
  // Bookshelves (6 variants, 16x24 tall)
  for (const [bid, mode] of [
    ['furniture.bookshelf.oak.empty', 'empty'],
    ['furniture.bookshelf.oak.partial', 'partial'],
    ['furniture.bookshelf.oak.full', 'full'],
    ['furniture.bookshelf.arcane.glow', 'arcane'],
    ['furniture.bookshelf.archive.tall', 'archive'],
    ['furniture.bookshelf.grimoire.case', 'grimoire']
  ]) {
    const sh = new CanvasBuffer(16, 24);
    sh.fillRect(1, 1, 14, 22, P.outline);
    sh.fillRect(2, 2, 12, 20, P.woodDark);
    sh.strokeRect(2, 2, 12, 20, P.woodLight);
    for (const sy of [7, 13, 19]) {
      sh.drawLine(3, sy, 12, sy, P.woodHighlight);
    }
    const bookColors = [P.crimsonBright, P.violetBright, P.tealBright, P.goldBright, P.mossLight, P.parchmentMid];
    if (mode !== 'empty') {
      const shelves = mode === 'partial' ? [4, 10] : [4, 10, 16];
      for (const rowY of shelves) {
        for (let bx = 3; bx <= 11; bx += 2) {
          if (mode === 'partial' && (bx + rowY) % 3 === 0) continue;
          const col = mode === 'arcane' && (bx === 7 || bx === 9) ? P.violetGlow : bookColors[(bx + rowY) % bookColors.length];
          sh.fillRect(bx, rowY, 2, 3, col);
        }
      }
      if (mode === 'arcane') {
        sh.setPixel(7, 4, P.candleGlow);
        sh.setPixel(10, 10, P.violetGlow);
      }
      if (mode === 'grimoire') {
        sh.fillRect(5, 1, 6, 2, P.goldBright);
      }
    }
    assets.push(makeAsset(bid, 'furniture', sh, { layer: 'tall', pivot: [8, 22], footprint: [1, 1], collision: true }));
  }

  // Desks & Tables (12)
  for (const [tid, style] of [
    ['furniture.desk.oak', 'oak'],
    ['furniture.desk.gilded', 'gilded'],
    ['furniture.desk.scrolls', 'scrolls'],
    ['furniture.desk.cartography', 'cartography'],
    ['furniture.desk.lectern', 'lectern'],
    ['furniture.desk.scribe', 'scribe'],
    ['furniture.desk.council', 'council'],
    ['furniture.desk.reporter', 'reporter'],
    ['furniture.workbench.artificer', 'artificer'],
    ['furniture.workbench.alchemy', 'alchemy'],
    ['furniture.workbench.astrolabe', 'astrolabe'],
    ['furniture.workbench.anvil', 'anvil']
  ]) {
    const w = style === 'council' || style === 'cartography' ? 32 : 16;
    const h = 16;
    const dk = new CanvasBuffer(w, h);
    dk.fillEllipse(w / 2, 13, w / 2 - 2, 2, '#0a0b10aa', true);
    if (style === 'lectern') {
      dk.fillRect(4, 2, 8, 12, P.woodDark);
      dk.fillRect(3, 3, 10, 6, P.woodLight);
      dk.fillRect(5, 4, 6, 4, P.parchmentLight);
      dk.drawLine(8, 4, 8, 7, P.goldDark);
    } else if (style === 'anvil') {
      dk.fillRect(4, 4, 8, 9, P.steelDark);
      dk.fillRect(2, 5, 12, 4, P.steelMid);
      dk.drawLine(3, 5, 12, 5, P.steelLight);
    } else {
      dk.fillRect(1, 3, w - 2, 10, P.outline);
      dk.fillRect(2, 4, w - 4, 7, style === 'gilded' ? P.goldDark : P.woodMid);
      dk.drawLine(2, 4, w - 3, 4, style === 'gilded' ? P.goldBright : P.woodHighlight);
      dk.fillRect(2, 11, 2, 3, P.woodDark);
      dk.fillRect(w - 4, 11, 2, 3, P.woodDark);
      if (style === 'scrolls' || style === 'scribe' || style === 'reporter') {
        dk.fillRect(4, 5, 5, 4, P.parchmentLight);
        dk.setPixel(10, 6, P.candleGlow);
        if (style === 'reporter') dk.setPixel(7, 7, P.crimsonBright);
      } else if (style === 'cartography') {
        dk.fillRect(5, 5, 22, 5, P.parchmentMid);
        dk.drawLine(8, 7, 20, 8, P.tealMid);
        dk.setPixel(23, 6, P.crimsonBright);
      } else if (style === 'council') {
        dk.fillRect(6, 5, 20, 5, P.violetDeep);
        dk.strokeRect(6, 5, 20, 5, P.goldBright);
        dk.setPixel(15, 7, P.goldGleam);
      } else if (style === 'artificer') {
        dk.fillRect(4, 5, 4, 3, P.steelLight);
        dk.fillRect(10, 6, 3, 2, P.goldBright);
      } else if (style === 'alchemy') {
        dk.fillRect(4, 5, 3, 4, P.violetGlow);
        dk.fillRect(9, 5, 3, 4, P.mossBright);
      } else if (style === 'astrolabe') {
        dk.fillEllipse(8, 6, 3, 3, P.goldBright);
        dk.setPixel(8, 6, P.violetGlow);
      }
    }
    dk.addOutline(P.outline);
    assets.push(makeAsset(tid, 'furniture', dk, {
      layer: 'furniture',
      pivot: [w / 2, 13],
      footprint: [w / 16, 1],
      collision: true
    }));
  }

  // Lounge & Archive furniture (12)
  for (const [fid, drawFn] of [
    ['furniture.chair.oak', b => {
      b.fillRect(4, 3, 8, 5, P.woodLight);
      b.fillRect(4, 8, 8, 4, P.woodMid);
      b.fillRect(4, 12, 2, 2, P.woodDark);
      b.fillRect(10, 12, 2, 2, P.woodDark);
    }],
    ['furniture.armchair.velvet', b => {
      b.fillRect(3, 3, 10, 9, P.crimsonMid);
      b.fillRect(4, 2, 8, 4, P.crimsonBright);
      b.fillRect(2, 6, 2, 6, P.woodLight);
      b.fillRect(12, 6, 2, 6, P.woodLight);
    }],
    ['furniture.sofa.burgundy', b => {
      b.fillRect(2, 4, 28, 9, P.crimsonMid);
      b.fillRect(3, 3, 26, 4, P.crimsonBright);
      b.fillRect(1, 6, 3, 7, P.woodLight);
      b.fillRect(28, 6, 3, 7, P.woodLight);
      b.drawLine(15, 7, 15, 11, P.crimsonDeep);
    }],
    ['furniture.table.tea', b => {
      b.fillEllipse(8, 8, 5, 4, P.woodLight);
      b.setPixel(7, 7, P.parchmentCream);
      b.setPixel(9, 8, P.mossLight);
    }],
    ['furniture.table.dining', b => {
      b.fillRect(2, 4, 28, 8, P.woodMid);
      b.drawLine(2, 4, 29, 4, P.woodHighlight);
      b.fillRect(6, 6, 4, 3, P.parchmentLight);
      b.fillRect(20, 6, 4, 3, P.parchmentLight);
    }],
    ['furniture.hearth.lit_01', b => {
      b.fillRect(2, 2, 12, 19, P.stoneDark);
      b.fillRect(4, 12, 8, 8, P.void);
      b.fillRect(5, 14, 6, 5, P.candleDeep);
      b.fillRect(6, 15, 4, 3, P.candleGlow);
      b.drawLine(2, 10, 13, 10, P.woodHighlight);
    }],
    ['furniture.hearth.lit_02', b => {
      b.fillRect(2, 2, 12, 19, P.stoneDark);
      b.fillRect(4, 12, 8, 8, P.void);
      b.fillRect(5, 13, 6, 6, P.candleMid);
      b.fillRect(7, 14, 3, 4, P.candleGlow);
      b.drawLine(2, 10, 13, 10, P.woodHighlight);
    }],
    ['furniture.mail_rack', b => {
      b.fillRect(2, 3, 12, 11, P.woodDark);
      b.fillRect(4, 5, 3, 3, P.parchmentLight);
      b.fillRect(9, 5, 3, 3, P.parchmentLight);
      b.setPixel(5, 6, P.crimsonBright);
      b.setPixel(10, 6, P.goldBright);
    }],
    ['furniture.notice_board', b => {
      b.fillRect(2, 2, 12, 11, P.woodLight);
      b.fillRect(3, 3, 10, 9, P.woodDark);
      b.fillRect(4, 4, 3, 4, P.parchmentLight);
      b.fillRect(8, 5, 4, 3, P.parchmentCream);
    }],
    ['furniture.memorial_plinth', b => {
      b.fillRect(4, 5, 8, 10, P.stoneMid);
      b.fillRect(3, 13, 10, 2, P.stoneDark);
      b.fillRect(5, 3, 6, 3, P.goldBright);
      b.setPixel(8, 4, P.violetGlow);
    }],
    ['furniture.chest.oak', b => {
      b.fillRect(3, 5, 10, 8, P.woodMid);
      b.strokeRect(3, 5, 10, 8, P.goldMid);
      b.setPixel(8, 9, P.goldGleam);
    }],
    ['furniture.academy_podium', b => {
      b.fillRect(3, 4, 10, 10, P.violetDeep);
      b.strokeRect(3, 4, 10, 10, P.goldBright);
      b.fillRect(5, 5, 6, 4, P.parchmentLight);
    }]
  ]) {
    const isWide = fid.includes('sofa') || fid.includes('dining');
    const isTall = fid.includes('hearth');
    const b = new CanvasBuffer(isWide ? 32 : 16, isTall ? 24 : 16);
    drawFn(b);
    b.addOutline(P.outline);
    assets.push(makeAsset(fid, 'furniture', b, {
      layer: isTall ? 'tall' : 'furniture',
      pivot: [isWide ? 16 : 8, isTall ? 21 : 13],
      footprint: [isWide ? 2 : 1, 1],
      collision: true
    }));
  }

  // 4. Environmental Props (24)
  for (const [pid, w, h, coll, drawFn] of [
    ['prop.sconce.01', 16, 16, false, b => {
      b.fillRect(6, 7, 4, 5, P.steelMid);
      b.fillRect(6, 4, 4, 3, P.candleMid);
      b.fillRect(7, 3, 2, 2, P.candleGlow);
    }],
    ['prop.sconce.02', 16, 16, false, b => {
      b.fillRect(6, 7, 4, 5, P.steelMid);
      b.fillRect(6, 3, 4, 4, P.candleDeep);
      b.fillRect(7, 2, 2, 3, P.candleGlow);
    }],
    ['prop.candelabra.01', 16, 20, true, b => {
      b.fillRect(7, 6, 2, 12, P.goldMid);
      b.fillRect(4, 8, 8, 2, P.goldBright);
      b.fillRect(4, 5, 1, 3, P.parchmentCream);
      b.fillRect(11, 5, 1, 3, P.parchmentCream);
      b.setPixel(4, 4, P.candleGlow);
      b.setPixel(11, 4, P.candleGlow);
      b.setPixel(7, 4, P.candleGlow);
    }],
    ['prop.candelabra.02', 16, 20, true, b => {
      b.fillRect(7, 6, 2, 12, P.goldMid);
      b.fillRect(4, 8, 8, 2, P.goldBright);
      b.fillRect(4, 5, 1, 3, P.parchmentCream);
      b.fillRect(11, 5, 1, 3, P.parchmentCream);
      b.setPixel(4, 3, P.candleGlow);
      b.setPixel(11, 3, P.candleGlow);
      b.setPixel(8, 3, P.candleGlow);
    }],
    ['prop.crystal.01', 16, 20, true, b => {
      b.fillRect(6, 12, 4, 5, P.stoneMid);
      b.fillEllipse(8, 8, 3, 4, P.violetBright);
      b.setPixel(7, 6, P.violetGlow);
    }],
    ['prop.crystal.02', 16, 20, true, b => {
      b.fillRect(6, 12, 4, 5, P.stoneMid);
      b.fillEllipse(8, 7, 3, 4, P.violetGlow);
      b.setPixel(8, 6, P.parchmentCream);
    }],
    ['prop.fountain.01', 32, 32, true, b => {
      b.fillEllipse(16, 18, 12, 10, P.stoneMid);
      b.fillEllipse(16, 18, 9, 7, P.tealMid);
      b.fillRect(14, 9, 4, 9, P.stoneHighlight);
      b.setPixel(15, 7, P.parchmentCream);
      b.setPixel(17, 8, P.tealBright);
    }],
    ['prop.fountain.02', 32, 32, true, b => {
      b.fillEllipse(16, 18, 12, 10, P.stoneMid);
      b.fillEllipse(16, 18, 9, 7, P.tealBright);
      b.fillRect(14, 9, 4, 9, P.stoneHighlight);
      b.setPixel(14, 8, P.parchmentCream);
      b.setPixel(18, 7, P.parchmentCream);
    }],
    ['prop.fern.potted', 16, 16, true, b => {
      b.fillRect(5, 10, 6, 4, P.woodMid);
      b.fillEllipse(8, 7, 4, 4, P.mossLight);
      b.setPixel(6, 5, P.mossBright);
      b.setPixel(10, 6, P.mossBright);
    }],
    ['prop.tree.courtyard', 24, 32, true, b => {
      b.fillRect(10, 18, 4, 10, P.woodDark);
      b.fillEllipse(12, 12, 9, 8, P.mossDeep);
      b.fillEllipse(11, 10, 7, 6, P.mossMid);
      b.fillEllipse(10, 8, 4, 3, P.mossBright);
    }],
    ['prop.hedge.box', 16, 16, true, b => {
      b.fillRect(2, 3, 12, 10, P.mossDeep);
      b.fillRect(3, 4, 10, 8, P.mossMid);
      b.drawLine(3, 4, 12, 4, P.mossBright);
    }],
    ['prop.flowerbed.violet', 16, 16, false, b => {
      b.fillRect(2, 4, 12, 8, P.mossMid);
      b.setPixel(4, 6, P.violetGlow);
      b.setPixel(9, 5, P.goldBright);
      b.setPixel(11, 9, P.violetGlow);
      b.setPixel(6, 9, P.crimsonBright);
    }],
    ['prop.bench.stone', 24, 16, true, b => {
      b.fillRect(2, 6, 20, 5, P.stoneHighlight);
      b.fillRect(4, 11, 3, 3, P.stoneDark);
      b.fillRect(17, 11, 3, 3, P.stoneDark);
    }],
    ['prop.books.stack', 16, 16, false, b => {
      b.fillRect(4, 9, 8, 3, P.crimsonMid);
      b.fillRect(5, 6, 7, 3, P.violetMid);
      b.fillRect(4, 4, 7, 2, P.goldMid);
    }],
    ['prop.scroll.roll', 16, 16, false, b => {
      b.fillRect(4, 6, 8, 4, P.parchmentLight);
      b.setPixel(4, 7, P.goldBright);
      b.setPixel(11, 7, P.goldBright);
      b.setPixel(8, 8, P.crimsonBright);
    }],
    ['prop.globe.brass', 16, 20, true, b => {
      b.fillRect(6, 14, 4, 3, P.goldDark);
      b.fillEllipse(8, 8, 4, 4, P.tealMid);
      b.strokeRect(4, 4, 8, 8, P.goldBright);
    }],
    ['prop.hourglass', 16, 16, false, b => {
      b.fillRect(5, 3, 6, 2, P.goldBright);
      b.fillRect(5, 11, 6, 2, P.goldBright);
      b.fillRect(6, 5, 4, 6, P.parchmentCream);
      b.setPixel(7, 8, P.goldMid);
    }]
  ]) {
    const b = new CanvasBuffer(w, h);
    drawFn(b);
    b.addOutline(P.outline);
    assets.push(makeAsset(pid, 'props', b, {
      layer: h > 16 ? 'tall' : 'props',
      pivot: [Math.floor(w / 2), h - 2],
      footprint: [Math.max(1, Math.round(w / 16)), Math.max(1, Math.round(h / 16))],
      collision: coll
    }));
  }

  // 8 Sector Banners
  for (const [sector, col] of [
    ['council', P.violetBright],
    ['workshops', P.candleMid],
    ['academy', P.violetGlow],
    ['archive', P.tealBright],
    ['guardians', P.steelLight],
    ['scribes', P.mossBright],
    ['reporter', P.crimsonBright],
    ['correspondence', P.goldBright]
  ]) {
    const bn = new CanvasBuffer(16, 20);
    bn.drawLine(3, 2, 12, 2, P.goldBright);
    bn.fillRect(4, 3, 8, 12, col);
    bn.fillRect(5, 15, 2, 2, col);
    bn.fillRect(9, 15, 2, 2, col);
    bn.setPixel(7, 7, P.parchmentCream);
    bn.setPixel(8, 8, P.parchmentCream);
    bn.addOutline(P.outline);
    assets.push(makeAsset(`prop.banner.${sector}`, 'props', bn, { layer: 'wall', collision: false }));
  }

  // 5. FX & Markers (16)
  for (const [fxId, drawFn] of [
    ['fx.seal.approved', b => { b.fillEllipse(8, 8, 5, 5, P.mossLight); b.drawLine(5, 8, 7, 10, P.parchmentCream); b.drawLine(7, 10, 11, 6, P.parchmentCream); }],
    ['fx.seal.review', b => { b.fillEllipse(8, 8, 5, 5, P.violetBright); b.fillEllipse(8, 8, 2, 2, P.parchmentCream); }],
    ['fx.alert.amber', b => { b.fillEllipse(8, 8, 5, 5, P.candleMid); b.fillRect(7, 4, 2, 5, P.void); b.fillRect(7, 10, 2, 2, P.void); }],
    ['fx.alert.crimson', b => { b.fillEllipse(8, 8, 5, 5, P.crimsonBright); b.drawLine(5, 5, 10, 10, P.parchmentCream); b.drawLine(10, 5, 5, 10, P.parchmentCream); }],
    ['fx.stale.cobweb', b => { b.drawLine(2, 2, 13, 13, P.steelLight); b.drawLine(2, 8, 12, 4, P.steelLight); b.drawLine(8, 2, 4, 12, P.steelLight); }],
    ['fx.build.01', b => { b.fillRect(4, 9, 8, 3, P.goldBright); b.setPixel(5, 4, P.candleGlow); b.setPixel(11, 5, P.candleGlow); }],
    ['fx.build.02', b => { b.fillRect(4, 9, 8, 3, P.goldGleam); b.setPixel(8, 3, P.candleGlow); b.setPixel(3, 6, P.candleGlow); }],
    ['fx.letter.01', b => { b.fillRect(3, 5, 10, 7, P.parchmentLight); b.drawLine(3, 5, 8, 9, P.goldDark); b.drawLine(12, 5, 8, 9, P.goldDark); b.setPixel(8, 9, P.crimsonBright); }],
    ['fx.letter.02', b => { b.fillRect(3, 4, 10, 7, P.parchmentCream); b.drawLine(3, 4, 8, 8, P.goldDark); b.drawLine(12, 4, 8, 8, P.goldDark); b.setPixel(8, 8, P.crimsonBright); }],
    ['fx.mission.link', b => { b.strokeRect(4, 4, 8, 8, P.goldBright); b.setPixel(8, 8, P.violetGlow); }],
    ['fx.sparkle.01', b => { b.drawLine(8, 3, 8, 12, P.goldGleam); b.drawLine(3, 8, 12, 8, P.goldGleam); }],
    ['fx.sparkle.02', b => { b.drawLine(5, 5, 11, 11, P.violetGlow); b.drawLine(11, 5, 5, 11, P.violetGlow); }],
    ['fx.reticle.select', b => { b.drawLine(2, 2, 5, 2, P.goldGleam); b.drawLine(2, 2, 2, 5, P.goldGleam); b.drawLine(10, 2, 13, 2, P.goldGleam); b.drawLine(13, 2, 13, 5, P.goldGleam); b.drawLine(2, 13, 5, 13, P.goldGleam); b.drawLine(2, 10, 2, 13, P.goldGleam); b.drawLine(10, 13, 13, 13, P.goldGleam); b.drawLine(13, 10, 13, 13, P.goldGleam); }],
    ['fx.reticle.hover', b => { b.strokeRect(2, 2, 12, 12, P.parchmentLight); }],
    ['fx.glow.warm', b => { b.fillEllipse(8, 8, 6, 6, '#ffd46b44', true); b.fillEllipse(8, 8, 3, 3, '#ffd46b88', true); }],
    ['fx.unknown.badge', b => { b.fillEllipse(8, 8, 5, 5, P.steelDark); b.setPixel(7, 6, P.parchmentLight); b.setPixel(9, 6, P.parchmentLight); b.setPixel(8, 8, P.parchmentLight); b.setPixel(8, 10, P.parchmentLight); }]
  ]) {
    const b = new CanvasBuffer(16, 16);
    drawFn(b);
    assets.push(makeAsset(fxId, 'fx', b, { layer: 'fx', collision: false }));
  }

  // 6. UI 9-slice, wax seals & role badges (28)
  const nineParts = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'];
  for (const theme of ['stone', 'parchment']) {
    const fill = theme === 'stone' ? P.stoneDark : P.parchmentLight;
    const edge = theme === 'stone' ? P.goldMid : P.goldDark;
    for (const part of nineParts) {
      const u = new CanvasBuffer(16, 16);
      u.fillRect(0, 0, 16, 16, fill);
      if (part.includes('t')) u.fillRect(0, 0, 16, 2, edge);
      if (part.includes('b')) u.fillRect(0, 14, 16, 2, edge);
      if (part.includes('l')) u.fillRect(0, 0, 2, 16, edge);
      if (part.includes('r')) u.fillRect(14, 0, 2, 16, edge);
      if (part === 'tl' || part === 'tr' || part === 'bl' || part === 'br') {
        u.fillRect(2, 2, 3, 3, P.goldGleam);
      }
      assets.push(makeAsset(`ui.frame.${theme}.${part}`, 'ui', u, { layer: 'ui', collision: false }));
    }
  }
  for (const [uid, col] of [
    ['ui.seal.crimson', P.crimsonBright],
    ['ui.seal.gold', P.goldBright],
    ['ui.seal.violet', P.violetBright],
    ['ui.seal.emerald', P.mossBright],
    ['ui.icon.archmage', P.violetGlow],
    ['ui.icon.artificer', P.candleMid],
    ['ui.icon.guardian', P.steelLight],
    ['ui.icon.scribe', P.mossLight],
    ['ui.icon.reporter', P.crimsonBright],
    ['ui.icon.academy', P.goldGleam]
  ]) {
    const u = new CanvasBuffer(16, 16);
    u.fillEllipse(8, 8, 5, 5, col);
    u.strokeRect(5, 5, 6, 6, P.goldDark);
    u.setPixel(8, 8, P.parchmentCream);
    u.addOutline(P.outline);
    assets.push(makeAsset(uid, 'ui', u, { layer: 'ui', collision: false }));
  }

  return assets;
}
