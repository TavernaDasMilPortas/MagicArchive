import { parseColor } from './png-codec.mjs';

export const ARCANE_PALETTE = Object.freeze({
  outline: '#12131c',
  void: '#14161e',
  stoneDark: '#1c222e',
  stoneMid: '#283242',
  stoneLight: '#3b495e',
  stoneHighlight: '#54657d',
  stoneTrim: '#6f8199',
  woodDark: '#362115',
  woodMid: '#543522',
  woodLight: '#784e32',
  woodHighlight: '#9b6a46',
  violetDeep: '#3a2654',
  violetMid: '#5b3f82',
  violetBright: '#8562b8',
  violetGlow: '#b79cda',
  goldDark: '#6b5127',
  goldMid: '#9c7a40',
  goldBright: '#c9ad76',
  goldGleam: '#edd59f',
  candleDeep: '#b84b1d',
  candleMid: '#e68429',
  candleGlow: '#ffd46b',
  parchmentDark: '#9e8864',
  parchmentMid: '#cbb68d',
  parchmentLight: '#f2e2be',
  parchmentCream: '#fbf2dc',
  mossDeep: '#1d3627',
  mossMid: '#2e573d',
  mossLight: '#467a55',
  mossBright: '#6ca374',
  crimsonDeep: '#4d1924',
  crimsonMid: '#7c2939',
  crimsonBright: '#ad3e50',
  tealDeep: '#1d3840',
  tealMid: '#2c545e',
  tealBright: '#477b85',
  steelDark: '#3f4754',
  steelMid: '#687487',
  steelLight: '#9ca8ba',
  skinLight: '#e5b899',
  skinMid: '#c79272',
  skinWarm: '#9e6b4f',
  hairSilver: '#d8dee8',
  hairAmber: '#b56733',
  hairDark: '#2a222b',
  hairAuburn: '#7a2f33'
});

const PALETTE_RGB = Object.values(ARCANE_PALETTE).map(hex => ({
  hex,
  rgb: parseColor(hex)
}));

export function nearestPaletteColor(r, g, b) {
  let best = PALETTE_RGB[0];
  let bestDist = Infinity;
  for (const entry of PALETTE_RGB) {
    const dr = r - entry.rgb[0];
    const dg = g - entry.rgb[1];
    const db = b - entry.rgb[2];
    const dist = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
    if (dist < bestDist) {
      bestDist = dist;
      best = entry;
    }
  }
  return best.rgb;
}

export function harmonizeBufferToPalette(buffer) {
  const out = buffer.clone();
  for (let i = 0; i < out.data.length; i += 4) {
    const a = out.data[i + 3];
    if (a < 16) {
      out.data[i + 3] = 0;
      continue;
    }
    const [nr, ng, nb] = nearestPaletteColor(out.data[i], out.data[i + 1], out.data[i + 2]);
    out.data[i] = nr;
    out.data[i + 1] = ng;
    out.data[i + 2] = nb;
  }
  return out;
}
