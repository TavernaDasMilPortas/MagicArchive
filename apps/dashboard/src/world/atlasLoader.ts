export interface ForgeSpriteEntry {
  id: string;
  category: string;
  page: number;
  rect: [number, number, number, number];
  pivot: [number, number];
  footprint: [number, number];
  collision: boolean;
  layer: string;
}

export interface ForgeAnimationEntry {
  key: string;
  family: string;
  variant: string;
  state: string;
  fps: number;
  loop: boolean;
  pivot: [number, number];
  frames: string[];
}

export interface ForgeManifest {
  schemaVersion: number;
  pages: Array<{ page: number; file: string; width: number; height: number; sha256: string }>;
  sprites: Record<string, ForgeSpriteEntry>;
  animations: Record<string, ForgeAnimationEntry>;
}

export interface LoadedForgeAtlases {
  manifest: ForgeManifest;
  pages: Record<number, HTMLImageElement>;
}

let cachedPromise: Promise<LoadedForgeAtlases | null> | null = null;

export function loadForgeAtlases(): Promise<LoadedForgeAtlases | null> {
  if (cachedPromise) return cachedPromise;
  cachedPromise = (async () => {
    try {
      const res = await fetch('/atlases/manifest.json');
      if (!res.ok) return null;
      const manifest = (await res.json()) as ForgeManifest;
      const pages: Record<number, HTMLImageElement> = {};
      await Promise.all(
        manifest.pages.map(
          p =>
            new Promise<void>(resolve => {
              const img = new Image();
              img.onload = () => {
                pages[p.page] = img;
                resolve();
              };
              img.onerror = () => resolve();
              img.src = `/atlases/${p.file}`;
            })
        )
      );
      return { manifest, pages };
    } catch {
      return null;
    }
  })();
  return cachedPromise;
}

export function drawForgeSprite(
  ctx: CanvasRenderingContext2D,
  atlases: LoadedForgeAtlases | null,
  spriteId: string,
  dx: number,
  dy: number,
  fallbackColor = '#5b3f82'
): boolean {
  if (!atlases) {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(dx, dy, 16, 16);
    return false;
  }
  const sp = atlases.manifest.sprites[spriteId];
  const img = sp ? atlases.pages[sp.page] : undefined;
  if (!sp || !img) {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(dx, dy, 16, 16);
    return false;
  }
  const [sx, sy, sw, sh] = sp.rect;
  const offsetX = Math.round(dx + 8 - sp.pivot[0]);
  const offsetY = Math.round(dy + 14 - sp.pivot[1]);
  ctx.drawImage(img, sx, sy, sw, sh, offsetX, offsetY, sw, sh);
  return true;
}
