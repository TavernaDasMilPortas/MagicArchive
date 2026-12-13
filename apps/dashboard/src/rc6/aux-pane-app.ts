import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables
} from '@modelcontextprotocol/ext-apps';

export type Rc6TabId =
  | 'desk'
  | 'library'
  | 'academy'
  | 'council'
  | 'forge'
  | 'observatory'
  | 'settings'
  | 'diagnostics'
  | 'recovery';

interface SpecialistItem {
  id: string;
  title: string;
  role: string;
  state?: string;
  origin?: string;
}

interface InteractionItem {
  interactionId: string;
  title: string;
  message: string;
  kind: string;
  riskTier: string;
  state: string;
  proposalRevision: number;
  proposalHash: string;
}

interface ForgeToolItem {
  toolId: string;
  title?: string;
  version: number;
  state: string;
  runtime?: string;
}

export interface AuxPaneState {
  projectId: string | null;
  projectLabel: string;
  projects?: Array<{ projectId: string; label: string }>;
  activeTab?: Rc6TabId;
  loading?: boolean;
  readiness?: {
    status: string;
    score: number;
    summary: string;
    foundationPreserved?: boolean;
    activeSpecialistsCount?: number;
    dimensions?: Array<{ id: string; label: string; status: string; detail: string }>;
    missingConfigs?: string[];
  };
  mission?: {
    missionId: string;
    objective: string;
    state: string;
    progressPercent: number;
  } | null;
  specialists?: SpecialistItem[];
  library?: {
    magosCount: number;
    skillsCount: number;
    dossiersCount: number;
    portableIdentityState: string;
    gitSyncState: string;
    entries: Array<{ id: string; kind: string; title: string; summary: string }>;
  };
  academy?: {
    proposalsCount: number;
    genealogyNodes: number;
    items: Array<{ id: string; title: string; state: string; destination?: string }>;
  };
  council?: {
    openQuestions: Array<{ id: string; title: string; state: string }>;
    pendingInteractions: InteractionItem[];
  };
  forge?: {
    sandboxConfigured: boolean;
    tools: ForgeToolItem[];
  };
  observatory?: {
    missionsTotal: number;
    configuredWorkers: number;
    effectiveWorkers: number;
    profile: string;
    eventsRecorded: number;
  };
  settings?: {
    autonomy: string;
    efficiency: string;
    theme: string;
    nativeParallelWorkers: number;
    performance?: string;
    origin?: string;
  };
  recovery?: {
    hydratedAt: string;
    activeCount: number;
    awaitingLocalCount: number;
    expiredCount: number;
    coreOnline: boolean;
    authenticatedDashboardHint: string;
  };
  feedback?: { text: string; tone: 'idle' | 'ok' | 'warn' | 'danger' };
}

const TABS: Array<{ id: Rc6TabId; label: string }> = [
  { id: 'desk', label: 'Mesa do Arquimago' },
  { id: 'library', label: 'Biblioteca Arcana' },
  { id: 'academy', label: 'Academia' },
  { id: 'council', label: 'Conselho' },
  { id: 'forge', label: 'Forja' },
  { id: 'observatory', label: 'Observatório' },
  { id: 'settings', label: 'Configurações' },
  { id: 'diagnostics', label: 'Diagnóstico' },
  { id: 'recovery', label: 'Recuperação' }
];

