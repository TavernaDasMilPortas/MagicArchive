import { readFileSync } from 'node:fs';

export const PORTAL_URI = 'ui://magicarchive/arcane-library.html';
export const PORTAL_TOOL_NAMES = [
  'open_arcane_library',
  'open_arcane_foundation',
  'open_arcane_missions',
  'open_arcane_academy',
  'open_arcane_forge'
];
export const APP_ONLY_PORTAL_TOOL_NAMES = [
  'portal_check_activation',
  'portal_get_summary',
  'portal_get_desk',
  'portal_get_room_data',
  'portal_get_entity_detail',
  'portal_get_preview_artifact',
  'portal_get_job_status',
  'portal_request_local_consent',
  'portal_request_task_authority',
  'portal_get_human_intent',
  'portal_get_current_task_intent',
  'portal_open_human_intent'
];
const titles = ['Mesa do Arquimago', 'Fundação Arcana', 'Missões e Conselho', 'Academia e Genealogia', 'Forja Arcana'];
const MIME = 'text/html;profile=mcp-app';

export function portalTools(projectId) {
  const inputSchema = {
    type: 'object',
    properties: {
      expectedProjectId: {
        type: 'string',
        enum: [projectId],
        description: 'Public pinned project; optional only for read-only host menu launch.'
      }
    },
    additionalProperties: false
  };
  return PORTAL_TOOL_NAMES.map((name, i) => ({
    name,
    description: 'Read-only ' + titles[i] + ' for the locally authorized project. No approval, execution or materialization.',
    inputSchema: name === 'open_arcane_missions'
      ? { ...inputSchema, properties: { ...inputSchema.properties, missionId: { type: 'string', description: 'Optional selected durable mission ID in the pinned project' } } }
      : inputSchema,
    _meta: {
      ui: { resourceUri: PORTAL_URI },
      'com.google.antigravity/ui': { entrypoints: [{ type: i ? 'aux_pane' : 'global', title: titles[i] }] }
    }
  }));
}

