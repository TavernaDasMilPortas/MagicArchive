import { generateEnvironmentAssets } from './generators-env.mjs';
import { generateCharacterAssets, MAGE_FAMILIES } from './generators-chars.mjs';

export function generateAllAssets({ seed = 7071 } = {}) {
  const env = generateEnvironmentAssets(seed);
  const chars = generateCharacterAssets();
  const all = [...env, ...chars];

  const animations = {};
  for (const asset of chars) {
    const key = `mage.${asset.family}.${asset.variant}.${asset.animState}`;
    if (!animations[key]) {
      animations[key] = {
        key,
        family: asset.family,
        variant: asset.variant,
        state: asset.animState,
        fps: asset.animState.startsWith('walk_') ? 8 : asset.animState === 'arrive' ? 10 : 4,
        loop: asset.animState !== 'arrive',
        pivot: asset.pivot,
        frames: []
      };
    }
    animations[key].frames.push(asset.id);
  }

  return {
    seed,
    assets: all,
    animations,
    families: MAGE_FAMILIES.map(f => f.family),
    stats: {
      totalSprites: all.length,
      environmentSprites: env.length,
      characterFrames: chars.length,
      animationSequences: Object.keys(animations).length
    }
  };
}
