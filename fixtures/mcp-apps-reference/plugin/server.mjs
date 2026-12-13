import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const INLINE_URI = 'ui://mcp-app-poc/approval.html';
const DESK_URI = 'ui://mcp-app-poc/archmage-desk.html';
const LIBRARY_URI = 'ui://mcp-app-poc/arcane-library.html';
const MIME_TYPE = 'text/html;profile=mcp-app';

function parseDataDir() {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--data-dir=')) {
      return arg.slice('--data-dir='.length);
    }
  }
  return path.join(__dirname, '.data');
}

const DATA_DIR = parseDataDir();
const STATE_FILE = path.join(DATA_DIR, 'state.json');

function defaultDeskState() {
  return {
    projectName: 'DemoProject',
    missionId: 'poc-mission-01',
    missionState: 'Aguardando revisão de etapa',
    stepId: 'etapa-01',
    stepDecision: null,
    stepDecidedAt: null,
    progress: 60,
    revision: 1,
    updatedAt: new Date().toISOString(),
    agents: [
      { id: 'ag-1', name: 'Artífice de Combate (Fictício)', role: 'Implementação', status: 'Em execução' },
      { id: 'ag-2', name: 'Guardião de Contratos (Fictício)', role: 'Verificação', status: 'Aguardando' },
      { id: 'ag-3', name: 'Sentinela de Ciclo (Fictício)', role: 'Revisão Semântica', status: 'Concluído' },
    ],
    history: [],
    lastHostCapabilities: null,
    lastHostContext: null,
  };
}

function defaultLibraryState() {
  return {
    settings: {
      logLevel: 'info',
      maxConcurrentWorkers: 2,
      enableVisualNotifications: true,
      notes: 'Configuração inicial fictícia',
    },
    savedAt: null,
    lastHostCapabilities: null,
    lastHostContext: null,
    catalog: {
      magos: [
        { id: 'm1', title: 'Arquimago Coordenador (Fictício)', summary: 'Orquestra missões e delegações de teste.', details: 'Item fictício para validar navegação e painel de detalhes na superfície Global.' },
        { id: 'm2', title: 'Artífice de UI (Fictício)', summary: 'Constrói interfaces MCP Apps.', details: 'Item fictício representando um especialista em interfaces interativas.' },
      ],
      skills: [
        { id: 's1', title: 'Sentinela de Referências (Fictício)', summary: 'Valida integridade semântica.', details: 'Skill fictícia usada apenas para demonstrar busca e filtragem na Biblioteca Arcana.' },
        { id: 's2', title: 'Guardião de Contratos (Fictício)', summary: 'Executa checagens determinísticas.', details: 'Skill fictícia de verificação determinística.' },
      ],
      conhecimentos: [
        { id: 'c1', title: 'Protocolo MCP Apps (SEP-1865)', summary: 'Especificação de iframes isolados sobre JSON-RPC.', details: 'Usa resourceUri ui://, MIME text/html;profile=mcp-app e SDK @modelcontextprotocol/ext-apps.' },
        { id: 'c2', title: 'Superfícies do Antigravity', summary: 'Inline Chat, Side Panel (aux_pane) e Global.', details: 'Global não possui conversa associada, portanto omite message e updateModelContext.' },
      ],
    },
  };
}

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      return {
        requests: parsed.requests || {},
        latestRequestId: parsed.latestRequestId || null,
        desk: parsed.desk || defaultDeskState(),
        library: parsed.library || defaultLibraryState(),
      };
    }
  } catch {
    // ignore corrupted state
  }
  return {
    requests: {},
    latestRequestId: null,
    desk: defaultDeskState(),
    library: defaultLibraryState(),
  };
}

function saveState(state) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

const server = new Server(
  {
    name: 'mcp-app-poc',
    version: '1.1.0',
  },
  {
    capabilities: {
      tools: {},
      resources: {},
    },
  }
);

