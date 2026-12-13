import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

interface ApprovalPayload {
  requestId?: string;
  title?: string;
  message?: string;
  status?: string;
}

const titleEl = document.getElementById('title') as HTMLElement;
const messageEl = document.getElementById('message') as HTMLElement;
const noteInput = document.getElementById('note') as HTMLInputElement;
const approveBtn = document.getElementById('approve-btn') as HTMLButtonElement;
const rejectBtn = document.getElementById('reject-btn') as HTMLButtonElement;
const statusEl = document.getElementById('status') as HTMLElement;
const metaEl = document.getElementById('meta') as HTMLElement;

let currentRequestId = '';
let submitted = false;

const app = new App({ name: 'MagicArchive MCP App PoC', version: '1.0.0' }, {});

function setStatus(text: string, variant: 'idle' | 'approved' | 'rejected' | 'error') {
  statusEl.textContent = text;
  statusEl.dataset.variant = variant;
}

function renderPayload(payload?: ApprovalPayload) {
  if (!payload) return;
  if (payload.requestId) {
    currentRequestId = payload.requestId;
  }
  if (payload.title) {
    titleEl.textContent = payload.title;
  }
  if (payload.message) {
    messageEl.textContent = payload.message;
  }
}

app.ontoolinput = ({ arguments: args }) => {
  if (args && typeof args === 'object' && 'requestId' in args && typeof args.requestId === 'string') {
    currentRequestId = args.requestId;
  }
};

app.ontoolresult = (result) => {
  const sc = (result as { structuredContent?: ApprovalPayload })?.structuredContent;
  if (sc) {
    renderPayload(sc);
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function submitDecision(decision: 'approved' | 'rejected') {
  if (submitted) return;
  submitted = true;
  approveBtn.disabled = true;
  rejectBtn.disabled = true;
  noteInput.disabled = true;
  setStatus('Enviando decisão ao servidor MCP...', 'idle');

  const note = noteInput.value.trim();
  const hostCapabilities = app.getHostCapabilities() ?? {};
  const hostContext = app.getHostContext() ?? {};

  try {
    const res = await app.callServerTool({
      name: 'submit_approval_decision',
      arguments: {
        requestId: currentRequestId || 'unknown',
        decision,
        note,
        hostCapabilities,
        hostContext: {
          theme: hostContext.theme,
          platform: hostContext.platform,
          displayMode: hostContext.displayMode,
          locale: hostContext.locale,
          timeZone: hostContext.timeZone,
          containerDimensions: hostContext.containerDimensions,
        },
      },
    });

    if (res.isError) {
      throw new Error('O servidor MCP retornou erro ao registrar a decisão.');
    }

    const label = decision === 'approved' ? 'Aprovado' : 'Recusado';
    const noteSuffix = note ? ` — Observação: "${note}"` : '';
    setStatus(`Decisão registrada no servidor MCP: ${label}${noteSuffix}`, decision);

    if (hostCapabilities && 'message' in hostCapabilities && hostCapabilities.message) {
      try {
        await app.sendMessage({
          role: 'user',
          content: [
            {
              type: 'text',
              text: `[MCP App PoC] Cliquei em "${decision === 'approved' ? 'Aprovar' : 'Recusar'}" na solicitação ${currentRequestId}.${note ? ` Observação: ${note}` : ''}`,
            },
          ],
        });
      } catch {
        // Non-fatal if sendMessage is not permitted
      }
    }
  } catch (err) {
    submitted = false;
    approveBtn.disabled = false;
    rejectBtn.disabled = false;
    noteInput.disabled = false;
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Falha ao enviar decisão: ${msg}`, 'error');
  }
}

approveBtn.addEventListener('click', () => {
  void submitDecision('approved');
});

rejectBtn.addEventListener('click', () => {
  void submitDecision('rejected');
});

async function boot() {
  await app.connect();
  const ctx = app.getHostContext();
  const caps = app.getHostCapabilities();

  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  const capNames = caps ? Object.keys(caps).filter((k) => Boolean((caps as Record<string, unknown>)[k])) : [];
  metaEl.textContent = `Modo: ${ctx?.displayMode ?? 'inline'} | Plataforma: ${ctx?.platform ?? 'web'} | Capacidades: ${capNames.join(', ') || 'nenhuma'}`;
}

void boot();
