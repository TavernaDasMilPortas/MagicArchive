import { deflateSync, inflateSync } from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function encodePng(width, height, rgba) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  if (rgba.length !== width * height * 4) {
    throw new Error(`RGBA buffer length mismatch: expected ${width * height * 4}, got ${rgba.length}`);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOut = y * (stride + 1);
    raw[rowOut] = 0; // filter None for exact determinism
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowOut + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG signature');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let palette = null;
  let trns = null;
  const idatChunks = [];

  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + len);
    offset += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (![1, 2, 4, 8].includes(bitDepth)) {
    throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);
  }

  const channelsMap = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const bpp = channelsMap[colorType];
  if (!bpp) throw new Error(`Unsupported PNG color type: ${colorType}`);

  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = Math.ceil((width * bpp * bitDepth) / 8);
  const filterBpp = Math.max(1, Math.ceil((bpp * bitDepth) / 8));
  const unfilt = new Uint8Array(stride * height);

  for (let y = 0; y < height; y++) {
    const inRow = y * (stride + 1);
    const filter = raw[inRow];
    const outRow = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[inRow + 1 + x];
      const a = x >= filterBpp ? unfilt[outRow + x - filterBpp] : 0;
      const b = y > 0 ? unfilt[outRow - stride + x] : 0;
      const c = (x >= filterBpp && y > 0) ? unfilt[outRow - stride + x - filterBpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paeth(a, b, c)) & 0xff;
      unfilt[outRow + x] = recon;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  if (bitDepth < 8) {
    const pixPerByte = 8 / bitDepth;
    const mask = (1 << bitDepth) - 1;
    const maxSample = mask;
    for (let y = 0; y < height; y++) {
      const rowOffset = y * stride;
      for (let x = 0; x < width; x++) {
        const byteIdx = rowOffset + Math.floor(x / pixPerByte);
        const shift = 8 - bitDepth * ((x % pixPerByte) + 1);
        const sample = (unfilt[byteIdx] >> shift) & mask;
        const o = (y * width + x) * 4;
        if (colorType === 3 && palette) {
          rgba[o] = palette[sample * 3] ?? 0;
          rgba[o + 1] = palette[sample * 3 + 1] ?? 0;
          rgba[o + 2] = palette[sample * 3 + 2] ?? 0;
          rgba[o + 3] = trns && sample < trns.length ? trns[sample] : 255;
        } else {
          const g = Math.round((sample / maxSample) * 255);
          rgba[o] = g;
          rgba[o + 1] = g;
          rgba[o + 2] = g;
          rgba[o + 3] = 255;
        }
      }
    }
    return { width, height, rgba };
  }

  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (colorType === 6) {
      rgba[o] = unfilt[i * 4];
      rgba[o + 1] = unfilt[i * 4 + 1];
      rgba[o + 2] = unfilt[i * 4 + 2];
      rgba[o + 3] = unfilt[i * 4 + 3];
    } else if (colorType === 2) {
      rgba[o] = unfilt[i * 3];
      rgba[o + 1] = unfilt[i * 3 + 1];
      rgba[o + 2] = unfilt[i * 3 + 2];
      rgba[o + 3] = 255;
    } else if (colorType === 3 && palette) {
      const idx = unfilt[i];
      rgba[o] = palette[idx * 3] ?? 0;
      rgba[o + 1] = palette[idx * 3 + 1] ?? 0;
      rgba[o + 2] = palette[idx * 3 + 2] ?? 0;
      rgba[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
    } else if (colorType === 0) {
      const g = unfilt[i];
      rgba[o] = g;
      rgba[o + 1] = g;
      rgba[o + 2] = g;
      rgba[o + 3] = 255;
    } else if (colorType === 4) {
      const g = unfilt[i * 2];
      rgba[o] = g;
      rgba[o + 1] = g;
      rgba[o + 2] = g;
      rgba[o + 3] = unfilt[i * 2 + 1];
    }
  }

  return { width, height, rgba };
}

export function parseColor(color) {
  if (Array.isArray(color)) return [color[0] & 0xff, color[1] & 0xff, color[2] & 0xff, color[3] ?? 255];
  if (typeof color !== 'string') return [0, 0, 0, 0];
  let hex = color.trim();
  if (hex.startsWith('#')) hex = hex.slice(1);
  if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2] + 'ff';
  else if (hex.length === 6) hex = hex + 'ff';
  const n = parseInt(hex, 16);
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

