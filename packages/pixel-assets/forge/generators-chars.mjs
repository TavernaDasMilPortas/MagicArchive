import { CanvasBuffer } from './png-codec.mjs';
import { ARCANE_PALETTE as P } from './palette.mjs';

export const MAGE_FAMILIES = [
  {
    family: 'archmage',
    title: 'Arquimago',
    robe: P.violetDeep,
    trim: P.goldBright,
    accent: P.violetGlow,
    hatStyle: 'pointed_tall',
    hatColor: P.violetMid,
    hair: P.hairSilver,
    skin: P.skinLight,
    accessory: 'beard_gold',
    tool: 'staff_orb'
  },
  {
    family: 'mistress',
    title: 'Mestra do Conselho',
    robe: P.tealDeep,
    trim: P.goldBright,
    accent: P.violetGlow,
    hatStyle: 'circlet',
    hatColor: P.goldGleam,
    hair: P.hairDark,
    skin: P.skinMid,
    accessory: 'shawl',
    tool: 'floating_orb'
  },
  {
    family: 'artificer',
    title: 'Artífice / Construtora',
    robe: P.woodMid,
    trim: P.candleMid,
    accent: P.steelLight,
    hatStyle: 'goggles',
    hatColor: P.goldBright,
    hair: P.hairAmber,
    skin: P.skinLight,
    accessory: 'apron',
    tool: 'wrench'
  },
  {
    family: 'guardian',
    title: 'Guardião',
    robe: P.steelDark,
    trim: P.steelLight,
    accent: P.tealBright,
    hatStyle: 'crested_hood',
    hatColor: P.steelMid,
    hair: P.hairDark,
    skin: P.skinWarm,
    accessory: 'pauldron',
    tool: 'rune_shield'
  },
  {
    family: 'chronicler',
    title: 'Cronista / Escrivã',
    robe: P.mossDeep,
    trim: P.parchmentLight,
    accent: P.goldBright,
    hatStyle: 'beret',
    hatColor: P.mossMid,
    hair: P.hairAuburn,
    skin: P.skinLight,
    accessory: 'spectacles',
    tool: 'quill'
  },
  {
    family: 'cartographer',
    title: 'Cartógrafa',
    robe: P.tealMid,
    trim: P.parchmentMid,
    accent: P.candleGlow,
    hatStyle: 'brimmed',
    hatColor: P.woodLight,
    hair: P.hairAmber,
    skin: P.skinMid,
    accessory: 'satchel',
    tool: 'map_scroll'
  },
  {
    family: 'reporter',
    title: 'Relatora / Mensageira',
    robe: P.crimsonDeep,
    trim: P.goldBright,
    accent: P.parchmentCream,
    hatStyle: 'feathered_cap',
    hatColor: P.crimsonMid,
    hair: P.hairDark,
    skin: P.skinLight,
    accessory: 'sash',
    tool: 'sealed_letter'
  },
  {
    family: 'apprentice',
    title: 'Aprendiz',
    robe: P.stoneMid,
    trim: P.violetBright,
    accent: P.parchmentLight,
    hatStyle: 'floppy_hat',
    hatColor: P.violetDeep,
    hair: P.hairAuburn,
    skin: P.skinLight,
    accessory: 'collar',
    tool: 'grimoire'
  }
];

const VARIANT_MODIFIERS = [
  { key: 'v1', hatOverride: null, robeShift: null, hairOverride: null, accOverride: null, toolOverride: null },
  { key: 'v2', hatOverride: 'hood', robeShift: null, hairOverride: P.hairSilver, accOverride: 'shawl', toolOverride: null },
  { key: 'v3', hatOverride: null, robeShift: P.stoneDark, hairOverride: P.hairAmber, accOverride: 'sash', toolOverride: 'grimoire' },
  { key: 'v4', hatOverride: 'beret', robeShift: null, hairOverride: P.hairDark, accOverride: 'spectacles', toolOverride: 'scroll' },
  { key: 'v5', hatOverride: null, robeShift: P.tealDeep, hairOverride: P.hairAuburn, accOverride: 'satchel', toolOverride: 'lantern' }
];

