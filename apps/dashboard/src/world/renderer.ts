import type { KnowledgeEntry, QuestionProjection, SnapshotState } from '../types.ts';
import type { LoadedForgeAtlases } from './atlasLoader.ts';
import { getSemanticLod, type SemanticLod } from './camera.ts';
import {
  TILE_SIZE,
  type AgentAvatar,
  type CameraState,
  type HitTarget,
  type WorldLayout,
  type WorldOverlayLayer
} from './model.ts';
import { mapVisualStateToAnim } from './simulation.ts';
import { activeHighlightColor, glowPulseAlpha } from './animation.ts';

export interface RenderContextData {
  layout: WorldLayout;
  avatars: AgentAvatar[];
  camera: CameraState;
  atlases: LoadedForgeAtlases | null;
  activeLayer: WorldOverlayLayer;
  snapshot: SnapshotState;
  knowledge: KnowledgeEntry[];
  selectedTarget: HitTarget | null;
  hoveredTarget: HitTarget | null;
  replayMode: boolean;
  demoMode: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  clockSec: number;
  showLabels?:boolean;
}

function getSpriteDrawPos(
  atlases: LoadedForgeAtlases | null,
  spriteId: string,
  dx: number,
  dy: number
): { img: HTMLImageElement; sx: number; sy: number; sw: number; sh: number; ox: number; oy: number } | null {
  if (!atlases) return null;
  const sp = atlases.manifest.sprites[spriteId];
  const img = sp ? atlases.pages[sp.page] : undefined;
  if (!sp || !img) return null;
  const [sx, sy, sw, sh] = sp.rect;
  if (sw === 16 && sh === 16) {
    return { img, sx, sy, sw, sh, ox: dx, oy: dy };
  }
  return {
    img,
    sx,
    sy,
    sw,
    sh,
    ox: Math.round(dx + 8 - sp.pivot[0]),
    oy: Math.round(dy + 14 - sp.pivot[1])
  };
}

function drawSpriteDirect(
  ctx: CanvasRenderingContext2D,
  atlases: LoadedForgeAtlases | null,
  spriteId: string,
  dx: number,
  dy: number,
  fallbackColor = '#3a4659'
) {
  const pos = getSpriteDrawPos(atlases, spriteId, dx, dy);
  if (pos) {
    ctx.drawImage(pos.img, pos.sx, pos.sy, pos.sw, pos.sh, pos.ox, pos.oy, pos.sw, pos.sh);
    return;
  }
  ctx.fillStyle = fallbackColor;
  ctx.fillRect(dx, dy, 16, 16);
}

