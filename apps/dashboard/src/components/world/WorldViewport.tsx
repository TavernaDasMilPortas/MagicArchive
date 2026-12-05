import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KnowledgeEntry, SnapshotState } from '../../types';
import { loadForgeAtlases, type LoadedForgeAtlases } from '../../world/atlasLoader';
import {
  createInitialCamera,
  focusWorldPoint,
  panCameraByScreenDelta,
  screenToWorld,
  stepCamera,
  zoomAtScreenPoint
} from '../../world/camera';
import { hitTestWorld } from '../../world/hitTest';
import {
  TILE_SIZE,
  type AgentAvatar,
  type CameraState,
  type HitTarget,
  type WorldLayout,
  type WorldOverlayLayer
} from '../../world/model';
import { WorldRenderer } from '../../world/renderer';
import { SimulationEngine } from '../../world/simulation';
import { Tooltip } from '../feedback/Tooltip';
import { MiniMap } from '../shell/MiniMap';

interface WorldViewportProps {
  layout: WorldLayout;
  simEngine: SimulationEngine;
  avatars: AgentAvatar[];
  snapshot: SnapshotState;
  knowledge: KnowledgeEntry[];
  activeLayer: WorldOverlayLayer;
  onChangeLayer: (layer: WorldOverlayLayer) => void;
  selectedTarget: HitTarget | null;
  onSelectTarget: (target: HitTarget | null) => void;
  camera: CameraState;
  onCameraChange: React.Dispatch<React.SetStateAction<CameraState>>;
  replayMode: boolean;
  demoMode: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
}

const LAYERS: Array<{ id: WorldOverlayLayer; label: string }> = [
  { id: 'default', label: 'Padrão' },
  { id: 'missions', label: 'Missões' },
  { id: 'knowledge', label: 'Conhecimentos' },
  { id: 'guardians', label: 'Guardiões' },
  { id: 'relations', label: 'Relações' },
  { id: 'history', label: 'Histórico' }
];

