import { readFileSync } from 'node:fs';

export const PORTAL_URI = 'ui://magicarchive/arcane-library.html';
export const PORTAL_TOOL_NAMES = [
  'open_arcane_desk',
  'open_arcane_library',
  'open_arcane_foundation',
  'open_arcane_missions',
  'open_arcane_academy',
  'open_arcane_forge',
  'open_arcane_decision'
];
export const APP_ONLY_PORTAL_TOOL_NAMES = [
  'portal_list_projects',
  'portal_check_activation',
  'portal_get_summary',
  'portal_get_desk',
  'portal_get_expedition',
  'portal_expedition_action',
  'portal_get_room_data',
  'portal_get_entity_detail',
  'portal_get_preview_artifact',
  'portal_get_job_status',
  'portal_request_local_consent',
  'portal_request_domain_decision',
  'portal_foundation_action',
  'portal_learning_action',
  'portal_library_action',
  'portal_chronicle_action',
  'portal_observatory_report',
  'portal_get_operational_settings',
  'portal_extras_action',
  'portal_read_extras',
  'portal_open_maintenance',
  'portal_diagnostic_action',
   'portal_request_task_authority',
  'portal_get_human_intent',
  'portal_get_current_task_intent',
  'portal_open_human_intent'
];
const titles = ['Mesa do Arquimago', 'Biblioteca Arcana', 'Fundação Arcana', 'Missões e Conselho', 'Academia e Genealogia', 'Forja Arcana','Decisão de tarefa'];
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
    inputSchema: name==='open_arcane_decision'
      ? {...inputSchema,properties:{...inputSchema.properties,missionId:{type:'string',minLength:1,maxLength:128},taskId:{type:'string',minLength:1,maxLength:128}},required:['missionId','taskId']}
      : name === 'open_arcane_missions'
      ? { ...inputSchema, properties: { ...inputSchema.properties, missionId: { type: 'string', description: 'Optional selected durable mission ID in the pinned project' } } }
      : inputSchema,
    _meta: {
      ui: { resourceUri: PORTAL_URI },
      'com.google.antigravity/ui': { entrypoints: name==='open_arcane_decision'?[{type:'inline',title:titles[i]}]:i<=1?[{type:'global',title:titles[i]},{type:'aux_pane',title:titles[i]}]:[{type:'aux_pane',title:titles[i]}] }
    }
  }));
}