server.setRequestHandler(ListResourcesRequestSchema, async () => {
  return {
    resources: [
      {
        uri: INLINE_URI,
        name: 'MagicArchive — Teste de interação nativa',
        description: 'Interface HTML interativa MCP Apps para prova de conceito Inline Chat',
        mimeType: MIME_TYPE,
        _meta: { ui: { prefersBorder: true } },
      },
      {
        uri: DESK_URI,
        name: 'Mesa do Arquimago (PoC aux_pane)',
        description: 'Interface interativa MCP Apps para Side Panel (aux_pane)',
        mimeType: MIME_TYPE,
        _meta: { ui: { prefersBorder: false } },
      },
      {
        uri: LIBRARY_URI,
        name: 'Biblioteca Arcana (PoC global)',
        description: 'Interface interativa MCP Apps para superfície Global',
        mimeType: MIME_TYPE,
        _meta: { ui: { prefersBorder: false } },
      },
    ],
  };
});

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const map = {
    [INLINE_URI]: { file: 'approval.html', prefersBorder: true },
    [DESK_URI]: { file: 'archmage-desk.html', prefersBorder: false },
    [LIBRARY_URI]: { file: 'arcane-library.html', prefersBorder: false },
  };
  const entry = map[request.params.uri];
  if (!entry) {
    throw new Error(`Unknown resource: ${request.params.uri}`);
  }
  const htmlPath = path.join(__dirname, 'dist', entry.file);
  const html = fs.readFileSync(htmlPath, 'utf8');
  return {
    contents: [
      {
        uri: request.params.uri,
        mimeType: MIME_TYPE,
        text: html,
        _meta: { ui: { prefersBorder: entry.prefersBorder } },
      },
    ],
  };
});

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      // --- INLINE CHAT (PRESERVADO) ---
      {
        name: 'show_inline_approval',
        title: 'MagicArchive — Teste de interação nativa',
        description:
          'Exibe uma solicitação fictícia de aprovação interativa diretamente no Inline Chat via MCP Apps.',
        inputSchema: {
          type: 'object',
          properties: {
            requestId: {
              type: 'string',
              description: 'Identificador opcional da solicitação de teste.',
            },
          },
          additionalProperties: false,
        },
        _meta: {
          ui: {
            resourceUri: INLINE_URI,
          },
        },
      },
      {
        name: 'submit_approval_decision',
        title: 'Registrar decisão de aprovação',
        description: 'Recebe a decisão real do usuário clicada na interface MCP App (idempotente).',
        inputSchema: {
          type: 'object',
          properties: {
            requestId: { type: 'string' },
            decision: { type: 'string', enum: ['approved', 'rejected'] },
            note: { type: 'string' },
            hostCapabilities: { type: 'object' },
            hostContext: { type: 'object' },
          },
          required: ['requestId', 'decision'],
        },
        _meta: {
          ui: {
            visibility: ['app'],
          },
        },
      },
      {
        name: 'get_approval_status',
        title: 'Consultar status da aprovação',
        description:
          'Consulta no servidor MCP a decisão registrada pelo usuário na interface interativa Inline Chat.',
        inputSchema: {
          type: 'object',
          properties: {
            requestId: {
              type: 'string',
              description: 'Identificador opcional da solicitação. Se omitido, retorna a mais recente.',
            },
          },
          additionalProperties: false,
        },
      },

      // --- TESTE 1: SIDE PANEL (aux_pane) ---
      {
        name: 'open_archmage_desk',
        title: 'Mesa do Arquimago (PoC)',
        description:
          'Abre ou atualiza a Mesa do Arquimago simplificada no painel lateral (aux_pane). Todos os argumentos são opcionais.',
        inputSchema: {
          type: 'object',
          properties: {
            missionState: { type: 'string', description: 'Estado opcional para atualizar a missão.' },
            progress: { type: 'number', description: 'Progresso opcional (0-100).' },
            resetStep: { type: 'boolean', description: 'Se true, reinicia a etapa atual para pendente.' },
          },
          additionalProperties: false,
        },
        _meta: {
          ui: {
            resourceUri: DESK_URI,
          },
          'com.google.antigravity/ui': {
            entrypoints: [
              { type: 'aux_pane', title: 'Mesa do Arquimago (PoC)' },
            ],
          },
        },
      },
      {
        name: 'desk_action',
        title: 'Executar ação na Mesa do Arquimago',
        description: 'App-only tool para atualizar, aprovar ou cancelar etapa na Mesa do Arquimago.',
        inputSchema: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['refresh', 'approve', 'cancel'] },
            hostCapabilities: { type: 'object' },
            hostContext: { type: 'object' },
          },
          required: ['action'],
        },
        _meta: {
          ui: {
            visibility: ['app'],
          },
        },
      },
      {
        name: 'get_desk_status',
        title: 'Consultar status da Mesa do Arquimago',
        description: 'Consulta o estado persistido da Mesa do Arquimago no servidor MCP.',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },

      // --- TESTE 2: SUPERFÍCIE GLOBAL ---
      {
        name: 'open_arcane_library',
        title: 'Biblioteca Arcana (PoC)',
        description:
          'Abre a Biblioteca Arcana simplificada na superfície Global (sidebar). Todos os argumentos são opcionais.',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
        _meta: {
          ui: {
            resourceUri: LIBRARY_URI,
          },
          'com.google.antigravity/ui': {
            entrypoints: [
              { type: 'global', title: 'Biblioteca Arcana (PoC)' },
            ],
          },
        },
      },
      {
        name: 'library_get_data',
        title: 'Carregar dados da Biblioteca Arcana',
        description: 'App-only tool para carregar catálogo fictício e configurações salvas.',
        inputSchema: {
          type: 'object',
          properties: {
            hostCapabilities: { type: 'object' },
            hostContext: { type: 'object' },
          },
        },
        _meta: {
          ui: {
            visibility: ['app'],
          },
        },
      },
      {
        name: 'library_save_settings',
        title: 'Salvar configurações da Biblioteca Arcana',
        description: 'App-only tool para persistir configurações editáveis de teste.',
        inputSchema: {
          type: 'object',
          properties: {
            settings: { type: 'object' },
            hostCapabilities: { type: 'object' },
            hostContext: { type: 'object' },
          },
          required: ['settings'],
        },
        _meta: {
          ui: {
            visibility: ['app'],
          },
        },
      },
      {
        name: 'get_library_settings',
        title: 'Consultar configurações da Biblioteca Arcana',
        description: 'Consulta as configurações persistidas da Biblioteca Arcana no servidor MCP.',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },

      // --- TESTE 4: ELICITATION & CAPACIDADES DO HOST ---
      {
        name: 'get_host_mcp_capabilities',
        title: 'Inspecionar capacidades MCP do host',
        description:
          'Retorna clientCapabilities e clientVersion anunciados pelo host Antigravity no handshake initialize do MCP (incluindo verificação de elicitation).',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },
      {
        name: 'test_mcp_elicitation',
        title: 'Teste de MCP Elicitation (PoC)',
        description:
          'Executa uma solicitação oficial MCP Elicitation (form) não sensível com confirmação e campos simples.',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;
  const state = loadState();

  // --- INLINE CHAT ---
  if (name === 'show_inline_approval') {
    const requestedId =
      typeof args.requestId === 'string' && args.requestId.trim()
        ? args.requestId.trim()
        : `req-${crypto.randomBytes(4).toString('hex')}`;

    const existing = state.requests[requestedId];
    if (existing) {
      return {
        content: [
          {
            type: 'text',
            text: `Solicitação ${requestedId} reaberta (estado atual: ${existing.status}).`,
          },
        ],
        structuredContent: {
          requestId: existing.requestId,
          title: existing.title,
          message: existing.message,
          status: existing.status,
          decision: existing.decision,
          note: existing.note,
          decidedAt: existing.decidedAt,
        },
      };
    }

    const record = {
      requestId: requestedId,
      title: 'MagicArchive — Teste de interação nativa.',
      message:
        'Esta é uma solicitação fictícia de aprovação para comprovar o suporte nativo a interfaces interativas MCP Apps no Inline Chat do Antigravity.',
      status: 'pending',
      createdAt: new Date().toISOString(),
      decision: null,
      note: '',
      decidedAt: null,
      duplicateAttempts: 0,
      hostCapabilities: null,
      hostContext: null,
    };

    state.requests[requestedId] = record;
    state.latestRequestId = requestedId;
    saveState(state);

    return {
      content: [
        {
          type: 'text',
          text: `Interface interativa MCP Apps renderizada para a solicitação ${requestedId}. Aguardando decisão do usuário (Aprovar ou Recusar).`,
        },
      ],
      structuredContent: {
        requestId: record.requestId,
        title: record.title,
        message: record.message,
        status: record.status,
      },
    };
  }

  if (name === 'submit_approval_decision') {
    const requestId = String(args.requestId || state.latestRequestId || '');
    const decision = args.decision === 'approved' ? 'approved' : 'rejected';
    const note = typeof args.note === 'string' ? args.note : '';
    const now = new Date().toISOString();

    const existing = state.requests[requestId] || {
      requestId,
      title: 'MagicArchive — Teste de interação nativa.',
      createdAt: now,
      status: 'pending',
      decision: null,
      duplicateAttempts: 0,
    };

    // Idempotência (Teste 3): impede sobrescrever decisão já registrada
    if (existing.decision) {
      existing.duplicateAttempts = (existing.duplicateAttempts || 0) + 1;
      state.requests[requestId] = existing;
      saveState(state);
      return {
        content: [
          {
            type: 'text',
            text: `Solicitação ${requestId} já foi respondida anteriormente como '${existing.decision}' em ${existing.decidedAt}. Tentativa duplicada bloqueada (#${existing.duplicateAttempts}).`,
          },
        ],
        structuredContent: {
          ok: false,
          alreadyDecided: true,
          requestId,
          decision: existing.decision,
          note: existing.note,
          decidedAt: existing.decidedAt,
          duplicateAttempts: existing.duplicateAttempts,
        },
      };
    }

    const updated = {
      ...existing,
      status: decision,
      decision,
      note,
      decidedAt: now,
      hostCapabilities: args.hostCapabilities ?? null,
      hostContext: args.hostContext ?? null,
    };

    state.requests[requestId] = updated;
    state.latestRequestId = requestId;
    saveState(state);

    return {
      content: [
        {
          type: 'text',
          text: `Decisão '${decision}' registrada para ${requestId} em ${now}.`,
        },
      ],
      structuredContent: {
        ok: true,
        alreadyDecided: false,
        requestId,
        decision,
        note,
        decidedAt: now,
      },
    };
  }

  if (name === 'get_approval_status') {
    const targetId =
      typeof args.requestId === 'string' && args.requestId.trim()
        ? args.requestId.trim()
        : state.latestRequestId;

    const record = targetId ? state.requests[targetId] : null;
    if (!record) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ found: false, message: 'Nenhuma solicitação encontrada.' }, null, 2),
          },
        ],
      };
    }

    return {
      content: [{ type: 'text', text: JSON.stringify({ found: true, record }, null, 2) }],
      structuredContent: { found: true, record },
    };
  }

  // --- TESTE 1: SIDE PANEL (aux_pane) ---
  if (name === 'open_archmage_desk') {
    const desk = state.desk || defaultDeskState();
    if (typeof args.missionState === 'string' && args.missionState.trim()) {
      desk.missionState = args.missionState.trim();
    }
    if (typeof args.progress === 'number' && Number.isFinite(args.progress)) {
      desk.progress = Math.max(0, Math.min(100, Math.round(args.progress)));
    }
    if (args.resetStep === true) {
      desk.stepDecision = null;
      desk.stepDecidedAt = null;
      desk.missionState = 'Aguardando revisão de etapa';
      desk.progress = 60;
    }
    desk.revision = (desk.revision || 0) + 1;
    desk.updatedAt = new Date().toISOString();
    state.desk = desk;
    saveState(state);

    return {
      content: [
        {
          type: 'text',
          text: `Mesa do Arquimago (PoC aux_pane) aberta/atualizada (revisão ${desk.revision}, estado: ${desk.missionState}, progresso: ${desk.progress}%).`,
        },
      ],
      structuredContent: desk,
    };
  }

  if (name === 'desk_action') {
    const desk = state.desk || defaultDeskState();
    const action = String(args.action || 'refresh');
    const now = new Date().toISOString();

    if (args.hostCapabilities) desk.lastHostCapabilities = args.hostCapabilities;
    if (args.hostContext) desk.lastHostContext = args.hostContext;

    let feedback = 'Estado atualizado a partir do servidor MCP.';
    let alreadyDecided = false;

    if (action === 'approve') {
      if (desk.stepDecision) {
        alreadyDecided = true;
        feedback = `Etapa já decidida anteriormente como '${desk.stepDecision}' em ${desk.stepDecidedAt}. Ação duplicada ignorada.`;
      } else {
        desk.stepDecision = 'approved';
        desk.stepDecidedAt = now;
        desk.missionState = 'Etapa aprovada pelo usuário';
        desk.progress = 85;
        desk.agents[1].status = 'Em execução';
        desk.revision += 1;
        desk.updatedAt = now;
        desk.history.push({ action: 'approve', at: now });
        feedback = `Etapa aprovada e persistida no servidor em ${now}.`;
      }
    } else if (action === 'cancel') {
      if (desk.stepDecision) {
        alreadyDecided = true;
        feedback = `Etapa já decidida anteriormente como '${desk.stepDecision}' em ${desk.stepDecidedAt}. Ação duplicada ignorada.`;
      } else {
        desk.stepDecision = 'cancelled';
        desk.stepDecidedAt = now;
        desk.missionState = 'Etapa cancelada pelo usuário';
        desk.progress = 20;
        desk.agents[0].status = 'Pausado';
        desk.revision += 1;
        desk.updatedAt = now;
        desk.history.push({ action: 'cancel', at: now });
        feedback = `Etapa cancelada e persistida no servidor em ${now}.`;
      }
    } else {
      desk.updatedAt = now;
      desk.history.push({ action: 'refresh', at: now });
    }

    state.desk = desk;
    saveState(state);

    return {
      content: [{ type: 'text', text: feedback }],
      structuredContent: {
        ...desk,
        feedback,
        alreadyDecided,
      },
    };
  }

  if (name === 'get_desk_status') {
    return {
      content: [{ type: 'text', text: JSON.stringify(state.desk, null, 2) }],
      structuredContent: state.desk,
    };
  }

  // --- TESTE 2: SUPERFÍCIE GLOBAL ---
  if (name === 'open_arcane_library') {
    return {
      content: [
        {
          type: 'text',
          text: 'Biblioteca Arcana (PoC Global) pronta para renderização.',
        },
      ],
      structuredContent: state.library,
    };
  }

  if (name === 'library_get_data') {
    const lib = state.library || defaultLibraryState();
    if (args.hostCapabilities) lib.lastHostCapabilities = args.hostCapabilities;
    if (args.hostContext) lib.lastHostContext = args.hostContext;
    state.library = lib;
    saveState(state);

    return {
      content: [{ type: 'text', text: 'Dados da Biblioteca Arcana carregados.' }],
      structuredContent: lib,
    };
  }

  if (name === 'library_save_settings') {
    const lib = state.library || defaultLibraryState();
    const incoming = args.settings && typeof args.settings === 'object' ? args.settings : {};
    lib.settings = {
      ...lib.settings,
      ...incoming,
    };
    lib.savedAt = new Date().toISOString();
    if (args.hostCapabilities) lib.lastHostCapabilities = args.hostCapabilities;
    if (args.hostContext) lib.lastHostContext = args.hostContext;
    state.library = lib;
    saveState(state);

    return {
      content: [{ type: 'text', text: `Configurações salvas em ${lib.savedAt}.` }],
      structuredContent: {
        ok: true,
        savedAt: lib.savedAt,
        settings: lib.settings,
      },
    };
  }

  if (name === 'get_library_settings') {
    const lib = state.library || defaultLibraryState();
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              settings: lib.settings,
              savedAt: lib.savedAt,
              lastHostCapabilities: lib.lastHostCapabilities,
              lastHostContext: lib.lastHostContext,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  // --- TESTE 4: ELICITATION & CAPACIDADES DO HOST ---
  if (name === 'get_host_mcp_capabilities') {
    const clientCapabilities = server.getClientCapabilities() || {};
    const clientVersion = server.getClientVersion() || null;
    const supportsElicitation = Boolean(clientCapabilities && 'elicitation' in clientCapabilities && clientCapabilities.elicitation);

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              clientVersion,
              clientCapabilities,
              supportsElicitation,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'test_mcp_elicitation') {
    const result = await server.elicitInput({
      message:
        'MagicArchive PoC — Confirmação não sensível via MCP Elicitation: confirme se deseja aprovar este formulário de teste e informe uma etiqueta opcional.',
      requestedSchema: {
        type: 'object',
        properties: {
          confirmar: {
            type: 'boolean',
            title: 'Confirmar execução do teste fictício',
            default: true,
          },
          etiqueta: {
            type: 'string',
            title: 'Etiqueta opcional de teste',
            description: 'Texto livre não sensível para validar o retorno do formulário.',
          },
          prioridade: {
            type: 'string',
            title: 'Prioridade fictícia',
            enum: ['baixa', 'media', 'alta'],
            default: 'media',
          },
        },
        required: ['confirmar'],
      },
    });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ elicitationResult: result }, null, 2),
        },
      ],
      structuredContent: { elicitationResult: result },
    };
  }

  throw new Error(`Unknown tool: ${name}`);
});

const transport = new StdioServerTransport();
await server.connect(transport);
