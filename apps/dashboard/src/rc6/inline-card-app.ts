import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables
} from '@modelcontextprotocol/ext-apps';

export const INLINE_DECISION_KIND_META: Record<
  string,
  {
    label: string;
    description: string;
    approveLabel: string;
    rejectLabel: string;
    allowsAdjustment: boolean;
  }
> = {
  project_consent: {
    label: 'Consentimento de Projeto',
    description: 'Autorize o preparo e a governança do workspace no MagicArchive.',
    approveLabel: 'Autorizar Projeto',
    rejectLabel: 'Recusar',
    allowsAdjustment: false
  },
  mission_approval: {
    label: 'Aprovação de Missão',
    description: 'Revise a estratégia e aprove o início da missão.',
    approveLabel: 'Aprovar Missão',
    rejectLabel: 'Recusar',
    allowsAdjustment: true
  },
  critical_operation: {
    label: 'Operação Crítica',
    description: 'Confirme ou bloqueie uma operação protegida de impacto relevante.',
    approveLabel: 'Aprovar Operação',
    rejectLabel: 'Bloquear',
    allowsAdjustment: true
  },
  human_homologation: {
    label: 'Homologação Humana',
    description: 'Valide a entrega final ou devolva com ajustes antes do arquivamento.',
    approveLabel: 'Homologar Entrega',
    rejectLabel: 'Recusar Entrega',
    allowsAdjustment: true
  },
  adjustment_request: {
    label: 'Solicitação de Ajustes',
    description: 'Confirme ou devolva os ajustes propostos para continuar a missão.',
    approveLabel: 'Confirmar Ajustes',
    rejectLabel: 'Devolver',
    allowsAdjustment: true
  },
  knowledge_approval: {
    label: 'Aprovação de Conhecimento',
    description: 'Decida se o aprendizado extraído deve entrar na Biblioteca Arcana.',
    approveLabel: 'Aprovar Conhecimento',
    rejectLabel: 'Descartar',
    allowsAdjustment: true
  },
  mage_ascension: {
    label: 'Ascensão de Mago',
    description: 'Aprove ou recuse a promoção/materialização de um especialista.',
    approveLabel: 'Aprovar Ascensão',
    rejectLabel: 'Recusar',
    allowsAdjustment: false
  },
  contract_change: {
    label: 'Alteração de Contrato',
    description: 'Aprove ou rejeite mudanças em contratos arquiteturais do projeto.',
    approveLabel: 'Aprovar Contrato',
    rejectLabel: 'Rejeitar',
    allowsAdjustment: true
  },
  git_sync: {
    label: 'Sincronização Git',
    description: 'Autorize a sincronização portável da Biblioteca Arcana com o Git.',
    approveLabel: 'Autorizar Sincronização',
    rejectLabel: 'Adiar',
    allowsAdjustment: false
  },
  conflict_resolution: {
    label: 'Resolução de Conflito',
    description: 'Escolha aceitar a reconciliação proposta ou rejeitá-la com observações.',
    approveLabel: 'Aceitar Resolução',
    rejectLabel: 'Rejeitar',
    allowsAdjustment: true
  }
};

export interface InlineInteractionRecord {
  interactionId: string;
  projectId: string;
  missionId?: string | null;
  kind: string;
  surface?: string;
  riskTier: string;
  state: string;
  proposalRevision: number;
  proposalHash: string;
  title: string;
  message: string;
  payload?: Record<string, unknown>;
  mandatory?: boolean;
  decision?: string | null;
  note?: string | null;
  expiresAt?: number;
  derivedExpired?: boolean;
}

export interface InlineCardState {
  interaction: InlineInteractionRecord | null;
  requiresLocalConfirmation?: boolean;
  authorized?: boolean;
  reason?: string | null;
  advisoryNotification?: string | null;
  loading: boolean;
  submitting: boolean;
  note: string;
  feedback: { text: string; tone: 'idle' | 'ok' | 'warn' | 'danger' };
}

