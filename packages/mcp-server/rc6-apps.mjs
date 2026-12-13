import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INLINE_DECISION_KINDS } from '../native-interaction/surface-router.mjs';
import { MCP_APP_MIME_TYPE } from '../native-interaction/ui-bundle-builder.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const DEFAULT_AUX_HTML_PATH = join(repoRoot, 'packages', 'mcp-server', 'rc6-aux-pane.html');
const DEFAULT_INLINE_HTML_PATH = join(repoRoot, 'packages', 'mcp-server', 'rc6-inline-card.html');

export const RC6_AUX_PANE_URI = 'ui://magicarchive/rc6-aux-pane.html';
export const RC6_INLINE_CARD_URI = 'ui://magicarchive/rc6-inline-card.html';
export const RC6_AUX_TOOL_NAMES = ['open_magicarchive_panel'];
export const RC6_APP_ONLY_TOOL_NAMES = ['rc6_aux_pane_hydrate', 'rc6_aux_pane_action'];
export const RC6_INLINE_TOOL_NAMES = ['present_inline_decision'];
export const RC6_INLINE_APP_ONLY_TOOL_NAMES = ['rc6_inline_submit_decision', 'rc6_inline_get_status'];

const VALID_TABS = new Set([
  'desk',
  'library',
  'academy',
  'council',
  'forge',
  'observatory',
  'settings',
  'diagnostics',
  'recovery'
]);

export function rc6AuxPaneTools(projectId = null) {
  return [
    {
      name: 'open_magicarchive_panel',
      title: 'MagicArchive · Mesa do Arquimago',
      description:
        'Abre ou atualiza a aplicação unificada do MagicArchive no painel lateral (aux_pane). Todos os parâmetros são opcionais.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: {
            type: 'string',
            ...(projectId ? { enum: [projectId] } : {}),
            description: 'Identificador opcional do projeto autorizado.'
          },
          tab: {
            type: 'string',
            enum: [...VALID_TABS],
            description: 'Aba inicial opcional do painel lateral.'
          },
          missionId: {
            type: 'string',
            description: 'Identificador opcional da missão em foco.'
          }
        },
        additionalProperties: false
      },
      _meta: {
        ui: { resourceUri: RC6_AUX_PANE_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'MagicArchive · Mesa do Arquimago' }
          ]
        }
      }
    }
  ];
}

export function rc6AppOnlyTools(projectId = null) {
  const appMeta = { ui: { visibility: ['app'] } };
  const projectProp = {
    type: 'string',
    ...(projectId ? { enum: [projectId] } : {}),
    description: 'Identificador opcional do projeto autorizado.'
  };
  return [
    {
      name: 'rc6_aux_pane_hydrate',
      title: 'Hidratar painel lateral RC6',
      description: 'App-only tool para carregar estado completo das 9 áreas do MagicArchive a partir do Core.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: projectProp,
          tab: { type: 'string', enum: [...VALID_TABS] }
        },
        additionalProperties: false
      },
      _meta: appMeta
    },
    {
      name: 'rc6_aux_pane_action',
      title: 'Executar ação do painel lateral RC6',
      description: 'App-only tool para executar ações interativas seguras no Core a partir da UI do aux_pane.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: projectProp,
          action: {
            type: 'string',
            enum: ['refresh', 'reconcile_safe', 'submit_interaction', 'request_settings_change']
          },
          payload: { type: 'object' }
        },
        required: ['action'],
        additionalProperties: false
      },
      _meta: appMeta
    }
  ];
}

export function rc6AuxPaneResource() {
  return {
    uri: RC6_AUX_PANE_URI,
    name: 'MagicArchive · Mesa do Arquimago (RC6 aux_pane)',
    description: 'Aplicação única persistente MCP Apps para o painel lateral (aux_pane)',
    mimeType: MCP_APP_MIME_TYPE,
    _meta: { ui: { prefersBorder: false } }
  };
}

export function readRc6AuxPaneResource({ htmlPath = DEFAULT_AUX_HTML_PATH } = {}) {
  if (!existsSync(htmlPath)) {
    throw Error(`RC6_AUX_PANE_HTML_MISSING: run node scripts/build-rc6-mcp-apps.mjs (${htmlPath})`);
  }
  const html = readFileSync(htmlPath, 'utf8');
  return {
    contents: [
      {
        uri: RC6_AUX_PANE_URI,
        mimeType: MCP_APP_MIME_TYPE,
        text: html,
        _meta: { ui: { prefersBorder: false } }
      }
    ]
  };
}