export function appOnlyPortalTools(projectId) {
  const pin = { type: 'string', enum: [projectId], description: 'Pinned authorized project ID.' };
  const appMeta = { ui: { visibility: ['app'] } };
  return [
    {name:'portal_extras_action',description:'Project-scoped research proposals, read-only inspections and checker advice. No administrative authority.',inputSchema:{type:'object',properties:{expectedProjectId:pin,action:{type:'string',enum:['researchRead','researchRequest','operationRead','operationInspect','operationCancel','checkerSuggest','checkerRun']},payload:{type:'object'}},required:['expectedProjectId','action','payload'],additionalProperties:false},_meta:appMeta},
    {name:'portal_read_extras',description:'Read canonical project extras with fixed scope; never grant authority.',inputSchema:{type:'object',properties:{expectedProjectId:pin,section:{type:'string',enum:['codex','research','operations','checkers','genealogy','incidents']},cursor:{type:'string',maxLength:128}},required:['expectedProjectId','section'],additionalProperties:false},_meta:appMeta},
    {name:'portal_open_maintenance',description:'Open trusted Windows maintenance or offline transfer center; no operation is authorized or performed by this launcher.',inputSchema:{type:'object',properties:{expectedProjectId:pin,section:{type:'string',enum:['maintenance','transfer','advanced']}},required:['expectedProjectId'],additionalProperties:false},_meta:appMeta},
    {name:'portal_diagnostic_action',description:'Read project diagnostics or run explicit bounded version/help or database probe. No repair or arbitrary command.',inputSchema:{type:'object',properties:{expectedProjectId:pin,action:{type:'string',enum:['report','host','database']}},required:['expectedProjectId','action'],additionalProperties:false},_meta:appMeta},
    {name:'portal_get_operational_settings',description:'Read project settings. Mutations require the existing local human intent broker.',inputSchema:{type:'object',properties:{expectedProjectId:pin},required:['expectedProjectId'],additionalProperties:false},_meta:appMeta},
    {name:'portal_observatory_report',description:'Read honest project metrics and explicitly attributed mission records.',inputSchema:{type:'object',properties:{expectedProjectId:pin,missionId:{type:'string',maxLength:128}},required:['expectedProjectId'],additionalProperties:false},_meta:appMeta},
    {name:'portal_chronicle_action',description:'Read project Chronicle, historical records and cursor replay only.',inputSchema:{type:'object',properties:{expectedProjectId:pin,action:{type:'string',enum:['list','replay','records']},payload:{type:'object'}},required:['expectedProjectId','action','payload'],additionalProperties:false},_meta:appMeta},
    {name:'portal_library_action',description:'Read-only project library, exact document inspection and selective Tear context. No installation or execution.',inputSchema:{type:'object',properties:{expectedProjectId:pin,action:{type:'string',enum:['catalog','detail','search','document','context']},payload:{type:'object'}},required:['expectedProjectId','action','payload'],additionalProperties:false},_meta:appMeta},
    {name:'portal_learning_action',description:'Read bounded Academy/Arsenal projections; stage only reviewable tool packages or request mission use. Never approves or executes.',inputSchema:{type:'object',properties:{expectedProjectId:pin,action:{type:'string',enum:['read','detail','stage','proposeUse']},payload:{type:'object'}},required:['expectedProjectId','action','payload'],additionalProperties:false},_meta:appMeta},
    {name:'portal_foundation_action',description:'Project-scoped Foundation workbench actions. No privileged approval or materialization.',inputSchema:{type:'object',properties:{expectedProjectId:pin,action:{type:'string',enum:["read","begin","scope","guildPrepare","guildSubmit","queue","job","cancel","preview","previewSelection","quality","reconcile","artifact","evolutionList","evolutionPropose","evolutionPreview"]},payload:{type:'object'}},required:['expectedProjectId','action','payload'],additionalProperties:false},_meta:appMeta},
    {name:'portal_request_domain_decision',description:'Prepare a Guild or Council decision and open separate local confirmation; never approves.',inputSchema:{type:'object',properties:{expectedProjectId:pin,deferWindow:{type:'boolean'},operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile','expedition.contribution','expedition.integration','expedition.resume','expedition.release','expedition.reject','expedition.preserve','expedition.replan','expedition.unity.editmode','expedition.unity.playmode','expedition.unity.compile','expedition.accept','expedition.human.pass','expedition.human.fail','expedition.validate','expedition.archive','expedition.reconcile','expedition.publish','expedition.unity.probe','foundation.approve','foundation.decision','foundation.materialize','foundation.activate','foundation.evolution.apply','foundation.evolution.rollback','foundation.evolution.reject','diagnostics.reconcile_readonly','settings.preferences','settings.metrics','settings.invocations','academy.baseline','academy.suite.prepare','academy.eval.trial','academy.gate.prepare','academy.link.tool','forge.suite.prepare','academy.curate','academy.successor','academy.candidate.approve','academy.candidate.install','academy.candidate.rollback','academy.candidate.activate','academy.gate.review','academy.gate.variants','academy.gate.protocol','academy.gate.observe','academy.gate.final','forge.disposition','forge.promote','forge.trial','forge.use.review','forge.use.execute']},learningInput:{type:'object'},foundationInput:{type:'object'},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},taskId:{type:'string',minLength:1,maxLength:128},criterionId:{type:'string',minLength:1,maxLength:128},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},required:['expectedProjectId','operationKind','targetId','targetRevision','reason','idempotencyKey'],additionalProperties:false},_meta:appMeta},
    {name:'portal_list_projects',description:'List locally authorized project IDs and display labels; never selects a project automatically.',inputSchema:{type:'object',properties:{},additionalProperties:false},_meta:appMeta},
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
      name:'portal_get_expedition',description:'Read current Expedition for pinned mission.',inputSchema:{type:'object',properties:{expectedProjectId:pin,missionId:{type:'string',minLength:1,maxLength:128}},required:['expectedProjectId','missionId'],additionalProperties:false},_meta:appMeta
    },
    {name:'portal_expedition_action',description:'Register mission/plan, reserve, checkpoint or deterministic check. No approval.',inputSchema:{type:'object',properties:{expectedProjectId:pin,action:{type:'string',enum:['create','plan','start','reserve','check','pause','review','escalate','compare','roslyn']},payload:{type:'object'}},required:['expectedProjectId','action','payload'],additionalProperties:false},_meta:appMeta},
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
  return { uri: PORTAL_URI, name: 'MagicArchive · Mesa do Arquimago', mimeType: MIME, _meta: { ui: {} } };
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

export {portalSnapshot,portalSnapshotAsync} from './portal-projection.mjs';