const TERMINAL_STATES = new Set(['approved', 'rejected', 'consumed', 'cancelled', 'expired']);

const state: InlineCardState = {
  interaction: null,
  requiresLocalConfirmation: false,
  authorized: false,
  reason: null,
  advisoryNotification: null,
  loading: true,
  submitting: false,
  note: '',
  feedback: { text: 'Carregando decisão...', tone: 'idle' }
};

const app = new App({ name: 'MagicArchive Inline Decision', version: '0.6.0' });

function rootEl(): HTMLElement {
  const el = document.getElementById('ma-root') ?? document.getElementById('app');
  if (!el) throw new Error('Container #ma-root ausente');
  return el;
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function toneForState(itemState: string): 'ok' | 'warn' | 'danger' | 'info' {
  if (itemState === 'approved' || itemState === 'consumed') return 'ok';
  if (itemState === 'rejected' || itemState === 'cancelled' || itemState === 'expired') return 'danger';
  if (itemState === 'awaiting_local_authorization') return 'warn';
  return 'info';
}

function stateLabel(itemState: string): string {
  const labels: Record<string, string> = {
    pending: 'Aguardando decisão',
    awaiting_local_authorization: 'Aguardando confirmação local',
    approved: 'Aprovada',
    rejected: 'Recusada / Ajustes',
    consumed: 'Concluída',
    cancelled: 'Cancelada',
    expired: 'Expirada'
  };
  return labels[itemState] ?? itemState;
}

function isProtectedTier(riskTier: string): boolean {
  return riskTier === 'R2' || riskTier === 'R3' || riskTier === 'R4';
}

function applyToolPayload(raw: unknown) {
  if (!raw || typeof raw !== 'object') return;
  const sc = raw as {
    interaction?: InlineInteractionRecord;
    requiresLocalConfirmation?: boolean;
    authorized?: boolean;
    reason?: string;
    advisoryNotification?: string;
  };
  if (sc.interaction && typeof sc.interaction === 'object') {
    state.interaction = sc.interaction;
    state.loading = false;
    state.requiresLocalConfirmation = Boolean(
      sc.requiresLocalConfirmation || sc.interaction.state === 'awaiting_local_authorization'
    );
    state.authorized = Boolean(sc.authorized || sc.interaction.state === 'approved' || sc.interaction.state === 'consumed');
    if (sc.reason) state.reason = sc.reason;
    if (sc.advisoryNotification) state.advisoryNotification = sc.advisoryNotification;
    if (sc.interaction.note && !state.note) state.note = sc.interaction.note;

    if (state.interaction.state === 'awaiting_local_authorization') {
      state.feedback = {
        text: 'Decisão registrada pela interface; confirme localmente (R2/R3/R4) para liberar a execução.',
        tone: 'warn'
      };
    } else if (TERMINAL_STATES.has(state.interaction.state)) {
      state.feedback = {
        text: `Interação finalizada (${stateLabel(state.interaction.state)}).`,
        tone: state.interaction.state === 'approved' || state.interaction.state === 'consumed' ? 'ok' : 'warn'
      };
    } else {
      state.feedback = { text: 'Pronto para sua decisão.', tone: 'idle' };
    }
  }
}

function extractToolResult(res: unknown, fallbackError: string): Record<string, unknown> {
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

async function rehydrate() {
  if (!state.interaction?.interactionId || !state.interaction?.projectId) return;
  try {
    const res = await app.callServerTool({
      name: 'rc6_inline_get_status',
      arguments: {
        expectedProjectId: state.interaction.projectId,
        interactionId: state.interaction.interactionId
      }
    });
    const sc = extractToolResult(res, 'Resposta inválida ao consultar estado no Core.');
    applyToolPayload(sc);
  } catch (err) {
    state.feedback = {
      text: `Não foi possível reidratar o estado: ${err instanceof Error ? err.message : String(err)}`,
      tone: 'warn'
    };
  }
  render();
}

async function submitDecision(mode: 'approve' | 'reject' | 'adjust') {
  const item = state.interaction;
  if (!item || state.submitting) return;
  if (TERMINAL_STATES.has(item.state) || item.state === 'awaiting_local_authorization') {
    state.feedback = {
      text: `Esta decisão já foi registrada (${stateLabel(item.state)}).`,
      tone: 'warn'
    };
    render();
    return;
  }

  const trimmedNote = state.note.trim();
  const decision: 'approved' | 'rejected' = mode === 'approve' ? 'approved' : 'rejected';
  const finalNote =
    mode === 'adjust'
      ? trimmedNote
        ? `[Ajustes solicitados] ${trimmedNote}`
        : '[Ajustes solicitados] Revisar pontos pendentes antes de prosseguir.'
      : trimmedNote;

  state.submitting = true;
  state.feedback = { text: 'Persistindo decisão no Core...', tone: 'idle' };
  render();

  try {
    const args: Record<string, unknown> = {
      expectedProjectId: item.projectId,
      interactionId: item.interactionId,
      decision,
      expectedRevision: item.proposalRevision,
      expectedProposalHash: item.proposalHash
    };
    if (finalNote) {
      args.note = finalNote;
    }
    const res = await app.callServerTool({
      name: 'rc6_inline_submit_decision',
      arguments: args
    });
    const sc = extractToolResult(res, 'Falha ao persistir decisão no Core.');
    const returned = (sc as { interaction?: InlineInteractionRecord }).interaction;
    if (!returned || returned.state === 'pending') {
      throw new Error('O Core manteve a interação pendente após o envio.');
    }
    applyToolPayload(sc);

    // Advisory notification ONLY AFTER persisted Core state changed (never on failure).
    const notificationText = state.requiresLocalConfirmation
      ? `Preferência registrada na interface para ${item.interactionId}; aguardando confirmação local autenticada para efetivar.`
      : state.advisoryNotification ||
        `Decisão registrada no Core para interação ${item.interactionId} (${decision}).`;
    try {
      await app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text: notificationText }]
      });
    } catch {
      // Advisory notification failure must never discard persisted Core state.
    }
  } catch (err) {
    state.feedback = {
      text: `Falha ao registrar decisão: ${err instanceof Error ? err.message : String(err)}`,
      tone: 'danger'
    };
    await rehydrate();
  } finally {
    state.submitting = false;
    render();
  }
}

