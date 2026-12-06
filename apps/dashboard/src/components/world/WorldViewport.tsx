import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KnowledgeEntry, SnapshotState } from '../../types';
import { loadForgeAtlases, type LoadedForgeAtlases } from '../../world/atlasLoader';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  computeWheelZoomFactor,
  createInitialCamera,
  focusWorldPoint,
  panCameraByScreenDelta,
  screenToWorld,
  stepCamera,
  zoomAtScreenPoint
} from '../../world/camera';
import { hitTestWorld, worldNavigationTargets } from '../../world/hitTest';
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
  followingAgentId?: string | null;
  onStopFollowing?: () => void;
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
  followingAgentId = null,
  onStopFollowing,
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
  const [navigationId, setNavigationId] = useState('');
  const [showLabels,setShowLabels]=useState(true);
  const [navigationQuery,setNavigationQuery]=useState('');
  const [showMinimap,setShowMinimap]=useState(()=>window.innerWidth>960);
  const navigationTargets = worldNavigationTargets(layout, avatars);
  const selectedNavigation = navigationTargets.find(t => t.id === navigationId);
  const shownNavigation=navigationTargets.filter(t=>!navigationQuery||[t.label,t.roomId,t.id].join(' ').toLowerCase().includes(navigationQuery.toLowerCase()));

  const viewportSizeRef = useRef(viewportSize);
  viewportSizeRef.current = viewportSize;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    button: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    button: 0,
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
    followingAgentId,
    hoveredTarget,
    camera,
    replayMode,
    demoMode,
    reducedMotion,
    highContrast,showLabels
  });
  latestRef.current = {
    layout,
    avatars,
    snapshot,
    knowledge,
    activeLayer,
    selectedTarget,
    followingAgentId,
    hoveredTarget,
    camera,
    replayMode,
    demoMode,
    reducedMotion,
    highContrast,showLabels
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
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(180, Math.floor(rect.height));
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

  const clearTooltipTimers = useCallback(() => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const applyCameraUpdate = useCallback(
    (updater: (prev: CameraState) => CameraState) => {
      const next = updater(latestRef.current.camera);
      if (next === latestRef.current.camera) return;
      latestRef.current.camera = next;
      onCameraChange(updater);
    },
    [onCameraChange]
  );

  useEffect(() => clearTooltipTimers, [clearTooltipTimers]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = computeWheelZoomFactor(e.deltaY, e.deltaMode, e.ctrlKey);
      if (factor === 1) return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      clearTooltipTimers();
      setTooltipState(prev => (prev.target ? { target: null, sx: 0, sy: 0 } : prev));
      const { width, height } = viewportSizeRef.current;
      applyCameraUpdate(prev =>
        zoomAtScreenPoint(prev, sx, sy, width, height, factor, MIN_ZOOM, MAX_ZOOM, latestRef.current.layout)
      );
    };
    canvas.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onNativeWheel);
  }, [applyCameraUpdate, clearTooltipTimers]);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const cur = latestRef.current;
      if (!document.hidden) {
        simEngine.step(dt, cur.reducedMotion);
        let camInput = cur.camera;
        if (cur.followingAgentId) {
          const followed = simEngine.avatars.get(cur.followingAgentId);
          if (followed) {
            const fx = followed.x * TILE_SIZE + 8;
            const fy = followed.y * TILE_SIZE + 8;
            if (Math.abs(camInput.targetCenterX - fx) > 0.25 || Math.abs(camInput.targetCenterY - fy) > 0.25) {
              camInput = focusWorldPoint(camInput, fx, fy);
            }
          }
        }
        const steppedCam = stepCamera(camInput, dt, cur.reducedMotion);
        if (steppedCam !== cur.camera) {
          latestRef.current.camera = steppedCam;
          onCameraChange(() => steppedCam);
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
            showLabels:cur.showLabels,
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
    clearTooltipTimers();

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
  }, [clearTooltipTimers]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    if (e.button === 1) e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events where pointer capture is unavailable
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      pinchRef.current = null;
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false
      };
    } else if (pointersRef.current.size === 2) {
      const [p1, p2] = [...pointersRef.current.values()];
      pinchRef.current = {
        dist: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        midX: (p1.x + p2.x) / 2,
        midY: (p1.y + p2.y) / 2
      };
      dragRef.current.moved = true;
      setIsDragging(true);
      clearTooltipTimers();
      setTooltipState(prev => (prev.target ? { target: null, sx: 0, sy: 0 } : prev));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = [...pointersRef.current.values()];
      const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const panDx = midX - pinchRef.current.midX;
      const panDy = midY - pinchRef.current.midY;
      const zoomFactor = dist / Math.max(1, pinchRef.current.dist);
      pinchRef.current = { dist, midX, midY };

      const midLocalX = midX - rect.left;
      const midLocalY = midY - rect.top;
      const { width, height } = viewportSizeRef.current;
      clearTooltipTimers();
      setTooltipState(prev => (prev.target ? { target: null, sx: 0, sy: 0 } : prev));
      if (latestRef.current.followingAgentId) onStopFollowing?.();
      applyCameraUpdate(prev => {
        const panned = panCameraByScreenDelta(prev, panDx, panDy, latestRef.current.layout);
        return zoomAtScreenPoint(panned, midLocalX, midLocalY, width, height, zoomFactor, MIN_ZOOM, MAX_ZOOM, latestRef.current.layout);
      });
      return;
    }

    if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      const wasAlreadyMoved = dragRef.current.moved;
      const totalMoved = Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY);
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;

      if (wasAlreadyMoved || totalMoved >= 4) {
        const applyDx = wasAlreadyMoved ? dx : e.clientX - dragRef.current.startX;
        const applyDy = wasAlreadyMoved ? dy : e.clientY - dragRef.current.startY;
        dragRef.current.moved = true;
        setIsDragging(true);
        clearTooltipTimers();
        setTooltipState(prev => (prev.target ? { target: null, sx: 0, sy: 0 } : prev));
        if (latestRef.current.followingAgentId) onStopFollowing?.();
        applyCameraUpdate(prev => panCameraByScreenDelta(prev, applyDx, applyDy, latestRef.current.layout));
      }
      return;
    }

    if (e.pointerType === 'touch') return;

    const { width, height } = viewportSizeRef.current;
    const cur = latestRef.current;
    const { wx, wy } = screenToWorld(cur.camera, sx, sy, width, height);
    const hit = hitTestWorld(cur.layout, [...simEngine.avatars.values()], wx, wy);
    setHoveredTarget(hit);
    scheduleTooltip(hit, e.clientX, e.clientY);
  };

  const endPointerInteraction = (e: React.PointerEvent<HTMLCanvasElement>, allowClickSelect: boolean) => {
    if (!pointersRef.current.has(e.pointerId) && dragRef.current.pointerId !== e.pointerId) {
      return;
    }
    pointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events where pointer capture is unavailable
    }
    pinchRef.current = null;

    if (pointersRef.current.size === 1) {
      const [remId, remPos] = [...pointersRef.current.entries()][0];
      dragRef.current = {
        active: true,
        pointerId: remId,
        button: 0,
        startX: remPos.x,
        startY: remPos.y,
        lastX: remPos.x,
        lastY: remPos.y,
        moved: true
      };
      setIsDragging(true);
      return;
    }

    const wasMoved = dragRef.current.moved;
    const dragButton = dragRef.current.button;
    dragRef.current = {
      active: false,
      pointerId: null,
      button: 0,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      moved: false
    };
    setIsDragging(false);

    if (allowClickSelect && !wasMoved && dragButton === 0) {
      clearTooltipTimers();
      setTooltipState({ target: null, sx: 0, sy: 0 });
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { width, height } = viewportSizeRef.current;
      const cur = latestRef.current;
      const { wx, wy } = screenToWorld(cur.camera, sx, sy, width, height);
      const hit = hitTestWorld(cur.layout, [...simEngine.avatars.values()], wx, wy);
      onSelectTarget(hit);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const { width, height } = viewportSizeRef.current;
    const cur = latestRef.current;
    const { wx, wy } = screenToWorld(cur.camera, sx, sy, width, height);
    const hit = hitTestWorld(cur.layout, [...simEngine.avatars.values()], wx, wy);
    if (hit) {
      onSelectTarget(hit);
      applyCameraUpdate(prev => focusWorldPoint(prev, hit.worldX, hit.worldY, Math.max(1.8, prev.zoom)));
    } else {
      if (latestRef.current.followingAgentId) onStopFollowing?.();
      applyCameraUpdate(prev => zoomAtScreenPoint(prev, sx, sy, width, height, 1.35, MIN_ZOOM, MAX_ZOOM, cur.layout));
    }
  };

  // Keyboard panning when canvas is focused
  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const step = 48;
    const { width, height } = viewportSizeRef.current;
    const curLayout = latestRef.current.layout;
    if (e.key === 'ArrowLeft') { e.preventDefault(); onStopFollowing?.(); applyCameraUpdate(c => panCameraByScreenDelta(c, step, 0, curLayout)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); onStopFollowing?.(); applyCameraUpdate(c => panCameraByScreenDelta(c, -step, 0, curLayout)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); onStopFollowing?.(); applyCameraUpdate(c => panCameraByScreenDelta(c, 0, step, curLayout)); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); onStopFollowing?.(); applyCameraUpdate(c => panCameraByScreenDelta(c, 0, -step, curLayout)); }
    else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      applyCameraUpdate(c => zoomAtScreenPoint(c, width / 2, height / 2, width, height, 1.2, MIN_ZOOM, MAX_ZOOM, curLayout));
    } else if (e.key === '-') {
      e.preventDefault();
      applyCameraUpdate(c => zoomAtScreenPoint(c, width / 2, height / 2, width, height, 1 / 1.2, MIN_ZOOM, MAX_ZOOM, curLayout));
    } else if (e.key === '0') {
      e.preventDefault();
      onStopFollowing?.();
      applyCameraUpdate(() => createInitialCamera(curLayout, width, height));
    } else if (e.key === 'Escape') {
      setTooltipState({ target: null, sx: 0, sy: 0 });
      onStopFollowing?.();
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

        <div className="zoom-bar" role="group" aria-label="Controles de câmera e zoom" title="Arraste com o mouse para mover · Scroll para aproximar/afastar">
          <button
            type="button"
            className="pill-btn"
            aria-label="Afastar zoom"
            title="Afastar zoom (Scroll para baixo ou tecla -)"
            onClick={() =>
              applyCameraUpdate(c =>
                zoomAtScreenPoint(
                  c,
                  viewportSizeRef.current.width / 2,
                  viewportSizeRef.current.height / 2,
                  viewportSizeRef.current.width,
                  viewportSizeRef.current.height,
                  1 / 1.25,
                  MIN_ZOOM,
                  MAX_ZOOM,
                  latestRef.current.layout
                )
              )
            }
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
            title="Aproximar zoom (Scroll para cima ou tecla +)"
            onClick={() =>
              applyCameraUpdate(c =>
                zoomAtScreenPoint(
                  c,
                  viewportSizeRef.current.width / 2,
                  viewportSizeRef.current.height / 2,
                  viewportSizeRef.current.width,
                  viewportSizeRef.current.height,
                  1.25,
                  MIN_ZOOM,
                  MAX_ZOOM,
                  latestRef.current.layout
                )
              )
            }
          >
            +
          </button>
          <button
            type="button"
            className="pill-btn zoom-fit-btn"
            onClick={() => {
              onStopFollowing?.();
              applyCameraUpdate(() =>
                createInitialCamera(latestRef.current.layout, viewportSizeRef.current.width, viewportSizeRef.current.height)
              );
            }}
            title="Enquadrar toda a Biblioteca (Tecla 0)"
            aria-label="Ajustar Tudo"
          >
            <span className="zoom-fit-label">Ajustar Tudo</span>
            <span className="zoom-fit-short" aria-hidden="true">⌖</span>
          </button>
          <button
            type="button"
            className="pill-btn minimap-toggle-btn"
            aria-pressed={showMinimap}
            aria-label="Alternar minimapa"
            title="Mostrar/ocultar minimapa"
            onClick={() => setShowMinimap(v => !v)}
          >
            Mapa
          </button>
          <button type="button" className="pill-btn" aria-pressed={showLabels} onClick={()=>setShowLabels(v=>!v)}>Rótulos</button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        tabIndex={0}
        aria-label="Mapa contínuo da Biblioteca Arcana. Arraste com o mouse para mover, use scroll ou +/- para zoom e clique em magos ou alas."
        aria-describedby={tooltipState.target ? 'world-entity-tooltip' : undefined}
        className={`world-canvas ${isDragging ? 'dragging' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={e => endPointerInteraction(e, true)}
        onPointerCancel={e => endPointerInteraction(e, false)}
        onLostPointerCapture={e => endPointerInteraction(e, false)}
        onPointerLeave={() => {
          if (!dragRef.current.active) scheduleTooltip(null, 0, 0);
        }}
        onAuxClick={e => {
          if (e.button === 1) e.preventDefault();
        }}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleCanvasKeyDown}
      />

      <div className="world-legend" aria-label="Legenda do mapa"><span>✦ Trabalho observado</span><span>! Aguardando ou falha</span><span>Repouso não comprova execução</span></div>
      <details className="world-navigation">
        <summary>Navegar por entidades</summary>
        <label>Buscar no mapa<input type="search" value={navigationQuery} onChange={e=>{setNavigationQuery(e.target.value);setNavigationId('');}} placeholder="Nome, sala ou ID"/></label>
        <label htmlFor="world-navigation-target">Entidade no mapa</label>
        <select id="world-navigation-target" value={selectedNavigation?.id ?? ''} onChange={e => setNavigationId(e.target.value)}>
          <option value="">Selecionar entidade</option>
          {(['room','mage','station','decor'] as const).map(kind => (
            <optgroup key={kind} label={{room:'Salas',mage:'Magos',station:'Estações',decor:'Artefatos'}[kind]}>
              {shownNavigation.filter(t=>t.kind===kind).map(t=>(
                <option key={t.id} value={t.id}>{t.label} · {t.roomId}{t.kind==='mage' ? ' · '+(avatars.find(av=>av.agentId===t.agentId)?.stateLabel??'estado desconhecido') : ''}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <button type="button" disabled={!selectedNavigation} onClick={()=>{
          const target=worldNavigationTargets(latestRef.current.layout,[...simEngine.avatars.values()]).find(t=>t.id===navigationId);
          if(!target)return;
          onStopFollowing?.();
          onSelectTarget(target);
          applyCameraUpdate(c=>focusWorldPoint(c,target.worldX,target.worldY,target.kind==='room'?1.4:2));
        }}>Inspecionar e localizar</button>
        <p className="meta">O movimento ambiental não indica execução de uma missão.</p>
      </details>

      {followingAgentId && (
        <div className="follow-pill" role="status" aria-live="polite">
          <span className="entity-dot active" aria-hidden="true" />
          <span className="follow-pill-text">
            Seguindo {avatars.find(a => a.agentId === followingAgentId)?.title ?? followingAgentId}
          </span>
          <button
            type="button"
            className="pill-btn follow-stop-btn"
            onClick={() => onStopFollowing?.()}
            aria-label="Parar de seguir agente"
            title="Parar de seguir (ou arraste o mapa)"
          >
            ×
          </button>
        </div>
      )}

      {showMinimap&&<div className="minimap-wrapper compact-open">
        <MiniMap
          layout={layout}
          avatars={avatars}
          camera={camera}
          viewportWidth={viewportSize.width}
          viewportHeight={viewportSize.height}
          reducedMotion={reducedMotion}
          onJumpToWorld={(wx, wy) => {
            onStopFollowing?.();
            onCameraChange(c => focusWorldPoint(c, wx, wy));
          }}
        />
      </div>}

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