function drawHat(b, style, color, trim, bobY, dir) {
  const y = 3 + bobY;
  if (style === 'pointed_tall') {
    b.fillRect(7, y - 3, 2, 2, color);
    b.fillRect(6, y - 1, 4, 2, color);
    b.fillRect(5, y + 1, 6, 2, color);
    b.drawLine(4, y + 3, 11, y + 3, trim);
  } else if (style === 'floppy_hat') {
    b.fillRect(8, y - 2, 2, 2, color);
    b.fillRect(6, y, 5, 2, color);
    b.drawLine(4, y + 2, 11, y + 2, trim);
  } else if (style === 'circlet') {
    b.drawLine(5, y + 2, 10, y + 2, trim);
    b.setPixel(8, y + 1, P.violetGlow);
  } else if (style === 'goggles') {
    b.drawLine(5, y + 2, 10, y + 2, P.woodDark);
    if (dir !== 'n') {
      b.fillRect(5, y + 2, 2, 2, P.candleGlow);
      b.fillRect(9, y + 2, 2, 2, P.candleGlow);
    }
  } else if (style === 'crested_hood') {
    b.fillRect(5, y, 6, 4, color);
    b.drawLine(7, y - 1, 8, y - 1, P.goldBright);
  } else if (style === 'beret') {
    b.fillRect(5, y, 7, 3, color);
    b.setPixel(11, y, trim);
  } else if (style === 'brimmed') {
    b.fillRect(6, y, 4, 2, color);
    b.drawLine(3, y + 2, 12, y + 2, color);
    b.drawLine(5, y + 2, 10, y + 2, trim);
  } else if (style === 'feathered_cap') {
    b.fillRect(5, y + 1, 6, 2, color);
    b.drawLine(10, y - 1, 12, y + 1, P.parchmentCream);
  } else if (style === 'hood') {
    b.fillRect(4, y + 1, 8, 5, color);
    b.drawLine(5, y + 1, 10, y + 1, trim);
  }
}

function drawTool(b, tool, x, y, frame, state) {
  const pulse = frame % 2 === 1;
  if (tool === 'staff_orb') {
    b.drawLine(x, y - 4, x, y + 5, P.woodLight);
    b.setPixel(x, y - 5, pulse ? P.goldGleam : P.violetGlow);
    b.setPixel(x, y - 6, P.violetBright);
  } else if (tool === 'floating_orb') {
    const oy = y - 2 + (pulse ? -1 : 0);
    b.fillRect(x - 1, oy, 2, 2, P.violetGlow);
    b.setPixel(x, oy, P.parchmentCream);
  } else if (tool === 'wrench') {
    b.drawLine(x, y - 2, x, y + 3, P.steelLight);
    b.fillRect(x - 1, y - 3, 3, 1, P.goldBright);
  } else if (tool === 'rune_shield') {
    b.fillRect(x - 1, y - 2, 3, 5, P.steelMid);
    b.setPixel(x, y, pulse ? P.tealBright : P.violetGlow);
  } else if (tool === 'quill') {
    b.drawLine(x, y + 1, x + 2, y - 3, P.parchmentCream);
    b.setPixel(x, y + 2, P.goldBright);
  } else if (tool === 'map_scroll' || tool === 'scroll') {
    b.fillRect(x - 1, y - 1, 3, 4, P.parchmentLight);
    b.setPixel(x, y, P.tealBright);
  } else if (tool === 'sealed_letter') {
    b.fillRect(x - 1, y, 3, 3, P.parchmentCream);
    b.setPixel(x, y + 1, P.crimsonBright);
  } else if (tool === 'grimoire') {
    b.fillRect(x - 1, y - 1, 3, 4, state === 'read' ? P.violetBright : P.crimsonMid);
    b.setPixel(x, y, P.parchmentCream);
  } else if (tool === 'lantern') {
    b.fillRect(x, y - 1, 2, 3, P.goldDark);
    b.setPixel(x, y + 1, pulse ? P.candleGlow : P.candleMid);
  }
}

