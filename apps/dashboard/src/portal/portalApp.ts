import { createInitialCamera, clampCameraToLayout, screenToWorld, zoomAtScreenPoint, panCameraByScreenDelta, getSemanticLod } from '../world/camera.ts';
import { hitTestWorld } from '../world/hitTest.ts';
import type { CameraState, WorldLayout, AgentAvatar } from '../world/model.ts';
import { McpAppTransport, type PortalSessionState, type PortalTransport } from '../transport/index.ts';
import {mountTaskAuthorityCard,type IntentSummary} from './human-intent.ts';

export type PortalSurface =
  | 'open_arcane_desk'
  | 'open_arcane_library'
  | 'open_arcane_foundation'
  | 'open_arcane_missions'
  | 'open_arcane_academy'
  | 'open_arcane_forge';

export type PortalUiState =
  | 'connection_interrupted'
  | 'no_project'
  | 'unregistered'
  | 'awaiting_local_consent'
  | 'project_active_not_started'
  | 'foundation_in_progress'
  | 'library_ready';

export interface ActivationSummaryPayload {
  status?: 'unlinked' | 'unregistered' | 'awaiting_local_consent' | 'consented_active' | 'expired' | 'revoked' | string;
  projectId?: string | null;
  rootPath?: string | null;
  consentExpiresAt?: string | null;
  consentGrantedAt?: string | null;
  configPresent?: boolean;
  setupUiAvailable?: boolean;
  coreOnline?: boolean|null;
  issue?: string;
  coreError?: string | null;
  localDashboardUrl?: string | null;
  resumeHint?: string | null;
  legacyDetected?: {
    colmeiaPresent?: boolean;
    magicArchiveV4V5Present?: boolean;
    workspaceMcpPresent?: boolean;
    existingSkillsCount?: number;
  } | null;
}

export interface PortalPayload {
  missingSources?:string[];
  scope?: string;
  projectId?: string | null;
  surface?: PortalSurface;
  presentation?:'inline';
  focusedTaskId?:string;
  stage?: string;
  proposalVersion?: number | null;
  activation?: ActivationSummaryPayload;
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
  selectedMission?: { available?: boolean; id?: string; title?: string; state?: string; planVersion?: number; planHash?: string; baselineChanged?: boolean; tasks?: Array<{ id: string; title?: string; intent?:IntentSummary|null; criteria?: Array<{ id: string; description?: string }> }>; results?: { available?: boolean; truncated?: boolean; items?: Array<{ taskId: string; criterionId: string; planVersion: number; accepted?: boolean }> }; questions?: { available?: boolean; items?: Array<{ id: string; title?: string; state?: string; stale?: boolean; expired?: boolean; options?: Array<{ label: string }> }> } };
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

const UI_STATE_LABELS: Record<PortalUiState, string> = {
  connection_interrupted: 'Aguardando conexão',
  no_project: 'Sem projeto vinculado',
  unregistered: 'Projeto não ativado',
  awaiting_local_consent: 'Aguardando consentimento local',
  project_active_not_started: 'Projeto ativo · Fundação pendente',
  foundation_in_progress: 'Fundação em andamento',
  library_ready: 'Biblioteca pronta'
};

export function derivePortalUiState(payload: PortalPayload | null, pinnedProject: string | null): PortalUiState {
  const act = payload?.activation?.status;
  if (!payload && !pinnedProject) return 'no_project';
  if (act === 'unlinked') return 'no_project';
  if (act === 'unregistered' || act === 'expired' || act === 'revoked') return 'unregistered';
  if (act === 'awaiting_local_consent') return 'awaiting_local_consent';
  if (!payload?.projectId && !pinnedProject) return 'no_project';
  if(payload?.activation?.issue || payload?.activation?.coreOnline===false)return 'connection_interrupted';
  const stage = payload?.stage ?? 'not_started';
  if (stage === 'completed') return 'library_ready';
  const hasWorld = Boolean(payload?.world?.exists && payload?.world?.tiles?.length);
  const hasProposal = payload?.proposalVersion != null || Boolean(payload?.proposed?.length);
  if (stage === 'not_started' && !hasWorld && !hasProposal) {
    return 'project_active_not_started';
  }
  return 'foundation_in_progress';
}

function toolValue(result: unknown): Record<string, unknown> {
  const r = result as { isError?: boolean; structuredContent?: Record<string, unknown>; content?: Array<{ type?: string; text?: string }> };
  if (r?.isError) {
    const errTxt = r?.content?.find(x => typeof x.text === 'string')?.text;
    throw new Error(errTxt || 'Consulta recusada pelo Core');
  }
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

function makeCard(title: string, detail: string, className = 'mage'): HTMLDivElement {
  const card = makeEl('div', { className });
  const heading = makeEl('strong', { text: title || 'Não informado' });
  const body = makeEl('p', { className: 'muted', text: detail || 'Não informado' });
  card.append(heading, body);
  return card;
}

function makeMetricCard(label: string, value: string): HTMLDivElement {
  const card = makeEl('div', { className: 'metric-card' });
  const k = makeEl('span', { className: 'metric-label', text: label });
  const v = makeEl('strong', { className: 'metric-value', text: value });
  card.append(k, v);
  return card;
}

export function mountNativeArcanePortal(
  container: HTMLElement,
  options: { transport?: PortalTransport; embeddedAtlas?: EmbeddedAtlas; projectId?: string; onContext?:(data:PortalPayload|null,state:PortalUiState,external:boolean)=>void; onTheme?:(variables:Record<string,string>)=>void; initialSurface?:PortalSurface } = {}
) {
  const transport = options.transport ?? new McpAppTransport();
  let pinnedProject: string | null = options.projectId && /^project-[a-f0-9]{16}$/.test(options.projectId) ? options.projectId : null;
  let knownWorkspaceRoot: string | null = null;
  let lastPayload: PortalPayload | null = null;
  let uiState: PortalUiState = derivePortalUiState(null, pinnedProject);
  let activeSurface: PortalSurface = options.initialSurface??'open_arcane_library';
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
  let pollTimerId: ReturnType<typeof setTimeout> | null = null;
  let pollAttempts = 0;
  let consentLaunchedUi = false;
  let setupUiAvailable = false;
  let receivedAnyResult = false;
  let destroyed = false;
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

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
      if (currentWorld?.tiles?.length) drawMap(currentWorld);
    };
    img.src = p.src;
    atlasImages.set(p.page, img);
  }

  // Construct DOM purely with createElement + textContent (sem HTML arbitrário)
  container.replaceChildren();
  const root = makeEl('div', { id: 'ma-portal-root', className: 'ma-portal', attrs: { 'data-theme': 'arcane', 'data-ui-state': uiState } });

  // ── Header ──
  const header = makeEl('header', { className: 'ma-header bar' });
  const titleWrap = makeEl('div', { className: 'title-cluster' });
  const h1 = makeEl('h1', { text: '✦ Biblioteca Arcana' });
  const uiStatePill = makeEl('span', { id: 'ui-state-pill', className: 'pill state-pill', text: UI_STATE_LABELS[uiState] });
  const stateBadge = makeEl('span', { id: 'session-state', className: 'pill', text: 'booting' });
  titleWrap.append(h1, uiStatePill, stateBadge);

  const actionWrap = makeEl('div', { className: 'action-cluster' });
  const btnTheme = makeEl('button', { id: 'toggle-theme', text: 'Tema: Arcano' });
  const btnDrawer = makeEl('button', { id: 'toggle-drawer', text: 'Painel: Aberto' });
  const btnConsent = makeEl('button', { id: 'request-consent', text: 'Consentimento Local' });
  const btnRefresh = makeEl('button', { id: 'refresh', text: 'Atualizar' });
  actionWrap.append(btnTheme, btnDrawer, btnConsent, btnRefresh);
  header.append(titleWrap, actionWrap);