export const WorldViewport: React.FC<WorldViewportProps> = ({
  layout,
  simEngine,
  avatars,
  snapshot,
  knowledge,
  activeLayer,
  onChangeLayer,
  selectedTarget,
  onSelectTarget,
  camera,
  onCameraChange,
  replayMode,
  demoMode,
  reducedMotion,
  highContrast
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WorldRenderer>(new WorldRenderer());
  const atlasesRef = useRef<LoadedForgeAtlases | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 960, height: 640 });
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{ active: boolean; startX: number; startY: number; lastX: number; lastY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false
  });

  const [hoveredTarget, setHoveredTarget] = useState<HitTarget | null>(null);
  const [tooltipState, setTooltipState] = useState<{ target: HitTarget | null; sx: number; sy: number }>({
    target: null,
    sx: 0,
    sy: 0
  });
  const hoverTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const pointerInTooltipRef = useRef(false);

  // Keep latest props in refs so rAF loop never triggers React re-renders
  const latestRef = useRef({
    layout,
    avatars,
    snapshot,
    knowledge,
    activeLayer,
    selectedTarget,
    hoveredTarget,
    camera,
    replayMode,
    demoMode,
    reducedMotion,
    highContrast
  });
  latestRef.current = {
    layout,
    avatars,
    snapshot,
    knowledge,
    activeLayer,
    selectedTarget,
    hoveredTarget,
    camera,
    replayMode,
    demoMode,
    reducedMotion,
    highContrast
  };

  useEffect(() => {
    loadForgeAtlases().then(loaded => {
      atlasesRef.current = loaded;
    });
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      setViewportSize({ width: w, height: h });
      if (canvasRef.current) {
        canvasRef.current.width = w;
        canvasRef.current.height = h;
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const cur = latestRef.current;
      if (!document.hidden) {
        simEngine.step(dt, cur.reducedMotion);
        const steppedCam = stepCamera(cur.camera, dt, cur.reducedMotion);
        if (steppedCam !== cur.camera) {
          latestRef.current.camera = steppedCam;
          onCameraChange(steppedCam);
        }
        if (canvasRef.current) {
          rendererRef.current.render(canvasRef.current, {
            layout: cur.layout,
            avatars: [...simEngine.avatars.values()],
            camera: steppedCam,
            atlases: atlasesRef.current,
            activeLayer: cur.activeLayer,
            snapshot: cur.snapshot,
            knowledge: cur.knowledge,
            selectedTarget: cur.selectedTarget,
            hoveredTarget: cur.hoveredTarget,
            replayMode: cur.replayMode,
            demoMode: cur.demoMode,
            reducedMotion: cur.reducedMotion,
            highContrast: cur.highContrast,
            clockSec: now / 1000
          });
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [simEngine, onCameraChange]);

  const scheduleTooltip = useCallback((target: HitTarget | null, sx: number, sy: number) => {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);

    if (!target) {
      closeTimerRef.current = window.setTimeout(() => {
        if (!pointerInTooltipRef.current) {
          setTooltipState({ target: null, sx: 0, sy: 0 });
        }
      }, 140);
      return;
    }

    hoverTimerRef.current = window.setTimeout(() => {
      setTooltipState({ target, sx, sy });
    }, 280);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      const totalMoved = Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY);
      if (totalMoved > 5) {
        dragRef.current.moved = true;
        setIsDragging(true);
        setTooltipState({ target: null, sx: 0, sy: 0 });
        onCameraChange(prev => panCameraByScreenDelta(prev, dx, dy));
      }
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      return;
    }

    const { wx, wy } = screenToWorld(camera, sx, sy, viewportSize.width, viewportSize.height);
    const hit = hitTestWorld(layout, [...simEngine.avatars.values()], wx, wy);
    setHoveredTarget(hit);
    scheduleTooltip(hit, e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    setIsDragging(false);

    if (!wasMoved) {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { wx, wy } = screenToWorld(camera, sx, sy, viewportSize.width, viewportSize.height);
      const hit = hitTestWorld(layout, [...simEngine.avatars.values()], wx, wy);
      onSelectTarget(hit);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const { wx, wy } = screenToWorld(camera, sx, sy, viewportSize.width, viewportSize.height);
    const hit = hitTestWorld(layout, [...simEngine.avatars.values()], wx, wy);
    if (hit) {
      onSelectTarget(hit);
      onCameraChange(prev => focusWorldPoint(prev, hit.worldX, hit.worldY, Math.max(1.8, prev.zoom)));
    } else {
      onCameraChange(prev => zoomAtScreenPoint(prev, sx, sy, viewportSize.width, viewportSize.height, 1.35));
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    onCameraChange(prev => zoomAtScreenPoint(prev, sx, sy, viewportSize.width, viewportSize.height, factor));
  };

  // Keyboard panning when canvas is focused
  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const step = 48;
    if (e.key === 'ArrowLeft') { e.preventDefault(); onCameraChange(c => panCameraByScreenDelta(c, step, 0)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); onCameraChange(c => panCameraByScreenDelta(c, -step, 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); onCameraChange(c => panCameraByScreenDelta(c, 0, step)); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); onCameraChange(c => panCameraByScreenDelta(c, 0, -step)); }
    else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      onCameraChange(c => zoomAtScreenPoint(c, viewportSize.width / 2, viewportSize.height / 2, viewportSize.width, viewportSize.height, 1.2));
    } else if (e.key === '-') {
      e.preventDefault();
      onCameraChange(c => zoomAtScreenPoint(c, viewportSize.width / 2, viewportSize.height / 2, viewportSize.width, viewportSize.height, 1 / 1.2));
    } else if (e.key === '0') {
      e.preventDefault();
      onCameraChange(createInitialCamera(layout, viewportSize.width, viewportSize.height));
    } else if (e.key === 'Escape') {
      setTooltipState({ target: null, sx: 0, sy: 0 });
      onSelectTarget(null);
    }
  };

  const tooltipContent = useMemo(() => {
    const t = tooltipState.target;
    if (!t) return { lines: [], badge: undefined };
    if (t.kind === 'mage' && t.agentId) {
      const av = avatars.find(a => a.agentId === t.agentId);
      return {
        badge: av?.isStaleUnknown ? 'desconhecido' : av?.isAmbientDecorative ? 'repouso' : av?.visualState,
        lines: av
          ? [`Papel: ${av.role} · Ala: ${av.homeRoomId}`, av.stateLabel]
          : ['Mago da Biblioteca']
      };
    }
    if (t.kind === 'room') {
      const rm = layout.rooms.find(r => r.roomId === t.roomId);
      const occ = avatars.filter(a => a.homeRoomId === t.roomId).length;
      return {
        badge: rm?.shapeKind,
        lines: [rm?.subtitle ?? 'Ala da biblioteca', `Ocupantes: ${occ} mago(s)`]
      };
    }
    if (t.kind === 'station' && t.stationId) {
      const st = layout.stations.find(s => s.stationId === t.stationId);
      return {
        badge: st?.activeRun ? st.activeRun.state : 'ociosa',
        lines: [st?.activeRun ? `Missão: ${st.activeRun.plan?.title ?? st.activeRun.id}` : 'Estação sem execução ativa']
      };
    }
    return { badge: 'artefato', lines: ['Clique para inspecionar no fólio'] };
  }, [tooltipState.target, avatars, layout]);

  return (
    <div ref={wrapRef} className="viewport-wrap">
      <div className="world-hud-top">
        <div className="layer-bar" role="group" aria-label="Camadas informacionais sobre o mapa">
          {LAYERS.map(l => (
            <button
              key={l.id}
              type="button"
              className="pill-btn"
              aria-pressed={activeLayer === l.id}
              onClick={() => onChangeLayer(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>

        <div className="zoom-bar" role="group" aria-label="Controles de câmera e zoom">
          <button
            type="button"
            className="pill-btn"
            aria-label="Afastar zoom"
            onClick={() => onCameraChange(c => zoomAtScreenPoint(c, viewportSize.width / 2, viewportSize.height / 2, viewportSize.width, viewportSize.height, 1 / 1.25))}
          >
            −
          </button>
          <span style={{ fontSize: 12, padding: '0 6px', color: 'var(--parchment)' }}>
            {Math.round(camera.zoom * 100)}%
          </span>
          <button
            type="button"
            className="pill-btn"
            aria-label="Aproximar zoom"
            onClick={() => onCameraChange(c => zoomAtScreenPoint(c, viewportSize.width / 2, viewportSize.height / 2, viewportSize.width, viewportSize.height, 1.25))}
          >
            +
          </button>
          <button
            type="button"
            className="pill-btn"
            onClick={() => onCameraChange(createInitialCamera(layout, viewportSize.width, viewportSize.height))}
            title="Enquadrar toda a Biblioteca (Tecla 0)"
          >
            Ajustar Tudo
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        tabIndex={0}
        aria-label="Mapa contínuo da Biblioteca Arcana. Use setas para mover, +/- para zoom e clique em magos ou alas."
        aria-describedby={tooltipState.target ? 'world-entity-tooltip' : undefined}
        className={`world-canvas ${isDragging ? 'dragging' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => scheduleTooltip(null, 0, 0)}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        onKeyDown={handleCanvasKeyDown}
      />

      {/* Accessible DOM entity selector targets for keyboard-only / screen-reader navigation */}
      <div className="sr-only" role="region" aria-label="Entidades acessíveis na Biblioteca">
        {layout.rooms.map(r => (
          <button
            key={r.roomId}
            type="button"
            onClick={() => {
              const wx = (r.x + r.width / 2) * TILE_SIZE;
              const wy = (r.y + r.height / 2) * TILE_SIZE;
              onSelectTarget({
                kind: 'room',
                id: `room:${r.roomId}`,
                label: r.title,
                roomId: r.roomId,
                worldX: wx,
                worldY: wy,
                width: r.width * TILE_SIZE,
                height: r.height * TILE_SIZE
              });
              onCameraChange(c => focusWorldPoint(c, wx, wy, 1.4));
            }}
          >
            Sala {r.title}
          </button>
        ))}
        {avatars.map(av => (
          <button
            key={av.agentId}
            type="button"
            onClick={() => {
              const wx = av.x * TILE_SIZE + 8;
              const wy = av.y * TILE_SIZE + 8;
              onSelectTarget({
                kind: 'mage',
                id: `mage:${av.agentId}`,
                label: av.title,
                roomId: av.homeRoomId,
                worldX: wx,
                worldY: wy,
                width: 16,
                height: 24,
                agentId: av.agentId
              });
              onCameraChange(c => focusWorldPoint(c, wx, wy, 2.0));
            }}
          >
            Mago {av.title} ({av.stateLabel})
          </button>
        ))}
      </div>

      <MiniMap
        layout={layout}
        avatars={avatars}
        camera={camera}
        viewportWidth={viewportSize.width}
        viewportHeight={viewportSize.height}
        onJumpToWorld={(wx, wy) => onCameraChange(c => focusWorldPoint(c, wx, wy))}
      />

      <Tooltip
        target={tooltipState.target}
        screenX={tooltipState.sx}
        screenY={tooltipState.sy}
        summaryLines={tooltipContent.lines}
        badgeText={tooltipContent.badge}
        onDismiss={() => setTooltipState({ target: null, sx: 0, sy: 0 })}
        onPointerEnterTooltip={() => {
          pointerInTooltipRef.current = true;
          if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        }}
        onPointerLeaveTooltip={() => {
          pointerInTooltipRef.current = false;
          scheduleTooltip(null, 0, 0);
        }}
      />
    </div>
  );
};
