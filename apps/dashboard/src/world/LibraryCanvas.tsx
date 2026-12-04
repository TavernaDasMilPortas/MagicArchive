import React, { useEffect, useRef, useState } from 'react';
import { CHAMBERS, buildChamberLayout, type DeskStation } from './layout';
import { animationBobOffset, deriveMageVisualState } from './animation';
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

    // Stations
    for (const st of layout.stations) {
      tile(3, st.x, st.y - 16);
      const visualState = deriveMageVisualState(st.activeRun, questions);
      const bob = animationBobOffset(visualState, frame, reducedMotion);
      tile(st.spriteCell, st.x, st.y - bob);

      // Non-color-only silhouette/badge indicators
      ctx.fillStyle = '#efdfb9';
      if (st.badgeType === 'shield') ctx.fillRect(st.x + 13, st.y + 7, 3, 5);
      else if (st.badgeType === 'wrench') ctx.fillRect(st.x + 13, st.y + 10, 3, 2);
      else if (st.badgeType === 'star') ctx.fillRect(st.x + 6, st.y - 5, 4, 2);
      else if (st.badgeType === 'scroll') tile(12, st.x + 12, st.y - 14);

      if (st.activeRun) {
        ctx.fillStyle = visualState === 'waiting' ? '#d6a05d' : visualState === 'error' ? '#d96b6b' : '#b6a1ee';
        ctx.fillRect(st.x + 6, st.y - 20, 4, 4);
      }
      if (visualState === 'waiting') {
        ctx.fillStyle = '#efdfb9';
        ctx.fillRect(st.x + 14, st.y - 22, 7, 6);
        ctx.fillStyle = '#272033';
        ctx.fillText('?', st.x + 17, st.y - 17);
      }
    }

    if (roomId === 'archive') {
      for (let i = 0; i < Math.min(18, knowledge.length); i++) {
        tile(2, 40 + (i % 6) * 56, 80 + Math.floor(i / 6) * 40);
      }
    } else if (roomId === 'academy') {
      candidates.slice(0, 12).forEach((cand, i) => {
        const x = 40 + (i % 6) * 56;
        const y = 90 + Math.floor(i / 6) * 48;
        tile(3, x, y - 16);
        tile(cand.state === 'activated' ? 4 : 5 + (i % 7), x, y);
      });
    } else if (roomId === 'correspondence') {
      questions.slice(0, 12).forEach((q, i) => {
        const x = 40 + (i % 6) * 56;
        const y = 90 + Math.floor(i / 6) * 44;
        tile(12, x, y);
        ctx.fillStyle = q.state === 'open' ? '#d6a05d' : '#7fc89b';
        ctx.fillRect(x + 12, y, 4, 4);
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