function buildUnboundState({ projects = [], tab = 'desk' } = {}) {
  return {
    projectId: null,
    projectLabel: projects[0]?.label || 'Nenhum projeto ativo selecionado',
    projects,
    activeTab: VALID_TABS.has(tab) ? tab : 'desk',
    readiness: {
      status: 'needs_consent',
      score: 0,
      summary: projects.length
        ? 'Selecione um projeto autorizado acima para carregar a Mesa do Arquimago.'
        : 'Nenhum projeto autorizado ainda. Abra um workspace e confirme o consentimento inicial com o Arquimago.',
      foundationPreserved: true,
      dimensions: []
    },
    specialists: [],
    library: { magosCount: 0, skillsCount: 0, dossiersCount: 0, portableIdentityState: 'uninitialized', gitSyncState: 'not_applicable', entries: [] },
    academy: { proposalsCount: 0, genealogyNodes: 0, items: [] },
    council: { openQuestions: [], pendingInteractions: [] },
    forge: { sandboxConfigured: false, tools: [] },
    observatory: { missionsTotal: 0, configuredWorkers: 1, effectiveWorkers: 1, profile: 'balanceado', eventsRecorded: 0 },
    recovery: {
      hydratedAt: new Date().toISOString(),
      activeCount: 0,
      awaitingLocalCount: 0,
      expiredCount: 0,
      coreOnline: true,
      authenticatedDashboardHint: 'Use o atalho autenticado do Menu Iniciar ou scripts/open-authenticated-ui.mjs quando precisar da contingência web.'
    }
  };
}