function esc(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function toneForStatus(status?: string): 'ok' | 'warn' | 'danger' | 'info' {
  if (!status) return 'info';
  if (['ready', 'completed', 'bound', 'enabled', 'approved', 'configured', 'ok'].includes(status)) return 'ok';
  if (['needs_consent', 'degraded', 'pending', 'awaiting_local_authorization', 'uninitialized', 'disabled_existing_project'].includes(status)) return 'warn';
  if (['blocked', 'rejected', 'expired', 'failed', 'identity_conflict'].includes(status)) return 'danger';
  return 'info';
}

function humanStatus(status?: string): string {
  const map: Record<string, string> = {
    ready: 'Pronto para operar',
    needs_consent: 'Aguardando consentimento',
    degraded: 'Operação parcial segura',
    blocked: 'Bloqueio operacional',
    completed: 'Concluída e preservada',
    not_started: 'Não iniciada',
    bound: 'Identidade vinculada',
    uninitialized: 'Identidade pendente',
    enabled: 'Sincronização ativa',
    disabled_existing_project: 'Sincronização opcional desativada',
    not_applicable: 'Não aplicável',
    pending: 'Aguardando decisão',
    awaiting_local_authorization: 'Requer confirmação local',
    approved: 'Aprovado',
    rejected: 'Recusado'
  };
  return map[status ?? ''] ?? (status || 'Em verificação');
}

const app = new App({ name: 'MagicArchive · Mesa do Arquimago', version: '0.9.1' }, {});

let state: AuxPaneState = {
  projectId: null,
  projectLabel: 'Nenhum projeto selecionado',
  loading: true,
  feedback: { text: 'Conectando ao núcleo local do MagicArchive...', tone: 'idle' }
};
let activeTab: Rc6TabId = 'desk';
let librarySearch = '';
let busy = false;

function rootEl(): HTMLElement {
  return document.getElementById('ma-root') ?? document.body;
}

function setFeedback(text: string, tone: 'idle' | 'ok' | 'warn' | 'danger' = 'idle') {
  state.feedback = { text, tone };
  const bar = document.getElementById('ma-status-bar');
  if (bar) {
    bar.textContent = text;
    bar.dataset.tone = tone;
  }
}

function extractAuxToolResult(res: unknown, fallbackError: string): Record<string, unknown> {
  const r = res as {
    isError?: boolean;
    content?: Array<{ type?: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
  } | null;
  if (!r || r.isError === true) {
    const errObj = r?.structuredContent?.error as { message?: string } | undefined;
    const msg =
      errObj?.message ||
      r?.content?.find(c => typeof c?.text === 'string' && c.text.trim())?.text ||
      fallbackError;
    throw new Error(msg);
  }
  if (!r.structuredContent || typeof r.structuredContent !== 'object') {
    throw new Error(fallbackError);
  }
  return r.structuredContent;
}

async function hydrate(projectId?: string | null) {
  busy = true;
  render();
  try {
    const res = await app.callServerTool({
      name: 'rc6_aux_pane_hydrate',
      arguments: {
        ...(projectId ? { expectedProjectId: projectId } : state.projectId ? { expectedProjectId: state.projectId } : {}),
        tab: activeTab
      }
    });
    const sc = extractAuxToolResult(res, 'Não foi possível carregar o estado do Core.') as unknown as AuxPaneState;
    state = {
      ...sc,
      loading: false,
      feedback: state.feedback ?? { text: 'Estado sincronizado.', tone: 'ok' }
    };
    if (sc.activeTab && TABS.some(t => t.id === sc.activeTab)) {
      activeTab = sc.activeTab;
    }
  } catch (err) {
    state.loading = false;
    setFeedback(`Não foi possível atualizar os dados: ${err instanceof Error ? err.message : String(err)}`, 'danger');
  } finally {
    busy = false;
    render();
  }
}

async function runAction(action: string, payload: Record<string, unknown> = {}) {
  busy = true;
  setFeedback('Executando ação no núcleo local...', 'idle');
  render();
  try {
    const res = await app.callServerTool({
      name: 'rc6_aux_pane_action',
      arguments: {
        ...(state.projectId ? { expectedProjectId: state.projectId } : {}),
        action,
        payload
      }
    });
    const sc = extractAuxToolResult(res, 'Ação recusada pelo Core.') as {
      ok?: boolean;
      message?: string;
      tone?: 'ok' | 'warn' | 'danger';
      state?: AuxPaneState;
    };
    if (sc?.state) {
      state = { ...sc.state, loading: false };
    }
    setFeedback(sc?.message || 'Ação concluída com sucesso.', sc?.tone || 'ok');
  } catch (err) {
    setFeedback(`Ação não concluída: ${err instanceof Error ? err.message : String(err)}`, 'danger');
  } finally {
    busy = false;
    render();
  }
}

function renderDesk(): string {
  const readiness = state.readiness;
  const mission = state.mission;
  const specialists = state.specialists ?? [];
  const pendingCount = state.council?.pendingInteractions?.length ?? 0;

  return `
    <h2>Mesa do Arquimago</h2>
    <p class="ma-section-desc">Acompanhe a missão atual, a prontidão do projeto e os artífices disponíveis.</p>

    <div class="ma-grid">
      <div class="ma-card">
        <span class="ma-label">Prontidão do Projeto</span>
        <span class="ma-value">${readiness ? `${readiness.score}%` : '—'}</span>
        <span class="ma-pill" data-tone="${toneForStatus(readiness?.status)}">${esc(humanStatus(readiness?.status))}</span>
      </div>
      <div class="ma-card">
        <span class="ma-label">Especialistas Ativos</span>
        <span class="ma-value">${specialists.length}</span>
        <span class="ma-row-meta">Fundação ${readiness?.foundationPreserved !== false ? 'preservada' : 'em preparo'}</span>
      </div>
      <div class="ma-card">
        <span class="ma-label">Decisões Pendentes</span>
        <span class="ma-value">${pendingCount}</span>
        <span class="ma-row-meta">${pendingCount > 0 ? 'Veja na aba Conselho' : 'Nenhuma pendência humana'}</span>
      </div>
    </div>

    <div class="ma-card">
      <span class="ma-label">Missão em Foco</span>
      ${mission
        ? `<div class="ma-row-title">${esc(mission.objective)}</div>
           <div class="ma-row-meta">Estado: ${esc(humanStatus(mission.state))}</div>
           <div class="ma-progress-wrap">
             <div class="ma-progress-bar"><div class="ma-progress-fill" style="width:${Math.max(0, Math.min(100, mission.progressPercent))}%"></div></div>
             <span class="ma-row-meta">${mission.progressPercent}%</span>
           </div>`
        : `<div class="ma-empty">Nenhuma missão ativa no momento. Converse naturalmente com o Arquimago para iniciar uma nova entrega.</div>`}
    </div>

    <div class="ma-card">
      <span class="ma-label">Equipe da Guilda no Projeto</span>
      ${specialists.length
        ? `<div class="ma-list">${specialists.slice(0, 8).map(s => `
            <div class="ma-row">
              <div>
                <div class="ma-row-title">${esc(s.title)}</div>
                <div class="ma-row-meta">Papel: ${esc(s.role)}</div>
              </div>
              <span class="ma-pill" data-tone="ok">${esc(s.state || 'ativo')}</span>
            </div>`).join('')}</div>`
        : `<div class="ma-empty">Nenhum especialista local catalogado ainda. Execute a preparação do projeto para mapear o repositório.</div>`}
    </div>

    <div class="ma-actions">
      <button type="button" class="ma-btn ma-btn-primary" data-action="reconcile_safe" ${busy || !state.projectId ? 'disabled' : ''}>Preparar e Reconciliar Projeto</button>
      <button type="button" class="ma-btn" data-action="refresh" ${busy ? 'disabled' : ''}>Atualizar Painel</button>
    </div>
  `;
}

function renderLibrary(): string {
  const lib = state.library;
  const entries = (lib?.entries ?? []).filter(e => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return true;
    return e.title.toLowerCase().includes(q) || e.summary.toLowerCase().includes(q) || e.kind.toLowerCase().includes(q);
  });

  return `
    <h2>Biblioteca Arcana</h2>
    <p class="ma-section-desc">Conhecimento portátil do projeto, catálogo de habilidades e sincronização Git.</p>

    <div class="ma-grid">
      <div class="ma-card">
        <span class="ma-label">Acervo</span>
        <span class="ma-value">${lib ? lib.magosCount + lib.skillsCount + lib.dossiersCount : 0} itens</span>
        <span class="ma-row-meta">${lib?.magosCount ?? 0} magos · ${lib?.skillsCount ?? 0} skills · ${lib?.dossiersCount ?? 0} dossiês</span>
      </div>
      <div class="ma-card">
        <span class="ma-label">Identidade Portátil</span>
        <span class="ma-pill" data-tone="${toneForStatus(lib?.portableIdentityState)}">${esc(humanStatus(lib?.portableIdentityState))}</span>
        <span class="ma-row-meta">Git: ${esc(humanStatus(lib?.gitSyncState))}</span>
      </div>
    </div>

    <label class="ma-field">Buscar na Biblioteca
      <input id="ma-library-search" type="search" value="${esc(librarySearch)}" placeholder="Filtrar por nome, categoria ou resumo..." />
    </label>

    ${entries.length
      ? `<div class="ma-list">${entries.slice(0, 20).map(it => `
          <div class="ma-row">
            <div>
              <div class="ma-row-title">${esc(it.title)}</div>
              <div class="ma-row-meta">${esc(it.summary || 'Item registrado na biblioteca do projeto.')}</div>
            </div>
            <span class="ma-pill" data-tone="info">${esc(it.kind)}</span>
          </div>`).join('')}</div>`
      : `<div class="ma-empty">Nenhum item corresponde ao filtro atual.</div>`}
  `;
}

function renderAcademy(): string {
  const ac = state.academy;
  const items = ac?.items ?? [];
  return `
    <h2>Academia</h2>
    <p class="ma-section-desc">Aprendizados extraídos de missões, evolução de especialistas e genealogia.</p>
    <div class="ma-grid">
      <div class="ma-card">
        <span class="ma-label">Propostas de Aprendizado</span>
        <span class="ma-value">${ac?.proposalsCount ?? 0}</span>
      </div>
      <div class="ma-card">
        <span class="ma-label">Histórico Genealógico</span>
        <span class="ma-value">${ac?.genealogyNodes ?? 0} registros</span>
      </div>
    </div>
    ${items.length
      ? `<div class="ma-list">${items.map(it => `
          <div class="ma-row">
            <div>
              <div class="ma-row-title">${esc(it.title)}</div>
              <div class="ma-row-meta">Destino: ${esc(it.destination || 'Biblioteca')}</div>
            </div>
            <span class="ma-pill" data-tone="${toneForStatus(it.state)}">${esc(humanStatus(it.state))}</span>
          </div>`).join('')}</div>`
      : `<div class="ma-empty">Nenhum aprendizado pendente de curadoria. Ao concluir missões, o Arquimago registrará sugestões aqui.</div>`}
  `;
}

function renderCouncil(): string {
  const interactions = state.council?.pendingInteractions ?? [];
  const questions = state.council?.openQuestions ?? [];
  return `
    <h2>Conselho</h2>
    <p class="ma-section-desc">Decisões humanas e questões abertas que exigem revisão antes de avançar.</p>

    ${interactions.length
      ? `<div class="ma-list">${interactions.map(it => `
          <div class="ma-card">
            <div class="ma-row-title">${esc(it.title)}</div>
            <div class="ma-row-meta">${esc(it.message)}</div>
            <div class="ma-actions">
              <span class="ma-pill" data-tone="${toneForStatus(it.state)}">${esc(humanStatus(it.state))}</span>
              <span class="ma-pill" data-tone="info">Nível ${esc(it.riskTier)}</span>
            </div>
            <div class="ma-actions">
              <button type="button" class="ma-btn ma-btn-primary" data-interaction-decision="approved" data-interaction-id="${esc(it.interactionId)}" data-revision="${it.proposalRevision}" data-hash="${esc(it.proposalHash)}" ${busy ? 'disabled' : ''}>Registrar Concordância</button>
              <button type="button" class="ma-btn ma-btn-danger" data-interaction-decision="rejected" data-interaction-id="${esc(it.interactionId)}" data-revision="${it.proposalRevision}" data-hash="${esc(it.proposalHash)}" ${busy ? 'disabled' : ''}>Recusar</button>
            </div>
            ${['R2', 'R3', 'R4'].includes(it.riskTier)
              ? `<div class="ma-row-meta">Operações protegidas (${esc(it.riskTier)}) exigem confirmação humana local autenticada além do clique no painel.</div>`
              : ''}
          </div>`).join('')}</div>`
      : `<div class="ma-empty">Nenhuma decisão pendente no Conselho.</div>`}

    ${questions.length
      ? `<div class="ma-list">${questions.map(q => `
          <div class="ma-row">
            <div class="ma-row-title">${esc(q.title)}</div>
            <span class="ma-pill" data-tone="warn">${esc(humanStatus(q.state))}</span>
          </div>`).join('')}</div>`
      : ''}
  `;
}

function renderForge(): string {
  const forge = state.forge;
  const tools = forge?.tools ?? [];
  return `
    <h2>Forja</h2>
    <p class="ma-section-desc">Ferramentas auxiliares de engenharia avaliadas para uso controlado em missões.</p>
    <div class="ma-card">
      <span class="ma-label">Ambiente de Execução Isolada</span>
      <span class="ma-pill" data-tone="${forge?.sandboxConfigured ? 'ok' : 'warn'}">${forge?.sandboxConfigured ? 'Sandbox configurado' : 'Sandbox aguardando configuração'}</span>
      <span class="ma-row-meta">${tools.length} ferramenta(s) registrada(s) no projeto.</span>
    </div>
    ${tools.length
      ? `<div class="ma-list">${tools.map(t => `
          <div class="ma-row">
            <div>
              <div class="ma-row-title">${esc(t.title || t.toolId)}</div>
              <div class="ma-row-meta">Versão ${t.version} · Runtime ${esc(t.runtime || 'node')}</div>
            </div>
            <span class="ma-pill" data-tone="${toneForStatus(t.state)}">${esc(humanStatus(t.state))}</span>
          </div>`).join('')}</div>`
      : `<div class="ma-empty">Nenhuma ferramenta preparada na Forja ainda. Quando uma missão exigir automação reutilizável, ela aparecerá aqui para revisão.</div>`}
  `;
}

function renderObservatory(): string {
  const obs = state.observatory;
  return `
    <h2>Observatório</h2>
    <p class="ma-section-desc">Métricas honestas de execução, capacidade efetiva de workers e histórico do projeto.</p>
    <div class="ma-grid">
      <div class="ma-card">
        <span class="ma-label">Workers Efetivos</span>
        <span class="ma-value">${obs?.effectiveWorkers ?? 1} / ${obs?.configuredWorkers ?? 1}</span>
        <span class="ma-row-meta">Perfil: ${esc(obs?.profile || 'balanceado')}</span>
      </div>
      <div class="ma-card">
        <span class="ma-label">Missões Registradas</span>
        <span class="ma-value">${obs?.missionsTotal ?? 0}</span>
      </div>
      <div class="ma-card">
        <span class="ma-label">Eventos Auditados</span>
        <span class="ma-value">${obs?.eventsRecorded ?? 0}</span>
      </div>
    </div>
  `;
}

function renderSettings(): string {
  const s = state.settings;
  return `
    <h2>Configurações</h2>
    <p class="ma-section-desc">Preferências operacionais aplicadas ao projeto atual.</p>
    <div class="ma-card">
      <label class="ma-field">Perfil de Autonomia
        <select id="ma-set-autonomy">
          ${['supervised', 'balanced', 'autonomous'].map(v => `<option value="${v}" ${s?.autonomy === v ? 'selected' : ''}>${v === 'supervised' ? 'Supervisionado' : v === 'balanced' ? 'Balanceado' : 'Autônomo (com barreiras)'}</option>`).join('')}
        </select>
      </label>
      <label class="ma-field">Perfil de Eficiência
        <select id="ma-set-efficiency">
          ${['economic', 'balanced', 'excellence'].map(v => `<option value="${v}" ${s?.efficiency === v ? 'selected' : ''}>${v === 'economic' ? 'Econômico' : v === 'balanced' ? 'Balanceado' : 'Máxima Qualidade'}</option>`).join('')}
        </select>
      </label>
      <label class="ma-field">Limite Alvo de Workers Simultâneos
        <input id="ma-set-workers" type="number" min="1" max="8" value="${s?.nativeParallelWorkers ?? 2}" />
      </label>

      <details class="ma-details">
        <summary>Configurações avançadas e detalhes técnicos</summary>
        <div class="ma-list">
          <label class="ma-field">Tema da Interface
            <select id="ma-set-theme">
              ${['arcane', 'host', 'light', 'contrast'].map(v => `<option value="${v}" ${s?.theme === v ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
          </label>
          <div class="ma-row-meta">Origem atual: ${esc(s?.origin || 'padrão')}</div>
        </div>
      </details>

      <div class="ma-actions">
        <button type="button" class="ma-btn ma-btn-primary" data-action="request_settings_change" ${busy || !state.projectId ? 'disabled' : ''}>Solicitar Alteração Segura</button>
      </div>
    </div>
  `;
}

function renderDiagnostics(): string {
  const readiness = state.readiness;
  const dims = readiness?.dimensions ?? [];
  return `
    <h2>Diagnóstico</h2>
    <p class="ma-section-desc">${esc(readiness?.summary || 'Verifique a saúde do projeto e resolva pendências sem sair do Antigravity.')}</p>
    ${dims.length
      ? `<div class="ma-list">${dims.map(d => `
          <div class="ma-row">
            <div>
              <div class="ma-row-title">${esc(d.label)}</div>
              <div class="ma-row-meta">${esc(d.detail)}</div>
            </div>
            <span class="ma-pill" data-tone="${toneForStatus(d.status)}">${esc(humanStatus(d.status))}</span>
          </div>`).join('')}</div>`
      : `<div class="ma-empty">Nenhum diagnóstico carregado ainda.</div>`}
    <div class="ma-actions">
      <button type="button" class="ma-btn ma-btn-primary" data-action="reconcile_safe" ${busy || !state.projectId ? 'disabled' : ''}>Executar Reconciliação Segura</button>
      <button type="button" class="ma-btn" data-action="refresh" ${busy ? 'disabled' : ''}>Reverificar Agora</button>
    </div>
  `;
}

function renderRecovery(): string {
  const rec = state.recovery;
  return `
    <h2>Recuperação</h2>
    <p class="ma-section-desc">Reidratação de sessões após reinício, limpeza de pendências expiradas e contingência autenticada.</p>
    <div class="ma-grid">
      <div class="ma-card">
        <span class="ma-label">Núcleo Local</span>
        <span class="ma-pill" data-tone="${rec?.coreOnline ? 'ok' : 'danger'}">${rec?.coreOnline ? 'Conectado' : 'Offline'}</span>
        <span class="ma-row-meta">Última sincronização: ${rec?.hydratedAt ? esc(new Date(rec.hydratedAt).toLocaleTimeString('pt-BR')) : '—'}</span>
      </div>
      <div class="ma-card">
        <span class="ma-label">Sessões Hidratadas</span>
        <span class="ma-value">${rec?.activeCount ?? 0} ativas</span>
        <span class="ma-row-meta">${rec?.awaitingLocalCount ?? 0} aguardando confirmação · ${rec?.expiredCount ?? 0} expiradas</span>
      </div>
    </div>
    <details class="ma-details">
      <summary>Contingência e recuperação fora da IDE</summary>
      <div class="ma-row-meta">${esc(rec?.authenticatedDashboardHint || 'Para abrir o painel legado de contingência com sessão local segura, utilize o atalho autenticado do Menu Iniciar ou scripts/open-authenticated-ui.mjs.')}</div>
    </details>
    <div class="ma-actions">
      <button type="button" class="ma-btn ma-btn-primary" data-action="refresh" ${busy ? 'disabled' : ''}>Reidratar Sessão Agora</button>
    </div>
  `;
}

function renderTabBody(): string {
  if (state.loading) {
    return `<div class="ma-empty">Carregando estado do projeto no núcleo local...</div>`;
  }
  switch (activeTab) {
    case 'desk': return renderDesk();
    case 'library': return renderLibrary();
    case 'academy': return renderAcademy();
    case 'council': return renderCouncil();
    case 'forge': return renderForge();
    case 'observatory': return renderObservatory();
    case 'settings': return renderSettings();
    case 'diagnostics': return renderDiagnostics();
    case 'recovery': return renderRecovery();
  }
}

function bindEvents() {
  const root = rootEl();
  const projSelect = document.getElementById('ma-project-select') as HTMLSelectElement | null;
  projSelect?.addEventListener('change', () => {
    void hydrate(projSelect.value || null);
  });

  root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.tab as Rc6TabId;
      if (TABS.some(t => t.id === next)) {
        activeTab = next;
        render();
      }
    });
  });

  const searchInput = document.getElementById('ma-library-search') as HTMLInputElement | null;
  searchInput?.addEventListener('input', () => {
    librarySearch = searchInput.value;
    render();
    const restored = document.getElementById('ma-library-search') as HTMLInputElement | null;
    if (restored) {
      restored.focus();
      restored.setSelectionRange(librarySearch.length, librarySearch.length);
    }
  });

  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.action!;
      if (act === 'refresh') {
        void hydrate();
      } else if (act === 'request_settings_change') {
        const autonomy = (document.getElementById('ma-set-autonomy') as HTMLSelectElement | null)?.value || 'balanced';
        const efficiency = (document.getElementById('ma-set-efficiency') as HTMLSelectElement | null)?.value || 'balanced';
        const workers = Number((document.getElementById('ma-set-workers') as HTMLInputElement | null)?.value || 2);
        const theme = (document.getElementById('ma-set-theme') as HTMLSelectElement | null)?.value || 'arcane';
        void runAction('request_settings_change', { autonomy, efficiency, nativeParallelWorkers: workers, theme });
      } else {
        void runAction(act);
      }
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-interaction-decision]').forEach(btn => {
    btn.addEventListener('click', () => {
      void runAction('submit_interaction', {
        interactionId: btn.dataset.interactionId,
        decision: btn.dataset.interactionDecision,
        expectedRevision: Number(btn.dataset.revision),
        expectedProposalHash: btn.dataset.hash
      });
    });
  });
}

function render() {
  const projects = state.projects ?? [];
  const feedback = state.feedback ?? { text: 'Pronto.', tone: 'idle' };

  rootEl().innerHTML = `
    <div class="ma-shell">
      <header class="ma-header">
        <div class="ma-brand">
          <h1>MagicArchive · ${esc(state.projectLabel || 'Guilda Arcana')}</h1>
          <div class="ma-subtitle">${esc(state.readiness?.summary || 'Painel operacional nativo (RC6)')}</div>
        </div>
        <div class="ma-header-actions">
          ${projects.length > 1 ? `
            <select id="ma-project-select" aria-label="Selecionar projeto">
              ${projects.map(p => `<option value="${esc(p.projectId)}" ${p.projectId === state.projectId ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
            </select>
          ` : ''}
          <button type="button" class="ma-btn" data-action="refresh" ${busy ? 'disabled' : ''}>Atualizar</button>
        </div>
      </header>

      <nav class="ma-tabs" role="tablist" aria-label="Áreas do MagicArchive">
        ${TABS.map(t => `
          <button type="button" role="tab" class="ma-tab" data-tab="${t.id}" aria-selected="${activeTab === t.id ? 'true' : 'false'}">${esc(t.label)}</button>
        `).join('')}
      </nav>

      <main class="ma-panel" role="tabpanel">
        ${renderTabBody()}
      </main>

      <div id="ma-status-bar" class="ma-status-bar" role="status" aria-live="polite" data-tone="${esc(feedback.tone)}">${esc(feedback.text)}</div>
    </div>
  `;

  bindEvents();
}

// Register handlers BEFORE app.connect() per Antigravity MCP Apps contract
app.ontoolinput = ({ arguments: args }) => {
  if (args && typeof args === 'object') {
    if ('tab' in args && typeof args.tab === 'string' && TABS.some(t => t.id === args.tab)) {
      activeTab = args.tab as Rc6TabId;
    }
    if ('expectedProjectId' in args && typeof args.expectedProjectId === 'string') {
      state.projectId = args.expectedProjectId;
    }
  }
};

app.ontoolresult = result => {
  const sc = (result as { structuredContent?: AuxPaneState })?.structuredContent;
  if (sc) {
    state = { ...sc, loading: false };
    if (sc.activeTab && TABS.some(t => t.id === sc.activeTab)) {
      activeTab = sc.activeTab;
    }
    render();
  }
};

app.onhostcontextchanged = ctx => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function boot() {
  render();
  try {
    await app.connect();
    const ctx = app.getHostContext();
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    await hydrate(state.projectId);
  } catch (err) {
    state.loading = false;
    setFeedback(`Aguardando conexão com o host: ${err instanceof Error ? err.message : String(err)}`, 'warn');
    render();
  }
}

void boot();