export function appOnlyPortalTools(projectId) {
  const pin = { type: 'string', enum: [projectId], description: 'Pinned authorized project ID.' };
  const appMeta = { ui: { visibility: ['app'] } };
  return [
    {
      name:'portal_request_task_authority',
      description:'Prepare one task authorization intent only, then request the separate local confirmation GUI. Never approves.',
      inputSchema:{type:'object',properties:{expectedProjectId:pin,missionId:{type:'string'},taskId:{type:'string'},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128}},required:['expectedProjectId','missionId','taskId','reason','idempotencyKey'],additionalProperties:false},
      _meta:appMeta
    },
    {
      name:'portal_get_current_task_intent',
      description:'Recover the latest task intent for the current plan, including after a lost response or reload.',
      inputSchema:{type:'object',properties:{expectedProjectId:pin,missionId:{type:'string'},taskId:{type:'string'}},required:['expectedProjectId','missionId','taskId'],additionalProperties:false},_meta:appMeta
    },
    {
      name:'portal_get_human_intent',
      description:'Poll a project-scoped intent status and canonical receipt, without changing it.',
      inputSchema:{type:'object',properties:{expectedProjectId:pin,intentId:{type:'string'}},required:['expectedProjectId','intentId'],additionalProperties:false},
      _meta:appMeta
    },
    {
      name:'portal_open_human_intent',
      description:'Open the local confirmation GUI for a pending intent; never confirms.',
      inputSchema:{type:'object',properties:{expectedProjectId:pin,intentId:{type:'string'}},required:['expectedProjectId','intentId'],additionalProperties:false},
      _meta:appMeta
    },
    {
      name: 'portal_check_activation',
      description: 'App-only read-only activation status check for onboarding and consent polling (returns live snapshot once active).',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: pin,
          workspaceRoot: { type: 'string', description: 'Optional workspace root path entered by the user.' }
        },
        additionalProperties: false
      },
      _meta: appMeta
    },
    {
      name:'portal_get_desk',description:'Read project-scoped Desk, attention and search projection.',inputSchema:{type:'object',properties:{expectedProjectId:pin,cursor:{type:'string'},query:{type:'string',maxLength:160}},required:['expectedProjectId'],additionalProperties:false},_meta:appMeta
    },
    {
      name: 'portal_get_summary',
      description: 'App-only compact summary of the Biblioteca Arcana (<=32 KiB).',
      inputSchema: { type: 'object', properties: { expectedProjectId: pin }, additionalProperties: false },
      _meta: appMeta
    },
    {
      name: 'portal_get_room_data',
      description: 'App-only paginated room/section payload for the Biblioteca Arcana.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: pin,
          room: { type: 'string', enum: ['library', 'foundation', 'missions', 'academy', 'forge'] },
          section: { type: 'string' },
          cursor: { type: ['string', 'number'] },
          limit: { type: 'integer', minimum: 1, maximum: 100 },
          missionId: { type: 'string' }
        },
        required: ['room'],
        additionalProperties: false
      },
      _meta: appMeta
    },
    {
      name: 'portal_get_entity_detail',
      description: 'App-only single entity detail lookup.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: pin,
          entityId: { type: 'string' },
          entityKind: { type: 'string' }
        },
        required: ['entityId'],
        additionalProperties: false
      },
      _meta: appMeta
    },
    {
      name: 'portal_get_preview_artifact',
      description: 'App-only paginated preview artifact reader.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: pin,
          path: { type: 'string' },
          expectedProposalHash: { type: 'string' },
          expectedPreviewHash: { type: 'string' },
          offset: { type: 'integer', minimum: 0 },
          limit: { type: 'integer', minimum: 2, maximum: 16000 }
        },
        required: ['path', 'expectedProposalHash', 'expectedPreviewHash'],
        additionalProperties: false
      },
      _meta: appMeta
    },
    {
      name: 'portal_get_job_status',
      description: 'App-only durable Foundation job status reader.',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: pin,
          jobId: { type: 'string' },
          includeResult: { type: 'boolean' }
        },
        required: ['jobId'],
        additionalProperties: false
      },
      _meta: appMeta
    },
    {
      name: 'portal_request_local_consent',
      description: 'App-only launcher for local trusted consent dialog (never auto-approves or exposes tokens).',
      inputSchema: {
        type: 'object',
        properties: {
          expectedProjectId: pin,
          workspaceRoot: { type: 'string', description: 'Optional workspace root when requesting initial local project activation.' },
          action: { type: 'string', enum: ['activate_project', 'approve_foundation', 'materialize_foundation', 'open_repair', 'revoke_project'] },
          proposalHash: { type: 'string' }
        },
        required: ['action'],
        additionalProperties: false
      },
      _meta: appMeta
    }
  ];
}

export function portalResource() {
  return { uri: PORTAL_URI, name: 'MagicArchive · Biblioteca Arcana', mimeType: MIME, _meta: { ui: {} } };
}

export function portalRead(uri) {
  if (uri !== PORTAL_URI) throw Error('UNKNOWN_UI_RESOURCE');
  const html = readFileSync(new URL('./native-portal.html', import.meta.url), 'utf8');
  let assets = { pages: [], sprites: {} };
  try {
    const atlas = new URL('../pixel-assets/generated/atlases/', import.meta.url);
    const manifest = JSON.parse(readFileSync(new URL('manifest.json', atlas), 'utf8'));
    assets = {
      pages: manifest.pages.slice(0, 8).map(p => {
        if (!/^page-\d+\.png$/.test(p.file)) throw Error('Unexpected atlas page');
        const b = readFileSync(new URL(p.file, atlas));
        if (b.length > 1048576) throw Error('Atlas too large');
        return { page: p.page, src: 'data:image/png;base64,' + b.toString('base64') };
      }),
      sprites: Object.fromEntries(
        Object.entries(manifest.sprites)
          .filter(([k]) => !k.startsWith('mage.') || /\.v1\.idle\.01$/.test(k))
          .map(([k, v]) => [k, { page: v.page, rect: v.rect, pivot: v.pivot }])
      )
    };
  } catch { /* visual fallback is explicit */ }
  const body = html.replace('<!--MA_PACKAGED_ATLAS-->', () => '<script type="application/json" id="ma-atlas">' + JSON.stringify(assets).replaceAll('<', '\\u003c') + '</script>');
  return { contents: [{ uri, mimeType: MIME, text: body, _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } } } }] };
}