export async function handleRc6AuxPaneHydrate(
  args = {},
  { projectId = null, projectLabel = null, projects = [], callCoreApi = null } = {}
) {
  const tab = VALID_TABS.has(args?.tab) ? args.tab : 'desk';
  if (!projectId || !callCoreApi) {
    const state = buildUnboundState({ projects, tab });
    return {
      content: [{ type: 'text', text: state.readiness.summary }],
      structuredContent: state
    };
  }

  const q = `?project=${encodeURIComponent(projectId)}`;
  const safeGet = async path => {
    try { return await callCoreApi(path); } catch { return null; }
  };

  const [reconciliation, desk, catalog, hydration, settings, forge, diagnostics, snapshot] = await Promise.all([
    safeGet(`/api/v1/reconciliation/status${q}`),
    safeGet(`/api/v1/portal/desk${q}`),
    safeGet(`/api/catalog${q}`),
    safeGet(`/api/v1/interactions/hydrate${q}`),
    safeGet(`/api/v1/settings/operational${q}`),
    safeGet(`/api/v1/tool-forge${q}`),
    safeGet(`/api/v1/diagnostics/report${q}`),
    safeGet(`/api/snapshot${q}`)
  ]);

  const catalogAgents = Array.isArray(catalog?.agents)
    ? catalog.agents
    : Array.isArray(desk?.catalog?.agents)
      ? desk.catalog.agents
      : [];
  const activeSpecialists = catalogAgents
    .filter(a => (a.state ?? 'active') === 'active' && a.origin !== 'general' && a.layer !== 'general')
    .map(a => ({
      id: a.id,
      title: a.title || a.id,
      role: a.role || 'especialista',
      state: a.state || 'active',
      origin: a.origin
    }));

  const missionsList = Array.isArray(desk?.missions?.items) ? desk.missions.items : [];
  const activeMission = missionsList.find(m => !['archived', 'validated', 'cancelled'].includes(m.state)) ?? missionsList[0] ?? null;

  const dimensions = [];
  if (reconciliation) {
    dimensions.push(
      { id: 'foundation', label: 'Fundação', status: reconciliation.foundation.stage, detail: reconciliation.foundation.completed ? 'Concluída e preservada' : `Estágio: ${reconciliation.foundation.stage}` },
      { id: 'library', label: 'Biblioteca & Identidade Portátil', status: reconciliation.library.portableIdentity.state, detail: `${reconciliation.library.dossiersCount} dossiê(s) · Identidade ${reconciliation.library.portableIdentity.state}` },
      { id: 'mages', label: 'Especialistas / Custom Agents', status: reconciliation.mages.unprojectedActiveIds.length ? 'needs_consent' : 'ready', detail: `${reconciliation.mages.projectSpecialistsCount} especialista(s) do projeto · ${reconciliation.mages.materializedAgentsCount} agente(s) materializado(s)` },
      { id: 'git', label: 'Sincronização Git', status: reconciliation.git.gitLibrarySyncState, detail: reconciliation.git.isGitRepo ? `Branch ${reconciliation.git.branch || 'HEAD'} · ${reconciliation.git.gitLibrarySyncState}` : 'Repositório Git não detectado' },
      { id: 'unity', label: 'Integração Unity', status: reconciliation.unity.status, detail: reconciliation.unity.isUnityProject ? `Editor ${reconciliation.unity.editorVersion || 'desconhecido'} · ${reconciliation.unity.status}` : 'Projeto não-Unity (não bloqueante)' }
    );
  }

  const libraryEntries = [
    ...activeSpecialists.map(s => ({ id: s.id, kind: 'Mago', title: s.title, summary: `Papel: ${s.role}` })),
    ...(Array.isArray(desk?.temporaryMages?.items) ? desk.temporaryMages.items.map(t => ({ id: t.temporaryId || t.id, kind: 'Temporário', title: t.title || t.temporaryId, summary: t.state || 'em missão' })) : [])
  ];

  const pendingInteractions = [
    ...(hydration?.active ?? []),
    ...(hydration?.awaitingLocalAuthorization ?? [])
  ];

  const state = {
    projectId,
    projectLabel: projectLabel || projects.find(p => p.projectId === projectId)?.label || projectId,
    projects,
    activeTab: tab,
    readiness: {
      status: reconciliation?.readiness?.status ?? 'ready',
      score: reconciliation?.readiness?.score ?? 100,
      summary: reconciliation?.readiness?.summary ?? 'Projeto ativo.',
      foundationPreserved: reconciliation?.foundation?.preserved ?? true,
      activeSpecialistsCount: activeSpecialists.length,
      dimensions,
      missingConfigs: reconciliation?.missingConfigs ?? []
    },
    mission: activeMission
      ? {
          missionId: activeMission.missionId,
          objective: activeMission.objective || activeMission.title || activeMission.missionId,
          state: activeMission.state,
          progressPercent: Number(activeMission.progressPercent ?? 0)
        }
      : null,
    specialists: activeSpecialists,
    library: {
      magosCount: activeSpecialists.length,
      skillsCount: reconciliation?.mages?.skillsCount ?? 0,
      dossiersCount: reconciliation?.library?.dossiersCount ?? 0,
      portableIdentityState: reconciliation?.library?.portableIdentity?.state ?? 'uninitialized',
      gitSyncState: reconciliation?.git?.gitLibrarySyncState ?? 'not_applicable',
      entries: libraryEntries
    },
    academy: {
      proposalsCount: desk?.learning?.items?.length ?? 0,
      genealogyNodes: desk?.genealogy?.nodes?.length ?? 0,
      items: (desk?.learning?.items ?? []).slice(0, 15).map(it => ({
        id: it.proposalId || it.id,
        title: it.proposal?.title || it.title || it.proposalId,
        state: it.state,
        destination: it.proposal?.destination
      }))
    },
    council: {
      openQuestions: (desk?.council?.items ?? []).slice(0, 15).map(q => ({
        id: q.requestId || q.questionId || q.id,
        title: q.question || q.title || q.requestId,
        state: q.state
      })),
      pendingInteractions
    },
    forge: {
      sandboxConfigured: Boolean(diagnostics?.sources?.some(s => s.id === 'forge' && s.status === 'configured')),
      tools: Array.isArray(forge?.items) ? forge.items : []
    },
    observatory: {
      missionsTotal: missionsList.length,
      configuredWorkers: settings?.settings?.nativeParallelWorkers ?? 1,
      effectiveWorkers: settings?.effective?.nativeParallelWorkers ?? 1,
      profile: settings?.settings?.autonomy ?? 'balanced',
      eventsRecorded: Number(snapshot?.cursor ?? 0)
    },
    settings: settings?.settings
      ? { ...settings.settings, origin: settings.origin }
      : { autonomy: 'balanced', efficiency: 'balanced', theme: 'arcane', nativeParallelWorkers: 1, origin: 'padrão' },
    recovery: {
      hydratedAt: hydration?.hydratedAt ?? new Date().toISOString(),
      activeCount: hydration?.active?.length ?? 0,
      awaitingLocalCount: hydration?.awaitingLocalAuthorization?.length ?? 0,
      expiredCount: hydration?.expiredCount ?? 0,
      coreOnline: Boolean(reconciliation || desk || snapshot),
      authenticatedDashboardHint: 'Para contingência web sem procurar tokens, execute scripts/open-authenticated-ui.mjs ou use o atalho autenticado do Menu Iniciar.'
    }
  };

  return {
    content: [{ type: 'text', text: state.readiness.summary }],
    structuredContent: state
  };
}

