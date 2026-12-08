import { createInitialCamera, clampCameraToLayout, screenToWorld, zoomAtScreenPoint, panCameraByScreenDelta, getSemanticLod } from '../world/camera.ts';
import { hitTestWorld } from '../world/hitTest.ts';
import type { CameraState, WorldLayout, AgentAvatar } from '../world/model.ts';
import { McpAppTransport, type PortalSessionState, type PortalTransport } from '../transport/index.ts';

export type PortalSurface =
  | 'open_arcane_library'
  | 'open_arcane_foundation'
  | 'open_arcane_missions'
  | 'open_arcane_academy'
  | 'open_arcane_forge';

interface PortalPayload {
  scope?: string;
  projectId?: string;
  surface?: PortalSurface;
  stage?: string;
  proposalVersion?: number;
  foundation?: {
    reviewed?: number;
    required?: number;
    limited?: number;
    blocking?: number;
    proposalHash?: string;
    humanDecision?: string;
    eligibleForApproval?: boolean;
    readyToMaterialize?: boolean;
    requiresV5Recomposition?: boolean;
    findingsTruncated?: boolean;
    semanticPending?: string[];
    findings?: Array<{ code?: string; classification?: string; entityId?: string; message?: string }>;
  };
  investigation?: { files?: number; bytes?: number };
  agents?: Array<{ id?: string; title?: string; role?: string; availability?: string }>;
  proposed?: Array<{ id?: string; title?: string; role?: string; objective?: string; paths?: string[] }>;
  world?: {
    available?: boolean;
    exists?: boolean;
    revision?: number;
    truncated?: boolean;
    tiles?: Array<{ x: number; y: number; kind?: string; floorSprite?: string; roomId?: string }>;
    rooms?: Array<{ roomId?: string; id?: string; title?: string; x: number; y: number; width?: number; height?: number }>;
    objects?: Array<{ x: number; y: number; kind?: string; sprite?: string; label?: string; agentId?: string }>;
    avatars?: Array<{ x: number; y: number; kind?: string; sprite?: string; label?: string; agentId?: string; state?: string; progress?: number | null; coverage?: number | null; homeRoomId?: string }>;
  };
  missions?: { available?: boolean; truncated?: boolean; items?: Array<{ id?: string; title?: string; state?: string; planVersion?: number; tasks?: Array<{ title?: string; criteria?: number }> }> };
  selectedMission?: { available?: boolean; title?: string; state?: string; planVersion?: number; planHash?: string; baselineChanged?: boolean; tasks?: Array<{ id: string; title?: string; criteria?: Array<{ id: string; description?: string }> }>; results?: { available?: boolean; truncated?: boolean; items?: Array<{ taskId: string; criterionId: string; planVersion: number; accepted?: boolean }> }; questions?: { available?: boolean; items?: Array<{ id: string; title?: string; state?: string; stale?: boolean; expired?: boolean; options?: Array<{ label: string }> }> } };
  curation?: { available?: boolean; truncated?: boolean; items?: Array<{ id?: string; title?: string; state?: string; sourceMissionId?: string; destination?: string }> };
  tools?: { available?: boolean; truncated?: boolean; items?: Array<{ id?: string; title?: string; state?: string; version?: number; packageHash?: string }> };
  council?: { available?: boolean; items?: Array<{ id?: string; title?: string; state?: string }> };
  genealogy?: { available?: boolean; edgeCount?: number; nodes?: Array<{ id: string; entityId?: string; version?: number; state?: string; depth?: number }>; edges?: Array<{ parent: string; child: string }> };
  localDashboard?: { url?: string; sourceCommit?: string };
}

interface EmbeddedAtlas {
  pages: Array<{ page: number; src: string }>;
  sprites: Record<string, { page: number; rect: [number, number, number, number]; pivot?: [number, number] }>;
}

const ROOM_SURFACES: Array<{ surface: PortalSurface; label: string }> = [
  { surface: 'open_arcane_library', label: 'Mapa' },
  { surface: 'open_arcane_foundation', label: 'Fundação' },
  { surface: 'open_arcane_missions', label: 'Missões & Conselho' },
  { surface: 'open_arcane_academy', label: 'Academia & Genealogia' },
  { surface: 'open_arcane_forge', label: 'Forja' }
];

const STAGES_PT: Record<string, string> = {
  not_started: 'Não iniciada',
  composition: 'Constituição',
  approval: 'Aprovação registrada',
  materialization: 'Materialização',
  completed: 'Concluída'
};

function toolValue(result: unknown): Record<string, unknown> {
  const r = result as { isError?: boolean; structuredContent?: Record<string, unknown>; content?: Array<{ type?: string; text?: string }> };
  if (r?.isError) throw new Error('Consulta recusada pelo Core');
  if (r?.structuredContent) return r.structuredContent;
  const txt = r?.content?.find(x => x.type === 'text' || typeof x.text === 'string')?.text;
  if (!txt) throw new Error('Resposta ausente');
  return JSON.parse(txt);
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: { id?: string; className?: string; text?: string; attrs?: Record<string, string> } = {}
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.id) node.id = opts.id;
  if (opts.className) node.className = opts.className;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  }
  return node;
}

function makeCard(title: string, detail: string): HTMLDivElement {
  const card = makeEl('div', { className: 'mage' });
  const heading = makeEl('strong', { text: title || 'Não informado' });
  const body = makeEl('p', { className: 'muted', text: detail || 'Não informado' });
  card.append(heading, body);
  return card;
}