  // ── Room Navigation Bar (hidden during onboarding) ──
  const nav = makeEl('nav', { id: 'rooms', className: 'room-tabs', attrs: { 'aria-label': 'Salas da Biblioteca' } });
  const roomButtons = new Map<PortalSurface, HTMLButtonElement>();
  for (const r of ROOM_SURFACES) {
    const b = makeEl('button', { className: 'room-tab', text: r.label, attrs: { 'data-surface': r.surface } });
    nav.append(b);
    roomButtons.set(r.surface, b);
  }

  // ── Onboarding Sanctum (only visible for no_project / unregistered / awaiting_local_consent) ──
  const onboardingStage = makeEl('section', { id: 'onboarding-stage', className: 'panel onboarding-stage' });
  const stepper = makeEl('ol', { id: 'onboarding-stepper', className: 'stepper' });
  const stepBind = makeEl('li', { id: 'step-bind', className: 'step-item', text: '1. Vincular projeto' });
  const stepConsent = makeEl('li', { id: 'step-consent', className: 'step-item', text: '2. Consentimento local' });
  const stepReady = makeEl('li', { id: 'step-ready', className: 'step-item', text: '3. Biblioteca ativa' });
  stepper.append(stepBind, stepConsent, stepReady);

  const onboardingTitle = makeEl('h2', { id: 'onboarding-title', text: 'Vincule um projeto para abrir a Biblioteca Arcana' });
  const onboardingDesc = makeEl('p', {
    id: 'onboarding-desc',
    className: 'onboarding-lead',
    text: 'Cada projeto possui isolamento criptográfico próprio. Informe a pasta raiz do projeto ou execute /magicarchive no chat do Antigravity.'
  });
  const onboardingMeta = makeEl('div', { id: 'onboarding-meta', className: 'grid onboarding-meta' });

  const bindForm = makeEl('form', { id: 'workspace-bind-form', className: 'bind-form' });
  const bindLabel = makeEl('label', { id: 'workspace-root-label', text: 'Pasta raiz do projeto (workspace)', attrs: { for: 'workspace-root-input' } });
  const bindRow = makeEl('div', { className: 'bind-row' });
  const workspaceInput = makeEl('input', {
    id: 'workspace-root-input',
    attrs: { type: 'text', placeholder: 'Ex.: C:\\Projetos\\MeuProjeto', 'aria-label': 'Pasta raiz do projeto' }
  });
  const btnBindWorkspace = makeEl('button', {
    id: 'bind-workspace-btn',
    className: 'btn-primary',
    text: 'Identificar Projeto',
    attrs: { type: 'submit' }
  });
  bindRow.append(workspaceInput, btnBindWorkspace);
  const bindTip = makeEl('p', {
    id: 'bind-workspace-tip',
    className: 'muted',
    text: 'Dica: no chat do Antigravity você também pode digitar /magicarchive para preencher o vínculo automaticamente.'
  });
  bindForm.append(bindLabel, bindRow, bindTip);

  const onboardingActions = makeEl('div', { id: 'onboarding-actions', className: 'onboarding-actions' });
  const btnRequestOnboardingConsent = makeEl('button', {
    id: 'onboarding-consent-btn',
    className: 'btn-primary',
    text: 'Solicitar e Abrir Consentimento Local'
  });
  const btnVerifyConsent = makeEl('button', {
    id: 'onboarding-verify-btn',
    className: 'btn-primary',
    text: 'Verificar Autorização'
  });
  const btnReopenConsent = makeEl('button', {
    id: 'onboarding-reopen-consent-btn',
    text: 'Reabrir Janela de Consentimento'
  });
  const btnOnboardingDashboard = makeEl('button', {
    id: 'onboarding-open-dash-btn',
    text: 'Abrir Dashboard Local'
  });
  const btnSwitchWorkspace = makeEl('button', {
    id: 'onboarding-switch-btn',
    text: 'Trocar pasta'
  });
  onboardingActions.append(
    btnRequestOnboardingConsent,
    btnVerifyConsent,
    btnReopenConsent,
    btnOnboardingDashboard,
    btnSwitchWorkspace
  );

  const onboardingStatus = makeEl('p', { id: 'onboarding-status', className: 'muted', text: '', attrs: { role: 'status' } });
  const onboardingError = makeEl('p', { id: 'onboarding-error', className: 'alert-text', text: '', attrs: { role: 'alert' } });
  onboardingStage.append(stepper, onboardingTitle, onboardingDesc, onboardingMeta, bindForm, onboardingActions, onboardingStatus, onboardingError);

  // ── Operational Status Strip ──
  const statusBar = makeEl('div', { id: 'status-bar', className: 'panel status-strip' });
  const statusTopRow = makeEl('div', { className: 'bar' });
  const statusConnection = makeEl('p', { id: 'connection', text: 'Inicializando conexão MCP Apps...', attrs: { role: 'status' } });
  const statusProject = makeEl('p', { id: 'project', className: 'muted', text: 'Nenhum projeto vinculado ainda.' });
  statusTopRow.append(statusConnection, statusProject);
  const contextBanner = makeEl('p', { id: 'context-banner', className: 'context-banner', text: '' });
  const statusError = makeEl('p', { id: 'error', className: 'alert-text', text: '', attrs: { role: 'alert' } });
  const dashRow = makeEl('div', { className: 'bar' });
  const btnDashboard = makeEl('button', { id: 'open-dashboard', text: 'Abrir dashboard local' });
  btnDashboard.hidden = true;
  const statusDashboard = makeEl('span', { id: 'dashboard-status', className: 'muted', attrs: { role: 'status' } });
  dashRow.append(btnDashboard, statusDashboard);
  const dashboardHelp = makeEl('p', { id: 'dashboard-help', className: 'muted', text: 'Operações humanas e aprovações permanecem locais e nunca expõem tokens nesta interface.' });
  statusBar.append(statusTopRow, contextBanner, statusError, dashRow, dashboardHelp);

  // ── Operational Workspace Grid ──
  const workspace = makeEl('div', { id: 'workspace-grid', className: 'workspace-grid' });

  // Main map / room viewport
  const roomPanel = makeEl('section', { id: 'room-panel', className: 'panel room-panel' });
  const roomHeader = makeEl('div', { className: 'room-header' });
  const roomTitle = makeEl('h2', { id: 'room-title', text: 'Mapa da Biblioteca' });
  const roomStatus = makeEl('p', { id: 'room-status', className: 'muted', text: 'Aguardando layout persistido ou seleção de sala.' });
  roomHeader.append(roomTitle, roomStatus);

  const mapStage = makeEl('div', { id: 'map-stage', className: 'map-stage' });
  const mapControls = makeEl('div', { id: 'map-controls', className: 'bar map-toolbar' });
  const zoomGroup = makeEl('div', { className: 'tool-group' });
  const btnZoomOut = makeEl('button', { id: 'zoom-out', text: '−', attrs: { 'aria-label': 'Reduzir mapa' } });
  const zoomLabel = makeEl('span', { id: 'zoom-level', className: 'pill', text: '100%', attrs: { role: 'status' } });
  const btnZoomIn = makeEl('button', { id: 'zoom-in', text: '+', attrs: { 'aria-label': 'Ampliar mapa' } });
  const btnZoomReset = makeEl('button', { id: 'zoom-reset', text: 'Ajustar mapa' });
  zoomGroup.append(btnZoomOut, zoomLabel, btnZoomIn, btnZoomReset);