export async function handleRc6AuxPaneAction(
  args = {},
  { projectId = null, projectLabel = null, projects = [], callCoreApi = null } = {}
) {
  const action = args?.action;
  const payload = args?.payload ?? {};
  if (!projectId || !callCoreApi) {
    throw Error('PROJECT_REQUIRED_FOR_ACTION');
  }
  const q = `?project=${encodeURIComponent(projectId)}`;

  let message = 'Ação concluída.';
  let tone = 'ok';

  if (action === 'refresh') {
    message = 'Painel atualizado a partir do núcleo local.';
  } else if (action === 'reconcile_safe') {
    const rec = await callCoreApi(`/api/v1/reconciliation/run${q}`, {
      prepareConsentInteraction: true,
      refreshKnowledge: true
    });
    message = rec.idempotent
      ? 'Projeto já estava reconciliado e preservado.'
      : `Reconciliação concluída (${rec.changesApplied?.length ?? 0} atualização(ões) segura(s)).`;
  } else if (action === 'submit_interaction') {
    const iid = String(payload.interactionId || '');
    if (!iid) throw Error('INTERACTION_ID_REQUIRED');
    const sub = await callCoreApi(`/api/v1/interactions/${encodeURIComponent(iid)}/submit${q}`, {
      decision: payload.decision,
      expectedRevision: payload.expectedRevision,
      expectedProposalHash: payload.expectedProposalHash,
      source: 'mcp_app_ui'
    });
    if (sub.requiresLocalConfirmation) {
      message = 'Preferência registrada no painel; por segurança (nível R2+), confirme localmente no diálogo autenticado para efetivar.';
      tone = 'warn';
    } else {
      message = `Decisão '${payload.decision}' registrada no Core.`;
    }
  } else if (action === 'request_settings_change') {
    const current = await callCoreApi(`/api/v1/settings/operational${q}`);
    const nextSettings = {
      ...(current.settings ?? {}),
      autonomy: payload.autonomy ?? current.settings?.autonomy ?? 'balanced',
      efficiency: payload.efficiency ?? current.settings?.efficiency ?? 'balanced',
      theme: payload.theme ?? current.settings?.theme ?? 'arcane',
      nativeParallelWorkers: Number(payload.nativeParallelWorkers ?? current.settings?.nativeParallelWorkers ?? 2)
    };
    await callCoreApi(`/api/v1/human-intents${q}`, {
      operationKind: 'settings.preferences',
      targetId: projectId,
      targetRevision: Number(current.revision ?? 0) + 1,
      reason: 'Atualização de preferências solicitada pelo painel nativo RC6',
      idempotencyKey: `rc6-settings-${Date.now()}`,
      learningInput: {
        expectedRecordHash: current.recordHash,
        settings: nextSettings
      }
    });
    message = 'Solicitação de alteração de configurações preparada; confirme localmente para aplicar.';
    tone = 'warn';
  } else {
    throw Error(`UNKNOWN_AUX_PANE_ACTION: ${String(action)}`);
  }

  const hydrated = await handleRc6AuxPaneHydrate(
    { expectedProjectId: projectId },
    { projectId, projectLabel, projects, callCoreApi }
  );

  return {
    content: [{ type: 'text', text: message }],
    structuredContent: {
      ok: true,
      message,
      tone,
      state: hydrated.structuredContent
    }
  };
}

