import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, dashboardApi, getToken, subscribeEventStream } from './api';
import type {
  CatalogAgent,
  CheckerDefinition,
  HistoryEvent,
  KnowledgeEntry,
  SnapshotState
} from './types';
import { createInitialCamera, focusWorldPoint } from './world/camera';
import { buildLibraryWorld } from './world/generator';
import {
  TILE_SIZE,
  type CameraState,
  type HitTarget,
  type WorldLayout,
  type WorldOverlayLayer
} from './world/model';
import { SimulationEngine } from './world/simulation';
import { AcademyPanel } from './components/AcademyPanel';
import { NativeArcanePortal } from './portal/NativeArcanePortal';
import {ControlledExperimentsPanel,WorktreesPanel,ForgeUsesPanel,GlobalSummaryPanel} from './components/ConsecrationPanels';
import {CatacombsPanel,ForgeToolsPanel,EvaluationReviewPanel,LearningReviewPanel,ScriptoriumPanel,GlobalGuildPanel,PromotionGatePanel,ForgeTrialsPanel} from './components/ReviewWorkbench';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { EntitiesPanel } from './components/EntitiesPanel';
import { FoundationPanel } from './components/FoundationPanel';
import { GrimoiresPanel } from './components/GrimoiresPanel';
import { GuardiansPanel } from './components/GuardiansPanel';
import { InboxPanel } from './components/InboxPanel';
import { MissionPanel } from './components/MissionPanel';
import {PersistentMissionsPanel} from './components/PersistentMissionsPanel';
import { ActionBar, type DrawerKind } from './components/shell/ActionBar';
import { CommandSearch, type SearchResultItem } from './components/shell/CommandSearch';
import { Drawer } from './components/shell/Drawer';
import { Header } from './components/shell/Header';
import { UpdateCenter } from './components/shell/UpdateCenter';
import { Inspector } from './components/shell/Inspector';
import { ReplayBar } from './components/shell/ReplayBar';
import { WorldViewport } from './components/world/WorldViewport';
import { ErrorBoundary } from './components/feedback/ErrorBoundary';
import { ActionCenterBanner } from './components/feedback/ActionCenterBanner';

const EMPTY_SNAPSHOT: SnapshotState = {
  cursor: 0,
  runs: [],
  questions: [],
  candidates: [],
  decrees: [],
  incidents: [],
  tools: []
};

function readLocalLayout(projectId: string): WorldLayout | null {
  try {
    const raw = localStorage.getItem(`ma-world-layout:${projectId}`);
    return raw ? (JSON.parse(raw) as WorldLayout) : null;
  } catch {
    return null;
  }
}

function saveLocalLayout(projectId: string, layout: WorldLayout) {
  try {
    localStorage.setItem(`ma-world-layout:${projectId}`, JSON.stringify(layout));
  } catch {
    // ignore storage quota errors
  }
}

