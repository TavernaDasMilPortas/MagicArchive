import React, { useEffect, useRef } from 'react';
import { TILE_SIZE, type AgentAvatar, type CameraState, type WorldLayout } from '../../world/model';

interface MiniMapProps {
  layout: WorldLayout;
  avatars: AgentAvatar[];
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
  onJumpToWorld: (wx: number, wy: number) => void;
}

export const MiniMap: React.FC<MiniMapProps> = ({
  layout,
  avatars,
  camera,
  viewportWidth,
  viewportHeight,
  onJumpToWorld
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapW = 192;
  const mapH = 128;

  const worldMinX = layout.bounds.minX * TILE_SIZE;
  const worldMinY = layout.bounds.minY * TILE_SIZE;
  const worldW = Math.max(16, layout.bounds.width * TILE_SIZE);
  const worldH = Math.max(16, layout.bounds.height * TILE_SIZE);
  const scale = Math.min((mapW - 12) / worldW, (mapH - 12) / worldH);
  const ox = (mapW - worldW * scale) / 2;
  const oy = (mapH - worldH * scale) / 2;

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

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

    // Mages
    for (const av of avatars) {
      const mx = ox + (av.x * TILE_SIZE - worldMinX) * scale;
      const my = oy + (av.y * TILE_SIZE - worldMinY) * scale;
      ctx.fillStyle = av.visualState === 'waiting' ? '#e08b32' : av.activeRun?.state === 'working' ? '#2e573d' : '#241b11';
      ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }

    // Viewport rectangle
    const vwWorld = viewportWidth / camera.zoom;
    const vhWorld = viewportHeight / camera.zoom;
    const vx = ox + (camera.centerX - vwWorld / 2 - worldMinX) * scale;
    const vy = oy + (camera.centerY - vhWorld / 2 - worldMinY) * scale;
    ctx.strokeStyle = '#7c2939';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, vwWorld * scale, vhWorld * scale);
  }, [layout, avatars, camera, viewportWidth, viewportHeight, scale, ox, oy, worldMinX, worldMinY]);

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const wx = worldMinX + (cx - ox) / scale;
    const wy = worldMinY + (cy - oy) / scale;
    onJumpToWorld(wx, wy);
  };

  return (
    <section className="minimap-card" aria-label="Minimapa cartográfico da Biblioteca">
      <div className="minimap-header">
        <span>Carta da Biblioteca</span>
        <span>{layout.rooms.length} alas · {avatars.length} magos</span>
      </div>
      <canvas
        ref={canvasRef}
        width={mapW}
        height={mapH}
        className="minimap-canvas"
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
