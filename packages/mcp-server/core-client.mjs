import { ensureWorkspacePilotCore } from '../../scripts/pilot-workspace-autostart.mjs';
import { defs } from './definitions.mjs';
import { validateToolInput, McpValidationError } from './schema-validator.mjs';
import { readSharedPeer, requestShared, SHARED_METHODS } from '../adapter-antigravity/shared-client.mjs';
import { readFileSync, realpathSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { stale } from '../project-kit/knowledge.mjs';

const defaultPkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const diagnosticNames = new Set(['get_catalog', 'get_companion_capabilities', 'get_foundation_status']);

export function createCoreToolCaller(config, {
  configPath = process.env.MAGICARCHIVE_CONFIG,
  rootPkg = defaultPkg,
  skipCwdDiagnosticCheck = false
} = {}) {
  const token = config?.token;
  if (typeof token !== 'string' || token.length !== 64) {
    throw Error('Run installer to generate project credentials');
  }
  const base = 'http://127.0.0.1:' + (config.port ?? 47831);
  let activation = null;

  function diagnosticOnly() {
    if (Boolean(process.env.MAGICARCHIVE_DIAGNOSTIC_UNTIL)) return true;
    if (skipCwdDiagnosticCheck) return false;
    try {
      return config.pilot === true && realpathSync(process.cwd()) !== realpathSync(config.root);
    } catch {
      return config.pilot === true;
    }
  }

  function assertDiagnosticLifetime() {
    if (process.env.MAGICARCHIVE_DIAGNOSTIC_UNTIL) {
      const until = Number(process.env.MAGICARCHIVE_DIAGNOSTIC_UNTIL);
      if (!Number.isFinite(until) || Date.now() > until || until > Date.now() + 3600000) {
        throw Error('Temporary diagnostic binding expired');
      }
    }
  }

  async function api(path, body, key) {
    if (config.pilot === true && !diagnosticOnly() && configPath) {
      activation ??= ensureWorkspacePilotCore(configPath, config);
      try {
        await activation;
      } finally {
        activation = null;
      }
    }
    const timeoutMs = path.startsWith('/api/v1/portal/extras-action?')&&body?.action==='checkerRun' ? 190000 : path.startsWith('/api/v1/diagnostics/probe?') ? 55000 : /^\/api\/foundation\/(?:guidance(?:\/plan|\/investigate|\/guild\/(?:prepare|submit))?|discover|propose|revise|preview|quality|regenerate\/plan|reconnaissance|previous-review|simulate-routing|recover-session)(?:\?|$)/.test(path)
      ? 90000
      : 10000;
    const r = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        ...(key ? { 'Idempotency-Key': key } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs)
    });
    const j = await r.json();
    if (!r.ok) {
      const code = typeof j.error === 'object' ? j.error.code : j.code;
      const msg = typeof j.error === 'object' ? j.error.message : j.error ?? String(r.status);
      const err = Error(code ? `${code}: ${msg}` : msg);
      if (code) err.code = code;
      if(typeof j.requestId==='string')err.correlationId=j.requestId;
      if(typeof j.error?.retryable==='boolean')err.retryable=j.error.retryable;
      if (j.details) err.details = j.details;
      if (j.field || j.error?.field) err.field = j.field ?? j.error?.field;
      if (j.expected || j.error?.expected) err.expected = j.expected ?? j.error?.expected;
      if (j.hint || j.error?.hint) err.hint = j.hint ?? j.error?.hint;
      throw err;
    }
    return j;
  }

  const snapshot = () => api('/api/snapshot?project=' + encodeURIComponent(config.projectId));
  const emit = (type, a, payload, evidenceRefs = []) => api('/api/events', {
    eventId: randomUUID(),
    eventType: type,
    projectId: config.projectId,
    sessionId: a.sessionId,
    runId: a.runId,
    taskId: a.taskId,
    agentDefinitionId: a.agentDefinitionId,
    source: 'agent',
    payload,
    evidenceRefs
  });

  async function call(n, a = {}) {
    const diagnostic = diagnosticOnly();
    assertDiagnosticLifetime();
    if (diagnostic && !diagnosticNames.has(n)) {
      throw Error('Pilot workspace binding unavailable: global sessions are diagnostic only; use workspace-scoped tools');
    }
    if (!Object.hasOwn(defs, n)) throw Error('Unknown tool');
    const schema = defs[n][0];
    validateToolInput(n, schema, a);

    const peer = readSharedPeer(config.data, config.projectId, config.root);
    if (peer) {
      if (SHARED_METHODS.has(n)) return requestShared(peer, n, a);
      if (!['get_catalog', 'buscar_conhecimento', 'ler_conhecimento', 'get_system_context', 'listar_resumos_desatualizados'].includes(n)) {
        throw Error('SHARED_COORDINATION_ONLY: operation not supported by shared authority; no local fallback');
      }
    }

    const projectQuery = '?project=' + encodeURIComponent(config.projectId);
    const missionPath = id => '/api/v1/missions/' + encodeURIComponent(id);
    const missionWrite = action => {
      const { missionId, idempotencyKey, ...body } = a;
      return api(missionPath(missionId) + '/' + action + projectQuery, body, idempotencyKey);
    };

    switch (n) {
      case 'queue_foundation_revision': return api('/api/foundation/revision-jobs' + projectQuery, a);
      case 'get_foundation_revision_job': return api('/api/foundation/revision-jobs' + projectQuery + '&jobId=' + encodeURIComponent(a.jobId) + '&includeResult=' + (a.includeResult === true));
      case 'cancel_foundation_revision_job': return api('/api/foundation/revision-jobs/cancel' + projectQuery, a);
      case 'preview_incremental_evolution': return api('/api/foundation/evolution/preview'+projectQuery,a);
      case 'preview_foundation_selection': return api('/api/foundation/preview'+projectQuery,a);
      case 'search_arcane_library': return api('/api/v1/library/search'+projectQuery,a);
      case 'read_arcane_library_document': return api('/api/v1/library/document'+projectQuery,a);
      case 'weave_arcane_context': return api('/api/v1/library/context'+projectQuery,a);
      case 'get_native_diagnostics': return api('/api/v1/diagnostics/report'+projectQuery);
      case 'probe_native_diagnostics': return api('/api/v1/diagnostics/probe'+projectQuery,a);
      case 'get_operational_settings': return api('/api/v1/settings/operational'+projectQuery);
      case 'get_native_observatory': return api('/api/v1/observatory/report'+projectQuery,a);
      case 'list_arcane_chronicle': return api('/api/v1/chronicle/list'+projectQuery,a);
      case 'replay_arcane_chronicle': return api('/api/v1/chronicle/replay'+projectQuery,a);
      case 'list_arcane_historical_records': return api('/api/v1/chronicle/records'+projectQuery,a);
      case 'get_arcane_library': return api('/api/v1/library/catalog'+projectQuery,a);
      case 'get_arcane_library_record': return api('/api/v1/library/detail'+projectQuery,a);
      case 'get_learning_workbench': return api('/api/v1/learning-workbench'+projectQuery+'&section='+encodeURIComponent(a.section??'academy')+'&offset='+encodeURIComponent(a.offset??0)+'&limit='+encodeURIComponent(a.limit??15));
      case 'get_learning_workbench_detail': return api('/api/v1/learning-workbench/detail'+projectQuery,a);
      case 'get_foundation_workbench': return api('/api/foundation/workbench'+projectQuery+'&offset='+encodeURIComponent(a.offset??0)+'&limit='+encodeURIComponent(a.limit??20));
      case 'queue_foundation_job': return api('/api/foundation/jobs' + projectQuery, a);
      case 'get_foundation_job': return api('/api/foundation/jobs' + projectQuery + '&jobId=' + encodeURIComponent(a.jobId) + '&includeResult=' + (a.includeResult === true));
      case 'cancel_foundation_job': return api('/api/foundation/jobs/cancel' + projectQuery, a);
      case 'get_foundation_telemetry': return api('/api/foundation/telemetry' + projectQuery + '&limit=' + encodeURIComponent(a.limit ?? 50));
      case 'get_foundation_section': return api('/api/foundation/section' + projectQuery + '&section=' + encodeURIComponent(a.section) + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : '') + (a.maxBytes !== undefined ? '&maxBytes=' + encodeURIComponent(a.maxBytes) : '') + (a.versionHash ? '&versionHash=' + encodeURIComponent(a.versionHash) : ''));
      case 'get_foundation_entity_detail': return api('/api/foundation/entity' + projectQuery + '&entityId=' + encodeURIComponent(a.entityId) + (a.entityKind ? '&entityKind=' + encodeURIComponent(a.entityKind) : '') + (a.maxBytes !== undefined ? '&maxBytes=' + encodeURIComponent(a.maxBytes) : ''));
      case 'get_foundation_diff': return api('/api/foundation/diff' + projectQuery + '&cursor=' + encodeURIComponent(a.cursor ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 20));
      case 'begin_foundation_guidance': return api('/api/foundation/guidance' + projectQuery, a);
      case 'get_foundation_guidance': return api('/api/foundation/guidance' + projectQuery + (a.full === true ? '' : '&compact=true') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : '') + (a.maxBytes !== undefined ? '&maxBytes=' + encodeURIComponent(a.maxBytes) : ''));
      case 'submit_foundation_guidance': return api('/api/foundation/guidance/plan' + projectQuery, a);
      case 'advance_foundation_investigation': return api('/api/foundation/guidance/investigate' + projectQuery, a);
      case 'prepare_foundation_guild_plan': return api('/api/foundation/guidance/guild/prepare' + projectQuery, a);
      case 'submit_foundation_guild_plan': return api('/api/foundation/guidance/guild/submit' + projectQuery, a);
      case 'propose_expedition_contribution': return api('/api/v1/expedition/contribution'+projectQuery,a);
      case 'preview_expedition_integration': return api('/api/v1/expedition/integration'+projectQuery+'&missionId='+encodeURIComponent(a.missionId));
      case 'inspect_expedition_roslyn': return api('/api/v1/expedition/roslyn'+projectQuery,a);
      case 'compare_expedition_candidates': return api('/api/v1/expedition/compare'+projectQuery,a);
      case 'get_expedition_desk': {
        const desk=await api('/api/v1/expedition/desk'+projectQuery+'&missionId='+encodeURIComponent(a.missionId)+(a.brief?'&brief=1':''));
        if(!a.brief||!desk.guide)return desk;
        const g=desk.guide;
        return a.knownDigest===g.digest?{missionId:g.missionId,projectId:desk.projectId,unchanged:true,digest:g.digest}:{projectId:desk.projectId,...g};
      }
      case 'get_expedition': return api('/api/v1/expedition'+projectQuery+'&missionId='+encodeURIComponent(a.missionId));
      case 'advance_expedition': return api('/api/v1/expedition/advance'+projectQuery,a);
      case 'checkpoint_expedition': {const {idempotencyKey,...input}=a;return api('/api/v1/expedition/checkpoint'+projectQuery,input,idempotencyKey);}
      case 'escalate_expedition': return api('/api/v1/expedition/escalate'+projectQuery,a);
      case 'plan_orchestration': return api('/api/v1/orchestration' + projectQuery + '&missionId=' + encodeURIComponent(a.missionId));
      case 'spawn_temporary_mage': return api('/api/v1/temporary-mages'+projectQuery,a);
      case 'list_temporary_mages': return api('/api/v1/temporary-mages'+projectQuery+'&missionId='+encodeURIComponent(a.missionId));
      case 'record_temporary_mage_experience': return api('/api/v1/temporary-mages/experience'+projectQuery,a);
      case 'archive_temporary_mage': return api('/api/v1/temporary-mages/archive'+projectQuery,a);
      case 'propose_temporary_mage_ascension': return api('/api/v1/temporary-mages/ascension/propose'+projectQuery,a);
      case 'open_council_request': return api('/api/v1/council'+projectQuery,a);
      case 'list_council_requests': return api('/api/v1/council'+projectQuery+'&missionId='+encodeURIComponent(a.missionId)+'&limit='+encodeURIComponent(a.limit??100));
      case 'submit_council_opinion': {
        const {requestId,...input}=a;
        return api('/api/v1/council/'+encodeURIComponent(requestId)+'/opinion'+projectQuery,input);
      }
      case 'propose_engineering_tool_use': return api('/api/v1/tool-forge/use' + projectQuery, a);
      case 'read_engineering_tool_use': return api('/api/v1/tool-forge/use' + projectQuery + '&useId=' + encodeURIComponent(a.useId));
      case 'list_engineering_tool_reuse': return api('/api/v1/tool-forge/reuse' + projectQuery + '&toolId=' + encodeURIComponent(a.toolId) + '&version=' + encodeURIComponent(a.version) + '&packageHash=' + encodeURIComponent(a.packageHash));
      case 'read_adopted_global_summary': return api('/api/v1/global-guild/summary' + projectQuery + '&globalId=' + encodeURIComponent(a.globalId) + '&version=' + encodeURIComponent(a.version));
      case 'search_engineering_arsenal': return api('/api/v1/tool-forge/search'+projectQuery+'&query='+encodeURIComponent(a.query)+'&limit='+encodeURIComponent(a.limit??20));
      case 'list_engineering_tools': return api('/api/v1/tool-forge' + projectQuery);
      case 'stage_engineering_tool': return api('/api/v1/tool-forge' + projectQuery, a);
      case 'read_engineering_tool': return api('/api/v1/tool-forge/version' + projectQuery + '&toolId=' + encodeURIComponent(a.toolId) + '&version=' + encodeURIComponent(a.version));
      case 'list_research': return api('/api/v1/research' + projectQuery);
      case 'request_research': return api('/api/v1/research' + projectQuery, a);
      case 'read_research': return api('/api/v1/research/' + encodeURIComponent(a.researchId) + projectQuery);
      case 'command_arcane_extras': return api('/api/v1/portal/extras-action'+projectQuery,a);
      case 'read_arcane_extras': return api('/api/v1/portal/extras'+projectQuery+'&section='+encodeURIComponent(a.section)+(a.cursor?'&cursor='+encodeURIComponent(a.cursor):''));
      case 'get_creator_codex': return api('/api/v1/codex' + projectQuery);
      case 'list_learning': return api('/api/v1/learning' + projectQuery + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : '') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : ''));
      case 'classify_learning': return api('/api/v1/learning/classify' + projectQuery + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : '') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : ''));
      case 'capture_learning_proposal': return api('/api/v1/learning/curation' + projectQuery, a);
      case 'list_learning_curation': return api('/api/v1/learning/curation' + projectQuery + '&limit=' + encodeURIComponent(a.limit ?? 50) + '&offset=' + encodeURIComponent(a.offset ?? 0) + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : '') + (a.targetKind ? '&targetKind=' + encodeURIComponent(a.targetKind) : '') + (a.state ? '&state=' + encodeURIComponent(a.state) : ''));
      case 'get_entity_genealogy': return api('/api/v1/entity-history/genealogy' + projectQuery);
      case 'list_entity_history': return api('/api/v1/entity-history' + projectQuery);
      case 'read_entity_version': return api('/api/v1/entity-history/version' + projectQuery + '&entityId=' + encodeURIComponent(a.entityId) + '&version=' + encodeURIComponent(a.version));
      case 'inspect_unity_assets': return api('/api/v1/unity/inspect' + projectQuery, a);
      case 'analyze_impact': return api('/api/v1/oracle' + projectQuery, a);
      case 'build_context_pack': return api('/api/v1/context-pack' + projectQuery, a);
      case 'verify_context_pack': return api('/api/v1/context-pack/verify' + projectQuery, a);
      case 'list_missions': return api('/api/v1/missions' + projectQuery + (a.cursor ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : ''));
      case 'create_mission': return api('/api/v1/missions' + projectQuery, { objective: a.objective, scope: a.scope }, a.idempotencyKey);
      case 'read_mission': return api(missionPath(a.missionId) + projectQuery);
      case 'request_domain_decision_intent': return api('/api/v1/human-intents'+projectQuery,a);
       case 'request_task_authority_intent': return api('/api/v1/human-intents'+projectQuery,{operationKind:'task.authorize',...a});
      case 'get_arcane_desk': return api('/api/v1/portal/desk'+projectQuery+(a.cursor?'&cursor='+encodeURIComponent(a.cursor):'')+(a.query?'&q='+encodeURIComponent(a.query):''));
      case 'get_current_task_intent': return api('/api/v1/human-intents'+projectQuery+'&missionId='+encodeURIComponent(a.missionId)+'&taskId='+encodeURIComponent(a.taskId));
      case 'get_human_intent': return api('/api/v1/human-intents'+projectQuery+'&intentId='+encodeURIComponent(a.intentId));
      case 'resume_mission': return api(missionPath(a.missionId) + '/resume' + projectQuery);
      case 'list_mission_results': return api(missionPath(a.missionId) + '/results' + projectQuery);
      case 'get_companion_capabilities': {
        const status = await api('/api/status');
        return {
          coreVersion: status.version,
          companionVersion: rootPkg.version,
          core: status.capabilities ?? null,
          hookDiagnostics: status.capabilities?.hookDiagnostics ?? null,
          mode: status.capabilities?.features?.includes('durable_missions') ? 'mission_protocol_available' : 'legacy',
          hostDiscovery: 'not_tested'
        };
      }
      case 'open_mission_question': return api('/api/v1/questions' + projectQuery, a.question, a.idempotencyKey);
      case 'list_mission_answers': return api('/api/v1/questions' + projectQuery + '&missionId=' + encodeURIComponent(a.missionId) + (a.cursor ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : ''));
      case 'acknowledge_mission_answer': {
        const { questionId, idempotencyKey, ...body } = a;
        return api('/api/v1/questions/' + encodeURIComponent(questionId) + '/ack' + projectQuery, body, idempotencyKey);
      }
      case 'revise_mission_plan': return missionWrite('plans');
      case 'record_mission_strategy': return missionWrite('strategy');
      case 'list_mission_strategy': return api(missionPath(a.missionId) + '/strategy' + projectQuery + '&cursor=' + encodeURIComponent(a.cursor ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 50));
      case 'bind_mission_session': return missionWrite('bindings');
      case 'branch_mission': return missionWrite('branches');
      case 'transition_mission': return missionWrite('transitions');
      case 'check_mission_criterion': return missionWrite('criteria');
      case 'inspect_workspace': return api('/api/v1/operations' + projectQuery, { kind: 'workspace.inspect', input: { paths: a.paths } }, a.idempotencyKey);
      case 'get_operation': return api('/api/v1/operations/' + encodeURIComponent(a.operationId) + projectQuery);
      case 'cancel_operation': return api('/api/v1/operations/' + encodeURIComponent(a.operationId) + '/cancel' + projectQuery, { expectedRevision: a.expectedRevision });
      case 'get_catalog': {
        const value = await api('/api/catalog' + projectQuery);
        return diagnostic ? { connected: true, scope: 'diagnostic_only', catalogAccessible: true, hostDiscovery: 'not_tested' } : value;
      }
      case 'start_run': return emit('run.started', a, { title: a.title });
      case 'finish_run': {
        if (!['finished', 'failed'].includes(a.status)) throw Error('Invalid status');
        return emit('run.' + a.status, a, { summary: a.summary });
      }
      case 'get_mission': return snapshot();
      case 'register_plan': return emit('plan.registered', a, a.plan);
      case 'report_checkpoint': return emit('checkpoint.reported', a, a.checkpoint, a.evidenceRefs);
      case 'report_incident': return api('/api/incidents/report' + projectQuery, a);
      case 'propose_candidate': return emit('candidate.proposed', a, a.candidate);
      case 'prepare_candidate': return api('/api/academy/prepare' + projectQuery, a.spec);
      case 'get_candidate_diff': return api('/api/academy/diff' + projectQuery + '&candidateId=' + encodeURIComponent(a.candidateId) + (a.version !== undefined ? '&version=' + a.version : ''));
      case 'record_review': return emit('candidate.reviewed', a, { ...a.review, reviewer: a.agentDefinitionId }, a.evidenceRefs);
      case 'record_candidate_trial': return emit('candidate.trialed', a, a.candidate, a.evidenceRefs);
      case 'record_candidate_install': throw new McpValidationError({ code: 'POLICY_DENIED', tool: n, field: '$', message: 'candidate.installed cannot be claimed by an agent; use the local user Academy install action (/api/academy/install)', hint: 'Ask the local user to install the approved candidate via /api/academy/install or the Academy UI.' });
      case 'record_decree': return emit('decree.changed', a, a.decree);
      case 'list_answers': {
        const s = await snapshot();
        return s.questions.filter(q => q.sessionId === a.sessionId && q.runId === a.runId && q.state === 'awaiting_delivery' && s.runs.some(r => r.sessionId === q.sessionId && r.id === q.runId && r.plan?.version === q.planVersion && !['failed', 'reported_finished'].includes(r.state)));
      }
      case 'acknowledge_answer': return emit('question.acknowledged', a, a.question);
      case 'list_open_questions': return (await snapshot()).questions.filter(q => ['open', 'deferred'].includes(q.state));
      case 'list_pending_by_run': {
        const s = await snapshot();
        return {
          questions: s.questions.filter(q => q.sessionId === a.sessionId && q.runId === a.runId && ['open', 'deferred', 'awaiting_delivery'].includes(q.state)),
          helpRequests: (s.helpRequests ?? []).filter(h => h.sessionId === a.sessionId && h.runId === a.runId && h.state !== 'resolved')
        };
      }
      case 'open_question': return emit('question.opened', a, a.question);
      case 'list_help_requests': {
        const s = await snapshot();
        return (s.helpRequests ?? []).filter(h => !a.state || h.state === a.state);
      }
      case 'request_help': return emit('help.requested', a, a.help);
      case 'record_opinion': return emit('help.opinion_recorded', a, a.opinion, a.evidenceRefs ?? []);
      case 'record_resolution': return emit('help.resolved', a, a.resolution, a.evidenceRefs ?? []);
      case 'buscar_conhecimento': return api('/api/knowledge/search' + projectQuery, a);
      case 'ler_conhecimento': return api('/api/knowledge/read' + projectQuery + '&id=' + encodeURIComponent(a.id) + (a.version ? '&version=' + encodeURIComponent(a.version) : '') + (a.section ? '&section=' + encodeURIComponent(a.section) : '') + (a.maxBytes ? '&maxBytes=' + a.maxBytes : ''));
      case 'get_system_context': return api('/api/knowledge/context' + projectQuery, a);
      case 'search_incidents': return api('/api/incidents/search' + projectQuery + '&q=' + encodeURIComponent(a.query ?? '') + (a.status ? '&status=' + encodeURIComponent(a.status) : '') + (a.dossier ? '&dossier=' + encodeURIComponent(a.dossier) : ''));
      case 'sugerir_verificadores': return api('/api/checkers/suggest' + projectQuery, a);
      case 'listar_resumos_desatualizados': return stale(config.root, a.base);
      case 'registrar_revisao_sistema': return api('/api/dossiers/review' + projectQuery, a);
      case 'executar_verificador': return api('/api/checkers/run' + projectQuery, a);
      case 'record_delegation': {
        const d = a.delegation;
        if (!d.reason || !d.goal || !d.acceptance || !Array.isArray(d.paths)) throw Error('Delegation contract required');
        return emit('delegation.recorded', a, d);
      }
      case 'suggest_specialist': return api('/api/delegations/suggest' + projectQuery, a);
      case 'list_delegations': return api('/api/delegations' + projectQuery + (a.state ? '&state=' + encodeURIComponent(a.state) : '') + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : ''));
      case 'reserve_task': return api('/api/delegations/reserve' + projectQuery, a.contract);
      case 'prepare_delegation_handoff': return api('/api/v1/delegation-handoff'+projectQuery,a);
      case 'renew_task_lease': return api('/api/delegations/renew' + projectQuery, a);
      case 'release_task': return api('/api/delegations/release' + projectQuery, a);
      case 'record_task_result': return api('/api/delegations/result' + projectQuery, { delegationId: a.delegationId, ...a.result });
      case 'get_metrics': return api('/api/metrics' + projectQuery + (a.optIn === false ? '&optIn=false' : ''));
      case 'record_outcome': return api('/api/metrics/outcome' + projectQuery, a);
      case 'discover_project': return api('/api/foundation/discover' + projectQuery, a);
      case 'propose_foundation': return api('/api/foundation/propose' + projectQuery, a);
      case 'revise_foundation_proposal': return api('/api/foundation/revise' + projectQuery, a);
      case 'get_foundation_status': {
        const viewSuffix = a.full === true ? '' : '&view=compact';
        const value = await api('/api/foundation/status' + projectQuery + viewSuffix);
        return diagnostic ? { connected: true, scope: 'diagnostic_only', foundationEndpointAccessible: true, hostDiscovery: 'not_tested' } : value;
      }
      case 'get_arcane_world_layout': return api('/api/world/layout' + projectQuery);
      case 'get_foundation_preview': return api('/api/foundation/preview' + projectQuery);
      case 'read_foundation_preview_artifact': return api('/api/foundation/preview/artifact' + projectQuery + '&path=' + encodeURIComponent(a.path) + '&expectedProposalHash=' + encodeURIComponent(a.expectedProposalHash) + '&expectedPreviewHash=' + encodeURIComponent(a.expectedPreviewHash) + '&offset=' + encodeURIComponent(a.offset ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 12000));
      case 'get_foundation_quality': return api('/api/foundation/quality' + projectQuery + (a.full === true ? '&full=true' : '&compact=true') + (a.recompute === true ? '&recompute=true' : '') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : ''));
      case 'read_regeneration_learning': return api('/api/foundation/regenerate/learning' + projectQuery + '&path=' + encodeURIComponent(a.path) + '&offset=' + encodeURIComponent(a.offset ?? 0));
      case 'review_regeneration_learning': return api('/api/foundation/regenerate/review-learning' + projectQuery, a);
      case 'list_learning_events': return api('/api/foundation/learning-events' + projectQuery + '&cursor=' + encodeURIComponent(a.cursor ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 20));
      case 'read_previous_foundation_review': return api('/api/foundation/previous-review' + projectQuery + '&offset=' + encodeURIComponent(a.offset ?? 0) + '&limit=' + encodeURIComponent(a.limit ?? 20));
      case 'reconcile_previous_foundation_review': return api('/api/foundation/previous-review' + projectQuery, a);
      case 'list_learning_archives': return api('/api/foundation/learning-archives' + projectQuery);
      case 'read_learning_archive': return api('/api/foundation/learning-archive' + projectQuery + '&archiveId=' + encodeURIComponent(a.archiveId) + '&path=' + encodeURIComponent(a.path) + '&offset=' + encodeURIComponent(a.offset ?? 0));
      case 'get_regeneration_plan': return api('/api/foundation/regenerate/plan' + projectQuery + (a.full === true ? '' : '&compact=true') + (a.cursor !== undefined ? '&cursor=' + encodeURIComponent(a.cursor) : '') + (a.limit !== undefined ? '&limit=' + encodeURIComponent(a.limit) : ''));
      case 'plan_foundation_regeneration': return api('/api/foundation/regenerate/plan' + projectQuery, a);
      case 'record_entity_usage': return emit('entity.used', a, { entityId: a.entityId, entityVersion: a.entityVersion ?? 1, entityHash: a.entityHash, executionMode: a.executionMode ?? 'skill_reference_only', entityKind: a.entityKind ?? 'skill', summary: a.summary ?? '' });
      case 'get_architecture_map': return api('/api/foundation/architecture-map' + projectQuery);
      case 'run_reconnaissance': return api('/api/foundation/reconnaissance' + projectQuery, a);
      case 'simulate_foundation_routing': return api('/api/foundation/simulate-routing' + projectQuery, a ?? {});
      case 'recover_foundation_session': return api('/api/foundation/recover-session' + projectQuery, a ?? {});
      case 'list_foundation_risks': return api('/api/foundation/risks' + projectQuery + (a.report === true ? '&report=true' : '') + (a.state ? '&state=' + encodeURIComponent(a.state) : '') + (a.severity ? '&severity=' + encodeURIComponent(a.severity) : '') + '&limit=' + encodeURIComponent(a.limit ?? 50) + '&offset=' + encodeURIComponent(a.offset ?? 0));
      case 'record_foundation_risk': return api('/api/foundation/risks' + projectQuery, a ?? {});
      case 'get_project_activation': return api('/api/activation/status' + projectQuery);
      case 'request_project_consent': return api('/api/activation/request' + projectQuery, a ?? {});
      case 'propose_incremental_evolution': return api('/api/foundation/evolution/propose' + projectQuery, a ?? {});
      case 'list_incremental_evolutions': return api('/api/foundation/evolution/list' + projectQuery + (a.state ? '&state=' + encodeURIComponent(a.state) : '') + (a.missionId ? '&missionId=' + encodeURIComponent(a.missionId) : '') + '&limit=' + encodeURIComponent(a.limit ?? 50) + '&offset=' + encodeURIComponent(a.offset ?? 0));
      case 'prepare_project': return a.readOnly === true ? api('/api/v1/reconciliation/status' + projectQuery) : api('/api/v1/reconciliation/run' + projectQuery, a ?? {});
    }
  }

  return { call, api, diagnosticOnly, assertDiagnosticLifetime, base, diagnosticNames };
}