  const panGroup = makeEl('div', { className: 'tool-group' });
  const btnPanLeft = makeEl('button', { id: 'pan-left', text: '←', attrs: { 'aria-label': 'Mover para esquerda' } });
  const btnPanUp = makeEl('button', { id: 'pan-up', text: '↑', attrs: { 'aria-label': 'Mover para cima' } });
  const btnPanDown = makeEl('button', { id: 'pan-down', text: '↓', attrs: { 'aria-label': 'Mover para baixo' } });
  const btnPanRight = makeEl('button', { id: 'pan-right', text: '→', attrs: { 'aria-label': 'Mover para direita' } });
  panGroup.append(btnPanLeft, btnPanUp, btnPanDown, btnPanRight);
  mapControls.append(zoomGroup, panGroup);

  const mapScroll = makeEl('div', { id: 'map-scroll', className: 'map-frame', attrs: { tabindex: '0', 'aria-label': 'Área do mapa da Biblioteca' } });
  mapScroll.style.overflow = 'auto';
  mapScroll.style.maxHeight = '520px';
  const canvas = makeEl('canvas', { id: 'map', attrs: { 'aria-label': 'Mapa procedural da Biblioteca Arcana' } });
  canvas.style.display = 'block';
  canvas.style.imageRendering = 'pixelated';
  canvas.width = 640;
  canvas.height = 360;
  mapScroll.append(canvas);

  const mapSelection = makeEl('div', { id: 'map-selection', className: 'bar map-selection' });
  const mapSelect = makeEl('select', { id: 'map-object', attrs: { 'aria-label': 'Selecionar entidade do mapa' } });
  const btnMapInspect = makeEl('button', { id: 'map-inspect', text: 'Inspecionar selecionado' });
  mapSelection.append(mapSelect, btnMapInspect);
  mapSelection.hidden = true;
  mapStage.append(mapControls, mapScroll, mapSelection);

  const roomItems = makeEl('div', { id: 'room-items', className: 'grid' });
  roomPanel.append(roomHeader, mapStage, roomItems);

  // Collapsible contextual inspector drawer
  const drawer = makeEl('aside', { id: 'inspector-drawer', className: 'panel inspector-drawer' });
  const foundationHeader = makeEl('h2', { text: 'Ritual de Fundação & Inspeção' });
  const stageText = makeEl('p', { id: 'stage', className: 'stage-summary', text: 'Sem dados recebidos' });
  const foundationHintCard = makeEl('div', { id: 'foundation-cta-card', className: 'mage cta-card' });
  foundationHintCard.append(
    makeEl('strong', { text: 'Pronta para iniciar a Fundação' }),
    makeEl('p', { className: 'muted', text: 'Execute /magicarchive-foundation no chat para mapear o projeto, avaliar arquiteturas e gerar especialistas sem alterações automáticas.' })
  );
  foundationHintCard.hidden = true;

  const metricsGrid = makeEl('div', { id: 'metrics', className: 'grid metrics-grid' });

  const sectionControls = makeEl('div', { id: 'section-controls', className: 'bar' });
  const sectionSelect = makeEl('select', { id: 'section-select', attrs: { 'aria-label': 'Seção paginada' } });
  for (const s of ['specialists', 'skills', 'dossiers', 'contracts', 'reviews', 'findings']) {
    sectionSelect.append(makeEl('option', { text: s, attrs: { value: s } }));
  }
  const btnLoadSection = makeEl('button', { id: 'load-section', text: 'Consultar seção' });
  const btnPrevSection = makeEl('button', { id: 'section-prev', text: 'Anterior' });
  const btnNextSection = makeEl('button', { id: 'section-next', text: 'Próxima' });
  sectionControls.append(sectionSelect, btnLoadSection, btnPrevSection, btnNextSection);
  const sectionItems = makeEl('div', { id: 'section-items', className: 'grid' });

  const inspectPanel = makeEl('section', { id: 'inspect-panel', className: 'panel subpanel' });
  const inspectHeading = makeEl('h2', { text: 'Inspeção de artefatos propostos' });
  const previewToolbar = makeEl('div', { className: 'bar' });
  const btnLoadPreview = makeEl('button', { id: 'load-preview', text: 'Carregar lista de artefatos' });
  const artifactSelect = makeEl('select', { id: 'artifact-select', attrs: { 'aria-label': 'Artefato proposto' } });
  const btnReadArtifact = makeEl('button', { id: 'read-artifact', text: 'Ler' });
  previewToolbar.append(btnLoadPreview, artifactSelect, btnReadArtifact);
  const artifactStatus = makeEl('p', { id: 'artifact-status', className: 'muted', attrs: { role: 'status' } });
  const artifactBody = makeEl('pre', { id: 'artifact-body' });
  artifactBody.style.whiteSpace = 'pre-wrap';
  artifactBody.style.maxHeight = '280px';
  artifactBody.style.overflow = 'auto';
  const artifactPager = makeEl('div', { className: 'bar' });
  const btnArtifactStart = makeEl('button', { id: 'artifact-start', text: 'Início' });
  const btnArtifactNext = makeEl('button', { id: 'artifact-next', text: 'Próxima página' });
  artifactPager.append(btnArtifactStart, btnArtifactNext);
  const qualityFindings = makeEl('div', { id: 'quality-findings', className: 'grid' });
  inspectPanel.append(
    inspectHeading,
    previewToolbar,
    artifactStatus,
    artifactBody,
    artifactPager,
    qualityFindings
  );

  const agentsHeading = makeEl('h2', { id: 'agents-heading', text: 'Guilda instalada' });
  const agentsGrid = makeEl('div', { id: 'agents', className: 'grid' });
  const proposedHeading = makeEl('h2', { id: 'proposed-heading', text: 'Especialistas propostos' });
  const proposedGrid = makeEl('div', { id: 'proposed', className: 'grid' });