export class CanvasBuffer {
  constructor(width, height, initialRgba = null) {
    this.width = width;
    this.height = height;
    this.data = initialRgba ? new Uint8ClampedArray(initialRgba) : new Uint8ClampedArray(width * height * 4);
  }

  clone() {
    return new CanvasBuffer(this.width, this.height, this.data);
  }

  setPixel(x, y, color) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const [r, g, b, a] = parseColor(color);
    const i = (y * this.width + x) * 4;
    this.data[i] = r;
    this.data[i + 1] = g;
    this.data[i + 2] = b;
    this.data[i + 3] = a;
  }

  getPixel(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return [0, 0, 0, 0];
    const i = (y * this.width + x) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }

  blendPixel(x, y, color) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const [sr, sg, sb, sa] = parseColor(color);
    if (sa === 0) return;
    if (sa === 255) {
      this.setPixel(x, y, [sr, sg, sb, 255]);
      return;
    }
    const i = (y * this.width + x) * 4;
    const da = this.data[i + 3] / 255;
    const sAlpha = sa / 255;
    const outA = sAlpha + da * (1 - sAlpha);
    if (outA <= 0) return;
    this.data[i] = Math.round((sr * sAlpha + this.data[i] * da * (1 - sAlpha)) / outA);
    this.data[i + 1] = Math.round((sg * sAlpha + this.data[i + 1] * da * (1 - sAlpha)) / outA);
    this.data[i + 2] = Math.round((sb * sAlpha + this.data[i + 2] * da * (1 - sAlpha)) / outA);
    this.data[i + 3] = Math.round(outA * 255);
  }

  fillRect(x, y, w, h, color) {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        this.setPixel(xx, yy, color);
      }
    }
  }

  blendRect(x, y, w, h, color) {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        this.blendPixel(xx, yy, color);
      }
    }
  }

  strokeRect(x, y, w, h, color) {
    for (let xx = x; xx < x + w; xx++) {
      this.setPixel(xx, y, color);
      this.setPixel(xx, y + h - 1, color);
    }
    for (let yy = y; yy < y + h; yy++) {
      this.setPixel(x, yy, color);
      this.setPixel(x + w - 1, yy, color);
    }
  }

  drawLine(x0, y0, x1, y1, color) {
    let dx = Math.abs(x1 - x0);
    let dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let cx = x0;
    let cy = y0;
    for (;;) {
      this.setPixel(cx, cy, color);
      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; cx += sx; }
      if (e2 <= dx) { err += dx; cy += sy; }
    }
  }

  fillEllipse(cx, cy, rx, ry, color, blend = false) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x - cx) / Math.max(0.5, rx);
        const ny = (y - cy) / Math.max(0.5, ry);
        if (nx * nx + ny * ny <= 1.0) {
          if (blend) this.blendPixel(x, y, color);
          else this.setPixel(x, y, color);
        }
      }
    }
  }

  drawAscii(ox, oy, rows, map) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.' || ch === ' ') continue;
        const c = map[ch];
        if (c) this.setPixel(ox + x, oy + y, c);
      }
    }
  }

  blit(src, dx = 0, dy = 0, opts = {}) {
    const { flipX = false, flipY = false, remap = null, alphaBlend = true } = opts;
    for (let sy = 0; sy < src.height; sy++) {
      for (let sx = 0; sx < src.width; sx++) {
        const rx = flipX ? src.width - 1 - sx : sx;
        const ry = flipY ? src.height - 1 - sy : sy;
        let px = src.getPixel(rx, ry);
        if (px[3] === 0) continue;
        if (remap) {
          const hex = '#' + px.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
          if (remap[hex]) px = parseColor(remap[hex]);
        }
        if (alphaBlend) this.blendPixel(dx + sx, dy + sy, px);
        else this.setPixel(dx + sx, dy + sy, px);
      }
    }
  }

  addOutline(outlineColor = '#14161e') {
    const out = this.clone();
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const [, , , a] = this.getPixel(x, y);
        if (a > 0) continue;
        const neighbors = [
          this.getPixel(x - 1, y)[3],
          this.getPixel(x + 1, y)[3],
          this.getPixel(x, y - 1)[3],
          this.getPixel(x, y + 1)[3]
        ];
        if (neighbors.some(na => na >= 180)) {
          out.setPixel(x, y, outlineColor);
        }
      }
    }
    this.data.set(out.data);
    return this;
  }

  hasOpaquePixels() {
    for (let i = 3; i < this.data.length; i += 4) {
      if (this.data[i] > 0) return true;
    }
    return false;
  }

  toPngBuffer() {
    return encodePng(this.width, this.height, this.data);
  }
}