const text = (v, max = 180) => typeof v === 'string' ? v.slice(0, max) : null;
const number = v => Number.isSafeInteger(v) && v >= 0 ? v : null;
function parse(result) {
  if (result?.isError) throw Error('PORTAL_SOURCE_UNAVAILABLE');
  return JSON.parse(result.content[0].text);
}

function buildPortalData(pinned, surface, binding, { catalog, status, read, specialistsPage, findingsPage }) {
  if (status.projectId && status.projectId !== pinned) throw Error('PORTAL_PROJECT_MISMATCH');
  const isCompact = status.view === 'compact_summary';
  const s = status.session ?? {};
  const p = isCompact ? (status.proposal ?? {}) : (s.proposal ?? {});
  const q = s.qualityReport ?? {};
  const review = q.semanticReview ?? {};
  const gate = isCompact ? (status.foundation ?? {}) : (q.foundationSummary ?? {});
  const agents = Array.isArray(catalog.agents) ? catalog.agents : [];
  const proposed = isCompact
    ? (Array.isArray(specialistsPage?.items) ? specialistsPage.items : [])
    : (Array.isArray(p.proposedSpecialists) ? p.proposedSpecialists : []);
  const proposalCount = isCompact ? (status.counts?.specialists ?? proposed.length) : proposed.length;

  const record = a => ({
    id: text(a.id),
    title: text(a.title ?? a.name ?? a.id),
    role: text(a.role ?? a.family),
    availability: text(a.hostAvailability),
    objective: text(a.objective, 500),
    paths: (a.paths ?? []).slice(0, 16).map(x => text(x, 180))
  });

  const data = {
    surface,
    projectId: pinned,
    hostWorkspaceIdentity: 'not_verified',
    scope: 'read_only',
    stage: text(status.stage) ?? 'unknown',
    proposalVersion: number(p.proposalVersion ?? p.version ?? s.proposalVersion),
    versionHash: text(status.versionHash, 64),
    foundation: {
      eligibleForApproval: typeof gate.eligibleForApproval === 'boolean' ? gate.eligibleForApproval : null,
      readyToMaterialize: typeof gate.readyToMaterialize === 'boolean' ? gate.readyToMaterialize : null,
      blocking: number(isCompact ? gate.blockingCount : q.deterministicValidation?.blockingCount),
      reviewed: number(isCompact ? gate.reviewedCount : review.reviewedCount),
      required: number(isCompact ? gate.requiredCount : review.requiredCount),
      limited: number(isCompact ? gate.limitedCount : (Array.isArray(review.limited) ? review.limited.length : null))
    },
    investigation: {
      files: number(isCompact ? status.investigation?.uniqueFilesRead : status.guidance?.investigation?.sampleCount),
      bytes: number(isCompact ? status.investigation?.readBytes : status.guidance?.investigation?.totalBytes)
    },
    counts: isCompact ? status.counts : null,
    catalogCount: agents.length,
    proposalCount,
    agents: agents.slice(0, 64).map(record),
    proposed: proposed.slice(0, 64).map(record),
    truncated: agents.length > 64 || proposalCount > 64
  };
  if (Number.isInteger(binding.port) && binding.port >= 1024 && binding.port <= 65535) {
    data.localDashboard = {
      url: 'http://127.0.0.1:' + binding.port + '/',
      sourceCommit: /^[a-f0-9]{40}$/.test(binding.sourceCommit ?? '') ? binding.sourceCommit : null,
      authentication: 'start_local_launcher'
    };
  }
  data.foundation.requiresV5Recomposition = isCompact ? p.requiresV5Recomposition === true : s.requiresV5Recomposition === true;
  data.foundation.reviewAuthority = 'archmage_records_not_independent_certification';
  const rawFindings = isCompact ? (findingsPage?.items ?? []) : (q.deterministicValidation?.findings ?? []);
  data.foundation.findings = rawFindings.slice(0, 100).map(x => ({
    code: text(x.code, 80),
    classification: text(x.classification, 30),
    entityId: text(x.entityId, 100),
    message: text(x.message, 500)
  }));
  data.foundation.proposalHash = text(p.proposalHash, 64);
  data.foundation.humanDecision = text(isCompact ? gate.humanDecision : s.humanDecision?.decision, 40);
  data.foundation.semanticPending = (review.missing ?? []).slice(0, 80).map(x => text(x));
  data.foundation.findingsTruncated = isCompact ? Boolean(findingsPage?.hasMore) : (q.deterministicValidation?.findings ?? []).length > 100;
  if (isCompact && gate.activeJob) {
    data.foundation.activeJob = {
      jobId: text(gate.activeJob.jobId, 80),
      jobKind: text(gate.activeJob.jobKind, 40),
      state: text(gate.activeJob.state, 30),
      phase: text(gate.activeJob.phase, 60),
      dryRun: gate.activeJob.dryRun === true,
      elapsedMs: number(gate.activeJob.elapsedMs)
    };
  }
  if (isCompact && gate.lastRecoveryJob) {
    data.foundation.lastRecoveryJob = {
      jobId: text(gate.lastRecoveryJob.jobId, 80),
      state: text(gate.lastRecoveryJob.state, 30),
      phase: text(gate.lastRecoveryJob.phase, 60),
      dryRun: gate.lastRecoveryJob.dryRun === true,
      elapsedMs: number(gate.lastRecoveryJob.elapsedMs)
    };
  }
  return { data, agents, proposed };
}