export function rc6InlineCardTools(projectId = null) {
  const projectProp = {
    type: 'string',
    ...(projectId ? { enum: [projectId] } : {}),
    description: 'Identificador do projeto autorizado.'
  };
  return [
    {
      name: 'present_inline_decision',
      title: 'MagicArchive · Cartão de Decisão Inline',
      description:
        'NIC-01: Persiste a solicitação no Core e apresenta um cartão interativo no Inline Chat. Deve ser SEMPRE a última chamada de ferramenta do turno; encerre o turno após chamá-la.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: projectProp,
          interactionId: { type: 'string', description: 'ID existente para reidratar uma interação já persistida.' },
          idempotencyKey: { type: 'string', description: 'Chave idempotente para criação da solicitação.' },
          kind: {
            type: 'string',
            enum: [...INLINE_DECISION_KINDS],
            description: 'Categoria da decisão humana pontual.'
          },
          riskTier: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3', 'R4'] },
          missionId: { type: 'string' },
          proposalRevision: { type: 'integer', minimum: 1 },
          title: { type: 'string' },
          message: { type: 'string' },
          payload: { type: 'object' },
          mandatory: { type: 'boolean' },
          ttlMs: { type: 'integer', minimum: 1000 }
        },
        additionalProperties: false
      },
      _meta: {
        ui: {
          resourceUri: RC6_INLINE_CARD_URI
        },
        nic01: {
          mustBeLastToolCall: true,
          persistBeforePresent: true,
          endTurnAfterPresent: true
        }
      }
    }
  ];
}

export function rc6InlineAppOnlyTools(projectId = null) {
  const appMeta = { ui: { visibility: ['app'] } };
  const projectProp = {
    type: 'string',
    ...(projectId ? { enum: [projectId] } : {}),
    description: 'Identificador opcional do projeto autorizado.'
  };
  return [
    {
      name: 'rc6_inline_submit_decision',
      title: 'Submeter decisão do cartão Inline RC6',
      description: 'App-only tool para persistir aprovação, recusa ou solicitação de ajustes no Core.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: projectProp,
          interactionId: { type: 'string' },
          decision: { type: 'string', enum: ['approved', 'rejected'] },
          note: { type: 'string' },
          expectedRevision: { type: 'integer', minimum: 1 },
          expectedProposalHash: { type: 'string' }
        },
        required: ['interactionId', 'decision'],
        additionalProperties: false
      },
      _meta: appMeta
    },
    {
      name: 'rc6_inline_get_status',
      title: 'Reidratar decisão do cartão Inline RC6',
      description: 'App-only tool para ler o estado atualizado persistido da interação no Core.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: projectProp,
          interactionId: { type: 'string' }
        },
        required: ['interactionId'],
        additionalProperties: false
      },
      _meta: appMeta
    }
  ];
}

export function rc6InlineCardResource() {
  return {
    uri: RC6_INLINE_CARD_URI,
    name: 'MagicArchive · Cartão Inline Chat (RC6)',
    description: 'Aplicação single-file MCP Apps para decisões interativas no Inline Chat (NIC-01)',
    mimeType: MCP_APP_MIME_TYPE,
    _meta: { ui: { prefersBorder: true } }
  };
}

export function readRc6InlineCardResource({ htmlPath = DEFAULT_INLINE_HTML_PATH } = {}) {
  if (!existsSync(htmlPath)) {
    throw Error(`RC6_INLINE_CARD_HTML_MISSING: run node scripts/build-rc6-mcp-apps.mjs (${htmlPath})`);
  }
  const html = readFileSync(htmlPath, 'utf8');
  return {
    contents: [
      {
        uri: RC6_INLINE_CARD_URI,
        mimeType: MCP_APP_MIME_TYPE,
        text: html,
        _meta: { ui: { prefersBorder: true } }
      }
    ]
  };
}

