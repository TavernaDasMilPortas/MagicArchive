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
}

function drawSpriteDirect(
  ctx: CanvasRenderingContext2D,
  atlases: LoadedForgeAtlases | null,
  spriteId: string,
  dx: number,
  dy: number,
  fallbackColor = '#3a4659'
) {
  if (atlases) {
    const sp = atlases.manifest.sprites[spriteId];
    const img = sp ? atlases.pages[sp.page] : undefined;
    if (sp && img) {
      const [sx, sy, sw, sh] = sp.rect;
      if (sw === 16 && sh === 16) {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, 16, 16);
      } else {
        const ox = Math.round(dx + 8 - sp.pivot[0]);
        const oy = Math.round(dy + 14 - sp.pivot[1]);
        ctx.drawImage(img, sx, sy, sw, sh, ox, oy, sw, sh);
      }
      return;
    }
  }
  ctx.fillStyle = fallbackColor;
  ctx.fillRect(dx, dy, 16, 16);
}

function drawActiveOutlineAndOrb(
  ctx: CanvasRenderingContext2D,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  orbX: number,
  orbY: number,
  color: string,
  pulse: number,
  reducedMotion: boolean
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.shadowColor = color;
  ctx.shadowBlur = reducedMotion ? 4 : 5 + pulse * 6;
  ctx.globalAlpha = 0.78 + pulse * 0.22;
  ctx.strokeRect(boxX, boxY, boxW, boxH);
  ctx.restore();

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

    for (const d of layout.decor) {
      const wx = d.x * TILE_SIZE;
      const wy = d.y * TILE_SIZE;
      if (wx < visMinX || wx > visMaxX || wy < visMinY || wy > visMaxY) continue;
      if (d.layer !== 'tall') continue;
      let spriteId = d.sprite;
      if (animStep === 1 && spriteId.endsWith('.01')) {
        spriteId = spriteId.slice(0, -3) + '.02';
      }
      yDrawables.push({
        sortY: wy + 16,
        draw: () => drawSpriteDirect(ctx, atlases, spriteId, wx, wy, '#543522')
      });
    }

    // Y-sorted Mages + state badges + active station/object outlines & glowing orbs
    const lod: SemanticLod = getSemanticLod(camera.zoom);
    const frameTick = reducedMotion ? 0 : Math.floor(clockSec * 5);
    const pulse = glowPulseAlpha(clockSec * 4, reducedMotion);
    const pendingQuestions = (snapshot.questions ?? []) as QuestionProjection[];

    // Highlight active desks/workstations currently in use
    for (const st of layout.stations) {
      if (!st.activeRun) continue;
      const sx = st.x * TILE_SIZE;
      const sy = st.y * TILE_SIZE;
      if (sx < visMinX || sx > visMaxX || sy < visMinY || sy > visMaxY) continue;
      const stColor = activeHighlightColor(
        st.activeRun.state === 'blocked' ? 'waiting' : st.activeRun.state === 'failed' ? 'error' : 'writing',
        st.role
      ) ?? '#c9a6ff';
      drawActiveOutlineAndOrb(ctx, sx - 1.5, sy - 1.5, 19, 19, sx + 15, sy - 2, stColor, pulse, reducedMotion);
    }

    // Highlight active sector items (archive dossiers needing review, active academy candidates, open correspondence)
    const hasPendingQuestion = pendingQuestions.some(q => !q.stale && ['open', 'deferred', 'awaiting_delivery'].includes(q.state));
    const hasActiveCandidate = (snapshot.candidates ?? []).some(c => !['rejected', 'retired'].includes(c.state));
    const hasStaleKnowledge = knowledge.some(k => k.needsReview === true);
    for (const room of layout.rooms) {
      const rx = (room.x + Math.floor(room.width / 2)) * TILE_SIZE;
      const ry = (room.y + Math.floor(room.height / 2)) * TILE_SIZE;
      if (rx < visMinX || rx > visMaxX || ry < visMinY || ry > visMaxY) continue;
      if (room.sectorId === 'correspondence' && hasPendingQuestion) {
        drawActiveOutlineAndOrb(ctx, rx - 10, ry - 10, 20, 20, rx, ry - 14, '#f2b857', pulse, reducedMotion);
      } else if (room.sectorId === 'academy' && hasActiveCandidate) {
        drawActiveOutlineAndOrb(ctx, rx - 10, ry - 10, 20, 20, rx, ry - 14, '#c9a6ff', pulse, reducedMotion);
      } else if (room.sectorId === 'archive' && hasStaleKnowledge) {
        drawActiveOutlineAndOrb(ctx, rx - 10, ry - 10, 20, 20, rx, ry - 14, '#6dc3ff', pulse, reducedMotion);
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
      const isActive = Boolean(av.activeRun && ['working', 'blocked', 'failed'].includes(av.activeRun.state)) || av.visualState !== 'idle';
      const activeColor = isActive ? activeHighlightColor(av.visualState === 'idle' ? 'writing' : av.visualState, av.family) : null;

      yDrawables.push({
        sortY: wy + 15,
        draw: () => {
          const rx = Math.round(wx);
          const ry = Math.round(wy);
          if (activeColor) {
            drawActiveOutlineAndOrb(ctx, rx - 2, ry - 2, 20, 20, rx + 8, ry - 7, activeColor, pulse, reducedMotion);
          }

          drawSpriteDirect(ctx, atlases, spriteId, rx, ry, '#8562b8');

          // Activity / Question / Alert indicator
          if (av.visualState === 'waiting') {
            drawSpriteDirect(ctx, atlases, 'fx.alert.amber', rx, ry - 16, '#e68429');
          } else if (av.visualState === 'error') {
            drawSpriteDirect(ctx, atlases, 'fx.alert.crimson', rx, ry - 16, '#ad3e50');
          } else if (av.visualState === 'reviewing') {
            drawSpriteDirect(ctx, atlases, 'fx.seal.review', rx, ry - 16, '#8562b8');
          }

          if (lod === 'near' && !av.isAmbientDecorative) {
            ctx.font = 'bold 8px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(20, 22, 30, 0.85)';
            const shortName = av.title.slice(0, 18);
            const tw = ctx.measureText(shortName).width + 6;
            ctx.fillRect(Math.round(wx + 8 - tw / 2), Math.round(wy + 16), tw, 10);
            ctx.fillStyle = '#f2e2be';
            ctx.fillText(shortName, Math.round(wx + 8), Math.round(wy + 24));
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

    // Hover & Pinned Selection Reticles
    const drawHighlight = (t: HitTarget, color: string, dashed: boolean) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5 / Math.max(0.5, camera.zoom);
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.strokeRect(t.worldX - t.width / 2 - 2, t.worldY - t.height / 2 - 2, t.width + 4, t.height + 4);
      ctx.restore();
    };
    if (hoveredTarget && hoveredTarget.id !== selectedTarget?.id) {
      drawHighlight(hoveredTarget, '#f2e2be', true);
    }
    if (selectedTarget) {
      drawHighlight(selectedTarget, '#edd59f', false);
      drawActiveOutlineAndOrb(
        ctx,
        selectedTarget.worldX - selectedTarget.width / 2 - 2,
        selectedTarget.worldY - selectedTarget.height / 2 - 2,
        selectedTarget.width + 4,
        selectedTarget.height + 4,
        selectedTarget.worldX,
        selectedTarget.worldY - selectedTarget.height / 2 - 7,
        '#f2d379',
        pulse,
        reducedMotion
      );
    }

    // LOD-aware Room Title Banners & Aggregated Sector Counts
    for (const room of layout.rooms) {
      const rx = (room.x + room.width / 2) * TILE_SIZE;
      const ry = room.y * TILE_SIZE - 6;
      if (rx < visMinX - 120 || rx > visMaxX + 120 || ry < visMinY - 40 || ry > visMaxY + 40) continue;

      const occupants = avatars.filter(a => a.homeRoomId === room.roomId);
      const activeCount = occupants.filter(a => a.activeRun?.state === 'working').length;
      const pendingCount = pendingQuestions.filter(q => !q.stale && ['open', 'awaiting_delivery'].includes(q.state) && occupants.some(o => o.activeRun?.id === q.runId)).length;

      if (lod === 'far' || lod === 'mid') {
        const badgeText = pendingCount > 0
          ? `${room.title} (${occupants.length} · !${pendingCount})`
          : activeCount > 0
            ? `${room.title} (${activeCount}/${occupants.length})`
            : `${room.title} (${occupants.length})`;
        ctx.font = 'bold 10px Georgia, serif';
        ctx.textAlign = 'center';
        const w = ctx.measureText(badgeText).width + 14;
        ctx.fillStyle = 'rgba(20, 22, 30, 0.9)';
        ctx.fillRect(rx - w / 2, ry - 12, w, 15);
        ctx.strokeStyle = pendingCount > 0 ? '#e68429' : '#c9ad76';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx - w / 2, ry - 12, w, 15);
        ctx.fillStyle = '#f2e2be';
        ctx.fillText(badgeText, rx, ry - 1);
      } else {
        ctx.font = 'bold 9px Georgia, serif';
        ctx.textAlign = 'center';
        const w = ctx.measureText(room.title).width + 12;
        ctx.fillStyle = 'rgba(20, 22, 30, 0.85)';
        ctx.fillRect(rx - w / 2, ry - 11, w, 13);
        ctx.strokeStyle = '#9c7a40';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx - w / 2, ry - 11, w, 13);
        ctx.fillStyle = '#eae4d5';
        ctx.fillText(room.title, rx, ry - 1);
      }
    }

    ctx.restore();
  }
}