function validatePortalArgs(args, pinned, surface) {
  if (
    !args || typeof args !== 'object' || Array.isArray(args) ||
    Object.keys(args).some(k => k !== 'expectedProjectId' && !(surface === 'open_arcane_missions' && k === 'missionId')) ||
    (Object.hasOwn(args, 'missionId') && (typeof args.missionId !== 'string' || !args.missionId || args.missionId.length > 128)) ||
    (Object.hasOwn(args, 'expectedProjectId') && args.expectedProjectId !== pinned)
  ) throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
}

function mapWorldLayout(v, pinned, agents, activityData) {
  if (v.projectId !== pinned) throw Error('PORTAL_PROJECT_MISMATCH');
  if (!v.exists || !v.layout) return { exists: false, rooms: [], tiles: [] };
  const l = v.layout, coord = n => Number.isInteger(n) && Math.abs(n) < 4096;
  const tiles = Object.values(l.tiles ?? {}).filter(t => coord(t.x) && coord(t.y)).slice(0, 16000).map(t => ({ x: t.x, y: t.y, kind: text(t.kind, 30), floorSprite: text(t.floorSprite, 80) }));
  const rooms = (l.rooms ?? []).filter(r => coord(r.x) && coord(r.y)).slice(0, 128).map(r => ({ id: text(r.roomId), title: text(r.title), x: r.x, y: r.y, width: number(r.width), height: number(r.height) }));
  const objects = [
    ...(l.decor ?? []).map(o => ({ ...o, id: o.decorId, kind: 'decor' })),
    ...(l.stations ?? []).map(o => ({ ...o, id: o.stationId, sprite: o.deskSprite, kind: 'station' })),
    ...(l.restSlots ?? []).map(o => ({ ...o, id: o.slotId, kind: 'rest' }))
  ].filter(o => coord(o.x) && coord(o.y)).slice(0, 1000).map(o => ({ id: text(o.id), kind: o.kind, roomId: text(o.roomId), x: o.x, y: o.y, sprite: text(o.sprite, 100), label: text(o.title ?? o.label ?? o.slotKind), agentId: text(o.agentId), role: text(o.role) }));
  const family = a => a.id?.includes('rainha') || a.id?.includes('archmage') ? 'archmage' : ({ coordinator: 'archmage', discipline: 'mistress', builder: 'artificer', specialist: 'artificer', checker: 'guardian', walkthrough: 'chronicler', gdd: 'cartographer', reporter: 'reporter' }[a.role] ?? 'apprentice');
  const byId = new Map(agents.map(a => [a.id, a])), seen = new Set();
  const avatars = objects.filter(o => o.kind === 'station' && byId.has(o.agentId) && !seen.has(o.agentId) && seen.add(o.agentId)).slice(0, 64).map(o => {
    const a = byId.get(o.agentId);
    const activity = activityData?.agents?.find(x => x.id === o.agentId);
    return { id: 'mage:' + o.agentId, kind: 'mage', agentId: o.agentId, label: text(a.title ?? a.id), x: o.x, y: o.y, sprite: 'mage.' + family(a) + '.v1.idle.01', state: activity?.state ?? 'unavailable', progress: activity?.progress ?? null, coverage: activity?.coverage ?? null, positionAuthority: 'station_icon_not_live_location' };
  });
  return { exists: true, revision: number(v.revision), tiles, rooms, objects, avatars, truncated: Object.keys(l.tiles ?? {}).length > 16000 || (l.rooms?.length ?? 0) > 128 };
}