export async function handlePresentInlineDecision(
  args = {},
  { projectId = null, callCoreApi = null } = {}
) {
  if (!projectId || !callCoreApi) {
    throw Error('PROJECT_AUTHORIZATION_REQUIRED_FOR_INLINE_CARD');
  }
  const q = `?project=${encodeURIComponent(projectId)}`;

  let interaction = null;
  let created = false;
  if (args?.interactionId && !args?.kind) {
    const existing = await callCoreApi(
      `/api/v1/interactions/${encodeURIComponent(String(args.interactionId))}${q}`
    );
    interaction = existing?.interaction ?? existing;
  } else {
    if (!args?.kind || !INLINE_DECISION_KINDS.has(args.kind)) {
      throw Error(`INVALID_INLINE_DECISION_KIND: ${String(args?.kind ?? '')}`);
    }
    const body = {
      idempotencyKey:
        typeof args.idempotencyKey === 'string' && args.idempotencyKey.trim()
          ? args.idempotencyKey.trim()
          : `inline-${args.kind}-${Date.now()}`,
      kind: args.kind,
      riskTier: args.riskTier ?? 'R2',
      ...(args.missionId ? { missionId: args.missionId } : {}),
      proposalRevision: Number(args.proposalRevision ?? 1),
      title: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : `Decisão: ${args.kind}`,
      message: typeof args.message === 'string' ? args.message : '',
      payload: args.payload && typeof args.payload === 'object' ? args.payload : {},
      mandatory: args.mandatory !== false,
      ...(args.ttlMs ? { ttlMs: Number(args.ttlMs) } : {})
    };
    const res = await callCoreApi(`/api/v1/interactions${q}`, body);
    interaction = res.interaction;
    created = Boolean(res.created);
  }

  return {
    content: [
      {
        type: 'text',
        text: `NIC-01: Solicitação '${interaction.title}' persistida (${interaction.interactionId}, estado: ${interaction.state}). Encerre o turno agora sem chamar outras ferramentas para manter o cartão visível ao usuário.`
      }
    ],
    structuredContent: {
      interaction,
      created,
      requiresLocalConfirmation: interaction.state === 'awaiting_local_authorization',
      nic01: {
        mustBeLastToolCall: true,
        persistedBeforePresent: true,
        endTurnNow: true,
        sendMessageAdvisoryOnly: true
      }
    }
  };
}

export async function handleRc6InlineSubmitDecision(
  args = {},
  { projectId = null, callCoreApi = null } = {}
) {
  if (!projectId || !callCoreApi) {
    throw Error('PROJECT_AUTHORIZATION_REQUIRED_FOR_INLINE_SUBMIT');
  }
  const iid = String(args?.interactionId ?? '').trim();
  if (!iid) throw Error('INTERACTION_ID_REQUIRED');
  const q = `?project=${encodeURIComponent(projectId)}`;
  const sub = await callCoreApi(`/api/v1/interactions/${encodeURIComponent(iid)}/submit${q}`, {
    decision: args.decision,
    ...(typeof args.note === 'string' && args.note.trim() ? { note: args.note.trim() } : {}),
    ...(args.expectedRevision !== undefined ? { expectedRevision: Number(args.expectedRevision) } : {}),
    ...(args.expectedProposalHash ? { expectedProposalHash: String(args.expectedProposalHash) } : {}),
    source: 'mcp_app_ui'
  });

  return {
    content: [
      {
        type: 'text',
        text: sub.requiresLocalConfirmation
          ? `Decisão registrada na interface (${iid}); aguardando confirmação local autenticada para efetivar.`
          : `Decisão '${args.decision}' persistida no Core (${iid}).`
      }
    ],
    structuredContent: sub
  };
}

export async function handleRc6InlineGetStatus(
  args = {},
  { projectId = null, callCoreApi = null } = {}
) {
  if (!projectId || !callCoreApi) {
    throw Error('PROJECT_AUTHORIZATION_REQUIRED_FOR_INLINE_STATUS');
  }
  const iid = String(args?.interactionId ?? '').trim();
  if (!iid) throw Error('INTERACTION_ID_REQUIRED');
  const q = `?project=${encodeURIComponent(projectId)}`;
  const data = await callCoreApi(`/api/v1/interactions/${encodeURIComponent(iid)}${q}`);
  const interaction = data?.interaction ?? data;
  return {
    content: [{ type: 'text', text: `Estado atual de ${iid}: ${interaction.state}` }],
    structuredContent: { interaction }
  };
}