  drawer.append(
    foundationHeader,
    stageText,
    foundationHintCard,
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
  root.append(header, nav, onboardingStage, statusBar, workspace);
  container.append(root);

  function setDisabled(btn: HTMLButtonElement, disabled: boolean) {
    btn.disabled = disabled;
    if (disabled) btn.setAttribute('aria-disabled', 'true');
    else btn.setAttribute('aria-disabled', 'false');
  }

  function setSessionStateBadge(state: PortalSessionState, detail?: string) {
    stateBadge.textContent = detail ? `${state} · ${detail}` : state;
  }

  const unsubState=transport.onStateChange((state, detail) => setSessionStateBadge(state, detail));

  function updateTheme() {
    root.setAttribute('data-theme', arcaneThemeEnabled ? 'arcane' : 'host');
    btnTheme.textContent = arcaneThemeEnabled ? 'Tema: Arcano' : 'Tema: Padrão do Host';
    if (!currentWorld?.tiles?.length && uiState === 'project_active_not_started') {
      drawEmptyBlueprintCanvas();
    }
  }

  function updateZoomLabel() {
    zoomLabel.textContent = `${Math.round(mapZoom * 100)}%`;
    canvas.style.width = `${Math.round(mapZoom * 100)}%`;
  }

  function updateRoomTabsActive() {
    for (const [surface, btn] of roomButtons.entries()) {
      const isActive = surface === activeSurface;
      btn.className = isActive ? 'room-tab is-active' : 'room-tab';
      if (isActive) btn.setAttribute('aria-current', 'page');
      else btn.setAttribute('aria-current', 'false');
    }
  }

  function updateMapControlAvailability(enabled: boolean) {
    setDisabled(btnZoomOut, !enabled);
    setDisabled(btnZoomIn, !enabled);
    setDisabled(btnZoomReset, !enabled);
    setDisabled(btnPanLeft, !enabled);
    setDisabled(btnPanUp, !enabled);
    setDisabled(btnPanDown, !enabled);
    setDisabled(btnPanRight, !enabled);
    mapControls.className = enabled ? 'bar map-toolbar' : 'bar map-toolbar is-muted';
  }

  function updatePagerAvailability() {
    setDisabled(btnPrevSection, sectionCursor <= 0);
    const hasArtifact = Boolean(previewData?.paths?.length && artifactSelect.value);
    setDisabled(btnReadArtifact, !hasArtifact);
    setDisabled(btnArtifactStart, !artifactPage);
    setDisabled(btnArtifactNext, !artifactPage || artifactPage.nextOffset == null);
  }

  function stopConsentPolling() {
    if (pollTimerId !== null) {
      clearTimeout(pollTimerId);
      pollTimerId = null;
    }
    pollAttempts = 0;
  }

  function startConsentPolling() {
    stopConsentPolling();
    if (destroyed || uiState !== 'awaiting_local_consent') return;
    if (!knownWorkspaceRoot && !pinnedProject) return;

    const scheduleNext = () => {
      if (destroyed || uiState !== 'awaiting_local_consent' || pollAttempts >= 48) return;
      pollTimerId = setTimeout(async () => {
        if (destroyed || uiState !== 'awaiting_local_consent') return;
        pollAttempts += 1;
        try {
          const res = await transport.callTool('portal_check_activation', {
            ...(knownWorkspaceRoot ? { workspaceRoot: knownWorkspaceRoot } : {}),
            ...(pinnedProject ? { expectedProjectId: pinnedProject } : {})
          });
          const data = toolValue(res) as PortalPayload;
          if (data.activation?.status === 'consented_active' || (data.projectId && !data.activation)) {
            stopConsentPolling();
            renderResult(data);
            return;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg) {
            onboardingStatus.textContent = `Aguardando verificação (${msg}). Se já confirmou no Windows, clique em "Verificar Autorização".`;
          }
        }
        scheduleNext();
      }, 2500);
    };
    scheduleNext();
  }

  /**
   * Stylized procedural empty-state blueprint painted safely using canvas 2D primitives
   * (compatible with both real browser Canvas2D and mock test canvas harnesses).
   */
  function drawEmptyBlueprintCanvas() {
    canvas.hidden = false;
    if (canvas.width !== 640) canvas.width = 640;
    if (canvas.height !== 360) canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isHost = !arcaneThemeEnabled;
    ctx.fillStyle = isHost ? '#1b1d24' : '#121024';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle stone grid
    ctx.strokeStyle = isHost ? '#2b3040' : '#262145';
    ctx.lineWidth = 1;
    for (let x = 24; x < canvas.width; x += 32) {
      ctx.strokeRect(x, 16, 28, canvas.height - 32);
    }
    for (let y = 24; y < canvas.height; y += 32) {
      ctx.strokeRect(24, y, canvas.width - 48, 28);
    }

    // Three blueprint chamber outlines (Council, Ateliers, Archive)
    ctx.strokeStyle = isHost ? '#6b8fd4' : '#b78d4a';
    ctx.lineWidth = 2;
    ctx.strokeRect(56, 68, 150, 120);
    ctx.strokeRect(244, 52, 152, 152);
    ctx.strokeRect(434, 68, 150, 120);

    // Connecting corridors
    ctx.fillStyle = isHost ? '#2c374f' : '#2e254d';
    ctx.fillRect(206, 118, 38, 24);
    ctx.fillRect(396, 118, 38, 24);

    // Arcane center emblem using guarded arc/fillText methods
    if (typeof ctx.beginPath === 'function' && typeof ctx.arc === 'function') {
      ctx.beginPath();
      ctx.arc(320, 128, 38, 0, Math.PI * 2);
      ctx.strokeStyle = isHost ? '#8fb4ff' : '#e0b96e';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(320, 128, 22, 0, Math.PI * 2);
      ctx.strokeStyle = isHost ? '#536d9e' : '#8a6b3e';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    if (typeof ctx.fillText === 'function') {
      ctx.fillStyle = isHost ? '#e5e7eb' : '#f4e7ce';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('Planta Baixa Arcana · Aguardando Fundação', 320, 248);

      ctx.fillStyle = isHost ? '#9ca3af' : '#b9aec6';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('Execute /magicarchive-foundation para erguer as salas e posicionar a Guilda.', 320, 274);

      ctx.fillStyle = isHost ? '#8fb4ff' : '#d4af6e';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText('Conselho', 131, 132);
      ctx.fillText('Sanctum', 320, 132);
      ctx.fillText('Arquivo', 509, 132);
    }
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
    ctx.fillStyle = arcaneThemeEnabled ? '#121020' : '#181a21';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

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

  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).drawMap = drawMap;
  }

  function describeWorldObject(o: Record<string, unknown>): string {
    if (o.kind === 'mage' || o.agentId) {
      return `${String(o.label ?? o.agentId ?? 'Mago')} · estado: ${String(o.state ?? 'desconhecido')}${o.progress != null ? ` (${String(o.progress)}%)` : ''} · ícone do posto, não comprova execução ao vivo`;
    }
    return `${String(o.label ?? o.title ?? o.id ?? 'Sala')} · elemento registrado na Biblioteca`;
  }

  function applyLayoutStateVisibility(state: PortalUiState) {
    uiState = state;
    root.setAttribute('data-ui-state', state);
    uiStatePill.textContent = UI_STATE_LABELS[state];
    uiStatePill.className = `pill state-pill state-${state}`;

    const isOnboarding = state === 'no_project' || state === 'unregistered' || state === 'awaiting_local_consent';
    onboardingStage.hidden = !isOnboarding;
    nav.hidden = isOnboarding;
    statusBar.hidden = isOnboarding;
    workspace.hidden = isOnboarding;
    btnDrawer.hidden = isOnboarding;
    btnConsent.hidden = isOnboarding||transport.mode==='local_http'||activeSurface!=='open_arcane_foundation';

    if (!isOnboarding) {
      workspace.className = drawerOpen ? 'workspace-grid' : 'workspace-grid drawer-collapsed';
      drawer.hidden = !drawerOpen;
      updateRoomTabsActive();
      const showFoundationTools = state !== 'project_active_not_started' || activeSurface === 'open_arcane_foundation';
      foundationHintCard.hidden = showFoundationTools;
      sectionControls.hidden = !showFoundationTools;
      sectionItems.hidden = !showFoundationTools;
      inspectPanel.hidden = !showFoundationTools;
    } else {
      drawer.hidden = true;
    }
  }

  function renderOnboardingView(d: PortalPayload | null) {
    const act = d?.activation;
    if (act?.rootPath) knownWorkspaceRoot = act.rootPath;
    setupUiAvailable = Boolean(act?.setupUiAvailable);
    const localUrl = act?.localDashboardUrl ?? d?.localDashboard?.url ?? null;
    localDashboardUrl = localUrl && /^http:\/\/127\.0\.0\.1:[0-9]{4,5}\/$/.test(localUrl) ? localUrl : null;

    stepBind.className = uiState === 'no_project' ? 'step-item is-active' : 'step-item is-done';
    stepConsent.className = uiState === 'awaiting_local_consent'
      ? 'step-item is-active'
      : uiState === 'unregistered'
        ? 'step-item is-current'
        : 'step-item';
    stepReady.className = 'step-item';

    const cards: HTMLDivElement[] = [];
    if (pinnedProject) cards.push(makeCard('Projeto identificado', pinnedProject));
    if (knownWorkspaceRoot) cards.push(makeCard('Workspace', knownWorkspaceRoot));
    if (act?.legacyDetected) {
      const legacyNotes: string[] = [];
      if (act.legacyDetected.colmeiaPresent) legacyNotes.push('Colmeia detectada (será preservada)');
      if (act.legacyDetected.magicArchiveV4V5Present) legacyNotes.push('MagicArchive V4/V5 detectado');
      if (act.legacyDetected.existingSkillsCount) legacyNotes.push(`${act.legacyDetected.existingSkillsCount} skill(s) existente(s)`);
      if (legacyNotes.length) cards.push(makeCard('Artefatos preserváveis', legacyNotes.join(' · ')));
    }
    onboardingMeta.replaceChildren(...cards);
    onboardingMeta.hidden = cards.length === 0;

    if (uiState === 'no_project') {
      stopConsentPolling();
      onboardingTitle.textContent = 'Vincule um projeto para abrir a Biblioteca Arcana';
      onboardingDesc.textContent = 'Cada projeto possui isolamento próprio e nunca mistura dados entre repositórios. Informe a pasta do projeto abaixo ou execute /magicarchive no chat.';
      bindForm.hidden = false;
      btnRequestOnboardingConsent.hidden = true;
      btnVerifyConsent.hidden = true;
      btnReopenConsent.hidden = true;
      btnOnboardingDashboard.hidden = true;
      btnSwitchWorkspace.hidden = true;
      if (knownWorkspaceRoot && !workspaceInput.value) workspaceInput.value = knownWorkspaceRoot;
      statusConnection.textContent = 'Aguardando vínculo com projeto.';
      statusProject.textContent = 'Nenhum projeto vinculado ainda.';
    } else if (uiState === 'unregistered') {
      stopConsentPolling();
      const expired = act?.status === 'expired';
      onboardingTitle.textContent = expired ? 'Autorização local expirada' : 'Projeto identificado · falta consentimento local';
      onboardingDesc.textContent = 'Por segurança, a leitura do projeto exige confirmação interativa humana fora do chat. Clique abaixo para abrir a janela de consentimento local.';
      bindForm.hidden = true;
      btnRequestOnboardingConsent.hidden = false;
      btnVerifyConsent.hidden = true;
      btnReopenConsent.hidden = true;
      btnOnboardingDashboard.hidden = !localDashboardUrl;
      btnSwitchWorkspace.hidden = false;
      if (!onboardingStatus.textContent) {
        onboardingStatus.textContent = act?.resumeHint ?? 'Clique em "Solicitar e Abrir Consentimento Local" para iniciar a confirmação.';
      }
      statusConnection.textContent = 'Projeto identificado · consentimento local pendente.';
      statusProject.textContent = pinnedProject ? `Projeto vinculado: ${pinnedProject}` : 'Aguardando projeto vinculado';
    } else {
      onboardingTitle.textContent = 'Confirme a autorização local no Windows';
      onboardingDesc.textContent = consentLaunchedUi
        ? 'A janela interativa do MagicArchive foi solicitada no Windows. Digite o código de desafio por lá; esta Biblioteca avançará automaticamente.'
        : 'Conclua a confirmação interativa pela janela MagicArchive-Setup.exe --consent ou pelo dashboard local autenticado. Nenhuma aprovação ocorre dentro do iframe.';
      bindForm.hidden = true;
      btnRequestOnboardingConsent.hidden = true;
      btnVerifyConsent.hidden = false;
      btnReopenConsent.hidden = false;
      btnOnboardingDashboard.hidden = !localDashboardUrl;
      btnSwitchWorkspace.hidden = false;
      if (!onboardingStatus.textContent) {
        onboardingStatus.textContent = act?.consentExpiresAt
          ? `Solicitação pendente (expira em ${act.consentExpiresAt}). Aguardando confirmação local...`
          : 'Aguardando confirmação humana local...';
      }
      statusConnection.textContent = 'Aguardando consentimento local interativo.';
      statusProject.textContent = pinnedProject ? `Projeto vinculado: ${pinnedProject}` : 'Aguardando projeto vinculado';
      startConsentPolling();
    }
  }

  function renderResult(raw: unknown,external=false) {
    if(destroyed)return;
    const d = ((raw as { structuredContent?: PortalPayload })?.structuredContent ?? raw) as PortalPayload | null;
    if (!d || (d.scope && d.scope !== 'read_only') || (d.projectId && !/^project-[a-f0-9]{16}$/.test(d.projectId))) {
      statusError.textContent = 'Dados indisponíveis. Confirme autorização e conexão do Core.';
      onboardingError.textContent = 'Resposta inválida recebida do servidor MCP. Verifique a instalação do MagicArchive.';
      return;
    }
    if (pinnedProject && d.projectId && pinnedProject !== d.projectId) {
      statusError.textContent = 'Projeto divergente; dados ignorados.';
      onboardingError.textContent = 'Projeto divergente detectado; dados bloqueados por isolamento.';
      return;
    }

    receivedAnyResult = true;
    lastPayload = d;
    if (d.projectId) pinnedProject = d.projectId;
    if (d.activation?.rootPath) knownWorkspaceRoot = d.activation.rootPath;
    if (typeof d.activation?.setupUiAvailable === 'boolean') setupUiAvailable = d.activation.setupUiAvailable;
    activeSurface = d.surface ?? activeSurface;

    statusError.textContent = '';
    onboardingError.textContent = '';

    const nextUiState = derivePortalUiState(d, pinnedProject);
    applyLayoutStateVisibility(nextUiState);
    if(external)selectedMissionId=d.selectedMission?.id??null;
    root.dataset.presentation=d.presentation==='inline'?'inline':'full';
    options.onContext?.(d,nextUiState,external);
    if(nextUiState==='connection_interrupted'){
      stopConsentPolling();
      statusConnection.textContent='Atualização interrompida';
      stageText.textContent='Aguardando dados';
      roomItems.replaceChildren();
      return;
    }

    if (nextUiState === 'no_project' || nextUiState === 'unregistered' || nextUiState === 'awaiting_local_consent') {
      renderOnboardingView(d);
      return;
    }

    stopConsentPolling();
    const coreOffline = d.activation?.coreOnline === false;
    statusConnection.textContent = coreOffline
      ? 'Projeto autorizado · Core local offline'
      : 'Conectado · leitura e solicitações de decisão';
    statusProject.textContent = pinnedProject ? `Projeto vinculado: ${pinnedProject}` : 'Aguardando projeto vinculado';
    if (coreOffline) {
      statusError.textContent = d.activation?.coreError
        ? `Core local indisponível: ${d.activation.coreError}`
        : 'Core local offline na porta configurada.';
    }

    const f = d.foundation ?? {};
    const inv = d.investigation ?? {};
    if (coreOffline) {
      contextBanner.textContent = 'Autorização confirmada! O Core local não respondeu ainda. Clique em "Atualizar" para iniciar/reconectar ou execute "Reparar Locks / Integridade" no MagicArchive-Setup.exe.';
    } else if (nextUiState === 'project_active_not_started') {
      contextBanner.textContent = 'Projeto ativo e isolado. Próximo passo: execute /magicarchive-foundation no chat para investigar o projeto e propor a Guilda.';
    } else if (f.eligibleForApproval && !f.readyToMaterialize) {
      contextBanner.textContent = 'Proposta da Fundação pronta para revisão humana local. Inspecione artefatos ao lado e use Consentimento Local / Dashboard para aprovar.';
    } else if (nextUiState === 'library_ready') {
      contextBanner.textContent = 'Biblioteca Arcana operacional. Explore as salas, selecione entidades no mapa e inspecione missões, genealogia ou ferramentas.';
    } else {
      contextBanner.textContent = `Fundação em progresso (${STAGES_PT[d.stage ?? 'composition'] ?? d.stage}). Inspecione evidências e artefatos no painel lateral.`;
    }

    stageText.textContent = `${STAGES_PT[d.stage ?? 'not_started'] ?? d.stage ?? 'Sem dados'}${f.eligibleForApproval && !f.readyToMaterialize ? ' · aguardando decisão humana' : ''}`;
    if (f.requiresV5Recomposition) stageText.textContent = 'Proposta anterior preservada · nova Fundação V5/V5.5 recomendada';

    metricsGrid.replaceChildren(
      makeMetricCard('Arquivos investigados', String(inv.files ?? 'n/d')),
      makeMetricCard('Leitura', inv.bytes == null ? 'n/d' : `${(inv.bytes / 1048576).toFixed(2)} MiB`),
      makeMetricCard('Revisões', `${f.reviewed ?? 'n/d'} / ${f.required ?? 'n/d'}`),
      makeMetricCard('Com lacunas', String(f.limited ?? 'n/d')),
      makeMetricCard('Bloqueios', String(f.blocking ?? 'n/d')),
      makeMetricCard('Proposta', String(d.proposalVersion ?? 'n/d'))
    );

    agentsGrid.replaceChildren(...((d.agents?.length ? d.agents : [{ id: 'empty', title: 'Nenhuma entidade instalada', role: 'Aguardando materialização da Fundação' }]).map(a => makeCard(a.title ?? a.id ?? 'Agente', [a.role, a.availability].filter(Boolean).join(' · ')))));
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
    const candidateDashUrl = d.localDashboard?.url ?? d.activation?.localDashboardUrl ?? null;
    if (candidateDashUrl && /^http:\/\/127\.0\.0\.1:[0-9]{4,5}\/$/.test(candidateDashUrl)) {
      localDashboardUrl = candidateDashUrl;
      btnDashboard.hidden = false;
      dashboardHelp.textContent = `Dashboard administrativo local: ${candidateDashUrl} (nenhum token exposto).`;
    }

    updatePagerAvailability();

    // Room body
    roomItems.replaceChildren();
    if (activeSurface === 'open_arcane_library') {
      mapStage.hidden = false;
      roomTitle.textContent = 'Mapa da Biblioteca';
      const w = d.world;
      if (w?.exists && w.tiles?.length) {
        updateMapControlAvailability(true);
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
      } else {
        currentWorld = null;
        mapSelection.hidden = true;
        updateMapControlAvailability(false);
        drawEmptyBlueprintCanvas();
        if (!w?.available && nextUiState !== 'project_active_not_started') {
          roomStatus.textContent = 'Geometria ainda não gerada. Conduza ou conclua a Fundação para materializar o mapa.';
        } else {
          roomStatus.textContent = 'Planta baixa inicial exibida; execute /magicarchive-foundation para expandir as salas e magos.';
        }
        roomItems.replaceChildren(
          makeCard('Próximo passo · /magicarchive-foundation', 'O projeto está autorizado. Inicie o Ritual de Fundação no chat do Antigravity para criar especialistas, dossiês e salas no mapa.')
        );
      }
    } else {
      mapStage.hidden = true;
      const meta: Record<string, [string, { available?: boolean; items?: Array<Record<string, unknown>> } | undefined]> = {
        open_arcane_foundation: ['Fundação', undefined],
        open_arcane_missions: ['Missões & Conselho', d.missions as { available?: boolean; items?: Array<Record<string, unknown>> }],
        open_arcane_academy: ['Academia & Genealogia', d.curation as { available?: boolean; items?: Array<Record<string, unknown>> }],
        open_arcane_forge: ['Forja Arcana', d.tools as { available?: boolean; items?: Array<Record<string, unknown>> }]
      };
      const [title, bag] = meta[activeSurface] ?? ['Sala', undefined];
      roomTitle.textContent = title;
      if (bag && !bag.available) {
        roomStatus.textContent = 'Nenhum registro disponível nesta sala ainda ou consulta indisponível; tente Atualizar.';
      } else if (bag?.items) {
        if (bag.items.length === 0) {
          roomItems.replaceChildren(makeCard(title, 'Nenhum registro persistido nesta sala ainda.'));
        } else {
          roomItems.replaceChildren(...bag.items.map(r => {
            const card = makeCard(String(r.title ?? r.id ?? 'Registro'), String(r.state ?? 'ativo'));
            if (activeSurface === 'open_arcane_missions' && typeof r.id === 'string' && r.id) {
              const btn = makeEl('button', { text: 'Inspecionar missão' });
              btn.addEventListener('click', () => { void openSurface('open_arcane_missions', String(r.id)); });
              card.append(btn);
            }
            return card;
          }));
        }
        roomStatus.textContent = `${bag.items.length} registro(s) nesta sala.`;
      } else {
        roomStatus.textContent = 'Use a lista de artefatos e seções no painel lateral para inspeção detalhada.';
        if (activeSurface === 'open_arcane_foundation') {
          roomItems.replaceChildren(
            makeCard('Estado da Fundação', stageText.textContent || 'Não iniciada'),
            makeCard('Especialistas propostos', String(d.proposed?.length ?? 0))
          );
        }
      }
      if (activeSurface === 'open_arcane_missions' && d.selectedMission?.available) {
        const sm = d.selectedMission;
        const criteriaLines = (sm.tasks ?? []).flatMap(t => (t.criteria ?? []).map(c => c.description ?? c.id)).filter(Boolean);
        roomItems.append(makeCard('Missão selecionada', `${sm.title ?? ''} · ${sm.state ?? 'ativa'} · plano v${sm.planVersion ?? 1}${criteriaLines.length ? ' · ' + criteriaLines.join(' | ') : ''}`));
        // N1 vertical slice: request/observe the real canonical task grant.
        // No iframe approval, and no controls when the baseline is unknown/stale.
        if(pinnedProject&&typeof sm.id==='string'&&sm.baselineChanged===false&&!['archived','validated','cancelled'].includes(sm.state??'')){
          for(const task of sm.tasks??[]){
            const node=mountTaskAuthorityCard({transport,projectId:pinnedProject,missionId:sm.id,taskId:task.id,title:task.title??task.id,initialIntent:task.intent??null,stillCurrent:()=>!destroyed&&activeSurface==='open_arcane_missions'&&pinnedProject===d.projectId&&selectedMissionId===sm.id});
            roomItems.append(node);
          }
        }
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

  async function identifyWorkspaceFromInput(workspaceRoot: string) {
    const epoch=++viewEpoch;
    const clean = workspaceRoot.trim();
    if (!clean) {
      onboardingError.textContent = 'Informe o caminho absoluto da pasta raiz do projeto (ex.: C:\\Projetos\\MeuProjeto).';
      return;
    }
    onboardingError.textContent = '';
    onboardingStatus.textContent = 'Verificando projeto e estado de autorização...';
    setDisabled(btnBindWorkspace, true);
    try {
      const res = await transport.callTool('portal_check_activation', { workspaceRoot: clean });
      if(destroyed||epoch!==viewEpoch)return;
      const data = toolValue(res) as PortalPayload;
      knownWorkspaceRoot = clean;
      if (data.activation && !data.activation.rootPath) data.activation.rootPath = clean;
      renderResult(data);
    } catch (err) {
      onboardingError.textContent = err instanceof Error
        ? `Não foi possível identificar a pasta informada: ${err.message}`
        : 'Não foi possível identificar a pasta informada.';
      onboardingStatus.textContent = '';
    } finally {
      setDisabled(btnBindWorkspace, false);
    }
  }

  async function requestConsentFromUi(action: 'activate_project' | 'approve_foundation') {
    const isOnboarding = uiState === 'no_project' || uiState === 'unregistered' || uiState === 'awaiting_local_consent';
    if (isOnboarding) {
      onboardingError.textContent = '';
      if (!knownWorkspaceRoot && !pinnedProject) {
        onboardingError.textContent = 'Vincule um projeto primeiro informando a pasta raiz abaixo.';
        return;
      }
      onboardingStatus.textContent = 'Preparando solicitação e abrindo confirmação local...';
      setDisabled(btnRequestOnboardingConsent, true);
      setDisabled(btnReopenConsent, true);
      try {
        const res = await transport.callTool('portal_request_local_consent', {
          ...(knownWorkspaceRoot ? { workspaceRoot: knownWorkspaceRoot } : {}),
          ...(pinnedProject ? { expectedProjectId: pinnedProject } : {}),
          action
        });
        const v = toolValue(res) as {
          projectId?: string;
          rootPath?: string;
          consentExpiresAt?: string;
          launchedConsentUi?: boolean;
          localLauncherUrl?: string;
          instruction?: string;
          legacyDetected?: ActivationSummaryPayload['legacyDetected'];
        };
        if (v.projectId) pinnedProject = v.projectId;
        if (v.rootPath) knownWorkspaceRoot = v.rootPath;
        consentLaunchedUi = Boolean(v.launchedConsentUi);
        onboardingStatus.textContent = v.instruction ?? 'Solicitação registrada. Confirme localmente pela janela do MagicArchive.';
        renderResult({
          scope: 'read_only',
          projectId: pinnedProject,
          surface: 'open_arcane_library',
          stage: 'not_started',
          activation: {
            status: 'awaiting_local_consent',
            projectId: pinnedProject,
            rootPath: knownWorkspaceRoot,
            consentExpiresAt: v.consentExpiresAt ?? null,
            setupUiAvailable: Boolean(v.launchedConsentUi) || setupUiAvailable,
            localDashboardUrl: v.localLauncherUrl ?? localDashboardUrl,
            legacyDetected: v.legacyDetected ?? lastPayload?.activation?.legacyDetected ?? null
          }
        });
      } catch (err) {
        onboardingError.textContent = err instanceof Error
          ? `Falha ao abrir consentimento local: ${err.message}`
          : 'Não foi possível solicitar o consentimento local.';
        onboardingStatus.textContent = '';
      } finally {
        setDisabled(btnRequestOnboardingConsent, false);
        setDisabled(btnReopenConsent, false);
      }
      return;
    }

    if (!pinnedProject) {
      statusConnection.textContent = 'Para conceder consentimento inicial, execute /magicarchive ou vincule a pasta na tela inicial.';
      return;
    }
    try {
      const res = await transport.callTool('portal_request_local_consent', {
        expectedProjectId: pinnedProject,
        action: 'approve_foundation'
      });
      const v = toolValue(res) as { launchedConsentUi?: boolean; instruction?: string };
      statusConnection.textContent = v.launchedConsentUi
        ? 'Solicitação registrada · janela local de confirmação aberta no Windows.'
        : 'Solicitação registrada. Confirme localmente no MagicArchive-Setup.exe --consent.';
    } catch {
      statusConnection.textContent = 'Solicitação indisponível; confirme localmente via Setup ou painel.';
    }
  }

  async function verifyConsentNow() {
    const epoch=viewEpoch;
    if (!knownWorkspaceRoot && !pinnedProject) {
      onboardingError.textContent = 'Nenhum projeto selecionado para verificar.';
      return;
    }
    onboardingError.textContent = '';
    onboardingStatus.textContent = 'Consultando estado de autorização local...';
    setDisabled(btnVerifyConsent, true);
    try {
      const res = await transport.callTool('portal_check_activation', {
        ...(knownWorkspaceRoot ? { workspaceRoot: knownWorkspaceRoot } : {}),
        ...(pinnedProject ? { expectedProjectId: pinnedProject } : {})
      });
      if(destroyed||epoch!==viewEpoch)return;
      const data = toolValue(res) as PortalPayload;
      renderResult(data);
      if (data.activation?.status === 'awaiting_local_consent') {
        onboardingStatus.textContent = 'Ainda aguardando sua confirmação na janela local do MagicArchive.';
      }
    } catch (err) {
      onboardingError.textContent = err instanceof Error
        ? `Falha ao verificar autorização: ${err.message}`
        : 'Falha ao verificar autorização local.';
    } finally {
      setDisabled(btnVerifyConsent, false);
    }
  }

  async function openSurface(targetSurface: PortalSurface, missionId: string | null = null) {
    const epoch=++viewEpoch;
    ++artifactEpoch;
    activeSurface = targetSurface;
    selectedMissionId = targetSurface === 'open_arcane_missions' ? missionId : null;
    updateRoomTabsActive();
    if (uiState === 'no_project' || uiState === 'unregistered' || uiState === 'awaiting_local_consent') {
      await verifyConsentNow();
      return;
    }
    if (transport.state === 'booting' || !pinnedProject) {
      roomTitle.textContent = ROOM_SURFACES.find(r => r.surface === targetSurface)?.label ?? 'Biblioteca';
      roomStatus.textContent = `Aba selecionada (${roomTitle.textContent}); aguardando vínculo com projeto no host MCP.`;
      return;
    }
    roomItems.replaceChildren();
    roomStatus.textContent='Consultando sala no Core…';
    try {
      const res = await transport.callTool(targetSurface, {
        expectedProjectId: pinnedProject,
        ...(selectedMissionId ? { missionId: selectedMissionId } : {})
      });
      if (!destroyed&&epoch === viewEpoch) {const payload=toolValue(res) as PortalPayload;renderResult(payload);}
    } catch (err) {
      if (!destroyed&&epoch === viewEpoch) {
        statusError.textContent='Não foi possível atualizar esta sala. Tente novamente.';
        if(pinnedProject) options.onContext?.({projectId:pinnedProject,surface:targetSurface,activation:{...lastPayload?.activation,status:'consented_active',issue:'unreachable'}},'connection_interrupted',false);
      }
    }
  }

  async function loadPreviewList() {
    if (!pinnedProject) {
      artifactStatus.textContent = 'Vincule um projeto primeiro (/magicarchive) para listar o preview.';
      return;
    }
    const epoch = ++artifactEpoch;
    artifactSelect.replaceChildren();
    artifactStatus.textContent = 'Carregando lista de artefatos...';
    try {
      const res = toolValue(await transport.callTool('get_foundation_preview', { expectedProjectId: pinnedProject }));
      if (epoch !== artifactEpoch) return;
      const proposalHash = String(res.proposalHash ?? '');
      const previewHash = String(res.previewHash ?? '');
      const paths = (Array.isArray(res.files) ? res.files : []).slice(0, 500).map((x: { relativePath?: string }) => String(x.relativePath ?? '')).filter(Boolean);
      previewData = { proposalHash, previewHash, paths };
      for (const p of paths) artifactSelect.append(makeEl('option', { text: p, attrs: { value: p } }));
      if (paths.length) artifactSelect.value = paths[0];
      artifactStatus.textContent = `${paths.length} artefato(s) disponível(is).`;
      updatePagerAvailability();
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
    artifactStatus.textContent = 'Lendo artefato...';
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
      updatePagerAvailability();
    } catch {
      if (epoch === artifactEpoch) artifactStatus.textContent = 'Falha ao paginar artefato.';
    }
  }

  async function loadPaginatedSection(delta = 0) {
    activeSectionName = sectionSelect.value || 'specialists';
    sectionCursor = Math.max(0, sectionCursor + delta);
    updatePagerAvailability();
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

  // Bind every control to a real working handler (zero inert controls)
  for (const [s, btn] of roomButtons.entries()) {
    btn.addEventListener('click', () => { void openSurface(s); });
  }
  btnRefresh.addEventListener('click', () => {
    if (uiState === 'no_project') {
      if (workspaceInput.value.trim()) {
        void identifyWorkspaceFromInput(workspaceInput.value);
      } else {
        onboardingStatus.textContent = 'Informe a pasta raiz do projeto ou execute /magicarchive no chat.';
        (workspaceInput as unknown as { focus?: () => void }).focus?.();
      }
      return;
    }
    if (uiState === 'unregistered' || uiState === 'awaiting_local_consent') {
      void verifyConsentNow();
      return;
    }
    void openSurface(activeSurface, selectedMissionId);
  });
  btnTheme.addEventListener('click', () => { arcaneThemeEnabled = !arcaneThemeEnabled; updateTheme(); });
  btnDrawer.addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    drawer.hidden = !drawerOpen;
    workspace.className = drawerOpen ? 'workspace-grid' : 'workspace-grid drawer-collapsed';
    btnDrawer.textContent = drawerOpen ? 'Painel: Aberto' : 'Painel: Oculto';
  });

  bindForm.addEventListener('submit', ev => {
    (ev as { preventDefault?: () => void }).preventDefault?.();
    void identifyWorkspaceFromInput(workspaceInput.value);
  });
  btnRequestOnboardingConsent.addEventListener('click', () => { void requestConsentFromUi('activate_project'); });
  btnReopenConsent.addEventListener('click', () => { void requestConsentFromUi('activate_project'); });
  btnVerifyConsent.addEventListener('click', () => { void verifyConsentNow(); });
  function resetWorkspace() {
    stopConsentPolling();
    ++viewEpoch;++artifactEpoch;
    knownWorkspaceRoot=null;workspaceInput.value='';
    pinnedProject = null;lastPayload=null;selectedMissionId=null;currentWorld=null;currentLayout=null;previewData=null;artifactPage=null;localDashboardUrl=null;
    roomItems.replaceChildren();sectionItems.replaceChildren();artifactBody.textContent='';agentsGrid.replaceChildren();proposedGrid.replaceChildren();
    options.onContext?.(null,'no_project',true);
    consentLaunchedUi = false;
    onboardingStatus.textContent = '';
    onboardingError.textContent = '';
    applyLayoutStateVisibility('no_project');
    renderOnboardingView({
      scope: 'read_only',
      projectId: null,
      surface: 'open_arcane_library',
      activation: { status: 'unlinked' }
    });
  }
  btnSwitchWorkspace.addEventListener('click',resetWorkspace);
  async function selectAuthorizedProject(projectId:string){
    resetWorkspace();const epoch=++viewEpoch;
    const res=await transport.callTool('portal_check_activation',{expectedProjectId:projectId});
    const data=toolValue(res) as PortalPayload;
    if(data.projectId!==projectId)throw Error('PORTAL_PROJECT_MISMATCH');
    if(!destroyed&&epoch===viewEpoch)renderResult(data);
  }

  const openLocalDashHandler = async () => {
    if (!localDashboardUrl) {
      statusDashboard.textContent = 'URL loopback local indisponível nesta sessão.';
      onboardingError.textContent = 'URL loopback local indisponível nesta sessão.';
      return;
    }
    try {
      await transport.openLink(localDashboardUrl);
      statusDashboard.textContent = 'Abertura da contingência solicitada. A autenticação deve ser confirmada no painel.';
      onboardingStatus.textContent = 'Contingência solicitada; confirme a autenticação local.';
    } catch {
      statusDashboard.textContent = 'Use o atalho Dashboard legado (Contingência), se necessário.';
      onboardingStatus.textContent = 'Use o atalho Dashboard legado (Contingência), se necessário.';
    }
  };
  btnDashboard.addEventListener('click', () => { void openLocalDashHandler(); });
  btnOnboardingDashboard.addEventListener('click', () => { void openLocalDashHandler(); });
  btnConsent.addEventListener('click', () => { void requestConsentFromUi('approve_foundation'); });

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
  artifactSelect.addEventListener('change', () => { updatePagerAvailability(); });
  btnLoadSection.addEventListener('click', () => { sectionCursor = 0; void loadPaginatedSection(0); });
  btnPrevSection.addEventListener('click', () => { void loadPaginatedSection(-10); });
  btnNextSection.addEventListener('click', () => { void loadPaginatedSection(10); });

  const unsubNotif = transport.onNotification((method, params) => {
    if (method === 'ui/notifications/tool-result') {++viewEpoch;++artifactEpoch;renderResult(params,true);}
    if(method==='ui/notifications/host-context-changed'){
      const v=(params as {styles?:{variables?:Record<string,string>}})?.styles?.variables;if(v)options.onTheme?.(v);
    }
    if (method === 'ui/notifications/tool-cancelled') {
      statusError.textContent = 'Consulta cancelada pelo host.';
      onboardingError.textContent = 'Consulta cancelada pelo host.';
    }
  });

  if (!reducedMotion && typeof requestAnimationFrame !== 'undefined') {
    const loop = () => {
      if (currentWorld?.tiles?.length && activeSurface === 'open_arcane_library' && uiState !== 'no_project' && uiState !== 'unregistered' && uiState !== 'awaiting_local_consent') {
        renderWorldCanvasFrame(currentWorld, false);
      }
      animFrameId = requestAnimationFrame(loop);
    };
    animFrameId = requestAnimationFrame(loop);
  }

  updateTheme();
  updateZoomLabel();
  updatePagerAvailability();
  applyLayoutStateVisibility(uiState);
  if (uiState === 'no_project') renderOnboardingView(null);

  transport.initialize().then(({ variables }) => {
    if(variables)options.onTheme?.(variables as Record<string,string>);
    if (!options.onTheme&&variables?.gold) root.style.setProperty('--gold', variables.gold);
    if (!options.onTheme&&variables?.bg) root.style.setProperty('--bg', variables.bg);
    if (!options.onTheme&&variables?.panel) root.style.setProperty('--panel', variables.panel);
    if (!options.onTheme&&variables?.ink) root.style.setProperty('--ink', variables.ink);
    statusConnection.textContent = transport.mode==='local_http'?'Contingência HTTP local · verificando projeto.':'Host MCP Apps conectado · aguardando dados do projeto.';
    if (pinnedProject && transport.mode === 'local_http') {
      void verifyConsentNow();
      return;
    }
    if (!receivedAnyResult && !pinnedProject) {
      applyLayoutStateVisibility('no_project');
      renderOnboardingView(null);
    }
  }).catch(() => {
    statusConnection.textContent = 'Modo desconectado (sem host MCP ativo) · botões responsivos com orientação local.';
  });

  return {
    drawMap,
    renderResult,
    openSurface,
    resetWorkspace,
    selectAuthorizedProject,
    getUiState: () => uiState,
    destroy() {
      destroyed = true;
      stopConsentPolling();
      unsubNotif();unsubState();++viewEpoch;++artifactEpoch;
      if (animFrameId !== null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(animFrameId);
      transport.dispose();
    }
  };
}

// Re-export screenToWorld to keep world coordinate helper active in bundle
export { screenToWorld };