const mapList = (v, map) => ({ items: (Array.isArray(v.items) ? v.items : []).slice(0, 60).map(map), truncated: (v.items?.length ?? 0) > 60 || Boolean(v.nextCursor ?? v.nextOffset) });

export function portalSnapshot(args, pinned, call, surface = 'open_arcane_foundation', binding = {}) {
  validatePortalArgs(args, pinned, surface);
  const selector = { expectedProjectId: pinned };
  const catalog = parse(call('get_catalog', selector));
  const status = parse(call('get_foundation_status', selector));
  let specialistsPage = null;
  let findingsPage = null;
  if (status.view === 'compact_summary') {
    try { specialistsPage = parse(call('get_foundation_section', { ...selector, section: 'specialists', limit: 64 })); } catch { /* optional */ }
    if (surface === 'open_arcane_foundation') {
      try { findingsPage = parse(call('get_foundation_section', { ...selector, section: 'findings', limit: 50 })); } catch { /* optional */ }
    }
  }
  const { data, agents, proposed } = buildPortalData(pinned, surface, binding, { catalog, status, specialistsPage, findingsPage });
  const read = (name, params, project) => { try { return { available: true, ...project(parse(call(name, { ...selector, ...params }))) }; } catch { return { available: false, reason: 'source_unavailable' }; } };

  if (surface === 'open_arcane_library') {
    data.activity = read('get_mission', {}, v => {
      if (v.projectId && v.projectId !== pinned) throw Error('PORTAL_PROJECT_MISMATCH');
      const ids = new Set(agents.map(a => a.id)), runs = (v.runs ?? []).filter(x => ids.has(x.agent)).slice(-200), pct = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
      return {
        cursor: number(v.cursor), lastEvent: text(v.lastEvent, 60), truncated: (v.runs?.length ?? 0) > 200,
        agents: agents.slice(0, 64).map(a => {
          const related = runs.filter(x => x.agent === a.id), active = related.filter(x => ['working', 'blocked'].includes(x.state)), r = active.length === 1 ? active[0] : null;
          return { id: text(a.id), state: active.length > 1 ? 'ambiguous' : r ? text(r.state) : 'no_active_record', progress: r ? pct(r.progress?.percent) : null, coverage: r ? pct(r.progress?.coverage) : null, last: text(r?.last, 60) };
        }),
        authority: 'core_declared_activity_not_host_invocation'
      };
    });
    data.world = read('get_arcane_world_layout', {}, v => mapWorldLayout(v, pinned, agents, data.activity));
  }
  if (surface === 'open_arcane_missions') {
    data.missions = read('list_missions', { limit: 30 }, v => mapList(v, m => ({ id: text(m.missionId), title: text(m.objective), state: text(m.state), planVersion: number(m.planVersion), planHash: text(m.plan?.hash, 64), tasks: (m.plan?.tasks ?? []).slice(0, 32).map(t => ({ id: text(t.id), title: text(t.title ?? t.id), criteria: number(t.criteria?.length) })), tasksTruncated: (m.plan?.tasks?.length ?? 0) > 32 })));
    if (args.missionId) {
      data.selectedMission = read('resume_mission', { missionId: args.missionId }, v => {
        const m = v.mission;
        if (m?.projectId !== pinned || m?.missionId !== args.missionId) throw Error('PORTAL_PROJECT_MISMATCH');
        return { id: text(m.missionId), title: text(m.objective, 500), state: text(m.state), planVersion: number(m.planVersion), planHash: text(m.plan?.hash, 64), baselineChanged: typeof v.baselineChanged === 'boolean' ? v.baselineChanged : null, tasks: (m.plan?.tasks ?? []).slice(0, 60).map(t => ({ id: text(t.id), title: text(t.title, 300), intent: (v.humanIntents??[]).find(x=>x.taskId===t.id)??null, criteria: (t.criteria ?? []).slice(0, 30).map(c => ({ id: text(c.id), description: text(c.description, 500) })) })), truncated: (m.plan?.tasks?.length ?? 0) > 60 || (m.plan?.tasks ?? []).some(t => (t.criteria?.length ?? 0) > 30) };
      });
      if (data.selectedMission.available) {
        data.selectedMission.results = read('list_mission_results', { missionId: args.missionId }, v => ({ items: (Array.isArray(v) ? v : v.items ?? []).slice(0, 200).map(x => ({ taskId: text(x.taskId), criterionId: text(x.criterionId), planVersion: number(x.planVersion), accepted: typeof x.accepted === 'boolean' ? x.accepted : null, receiptId: text(x.receiptId ?? x.resultId), state: text(x.state ?? x.status) })), truncated: (Array.isArray(v) ? v.length : v.items?.length ?? 0) >= 200 || Boolean(v.nextCursor) }));
        data.selectedMission.questions = read('list_mission_answers', { missionId: args.missionId, limit: 30 }, v => mapList(v, q => ({ id: text(q.questionId ?? q.id), title: text(q.question ?? q.title ?? q.context ?? q.id, 500), state: text(q.state), stale: q.stale === true, expired: q.expired === true, planVersion: number(q.planVersion), options: (q.options ?? []).slice(0, 10).map(o => ({ id: text(o.id), label: text(o.label, 300) })) })));
      }
    }
    data.council = read('list_open_questions', {}, v => ({ items: (Array.isArray(v) ? v : []).slice(0, 30).map(q => ({ id: text(q.questionId ?? q.id), title: text(q.title ?? q.question ?? q.id, 200), state: text(q.state) })), truncated: Array.isArray(v) && v.length > 30 }));
  }
  if (surface === 'open_arcane_academy') {
    data.curation = read('list_learning_curation', { limit: 30 }, v => mapList(v, m => ({ id: text(m.proposalId), title: text(m.proposal?.title ?? m.proposalId), state: text(m.state), revision: number(m.revision), destination: text(m.proposal?.destination), sourceMissionId: text(m.source?.missionId), candidate: m.candidate ? { id: text(m.candidate.entityId ?? m.candidate.toolId), version: number(m.candidate.version) } : null })));
    data.genealogy = read('get_entity_genealogy', {}, v => ({ nodes: (v.nodes ?? []).slice(0, 80).map(n => ({ id: text(n.id), entityId: text(n.entityId), version: number(n.version), depth: number(n.depth), state: text(n.state) })), edges: (v.edges ?? []).slice(0, 160).map(e => ({ parent: text(e.parent), child: text(e.child) })), edgeCount: number(v.edges?.length), truncated: (v.nodes?.length ?? 0) > 80 || (v.edges?.length ?? 0) > 160 }));
  }
  if (surface === 'open_arcane_forge') {
    data.tools = read('list_engineering_tools', {}, v => mapList(v, m => ({ id: text(m.toolId), version: number(m.version), state: text(m.state), packageHash: text(m.packageHash, 64), executionAuthorized: false })));
  }
  return {
    content: [{ type: 'text', text: 'Biblioteca Arcana: ' + pinned + '; Fundação ' + data.stage + '; ' + agents.length + ' definições no catálogo e ' + data.proposalCount + ' especialistas propostos. Somente leitura; identidade do workspace não verificada.' }],
    structuredContent: data
  };
}

