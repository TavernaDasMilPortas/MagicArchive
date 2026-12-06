import React, { useEffect, useRef, useState } from 'react';
import { TILE_SIZE, type AgentAvatar, type CameraState, type WorldLayout } from '../../world/model';
import { activeHighlightColor, glowPulseAlpha } from '../../world/animation';

interface MiniMapProps {
  layout: WorldLayout;
  avatars: AgentAvatar[];
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
  reducedMotion: boolean;
  onJumpToWorld: (wx: number, wy: number) => void;
}

export const MiniMap: React.FC<MiniMapProps> = ({
  layout,
  avatars,
  camera,
  viewportWidth,
  viewportHeight,
  reducedMotion,
  onJumpToWorld
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pulseTick, setPulseTick] = useState(0);
  const mapW = 192;
  const mapH = 128;

  const worldMinX = layout.bounds.minX * TILE_SIZE;
  const worldMinY = layout.bounds.minY * TILE_SIZE;
  const worldW = Math.max(16, layout.bounds.width * TILE_SIZE);
  const worldH = Math.max(16, layout.bounds.height * TILE_SIZE);
  const scale = Math.min((mapW - 12) / worldW, (mapH - 12) / worldH);
  const ox = (mapW - worldW * scale) / 2;
  const oy = (mapH - worldH * scale) / 2;

  const hasActiveEntities =
    avatars.some(a => !a.isAmbientDecorative && !a.isStaleUnknown && Boolean(a.activeRun && ['working', 'blocked', 'failed', 'reported_finished'].includes(a.activeRun.state))) ||
    layout.stations.some(s => Boolean(s.activeRun && ['working', 'blocked', 'failed', 'reported_finished'].includes(s.activeRun.state)));

  useEffect(() => {
    if (!hasActiveEntities) return;
    const reduced = reducedMotion;
    if (reduced) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setPulseTick(t => t + 1);
    }, 180);
    return () => window.clearInterval(id);
  }, [hasActiveEntities, reducedMotion]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const reduced = reducedMotion;
    const pulse = glowPulseAlpha(pulseTick, reduced);

    ctx.fillStyle = '#e6d3aa';
    ctx.fillRect(0, 0, mapW, mapH);

    // Subtle cartographic grid lines
    ctx.strokeStyle = 'rgba(124, 98, 52, 0.2)';
    ctx.lineWidth = 1;
    for (let x = 16; x < mapW; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, mapH); ctx.stroke();
    }
    for (let y = 16; y < mapH; y += 16) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(mapW, y); ctx.stroke();
    }

    // Corridors
    ctx.fillStyle = '#b49b6c';
    for (const p of layout.portals) {
      for (const c of p.corridorCells) {
        const px = ox + (c.x * TILE_SIZE - worldMinX) * scale;
        const py = oy + (c.y * TILE_SIZE - worldMinY) * scale;
        ctx.fillRect(px, py, Math.max(1.5, TILE_SIZE * scale), Math.max(1.5, TILE_SIZE * scale));
      }
    }

    // Rooms
    for (const room of layout.rooms) {
      ctx.fillStyle = room.sectorId === 'courtyard' ? '#6ca374' : room.sectorId === 'council' ? '#6d4d9c' : '#5e4b36';
      for (const c of room.cells) {
        const px = ox + (c.x * TILE_SIZE - worldMinX) * scale;
        const py = oy + (c.y * TILE_SIZE - worldMinY) * scale;
        ctx.fillRect(px, py, Math.max(1.5, TILE_SIZE * scale), Math.max(1.5, TILE_SIZE * scale));
      }
    }

    const drawGlowingOrb = (mx: number, my: number, color: string) => {
      ctx.save();
      const outerR = reduced ? 6 : 5 + pulse * 3;
      const grad = ctx.createRadialGradient(mx, my, 0.5, mx, my, outerR);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, outerR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mx - 0.6, my - 0.6, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Active stations in use (glowing orb on minimap)
    for (const st of layout.stations) {
      if (!st.activeRun || !['working', 'blocked', 'failed', 'reported_finished'].includes(st.activeRun.state)) continue;
      const sx = ox + ((st.x + 0.5) * TILE_SIZE - worldMinX) * scale;
      const sy = oy + ((st.y + 0.5) * TILE_SIZE - worldMinY) * scale;
      const color = activeHighlightColor(
        st.activeRun.state === 'blocked' ? 'waiting' : st.activeRun.state === 'failed' ? 'error' : 'writing',
        st.role
      ) ?? '#c9a6ff';
      drawGlowingOrb(sx, sy, color);
    }

    // Mages (idle = subtle dot; active = glowing colored orb)
    for (const av of avatars) {
      const mx = ox + ((av.x + 0.5) * TILE_SIZE - worldMinX) * scale;
      const my = oy + ((av.y + 0.5) * TILE_SIZE - worldMinY) * scale;
      const isActive = !av.isAmbientDecorative && !av.isStaleUnknown && Boolean(av.activeRun && ['working', 'blocked', 'failed', 'reported_finished'].includes(av.activeRun.state));
      if (isActive) {
        const color = activeHighlightColor(av.visualState === 'idle' ? 'writing' : av.visualState, av.family) ?? '#c9a6ff';
        drawGlowingOrb(mx, my, color);
      } else {
        ctx.fillStyle = '#241b11';
        ctx.fillRect(mx - 1.25, my - 1.25, 2.5, 2.5);
      }
    }

    // Viewport rectangle
    const vwWorld = viewportWidth / camera.zoom;
    const vhWorld = viewportHeight / camera.zoom;
    const vx = ox + (camera.centerX - vwWorld / 2 - worldMinX) * scale;
    const vy = oy + (camera.centerY - vhWorld / 2 - worldMinY) * scale;
    ctx.strokeStyle = '#7c2939';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, vwWorld * scale, vhWorld * scale);
  }, [layout, avatars, camera, viewportWidth, viewportHeight, scale, ox, oy, worldMinX, worldMinY, pulseTick, reducedMotion]);

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = (e.clientX - rect.left) * mapW / Math.max(1, rect.width);
    const cy = (e.clientY - rect.top) * mapH / Math.max(1, rect.height);
    const wx = worldMinX + (cx - ox) / scale;
    const wy = worldMinY + (cy - oy) / scale;
    onJumpToWorld(wx, wy);
  };

  return (
    <section className="minimap-card" aria-label="Minimapa cartográfico da Biblioteca">
      <div className="minimap-header">
        <span>Carta Arcana</span>
        <span>{layout.rooms.length} alas · {avatars.length} magos</span>
      </div>
      <canvas
        ref={canvasRef}
        width={mapW}
        height={mapH}
        className="minimap-canvas"
        aria-hidden="true"
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId);
          handlePointer(e);
        }}
        onPointerMove={e => {
          if (e.buttons === 1) handlePointer(e);
        }}
      />
    </section>
  );
};