export function mountNativeArcanePortal(
  container: HTMLElement,
  options: { transport?: PortalTransport; embeddedAtlas?: EmbeddedAtlas; projectId?: string } = {}
) {
  const transport = options.transport ?? new McpAppTransport();
  let pinnedProject: string | null = options.projectId && /^project-[a-f0-9]{16}$/.test(options.projectId) ? options.projectId : null;
  let activeSurface: PortalSurface = 'open_arcane_library';
  let selectedMissionId: string | null = null;
  let viewEpoch = 0;
  let artifactEpoch = 0;
  let mapZoom = 1;
  let arcaneThemeEnabled = true;
  let drawerOpen = true;
  let currentWorld: PortalPayload['world'] | null = null;
  let currentCamera: CameraState | null = null;
  let currentLayout: WorldLayout | null = null;
  let currentAvatars: AgentAvatar[] = [];
  let previewData: { proposalHash: string; previewHash: string; paths: string[] } | null = null;
  let artifactPage: { nextOffset: number | null; content?: string } | null = null;
  let sectionCursor = 0;
  let activeSectionName = 'specialists';
  let localDashboardUrl: string | null = null;
  let animFrameId: number | null = null;
  let reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // Build atlas images safely from embedded base64 JSON
  let atlasData: EmbeddedAtlas = options.embeddedAtlas ?? { pages: [], sprites: {} };
  if (!options.embeddedAtlas && typeof document !== 'undefined') {
    const atlasEl = document.getElementById('ma-atlas');
    if (atlasEl?.textContent) {
      try {
        atlasData = JSON.parse(atlasEl.textContent);
      } catch {
        atlasData = { pages: [], sprites: {} };
      }
    }
  }
  const atlasImages = new Map<number, HTMLImageElement>();
  for (const p of atlasData.pages ?? []) {
    if (typeof Image === 'undefined') break;
    const img = new Image();
    img.onload = () => {
      if (currentWorld) drawMap(currentWorld);
    };
    img.src = p.src;
    atlasImages.set(p.page, img);
  }

  // Construct DOM purely with createElement + textContent (zero innerHTML)
  container.replaceChildren();
  const root = makeEl('div', { id: 'ma-portal-root', className: 'ma-portal', attrs: { 'data-theme': 'arcane' } });

  const header = makeEl('header', { className: 'bar' });
  const titleWrap = makeEl('div', { className: 'bar' });
  const h1 = makeEl('h1', { text: '✦ Biblioteca Arcana' });
  const stateBadge = makeEl('span', { id: 'session-state', className: 'pill', text: 'booting' });
  titleWrap.append(h1, stateBadge);

  const actionWrap = makeEl('div', { className: 'bar' });
  const btnTheme = makeEl('button', { id: 'toggle-theme', text: 'Tema: Arcano' });
  const btnDrawer = makeEl('button', { id: 'toggle-drawer', text: 'Painel: Aberto' });
  const btnConsent = makeEl('button', { id: 'request-consent', text: 'Consentimento Local' });
  const btnRefresh = makeEl('button', { id: 'refresh', text: 'Atualizar' });
  actionWrap.append(btnTheme, btnDrawer, btnConsent, btnRefresh);
  header.append(titleWrap, actionWrap);

  const nav = makeEl('nav', { id: 'rooms', className: 'bar', attrs: { 'aria-label': 'Salas da Biblioteca' } });
  const roomButtons = new Map<PortalSurface, HTMLButtonElement>();
  for (const r of ROOM_SURFACES) {
    const b = makeEl('button', { text: r.label, attrs: { 'data-surface': r.surface } });
    nav.append(b);
    roomButtons.set(r.surface, b);
  }

  const statusBar = makeEl('div', { className: 'panel' });
  const statusConnection = makeEl('p', { id: 'connection', text: 'Inicializando conexão MCP Apps...', attrs: { role: 'status' } });
  const statusProject = makeEl('p', { id: 'project', className: 'muted', text: 'Nenhum projeto vinculado ainda.' });
  const statusError = makeEl('p', { id: 'error', text: '', attrs: { role: 'alert' } });
  const dashRow = makeEl('div', { className: 'bar' });
  const btnDashboard = makeEl('button', { id: 'open-dashboard', text: 'Abrir dashboard local' });
  btnDashboard.hidden = true;
  const statusDashboard = makeEl('span', { id: 'dashboard-status', className: 'muted', attrs: { role: 'status' } });
  dashRow.append(btnDashboard, statusDashboard);
  const dashboardHelp = makeEl('p', { id: 'dashboard-help', className: 'muted', text: 'Operações humanas e aprovações permanecem locais e nunca expõem tokens nesta interface.' });
  statusBar.append(statusConnection, statusProject, statusError, dashRow, dashboardHelp);

  const workspace = makeEl('div', { className: 'workspace-grid' });

  // Main map / room viewport
  const roomPanel = makeEl('section', { id: 'room-panel', className: 'panel' });
  const roomTitle = makeEl('h2', { id: 'room-title', text: 'Mapa da Biblioteca' });
  const roomStatus = makeEl('p', { id: 'room-status', className: 'muted', text: 'Aguardando layout persistido ou seleção de sala.' });

  const mapControls = makeEl('div', { id: 'map-controls', className: 'bar' });
  const btnZoomOut = makeEl('button', { id: 'zoom-out', text: '−', attrs: { 'aria-label': 'Reduzir mapa' } });
  const btnZoomIn = makeEl('button', { id: 'zoom-in', text: '+', attrs: { 'aria-label': 'Ampliar mapa' } });
  const btnZoomReset = makeEl('button', { id: 'zoom-reset', text: 'Ajustar mapa' });
  const btnPanLeft = makeEl('button', { id: 'pan-left', text: '←' });
  const btnPanRight = makeEl('button', { id: 'pan-right', text: '→' });
  const btnPanUp = makeEl('button', { id: 'pan-up', text: '↑' });
  const btnPanDown = makeEl('button', { id: 'pan-down', text: '↓' });
  const zoomLabel = makeEl('span', { id: 'zoom-level', text: '100%', attrs: { role: 'status' } });
  mapControls.append(btnZoomOut, btnZoomIn, btnZoomReset, btnPanLeft, btnPanUp, btnPanDown, btnPanRight, zoomLabel);

  const mapScroll = makeEl('div', { id: 'map-scroll', attrs: { tabindex: '0', 'aria-label': 'Área do mapa da Biblioteca' } });
  mapScroll.style.overflow = 'auto';
  mapScroll.style.maxHeight = '520px';
  const canvas = makeEl('canvas', { id: 'map', attrs: { 'aria-label': 'Mapa procedural da Biblioteca Arcana' } });
  canvas.style.display = 'block';
  canvas.style.imageRendering = 'pixelated';
  canvas.width = 640;
  canvas.height = 360;
  mapScroll.append(canvas);

  const mapSelection = makeEl('div', { id: 'map-selection', className: 'bar' });
  const mapSelect = makeEl('select', { id: 'map-object', attrs: { 'aria-label': 'Selecionar entidade do mapa' } });
  const btnMapInspect = makeEl('button', { id: 'map-inspect', text: 'Inspecionar selecionado' });
  mapSelection.append(mapSelect, btnMapInspect);
  mapSelection.hidden = true;

  const roomItems = makeEl('div', { id: 'room-items', className: 'grid' });
  roomPanel.append(roomTitle, roomStatus, mapControls, mapScroll, mapSelection, roomItems);

  // Collapsible contextual inspector drawer
  const drawer = makeEl('aside', { id: 'inspector-drawer', className: 'panel' });
  const foundationHeader = makeEl('h2', { text: 'Ritual de Fundação & Inspeção' });
  const stageText = makeEl('p', { id: 'stage', text: 'Sem dados recebidos' });
  const metricsGrid = makeEl('div', { id: 'metrics', className: 'grid' });

  const sectionControls = makeEl('div', { className: 'bar' });
  const sectionSelect = makeEl('select', { id: 'section-select', attrs: { 'aria-label': 'Seção paginada' } });
  for (const s of ['specialists', 'skills', 'dossiers', 'contracts', 'reviews', 'findings']) {
    const opt = makeEl('option', { text: s, attrs: { value: s } });
    sectionSelect.append(opt);
  }
  const btnLoadSection = makeEl('button', { id: 'load-section', text: 'Consultar seção' });
  const btnPrevSection = makeEl('button', { id: 'section-prev', text: 'Anterior' });
  const btnNextSection = makeEl('button', { id: 'section-next', text: 'Próxima' });
  sectionControls.append(sectionSelect, btnLoadSection, btnPrevSection, btnNextSection);
  const sectionItems = makeEl('div', { id: 'section-items', className: 'grid' });

  const inspectPanel = makeEl('section', { id: 'inspect-panel', className: 'panel' });
  const inspectHeading = makeEl('h2', { text: 'Inspeção de artefatos propostos' });
  const btnLoadPreview = makeEl('button', { id: 'load-preview', text: 'Carregar lista de artefatos' });
  const artifactSelect = makeEl('select', { id: 'artifact-select', attrs: { 'aria-label': 'Artefato proposto' } });
  const btnReadArtifact = makeEl('button', { id: 'read-artifact', text: 'Ler' });
  const artifactStatus = makeEl('p', { id: 'artifact-status', className: 'muted', attrs: { role: 'status' } });
  const artifactBody = makeEl('pre', { id: 'artifact-body' });
  artifactBody.style.whiteSpace = 'pre-wrap';
  artifactBody.style.maxHeight = '280px';
  artifactBody.style.overflow = 'auto';
  const btnArtifactStart = makeEl('button', { id: 'artifact-start', text: 'Início' });
  const btnArtifactNext = makeEl('button', { id: 'artifact-next', text: 'Próxima página' });
  const qualityFindings = makeEl('div', { id: 'quality-findings', className: 'grid' });
  inspectPanel.append(
    inspectHeading,
    btnLoadPreview,
    artifactSelect,
    btnReadArtifact,
    artifactStatus,
    artifactBody,
    btnArtifactStart,
    btnArtifactNext,
    qualityFindings
  );

  const agentsHeading = makeEl('h2', { text: 'Guilda instalada' });
  const agentsGrid = makeEl('div', { id: 'agents', className: 'grid' });
  const proposedHeading = makeEl('h2', { text: 'Especialistas propostos' });
  const proposedGrid = makeEl('div', { id: 'proposed', className: 'grid' });

  drawer.append(
    foundationHeader,
    stageText,
    metricsGrid,
    sectionControls,
    sectionItems,
    inspectPanel,
    agentsHeading,
    agentsGrid,
    proposedHeading,
    proposedGrid
  );

  workspace.append(roomPanel, drawer);
  root.append(header, nav, statusBar, workspace);
  container.append(root);

  function setSessionStateBadge(state: PortalSessionState, detail?: string) {
    stateBadge.textContent = detail ? `${state} · ${detail}` : state;
  }

  transport.onStateChange((state, detail) => setSessionStateBadge(state, detail));

  function updateTheme() {
    root.setAttribute('data-theme', arcaneThemeEnabled ? 'arcane' : 'host');
    btnTheme.textContent = arcaneThemeEnabled ? 'Tema: Arcano' : 'Tema: Padrão do Host';
  }

  function updateZoomLabel() {
    zoomLabel.textContent = `${Math.round(mapZoom * 100)}%`;
    canvas.style.width = `${Math.round(mapZoom * 100)}%`;
  }

  let lastDrawnWorldRef: PortalPayload['world'] | null = null;
  let lastRenderedTick: number | null = null;
  let lastRenderedWorldRef: PortalPayload['world'] | null = null;

  function renderWorldCanvasFrame(w: NonNullable<PortalPayload['world']>, force = true) {
    if (!w?.tiles?.length) return;
    const tick = reducedMotion ? 0 : Math.floor(Date.now() / 400) % 2;
    if (!force && lastRenderedWorldRef === w && lastRenderedTick === tick) return;
    lastRenderedWorldRef = w;
    lastRenderedTick = tick;
    const minX = Math.min(...w.tiles.map(t => t.x)) - 2;
    const minY = Math.min(...w.tiles.map(t => t.y)) - 2;
    const maxX = Math.max(...w.tiles.map(t => t.x)) + 2;
    const maxY = Math.max(...w.tiles.map(t => t.y)) + 2;
    const scale = Math.min(16, Math.max(4, Math.floor(1400 / Math.max(maxX - minX + 1, maxY - minY + 1))));
    const targetW = (maxX - minX + 1) * scale;
    const targetH = (maxY - minY + 1) * scale;
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    canvas.hidden = false;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    const toPxX = (vx: number) => (vx - minX) * scale;
    const toPxY = (vy: number) => (vy - minY) * scale;

    const drawSprite = (id: string | undefined, px: number, py: number, fallback: string, isObject = false) => {
      const sp = id ? atlasData.sprites[id] : undefined;
      const im = sp ? atlasImages.get(sp.page) : undefined;
      if (sp && im && im.complete && im.naturalWidth > 0 && Array.isArray(sp.rect)) {
        const [sx, sy, sw, sh] = sp.rect;
        const z = scale / 16;
        const [ax, ay] = sp.pivot ?? [sw / 2, sh];
        ctx.drawImage(im, sx, sy, sw, sh, isObject ? px + scale / 2 - ax * z : px, isObject ? py + scale - ay * z : py, isObject ? sw * z : scale, isObject ? sh * z : scale);
      } else {
        ctx.fillStyle = fallback;
        ctx.fillRect(px, py, scale, scale);
      }
    };

    const colors: Record<string, string> = { wall: '#394259', floor: '#755c48', corridor: '#3e4054', portal: '#b7a373', courtyard: '#536a44' };
    for (const t of w.tiles) drawSprite(t.floorSprite, toPxX(t.x), toPxY(t.y), colors[t.kind ?? 'floor'] ?? '#575267');
    for (const o of [...(w.objects ?? [])].sort((a, b) => a.y - b.y || a.x - b.x)) {
      drawSprite(o.sprite, toPxX(o.x), toPxY(o.y), '#a18a66', true);
    }
    for (const a of w.avatars ?? []) {
      const dyOffset = a.state === 'working' && !reducedMotion ? -tick : 0;
      drawSprite(a.sprite, toPxX(a.x), toPxY(a.y) + dyOffset, '#8562b8', true);
      if (a.state === 'working' || a.state === 'blocked') {
        ctx.strokeStyle = a.state === 'blocked' ? '#f2b857' : '#6be3b4';
        ctx.lineWidth = 1;
        ctx.strokeRect(toPxX(a.x), toPxY(a.y), scale, scale);
      }
    }
  }

  function drawMap(w: NonNullable<PortalPayload['world']>) {
    currentWorld = w;
    if (!w?.tiles?.length) return;
    renderWorldCanvasFrame(w);
    updateZoomLabel();
    if (lastDrawnWorldRef === w && currentLayout) return;
    lastDrawnWorldRef = w;

    const minX = Math.min(...w.tiles.map(t => t.x)) - 2;
    const minY = Math.min(...w.tiles.map(t => t.y)) - 2;
    const maxX = Math.max(...w.tiles.map(t => t.x)) + 2;
    const maxY = Math.max(...w.tiles.map(t => t.y)) + 2;
    const scale = Math.min(16, Math.max(4, Math.floor(1400 / Math.max(maxX - minX + 1, maxY - minY + 1))));

    // Build WorldLayout adapter once per world change for shared hitTestWorld / camera utilities
    const tilesRecord: WorldLayout['tiles'] = {};
    for (const t of w.tiles) {
      tilesRecord[`${t.x},${t.y}`] = {
        x: t.x,
        y: t.y,
        kind: (t.kind as 'floor' | 'corridor' | 'portal' | 'courtyard' | 'wall') || 'floor',
        roomId: t.roomId ?? null,
        floorSprite: t.floorSprite ?? 'floor.wood.oak',
        wallMask: 0,
        walkable: t.kind !== 'wall'
      };
    }
    currentLayout = {
      version: 1,
      generatorVersion: 1,
      projectId: pinnedProject ?? 'project-0000000000000000',
      seed: 1,
      revision: w.revision ?? 1,
      bounds: { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
      rooms: (w.rooms ?? []).map(r => ({
        roomId: r.roomId || r.id || 'council',
        sectorId: 'council',
        templateId: 'portal-room',
        shapeKind: 'nave',
        title: r.title || r.id || 'Sala',
        subtitle: 'Sala persistida',
        x: r.x,
        y: r.y,
        width: r.width ?? 4,
        height: r.height ?? 4,
        rotation: 0,
        floorSprite: 'floor.wood.oak',
        cells: [],
        voidCells: [],
        ports: [],
        lightSources: [],
        revisionAdded: w.revision ?? 1,
        expansionCause: 'persisted_layout'
      })),
      stations: [],
      restSlots: [],
      decor: (w.objects ?? []).map((o, i) => ({
        decorId: `obj-${i}`,
        roomId: 'council',
        sprite: o.sprite || 'decor',
        x: o.x,
        y: o.y,
        layer: 'furniture',
        collision: true,
        label: o.label
      })),
      tiles: tilesRecord,
      portals: [],
      agentHomes: {},
      fulfilledDemandIds: [],
      expansionHistory: [],
      connectivityOk: true,
      nonRectangularFamilies: [],
      pendingDemands: []
    };
    currentAvatars = (w.avatars ?? []).map((a, i) => ({
      agentId: a.agentId || `mage-${i}`,
      title: a.label || a.agentId || 'Mago',
      role: 'builder',
      family: 'artifice',
      variant: 'default',
      homeRoomId: a.homeRoomId || 'workshops',
      stationId: null,
      x: a.x,
      y: a.y,
      facing: 's',
      visualState: (a.state === 'working' ? 'writing' : a.state === 'blocked' ? 'waiting' : 'idle') as 'writing' | 'waiting' | 'idle',
      stateLabel: String(a.state ?? 'idle'),
      isAmbientDecorative: false,
      isStaleUnknown: false,
      path: [],
      targetSlotId: null,
      animTime: 0
    }));
    const activeLayout = currentLayout;
    if (!currentCamera) {
      currentCamera = clampCameraToLayout(createInitialCamera(activeLayout, canvas.width, canvas.height), activeLayout);
    }

    canvas.onclick = ev => {
      const rect = canvas.getBoundingClientRect();
      const tx = Math.floor(((ev.clientX - rect.left) * canvas.width) / Math.max(1, rect.width) / scale) + minX;
      const ty = Math.floor(((ev.clientY - rect.top) * canvas.height) / Math.max(1, rect.height) / scale) + minY;
      if (activeLayout) {
        const hit = hitTestWorld(activeLayout, currentAvatars, tx * 16 + 8, ty * 16 + 8);
        if (hit) {
          roomStatus.textContent = `${hit.label} (${hit.kind}) — ícone/posto registrado, não comprova invocação em tempo real.`;
          return;
        }
      }
      const room = (w.rooms ?? []).find(r => tx >= r.x && ty >= r.y && tx < r.x + (r.width ?? 0) && ty < r.y + (r.height ?? 0));
      roomStatus.textContent = room ? `${room.title ?? room.id} · sala registrada` : 'Selecione uma sala ou mago no mapa.';
    };
  }

  // Expose drawMap globally for direct harness testing and V5 portal invariants
  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).drawMap = drawMap;
  }

  function describeWorldObject(o: Record<string, unknown>): string {
    if (o.kind === 'mage' || o.agentId) {
      return `${String(o.label ?? o.agentId ?? 'Mago')} · estado: ${String(o.state ?? 'desconhecido')}${o.progress != null ? ` (${String(o.progress)}%)` : ''} · ícone do posto, não comprova execução ao vivo`;
    }
    return `${String(o.label ?? o.title ?? o.id ?? 'Sala')} · elemento registrado na Biblioteca`;
  }

  function renderResult(raw: unknown) {
    const d = (raw as { structuredContent?: PortalPayload })?.structuredContent ?? (raw as PortalPayload);
    if (!d || (d.scope && d.scope !== 'read_only') || (d.projectId && !/^project-[a-f0-9]{16}$/.test(d.projectId))) {
      statusError.textContent = 'Dados indisponíveis. Confirme autorização e conexão do Core.';
      return;
    }
    if (pinnedProject && d.projectId && pinnedProject !== d.projectId) {
      statusError.textContent = 'Projeto divergente; dados ignorados.';
      return;
    }
    if (d.projectId) pinnedProject = d.projectId;
    activeSurface = d.surface ?? activeSurface;
    statusError.textContent = '';
    statusConnection.textContent = 'Conectado · somente leitura';
    statusProject.textContent = pinnedProject ? `Projeto vinculado: ${pinnedProject}` : 'Aguardando projeto vinculado';

    const f = d.foundation ?? {};
    const inv = d.investigation ?? {};
    stageText.textContent = `${STAGES_PT[d.stage ?? 'not_started'] ?? d.stage ?? 'Sem dados'}${f.eligibleForApproval && !f.readyToMaterialize ? ' · aguardando decisão humana' : ''}`;
    if (f.requiresV5Recomposition) stageText.textContent = 'Proposta anterior preservada · nova Fundação V5/V5.5 recomendada';

    metricsGrid.replaceChildren(
      makeCard('Arquivos investigados', String(inv.files ?? 'n/d')),
      makeCard('Leitura', inv.bytes == null ? 'n/d' : `${(inv.bytes / 1048576).toFixed(2)} MiB`),
      makeCard('Revisões', `${f.reviewed ?? 'n/d'} / ${f.required ?? 'n/d'}`),
      makeCard('Com lacunas', String(f.limited ?? 0)),
      makeCard('Bloqueios', String(f.blocking ?? 0)),
      makeCard('Proposta', String(d.proposalVersion ?? 'n/d'))
    );

    agentsGrid.replaceChildren(...((d.agents?.length ? d.agents : [{ id: 'empty', title: 'Nenhuma entidade instalada', role: '—' }]).map(a => makeCard(a.title ?? a.id ?? 'Agente', [a.role, a.availability].filter(Boolean).join(' · ')))));
    proposedGrid.replaceChildren(...((d.proposed?.length ? d.proposed : [{ id: 'empty', title: 'Nenhum especialista proposto', objective: 'Execute /magicarchive-foundation' }]).map(s => makeCard(s.title ?? s.id ?? 'Especialista', [s.role, s.objective, ...(s.paths ?? [])].filter(Boolean).join(' · ')))));

    const findings = f.findings ?? [];
    qualityFindings.replaceChildren(
      makeCard('Proposta', f.proposalHash ?? 'n/d'),
      makeCard('Decisão humana', f.humanDecision ?? 'não registrada'),
      ...(f.semanticPending ?? []).map(id => makeCard(id, 'Revisão semântica pendente')),
      ...findings.map(x => makeCard(x.code ?? 'Finding', [x.classification, x.entityId, x.message].filter(Boolean).join(' · ')))
    );

    localDashboardUrl = null;
    btnDashboard.hidden = true;
    if (d.localDashboard?.url && /^http:\/\/127\.0\.0\.1:[0-9]{4,5}\/$/.test(d.localDashboard.url)) {
      localDashboardUrl = d.localDashboard.url;
      btnDashboard.hidden = false;
      dashboardHelp.textContent = `Dashboard administrativo local: ${d.localDashboard.url} (nenhum token exposto).`;
    }

    // Room body
    roomItems.replaceChildren();
    if (activeSurface === 'open_arcane_library') {
      roomTitle.textContent = 'Mapa da Biblioteca';
      const w = d.world;
      if (!w?.available) {
        roomStatus.textContent = 'Geometria indisponível. Verifique /magicarchive-status.';
      } else if (!w.exists || !w.tiles?.length) {
        roomStatus.textContent = 'Nenhum layout persistido ainda; conduza a Fundação para expandir as salas.';
      } else {
        drawMap(w);
        const choices = [...(w.rooms ?? []), ...(w.avatars ?? []), ...(w.objects ?? [])];
        mapSelect.replaceChildren(...choices.map((o, idx) => makeEl('option', {
          text: `${String((o as Record<string, unknown>).title ?? (o as Record<string, unknown>).label ?? (o as Record<string, unknown>).id ?? 'Item')}`,
          attrs: { value: String(idx) }
        })));
        mapSelection.hidden = !choices.length;
        btnMapInspect.onclick = () => {
          const itemObj = choices[Number(mapSelect.value)] as Record<string, unknown> | undefined;
          roomStatus.textContent = itemObj ? describeWorldObject(itemObj) : 'Nenhum item selecionado.';
        };
        roomItems.replaceChildren(
          ...(w.rooms ?? []).map(r => makeCard(r.title ?? r.id ?? 'Sala', `Sala registrada · revisão ${w.revision ?? 'n/d'}`)),
          ...(w.avatars ?? []).map(a => makeCard(a.label ?? a.agentId ?? 'Mago', describeWorldObject(a as unknown as Record<string, unknown>)))
        );
        roomStatus.textContent = `Mapa renderizado · ${atlasData.pages.length ? 'atlas pixel-art embutido' : 'fallback vetorial'} · câmera ${Math.round(mapZoom * 100)}%.`;
      }
    } else {
      const meta: Record<string, [string, { available?: boolean; items?: Array<Record<string, unknown>> } | undefined]> = {
        open_arcane_foundation: ['Fundação', undefined],
        open_arcane_missions: ['Missões & Conselho', d.missions as { available?: boolean; items?: Array<Record<string, unknown>> }],
        open_arcane_academy: ['Academia & Genealogia', d.curation as { available?: boolean; items?: Array<Record<string, unknown>> }],
        open_arcane_forge: ['Forja Arcana', d.tools as { available?: boolean; items?: Array<Record<string, unknown>> }]
      };
      const [title, bag] = meta[activeSurface] ?? ['Sala', undefined];
      roomTitle.textContent = title;
      if (bag && !bag.available) {
        roomStatus.textContent = 'Consulta indisponível no momento; tente Atualizar.';
      } else if (bag?.items) {
        roomItems.replaceChildren(...bag.items.map(r => {
          const card = makeCard(String(r.title ?? r.id ?? 'Registro'), String(r.state ?? 'ativo'));
          if (activeSurface === 'open_arcane_missions' && typeof r.id === 'string' && r.id) {
            const btn = makeEl('button', { text: 'Inspecionar missão' });
            btn.addEventListener('click', () => { void openSurface('open_arcane_missions', String(r.id)); });
            card.append(btn);
          }
          return card;
        }));
        roomStatus.textContent = `${bag.items.length} registro(s) nesta sala.`;
      } else {
        roomStatus.textContent = 'Use a lista de artefatos e seções no painel lateral para inspeção detalhada.';
      }
      if (activeSurface === 'open_arcane_missions' && d.selectedMission?.available) {
        const sm = d.selectedMission;
        const criteriaLines = (sm.tasks ?? []).flatMap(t => (t.criteria ?? []).map(c => c.description ?? c.id)).filter(Boolean);
        roomItems.append(makeCard('Missão selecionada', `${sm.title ?? ''} · ${sm.state ?? 'ativa'} · plano v${sm.planVersion ?? 1}${criteriaLines.length ? ' · ' + criteriaLines.join(' | ') : ''}`));
        for (const cr of criteriaLines) {
          roomItems.append(makeCard(String(cr), 'Critério fixo do plano'));
        }
        for (const q of sm.questions?.items ?? []) {
          roomItems.append(makeCard(`Conselho · ${q.title ?? q.id}`, String(q.state ?? 'aberta')));
        }
      }
      if (d.genealogy?.nodes?.length) {
        roomItems.append(makeCard('Genealogia', `${d.genealogy.nodes.length} versões · ${d.genealogy.edgeCount ?? 0} relações`));
      }
      if (d.council?.items?.length) {
        for (const q of d.council.items) roomItems.append(makeCard(`Conselho · ${q.title ?? q.id}`, String(q.state ?? 'aberta')));
      }
    }
  }

  async function openSurface(targetSurface: PortalSurface, missionId: string | null = null) {
    activeSurface = targetSurface;
    selectedMissionId = targetSurface === 'open_arcane_missions' ? missionId : null;
    if (transport.state === 'booting' || transport.state === 'degraded' || !pinnedProject) {
      roomTitle.textContent = ROOM_SURFACES.find(r => r.surface === targetSurface)?.label ?? 'Biblioteca';
      roomStatus.textContent = `Aba selecionada (${roomTitle.textContent}); aguardando vínculo com projeto no host MCP.`;
      return;
    }
    const epoch = ++viewEpoch;
    try {
      const res = await transport.callTool(targetSurface, {
        expectedProjectId: pinnedProject,
        ...(selectedMissionId ? { missionId: selectedMissionId } : {})
      });
      if (epoch === viewEpoch) renderResult(res);
    } catch (err) {
      if (epoch === viewEpoch) statusError.textContent = err instanceof Error ? err.message : 'Falha ao atualizar sala.';
    }
  }

  async function loadPreviewList() {
    if (!pinnedProject) {
      artifactStatus.textContent = 'Vincule um projeto primeiro (/magicarchive) para listar o preview.';
      return;
    }
    const epoch = ++artifactEpoch;
    artifactSelect.replaceChildren();
    try {
      const res = toolValue(await transport.callTool('get_foundation_preview', { expectedProjectId: pinnedProject }));
      if (epoch !== artifactEpoch) return;
      const proposalHash = String(res.proposalHash ?? '');
      const previewHash = String(res.previewHash ?? '');
      const paths = (Array.isArray(res.files) ? res.files : []).slice(0, 500).map((x: { relativePath?: string }) => String(x.relativePath ?? '')).filter(Boolean);
      previewData = { proposalHash, previewHash, paths };
      for (const p of paths) artifactSelect.append(makeEl('option', { text: p, attrs: { value: p } }));
      artifactStatus.textContent = `${paths.length} artefato(s) disponível(is).`;
    } catch {
      if (epoch === artifactEpoch) artifactStatus.textContent = 'Preview indisponível; gere proposta da Fundação primeiro.';
    }
  }

  async function readArtifactPage(offset = 0) {
    if (!pinnedProject || !previewData) {
      artifactStatus.textContent = 'Carregue a lista de artefatos antes de ler.';
      return;
    }
    const path = artifactSelect.value;
    if (!path) return;
    const epoch = ++artifactEpoch;
    try {
      const v = toolValue(await transport.callTool('read_foundation_preview_artifact', {
        expectedProjectId: pinnedProject,
        path,
        expectedProposalHash: previewData.proposalHash,
        expectedPreviewHash: previewData.previewHash,
        offset,
        limit: 8000
      }));
      if (epoch !== artifactEpoch) return;
      const content = String(v.content ?? '');
      artifactPage = { nextOffset: (v.nextOffset as number | null) ?? null, content };
      artifactBody.textContent = content;
      artifactStatus.textContent = `Bytes ${offset}–${offset + content.length} de ${String(v.totalCharacters ?? '?')}`;
    } catch {
      if (epoch === artifactEpoch) artifactStatus.textContent = 'Falha ao paginar artefato.';
    }
  }

  async function loadPaginatedSection(delta = 0) {
    activeSectionName = sectionSelect.value || 'specialists';
    sectionCursor = Math.max(0, sectionCursor + delta);
    if (!pinnedProject) {
      sectionItems.replaceChildren(makeCard(activeSectionName, 'Aguardando vínculo de projeto para paginar.'));
      return;
    }
    try {
      const v = toolValue(await transport.callTool('portal_get_room_data', {
        expectedProjectId: pinnedProject,
        room: 'foundation',
        section: activeSectionName,
        cursor: sectionCursor,
        limit: 10
      }));
      const items = (v.items as Array<Record<string, unknown>>) ?? [];
      sectionItems.replaceChildren(...(items.length
        ? items.map(it => makeCard(String(it.title ?? it.id ?? it.entityId ?? 'Item'), String(it.summary ?? it.status ?? it.objective ?? '')))
        : [makeCard(activeSectionName, 'Nenhum item nesta página.')]));
    } catch (err) {
      sectionItems.replaceChildren(makeCard('Erro de paginação', err instanceof Error ? err.message : 'Indisponível'));
    }
  }

  // Bind every visible control to a real working handler (zero inert controls)
  for (const [s, btn] of roomButtons.entries()) {
    btn.addEventListener('click', () => { void openSurface(s); });
  }
  btnRefresh.addEventListener('click', () => { void openSurface(activeSurface, selectedMissionId); });
  btnTheme.addEventListener('click', () => { arcaneThemeEnabled = !arcaneThemeEnabled; updateTheme(); });
  btnDrawer.addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    drawer.hidden = !drawerOpen;
    btnDrawer.textContent = drawerOpen ? 'Painel: Aberto' : 'Painel: Oculto';
  });
  btnConsent.addEventListener('click', async () => {
    if (!pinnedProject) {
      statusConnection.textContent = 'Para conceder consentimento inicial, execute /magicarchive ou MagicArchive-Setup.exe --consent.';
      return;
    }
    try {
      await transport.callTool('portal_request_local_consent', {
        expectedProjectId: pinnedProject,
        action: 'approve_foundation'
      });
      statusConnection.textContent = 'Solicitação registrada. Confirme localmente no MagicArchive-Setup.exe --consent.';
    } catch {
      statusConnection.textContent = 'Solicitação indisponível; confirme localmente via Setup ou painel.';
    }
  });
  btnDashboard.addEventListener('click', async () => {
    if (!localDashboardUrl) {
      statusDashboard.textContent = 'URL loopback local indisponível nesta sessão.';
      return;
    }
    try {
      await transport.openLink(localDashboardUrl);
      statusDashboard.textContent = 'Solicitação enviada · dashboard local aberto em janela autenticada.';
    } catch {
      statusDashboard.textContent = 'Use Start-MagicArchive-Pilot.cmd para abrir o dashboard local.';
    }
  });

  btnZoomIn.addEventListener('click', () => {
    mapZoom = Math.min(4, mapZoom + 0.5);
    if (currentCamera && currentLayout) {
      currentCamera = zoomAtScreenPoint(currentCamera, canvas.width / 2, canvas.height / 2, canvas.width, canvas.height, 1.25, 0.25, 4, currentLayout);
    }
    updateZoomLabel();
  });
  btnZoomOut.addEventListener('click', () => {
    mapZoom = Math.max(0.5, mapZoom - 0.5);
    if (currentCamera && currentLayout) {
      currentCamera = zoomAtScreenPoint(currentCamera, canvas.width / 2, canvas.height / 2, canvas.width, canvas.height, 0.8, 0.25, 4, currentLayout);
    }
    updateZoomLabel();
  });
  btnZoomReset.addEventListener('click', () => {
    mapZoom = 1;
    if (currentLayout) currentCamera = createInitialCamera(currentLayout, canvas.width, canvas.height);
    updateZoomLabel();
  });
  const stepPan = (dx: number, dy: number) => {
    mapScroll.scrollBy({ left: dx, top: dy, behavior: 'auto' });
    if (currentCamera && currentLayout) {
      currentCamera = panCameraByScreenDelta(currentCamera, dx, dy, currentLayout);
    }
    roomStatus.textContent = `Câmera movida · LOD ${currentCamera ? getSemanticLod(currentCamera.zoom) : 'mid'}.`;
  };
  btnPanLeft.addEventListener('click', () => stepPan(-64, 0));
  btnPanRight.addEventListener('click', () => stepPan(64, 0));
  btnPanUp.addEventListener('click', () => stepPan(0, -64));
  btnPanDown.addEventListener('click', () => stepPan(0, 64));

  btnLoadPreview.addEventListener('click', () => { void loadPreviewList(); });
  btnReadArtifact.addEventListener('click', () => { void readArtifactPage(0); });
  btnArtifactStart.addEventListener('click', () => { void readArtifactPage(0); });
  btnArtifactNext.addEventListener('click', () => { void readArtifactPage(artifactPage?.nextOffset ?? 0); });
  btnLoadSection.addEventListener('click', () => { sectionCursor = 0; void loadPaginatedSection(0); });
  btnPrevSection.addEventListener('click', () => { void loadPaginatedSection(-10); });
  btnNextSection.addEventListener('click', () => { void loadPaginatedSection(10); });

  const unsubNotif = transport.onNotification((method, params) => {
    if (method === 'ui/notifications/tool-result') renderResult(params);
    if (method === 'ui/notifications/tool-cancelled') statusError.textContent = 'Consulta cancelada pelo host.';
  });

  if (!reducedMotion && typeof requestAnimationFrame !== 'undefined') {
    const loop = () => {
      if (currentWorld && activeSurface === 'open_arcane_library') {
        renderWorldCanvasFrame(currentWorld, false);
      }
      animFrameId = requestAnimationFrame(loop);
    };
    animFrameId = requestAnimationFrame(loop);
  }

  updateTheme();
  updateZoomLabel();

  transport.initialize().then(({ variables }) => {
    if (variables?.gold) root.style.setProperty('--gold', variables.gold);
    if (variables?.bg) root.style.setProperty('--bg', variables.bg);
    if (variables?.panel) root.style.setProperty('--panel', variables.panel);
    if (variables?.ink) root.style.setProperty('--ink', variables.ink);
    statusConnection.textContent = 'Host MCP Apps conectado · aguardando dados do projeto.';
    if (pinnedProject && transport.mode === 'local_http') {
      void openSurface(activeSurface);
    }
  }).catch(() => {
    statusConnection.textContent = 'Modo desconectado (sem host MCP ativo) · botões responsivos com orientação local.';
  });

  return {
    drawMap,
    renderResult,
    openSurface,
    destroy() {
      unsubNotif();
      if (animFrameId !== null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(animFrameId);
      transport.dispose();
    }
  };
}

// Re-export screenToWorld to keep world coordinate helper active in bundle
export { screenToWorld };