export async function portalSnapshotAsync(args, pinned, callAsync, surface = 'open_arcane_foundation', binding = {}) {
  validatePortalArgs(args, pinned, surface);
  const selector = { expectedProjectId: pinned };
  const readAsync = async (name, params, project) => {
    try { return { available: true, ...project(parse(await callAsync(name, { ...selector, ...params }))) }; }
    catch { return { available: false, reason: 'source_unavailable' }; }
  };

  const [catalogRes, statusRes, specialistsRes, findingsRes] = await Promise.all([
    callAsync('get_catalog', selector),
    callAsync('get_foundation_status', selector),
    callAsync('get_foundation_section', { ...selector, section: 'specialists', limit: 64 }).catch(() => null),
    surface === 'open_arcane_foundation'
      ? callAsync('get_foundation_section', { ...selector, section: 'findings', limit: 50 }).catch(() => null)
      : Promise.resolve(null)
  ]);

  const catalog = parse(catalogRes);
  const status = parse(statusRes);
  const specialistsPage = specialistsRes && !specialistsRes.isError ? parse(specialistsRes) : null;
  const findingsPage = findingsRes && !findingsRes.isError ? parse(findingsRes) : null;
  const { data, agents } = buildPortalData(pinned, surface, binding, { catalog, status, specialistsPage, findingsPage });

  if (surface === 'open_arcane_library') {
    const [activity, world] = await Promise.all([
      readAsync('get_mission', {}, v => {
        if (v.projectId && v.projectId !== pinned) throw Error('PORTAL_PROJECT_MISMATCH');
        const ids = new Set(agents.map(a => a.id)), runs = (v.runs ?? []).filter(x => ids.has(x.agent)).slice(-200), pct = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
        return {
          cursor: number(v.cursor), lastEvent: text(v.lastEvent, 60), truncated: (v.runs?.length ?? 0) > 200,
          agents: agents.slice(0, 64).map(a => {
            const related = runs.filter(x => x.agent === a.id), active = related.filter(x => ['working', 'blocked'].includes(x.state)), r = active.length === 1 ? active[0] : null;
            return { id: text(a.id), state: active.length > 1 ? 'ambiguous' : r ? text(r.state) : 'no_active_record', progress: r ? pct(r.progress?.percent) : null, coverage: r ? pct(r.progress?.coverage) : null, last: text(r?.last, 60) };
          }),
          authority: 'core_declared_activity_not_host_invocation'
        };
      }),
      readAsync('get_arcane_world_layout', {}, v => mapWorldLayout(v, pinned, agents, null))
    ]);
    if (world.available && world.avatars && activity.available) {
      for (const av of world.avatars) {
        const act = activity.agents?.find(x => x.id === av.agentId);
        if (act) {
          av.state = act.state ?? 'unavailable';
          av.progress = act.progress ?? null;
          av.coverage = act.coverage ?? null;
        }
      }
    }
    data.activity = activity;
    data.world = world;
  }
  if (surface === 'open_arcane_missions') {
    const tasks = [
      readAsync('list_missions', { limit: 30 }, v => mapList(v, m => ({ id: text(m.missionId), title: text(m.objective), state: text(m.state), planVersion: number(m.planVersion), planHash: text(m.plan?.hash, 64), tasks: (m.plan?.tasks ?? []).slice(0, 32).map(t => ({ id: text(t.id), title: text(t.title ?? t.id), criteria: number(t.criteria?.length) })), tasksTruncated: (m.plan?.tasks?.length ?? 0) > 32 }))),
      readAsync('list_open_questions', {}, v => ({ items: (Array.isArray(v) ? v : []).slice(0, 30).map(q => ({ id: text(q.questionId ?? q.id), title: text(q.title ?? q.question ?? q.id, 200), state: text(q.state) })), truncated: Array.isArray(v) && v.length > 30 }))
    ];
    if (args.missionId) {
      tasks.push(
        readAsync('resume_mission', { missionId: args.missionId }, v => {
          const m = v.mission;
          if (m?.projectId !== pinned || m?.missionId !== args.missionId) throw Error('PORTAL_PROJECT_MISMATCH');
          return { id: text(m.missionId), title: text(m.objective, 500), state: text(m.state), planVersion: number(m.planVersion), planHash: text(m.plan?.hash, 64), baselineChanged: typeof v.baselineChanged === 'boolean' ? v.baselineChanged : null, tasks: (m.plan?.tasks ?? []).slice(0, 60).map(t => ({ id: text(t.id), title: text(t.title, 300), intent: (v.humanIntents??[]).find(x=>x.taskId===t.id)??null, criteria: (t.criteria ?? []).slice(0, 30).map(c => ({ id: text(c.id), description: text(c.description, 500) })) })), truncated: (m.plan?.tasks?.length ?? 0) > 60 || (m.plan?.tasks ?? []).some(t => (t.criteria?.length ?? 0) > 30) };
        }),
        readAsync('list_mission_results', { missionId: args.missionId }, v => ({ items: (Array.isArray(v) ? v : v.items ?? []).slice(0, 200).map(x => ({ taskId: text(x.taskId), criterionId: text(x.criterionId), planVersion: number(x.planVersion), accepted: typeof x.accepted === 'boolean' ? x.accepted : null, receiptId: text(x.receiptId ?? x.resultId), state: text(x.state ?? x.status) })), truncated: (Array.isArray(v) ? v.length : v.items?.length ?? 0) >= 200 || Boolean(v.nextCursor) })),
        readAsync('list_mission_answers', { missionId: args.missionId, limit: 30 }, v => mapList(v, q => ({ id: text(q.questionId ?? q.id), title: text(q.question ?? q.title ?? q.context ?? q.id, 500), state: text(q.state), stale: q.stale === true, expired: q.expired === true, planVersion: number(q.planVersion), options: (q.options ?? []).slice(0, 10).map(o => ({ id: text(o.id), label: text(o.label, 300) })) })))
      );
    }
    const [missions, council, selectedMission, results, questions] = await Promise.all(tasks);
    data.missions = missions;
    data.council = council;
    if (args.missionId) {
      data.selectedMission = selectedMission;
      if (selectedMission?.available) {
        data.selectedMission.results = results;
        data.selectedMission.questions = questions;
      }
    }
  }
  if (surface === 'open_arcane_academy') {
    const [curation, genealogy] = await Promise.all([
      readAsync('list_learning_curation', { limit: 30 }, v => mapList(v, m => ({ id: text(m.proposalId), title: text(m.proposal?.title ?? m.proposalId), state: text(m.state), revision: number(m.revision), destination: text(m.proposal?.destination), sourceMissionId: text(m.source?.missionId), candidate: m.candidate ? { id: text(m.candidate.entityId ?? m.candidate.toolId), version: number(m.candidate.version) } : null }))),
      readAsync('get_entity_genealogy', {}, v => ({ nodes: (v.nodes ?? []).slice(0, 80).map(n => ({ id: text(n.id), entityId: text(n.entityId), version: number(n.version), depth: number(n.depth), state: text(n.state) })), edges: (v.edges ?? []).slice(0, 160).map(e => ({ parent: text(e.parent), child: text(e.child) })), edgeCount: number(v.edges?.length), truncated: (v.nodes?.length ?? 0) > 80 || (v.edges?.length ?? 0) > 160 }))
    ]);
    data.curation = curation;
    data.genealogy = genealogy;
  }
  if (surface === 'open_arcane_forge') {
    data.tools = await readAsync('list_engineering_tools', {}, v => mapList(v, m => ({ id: text(m.toolId), version: number(m.version), state: text(m.state), packageHash: text(m.packageHash, 64), executionAuthorized: false })));
  }

  return {
    content: [{ type: 'text', text: 'Biblioteca Arcana: ' + pinned + '; Fundação ' + data.stage + '; ' + agents.length + ' definições no catálogo e ' + data.proposalCount + ' especialistas propostos. Somente leitura; identidade do workspace não verificada.' }],
    structuredContent: data
  };
}
