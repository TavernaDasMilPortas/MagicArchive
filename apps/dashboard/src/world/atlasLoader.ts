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
      // MCP Apps carry their atlas in the trusted, packaged resource. Never
      // fetch localhost or a remote asset from the native iframe.
      const embedded=document.getElementById('ma-atlas');
      if(embedded){
        const raw=JSON.parse(embedded.textContent??'{}') as {pages?:Array<{page:number;src:string}>;sprites?:Record<string,{page:number;rect:[number,number,number,number];pivot:[number,number]}>};
        const pages:Record<number,HTMLImageElement>={},manifest:ForgeManifest={schemaVersion:1,pages:[],sprites:{},animations:{}};
        const descriptors=(raw.pages??[]).filter(p=>Number.isSafeInteger(p.page)&&p.page>=0&&p.page<8&&typeof p.src==='string'&&p.src.startsWith('data:image/png;base64,')&&p.src.length<1500000).slice(0,8);
        await Promise.all(descriptors.map(p=>new Promise<void>(resolve=>{const img=new Image();img.onload=()=>{pages[p.page]=img;resolve()};img.onerror=()=>resolve();img.src=p.src;})));
        for(const [id,s] of Object.entries(raw.sprites??{})){const image=pages[s.page],r=s.rect;if(!image||!Array.isArray(r)||r.length!==4||r.some(x=>!Number.isSafeInteger(x)||x<0)||r[2]<=0||r[3]<=0||r[0]+r[2]>image.width||r[1]+r[3]>image.height||!Array.isArray(s.pivot)||s.pivot.length!==2||!s.pivot.every(Number.isFinite))continue;manifest.sprites[id]={id,category:'packaged',page:s.page,rect:r,pivot:s.pivot,footprint:[1,1],collision:false,layer:'static'};}
        if(!Object.keys(manifest.sprites).length)return null;
        return {manifest,pages};
      }
      if(!['http:','https:'].includes(window.location.protocol)||!['127.0.0.1','localhost','[::1]'].includes(window.location.hostname))return null;
      const res = await fetch('/atlases/manifest.json',{redirect:'error'});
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