function renderMageFrame(spec, variant, state, frameIdx) {
  const b = new CanvasBuffer(16, 24);
  const robe = variant.robeShift ?? spec.robe;
  const trim = spec.trim;
  const hair = variant.hairOverride ?? spec.hair;
  const hatStyle = variant.hatOverride ?? spec.hatStyle;
  const acc = variant.accOverride ?? spec.accessory;
  const tool = variant.toolOverride ?? spec.tool;

  const isWalk = state.startsWith('walk_');
  const dir = state === 'walk_n' ? 'n' : state === 'walk_e' ? 'e' : state === 'walk_w' ? 'w' : 's';
  const flipX = dir === 'w';
  const bobY = state === 'idle' ? (frameIdx === 1 || frameIdx === 2 ? -1 : 0)
    : isWalk ? (frameIdx % 2 === 1 ? -1 : 0)
    : state === 'work' || state === 'read' || state === 'review' ? (frameIdx % 2 === 0 ? 0 : 1)
    : state === 'arrive' ? Math.max(-2, -3 + frameIdx)
    : 0;

  // Contact shadow at feet pivot [8, 22]
  b.fillEllipse(8, 21, 4, 1.5, '#090a1099', true);

  // Legs / hem step
  const leftLegY = isWalk && frameIdx === 1 ? 18 : 19;
  const rightLegY = isWalk && frameIdx === 3 ? 18 : 19;
  b.fillRect(5, leftLegY, 2, 3, P.void);
  b.fillRect(9, rightLegY, 2, 3, P.void);

  // Robe / Torso
  const ty = 11 + bobY;
  b.fillRect(4, ty, 8, 9, robe);
  b.fillRect(5, ty + 1, 6, 7, robe);
  b.drawLine(7, ty + 1, 8, ty + 7, trim);

  // Variant/family torso silhouette accessory
  if (acc === 'apron') b.fillRect(5, ty + 2, 6, 6, P.woodDark);
  else if (acc === 'pauldron') {
    b.fillRect(3, ty, 3, 3, P.steelLight);
    b.fillRect(10, ty, 3, 3, P.steelLight);
  } else if (acc === 'shawl' || acc === 'sash') {
    b.drawLine(4, ty + 1, 11, ty + 5, spec.accent);
  } else if (acc === 'satchel') {
    b.drawLine(4, ty + 1, 10, ty + 6, P.woodLight);
    b.fillRect(9, ty + 5, 3, 3, P.woodLight);
  }

  // Head with sculpted top hair & side locks
  const hy = 5 + bobY;
  b.fillRect(5, hy - 1, 6, 2, hair);
  b.fillRect(5, hy + 1, 6, 5, dir === 'n' ? hair : spec.skin);
  b.fillRect(4, hy, 1, 5, hair);
  b.fillRect(11, hy, 1, 5, hair);
  if (dir === 'n') {
    b.fillRect(5, hy, 6, 6, hair);
  }
  if (dir !== 'n') {
    const eyeShift = dir === 'e' ? 1 : dir === 'w' ? -1 : 0;
    b.setPixel(6 + eyeShift, hy + 3, P.void);
    b.setPixel(9 + eyeShift, hy + 3, P.void);
    if (acc === 'spectacles') {
      b.setPixel(6 + eyeShift, hy + 2, P.goldBright);
      b.setPixel(9 + eyeShift, hy + 2, P.goldBright);
    }
    if (acc === 'beard_gold') {
      b.fillRect(6, hy + 4, 4, 3, P.hairSilver);
    }
  }

  // Hat / Headgear
  drawHat(b, hatStyle, spec.hatColor, trim, bobY, dir);

  // Arms & Tool
  const armOffset = (state === 'work' || state === 'deliver') && frameIdx % 2 === 1 ? -1 : 0;
  b.fillRect(3, ty + 1 + armOffset, 2, 4, robe);
  b.fillRect(11, ty + 1 - armOffset, 2, 4, robe);
  drawTool(b, tool, 13, ty + 2 - armOffset, frameIdx, state);

  // State FX overlay cues
  if (state === 'wait' && frameIdx % 2 === 1) {
    b.setPixel(13, hy - 1, P.candleMid);
  } else if (state === 'error') {
    b.fillRect(12, hy - 2, 2, 3, P.crimsonBright);
    b.setPixel(12, hy + 2, P.parchmentCream);
  } else if (state === 'review' && frameIdx % 2 === 1) {
    b.setPixel(2, ty - 1, P.violetGlow);
  } else if (state === 'arrive') {
    b.setPixel(3 + frameIdx * 2, ty + 6, P.violetGlow);
    b.setPixel(12 - frameIdx * 2, hy, P.goldGleam);
  }

  if (flipX) {
    const flipped = new CanvasBuffer(16, 24);
    flipped.blit(b, 0, 0, { flipX: true, alphaBlend: false });
    flipped.addOutline(P.outline);
    return flipped;
  }
  b.addOutline(P.outline);
  return b;
}

export function generateCharacterAssets() {
  const assets = [];
  const fullStates = [
    ['idle', 4],
    ['walk_s', 4],
    ['walk_n', 4],
    ['walk_e', 4],
    ['walk_w', 4],
    ['read', 4],
    ['work', 4],
    ['review', 4],
    ['deliver', 4],
    ['wait', 2],
    ['error', 2],
    ['arrive', 4]
  ];
  const variantStates = [
    ['idle', 4],
    ['walk_s', 4],
    ['read', 2],
    ['work', 2]
  ];

  for (const spec of MAGE_FAMILIES) {
    for (let vIdx = 0; vIdx < VARIANT_MODIFIERS.length; vIdx++) {
      const variant = VARIANT_MODIFIERS[vIdx];
      const states = vIdx === 0 ? fullStates : variantStates;
      for (const [state, frameCount] of states) {
        for (let f = 0; f < frameCount; f++) {
          const buf = renderMageFrame(spec, variant, state, f);
          const id = `mage.${spec.family}.${variant.key}.${state}.${String(f + 1).padStart(2, '0')}`;
          assets.push({
            id,
            category: 'character',
            family: spec.family,
            variant: variant.key,
            animState: state,
            frameIndex: f,
            frameCount,
            width: 16,
            height: 24,
            buffer: buf,
            pivot: [8, 22],
            footprint: [1, 1],
            collision: true,
            connectivity: null,
            layer: 'character',
            tags: ['mage', spec.family, variant.key, state],
            provenance: {
              origin: 'arcane-asset-forge:layered-character-pipeline',
              license: 'CC0-1.0 (MagicArchive Original)',
              author: 'MagicArchive Arcane Asset Forge',
              sourceRef: '0x72-dungeon-ii:wizzard_proportion_reference',
              transformations: ['silhouette_synthesis', 'accessory_layering', 'arcane_palette_harmonized']
            }
          });
        }
      }
    }
  }

  return assets;
}
