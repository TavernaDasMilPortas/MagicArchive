import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

interface AgentItem {
  id: string;
  name: string;
  role: string;
  status: string;
}

interface DeskState {
  projectName: string;
  missionId: string;
  missionState: string;
  stepId: string;
  stepDecision: string | null;
  stepDecidedAt: string | null;
  progress: number;
  revision: number;
  updatedAt: string;
  agents: AgentItem[];
  feedback?: string;
  alreadyDecided?: boolean;
}

const projectEl = document.getElementById('project-name') as HTMLElement;
const missionStateEl = document.getElementById('mission-state') as HTMLElement;
const revisionEl = document.getElementById('revision') as HTMLElement;
const progressFill = document.getElementById('progress-fill') as HTMLElement;
const progressLabel = document.getElementById('progress-label') as HTMLElement;
const agentsList = document.getElementById('agents-list') as HTMLElement;
const feedbackEl = document.getElementById('feedback') as HTMLElement;
const metaEl = document.getElementById('meta') as HTMLElement;

const refreshBtn = document.getElementById('refresh-btn') as HTMLButtonElement;
const approveBtn = document.getElementById('approve-btn') as HTMLButtonElement;
const cancelBtn = document.getElementById('cancel-btn') as HTMLButtonElement;

const app = new App({ name: 'Mesa do Arquimago (PoC)', version: '1.0.0' }, {});

function renderDesk(data?: DeskState) {
  if (!data) return;
  projectEl.textContent = data.projectName || 'DemoProject';
  missionStateEl.textContent = data.missionState || '—';
  revisionEl.textContent = `Rev. #${data.revision ?? 1} · Atualizado: ${data.updatedAt ? new Date(data.updatedAt).toLocaleTimeString('pt-BR') : '—'}`;

  const pct = Math.max(0, Math.min(100, Number(data.progress ?? 0)));
  progressFill.style.width = `${pct}%`;
  progressLabel.textContent = `${pct}%`;

  agentsList.innerHTML = '';
  for (const ag of data.agents || []) {
    const row = document.createElement('div');
    row.className = 'agent-row';
    row.innerHTML = `
      <div>
        <div class="agent-name">${ag.name}</div>
        <div class="agent-role">${ag.role}</div>
      </div>
      <span class="badge" data-status="${ag.status}">${ag.status}</span>
    `;
    agentsList.appendChild(row);
  }

  if (data.feedback) {
    feedbackEl.textContent = data.feedback;
    feedbackEl.dataset.variant = data.alreadyDecided
      ? 'warning'
      : data.stepDecision === 'approved'
        ? 'approved'
        : data.stepDecision === 'cancelled'
          ? 'cancelled'
          : 'idle';
  }
}

function setBusy(busy: boolean) {
  refreshBtn.disabled = busy;
  approveBtn.disabled = busy;
  cancelBtn.disabled = busy;
}

async function runAction(action: 'refresh' | 'approve' | 'cancel') {
  setBusy(true);
  feedbackEl.textContent = `Executando "${action}" no servidor MCP...`;
  feedbackEl.dataset.variant = 'idle';

  const hostCapabilities = app.getHostCapabilities() ?? {};
  const ctx = app.getHostContext() ?? {};

  try {
    const res = await app.callServerTool({
      name: 'desk_action',
      arguments: {
        action,
        hostCapabilities,
        hostContext: {
          theme: ctx.theme,
          platform: ctx.platform,
          displayMode: ctx.displayMode,
          locale: ctx.locale,
          timeZone: ctx.timeZone,
        },
      },
    });
    const sc = (res as { structuredContent?: DeskState })?.structuredContent;
    if (sc) renderDesk(sc);
  } catch (err) {
    feedbackEl.textContent = `Erro: ${err instanceof Error ? err.message : String(err)}`;
    feedbackEl.dataset.variant = 'cancelled';
  } finally {
    setBusy(false);
  }
}

app.ontoolresult = (result) => {
  const sc = (result as { structuredContent?: DeskState })?.structuredContent;
  if (sc) renderDesk(sc);
};

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

refreshBtn.addEventListener('click', () => void runAction('refresh'));
approveBtn.addEventListener('click', () => void runAction('approve'));
cancelBtn.addEventListener('click', () => void runAction('cancel'));

async function boot() {
  await app.connect();
  const ctx = app.getHostContext();
  const caps = app.getHostCapabilities();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  const capNames = caps ? Object.keys(caps).filter((k) => Boolean((caps as Record<string, unknown>)[k])) : [];
  metaEl.textContent = `Superfície: aux_pane | Modo: ${ctx?.displayMode ?? 'inline'} | Capacidades: ${capNames.join(', ') || 'nenhuma'}`;
}

void boot();