export const App: React.FC = () => {
  const [token] = useState<string>(() => getToken());
  const [demo, setDemo] = useState(false);
  const [projectLabels,setProjectLabels]=useState<Record<string,{name:string;source:string}>>({});
  const [projects, setProjects] = useState<string[]>([]);
  const [project, setProject] = useState('');
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<CatalogAgent[]>([]);
  const [snapshot, setSnapshot] = useState<SnapshotState>(EMPTY_SNAPSHOT);
  const [knowledge, setKnowledge] = useState<{ results: KnowledgeEntry[]; dossiers: KnowledgeEntry[] }>({ results: [], dossiers: [] });
  const [checkers, setCheckers] = useState<CheckerDefinition[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);

  const [persistedLayout, setPersistedLayout] = useState<WorldLayout | null>(null);
  const [previewSeed, setPreviewSeed] = useState<number | null>(null);
  const [activeLayer, setActiveLayer] = useState<WorldOverlayLayer>('default');
  const [isCompact, setIsCompact] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 960 : false
  );
  const [selectedTarget, setSelectedTarget] = useState<HitTarget | null>(null);
  const [followingAgentId, setFollowingAgentId] = useState<string | null>(null);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 960 : false
  );
  const [activeDrawer, setActiveDrawer] = useState<DrawerKind | null>(null);
  const [viewMode,setViewMode]=useState<'desk'|'library'>('desk');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery] = useState('');

  const [highContrast, setHighContrast] = useState(() => localStorage.getItem('ma-contrast') === 'high');
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [replayCursor, setReplayCursor] = useState<number | null>(null);
  const [replayLayoutHistorical, setReplayLayoutHistorical] = useState(true);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'reconnecting' | 'disconnected'>('reconnecting');
  const [connectionText, setConnectionText] = useState('Conectando ao serviço local...');
  const [errorText, setErrorText] = useState<string | null>(null);

  const simRef = useRef<SimulationEngine>(new SimulationEngine());
  const abortRef = useRef<AbortController | null>(null);
  const sseSnapAbortRef = useRef<AbortController | null>(null);
  const requestGenRef = useRef<number>(0);
  const activeProjectRef = useRef<string>('');
  const replayCursorRef = useRef<number | null>(null);
  activeProjectRef.current = project;
  replayCursorRef.current = replayCursor;

  const worldLayout = useMemo(() => {
    const pid = project || 'default';
    if (previewSeed !== null) {
      return buildLibraryWorld(pid, catalog, snapshot, null, { seed: previewSeed });
    }
    return buildLibraryWorld(pid, catalog, snapshot, persistedLayout);
  }, [project, catalog, snapshot, persistedLayout, previewSeed]);

  const [camera, setCamera] = useState<CameraState>(() => createInitialCamera(worldLayout, 960, 640));
  const initializedCameraForProjectRef = useRef<string>('');

  const avatars = useMemo(() => {
    return simRef.current.sync(worldLayout, catalog, snapshot, { reducedMotion });
  }, [worldLayout, catalog, snapshot, reducedMotion]);

  useEffect(() => {
    document.documentElement.dataset.contrast = highContrast ? 'high' : 'normal';
    localStorage.setItem('ma-contrast', highContrast ? 'high' : 'normal');
  }, [highContrast]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
  }, [reducedMotion]);

  const selectedTargetRef = useRef<HitTarget | null>(null);
  selectedTargetRef.current = selectedTarget;

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 960px)');
    const onChange = (e: MediaQueryListEvent) => {
      const compact = e.matches;
      setIsCompact(compact);
      if (compact && !selectedTargetRef.current) {
        setInspectorCollapsed(true);
      }
    };
    setIsCompact(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const saveWorldLayoutSafe = useCallback(
    async (targetProject: string, layout: WorldLayout, expectedRevision?: number, forceSeedReset = false) => {
      if (replayCursorRef.current !== null || activeProjectRef.current !== targetProject) return;
      try {
        await dashboardApi.saveWorldLayout(targetProject, token, layout, expectedRevision, forceSeedReset);
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.data.currentLayout) {
          const serverLayout = err.data.currentLayout as WorldLayout;
          setPersistedLayout(serverLayout);
          saveLocalLayout(targetProject, serverLayout);
          setErrorText(`Conflito de revisão de planta (revisão ${err.data.currentRevision}); planta sincronizada com a versão mais recente do servidor.`);
        } else if (err instanceof Error && err.name !== 'AbortError') {
          setErrorText(`Falha ao salvar planta: ${err.message}`);
        }
      }
    },
    [token]
  );

  const loadProjectData = useCallback(async (targetProject: string, signal?: AbortSignal) => {
    const reqGen = ++requestGenRef.current;
    const [cat, snap, know, chk, hist, srvLayout] = await Promise.all([
      dashboardApi.catalog(targetProject, token, signal),
      dashboardApi.snapshot(targetProject, token, undefined, signal),
      dashboardApi.knowledge(targetProject, '', token, signal),
      dashboardApi.checkers(targetProject, token, signal),
      dashboardApi.history(targetProject, 0, token, signal),
      dashboardApi.getWorldLayout(targetProject, token, signal).catch(() => ({ exists: false, layout: null }))
    ]);
    if (signal?.aborted || reqGen !== requestGenRef.current || activeProjectRef.current !== targetProject) return;

    const loadedCat = cat.agents ?? [];
    const baseLayout = srvLayout.layout ?? readLocalLayout(targetProject);
    const nextLayout = buildLibraryWorld(targetProject, loadedCat, snap, baseLayout);

    setCatalog(loadedCat);
    setSnapshot(snap);
    setKnowledge(know);
    setCheckers(chk.checkers ?? []);
    setHistory(hist);
    setPersistedLayout(nextLayout);
    setPreviewSeed(null);

    if (replayCursorRef.current === null) {
      saveLocalLayout(targetProject, nextLayout);
      if (!srvLayout.exists || nextLayout.revision > (srvLayout.layout?.revision ?? 0)) {
        await saveWorldLayoutSafe(targetProject, nextLayout, srvLayout.layout?.revision);
      }
    }

    if (initializedCameraForProjectRef.current !== targetProject) {
      initializedCameraForProjectRef.current = targetProject;
      const compact = window.innerWidth <= 960;
      const estW = Math.max(260, compact ? window.innerWidth : window.innerWidth - 360);
      const estH = Math.max(240, compact ? window.innerHeight - 160 : window.innerHeight - 120);
      setCamera(createInitialCamera(nextLayout, estW, estH));
    }
  }, [token, saveWorldLayoutSafe]);

  const init = useCallback(async () => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    try {
      const st = await dashboardApi.status(token, ac.signal);
      if (ac.signal.aborted) return;
      setDemo(st.demo);
      const list = st.projects.length ? st.projects : [st.demo ? 'demo' : 'default'];
      setProjects(list);
      setProjectLabels(st.projectLabels??{});
      const chosen = project && list.includes(project) ? project : list[0];
      activeProjectRef.current = chosen;
      setProject(chosen);
      await loadProjectData(chosen, ac.signal);
      if (ac.signal.aborted) return;
      setErrorText(null);
      setConnectionStatus('connected');
      setConnectionText('Core conectado · host não verificado');
    } catch (e) {
      if (!ac.signal.aborted) {
        setErrorText(e instanceof Error ? e.message : String(e));
        setConnectionStatus('disconnected');
        setConnectionText('Sem conexão · abra a URL completa exibida no terminal.');
      }
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, [token, project, loadProjectData]);

  useEffect(() => {
    init();
    return () => abortRef.current?.abort();
  }, []);

  // Persist layout increments automatically when catalog expands (blocked in replayMode)
  useEffect(() => {
    if (!project || previewSeed !== null || !persistedLayout || replayCursor !== null) return;
    if (worldLayout.revision > persistedLayout.revision) {
      const priorRev = persistedLayout.revision;
      setPersistedLayout(worldLayout);
      saveLocalLayout(project, worldLayout);
      void saveWorldLayoutSafe(project, worldLayout, priorRev);
    }
  }, [project, worldLayout, persistedLayout, previewSeed, replayCursor, saveWorldLayoutSafe]);

  useEffect(() => {
    if (!project || replayCursor !== null) return;
    const subscribedProject = project;
    const stop = subscribeEventStream(subscribedProject, snapshot.cursor, token, {
      onStatus: (status, msg) => {
        if (activeProjectRef.current !== subscribedProject) return;
        setConnectionStatus(status);
        if (status === 'connected') {
          setConnectionText(`Serviço conectado · ${snapshot.unattributed ?? 0} sem atribuição`);
        } else {
          setConnectionText(`Sem conexão (${msg ?? 'reconectando'}) · histórico preservado`);
        }
      },
      onEvent: async evt => {
        if (activeProjectRef.current !== subscribedProject || replayCursorRef.current !== null) return;
        setHistory(prev => (prev.some(x => x.cursor === evt.cursor) ? prev : [...prev, evt]));
        sseSnapAbortRef.current?.abort();
        const snapAc = new AbortController();
        sseSnapAbortRef.current = snapAc;
        try {
          const next = await dashboardApi.snapshot(subscribedProject, token, undefined, snapAc.signal);
          if (snapAc.signal.aborted || activeProjectRef.current !== subscribedProject || replayCursorRef.current !== null) return;
          setSnapshot(next);
        } catch {
          // Next reconnect reconciles
        }
      }
    });
    return () => {
      stop();
      sseSnapAbortRef.current?.abort();
    };
  }, [project, token, replayCursor]);

  const handleProjectChange = async (nextProj: string) => {
    abortRef.current?.abort();
    sseSnapAbortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    activeProjectRef.current = nextProj;
    replayCursorRef.current = null;
    setProject(nextProj);
    setReplayCursor(null);
    setReplayLayoutHistorical(true);
    setSelectedTarget(null);
    setFollowingAgentId(null);
    setPreviewSeed(null);
    try {
      await loadProjectData(nextProj, ac.signal);
      if (!ac.signal.aborted) setErrorText(null);
    } catch (e) {
      if (!ac.signal.aborted) setErrorText(e instanceof Error ? e.message : String(e));
    }
  };

  const enterReplay = async (cursorVal: number) => {
    const targetProject = activeProjectRef.current || project;
    abortRef.current?.abort();
    sseSnapAbortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const reqGen = ++requestGenRef.current;
    replayCursorRef.current = cursorVal;
    try {
      const [snap, layoutRes] = await Promise.all([
        dashboardApi.snapshot(targetProject, token, cursorVal, ac.signal),
        dashboardApi.getWorldLayout(targetProject, token, ac.signal, cursorVal).catch(() => ({ exists: false, historicalMatch: false, layout: null }))
      ]);
      if (ac.signal.aborted || reqGen !== requestGenRef.current || activeProjectRef.current !== targetProject) return;
      setReplayCursor(cursorVal);
      setSnapshot(snap);
      if (layoutRes.layout) {
        setPersistedLayout(layoutRes.layout);
        setReplayLayoutHistorical(Boolean(layoutRes.historicalMatch));
      } else {
        setReplayLayoutHistorical(false);
      }
    } catch (e) {
      if (!ac.signal.aborted) {
        replayCursorRef.current = null;
        setErrorText(e instanceof Error ? e.message : String(e));
      }
    }
  };

  const exitReplay = async () => {
    const targetProject = activeProjectRef.current || project;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    replayCursorRef.current = null;
    setReplayCursor(null);
    setReplayLayoutHistorical(true);
    try {
      await loadProjectData(targetProject, ac.signal);
    } catch (e) {
      if (!ac.signal.aborted) setErrorText(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSearchSelect = (item: SearchResultItem) => {
    if(item.worldX!==undefined&&item.worldY!==undefined)setViewMode('library');
    if (item.worldX !== undefined && item.worldY !== undefined) {
      setCamera(c => focusWorldPoint(c, item.worldX!, item.worldY!, item.kind === 'Mago' ? 2.1 : 1.5));
    }
    if (item.kind === 'Mago' && item.agentId) {
      const av = avatars.find(a => a.agentId === item.agentId);
      if (av) {
        setSelectedTarget({
          kind: 'mage',
          id: `mage:${av.agentId}`,
          label: av.title,
          roomId: av.homeRoomId,
          worldX: av.x * TILE_SIZE + 8,
          worldY: av.y * TILE_SIZE + 8,
          width: 16,
          height: 24,
          agentId: av.agentId
        });
        setFollowingAgentId(av.agentId);
        setInspectorCollapsed(false);
      }
    } else if (item.kind === 'Sala' && item.roomId) {
      const rm = worldLayout.rooms.find(r => r.roomId === item.roomId);
      if (rm) {
        setSelectedTarget({
          kind: 'room',
          id: `room:${rm.roomId}`,
          label: rm.title,
          roomId: rm.roomId,
          worldX: (rm.x + rm.width / 2) * TILE_SIZE,
          worldY: (rm.y + rm.height / 2) * TILE_SIZE,
          width: rm.width * TILE_SIZE,
          height: rm.height * TILE_SIZE
        });
        setFollowingAgentId(null);
        setInspectorCollapsed(false);
      }
    }
    if (item.openDrawer) {
      setActiveDrawer(item.openDrawer);
    }
  };

  const primaryRun = snapshot.runs.find(r => ['working', 'blocked'].includes(r.state)) ?? snapshot.runs[0];
  const inboxCount = snapshot.questions.filter(q => ['open', 'awaiting_delivery'].includes(q.state) && !q.stale).length;
  const staleGrimoiresCount = knowledge.dossiers.filter(d => d.needsReview).length;
  const representedMages=avatars;
  const activeEntitiesCount=representedMages.filter(a=>!a.isStaleUnknown&&a.activeRun?.state==='working').length;
  const totalEntitiesCount = catalog.length;
  const confirmedHostCount=catalog.filter(c=>snapshot.entityEvidence?.some(e=>e.entityId===c.id&&e.hostDiscovered.confirmed)).length;
  const drawerTitles: Record<DrawerKind, string> = {
    entities: 'Painel de Entidades da Biblioteca',
    foundation: 'Ritual de Fundação & Mapa Arquitetônico',
    inbox: 'Correspondência & Conselho (Cartas Lacradas)',
    missions: 'Missões & Contratos Ponderados',
    grimoires: 'Grimórios, Decretos & Memoriais',
    scriptorium: 'Scriptorium · Pesquisa',
    'global-guild': 'Grande Biblioteca · Acervos',
    academy: 'Academia & Sala de Provas',
    guardians: 'Guardiões & Verificadores',
    chronicle: 'Crônica Histórica & Replay',
    diagnostics: 'Diagnóstico Procedural, Seed & Telemetria'
  };

  return (
    <div className="app-shell">
      <Header
        updateControl={!demo && replayCursor===null ? <UpdateCenter token={token}/> : null}
        projects={projects}
        projectLabels={projectLabels}
        project={project}
        onProjectChange={handleProjectChange}
        connectionStatus={connectionStatus}
        connectionText={connectionText}
        lastEventAt={snapshot.lastEvent ?? null}
        primaryRun={primaryRun}
        replayCursor={replayCursor}
        highContrast={highContrast}
        onToggleHighContrast={() => setHighContrast(v => !v)}
        reducedMotion={reducedMotion}
        onToggleReducedMotion={() => setReducedMotion(v => !v)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenFoundation={() => setActiveDrawer('foundation')}
        onRefresh={() => project && loadProjectData(project)}
      />

      {demo && (
        <div className="status-strip demo">
          <span>DEMONSTRAÇÃO — ambiente isolado com eventos sintéticos; ações de governança real permanecem bloqueadas.</span>
        </div>
      )}
      {previewSeed !== null && (
        <div className="status-strip demo">
          <span>MODO PREVIEW DE SEED ({previewSeed}) — a planta real do projeto não foi alterada.</span>
          <button type="button" onClick={() => setPreviewSeed(null)}>Cancelar Preview</button>
        </div>
      )}
      {replayCursor !== null && (
        <div className="status-strip replay">
          <span>
            REPRODUÇÃO HISTÓRICA · crônica até evento #{replayCursor} (somente leitura ·{' '}
            {replayLayoutHistorical ? 'planta histórica correspondente' : 'planta usando fallback atual'}; catálogo/dossiês/fundação refletem estado atual do repositório)
          </span>
          <button type="button" className="btn-gold" onClick={exitReplay}>Voltar ao vivo</button>
        </div>
      )}
      {errorText && (
        <ActionCenterBanner
          errorText={errorText}
          onDismiss={() => setErrorText(null)}
          onOpenDiagnostics={() => setActiveDrawer('diagnostics')}
        />
      )}

      <main className="world-stage">
        <div className="canvas-column">
          {!demo&&replayCursor===null&&previewSeed===null&&<div className="btn-row" role="group" aria-label="Visualização principal" style={{padding:'8px 12px'}}><button type="button" aria-pressed={viewMode==='desk'} onClick={()=>setViewMode('desk')}>Mesa do Arquimago</button><button type="button" aria-pressed={viewMode==='library'} onClick={()=>setViewMode('library')}>Biblioteca visual</button></div>}
          {loading && !catalog.length ? (
            <div className="viewport-wrap" style={{ display: 'grid', placeItems: 'center' }}>
              <div className="folio-card parchment" style={{ maxWidth: 420 }}>
                <h2 className="folio-title">Abrindo a Biblioteca Arcana…</h2>
                <p className="meta">Carregando catálogo, crônica e topologia procedural do projeto.</p>
              </div>
            </div>
          ) : !demo&&replayCursor===null&&previewSeed===null&&viewMode==='desk'&&project ? (
            <ErrorBoundary title="Mesa do Arquimago"><NativeArcanePortal key={project} projectId={project} token={token} baseUrl={window.location.origin} onLegacy={page=>{const drawers:Record<string,DrawerKind>={missions:'missions',foundation:'foundation',academy:'academy',inbox:'inbox',guild:'entities',guardians:'guardians',tools:'guardians',library:'grimoires',diagnostics:'diagnostics',settings:'diagnostics',observatory:'diagnostics',evolution:'academy',council:'inbox'};if(drawers[page])setActiveDrawer(drawers[page]);}}/></ErrorBoundary>
          ) : (
            <WorldViewport
              layout={worldLayout}
              simEngine={simRef.current}
              avatars={avatars}
              snapshot={snapshot}
              knowledge={knowledge.results}
              activeLayer={activeLayer}
              onChangeLayer={setActiveLayer}
              selectedTarget={selectedTarget}
              followingAgentId={followingAgentId}
              onStopFollowing={() => setFollowingAgentId(null)}
              onSelectTarget={t => {
                setSelectedTarget(t);
                if (t?.kind === 'mage' && t.agentId) {
                  setFollowingAgentId(t.agentId);
                  setCamera(c => focusWorldPoint(c, t.worldX, t.worldY, Math.max(c.zoom, 1.8)));
                } else {
                  setFollowingAgentId(null);
                }
                if (t) setInspectorCollapsed(false);
              }}
              camera={camera}
              onCameraChange={setCamera}
              replayMode={replayCursor !== null}
              demoMode={demo}
              reducedMotion={reducedMotion}
              highContrast={highContrast}
            />
          )}

          <ActionBar
            activeDrawer={activeDrawer}
            onToggleDrawer={d => setActiveDrawer(prev => (prev === d ? null : d))}
            entitiesCount={totalEntitiesCount}
            entityBreakdown={`${catalog.length} definições no catálogo · ${representedMages.length} magos representados · ${confirmedHostCount} confirmações de host registradas · ${checkers.length} verificadores · ${knowledge.dossiers.length} dossiês.`}
            activeEntitiesCount={activeEntitiesCount}
            inboxCount={inboxCount}
            missionsCount={snapshot.runs.length}
            academyCount={snapshot.academySummary?.total ?? snapshot.candidates.length}
            staleGrimoiresCount={staleGrimoiresCount}
            historyCount={history.length}
          />
        </div>

        <Inspector
          evidenceContext={!demo&&replayCursor===null&&project?{project,token}:undefined}
          collapsed={inspectorCollapsed}
          isCompact={isCompact}
          onToggleCollapse={() => setInspectorCollapsed(c => !c)}
          selectedTarget={selectedTarget}
          onClearSelection={() => {
            setSelectedTarget(null);
            setFollowingAgentId(null);
          }}
          layout={worldLayout}
          avatars={avatars}
          catalog={catalog}
          snapshot={snapshot}
          knowledge={knowledge.results}
          onFocusWorld={(wx, wy, z) => setCamera(c => focusWorldPoint(c, wx, wy, z))}
          onSelectTarget={t => {
            setSelectedTarget(t);
            setFollowingAgentId(t.kind === 'mage' && t.agentId ? t.agentId : null);
            setInspectorCollapsed(false);
          }}
          onOpenDrawer={d => setActiveDrawer(d)}
        />
      </main>

      <Drawer
        open={activeDrawer !== null}
        title={activeDrawer ? drawerTitles[activeDrawer] : ''}
        wide={activeDrawer==='foundation'||activeDrawer==='entities'}
        onClose={() => setActiveDrawer(null)}
      >
        {activeDrawer === 'entities' && (
          <ErrorBoundary title="Entidades">
          <EntitiesPanel
            layout={worldLayout}
            avatars={avatars}
            catalog={catalog}
            checkers={checkers}
            entityEvidence={snapshot.entityEvidence??[]}
            onInspectTarget={(target, zoom) => {
              setViewMode('library');
              setSelectedTarget(target);
              setFollowingAgentId(target.kind === 'mage' && target.agentId ? target.agentId : null);
              setInspectorCollapsed(false);
              setCamera(c => focusWorldPoint(c, target.worldX, target.worldY, zoom));
              setActiveDrawer(null);
            }}
            onOpenDrawer={d => setActiveDrawer(d)}
          />
          </ErrorBoundary>
        )}
        {activeDrawer === 'foundation' && (
          <ErrorBoundary title="Fundação">
          <FoundationPanel
            key={project+':'+token}
            currentLayout={worldLayout}
            currentCatalog={catalog}
            snapshot={snapshot}
            project={project}
            token={token}
            demo={demo}
            replayMode={replayCursor !== null}
            onRefresh={async () => { await loadProjectData(project); }}
            onError={setErrorText}
          />
          </ErrorBoundary>
        )}
        {activeDrawer === 'inbox' && (
          <ErrorBoundary title="Correspondência">
          <InboxPanel
            project={project}
            token={token}
            demo={demo}
            replayMode={replayCursor !== null}
            questions={snapshot.questions}
            helpRequests={snapshot.helpRequests ?? []}
            onRefresh={async () => { await loadProjectData(project); }}
            onError={setErrorText}
          />
          </ErrorBoundary>
        )}
        {activeDrawer === 'missions' && (
          <ErrorBoundary title="Missões">
            {!demo&&replayCursor===null&&project&&<React.Fragment key={project+':'+token}><PersistentMissionsPanel project={project} token={token} onError={setErrorText}/><WorktreesPanel project={project} token={token}/></React.Fragment>}<p className="meta">Execuções legadas / histórico por chat</p><MissionPanel runs={snapshot.runs} searchQuery={searchQuery} />
          </ErrorBoundary>
        )}
        {activeDrawer === 'grimoires' && (
          <ErrorBoundary title="Grimórios">
          <GrimoiresPanel
            results={knowledge.results}
            dossiers={knowledge.dossiers}
            decrees={snapshot.decrees}
            incidents={snapshot.incidents}
            searchQuery={searchQuery}
          />
          </ErrorBoundary>
        )}
        {activeDrawer === 'global-guild' && (
          <ErrorBoundary title="Grande Biblioteca">
            {!demo&&replayCursor===null&&project?<React.Fragment key={project+':'+token}><GlobalGuildPanel project={project} token={token}/><GlobalSummaryPanel project={project} token={token}/></React.Fragment>:<p className="meta">Acervo global disponível apenas no modo real ao vivo.</p>}
          </ErrorBoundary>
        )}
        {activeDrawer === 'scriptorium' && (
          <ErrorBoundary title="Scriptorium">
            {!demo&&replayCursor===null&&project?<ScriptoriumPanel key={project} project={project} token={token}/>:<p className="meta">Scriptorium disponível apenas no projeto real em modo ao vivo.</p>}
          </ErrorBoundary>
        )}
        {activeDrawer === 'academy' && (
          <ErrorBoundary title="Academia & Sala de Provas">
          {!demo&&replayCursor===null&&project&&<React.Fragment key={project}><ErrorBoundary title="Revisão de Aprendizado"><LearningReviewPanel project={project} token={token}/></ErrorBoundary><ErrorBoundary title="Revisão de Avaliações"><EvaluationReviewPanel project={project} token={token}/></ErrorBoundary><ErrorBoundary title="Gate de Promoção"><PromotionGatePanel project={project} token={token}/></ErrorBoundary><ErrorBoundary title="Experimentos Controlados"><ControlledExperimentsPanel project={project} token={token}/></ErrorBoundary><ErrorBoundary title="Catacumbas"><CatacombsPanel project={project} token={token}/></ErrorBoundary></React.Fragment>}
          {(demo||replayCursor!==null)&&<p className="meta">Provas e arquivos persistentes disponíveis apenas no projeto real em modo ao vivo.</p>}
          <AcademyPanel
            project={project}
            token={token}
            demo={demo}
            replayMode={replayCursor !== null}
            candidates={snapshot.candidates}
            entityEvidence={snapshot.entityEvidence}
            onRefresh={async () => { await loadProjectData(project); }}
            onError={setErrorText}
          />
          </ErrorBoundary>
        )}
        {activeDrawer === 'guardians' && (
          <ErrorBoundary title="Guardiões">
          {!demo&&replayCursor===null&&project&&<React.Fragment key={project}><ForgeToolsPanel project={project} token={token}/><ForgeTrialsPanel project={project} token={token}/><ForgeUsesPanel project={project} token={token}/></React.Fragment>}
          <GuardiansPanel
            project={project}
            token={token}
            demo={demo}
            checkers={checkers}
            onError={setErrorText}
          />
          </ErrorBoundary>
        )}
        {activeDrawer === 'chronicle' && (
          <ErrorBoundary title="Crônica">
          <ReplayBar
            history={history}
            replayCursor={replayCursor}
            onEnterReplay={enterReplay}
            onExitReplay={exitReplay}
          />
          </ErrorBoundary>
        )}
        {activeDrawer === 'diagnostics' && (
          <DiagnosticsPanel
            project={project}
            token={token}
            layout={worldLayout}
            onPreviewSeed={seed => {setViewMode('library');setPreviewSeed(seed)}}
            onCommitSeed={seed => {
              if (replayCursor !== null) return;
              const targetProj = project || 'default';
              const committed = buildLibraryWorld(targetProj, catalog, snapshot, null, { seed });
              const priorRev = persistedLayout?.revision;
              setPersistedLayout(committed);
              setPreviewSeed(null);
              saveLocalLayout(targetProj, committed);
              void saveWorldLayoutSafe(targetProj, committed, priorRev, true);
            }}
            onError={setErrorText}
          />
        )}
      </Drawer>

      <CommandSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        layout={worldLayout}
        avatars={avatars}
        runs={snapshot.runs}
        knowledge={knowledge.results}
        questions={snapshot.questions}
        checkers={checkers}
        incidents={snapshot.incidents}
        onSelectResult={handleSearchSelect}
      />
    </div>
  );
};
