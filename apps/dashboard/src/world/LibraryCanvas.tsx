import React, { useEffect, useRef, useState } from 'react';
import { CHAMBERS, buildChamberLayout, type DeskStation } from './layout';
import { activeHighlightColor, animationBobOffset, deriveMageVisualState, glowPulseAlpha } from './animation';
import type { CatalogAgent, KnowledgeEntry, QuestionProjection, RoomId, RunProjection, CandidateProjection } from '../types';

interface LibraryCanvasProps {
  projectId: string;
  roomId: RoomId;
  onSelectRoom: (room: RoomId) => void;
  catalog: CatalogAgent[];
  runs: RunProjection[];
  questions: QuestionProjection[];
  candidates: CandidateProjection[];
  knowledge: KnowledgeEntry[];
  zoom: number;
  reducedMotion: boolean;
  replayMode: boolean;
  onSelectStation: (station: DeskStation) => void;
}

export const LibraryCanvas: React.FC<LibraryCanvasProps> = ({
  projectId,
  roomId,
  onSelectRoom,
  catalog,
  runs,
  questions,
  candidates,
  knowledge,
  zoom,
  reducedMotion,
  replayMode,
  onSelectStation
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasRef = useRef<HTMLImageElement | null>(null);
  const [frame, setFrame] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const layout = buildChamberLayout(projectId, roomId, catalog, runs);
  const chamber = CHAMBERS.find(c => c.roomId === roomId) ?? CHAMBERS[0];

  useEffect(() => {
    const img = new Image();
    img.src = '/atlas.png';
    img.onload = () => {
      atlasRef.current = img;
      setFrame(f => f + 1);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden && !reducedMotion && !replayMode) {
        setFrame(f => f + 1);
      }
    }, 350);
    return () => window.clearInterval(timer);
  }, [reducedMotion, replayMode]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const w = layout.canvasWidth;
    const h = layout.canvasHeight;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#272033';
    ctx.fillRect(0, 0, w, h);

    const tile = (idx: number, x: number, y: number) => {
      const img = atlasRef.current;
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, idx * 16, 0, 16, 16, x, y, 16, 16);
      }
    };

    ctx.save();
    ctx.translate(pan.x, pan.y);

    for (let y = 16; y < h - 16; y += 16) {
      for (let x = 16; x < w - 16; x += 16) {
        ctx.fillStyle = ((x + y) / 16) % 2 ? '#5b4150' : '#624653';
        ctx.fillRect(x, y, 16, 16);
        if (y === 16 || y >= h - 32 || x === 16 || x >= w - 32) tile(1, x, y);
      }
    }

    for (let x = 48; x < w - 48; x += 48) {
      tile(2, x, 32);
      tile(13, x + 16, 32);
    }

    // Central chamber rug
    ctx.fillStyle = chamber.accentColor;
    ctx.fillRect(144, 64, 96, 80);
    ctx.strokeStyle = '#ac8d65';
    ctx.strokeRect(144, 64, 96, 80);

    const pulse = glowPulseAlpha(frame, reducedMotion);

    const drawActiveHighlight = (
      x: number,
      y: number,
      boxW: number,
      boxH: number,
      orbX: number,
      orbY: number,
      color: string
    ) => {
      // Colored outline with subtle glow
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.shadowColor = color;
      ctx.shadowBlur = reducedMotion ? 4 : 5 + pulse * 5;
      ctx.globalAlpha = 0.75 + pulse * 0.25;
      ctx.strokeRect(x, y, boxW, boxH);
      ctx.restore();

      // Glowing bright orb ("bolinha brilhante") on the map
      ctx.save();
      const outerR = reducedMotion ? 5 : 4.5 + pulse * 2.5;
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
      ctx.arc(orbX, orbY, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(orbX - 1), Math.round(orbY - 1), 1.5, 1.5);
      ctx.restore();
    };

    // Stations
    for (const st of layout.stations) {
      const visualState = deriveMageVisualState(st.activeRun, questions);
      const bob = animationBobOffset(visualState, frame, reducedMotion);
      const highlight = activeHighlightColor(visualState, st.role);

      if (highlight) {
        drawActiveHighlight(st.x - 2, st.y - 18, 20, 36, st.x + 8, st.y - 23, highlight);
      }

      tile(3, st.x, st.y - 16);
      tile(st.spriteCell, st.x, st.y - bob);

      // Non-color-only silhouette/badge indicators
      ctx.fillStyle = '#efdfb9';
      if (st.badgeType === 'shield') ctx.fillRect(st.x + 13, st.y + 7, 3, 5);
      else if (st.badgeType === 'wrench') ctx.fillRect(st.x + 13, st.y + 10, 3, 2);
      else if (st.badgeType === 'star') ctx.fillRect(st.x + 6, st.y - 5, 4, 2);
      else if (st.badgeType === 'scroll') tile(12, st.x + 12, st.y - 14);

      if (visualState === 'waiting') {
        ctx.fillStyle = '#efdfb9';
        ctx.fillRect(st.x + 14, st.y - 22, 7, 6);
        ctx.fillStyle = '#272033';
        ctx.fillText('?', st.x + 17, st.y - 17);
      }
    }

    if (roomId === 'archive') {
      for (let i = 0; i < Math.min(18, knowledge.length); i++) {
        const x = 40 + (i % 6) * 56;
        const y = 80 + Math.floor(i / 6) * 40;
        const entry = knowledge[i];
        if (entry?.needsReview === true) {
          drawActiveHighlight(x - 2, y - 2, 20, 20, x + 8, y - 6, '#f2b857');
        } else if (entry?.matchReason) {
          drawActiveHighlight(x - 2, y - 2, 20, 20, x + 8, y - 6, '#6dc3ff');
        }
        tile(2, x, y);
      }
    } else if (roomId === 'academy') {
      candidates.slice(0, 12).forEach((cand, i) => {
        const x = 40 + (i % 6) * 56;
        const y = 90 + Math.floor(i / 6) * 48;
        if (!['rejected', 'retired'].includes(cand.state)) {
          const color = cand.state === 'activated' ? '#6be3b4' : cand.state === 'approved' ? '#f0c674' : '#c9a6ff';
          drawActiveHighlight(x - 2, y - 18, 20, 36, x + 8, y - 23, color);
        }
        tile(3, x, y - 16);
        tile(cand.state === 'activated' ? 4 : 5 + (i % 7), x, y);
      });
    } else if (roomId === 'correspondence') {
      questions.slice(0, 12).forEach((q, i) => {
        const x = 40 + (i % 6) * 56;
        const y = 90 + Math.floor(i / 6) * 44;
        if (['open', 'deferred', 'awaiting_delivery'].includes(q.state) && !q.stale) {
          const color = q.state === 'awaiting_delivery' ? '#6be3b4' : '#f2b857';
          drawActiveHighlight(x - 2, y - 2, 20, 20, x + 8, y - 6, color);
        }
        tile(12, x, y);
      });
    }

    ctx.restore();
    ctx.fillStyle = '#e8d9b9';
    ctx.font = '8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(chamber.title.toUpperCase(), w / 2, 24);
    ctx.fillText(`${layout.stations.length} estações nesta câmara`, w / 2, h - 8);
  }, [layout, chamber, frame, pan, reducedMotion, questions, candidates, knowledge, roomId]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * layout.canvasWidth) / rect.width - pan.x;
    const y = ((e.clientY - rect.top) * layout.canvasHeight) / rect.height - pan.y;
    const hit = layout.stations.find(s => x >= s.x - 2 && x <= s.x + 20 && y >= s.y - 18 && y <= s.y + 20);
    if (hit) onSelectStation(hit);
  };

  return (
    <div>
      <div className="rooms-nav" role="navigation" aria-label="Portas vizinhas">
        {chamber.neighborRooms.map(nr => {
          const target = CHAMBERS.find(c => c.roomId === nr);
          return (
            <button key={nr} type="button" onClick={() => onSelectRoom(nr)}>
              Ir para {target?.doorLabel ?? nr}
            </button>
          );
        })}
        <button type="button" onClick={() => setPan({ x: 0, y: 0 })}>Centralizar câmera</button>
      </div>
      <div className="canvas-scroll">
        <canvas
          ref={canvasRef}
          className="library-canvas"
          width={layout.canvasWidth}
          height={layout.canvasHeight}
          style={{ width: `${layout.canvasWidth * zoom}px`, height: `${layout.canvasHeight * zoom}px` }}
          aria-label="Representação ilustrativa da biblioteca; lista textual equivalente disponível nos painéis"
          onClick={handleClick}
          onMouseDown={e => { dragRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y }; }}
          onMouseMove={e => { if (dragRef.current) setPan({ x: e.clientX - dragRef.current.x, y: e.clientY - dragRef.current.y }); }}
          onMouseUp={() => { dragRef.current = null; }}
          onMouseLeave={() => { dragRef.current = null; }}
        />
      </div>
    </div>
  );
};