function bindEvents() {
  const root = rootEl();
  const noteInput = root.querySelector<HTMLInputElement>('#ma-inline-note');
  if (noteInput) {
    noteInput.addEventListener('input', () => {
      state.note = noteInput.value;
    });
  }

  root.querySelectorAll<HTMLButtonElement>('[data-decision-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.decisionMode;
      if (mode === 'approve' || mode === 'reject' || mode === 'adjust') {
        void submitDecision(mode);
      }
    });
  });

  const refreshBtn = root.querySelector<HTMLButtonElement>('[data-action="rehydrate"]');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      void rehydrate();
    });
  }
}

function render() {
  const item = state.interaction;
  if (!item) {
    rootEl().innerHTML = `
      <div class="ma-shell" data-surface="inline">
        <section class="ma-panel">
          <h2>MagicArchive · Decisão Interativa</h2>
          <div class="ma-empty">${state.loading ? 'Carregando solicitação persistida...' : 'Nenhuma solicitação carregada neste cartão.'}</div>
          <div class="ma-status-bar" role="status" aria-live="polite" data-tone="${esc(state.feedback.tone)}">${esc(state.feedback.text)}</div>
        </section>
      </div>
    `;
    return;
  }

  const meta = INLINE_DECISION_KIND_META[item.kind] ?? {
    label: item.kind,
    description: 'Revise os detalhes abaixo antes de decidir.',
    approveLabel: 'Aprovar',
    rejectLabel: 'Recusar',
    allowsAdjustment: true
  };

  const locked =
    state.submitting ||
    TERMINAL_STATES.has(item.state) ||
    item.state === 'awaiting_local_authorization';

  const protectedNotice =
    isProtectedTier(item.riskTier) &&
    (state.requiresLocalConfirmation || item.state === 'awaiting_local_authorization' || item.state === 'pending');

  const payloadKeys = item.payload ? Object.keys(item.payload) : [];

  rootEl().innerHTML = `
    <div class="ma-shell" data-surface="inline" data-kind="${esc(item.kind)}">
      <section class="ma-panel" aria-label="${esc(meta.label)}">
        <div class="ma-header-actions" style="justify-content: space-between;">
          <div>
            <div class="ma-label">${esc(meta.label)} · Risco ${esc(item.riskTier)} · Revisão #${esc(item.proposalRevision)}</div>
            <h2>${esc(item.title)}</h2>
          </div>
          <span class="ma-pill" data-tone="${esc(toneForState(item.state))}">${esc(stateLabel(item.state))}</span>
        </div>

        <p class="ma-section-desc">${esc(item.message || meta.description)}</p>

        ${protectedNotice ? `
          <div class="ma-card" role="note">
            <div class="ma-label">Proteção de Autoridade Local (${esc(item.riskTier)})</div>
            <div class="ma-row-meta">
              Aprovações protegidas exigem confirmação local autenticada além do clique na interface (nunca confiando apenas em <code>visibility: ["app"]</code>).
            </div>
          </div>
        ` : ''}

        ${payloadKeys.length ? `
          <details class="ma-details">
            <summary>Detalhes da proposta (${payloadKeys.length} campo(s))</summary>
            <div class="ma-list">
              ${payloadKeys.map(k => `
                <div class="ma-row">
                  <div class="ma-row-title">${esc(k)}</div>
                  <div class="ma-row-meta">${esc(typeof item.payload?.[k] === 'string' ? item.payload[k] : JSON.stringify(item.payload?.[k]))}</div>
                </div>
              `).join('')}
            </div>
          </details>
        ` : ''}

        <label class="ma-field" for="ma-inline-note">
          Observação ou ajuste (opcional)
          <input
            id="ma-inline-note"
            type="text"
            placeholder="Descreva ajustes ou justificativa..."
            value="${esc(state.note)}"
            ${locked ? 'disabled' : ''}
          />
        </label>

        <div class="ma-actions">
          <button type="button" class="ma-btn ma-btn-primary" data-decision-mode="approve" ${locked ? 'disabled' : ''}>
            ${esc(meta.approveLabel)}
          </button>
          ${meta.allowsAdjustment ? `
            <button type="button" class="ma-btn" data-decision-mode="adjust" ${locked ? 'disabled' : ''}>
              Solicitar Ajustes
            </button>
          ` : ''}
          <button type="button" class="ma-btn ma-btn-danger" data-decision-mode="reject" ${locked ? 'disabled' : ''}>
            ${esc(meta.rejectLabel)}
          </button>
          <button type="button" class="ma-btn" data-action="rehydrate" ${state.submitting ? 'disabled' : ''}>
            Atualizar
          </button>
        </div>

        <div class="ma-status-bar" role="status" aria-live="polite" data-tone="${esc(state.feedback.tone)}">
          ${esc(state.feedback.text)}
        </div>
      </section>
    </div>
  `;

  bindEvents();
}

// Register handlers BEFORE app.connect() per Antigravity MCP Apps contract
app.ontoolinput = ({ arguments: args }) => {
  if (args && typeof args === 'object' && !state.interaction) {
    state.loading = true;
    render();
  }
};

app.ontoolresult = result => {
  const sc = (result as { structuredContent?: unknown })?.structuredContent;
  if (sc) {
    applyToolPayload(sc);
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
    if (state.interaction?.interactionId) {
      await rehydrate();
    }
  } catch (err) {
    state.loading = false;
    state.feedback = {
      text: `Aguardando host MCP: ${err instanceof Error ? err.message : String(err)}`,
      tone: 'warn'
    };
    render();
  }
}

void boot();
