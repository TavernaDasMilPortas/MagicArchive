export function validateForgeAssets(assets, animations) {
  const errors = [];
  const seenIds = new Set();

  for (const a of assets) {
    if (!a.id || typeof a.id !== 'string') {
      errors.push('Asset missing string id');
      continue;
    }
    if (seenIds.has(a.id)) {
      errors.push(`Duplicate semantic asset id: ${a.id}`);
    }
    seenIds.add(a.id);

    if (!a.buffer || !a.buffer.hasOpaquePixels()) {
      errors.push(`Asset has zero opaque pixels: ${a.id}`);
    }
    if (a.width <= 0 || a.height <= 0 || a.buffer.width !== a.width || a.buffer.height !== a.height) {
      errors.push(`Asset dimension mismatch on ${a.id}`);
    }
    if (!Array.isArray(a.pivot) || a.pivot.length !== 2) {
      errors.push(`Invalid pivot on ${a.id}`);
    }
    if (!a.provenance?.license || !a.provenance?.origin) {
      errors.push(`Missing license/provenance on ${a.id}`);
    }
  }

  for (const [key, anim] of Object.entries(animations)) {
    if (!anim.frames.length) {
      errors.push(`Empty animation sequence: ${key}`);
      continue;
    }
    let firstDims = null;
    for (const fid of anim.frames) {
      const sprite = assets.find(x => x.id === fid);
      if (!sprite) {
        errors.push(`Animation ${key} references missing frame ${fid}`);
        continue;
      }
      if (!firstDims) firstDims = [sprite.width, sprite.height, sprite.pivot[0], sprite.pivot[1]];
      else if (
        sprite.width !== firstDims[0] ||
        sprite.height !== firstDims[1] ||
        sprite.pivot[0] !== firstDims[2] ||
        sprite.pivot[1] !== firstDims[3]
      ) {
        errors.push(`Misaligned frame dimensions/pivot in ${key} at ${fid}`);
      }
    }
  }

  if (errors.length) {
    throw new Error('Asset Forge validation failed:\n' + errors.slice(0, 15).join('\n'));
  }
  return { ok: true, checkedSprites: assets.length, checkedAnimations: Object.keys(animations).length };
}
