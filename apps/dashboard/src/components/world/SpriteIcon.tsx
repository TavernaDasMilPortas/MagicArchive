import React, { useEffect, useRef, useState } from 'react';
import { loadForgeAtlases, type LoadedForgeAtlases } from '../../world/atlasLoader';

interface SpriteIconProps {
  spriteId: string;
  fallbackSpriteId?: string;
  size?: number;
  outlineColor?: string | null;
  className?: string;
}

export const SpriteIcon: React.FC<SpriteIconProps> = ({
  spriteId,
  fallbackSpriteId,
  size = 32,
  outlineColor = null,
  className = ''
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [atlases, setAtlases] = useState<LoadedForgeAtlases | null>(null);

  useEffect(() => {
    let mounted = true;
    loadForgeAtlases().then(loaded => {
      if (mounted && loaded) setAtlases(loaded);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !atlases) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingEnabled = false;

    const sp =
      atlases.manifest.sprites[spriteId] ??
      (fallbackSpriteId ? atlases.manifest.sprites[fallbackSpriteId] : undefined);
    const img = sp ? atlases.pages[sp.page] : undefined;
    if (!sp || !img) return;

    const [sx, sy, sw, sh] = sp.rect;
    const pad = outlineColor ? 2 : 0;
    const scale = Math.max(1, Math.floor(Math.min((cv.width - pad * 2) / sw, (cv.height - pad * 2) / sh)));
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = Math.floor((cv.width - dw) / 2);
    const dy = Math.floor((cv.height - dh) / 2);

    if (outlineColor) {
      const tint = document.createElement('canvas');
      tint.width = sw;
      tint.height = sh;
      const tctx = tint.getContext('2d');
      if (tctx) {
        tctx.imageSmoothingEnabled = false;
        tctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        tctx.globalCompositeOperation = 'source-in';
        tctx.fillStyle = outlineColor;
        tctx.fillRect(0, 0, sw, sh);
        const step = Math.max(1, Math.round(scale * 0.6));
        ctx.drawImage(tint, 0, 0, sw, sh, dx - step, dy, dw, dh);
        ctx.drawImage(tint, 0, 0, sw, sh, dx + step, dy, dw, dh);
        ctx.drawImage(tint, 0, 0, sw, sh, dx, dy - step, dw, dh);
        ctx.drawImage(tint, 0, 0, sw, sh, dx, dy + step, dw, dh);
      }
    }

    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }, [atlases, spriteId, fallbackSpriteId, outlineColor, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={`sprite-icon ${className}`}
      aria-hidden="true"
    />
  );
};
