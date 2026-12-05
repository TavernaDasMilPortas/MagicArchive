import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { CanvasBuffer } from './png-codec.mjs';

function copyExtrudedSprite(pageBuf, spriteBuf, x, y) {
  pageBuf.blit(spriteBuf, x, y, { alphaBlend: false });
  // 1px edge extrusion padding to avoid bilinear bleed if zoomed/sampled
  for (let sy = 0; sy < spriteBuf.height; sy++) {
    pageBuf.setPixel(x - 1, y + sy, spriteBuf.getPixel(0, sy));
    pageBuf.setPixel(x + spriteBuf.width, y + sy, spriteBuf.getPixel(spriteBuf.width - 1, sy));
  }
  for (let sx = -1; sx <= spriteBuf.width; sx++) {
    const clampedX = Math.max(0, Math.min(spriteBuf.width - 1, sx));
    pageBuf.setPixel(x + sx, y - 1, spriteBuf.getPixel(clampedX, 0));
    pageBuf.setPixel(x + sx, y + spriteBuf.height, spriteBuf.getPixel(clampedX, spriteBuf.height - 1));
  }
}

export function packMultipageAtlases(assets, animations, outDir, { pageSize = 512, padding = 2 } = {}) {
  mkdirSync(outDir, { recursive: true });
  const sorted = [...assets].sort((a, b) => b.height - a.height || b.width - a.width || a.id.localeCompare(b.id));

  const pages = [];
  let current = new CanvasBuffer(pageSize, pageSize);
  let cursorX = padding;
  let cursorY = padding;
  let rowH = 0;
  let pageIndex = 0;
  const spritesMeta = {};

  const flushPage = () => {
    const fileName = `page-${pageIndex}.png`;
    const png = current.toPngBuffer();
    const sha256 = createHash('sha256').update(png).digest('hex');
    writeFileSync(join(outDir, fileName), png);
    pages.push({
      page: pageIndex,
      file: fileName,
      width: pageSize,
      height: pageSize,
      sha256
    });
    pageIndex++;
    current = new CanvasBuffer(pageSize, pageSize);
    cursorX = padding;
    cursorY = padding;
    rowH = 0;
  };

  for (const asset of sorted) {
    const cellW = asset.width + padding * 2;
    const cellH = asset.height + padding * 2;
    if (cursorX + cellW > pageSize) {
      cursorX = padding;
      cursorY += rowH + padding;
      rowH = 0;
    }
    if (cursorY + cellH > pageSize) {
      flushPage();
    }
    const drawX = cursorX + padding;
    const drawY = cursorY + padding;
    copyExtrudedSprite(current, asset.buffer, drawX, drawY);

    spritesMeta[asset.id] = {
      id: asset.id,
      category: asset.category,
      page: pageIndex,
      rect: [drawX, drawY, asset.width, asset.height],
      pivot: asset.pivot,
      footprint: asset.footprint,
      collision: asset.collision,
      connectivity: asset.connectivity,
      layer: asset.layer,
      tags: asset.tags,
      provenance: asset.provenance
    };

    cursorX += cellW;
    rowH = Math.max(rowH, cellH);
  }
  if (Object.values(spritesMeta).some(s => s.page === pageIndex)) {
    flushPage();
  }

  return { pages, sprites: spritesMeta, animations };
}