function drawGlowingOrb(
  ctx: CanvasRenderingContext2D,
  orbX: number,
  orbY: number,
  color: string,
  pulse: number,
  reducedMotion: boolean
) {
  ctx.save();
  const outerR = reducedMotion ? 5 : 4.5 + pulse * 3;
  const grad = ctx.createRadialGradient(orbX, orbY, 0.5, orbX, orbY, outerR);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(orbX, orbY, outerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(orbX, orbY, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(orbX - 1), Math.round(orbY - 1), 1.5, 1.5);
  ctx.restore();
}

export class WorldRenderer {
  private staticCache: HTMLCanvasElement | null = null;
  private cachedRevision = -1;
  private cachedAtlasReady = false;
  private cachedMinX = 0;
  private cachedMinY = 0;
  private outlineCache = new Map<string, HTMLCanvasElement>();

  private getSpriteOutline(
    atlases: LoadedForgeAtlases,
    spriteId: string,
    color: string
  ): HTMLCanvasElement | null {
    const key = `${spriteId}|${color}`;
    const existing = this.outlineCache.get(key);
    if (existing) return existing;

    const sp = atlases.manifest.sprites[spriteId];
    const img = sp ? atlases.pages[sp.page] : undefined;
    if (!sp || !img) return null;

    const [sx, sy, sw, sh] = sp.rect;

    // 1. Solid tinted silhouette of the sprite
    const tint = document.createElement('canvas');
    tint.width = sw;
    tint.height = sh;
    const tctx = tint.getContext('2d');
    if (!tctx) return null;
    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = color;
    tctx.fillRect(0, 0, sw, sh);

    // 2. 1px pixel-art contour around opaque pixels
    const out = document.createElement('canvas');
    out.width = sw + 2;
    out.height = sh + 2;
    const octx = out.getContext('2d');
    if (!octx) return null;
    octx.imageSmoothingEnabled = false;
    octx.drawImage(tint, 0, 1);
    octx.drawImage(tint, 2, 1);
    octx.drawImage(tint, 1, 0);
    octx.drawImage(tint, 1, 2);
    octx.globalCompositeOperation = 'destination-out';
    octx.drawImage(img, sx, sy, sw, sh, 1, 1, sw, sh);

    this.outlineCache.set(key, out);
    return out;
  }

  private drawSpriteOutline(
    ctx: CanvasRenderingContext2D,
    atlases: LoadedForgeAtlases | null,
    spriteId: string,
    dx: number,
    dy: number,
    color: string,
    alpha = 1,
    shadowBlur = 0
  ): boolean {
    if (!atlases) return false;
    const pos = getSpriteDrawPos(atlases, spriteId, dx, dy);
    if (!pos) return false;
    const outline = this.getSpriteOutline(atlases, spriteId, color);
    if (!outline) return false;

    ctx.save();
    ctx.globalAlpha = alpha;
    if (shadowBlur > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = shadowBlur;
    }
    ctx.drawImage(outline, pos.ox - 1, pos.oy - 1);
    ctx.restore();
    return true;
  }

  private ensureStaticLayer(layout: WorldLayout, atlases: LoadedForgeAtlases | null) {
    const atlasReady = Boolean(atlases && Object.keys(atlases.pages).length > 0);
    if (
      this.staticCache &&
      this.cachedRevision === layout.revision &&
      this.cachedAtlasReady === atlasReady
    ) {
      return;
    }

    const padTiles = 2;
    const minX = layout.bounds.minX - padTiles;
    const minY = layout.bounds.minY - padTiles;
    const wPx = (layout.bounds.width + padTiles * 2) * TILE_SIZE;
    const hPx = (layout.bounds.height + padTiles * 2) * TILE_SIZE;

    const off = document.createElement('canvas');
    off.width = Math.max(64, wPx);
    off.height = Math.max(64, hPx);
    const octx = off.getContext('2d')!;
    octx.imageSmoothingEnabled = false;

    const toPxX = (tx: number) => (tx - minX) * TILE_SIZE;
    const toPxY = (ty: number) => (ty - minY) * TILE_SIZE;

    // 1. Floor, courtyard & corridor tiles
    for (const tile of Object.values(layout.tiles)) {
      if (tile.kind === 'wall') continue;
      drawSpriteDirect(octx, atlases, tile.floorSprite, toPxX(tile.x), toPxY(tile.y), '#242c3b');
    }

    // 2. Carpets
    for (const d of layout.decor) {
      if (d.layer !== 'carpet') continue;
      drawSpriteDirect(octx, atlases, d.sprite, toPxX(d.x), toPxY(d.y), '#6a2330');
    }

    // 3. Autotiled stone walls
    for (const tile of Object.values(layout.tiles)) {
      if (tile.kind !== 'wall') continue;
      drawSpriteDirect(octx, atlases, tile.floorSprite, toPxX(tile.x), toPxY(tile.y), '#1b202b');
    }

    // 4. Portals / archways
    for (const portal of layout.portals) {
      for (const c of portal.cells) {
        drawSpriteDirect(octx, atlases, portal.sprite, toPxX(c.x), toPxY(c.y), '#4e3b68');
      }
    }

    // 5. Low furniture & desks
    for (const st of layout.stations) {
      drawSpriteDirect(octx, atlases, st.deskSprite, toPxX(st.x), toPxY(st.y), '#69452a');
    }
    for (const rs of layout.restSlots) {
      drawSpriteDirect(octx, atlases, rs.sprite, toPxX(rs.x), toPxY(rs.y), '#7c2939');
    }
    for (const d of layout.decor) {
      if (d.layer === 'carpet' || d.layer === 'tall') continue;
      drawSpriteDirect(octx, atlases, d.sprite, toPxX(d.x), toPxY(d.y), '#4f5d73');
    }

    this.staticCache = off;
    this.cachedRevision = layout.revision;
    this.cachedAtlasReady = atlasReady;
    this.cachedMinX = minX;
    this.cachedMinY = minY;
  }

  render(canvas: HTMLCanvasElement, data: RenderContextData) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { layout, avatars, camera, atlases, activeLayer, snapshot, knowledge, selectedTarget, hoveredTarget, clockSec, reducedMotion } = data;
    this.ensureStaticLayer(layout, atlases);

    const vw = canvas.width;
    const vh = canvas.height;
    ctx.imageSmoothingEnabled = false;

    // Deep Arcane Library abyss backdrop
    ctx.fillStyle = data.highContrast ? '#0b0c12' : '#14161e';
    ctx.fillRect(0, 0, vw, vh);

    ctx.save();
    ctx.translate(vw / 2, vh / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.centerX, -camera.centerY);

    // Blit cached static tilemap & low furniture
    if (this.staticCache) {
      ctx.drawImage(this.staticCache, this.cachedMinX * TILE_SIZE, this.cachedMinY * TILE_SIZE);
    }

    // Viewport culling bounds in world pixels
    const halfW = vw / (2 * camera.zoom) + 64;
    const halfH = vh / (2 * camera.zoom) + 64;
    const visMinX = camera.centerX - halfW;
    const visMaxX = camera.centerX + halfW;
    const visMinY = camera.centerY - halfH;
    const visMaxY = camera.centerY + halfH;

    // Animated props (sconces, candelabras, crystals, fountain, hearth)
    const animStep = reducedMotion ? 0 : Math.floor(clockSec * 2) % 2;
    const yDrawables: Array<{ sortY: number; draw: () => void }> = [];
    const lod: SemanticLod = getSemanticLod(camera.zoom);
    const frameTick = reducedMotion ? 0 : Math.floor(clockSec * 5);
    const pulse = glowPulseAlpha(clockSec * 4, reducedMotion);
    const pendingQuestions = (snapshot.questions ?? []) as QuestionProjection[];

    for (const d of layout.decor) {
      const wx = d.x * TILE_SIZE;
      const wy = d.y * TILE_SIZE;
      if (wx < visMinX || wx > visMaxX || wy < visMinY || wy > visMaxY) continue;
      if (d.layer === 'carpet') continue;
      let spriteId = d.sprite;
      if (animStep === 1 && spriteId.endsWith('.01')) {
        spriteId = spriteId.slice(0, -3) + '.02';
      }
      const isSelectedDecor = selectedTarget?.kind === 'decor' && selectedTarget.decorId === d.decorId;
      const isHoveredDecor = !isSelectedDecor && hoveredTarget?.kind === 'decor' && hoveredTarget.decorId === d.decorId;

      if (d.layer === 'tall') {
        yDrawables.push({
          sortY: wy + 16,
          draw: () => {
            if (isSelectedDecor) {
              this.drawSpriteOutline(ctx, atlases, spriteId, wx, wy, '#f2d379', 0.9 + pulse * 0.1, reducedMotion ? 3 : 4 + pulse * 4);
            } else if (isHoveredDecor) {
              this.drawSpriteOutline(ctx, atlases, spriteId, wx, wy, '#f2e2be', 0.9, 2);
            }
            drawSpriteDirect(ctx, atlases, spriteId, wx, wy, '#543522');
            if (isSelectedDecor) {
              drawGlowingOrb(ctx, wx + 8, wy - 6, '#f2d379', pulse, reducedMotion);
            }
          }
        });
      } else if (isSelectedDecor || isHoveredDecor) {
        // Low decor is already in staticCache; draw sprite-hugging outline + crisp sprite over it
        if (isSelectedDecor) {
          this.drawSpriteOutline(ctx, atlases, spriteId, wx, wy, '#f2d379', 0.9 + pulse * 0.1, reducedMotion ? 3 : 4 + pulse * 4);
        } else {
          this.drawSpriteOutline(ctx, atlases, spriteId, wx, wy, '#f2e2be', 0.9, 2);
        }
        drawSpriteDirect(ctx, atlases, spriteId, wx, wy, '#4f5d73');
        if (isSelectedDecor) {
          drawGlowingOrb(ctx, wx + 8, wy - 6, '#f2d379', pulse, reducedMotion);
        }
      }
    }

    // Highlight active, hovered, or selected desks/workstations with sprite-hugging outlines
    for (const st of layout.stations) {
      const sx = st.x * TILE_SIZE;
      const sy = st.y * TILE_SIZE;
      if (sx < visMinX || sx > visMaxX || sy < visMinY || sy > visMaxY) continue;
      const isSelectedSt = selectedTarget?.kind === 'station' && selectedTarget.stationId === st.stationId;
      const isHoveredSt = !isSelectedSt && hoveredTarget?.kind === 'station' && hoveredTarget.stationId === st.stationId;
      const stColor = st.activeRun && ['working','blocked','failed','reported_finished'].includes(st.activeRun.state)
        ? (activeHighlightColor(
            st.activeRun.state === 'blocked' ? 'waiting' : st.activeRun.state === 'failed' ? 'error' : 'writing',
            st.role
          ) ?? '#c9a6ff')
        : null;

      if (isSelectedSt || isHoveredSt || stColor) {
        const outlineCol = isSelectedSt ? '#f2d379' : isHoveredSt ? '#f2e2be' : stColor!;
        const blur = isHoveredSt ? 2 : reducedMotion ? 3 : 4 + pulse * 5;
        this.drawSpriteOutline(ctx, atlases, st.deskSprite, sx, sy, outlineCol, 0.85 + pulse * 0.15, blur);
        drawSpriteDirect(ctx, atlases, st.deskSprite, sx, sy, '#69452a');
        if (stColor) {
          drawGlowingOrb(ctx, sx + 15, sy - 2, stColor, pulse, reducedMotion);
        } else if (isSelectedSt) {
          drawGlowingOrb(ctx, sx + 8, sy - 5, '#f2d379', pulse, reducedMotion);
        }
      }
    }

    // Highlight active sector items with glowing orbs (no boxy square)
    const hasPendingQuestion = pendingQuestions.some(q => !q.stale && ['open', 'deferred', 'awaiting_delivery'].includes(q.state));
    const hasActiveCandidate = (snapshot.candidates ?? []).some(c => !['rejected', 'retired'].includes(c.state));
    const hasStaleKnowledge = knowledge.some(k => k.needsReview === true);
    for (const room of layout.rooms) {
      const rx = (room.x + Math.floor(room.width / 2)) * TILE_SIZE;
      const ry = (room.y + Math.floor(room.height / 2)) * TILE_SIZE;
      if (rx < visMinX || rx > visMaxX || ry < visMinY || ry > visMaxY) continue;
      if (room.sectorId === 'correspondence' && hasPendingQuestion) {
        drawGlowingOrb(ctx, rx, ry - 10, '#f2b857', pulse, reducedMotion);
      } else if (room.sectorId === 'academy' && hasActiveCandidate) {
        drawGlowingOrb(ctx, rx, ry - 10, '#c9a6ff', pulse, reducedMotion);
      } else if (room.sectorId === 'archive' && hasStaleKnowledge) {
        drawGlowingOrb(ctx, rx, ry - 10, '#6dc3ff', pulse, reducedMotion);
      }
    }

    for (const av of avatars) {
      const wx = av.x * TILE_SIZE;
      const wy = av.y * TILE_SIZE;
      if (wx < visMinX || wx > visMaxX || wy < visMinY || wy > visMaxY) continue;

      const animState = av.path.length > 0 ? 'walking' : av.visualState;
      const animName = mapVisualStateToAnim(animState, av.facing);
      const fullKey = `mage.${av.family}.${av.variant}.${animName}`;
      const baseKey = `mage.${av.family}.v1.${animName}`;
      const seq = atlases?.manifest.animations[fullKey] ?? atlases?.manifest.animations[baseKey];
      const spriteId = seq ? seq.frames[frameTick % seq.frames.length] : `mage.${av.family}.v1.idle.01`;
      const isActive = !av.isStaleUnknown&&!av.isAmbientDecorative&&Boolean(av.activeRun && ['working', 'blocked', 'failed','reported_finished'].includes(av.activeRun.state));
      const activeColor = isActive ? activeHighlightColor(av.visualState === 'idle' ? 'writing' : av.visualState, av.family) : null;
      const isSelectedMage = selectedTarget?.kind === 'mage' && selectedTarget.agentId === av.agentId;
      const isHoveredMage = !isSelectedMage && hoveredTarget?.kind === 'mage' && hoveredTarget.agentId === av.agentId;

      yDrawables.push({
        sortY: wy + 15,
        draw: () => {
          const rx = Math.round(wx);
          const ry = Math.round(wy);
          const outlineCol = isSelectedMage ? '#f2d379' : isHoveredMage ? '#f2e2be' : activeColor;
          if (outlineCol) {
            const blur = isHoveredMage ? 2 : reducedMotion ? 3 : 4 + pulse * 5;
            this.drawSpriteOutline(ctx, atlases, spriteId, rx, ry, outlineCol, 0.85 + pulse * 0.15, blur);
          }

          drawSpriteDirect(ctx, atlases, spriteId, rx, ry, '#8562b8');

          if (activeColor) {
            drawGlowingOrb(ctx, rx + 8, ry - 12, activeColor, pulse, reducedMotion);
          } else if (isSelectedMage) {
            drawGlowingOrb(ctx, rx + 8, ry - 12, '#f2d379', pulse, reducedMotion);
          }

          // Activity / Question / Alert indicator
          if (isActive&&av.visualState === 'waiting') {
            drawSpriteDirect(ctx, atlases, 'fx.alert.amber', rx, ry - 16, '#e68429');
          } else if (isActive&&av.visualState === 'error') {
            drawSpriteDirect(ctx, atlases, 'fx.alert.crimson', rx, ry - 16, '#ad3e50');
          } else if (isActive&&av.visualState === 'reviewing') {
            drawSpriteDirect(ctx, atlases, 'fx.seal.review', rx, ry - 16, '#8562b8');
          }


        }
      });
    }

    yDrawables.sort((a, b) => a.sortY - b.sortY);
    for (const item of yDrawables) item.draw();

    // Warm candlelight radial atmosphere over rooms
    if (!data.highContrast) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const room of layout.rooms) {
        for (const light of room.lightSources) {
          if (light.x < visMinX - 80 || light.x > visMaxX + 80 || light.y < visMinY - 80 || light.y > visMaxY + 80) continue;
          const grad = ctx.createRadialGradient(light.x, light.y, 4, light.x, light.y, light.radius);
          grad.addColorStop(0, 'rgba(255, 204, 118, 0.14)');
          grad.addColorStop(1, 'rgba(255, 204, 118, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(light.x, light.y, light.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Semantic Informational Overlays (never invent fictional links!)
    if (activeLayer === 'relations') {
      const relations = (snapshot as SnapshotState & { relations?: Array<{ from: string; to: string; type: string }> }).relations ?? [];
      ctx.save();
      ctx.lineWidth = 1.5;
      for (const rel of relations) {
        const a = avatars.find(x => x.agentId === rel.from);
        const b = avatars.find(x => x.agentId === rel.to);
        if (!a || !b) continue;
        ctx.strokeStyle = rel.type === 'opinion' ? '#b79cda' : '#c9ad76';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(a.x * TILE_SIZE + 8, a.y * TILE_SIZE + 6);
        ctx.lineTo(b.x * TILE_SIZE + 8, b.y * TILE_SIZE + 6);
        ctx.stroke();
      }
      ctx.restore();
    } else if (activeLayer === 'missions') {
      for (const st of layout.stations) {
        if (!st.activeRun) continue;
        const pct = st.activeRun.progress?.percent ?? 0;
        const cov = st.activeRun.progress?.coverage ?? 0;
        const sx = st.x * TILE_SIZE;
        const sy = st.y * TILE_SIZE - 5;
        ctx.fillStyle = '#14161e';
        ctx.fillRect(sx, sy, 16, 4);
        ctx.fillStyle = '#c9ad76';
        ctx.fillRect(sx, sy, Math.round((16 * cov) / 100), 2);
        ctx.fillStyle = '#467a55';
        ctx.fillRect(sx, sy + 2, Math.round((16 * pct) / 100), 2);
      }
    } else if (activeLayer === 'knowledge') {
      const staleCount = knowledge.filter(k => k.needsReview).length;
      const archRoom = layout.rooms.find(r => r.sectorId === 'archive');
      if (archRoom && staleCount > 0) {
        const ax = (archRoom.x + archRoom.width / 2) * TILE_SIZE;
        const ay = (archRoom.y + 1) * TILE_SIZE;
        drawSpriteDirect(ctx, atlases, 'fx.stale.cobweb', ax, ay, '#9ca8ba');
      }
    } else if (activeLayer === 'guardians') {
      for (const room of layout.rooms) {
        if (room.sectorId === 'guardians') {
          const gx = (room.x + room.width / 2) * TILE_SIZE - 8;
          const gy = (room.y + 1) * TILE_SIZE;
          drawSpriteDirect(ctx, atlases, 'fx.seal.approved', gx, gy, '#467a55');
        }
      }
    } else if (activeLayer === 'history') {
      for (const room of layout.rooms) {
        const rx = (room.x + 1) * TILE_SIZE;
        const ry = (room.y + 1) * TILE_SIZE;
        ctx.fillStyle = 'rgba(20, 22, 30, 0.85)';
        ctx.fillRect(rx, ry, 28, 12);
        ctx.fillStyle = '#c9ad76';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`R${room.revisionAdded}`, rx + 3, ry + 9);
      }
    }

    // Room Hover & Pinned Selection Reticles (sprite entities use pixel-art sprite outlines above)
    const drawRoomHighlight = (t: HitTarget, color: string, dashed: boolean) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5 / Math.max(0.5, camera.zoom);
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.strokeRect(t.worldX - t.width / 2 - 2, t.worldY - t.height / 2 - 2, t.width + 4, t.height + 4);
      ctx.restore();
    };
    if (hoveredTarget && hoveredTarget.kind === 'room' && hoveredTarget.id !== selectedTarget?.id) {
      drawRoomHighlight(hoveredTarget, '#f2e2be', true);
    }
    if (selectedTarget && selectedTarget.kind === 'room') {
      drawRoomHighlight(selectedTarget, '#edd59f', false);
    }

    ctx.restore();
    // Screen-space captions: stay legible regardless of world zoom. Reserve space
    // for selected entities first, then occupied rooms; suppress overlapping labels.
    if(data.showLabels===false)return;
    const candidates:Array<{x:number;y:number;text:string;priority:number;accent:string}>=[];
    const point=(x:number,y:number)=>({x:(x-camera.centerX)*camera.zoom+vw/2,y:(y-camera.centerY)*camera.zoom+vh/2});
    for(const room of layout.rooms){
      const occupants=avatars.filter(a=>a.homeRoomId===room.roomId);
      const active=occupants.filter(a=>!a.isStaleUnknown&&a.activeRun?.state==='working').length;
      const pending=pendingQuestions.filter(q=>!q.stale&&['open','awaiting_delivery'].includes(q.state)&&occupants.some(o=>o.activeRun?.id===q.runId)).length;
      const selected=selectedTarget?.roomId===room.roomId;
      const pos=point((room.x+room.width/2)*TILE_SIZE,room.y*TILE_SIZE);
      candidates.push({...pos,text:room.title+(active?' · '+active+' em trabalho':'')+(pending?' · !'+pending:''),priority:selected?90:pending?70:active?60:30,accent:pending?'#e68429':'#c9ad76'});
    }
    for(const av of avatars){
      const selected=selectedTarget?.agentId===av.agentId;
      const working=!av.isStaleUnknown&&!av.isAmbientDecorative&&av.activeRun?.state==='working';
      if(!selected&&!(lod==='near'&&(working||!av.isAmbientDecorative)))continue;
      candidates.push({...point(av.x*TILE_SIZE+8,av.y*TILE_SIZE+25),text:av.title,priority:selected?100:working?50:10,accent:selected?'#f2d379':'#9c7a40'});
    }
    ctx.save();ctx.font='600 12px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    const occupied:Array<{x:number;y:number;w:number;h:number}>=[];
    for(const c of candidates.sort((a,b)=>b.priority-a.priority||a.y-b.y||a.x-b.x)){
      if(c.x<0||c.x>vw||c.y<36||c.y>vh-28)continue;
      let label=c.text;const max=Math.min(220,vw-20);
      while(label.length>4&&ctx.measureText(label).width>max-16)label=label.slice(0,-2)+'…';
      const w=ctx.measureText(label).width+14,h=23,x=Math.max(5,Math.min(vw-w-5,c.x-w/2)),y=c.y-h-3;
      if(occupied.some(r=>x<r.x+r.w+4&&x+w+4>r.x&&y<r.y+r.h+3&&y+h+3>r.y))continue;
      occupied.push({x,y,w,h});
      ctx.fillStyle='rgba(20,22,30,.96)';ctx.fillRect(x,y,w,h);ctx.strokeStyle=c.accent;ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,w-1,h-1);
      ctx.fillStyle='#f2e2be';ctx.fillText(label,x+w/2,y+h/2);
    }
    ctx.restore();
  }
}
