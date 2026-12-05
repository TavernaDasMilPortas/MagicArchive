import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CanvasBuffer } from './png-codec.mjs';
import { ARCANE_PALETTE as P } from './palette.mjs';

function buildContactSheet(title, items, scale = 3, cols = 10) {
  if (!items.length) return new CanvasBuffer(64, 64);
  const maxW = Math.max(...items.map(i => i.width)) * scale;
  const maxH = Math.max(...items.map(i => i.height)) * scale;
  const cellW = maxW + 10;
  const cellH = maxH + 10;
  const rows = Math.ceil(items.length / cols);
  const width = Math.max(320, cols * cellW + 16);
  const height = rows * cellH + 24;

  const sheet = new CanvasBuffer(width, height);
  sheet.fillRect(0, 0, width, height, P.void);
  sheet.strokeRect(2, 2, width - 4, height - 4, P.goldDark);
  // Subtle header strip representing sheet category
  sheet.fillRect(4, 4, width - 8, 12, P.stoneDark);
  sheet.drawLine(4, 16, width - 5, 16, P.goldMid);

  items.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = 8 + col * cellW;
    const oy = 20 + row * cellH;
    sheet.fillRect(ox, oy, cellW - 4, cellH - 4, P.stoneDark);
    sheet.strokeRect(ox, oy, cellW - 4, cellH - 4, P.stoneMid);
    const padX = Math.floor((cellW - 4 - item.width * scale) / 2);
    const padY = Math.floor((cellH - 4 - item.height * scale) / 2);
    for (let sy = 0; sy < item.height; sy++) {
      for (let sx = 0; sx < item.width; sx++) {
        const px = item.buffer.getPixel(sx, sy);
        if (px[3] === 0) continue;
        sheet.fillRect(ox + padX + sx * scale, oy + padY + sy * scale, scale, scale, px);
      }
    }
  });

  return sheet;
}

export function generateContactSheets(assets, previewsDir) {
  mkdirSync(previewsDir, { recursive: true });
  const groups = {
    'sheet-architecture.png': assets.filter(a => a.category === 'floor' || a.category === 'architecture'),
    'sheet-furniture.png': assets.filter(a => a.category === 'furniture' || a.category === 'props'),
    'sheet-characters.png': assets.filter(a => a.category === 'character' && (
      (a.animState === 'idle' && a.frameIndex === 0) ||
      (a.variant === 'v1' && a.frameIndex === 0 && ['walk_s', 'walk_n', 'walk_e', 'read', 'work', 'review', 'deliver', 'error'].includes(a.animState))
    )),
    'sheet-fx-ui.png': assets.filter(a => a.category === 'fx' || a.category === 'ui')
  };

  const generated = [];
  for (const [fileName, items] of Object.entries(groups)) {
    const sheet = buildContactSheet(fileName, items, 3, fileName === 'sheet-characters.png' ? 12 : 10);
    const outPath = join(previewsDir, fileName);
    writeFileSync(outPath, sheet.toPngBuffer());
    generated.push({ fileName, count: items.length, width: sheet.width, height: sheet.height });
  }
  return generated;
}
