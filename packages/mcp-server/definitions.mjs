import { revisionSchema } from '../project-kit/foundation/revision-schema.mjs';

const object = (properties, required = [], extra = {}) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
  ...extra
});

const openObject = (properties = {}, required = [], extra = {}) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: true,
  ...extra
});

const str = { type: 'string' };
const nonEmptyStr = { type: 'string', minLength: 1, maxLength: 4000 };
const idStr = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$' };
const sha256Str = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const num = { type: 'number' };
const intGe0 = { type: 'integer', minimum: 0 };
const intGe1 = { type: 'integer', minimum: 1 };
const bool = { type: 'boolean' };
const strArr = (extra = {}) => ({ type: 'array', items: str, ...extra });

const rootScopes = {
  type: 'array',
  items: object({
    path: { ...str, description: 'Existing project-relative directory; omit synthetic root ".". No absolute paths or traversal.' },
    classification: { type: 'string', enum: ['authored_candidate', 'external_dependency', 'unknown', 'example', 'generated'] },
    reason: str,
    evidenceRefs: { type: 'array', items: str, minItems: 1, maxItems: 16 },
    systemName: { ...str, description: 'Optional name for an evidenced authored logical subsystem; nested named scopes split monolithic assemblies without editing project files.' }
  }, ['path', 'classification', 'reason', 'evidenceRefs'])
};

const context = {
  sessionId: idStr,
  runId: idStr,
  agentDefinitionId: idStr,
  taskId: idStr
};

const missionScopeSchema = object({
  included: { type: 'array', items: { ...str, minLength: 1, maxLength: 500 }, minItems: 1, maxItems: 100, description: 'Included project-relative paths (e.g. ["Assets/MyTool"]).' },
  excluded: { type: 'array', items: { ...str, minLength: 1, maxLength: 500 }, maxItems: 100, description: 'Excluded project-relative paths (can be []).' }
}, ['included', 'excluded']);

const missionCriterionCheckSchema = {
  oneOf: [
    object({
      kind: { type: 'string', const: 'file_sha256' },
      path: { ...str, minLength: 1, maxLength: 500, description: 'Project-relative file path within mission scope.included.' },
      sha256: { ...sha256Str, description: 'Expected 64-hex lowercase SHA-256 of the file.' }
    }, ['kind', 'path', 'sha256'], { description: 'Deterministic exact-file SHA-256 check.' }),
    object({
      kind: { type: 'string', const: 'pending_checker' },
      checkerId: { ...idStr, description: 'Canonical allowlisted checker ID (e.g. "unity-duplicate-guid").' },
      suiteHash: { ...sha256Str, description: '64-hex SHA-256 hash of the test suite or verification contract.' }
    }, ['kind', 'checkerId', 'suiteHash'], { description: 'Pending deterministic checker check.' })
  ],
  description: 'Technical criterion verification contract (required when type is "technical"; MUST be omitted when type is "human").'
};

const missionCriterionSchema = object({
  id: { ...idStr, description: 'Unique criterion ID within the task.' },
  description: { ...nonEmptyStr, maxLength: 500 },
  type: { type: 'string', enum: ['human', 'technical'], description: 'Use "human" for manual review/homologation (no check object) or "technical" with check.' },
  check: missionCriterionCheckSchema
}, ['id', 'description', 'type']);

const missionPlanTaskSchema = object({
  id: { ...idStr, description: 'Unique task ID in the plan DAG.' },
  title: { ...nonEmptyStr, maxLength: 300 },
  weight: { type: 'number', minimum: 0.000001, maximum: 1, description: 'Positive weight in (0, 1]; sum of all task weights must equal 1.' },
  dependsOn: { type: 'array', items: idStr, maxItems: 100, description: 'IDs of prerequisite tasks (must be acyclic; use [] if none).' },
  criteria: { type: 'array', items: missionCriterionSchema, minItems: 1, maxItems: 20 },
  work: object({specialistId:idStr,mode:{type:'string',enum:['consultation','contribution','direct']},readScope:strArr({maxItems:32}),writeScope:strArr({maxItems:32})},['specialistId','mode','readScope','writeScope'])
}, ['id', 'title', 'weight', 'dependsOn', 'criteria']);

const v2MissionPlanSchema = object({
  tasks: {
    type: 'array',
    items: missionPlanTaskSchema,
    minItems: 1,
    maxItems: 100,
    description: 'Weighted acyclic task list whose weights sum to 1. Existing criteria from prior versions cannot be dropped or modified.'
  }
}, ['tasks'], {
  description: 'V2 durable mission plan (do NOT include a version key; server assigns version monotonically).'
});

const v1RunPlanSchema = object({
  version: { ...intGe1, description: 'Strictly increasing plan version integer (>= 1) for the V1 run.' },
  tasks: {
    type: 'array',
    minItems: 1,
    maxItems: 500,
    items: object({
      id: idStr,
      title: str,
      description: str,
      weight: { type: 'number', minimum: 0.000001 },
      parentId: idStr,
      dependsOn: { type: 'array', items: idStr },
      milestones: {
        type: 'array',
        minItems: 1,
        items: object({
          id: idStr,
          title: str,
          fraction: { type: 'number', minimum: 0.000001, maximum: 1, description: 'Positive fraction; sum of milestone fractions per task must equal 1.' }
        }, ['id', 'fraction'], { additionalProperties: true })
      }
    }, ['id', 'weight', 'milestones'], { additionalProperties: true })
  }
}, ['version', 'tasks'], {
  description: 'V1 run plan (requires tasks[].milestones whose fractions sum to 1). Distinct from V2 revise_mission_plan.'
});

const continuationSchema = object({
  receipt: object({
    schemaVersion: { type: 'integer', const: 1 },
    stage: intGe1,
    binding: object({
      projectId: { type: ['string', 'null'] },
      missionId: { type: ['string', 'null'] },
      proposalHash: { type: ['string', 'null'] },
      scopeHash: { type: ['string', 'null'] },
      planVersion: { type: ['integer', 'null'] },
      planHash: { type: ['string', 'null'] }
    }, ['projectId', 'missionId', 'proposalHash', 'scopeHash', 'planVersion', 'planHash']),
    impactHash: { type: ['string', 'null'] },
    indexRevision: { type: ['integer', 'null'] },
    deliveredEntries: {
      type: 'array',
      items: object({
        id: str,
        hash: str
      }, ['id', 'hash'], { additionalProperties: true })
    },
    receiptHash: sha256Str
  }, ['schemaVersion', 'stage', 'binding', 'deliveredEntries', 'receiptHash']),
  stage: intGe1,
  fromPackHash: { type: ['string', 'null'] },
  requestedSections: strArr()
}, ['receipt'], { description: 'Server-issued progressive continuation state from a previous build_context_pack response.' });

const toolJsonSchemaNode = openObject({
  type: { type: 'string', enum: ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'] },
  properties: openObject({}, [], { description: 'Closed map of property schemas when type is "object".' }),
  required: strArr(),
  additionalProperties: bool,
  items: openObject({}, [], { description: 'Item schema when type is "array".' })
}, ['type'], { description: 'Bounded JSON schema node (max depth 6).' });

export const defs = {
  get_catalog: [object({}), 'Project catalog with general fallbacks'],
  propose_expedition_contribution: [object({missionId:idStr,delegationId:idStr,expectedLeaseRevision:intGe1,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128},files:{type:'array',minItems:1,maxItems:16,items:object({path:{...str,minLength:1,maxLength:500},expectedBaseHash:{type:['string','null'],pattern:'^[a-f0-9]{64}object({missionId:idStr},['missionId']), 'Read current durable DAG waves, ready tasks, ownership, blockers and receipts; never infers host execution.'],
  advance_expedition: [object({missionId:idStr,expectedSnapshotHash:{...str,pattern:'^[a-f0-9]{64}object({ missionId: idStr }, ['missionId']), 'Prepare current Core DAG and adaptive Oracle/team recommendations, without dispatch or write authorization'],
  spawn_temporary_mage: [object({temporaryId:idStr,missionId:idStr,role:idStr,paths:strArr({minItems:1,maxItems:20}),competencies:strArr({maxItems:20}),parentDefinitionId:idStr,budget:object({maxTasks:{type:'integer',minimum:1,maximum:20},maxRuns:{type:'integer',minimum:1,maximum:10},expiresAt:str},['maxTasks','maxRuns']),reason:{...nonEmptyStr,maxLength:500}},['temporaryId','missionId','paths','budget','reason']), 'Prepare a temporary scoped cooperative reference in a current durable mission. No host invocation. maxRuns counts reservation attempts, not provider usage.'],
  list_temporary_mages: [object({missionId:idStr},['missionId']), 'Read temporary mage definitions, reservation limits and preserved experiences for a mission.'],
  record_temporary_mage_experience: [object({temporaryId:idStr,runId:idStr,summary:{...nonEmptyStr,maxLength:1000},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','summary','evidenceRefs']), 'Preserve experience linked to actual scoped Core receipts; does not prove native invocation.'],
  archive_temporary_mage: [object({temporaryId:idStr,expectedRevision:intGe1,reason:{...nonEmptyStr,maxLength:500}},['temporaryId','expectedRevision','reason']), 'Archive a temporary reference after releasing cooperative reservations.'],
  propose_temporary_mage_ascension: [object({temporaryId:idStr,expectedRevision:intGe1,targetPermanentId:idStr,reason:{...nonEmptyStr,maxLength:800},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','expectedRevision','targetPermanentId','reason','evidenceRefs']), 'Prepare supervised ascension from preserved experience. No installation or native activation.'],
  open_council_request: [object({requestId:idStr,missionId:idStr,taskId:idStr,blocking:bool,tier:{type:'string',enum:['consultation','assistance','technical','supreme']},requesterId:idStr,question:{...nonEmptyStr,maxLength:1500},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','missionId','tier','requesterId','question']), 'Register a Council consultation for the current mission plan. Requester ID is declared, not native identity proof. Stable requestId required.'],
  list_council_requests: [object({missionId:idStr,limit:{type:'integer',minimum:1,maximum:100}},['missionId']), 'Read project-scoped Council requests; no authority grant or automatic dispatch'],
  submit_council_opinion: [object({requestId:idStr,expectedRevision:intGe0,authorId:idStr,sessionId:idStr,runId:idStr,recommendation:{...nonEmptyStr,maxLength:1500},divergence:{...nonEmptyStr,maxLength:1000},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','expectedRevision','authorId','recommendation']), 'Record an advisory opinion; project-agent token cannot establish independent reviewer identity. Final decision remains local-user-only.'],
  propose_engineering_tool_use: [object({
    useId: idStr,
    missionId: idStr,
    planVersion: intGe1,
    planHash: sha256Str,
    toolId: idStr,
    toolVersion: intGe1,
    packageHash: sha256Str,
    input: openObject({}, [], { description: 'Input arguments conforming to the staged tool manifest.inputSchema (inspect via read_engineering_tool).' }),
    purpose: nonEmptyStr
  }, ['useId', 'missionId', 'planVersion', 'planHash', 'toolId', 'toolVersion', 'packageHash', 'input', 'purpose']), 'Propose one bounded pure tool use; independent local-user review and execution required'],
  read_engineering_tool_use: [object({ useId: idStr }, ['useId']), 'Read exact mission tool request and receipt; no execution authority'],
  list_engineering_tool_reuse: [object({ toolId: idStr, version: intGe1, packageHash: sha256Str }, ['toolId', 'version', 'packageHash']), 'List exact-version observed use receipts; no host invocation inference'],
  read_adopted_global_summary: [object({ globalId: idStr, version: intGe1 }, ['globalId', 'version']), 'Read only an explicitly adopted, non-revoked generalized advisory summary; never raw origin or executable instructions'],
  list_engineering_tools: [object({}, []), 'List staged engineering tool versions; no execution authorization'],
  stage_engineering_tool: [object({
    expectedVersion: intGe0,
    manifest: object({
      toolId: idStr,
      title: { ...nonEmptyStr, maxLength: 120 },
      purpose: { ...nonEmptyStr, maxLength: 1000 },
      runtime: { type: 'string', enum: ['node', 'python', 'dotnet'] },
      entrypoint: { ...nonEmptyStr, maxLength: 300 },
      origin: { ...nonEmptyStr, maxLength: 500 },
      license: { ...nonEmptyStr, maxLength: 120 },
      dependencies: {
        type: 'array',
        maxItems: 23,
        items: object({ path: nonEmptyStr, sha256: sha256Str }, ['path', 'sha256'])
      },
      permissions: object({
        readPaths: strArr({ maxItems: 32 }),
        writePaths: strArr({ maxItems: 32 }),
        network: { type: 'boolean', const: false, description: 'Network must be false for staged tools.' }
      }, ['readPaths', 'writePaths', 'network']),
      risk: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
      timeoutMs: { type: 'integer', minimum: 50, maximum: 120000 },
      maxMemoryMiB: { type: 'integer', minimum: 16, maximum: 4096 },
      inputSchema: toolJsonSchemaNode,
      outputSchema: toolJsonSchemaNode,
      tests: { type: 'array', items: nonEmptyStr, minItems: 1, maxItems: 16 }
    }, ['toolId', 'title', 'purpose', 'runtime', 'entrypoint', 'origin', 'license', 'dependencies', 'permissions', 'risk', 'timeoutMs', 'maxMemoryMiB', 'inputSchema', 'outputSchema', 'tests']),
    files: {
      type: 'array',
      minItems: 1,
      maxItems: 24,
      items: object({ path: nonEmptyStr, sha256: sha256Str, content: str }, ['path', 'sha256', 'content'])
    }
  }, ['expectedVersion', 'manifest', 'files']), 'Stage immutable explicit source data for review; no execution, promotion or permissions'],
  read_engineering_tool: [object({ toolId: idStr, version: intGe1 }, ['toolId', 'version']), 'Read and verify explicit staged tool metadata; source review local user only'],
  list_research: [object({}, []), 'Read bounded Scriptorium queue and local reservation budget'],
  request_research: [object({ researchId: idStr, question: nonEmptyStr, impact: num, units: num, validUntil: nonEmptyStr }, ['researchId', 'question', 'impact', 'units', 'validUntil']), 'Queue research proposal; does not launch host or reserve resources'],
  read_research: [object({ researchId: idStr }, ['researchId']), 'Read reported research sources as unvalidated hypotheses'],
  get_creator_codex: [object({}, []), 'Read active project-local Creator Codex context; never execution permission'],
  list_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Read bounded Core criterion experience history; no promotion'],
  classify_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Review proposed learning destinations from Core receipts; no facts, promotion or execution granted'],
  capture_learning_proposal: [object({
    proposalKind: { type: 'string', enum: ['core_receipt', 'mission_experience'], description: 'Optional explicit variant discriminator ("core_receipt" or "mission_experience").' },
    sourceId: idStr,
    sourceHash: sha256Str,
    proposalId: idStr,
    missionId: idStr,
    runId: idStr,
    sessionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    epistemicStatus: { type: 'string', enum: ['fact', 'hypothesis'], description: 'Use "fact" (with evidenceRefs) or "hypothesis"; validated_learning cannot be declared by agents.' },
    title: { ...nonEmptyStr, maxLength: 300 },
    summary: { ...nonEmptyStr, maxLength: 2000 },
    attempt: { ...nonEmptyStr, maxLength: 2000 },
    errorObserved: { ...nonEmptyStr, maxLength: 2000 },
    rootCause: { ...nonEmptyStr, maxLength: 2000 },
    fixApplied: { ...nonEmptyStr, maxLength: 2000 },
    reproduction: { ...nonEmptyStr, maxLength: 2000 },
    entityIds: strArr({ maxItems: 32 }),
    evidenceRefs: strArr({ maxItems: 30 }),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, [], {
    oneOf: [
      {
        properties: { proposalKind: { type: 'string', const: 'core_receipt' }, proposalId: sha256Str },
        required: ['sourceId', 'sourceHash', 'proposalId'],
        not: { anyOf: [{ required: ['targetKind'] }, { required: ['epistemicStatus'] }, { required: ['title'] }, { required: ['summary'] }] },
        description: 'Variant A (core_receipt): curate Core learning observation by sourceId + sourceHash + 64-hex proposalId.'
      },
      {
        properties: { proposalKind: { type: 'string', const: 'mission_experience' } },
        required: ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs'],
        not: { anyOf: [{ required: ['sourceId'] }, { required: ['sourceHash'] }] },
        description: 'Variant B (mission_experience): capture structured mission experience (do not include sourceId/sourceHash).'
      }
    ],
    description: 'Persist either a Core-receipt curation (sourceId, sourceHash, proposalId) OR a structured mission experience (targetKind, epistemicStatus, title, summary, evidenceRefs).'
  }), 'Persist a Core-derived or structured mission experience learning proposal for independent Academy review; never auto-promotes.'],
  list_learning_curation: [object({
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0,
    missionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    state: { type: 'string', enum: ['awaiting_review', 'accepted_for_staging', 'candidate_linked', 'tool_linked', 'rejected', 'deferred'] }
  }, []), 'List persisted learning proposals and review states (optionally filtered by missionId/targetKind/state), not active instructions.'],
  get_entity_genealogy: [object({}, []), 'Read exact archived entity-version ancestry graph; no inferred competency or activation.'],
  list_entity_history: [object({}, []), 'List explicitly archived entity versions and declared ancestry; no activation'],
  read_entity_version: [object({ entityId: idStr, version: intGe1 }, ['entityId', 'version']), 'Read hash-bound historical version metadata; no source or inherited competence'],
  inspect_unity_assets: [object({ maxFiles: intGe1, maxBytes: intGe1 }, []), 'Bounded static Unity scene/prefab script-reference inspection; no Editor verification'],
  analyze_impact: [object({ paths: strArr({ minItems: 1 }), missionId: idStr }, ['paths']), 'Oracle: bounded observed change impact, uncertainty and specialist relevance; no write authorization'],
  build_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths']), 'Tear Arcano: selected evidence, mission-scoped competencies, dossiers and progressive continuation within byte budget'],
  verify_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    expectedPackHash: sha256Str,
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths', 'expectedPackHash']), 'Recompute bounded context and reject stale pack hashes; not execution permission'],
  list_missions: [object({ cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }), 'List durable project missions, independent of chat runs'],
  create_mission: [object({
    objective: { ...nonEmptyStr, maxLength: 2000 },
    scope: missionScopeSchema,
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['objective', 'scope', 'idempotencyKey'], {
    examples: [{ objective: 'Implement Pixel Art Studio', scope: { included: ['Assets/Tools'], excluded: [] }, idempotencyKey: 'create-m1' }]
  }), 'Create durable mission; server observes Git baseline; not permission to edit'],
  read_mission: [object({ missionId: idStr }, ['missionId']), 'Read persistent mission and immutable current plan'],
  request_domain_decision_intent: [object({operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile','expedition.contribution','expedition.integration','expedition.resume','expedition.release','expedition.reject','expedition.preserve','expedition.replan']},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},['operationKind','targetId','targetRevision','reason','idempotencyKey']), 'Prepare a Guild ascension or Council decision; never confirms or grants execution. Core validates the exact operation payload.'],
  request_task_authority_intent: [object({missionId:idStr,taskId:idStr,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','taskId','reason','idempotencyKey']), 'Request a human decision on a current task. Never grants authority, executes a task or confirms a decision.'],
  get_arcane_desk: [object({cursor:idStr,query:{type:'string',maxLength:160}},[]), 'Read bounded project-scoped Desk, attention and search projection. No privileged effect.'],
  get_current_task_intent: [object({missionId:idStr,taskId:idStr},['missionId','taskId']), 'Read latest task intent for current plan; never returns a confirmation nonce.'],
  get_human_intent: [object({intentId:idStr},['intentId']), 'Read the project-scoped intent and its canonical receipt if decided. No human approval capability.'],
  resume_mission: [object({ missionId: idStr }, ['missionId']), 'Read mission, explicit bindings, diagnostics, current baseline and change warning; no implicit rebind'],
  revise_mission_plan: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    expectedVersion: { ...intGe0, description: 'Expected current_plan_version (0 when no plan has been registered yet).' },
    plan: v2MissionPlanSchema,
    reason: { ...nonEmptyStr, maxLength: 500 },
    failedDelegationId: idStr,
    retrospective: { ...bool, description: 'Set true ONLY when recovering an existing mission that has planVersion: null; preserves absence of historical pre-registration.' },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'expectedVersion', 'plan', 'reason', 'idempotencyKey'], {
    examples: [{
      missionId: 'mission-123',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-v1',
      plan: { tasks: [{ id: 'task-1', title: 'Implement feature', weight: 1, dependsOn: [], criteria: [{ id: 'crit-1', description: 'Manual review', type: 'human' }] }] }
    }]
  }), 'Register immutable weighted DAG and criteria; existing criteria cannot be dropped or changed'],
  record_mission_strategy: [object({ missionId: idStr, expectedRevision: intGe0, expectedStrategyHash: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'Current strategyHash from resume_mission/list_mission_strategy; omit or pass null ONLY when no strategy has been recorded yet for this mission.' }, reason: { ...nonEmptyStr, maxLength: 500 }, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'reason', 'idempotencyKey']), 'Journal a current orchestration preview; no dispatch or write authorization'],
  list_mission_strategy: [object({ missionId: idStr, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, ['missionId']), 'Read bounded strategy and replan timeline'],
  bind_mission_session: [object({ missionId: idStr, expectedRevision: intGe0, sessionId: idStr, runId: idStr, replacePrimary: bool, expectedPrimaryVersion: intGe1, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'sessionId', 'idempotencyKey']), 'Explicitly bind session and optionally run; no host-observation inference'],
  branch_mission: [object({ missionId: idStr, objective: { ...nonEmptyStr, maxLength: 2000 }, scope: missionScopeSchema, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'objective', 'scope', 'idempotencyKey']), 'Create child mission with independent scope; not a Git worktree'],
  transition_mission: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    targetState: {
      type: 'string',
      enum: ['preparing', 'planned', 'executing', 'review', 'implemented', 'awaiting_creator', 'blocked', 'suspended', 'validated', 'archived'],
      description: 'Target lifecycle state. Note: "validated" cannot be declared by agents; "archived" requires local_user.'
    },
    reason: { ...nonEmptyStr, maxLength: 500 },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'targetState', 'reason', 'idempotencyKey']), 'Declare mission state; validated is not a client transition'],
  check_mission_criterion: [object({ missionId: idStr, expectedRevision: intGe0, planVersion: intGe1, taskId: idStr, criterionId: idStr, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'planVersion', 'taskId', 'criterionId', 'idempotencyKey']), 'Run exact-file SHA-256 criterion; not general technical validation or promotion'],
  list_mission_results: [object({ missionId: idStr }, ['missionId']), 'Read criterion history tied to immutable plan versions'],
  get_companion_capabilities: [object({}), 'Observe Core protocol/features; host discovery still requires real proof'],
  open_mission_question: [object({
    question: object({
      missionId: idStr,
      planVersion: intGe1,
      taskId: { type: ['string', 'null'], description: 'Required task ID when blocking is true.' },
      context: { ...nonEmptyStr, maxLength: 2000 },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 6,
        items: object({
          id: idStr,
          label: { ...nonEmptyStr, maxLength: 200 },
          impact: { ...nonEmptyStr, maxLength: 600 }
        }, ['id', 'label', 'impact'])
      },
      recommendation: { ...idStr, description: 'Must match one of options[].id.' },
      blocking: bool,
      expiresAt: { type: ['string', 'null'], maxLength: 40, description: 'Optional future ISO-8601 timestamp or null.' }
    }, ['missionId', 'planVersion', 'context', 'options', 'recommendation', 'blocking']),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['question', 'idempotencyKey'], {
    examples: [{
      idempotencyKey: 'q-1',
      question: {
        missionId: 'mission-123',
        planVersion: 1,
        taskId: 'task-1',
        context: 'Choose storage format',
        options: [{ id: 'opt-a', label: 'ScriptableObject', impact: 'Native Unity asset' }, { id: 'opt-b', label: 'JSON', impact: 'Plain text file' }],
        recommendation: 'opt-a',
        blocking: true
      }
    }]
  }), 'Open version-bound creator consultation, not an approval'],
  list_mission_answers: [object({ missionId: idStr, cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['missionId']), 'Read version-bound mission questions and answers; stale responses must not be used'],
  acknowledge_mission_answer: [object({ questionId: idStr, answerId: idStr, sessionId: idStr, planVersion: intGe1, expectedRevision: intGe0, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['questionId', 'answerId', 'sessionId', 'planVersion', 'expectedRevision', 'idempotencyKey']), 'Acknowledge a user answer from an explicitly bound session'],
  inspect_workspace: [object({ paths: strArr({ minItems: 1 }), idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['paths', 'idempotencyKey']), 'Queue bounded read-only file hash inspection; not a checkpoint validation'],
  get_operation: [object({ operationId: idStr }, ['operationId']), 'Read a durable operation in this project'],
  cancel_operation: [object({ operationId: idStr, expectedRevision: intGe0 }, ['operationId', 'expectedRevision']), 'Cancel pending operation or fence a running read-only result'],
  start_run: [object({ ...context, title: nonEmptyStr }, ['sessionId', 'runId', 'agentDefinitionId']), 'Start declared execution'],
  finish_run: [object({
    ...context,
    status: { type: 'string', enum: ['finished', 'failed'], description: 'Terminal status of the declared run ("finished" or "failed").' },
    summary: nonEmptyStr
  }, ['sessionId', 'runId', 'status'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'Completed implementation' }]
  }), 'End declared execution; not independently verified'],
  get_mission: [object({}), 'Project mission projection'],
  register_plan: [object({ ...context, plan: v1RunPlanSchema }, ['sessionId', 'runId', 'plan'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } }]
  }), 'Register versioned weighted V1 run plan (distinct from V2 revise_mission_plan)'],
  report_checkpoint: [object({
    ...context,
    checkpoint: object({
      milestoneId: idStr,
      planVersion: intGe1,
      status: { type: 'string', enum: ['completed', 'reopened'] }
    }, ['milestoneId', 'planVersion', 'status']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['sessionId', 'runId', 'taskId', 'checkpoint'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', taskId: 'task-1', checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' }, evidenceRefs: ['test-run-1'] }]
  }), 'Report checkpoint; not independent validation'],
  report_incident: [object({
    ...context,
    incident: object({
      id: idStr,
      status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'], description: 'New incidents must begin as "reported".' },
      title: str,
      summary: str,
      dossier: str,
      evidence: strArr({ description: 'Required when status is cause_confirmed or later.' }),
      causeHypothesis: str,
      causeConfirmed: str,
      fix: str,
      test: str,
      prevention: str,
      linkedDecrees: strArr(),
      linkedCheckers: strArr(),
      occurrence: object({
        occurrenceId: idStr,
        fingerprint: str,
        steps: str,
        expected: str,
        observed: str,
        environment: str,
        revision: str
      }, [], { additionalProperties: true })
    }, ['id', 'status'], { additionalProperties: true })
  }, ['incident']), 'Record versioned incident with evidence'],
  propose_candidate: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      alternatives: {
        oneOf: [nonEmptyStr, { type: 'array', items: nonEmptyStr, minItems: 1 }],
        description: 'Evaluated alternatives before proposing a new candidate (non-empty string or array of strings).'
      },
      version: intGe1,
      packageHash: str,
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree', 'grimoire', 'specialist'] },
      missionId: idStr,
      experienceProposalId: str
    }, ['candidateId', 'title', 'reason', 'alternatives'], { additionalProperties: true })
  }, ['candidate', 'agentDefinitionId'], {
    examples: [{
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: { candidateId: 'artifice-pixel-art', title: 'Pixel Art Specialist', reason: 'Dedicated Runtime/Editor split', alternatives: 'Expand artifice-editor-visual-tooling' }
    }]
  }), 'Propose candidate, not activation'],
  prepare_candidate: [object({
    ...context,
    spec: object({
      candidateId: idStr,
      role: { type: 'string', enum: ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree'] },
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree'] },
      title: nonEmptyStr,
      description: str,
      objective: str,
      reason: str,
      scope: { type: 'string', enum: ['project', 'general'] },
      paths: strArr(),
      competencies: strArr(),
      triggers: strArr(),
      whenToUse: strArr(),
      whenNotToUse: strArr(),
      exclusions: strArr(),
      systems: strArr(),
      keySymbols: strArr(),
      preconditions: strArr(),
      procedure: strArr(),
      contractsToPreserve: strArr(),
      requiredVerifications: strArr(),
      mandatoryCheckers: strArr(),
      acceptanceCriteria: strArr(),
      acceptance: { oneOf: [str, strArr()] },
      architecturalContext: strArr(),
      extensionStrategy: strArr(),
      knownPitfalls: strArr(),
      limitationsAndEscalation: strArr(),
      concreteScenarios: { type: 'array', items: { oneOf: [str, openObject({ situation: str, validAction: str, invalidAction: str })] } },
      evidenceIds: strArr(),
      rollbackPlan: str,
      dossier: str,
      responsibilities: strArr(),
      dependencies: strArr(),
      risks: strArr()
    }, ['candidateId', 'role'], { additionalProperties: true })
  }, ['spec']), 'Prepare deterministic candidate package in local staging'],
  get_candidate_diff: [object({ candidateId: idStr, version: intGe1 }, ['candidateId']), 'Preview staged candidate manifest and diff'],
  record_review: [object({
    ...context,
    review: object({
      candidateId: idStr,
      version: intGe1,
      packageHash: str,
      expectedCandidateRevision: intGe1,
      decision: { type: 'string', enum: ['recommend_approve', 'recommend_reject'] },
      reason: nonEmptyStr
    }, ['candidateId', 'decision', 'reason']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['review', 'agentDefinitionId', 'evidenceRefs']), 'Record review declaration (reviewer differs from proposer); not native independence proof. Successors require exact revision, version and package hash.'],
  record_candidate_trial: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      summary: str,
      suiteId: idStr
    }, ['candidateId'], { additionalProperties: true }),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Record candidate trial'],
  record_candidate_install: [object({
    ...context,
    candidate: object({ candidateId: idStr, version: intGe1, packageHash: str }, ['candidateId']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Local-user-only declaration: agents cannot claim installation; use local Academy install (/api/academy/install).'],
  record_decree: [object({
    ...context,
    decree: object({
      id: idStr,
      version: intGe1,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      status: { type: 'string', enum: ['draft', 'review', 'active', 'superseded', 'retired'], description: 'Agents may declare "draft" or "review"; active/superseded/retired require local user evidence.' }
    }, ['id', 'version', 'title', 'reason', 'status'])
  }, ['decree']), 'Propose versioned decree draft or review'],
  list_answers: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'Poll user answers at checkpoint; does not resume executor'],
  acknowledge_answer: [object({
    ...context,
    question: object({
      questionId: idStr,
      answerEventId: idStr
    }, ['questionId', 'answerEventId'])
  }, ['sessionId', 'runId', 'question']), 'Acknowledge one specific delivered answer'],
  list_open_questions: [object({}), 'List pending decisions'],
  list_pending_by_run: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'List pending questions and help requests scoped to a specific run'],
  open_question: [object({
    ...context,
    question: object({
      questionId: idStr,
      context: nonEmptyStr,
      planVersion: intGe1,
      blocking: bool,
      options: { type: 'array', items: { oneOf: [str, openObject({ id: idStr, label: str, impact: str })] } },
      recommendation: str,
      author: str,
      attempts: intGe0,
      impact: str,
      paths: strArr(),
      deadline: str
    }, ['questionId', 'context', 'planVersion'])
  }, ['question', 'sessionId', 'runId']), 'Register question without waiting'],
  list_help_requests: [object({ state: { type: 'string', enum: ['open', 'opinions_recorded', 'resolved', 'rejected'] } }, []), 'List help requests and council opinions'],
  request_help: [object({
    ...context,
    help: object({
      helpId: idStr,
      problem: nonEmptyStr,
      requestType: { type: 'string', enum: ['opinion', 'review', 'implementation'] },
      context: str,
      tried: str,
      suggestedSpecialist: idStr,
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      missionId: idStr
    }, ['helpId', 'problem'])
  }, ['help', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'artifice-ui', help: { helpId: 'help-1', problem: 'Clarify contract ownership', requestType: 'opinion' } }]
  }), 'Open structured help request (read-only opinion by default; never spawns new agents)'],
  record_opinion: [object({
    ...context,
    opinion: object({
      helpId: idStr,
      recommendation: nonEmptyStr,
      author: idStr,
      divergence: str,
      alternatives: { oneOf: [str, strArr()] },
      provenanceKind: { type: 'string', enum: ['skill_consultation', 'knowledge_retrieval', 'simulated_by_primary_agent', 'distinct_agent_opinion', 'real_delegation', 'verified_execution'] },
      missionId: idStr
    }, ['helpId', 'recommendation']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['opinion', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guardiao-contratos', opinion: { helpId: 'help-1', recommendation: 'Keep boundary explicit', divergence: 'Avoid shared mutable state' }, evidenceRefs: ['docs/dossier.md'] }]
  }), 'Record specialist opinion or divergence in council'],
  record_resolution: [object({
    ...context,
    agentDefinitionId: {
      ...idStr,
      description: 'Must be an authorized coordinator ("guild.archmage" or "abelha-rainha") when declared by an agent.'
    },
    resolution: object({
      helpId: idStr,
      decision: nonEmptyStr,
      reason: nonEmptyStr,
      author: idStr,
      missionId: idStr
    }, ['helpId', 'decision', 'reason']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['resolution', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', resolution: { helpId: 'help-1', decision: 'accept_recommendation', reason: 'Preserves boundary contract' }, evidenceRefs: ['help-1'] }]
  }), 'Record coordinator council resolution with author and reason (requires agentDefinitionId: "guild.archmage" or "abelha-rainha")'],
  buscar_conhecimento: [object({ query: str, limit: { type: 'integer', minimum: 1, maximum: 100 }, types: strArr(), paths: strArr(), system: str, status: str, scope: str, includeRetired: bool }, ['query']), 'Search bounded local knowledge'],
  ler_conhecimento: [object({ id: str, version: str, section: str, maxBytes: { type: 'integer', minimum: 128, maximum: 131072 } }, ['id']), 'Read bounded knowledge by ID and optional section'],
  get_system_context: [object({ system: str, paths: strArr(), maxBytes: { type: 'integer', minimum: 128, maximum: 131072 }, includeIncidents: bool }, []), 'Return minimal curated context for a system within byte budget'],
  search_incidents: [object({
    query: str,
    status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'] },
    dossier: str
  }, []), 'Search recorded incidents separating proven fixes from hypotheses'],
  listar_resumos_desatualizados: [object({ base: str }), 'Compare changed paths to dossiers'],
  registrar_revisao_sistema: [object({ ...context, id: idStr, evidenceRefs: strArr({ minItems: 1, maxItems: 30 }) }, ['id', 'agentDefinitionId', 'evidenceRefs']), 'Record dossier review and actual Git baseline without overwriting original dossier'],
  sugerir_verificadores: [object({
    paths: strArr(),
    detailed: bool,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    closing: bool
  }, ['paths']), 'Suggest checks by affected paths with valid recommendedScope and constraints'],
  executar_verificador: [object({
    ...context,
    id: { ...idStr, description: 'Canonical checker ID or alias (e.g. "unity-duplicate-guid", "knowledge-integrity").' },
    scope: strArr({ description: 'Optional project-relative scope paths within the checker allowedRoots (use recommendedScope from sugerir_verificadores).' }),
    timeoutMs: { type: 'integer', minimum: 500, maximum: 180000 },
    batchMethod: str,
    testFilter: str,
    testMode: { type: 'string', enum: ['EditMode', 'PlayMode', 'All'] },
    bindCheckpoint: object({
      sessionId: idStr,
      runId: idStr,
      taskId: idStr,
      planVersion: intGe1,
      milestoneId: idStr,
      expectedFingerprint: str,
      expectedCheckerId: idStr,
      expectedCheckerVersion: intGe1,
      expectedScope: strArr()
    }, ['sessionId', 'runId', 'taskId', 'planVersion', 'milestoneId'])
  }, ['id']), 'Run allowlisted read-only checker via authenticated local service'],
  record_delegation: [object({
    ...context,
    delegation: object({
      reason: nonEmptyStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      paths: strArr({ minItems: 1 }),
      depth: { type: 'integer', const: 1 },
      corrections: { type: 'integer', minimum: 0, maximum: 2 },
      specialistId: idStr
    }, ['reason', 'goal', 'acceptance', 'paths'], { additionalProperties: true })
  }, ['delegation']), 'Record delegation contract, not execution'],
  suggest_specialist: [object({
    paths: strArr(),
    system: str,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    competencies: strArr(),
    estimatedSize: { type: 'string', enum: ['small', 'medium', 'large'] }
  }, []), 'Suggest specialist deterministically with reasons and minimal context'],
  list_delegations: [object({
    state: { type: 'string', enum: ['planned', 'queued', 'reserved', 'running_declared', 'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'] },
    missionId: idStr
  }, []), 'List active and historical cooperative task delegations'],
  reserve_task: [object({
    contract: object({
      taskId: idStr,
      specialistId: idStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      delegationId: idStr,
      missionId: idStr,
      planVersion: intGe1,
      paths: strArr(),
      readScope: strArr(),
      writeScope: strArr(),
      depth: { type: 'integer', const: 1 },
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      prerequisites: strArr(),
      contextRefs: strArr(),
      deliverables: strArr(),
      parentRunId: idStr
    }, ['taskId', 'specialistId', 'goal', 'acceptance'])
  }, ['contract']), 'Reserve cooperative task lease enforcing worker and write-scope limits'],
  prepare_delegation_handoff: [object({
    missionId:idStr,delegationId:idStr,leaseId:idStr,fencingEpoch:intGe1,expectedRevision:intGe1,expectedMissionRevision:intGe0,expectedPlanHash:sha256Str,sessionId:idStr,runId:idStr
  },['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']), 'Prepare a durable read-only cooperative handoff from the current reservation and explicit mission/session/run binding; never launches an agent or grants write access'],
  renew_task_lease: [object({ delegationId: idStr, leaseId: idStr, fencingEpoch: intGe1, expectedRevision: intGe1 }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Renew an active cooperative task lease'],
  release_task: [object({
    delegationId: idStr,
    leaseId: idStr,
    fencingEpoch: intGe1,
    expectedRevision: intGe1,
    state: { type: 'string', enum: ['review', 'failed', 'cancelled'] },
    reason: str
  }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Release cooperative task lease'],
  record_task_result: [object({
    delegationId: idStr,
    result: object({
      state: { type: 'string', enum: ['running_declared', 'waiting', 'review', 'failed', 'cancelled'] },
      leaseId: idStr,
      fencingEpoch: intGe1,
      expectedRevision: intGe1,
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      evidenceRefs: strArr({ maxItems: 30 }),
      summary: str
    }, ['state', 'leaseId', 'fencingEpoch', 'expectedRevision'], { additionalProperties: true })
  }, ['delegationId', 'result']), 'Record a task result claim with leaseId, fencingEpoch and expectedRevision; validated is not a reportable state'],
  get_metrics: [object({ optIn: bool }, []), 'Read aggregated mechanical project metrics; unobserved values and tokens marked unavailable (null)'],
  record_outcome: [object({ runId: idStr, taskId: idStr, knowledgeId: idStr, checkerExecutionId: idStr, useful: bool, falsePositive: bool, note: str, hostTokens: { type: 'number', minimum: 0 } }, []), 'Record declared utility or false-positive outcome without storing prompts'],
  discover_project: [object({
    inventoryOnly: bool,
    rootScopes,
    focusPaths: strArr(),
    stage: { type: 'string', enum: ['overview', 'systems', 'docs', 'agents', 'dependencies', 'evidence', 'git', 'risks', 'full'] },
    page: intGe1,
    pageSize: { type: 'integer', minimum: 1, maximum: 50 },
    maxFiles: intGe1,
    maxBytesPerFile: intGe1,
    maxTotalReadBytes: intGe1,
    useCache: bool
  }, []), 'Start with inventoryOnly:true for metadata-only root/child summaries; then declare rootScopes with rationale and existing evidence paths, optional systemName for authored roots, and focusPaths. Query stages with pagination.'],
  begin_foundation_guidance: [object({
    refresh: bool,
    expectedGuidanceHash: str,
    requireGuildPlan: { ...bool, description: 'Require evidenced pre-composition guild planning' },
    requireQualityRubric: { ...bool, description: 'For a new V5 guided Foundation, require the operational entity rubric as an additional deterministic approval gate. Does not certify intellectual quality.' }
  }), 'Start or resume durable metadata inventory, no source reads. Refresh only with current guidance hash.'],
  get_foundation_guidance: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, maxBytes: intGe1, full: bool }, []), 'Read the durable inventory and scope planning stage, ID and hash (compact paginated by default).'],
  submit_foundation_guidance: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    inventoryHash: sha256Str,
    rootScopes,
    focusPaths: { type: 'array', items: str, maxItems: 32 },
    maxTotalReadBytes: { type: 'integer', minimum: 128, maximum: 2097152 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
    summary: str,
    preserveInvestigation: { ...bool, description: 'For uncomposed guidance, verify and retain the cumulative ledger and its budgets while revising named scopes.' }
  }, ['guidanceId', 'expectedGuidanceHash', 'inventoryHash', 'rootScopes', 'focusPaths', 'summary']), 'Persist Archmage scope classifications with existing evidence files, exact inventory hash and bounded budget. Inspect inventory subdomainLeads and use nested named scopes where justified. To refine an existing uncomposed plan without discarding its investigation, set preserveInvestigation:true; prepare a new guild plan afterward.'],
  advance_foundation_investigation: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Persist another bounded investigation round of previously unsampled project sources, using current guidance CAS. Up to eight rounds / 16 MiB; no source text stored. Review gaps before planning guild.'],
  prepare_foundation_guild_plan: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Investigate the persisted scope and store an evidence-bound system summary for explicit V4 guild planning; does not compose.'],
  submit_foundation_guild_plan: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    discoveryDigest: sha256Str,
    validateOnly: { ...bool, description: 'Validate complete ownership and evidence without persisting the plan or changing the guidance hash.' },
    groups: {
      type: 'array',
      maxItems: 64,
      items: object({
        id: { ...str, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$', description: 'New group must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$; for reuseExisting:true use the exact existingCandidates ID. IDs must be unique; narrative IDs are forbidden.' },
        name: { ...str, minLength: 1, maxLength: 100 },
        systemIds: { type: 'array', items: str, minItems: 1, uniqueItems: true },
        justification: { ...str, minLength: 1, maxLength: 2000 },
        evidenceRefs: { type: 'array', items: str, minItems: 1, description: 'Observed source paths within the group, at least one per system.' },
        reuseExisting: bool
      }, ['id', 'name', 'systemIds', 'justification', 'evidenceRefs'])
    }
  }, ['guidanceId', 'expectedGuidanceHash', 'discoveryDigest', 'groups']), 'Assign every significant system to exactly one coherent artifice group, citing observed source paths for each system. New IDs MUST match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (e.g. artifice-combat). To preserve a listed existingCandidates owner, use its exact id and reuseExisting:true within its existing declared paths. No permission or materialization granted.'],
  propose_foundation: [object({ guidanceId: idStr, guidanceHash: sha256Str, rootScopes, focusPaths: strArr(), force: bool, maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Start or resume Foundation with the reviewed rootScopes and focusPaths from discovery; no gameplay changes. For an existing unmaterialized session, force:true regenerates only if no accepted revisions.'],
  queue_foundation_revision: [object({ requestKey: nonEmptyStr, revision: revisionSchema }, ['requestKey', 'revision']), 'Queue a durable revision or dry run; returns jobId immediately. Poll get_foundation_revision_job, includeResult only when complete. Same requestKey is idempotent; never blind-retry after timeout.'],
  get_foundation_revision_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Read job progress, timings, durable receipt or error. includeResult:true returns the full revision result.'],
  cancel_foundation_revision_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued (not running) revision in this project.'],
  revise_foundation_proposal: [revisionSchema, 'Validate or apply a transactional semantic revision. Set dryRun:true for a non-persistent preview. Canonical semantic review fields: summary, scenarios, evidenceRefs, gaps; status reviewed or limited. Invalid operations reject the entire batch.'],
  get_foundation_status: [object({ full: bool }, []), 'Inspect compact Foundation Ritual summary (<=32 KiB by default), counts, gaps, hashes and pagination cursors.'],
  get_foundation_section: [object({
    section: { type: 'string', enum: ['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings'] },
    cursor: { type: ['string', 'number'] },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 },
    versionHash: str
  }, ['section']), 'Read origin-paginated Foundation section items bounded by count and bytes, bound to versionHash.'],
  get_foundation_entity_detail: [object({ entityId: str, entityKind: { type: 'string', enum: ['specialist', 'skill', 'dossier', 'contract', 'review', 'artifact'] }, maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 } }, ['entityId']), 'Read bounded detail for a single Foundation entity by ID without fetching full session payload.'],
  get_foundation_diff: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated Foundation revision history summary.'],
  queue_foundation_job: [object({
    jobKind: { type: 'string', enum: ['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery'] },
    requestKey: nonEmptyStr,
    payload: openObject({
      guidanceId: idStr,
      guidanceHash: sha256Str,
      expectedGuidanceHash: sha256Str,
      expectedProposalHash: sha256Str,
      dryRun: bool,
      forceRecompute: bool,
      selection: openObject({}, []),
      summary: str,
      allowMaterialized: bool,
      invalidateApproval: bool,
      historicalProjectIds: strArr(),
      reuseHistoricalReviews: bool,
      maxFiles: intGe1,
      maxTotalReadBytes: intGe1
    }, [], { description: 'Job-kind-specific parameters (e.g. guidanceId/expectedGuidanceHash for investigation/composition, revision fields for revision, summary/reuseHistoricalReviews for recovery).' }),
    dryRun: bool,
    expectedProposalHash: sha256Str,
    expectedGuidanceHash: sha256Str,
    dryRunReceiptId: idStr
  }, ['jobKind', 'requestKey', 'payload']), 'Enqueue a durable Foundation worker job with fast-fail validation and requestKey idempotency.'],
  get_foundation_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Inspect durable Foundation job phase, progress, receipt or error.'],
  cancel_foundation_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued Foundation job (refuses safely during atomic commit phase).'],
  get_foundation_telemetry: [object({ limit: { type: 'integer', minimum: 1, maximum: 500 } }, []), 'Read non-sensitive Foundation latency, byte, and cache hit/miss telemetry.'],
  get_arcane_world_layout: [object({}, []), 'Read persisted Arcane Library geometry for the authorized project. No generation, writes, or inferred live activity.'],
  get_foundation_preview: [object({}, []), 'Preview exact planned writes, base hashes and customization conflicts before approval'],
  read_foundation_preview_artifact: [object({ path: nonEmptyStr, expectedProposalHash: sha256Str, expectedPreviewHash: sha256Str, offset: intGe0, limit: { type: 'integer', minimum: 2, maximum: 16000 } }, ['path', 'expectedProposalHash', 'expectedPreviewHash']), 'Read full planned artifact content in bounded pages, bound to exact current proposal and preview hashes. Use nextOffset until null; no writes or arbitrary file reads.'],
  get_foundation_quality: [object({ full: bool, recompute: bool, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect Foundation Quality Gates report (compact paginated projection <=32 KiB by default; pass full:true for raw full report or recompute:true to re-evaluate)'],
  read_regeneration_learning: [object({ path: nonEmptyStr, offset: intGe0 }, ['path']), 'Read a prior learning artifact from the regeneration inventory in bounded pages'],
  review_regeneration_learning: [object({
    planId: idStr,
    reviews: {
      type: 'array',
      items: object({
        path: nonEmptyStr,
        baseHash: sha256Str,
        nextHash: sha256Str,
        disposition: { type: 'string', enum: ['integrated', 'superseded', 'preserve'] },
        summary: nonEmptyStr,
        consulted: {
          type: 'array',
          items: object({ path: nonEmptyStr, hash: sha256Str }, ['path', 'hash'])
        },
        evidence: str
      }, ['path', 'baseHash', 'nextHash', 'disposition', 'summary'])
    }
  }, ['planId', 'reviews']), 'Record reconciliation of prior learning against exact artifact hashes; never authorizes installation'],
  list_learning_events: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated learning history: Academy changes, incidents, dossier reviews, checks and entity use'],
  read_previous_foundation_review: [object({ offset: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect prior archived semantic review records and current target hashes, paginated; no approval'],
  reconcile_previous_foundation_review: [object({
    expectedProposalHash: sha256Str,
    expectedArchiveHash: sha256Str,
    expectedReviewHash: sha256Str,
    reviews: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: object({
        entityId: str,
        recordHash: str,
        disposition: { type: 'string', enum: ['integrated', 'historical_only'] },
        reason: str,
        targetEntityId: str,
        targetRecordHash: str
      }, ['entityId', 'recordHash', 'disposition', 'reason'])
    }
  }, ['expectedProposalHash', 'expectedArchiveHash', 'expectedReviewHash', 'reviews']), 'Reconcile archived V4 reviews against current reviewed evidence; historical_only retains record without claiming incorporation. No approval.'],
  list_learning_archives: [object({}, []), 'List historical foundation snapshots'],
  read_learning_archive: [object({ archiveId: idStr, path: nonEmptyStr, offset: intGe0 }, ['archiveId', 'path']), 'Read an archived prior artifact or @previous-proposal in bounded pages'],
  get_regeneration_plan: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, full: bool }, []), 'Read the current isolated regeneration candidate (compact paginated by default) for semantic review without replacing it'],
  plan_foundation_regeneration: [object({ maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Inspect existing foundation entities, compare with current evidence and preview selective regeneration diff/conflicts'],
  record_entity_usage: [object({
    ...context,
    entityId: idStr,
    entityVersion: {
      oneOf: [intGe1, { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$' }],
      description: 'Positive integer (>= 1) or canonical semver string (e.g. "1.0.0").'
    },
    entityHash: nonEmptyStr,
    executionMode: { type: 'string', enum: ['skill_reference_only', 'native_subagent', 'primary_agent_role', 'service_checker_role', 'local_service_allowlisted'] },
    entityKind: { type: 'string', enum: ['skill', 'skill_only', 'specialist', 'agent', 'guardian', 'sentinel', 'primary_agent_role'] },
    summary: str
  }, ['sessionId', 'runId', 'entityId', 'entityHash']), 'Record usage of a skill or specialist definition bound to its version and hash'],
  get_architecture_map: [object({}, []), 'Consult project architecture dependency map (nodes, typed edges and investigation state)'],
  run_reconnaissance: [object({}, []), 'Group incremental architectural changes and stale dossier signals into checkpoint recommendations'],
  simulate_foundation_routing: [object({
    cases: {
      type: 'array',
      items: object({
        id: idStr,
        category: str,
        prompt: nonEmptyStr,
        expectedOwnerId: str,
        expectedEscalation: str,
        ambiguous: bool,
        ambiguousCase: bool
      }, ['prompt'], { additionalProperties: true })
    }
  }, []), 'Simulate prompt routing against proposed specialists, OwnershipScopes, triggers and Council escalation rules before approval'],
  recover_foundation_session: [object({ requestKey: str, expectedProposalHash: sha256Str, dryRunReceiptId: idStr, summary: str, dryRun: bool, invalidateApproval: bool, historicalProjectIds: strArr(), reuseHistoricalReviews: bool }, []), 'Queue an async durable Foundation recovery job (returns jobId immediately; poll get_foundation_job for phase telemetry, migrationReceipt and result without timeout)'],
  list_foundation_risks: [object({
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    report: bool,
    limit: { type: 'integer', minimum: 1, maximum: 200 },
    offset: intGe0
  }, []), 'List persistent sanitized Foundation risks and opportunities'],
  record_foundation_risk: [object({
    action: { type: 'string', enum: ['upsert', 'transition'] },
    riskId: idStr,
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    category: str,
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    ownerId: idStr,
    systemId: idStr,
    title: str,
    summary: str,
    rationale: str,
    evidenceRefs: strArr({ maxItems: 32 }),
    seedFromProposal: bool,
    expectedUpdatedAt: str
  }, []), 'Record a new open reported Foundation risk or seed known findings. Creator decisions require local authority; deterministic risks are controlled only by the Core checker.'],
  get_project_activation: [object({}, []), 'Inspect project activation and local consent status with compact resume hint (never returns secrets)'],
  request_project_consent: [object({ ttlSeconds: { type: 'integer', minimum: 60, maximum: 3600 } }, []), 'Request human local consent for the current project without self-approving or exposing tokens'],
  propose_incremental_evolution: [object({
    targetPaths: strArr({ minItems: 1, maxItems: 50 }),
    missionId: idStr,
    reason: { ...nonEmptyStr, maxLength: 1000 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 2000 },
    maxTotalReadBytes: { type: 'integer', minimum: 1024, maximum: 2097152 }
  }, ['targetPaths'], {
    examples: [{ targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'], reason: 'Resolve gap:unmapped-impact with comparative specialist options' }]
  }), 'Inspect an unmapped or new domain incrementally and propose comparative Foundation evolution options without altering materialized entities'],
  list_incremental_evolutions: [object({
    state: { type: 'string', enum: ['proposed', 'applied', 'rejected'] },
    missionId: idStr,
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0
  }, []), 'List incremental Foundation evolution proposals and their localized deltas']
};
},taskId:idStr,idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','expectedSnapshotHash','taskId','idempotencyKey']), 'Reserve one ready task using immutable scoped work contract; no host invocation or workspace write permission.'],
  checkpoint_expedition: [object({missionId:idStr,expectedSnapshotHash:{...str,pattern:'^[a-f0-9]{64}object({ missionId: idStr }, ['missionId']), 'Prepare current Core DAG and adaptive Oracle/team recommendations, without dispatch or write authorization'],
  spawn_temporary_mage: [object({temporaryId:idStr,missionId:idStr,role:idStr,paths:strArr({minItems:1,maxItems:20}),competencies:strArr({maxItems:20}),parentDefinitionId:idStr,budget:object({maxTasks:{type:'integer',minimum:1,maximum:20},maxRuns:{type:'integer',minimum:1,maximum:10},expiresAt:str},['maxTasks','maxRuns']),reason:{...nonEmptyStr,maxLength:500}},['temporaryId','missionId','paths','budget','reason']), 'Prepare a temporary scoped cooperative reference in a current durable mission. No host invocation. maxRuns counts reservation attempts, not provider usage.'],
  list_temporary_mages: [object({missionId:idStr},['missionId']), 'Read temporary mage definitions, reservation limits and preserved experiences for a mission.'],
  record_temporary_mage_experience: [object({temporaryId:idStr,runId:idStr,summary:{...nonEmptyStr,maxLength:1000},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','summary','evidenceRefs']), 'Preserve experience linked to actual scoped Core receipts; does not prove native invocation.'],
  archive_temporary_mage: [object({temporaryId:idStr,expectedRevision:intGe1,reason:{...nonEmptyStr,maxLength:500}},['temporaryId','expectedRevision','reason']), 'Archive a temporary reference after releasing cooperative reservations.'],
  propose_temporary_mage_ascension: [object({temporaryId:idStr,expectedRevision:intGe1,targetPermanentId:idStr,reason:{...nonEmptyStr,maxLength:800},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','expectedRevision','targetPermanentId','reason','evidenceRefs']), 'Prepare supervised ascension from preserved experience. No installation or native activation.'],
  open_council_request: [object({requestId:idStr,missionId:idStr,taskId:idStr,blocking:bool,tier:{type:'string',enum:['consultation','assistance','technical','supreme']},requesterId:idStr,question:{...nonEmptyStr,maxLength:1500},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','missionId','tier','requesterId','question']), 'Register a Council consultation for the current mission plan. Requester ID is declared, not native identity proof. Stable requestId required.'],
  list_council_requests: [object({missionId:idStr,limit:{type:'integer',minimum:1,maximum:100}},['missionId']), 'Read project-scoped Council requests; no authority grant or automatic dispatch'],
  submit_council_opinion: [object({requestId:idStr,expectedRevision:intGe0,authorId:idStr,sessionId:idStr,runId:idStr,recommendation:{...nonEmptyStr,maxLength:1500},divergence:{...nonEmptyStr,maxLength:1000},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','expectedRevision','authorId','recommendation']), 'Record an advisory opinion; project-agent token cannot establish independent reviewer identity. Final decision remains local-user-only.'],
  propose_engineering_tool_use: [object({
    useId: idStr,
    missionId: idStr,
    planVersion: intGe1,
    planHash: sha256Str,
    toolId: idStr,
    toolVersion: intGe1,
    packageHash: sha256Str,
    input: openObject({}, [], { description: 'Input arguments conforming to the staged tool manifest.inputSchema (inspect via read_engineering_tool).' }),
    purpose: nonEmptyStr
  }, ['useId', 'missionId', 'planVersion', 'planHash', 'toolId', 'toolVersion', 'packageHash', 'input', 'purpose']), 'Propose one bounded pure tool use; independent local-user review and execution required'],
  read_engineering_tool_use: [object({ useId: idStr }, ['useId']), 'Read exact mission tool request and receipt; no execution authority'],
  list_engineering_tool_reuse: [object({ toolId: idStr, version: intGe1, packageHash: sha256Str }, ['toolId', 'version', 'packageHash']), 'List exact-version observed use receipts; no host invocation inference'],
  read_adopted_global_summary: [object({ globalId: idStr, version: intGe1 }, ['globalId', 'version']), 'Read only an explicitly adopted, non-revoked generalized advisory summary; never raw origin or executable instructions'],
  list_engineering_tools: [object({}, []), 'List staged engineering tool versions; no execution authorization'],
  stage_engineering_tool: [object({
    expectedVersion: intGe0,
    manifest: object({
      toolId: idStr,
      title: { ...nonEmptyStr, maxLength: 120 },
      purpose: { ...nonEmptyStr, maxLength: 1000 },
      runtime: { type: 'string', enum: ['node', 'python', 'dotnet'] },
      entrypoint: { ...nonEmptyStr, maxLength: 300 },
      origin: { ...nonEmptyStr, maxLength: 500 },
      license: { ...nonEmptyStr, maxLength: 120 },
      dependencies: {
        type: 'array',
        maxItems: 23,
        items: object({ path: nonEmptyStr, sha256: sha256Str }, ['path', 'sha256'])
      },
      permissions: object({
        readPaths: strArr({ maxItems: 32 }),
        writePaths: strArr({ maxItems: 32 }),
        network: { type: 'boolean', const: false, description: 'Network must be false for staged tools.' }
      }, ['readPaths', 'writePaths', 'network']),
      risk: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
      timeoutMs: { type: 'integer', minimum: 50, maximum: 120000 },
      maxMemoryMiB: { type: 'integer', minimum: 16, maximum: 4096 },
      inputSchema: toolJsonSchemaNode,
      outputSchema: toolJsonSchemaNode,
      tests: { type: 'array', items: nonEmptyStr, minItems: 1, maxItems: 16 }
    }, ['toolId', 'title', 'purpose', 'runtime', 'entrypoint', 'origin', 'license', 'dependencies', 'permissions', 'risk', 'timeoutMs', 'maxMemoryMiB', 'inputSchema', 'outputSchema', 'tests']),
    files: {
      type: 'array',
      minItems: 1,
      maxItems: 24,
      items: object({ path: nonEmptyStr, sha256: sha256Str, content: str }, ['path', 'sha256', 'content'])
    }
  }, ['expectedVersion', 'manifest', 'files']), 'Stage immutable explicit source data for review; no execution, promotion or permissions'],
  read_engineering_tool: [object({ toolId: idStr, version: intGe1 }, ['toolId', 'version']), 'Read and verify explicit staged tool metadata; source review local user only'],
  list_research: [object({}, []), 'Read bounded Scriptorium queue and local reservation budget'],
  request_research: [object({ researchId: idStr, question: nonEmptyStr, impact: num, units: num, validUntil: nonEmptyStr }, ['researchId', 'question', 'impact', 'units', 'validUntil']), 'Queue research proposal; does not launch host or reserve resources'],
  read_research: [object({ researchId: idStr }, ['researchId']), 'Read reported research sources as unvalidated hypotheses'],
  get_creator_codex: [object({}, []), 'Read active project-local Creator Codex context; never execution permission'],
  list_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Read bounded Core criterion experience history; no promotion'],
  classify_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Review proposed learning destinations from Core receipts; no facts, promotion or execution granted'],
  capture_learning_proposal: [object({
    proposalKind: { type: 'string', enum: ['core_receipt', 'mission_experience'], description: 'Optional explicit variant discriminator ("core_receipt" or "mission_experience").' },
    sourceId: idStr,
    sourceHash: sha256Str,
    proposalId: idStr,
    missionId: idStr,
    runId: idStr,
    sessionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    epistemicStatus: { type: 'string', enum: ['fact', 'hypothesis'], description: 'Use "fact" (with evidenceRefs) or "hypothesis"; validated_learning cannot be declared by agents.' },
    title: { ...nonEmptyStr, maxLength: 300 },
    summary: { ...nonEmptyStr, maxLength: 2000 },
    attempt: { ...nonEmptyStr, maxLength: 2000 },
    errorObserved: { ...nonEmptyStr, maxLength: 2000 },
    rootCause: { ...nonEmptyStr, maxLength: 2000 },
    fixApplied: { ...nonEmptyStr, maxLength: 2000 },
    reproduction: { ...nonEmptyStr, maxLength: 2000 },
    entityIds: strArr({ maxItems: 32 }),
    evidenceRefs: strArr({ maxItems: 30 }),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, [], {
    oneOf: [
      {
        properties: { proposalKind: { type: 'string', const: 'core_receipt' }, proposalId: sha256Str },
        required: ['sourceId', 'sourceHash', 'proposalId'],
        not: { anyOf: [{ required: ['targetKind'] }, { required: ['epistemicStatus'] }, { required: ['title'] }, { required: ['summary'] }] },
        description: 'Variant A (core_receipt): curate Core learning observation by sourceId + sourceHash + 64-hex proposalId.'
      },
      {
        properties: { proposalKind: { type: 'string', const: 'mission_experience' } },
        required: ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs'],
        not: { anyOf: [{ required: ['sourceId'] }, { required: ['sourceHash'] }] },
        description: 'Variant B (mission_experience): capture structured mission experience (do not include sourceId/sourceHash).'
      }
    ],
    description: 'Persist either a Core-receipt curation (sourceId, sourceHash, proposalId) OR a structured mission experience (targetKind, epistemicStatus, title, summary, evidenceRefs).'
  }), 'Persist a Core-derived or structured mission experience learning proposal for independent Academy review; never auto-promotes.'],
  list_learning_curation: [object({
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0,
    missionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    state: { type: 'string', enum: ['awaiting_review', 'accepted_for_staging', 'candidate_linked', 'tool_linked', 'rejected', 'deferred'] }
  }, []), 'List persisted learning proposals and review states (optionally filtered by missionId/targetKind/state), not active instructions.'],
  get_entity_genealogy: [object({}, []), 'Read exact archived entity-version ancestry graph; no inferred competency or activation.'],
  list_entity_history: [object({}, []), 'List explicitly archived entity versions and declared ancestry; no activation'],
  read_entity_version: [object({ entityId: idStr, version: intGe1 }, ['entityId', 'version']), 'Read hash-bound historical version metadata; no source or inherited competence'],
  inspect_unity_assets: [object({ maxFiles: intGe1, maxBytes: intGe1 }, []), 'Bounded static Unity scene/prefab script-reference inspection; no Editor verification'],
  analyze_impact: [object({ paths: strArr({ minItems: 1 }), missionId: idStr }, ['paths']), 'Oracle: bounded observed change impact, uncertainty and specialist relevance; no write authorization'],
  build_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths']), 'Tear Arcano: selected evidence, mission-scoped competencies, dossiers and progressive continuation within byte budget'],
  verify_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    expectedPackHash: sha256Str,
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths', 'expectedPackHash']), 'Recompute bounded context and reject stale pack hashes; not execution permission'],
  list_missions: [object({ cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }), 'List durable project missions, independent of chat runs'],
  create_mission: [object({
    objective: { ...nonEmptyStr, maxLength: 2000 },
    scope: missionScopeSchema,
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['objective', 'scope', 'idempotencyKey'], {
    examples: [{ objective: 'Implement Pixel Art Studio', scope: { included: ['Assets/Tools'], excluded: [] }, idempotencyKey: 'create-m1' }]
  }), 'Create durable mission; server observes Git baseline; not permission to edit'],
  read_mission: [object({ missionId: idStr }, ['missionId']), 'Read persistent mission and immutable current plan'],
  request_domain_decision_intent: [object({operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile']},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},['operationKind','targetId','targetRevision','reason','idempotencyKey']), 'Prepare a Guild ascension or Council decision; never confirms or grants execution. Core validates the exact operation payload.'],
  request_task_authority_intent: [object({missionId:idStr,taskId:idStr,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','taskId','reason','idempotencyKey']), 'Request a human decision on a current task. Never grants authority, executes a task or confirms a decision.'],
  get_arcane_desk: [object({cursor:idStr,query:{type:'string',maxLength:160}},[]), 'Read bounded project-scoped Desk, attention and search projection. No privileged effect.'],
  get_current_task_intent: [object({missionId:idStr,taskId:idStr},['missionId','taskId']), 'Read latest task intent for current plan; never returns a confirmation nonce.'],
  get_human_intent: [object({intentId:idStr},['intentId']), 'Read the project-scoped intent and its canonical receipt if decided. No human approval capability.'],
  resume_mission: [object({ missionId: idStr }, ['missionId']), 'Read mission, explicit bindings, diagnostics, current baseline and change warning; no implicit rebind'],
  revise_mission_plan: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    expectedVersion: { ...intGe0, description: 'Expected current_plan_version (0 when no plan has been registered yet).' },
    plan: v2MissionPlanSchema,
    reason: { ...nonEmptyStr, maxLength: 500 },
    failedDelegationId: idStr,
    retrospective: { ...bool, description: 'Set true ONLY when recovering an existing mission that has planVersion: null; preserves absence of historical pre-registration.' },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'expectedVersion', 'plan', 'reason', 'idempotencyKey'], {
    examples: [{
      missionId: 'mission-123',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-v1',
      plan: { tasks: [{ id: 'task-1', title: 'Implement feature', weight: 1, dependsOn: [], criteria: [{ id: 'crit-1', description: 'Manual review', type: 'human' }] }] }
    }]
  }), 'Register immutable weighted DAG and criteria; existing criteria cannot be dropped or changed'],
  record_mission_strategy: [object({ missionId: idStr, expectedRevision: intGe0, expectedStrategyHash: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'Current strategyHash from resume_mission/list_mission_strategy; omit or pass null ONLY when no strategy has been recorded yet for this mission.' }, reason: { ...nonEmptyStr, maxLength: 500 }, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'reason', 'idempotencyKey']), 'Journal a current orchestration preview; no dispatch or write authorization'],
  list_mission_strategy: [object({ missionId: idStr, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, ['missionId']), 'Read bounded strategy and replan timeline'],
  bind_mission_session: [object({ missionId: idStr, expectedRevision: intGe0, sessionId: idStr, runId: idStr, replacePrimary: bool, expectedPrimaryVersion: intGe1, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'sessionId', 'idempotencyKey']), 'Explicitly bind session and optionally run; no host-observation inference'],
  branch_mission: [object({ missionId: idStr, objective: { ...nonEmptyStr, maxLength: 2000 }, scope: missionScopeSchema, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'objective', 'scope', 'idempotencyKey']), 'Create child mission with independent scope; not a Git worktree'],
  transition_mission: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    targetState: {
      type: 'string',
      enum: ['preparing', 'planned', 'executing', 'review', 'implemented', 'awaiting_creator', 'blocked', 'suspended', 'validated', 'archived'],
      description: 'Target lifecycle state. Note: "validated" cannot be declared by agents; "archived" requires local_user.'
    },
    reason: { ...nonEmptyStr, maxLength: 500 },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'targetState', 'reason', 'idempotencyKey']), 'Declare mission state; validated is not a client transition'],
  check_mission_criterion: [object({ missionId: idStr, expectedRevision: intGe0, planVersion: intGe1, taskId: idStr, criterionId: idStr, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'planVersion', 'taskId', 'criterionId', 'idempotencyKey']), 'Run exact-file SHA-256 criterion; not general technical validation or promotion'],
  list_mission_results: [object({ missionId: idStr }, ['missionId']), 'Read criterion history tied to immutable plan versions'],
  get_companion_capabilities: [object({}), 'Observe Core protocol/features; host discovery still requires real proof'],
  open_mission_question: [object({
    question: object({
      missionId: idStr,
      planVersion: intGe1,
      taskId: { type: ['string', 'null'], description: 'Required task ID when blocking is true.' },
      context: { ...nonEmptyStr, maxLength: 2000 },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 6,
        items: object({
          id: idStr,
          label: { ...nonEmptyStr, maxLength: 200 },
          impact: { ...nonEmptyStr, maxLength: 600 }
        }, ['id', 'label', 'impact'])
      },
      recommendation: { ...idStr, description: 'Must match one of options[].id.' },
      blocking: bool,
      expiresAt: { type: ['string', 'null'], maxLength: 40, description: 'Optional future ISO-8601 timestamp or null.' }
    }, ['missionId', 'planVersion', 'context', 'options', 'recommendation', 'blocking']),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['question', 'idempotencyKey'], {
    examples: [{
      idempotencyKey: 'q-1',
      question: {
        missionId: 'mission-123',
        planVersion: 1,
        taskId: 'task-1',
        context: 'Choose storage format',
        options: [{ id: 'opt-a', label: 'ScriptableObject', impact: 'Native Unity asset' }, { id: 'opt-b', label: 'JSON', impact: 'Plain text file' }],
        recommendation: 'opt-a',
        blocking: true
      }
    }]
  }), 'Open version-bound creator consultation, not an approval'],
  list_mission_answers: [object({ missionId: idStr, cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['missionId']), 'Read version-bound mission questions and answers; stale responses must not be used'],
  acknowledge_mission_answer: [object({ questionId: idStr, answerId: idStr, sessionId: idStr, planVersion: intGe1, expectedRevision: intGe0, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['questionId', 'answerId', 'sessionId', 'planVersion', 'expectedRevision', 'idempotencyKey']), 'Acknowledge a user answer from an explicitly bound session'],
  inspect_workspace: [object({ paths: strArr({ minItems: 1 }), idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['paths', 'idempotencyKey']), 'Queue bounded read-only file hash inspection; not a checkpoint validation'],
  get_operation: [object({ operationId: idStr }, ['operationId']), 'Read a durable operation in this project'],
  cancel_operation: [object({ operationId: idStr, expectedRevision: intGe0 }, ['operationId', 'expectedRevision']), 'Cancel pending operation or fence a running read-only result'],
  start_run: [object({ ...context, title: nonEmptyStr }, ['sessionId', 'runId', 'agentDefinitionId']), 'Start declared execution'],
  finish_run: [object({
    ...context,
    status: { type: 'string', enum: ['finished', 'failed'], description: 'Terminal status of the declared run ("finished" or "failed").' },
    summary: nonEmptyStr
  }, ['sessionId', 'runId', 'status'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'Completed implementation' }]
  }), 'End declared execution; not independently verified'],
  get_mission: [object({}), 'Project mission projection'],
  register_plan: [object({ ...context, plan: v1RunPlanSchema }, ['sessionId', 'runId', 'plan'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } }]
  }), 'Register versioned weighted V1 run plan (distinct from V2 revise_mission_plan)'],
  report_checkpoint: [object({
    ...context,
    checkpoint: object({
      milestoneId: idStr,
      planVersion: intGe1,
      status: { type: 'string', enum: ['completed', 'reopened'] }
    }, ['milestoneId', 'planVersion', 'status']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['sessionId', 'runId', 'taskId', 'checkpoint'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', taskId: 'task-1', checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' }, evidenceRefs: ['test-run-1'] }]
  }), 'Report checkpoint; not independent validation'],
  report_incident: [object({
    ...context,
    incident: object({
      id: idStr,
      status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'], description: 'New incidents must begin as "reported".' },
      title: str,
      summary: str,
      dossier: str,
      evidence: strArr({ description: 'Required when status is cause_confirmed or later.' }),
      causeHypothesis: str,
      causeConfirmed: str,
      fix: str,
      test: str,
      prevention: str,
      linkedDecrees: strArr(),
      linkedCheckers: strArr(),
      occurrence: object({
        occurrenceId: idStr,
        fingerprint: str,
        steps: str,
        expected: str,
        observed: str,
        environment: str,
        revision: str
      }, [], { additionalProperties: true })
    }, ['id', 'status'], { additionalProperties: true })
  }, ['incident']), 'Record versioned incident with evidence'],
  propose_candidate: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      alternatives: {
        oneOf: [nonEmptyStr, { type: 'array', items: nonEmptyStr, minItems: 1 }],
        description: 'Evaluated alternatives before proposing a new candidate (non-empty string or array of strings).'
      },
      version: intGe1,
      packageHash: str,
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree', 'grimoire', 'specialist'] },
      missionId: idStr,
      experienceProposalId: str
    }, ['candidateId', 'title', 'reason', 'alternatives'], { additionalProperties: true })
  }, ['candidate', 'agentDefinitionId'], {
    examples: [{
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: { candidateId: 'artifice-pixel-art', title: 'Pixel Art Specialist', reason: 'Dedicated Runtime/Editor split', alternatives: 'Expand artifice-editor-visual-tooling' }
    }]
  }), 'Propose candidate, not activation'],
  prepare_candidate: [object({
    ...context,
    spec: object({
      candidateId: idStr,
      role: { type: 'string', enum: ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree'] },
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree'] },
      title: nonEmptyStr,
      description: str,
      objective: str,
      reason: str,
      scope: { type: 'string', enum: ['project', 'general'] },
      paths: strArr(),
      competencies: strArr(),
      triggers: strArr(),
      whenToUse: strArr(),
      whenNotToUse: strArr(),
      exclusions: strArr(),
      systems: strArr(),
      keySymbols: strArr(),
      preconditions: strArr(),
      procedure: strArr(),
      contractsToPreserve: strArr(),
      requiredVerifications: strArr(),
      mandatoryCheckers: strArr(),
      acceptanceCriteria: strArr(),
      acceptance: { oneOf: [str, strArr()] },
      architecturalContext: strArr(),
      extensionStrategy: strArr(),
      knownPitfalls: strArr(),
      limitationsAndEscalation: strArr(),
      concreteScenarios: { type: 'array', items: { oneOf: [str, openObject({ situation: str, validAction: str, invalidAction: str })] } },
      evidenceIds: strArr(),
      rollbackPlan: str,
      dossier: str,
      responsibilities: strArr(),
      dependencies: strArr(),
      risks: strArr()
    }, ['candidateId', 'role'], { additionalProperties: true })
  }, ['spec']), 'Prepare deterministic candidate package in local staging'],
  get_candidate_diff: [object({ candidateId: idStr, version: intGe1 }, ['candidateId']), 'Preview staged candidate manifest and diff'],
  record_review: [object({
    ...context,
    review: object({
      candidateId: idStr,
      version: intGe1,
      packageHash: str,
      expectedCandidateRevision: intGe1,
      decision: { type: 'string', enum: ['recommend_approve', 'recommend_reject'] },
      reason: nonEmptyStr
    }, ['candidateId', 'decision', 'reason']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['review', 'agentDefinitionId', 'evidenceRefs']), 'Record review declaration (reviewer differs from proposer); not native independence proof. Successors require exact revision, version and package hash.'],
  record_candidate_trial: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      summary: str,
      suiteId: idStr
    }, ['candidateId'], { additionalProperties: true }),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Record candidate trial'],
  record_candidate_install: [object({
    ...context,
    candidate: object({ candidateId: idStr, version: intGe1, packageHash: str }, ['candidateId']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Local-user-only declaration: agents cannot claim installation; use local Academy install (/api/academy/install).'],
  record_decree: [object({
    ...context,
    decree: object({
      id: idStr,
      version: intGe1,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      status: { type: 'string', enum: ['draft', 'review', 'active', 'superseded', 'retired'], description: 'Agents may declare "draft" or "review"; active/superseded/retired require local user evidence.' }
    }, ['id', 'version', 'title', 'reason', 'status'])
  }, ['decree']), 'Propose versioned decree draft or review'],
  list_answers: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'Poll user answers at checkpoint; does not resume executor'],
  acknowledge_answer: [object({
    ...context,
    question: object({
      questionId: idStr,
      answerEventId: idStr
    }, ['questionId', 'answerEventId'])
  }, ['sessionId', 'runId', 'question']), 'Acknowledge one specific delivered answer'],
  list_open_questions: [object({}), 'List pending decisions'],
  list_pending_by_run: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'List pending questions and help requests scoped to a specific run'],
  open_question: [object({
    ...context,
    question: object({
      questionId: idStr,
      context: nonEmptyStr,
      planVersion: intGe1,
      blocking: bool,
      options: { type: 'array', items: { oneOf: [str, openObject({ id: idStr, label: str, impact: str })] } },
      recommendation: str,
      author: str,
      attempts: intGe0,
      impact: str,
      paths: strArr(),
      deadline: str
    }, ['questionId', 'context', 'planVersion'])
  }, ['question', 'sessionId', 'runId']), 'Register question without waiting'],
  list_help_requests: [object({ state: { type: 'string', enum: ['open', 'opinions_recorded', 'resolved', 'rejected'] } }, []), 'List help requests and council opinions'],
  request_help: [object({
    ...context,
    help: object({
      helpId: idStr,
      problem: nonEmptyStr,
      requestType: { type: 'string', enum: ['opinion', 'review', 'implementation'] },
      context: str,
      tried: str,
      suggestedSpecialist: idStr,
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      missionId: idStr
    }, ['helpId', 'problem'])
  }, ['help', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'artifice-ui', help: { helpId: 'help-1', problem: 'Clarify contract ownership', requestType: 'opinion' } }]
  }), 'Open structured help request (read-only opinion by default; never spawns new agents)'],
  record_opinion: [object({
    ...context,
    opinion: object({
      helpId: idStr,
      recommendation: nonEmptyStr,
      author: idStr,
      divergence: str,
      alternatives: { oneOf: [str, strArr()] },
      provenanceKind: { type: 'string', enum: ['skill_consultation', 'knowledge_retrieval', 'simulated_by_primary_agent', 'distinct_agent_opinion', 'real_delegation', 'verified_execution'] },
      missionId: idStr
    }, ['helpId', 'recommendation']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['opinion', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guardiao-contratos', opinion: { helpId: 'help-1', recommendation: 'Keep boundary explicit', divergence: 'Avoid shared mutable state' }, evidenceRefs: ['docs/dossier.md'] }]
  }), 'Record specialist opinion or divergence in council'],
  record_resolution: [object({
    ...context,
    agentDefinitionId: {
      ...idStr,
      description: 'Must be an authorized coordinator ("guild.archmage" or "abelha-rainha") when declared by an agent.'
    },
    resolution: object({
      helpId: idStr,
      decision: nonEmptyStr,
      reason: nonEmptyStr,
      author: idStr,
      missionId: idStr
    }, ['helpId', 'decision', 'reason']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['resolution', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', resolution: { helpId: 'help-1', decision: 'accept_recommendation', reason: 'Preserves boundary contract' }, evidenceRefs: ['help-1'] }]
  }), 'Record coordinator council resolution with author and reason (requires agentDefinitionId: "guild.archmage" or "abelha-rainha")'],
  buscar_conhecimento: [object({ query: str, limit: { type: 'integer', minimum: 1, maximum: 100 }, types: strArr(), paths: strArr(), system: str, status: str, scope: str, includeRetired: bool }, ['query']), 'Search bounded local knowledge'],
  ler_conhecimento: [object({ id: str, version: str, section: str, maxBytes: { type: 'integer', minimum: 128, maximum: 131072 } }, ['id']), 'Read bounded knowledge by ID and optional section'],
  get_system_context: [object({ system: str, paths: strArr(), maxBytes: { type: 'integer', minimum: 128, maximum: 131072 }, includeIncidents: bool }, []), 'Return minimal curated context for a system within byte budget'],
  search_incidents: [object({
    query: str,
    status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'] },
    dossier: str
  }, []), 'Search recorded incidents separating proven fixes from hypotheses'],
  listar_resumos_desatualizados: [object({ base: str }), 'Compare changed paths to dossiers'],
  registrar_revisao_sistema: [object({ ...context, id: idStr, evidenceRefs: strArr({ minItems: 1, maxItems: 30 }) }, ['id', 'agentDefinitionId', 'evidenceRefs']), 'Record dossier review and actual Git baseline without overwriting original dossier'],
  sugerir_verificadores: [object({
    paths: strArr(),
    detailed: bool,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    closing: bool
  }, ['paths']), 'Suggest checks by affected paths with valid recommendedScope and constraints'],
  executar_verificador: [object({
    ...context,
    id: { ...idStr, description: 'Canonical checker ID or alias (e.g. "unity-duplicate-guid", "knowledge-integrity").' },
    scope: strArr({ description: 'Optional project-relative scope paths within the checker allowedRoots (use recommendedScope from sugerir_verificadores).' }),
    timeoutMs: { type: 'integer', minimum: 500, maximum: 180000 },
    batchMethod: str,
    testFilter: str,
    testMode: { type: 'string', enum: ['EditMode', 'PlayMode', 'All'] },
    bindCheckpoint: object({
      sessionId: idStr,
      runId: idStr,
      taskId: idStr,
      planVersion: intGe1,
      milestoneId: idStr,
      expectedFingerprint: str,
      expectedCheckerId: idStr,
      expectedCheckerVersion: intGe1,
      expectedScope: strArr()
    }, ['sessionId', 'runId', 'taskId', 'planVersion', 'milestoneId'])
  }, ['id']), 'Run allowlisted read-only checker via authenticated local service'],
  record_delegation: [object({
    ...context,
    delegation: object({
      reason: nonEmptyStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      paths: strArr({ minItems: 1 }),
      depth: { type: 'integer', const: 1 },
      corrections: { type: 'integer', minimum: 0, maximum: 2 },
      specialistId: idStr
    }, ['reason', 'goal', 'acceptance', 'paths'], { additionalProperties: true })
  }, ['delegation']), 'Record delegation contract, not execution'],
  suggest_specialist: [object({
    paths: strArr(),
    system: str,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    competencies: strArr(),
    estimatedSize: { type: 'string', enum: ['small', 'medium', 'large'] }
  }, []), 'Suggest specialist deterministically with reasons and minimal context'],
  list_delegations: [object({
    state: { type: 'string', enum: ['planned', 'queued', 'reserved', 'running_declared', 'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'] },
    missionId: idStr
  }, []), 'List active and historical cooperative task delegations'],
  reserve_task: [object({
    contract: object({
      taskId: idStr,
      specialistId: idStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      delegationId: idStr,
      missionId: idStr,
      planVersion: intGe1,
      paths: strArr(),
      readScope: strArr(),
      writeScope: strArr(),
      depth: { type: 'integer', const: 1 },
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      prerequisites: strArr(),
      contextRefs: strArr(),
      deliverables: strArr(),
      parentRunId: idStr
    }, ['taskId', 'specialistId', 'goal', 'acceptance'])
  }, ['contract']), 'Reserve cooperative task lease enforcing worker and write-scope limits'],
  prepare_delegation_handoff: [object({
    missionId:idStr,delegationId:idStr,leaseId:idStr,fencingEpoch:intGe1,expectedRevision:intGe1,expectedMissionRevision:intGe0,expectedPlanHash:sha256Str,sessionId:idStr,runId:idStr
  },['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']), 'Prepare a durable read-only cooperative handoff from the current reservation and explicit mission/session/run binding; never launches an agent or grants write access'],
  renew_task_lease: [object({ delegationId: idStr, leaseId: idStr, fencingEpoch: intGe1, expectedRevision: intGe1 }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Renew an active cooperative task lease'],
  release_task: [object({
    delegationId: idStr,
    leaseId: idStr,
    fencingEpoch: intGe1,
    expectedRevision: intGe1,
    state: { type: 'string', enum: ['review', 'failed', 'cancelled'] },
    reason: str
  }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Release cooperative task lease'],
  record_task_result: [object({
    delegationId: idStr,
    result: object({
      state: { type: 'string', enum: ['running_declared', 'waiting', 'review', 'failed', 'cancelled'] },
      leaseId: idStr,
      fencingEpoch: intGe1,
      expectedRevision: intGe1,
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      evidenceRefs: strArr({ maxItems: 30 }),
      summary: str
    }, ['state', 'leaseId', 'fencingEpoch', 'expectedRevision'], { additionalProperties: true })
  }, ['delegationId', 'result']), 'Record a task result claim with leaseId, fencingEpoch and expectedRevision; validated is not a reportable state'],
  get_metrics: [object({ optIn: bool }, []), 'Read aggregated mechanical project metrics; unobserved values and tokens marked unavailable (null)'],
  record_outcome: [object({ runId: idStr, taskId: idStr, knowledgeId: idStr, checkerExecutionId: idStr, useful: bool, falsePositive: bool, note: str, hostTokens: { type: 'number', minimum: 0 } }, []), 'Record declared utility or false-positive outcome without storing prompts'],
  discover_project: [object({
    inventoryOnly: bool,
    rootScopes,
    focusPaths: strArr(),
    stage: { type: 'string', enum: ['overview', 'systems', 'docs', 'agents', 'dependencies', 'evidence', 'git', 'risks', 'full'] },
    page: intGe1,
    pageSize: { type: 'integer', minimum: 1, maximum: 50 },
    maxFiles: intGe1,
    maxBytesPerFile: intGe1,
    maxTotalReadBytes: intGe1,
    useCache: bool
  }, []), 'Start with inventoryOnly:true for metadata-only root/child summaries; then declare rootScopes with rationale and existing evidence paths, optional systemName for authored roots, and focusPaths. Query stages with pagination.'],
  begin_foundation_guidance: [object({
    refresh: bool,
    expectedGuidanceHash: str,
    requireGuildPlan: { ...bool, description: 'Require evidenced pre-composition guild planning' },
    requireQualityRubric: { ...bool, description: 'For a new V5 guided Foundation, require the operational entity rubric as an additional deterministic approval gate. Does not certify intellectual quality.' }
  }), 'Start or resume durable metadata inventory, no source reads. Refresh only with current guidance hash.'],
  get_foundation_guidance: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, maxBytes: intGe1, full: bool }, []), 'Read the durable inventory and scope planning stage, ID and hash (compact paginated by default).'],
  submit_foundation_guidance: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    inventoryHash: sha256Str,
    rootScopes,
    focusPaths: { type: 'array', items: str, maxItems: 32 },
    maxTotalReadBytes: { type: 'integer', minimum: 128, maximum: 2097152 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
    summary: str,
    preserveInvestigation: { ...bool, description: 'For uncomposed guidance, verify and retain the cumulative ledger and its budgets while revising named scopes.' }
  }, ['guidanceId', 'expectedGuidanceHash', 'inventoryHash', 'rootScopes', 'focusPaths', 'summary']), 'Persist Archmage scope classifications with existing evidence files, exact inventory hash and bounded budget. Inspect inventory subdomainLeads and use nested named scopes where justified. To refine an existing uncomposed plan without discarding its investigation, set preserveInvestigation:true; prepare a new guild plan afterward.'],
  advance_foundation_investigation: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Persist another bounded investigation round of previously unsampled project sources, using current guidance CAS. Up to eight rounds / 16 MiB; no source text stored. Review gaps before planning guild.'],
  prepare_foundation_guild_plan: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Investigate the persisted scope and store an evidence-bound system summary for explicit V4 guild planning; does not compose.'],
  submit_foundation_guild_plan: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    discoveryDigest: sha256Str,
    validateOnly: { ...bool, description: 'Validate complete ownership and evidence without persisting the plan or changing the guidance hash.' },
    groups: {
      type: 'array',
      maxItems: 64,
      items: object({
        id: { ...str, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$', description: 'New group must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$; for reuseExisting:true use the exact existingCandidates ID. IDs must be unique; narrative IDs are forbidden.' },
        name: { ...str, minLength: 1, maxLength: 100 },
        systemIds: { type: 'array', items: str, minItems: 1, uniqueItems: true },
        justification: { ...str, minLength: 1, maxLength: 2000 },
        evidenceRefs: { type: 'array', items: str, minItems: 1, description: 'Observed source paths within the group, at least one per system.' },
        reuseExisting: bool
      }, ['id', 'name', 'systemIds', 'justification', 'evidenceRefs'])
    }
  }, ['guidanceId', 'expectedGuidanceHash', 'discoveryDigest', 'groups']), 'Assign every significant system to exactly one coherent artifice group, citing observed source paths for each system. New IDs MUST match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (e.g. artifice-combat). To preserve a listed existingCandidates owner, use its exact id and reuseExisting:true within its existing declared paths. No permission or materialization granted.'],
  propose_foundation: [object({ guidanceId: idStr, guidanceHash: sha256Str, rootScopes, focusPaths: strArr(), force: bool, maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Start or resume Foundation with the reviewed rootScopes and focusPaths from discovery; no gameplay changes. For an existing unmaterialized session, force:true regenerates only if no accepted revisions.'],
  queue_foundation_revision: [object({ requestKey: nonEmptyStr, revision: revisionSchema }, ['requestKey', 'revision']), 'Queue a durable revision or dry run; returns jobId immediately. Poll get_foundation_revision_job, includeResult only when complete. Same requestKey is idempotent; never blind-retry after timeout.'],
  get_foundation_revision_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Read job progress, timings, durable receipt or error. includeResult:true returns the full revision result.'],
  cancel_foundation_revision_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued (not running) revision in this project.'],
  revise_foundation_proposal: [revisionSchema, 'Validate or apply a transactional semantic revision. Set dryRun:true for a non-persistent preview. Canonical semantic review fields: summary, scenarios, evidenceRefs, gaps; status reviewed or limited. Invalid operations reject the entire batch.'],
  get_foundation_status: [object({ full: bool }, []), 'Inspect compact Foundation Ritual summary (<=32 KiB by default), counts, gaps, hashes and pagination cursors.'],
  get_foundation_section: [object({
    section: { type: 'string', enum: ['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings'] },
    cursor: { type: ['string', 'number'] },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 },
    versionHash: str
  }, ['section']), 'Read origin-paginated Foundation section items bounded by count and bytes, bound to versionHash.'],
  get_foundation_entity_detail: [object({ entityId: str, entityKind: { type: 'string', enum: ['specialist', 'skill', 'dossier', 'contract', 'review', 'artifact'] }, maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 } }, ['entityId']), 'Read bounded detail for a single Foundation entity by ID without fetching full session payload.'],
  get_foundation_diff: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated Foundation revision history summary.'],
  queue_foundation_job: [object({
    jobKind: { type: 'string', enum: ['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery'] },
    requestKey: nonEmptyStr,
    payload: openObject({
      guidanceId: idStr,
      guidanceHash: sha256Str,
      expectedGuidanceHash: sha256Str,
      expectedProposalHash: sha256Str,
      dryRun: bool,
      forceRecompute: bool,
      selection: openObject({}, []),
      summary: str,
      allowMaterialized: bool,
      invalidateApproval: bool,
      historicalProjectIds: strArr(),
      reuseHistoricalReviews: bool,
      maxFiles: intGe1,
      maxTotalReadBytes: intGe1
    }, [], { description: 'Job-kind-specific parameters (e.g. guidanceId/expectedGuidanceHash for investigation/composition, revision fields for revision, summary/reuseHistoricalReviews for recovery).' }),
    dryRun: bool,
    expectedProposalHash: sha256Str,
    expectedGuidanceHash: sha256Str,
    dryRunReceiptId: idStr
  }, ['jobKind', 'requestKey', 'payload']), 'Enqueue a durable Foundation worker job with fast-fail validation and requestKey idempotency.'],
  get_foundation_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Inspect durable Foundation job phase, progress, receipt or error.'],
  cancel_foundation_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued Foundation job (refuses safely during atomic commit phase).'],
  get_foundation_telemetry: [object({ limit: { type: 'integer', minimum: 1, maximum: 500 } }, []), 'Read non-sensitive Foundation latency, byte, and cache hit/miss telemetry.'],
  get_arcane_world_layout: [object({}, []), 'Read persisted Arcane Library geometry for the authorized project. No generation, writes, or inferred live activity.'],
  get_foundation_preview: [object({}, []), 'Preview exact planned writes, base hashes and customization conflicts before approval'],
  read_foundation_preview_artifact: [object({ path: nonEmptyStr, expectedProposalHash: sha256Str, expectedPreviewHash: sha256Str, offset: intGe0, limit: { type: 'integer', minimum: 2, maximum: 16000 } }, ['path', 'expectedProposalHash', 'expectedPreviewHash']), 'Read full planned artifact content in bounded pages, bound to exact current proposal and preview hashes. Use nextOffset until null; no writes or arbitrary file reads.'],
  get_foundation_quality: [object({ full: bool, recompute: bool, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect Foundation Quality Gates report (compact paginated projection <=32 KiB by default; pass full:true for raw full report or recompute:true to re-evaluate)'],
  read_regeneration_learning: [object({ path: nonEmptyStr, offset: intGe0 }, ['path']), 'Read a prior learning artifact from the regeneration inventory in bounded pages'],
  review_regeneration_learning: [object({
    planId: idStr,
    reviews: {
      type: 'array',
      items: object({
        path: nonEmptyStr,
        baseHash: sha256Str,
        nextHash: sha256Str,
        disposition: { type: 'string', enum: ['integrated', 'superseded', 'preserve'] },
        summary: nonEmptyStr,
        consulted: {
          type: 'array',
          items: object({ path: nonEmptyStr, hash: sha256Str }, ['path', 'hash'])
        },
        evidence: str
      }, ['path', 'baseHash', 'nextHash', 'disposition', 'summary'])
    }
  }, ['planId', 'reviews']), 'Record reconciliation of prior learning against exact artifact hashes; never authorizes installation'],
  list_learning_events: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated learning history: Academy changes, incidents, dossier reviews, checks and entity use'],
  read_previous_foundation_review: [object({ offset: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect prior archived semantic review records and current target hashes, paginated; no approval'],
  reconcile_previous_foundation_review: [object({
    expectedProposalHash: sha256Str,
    expectedArchiveHash: sha256Str,
    expectedReviewHash: sha256Str,
    reviews: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: object({
        entityId: str,
        recordHash: str,
        disposition: { type: 'string', enum: ['integrated', 'historical_only'] },
        reason: str,
        targetEntityId: str,
        targetRecordHash: str
      }, ['entityId', 'recordHash', 'disposition', 'reason'])
    }
  }, ['expectedProposalHash', 'expectedArchiveHash', 'expectedReviewHash', 'reviews']), 'Reconcile archived V4 reviews against current reviewed evidence; historical_only retains record without claiming incorporation. No approval.'],
  list_learning_archives: [object({}, []), 'List historical foundation snapshots'],
  read_learning_archive: [object({ archiveId: idStr, path: nonEmptyStr, offset: intGe0 }, ['archiveId', 'path']), 'Read an archived prior artifact or @previous-proposal in bounded pages'],
  get_regeneration_plan: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, full: bool }, []), 'Read the current isolated regeneration candidate (compact paginated by default) for semantic review without replacing it'],
  plan_foundation_regeneration: [object({ maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Inspect existing foundation entities, compare with current evidence and preview selective regeneration diff/conflicts'],
  record_entity_usage: [object({
    ...context,
    entityId: idStr,
    entityVersion: {
      oneOf: [intGe1, { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$' }],
      description: 'Positive integer (>= 1) or canonical semver string (e.g. "1.0.0").'
    },
    entityHash: nonEmptyStr,
    executionMode: { type: 'string', enum: ['skill_reference_only', 'native_subagent', 'primary_agent_role', 'service_checker_role', 'local_service_allowlisted'] },
    entityKind: { type: 'string', enum: ['skill', 'skill_only', 'specialist', 'agent', 'guardian', 'sentinel', 'primary_agent_role'] },
    summary: str
  }, ['sessionId', 'runId', 'entityId', 'entityHash']), 'Record usage of a skill or specialist definition bound to its version and hash'],
  get_architecture_map: [object({}, []), 'Consult project architecture dependency map (nodes, typed edges and investigation state)'],
  run_reconnaissance: [object({}, []), 'Group incremental architectural changes and stale dossier signals into checkpoint recommendations'],
  simulate_foundation_routing: [object({
    cases: {
      type: 'array',
      items: object({
        id: idStr,
        category: str,
        prompt: nonEmptyStr,
        expectedOwnerId: str,
        expectedEscalation: str,
        ambiguous: bool,
        ambiguousCase: bool
      }, ['prompt'], { additionalProperties: true })
    }
  }, []), 'Simulate prompt routing against proposed specialists, OwnershipScopes, triggers and Council escalation rules before approval'],
  recover_foundation_session: [object({ requestKey: str, expectedProposalHash: sha256Str, dryRunReceiptId: idStr, summary: str, dryRun: bool, invalidateApproval: bool, historicalProjectIds: strArr(), reuseHistoricalReviews: bool }, []), 'Queue an async durable Foundation recovery job (returns jobId immediately; poll get_foundation_job for phase telemetry, migrationReceipt and result without timeout)'],
  list_foundation_risks: [object({
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    report: bool,
    limit: { type: 'integer', minimum: 1, maximum: 200 },
    offset: intGe0
  }, []), 'List persistent sanitized Foundation risks and opportunities'],
  record_foundation_risk: [object({
    action: { type: 'string', enum: ['upsert', 'transition'] },
    riskId: idStr,
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    category: str,
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    ownerId: idStr,
    systemId: idStr,
    title: str,
    summary: str,
    rationale: str,
    evidenceRefs: strArr({ maxItems: 32 }),
    seedFromProposal: bool,
    expectedUpdatedAt: str
  }, []), 'Record a new open reported Foundation risk or seed known findings. Creator decisions require local authority; deterministic risks are controlled only by the Core checker.'],
  get_project_activation: [object({}, []), 'Inspect project activation and local consent status with compact resume hint (never returns secrets)'],
  request_project_consent: [object({ ttlSeconds: { type: 'integer', minimum: 60, maximum: 3600 } }, []), 'Request human local consent for the current project without self-approving or exposing tokens'],
  propose_incremental_evolution: [object({
    targetPaths: strArr({ minItems: 1, maxItems: 50 }),
    missionId: idStr,
    reason: { ...nonEmptyStr, maxLength: 1000 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 2000 },
    maxTotalReadBytes: { type: 'integer', minimum: 1024, maximum: 2097152 }
  }, ['targetPaths'], {
    examples: [{ targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'], reason: 'Resolve gap:unmapped-impact with comparative specialist options' }]
  }), 'Inspect an unmapped or new domain incrementally and propose comparative Foundation evolution options without altering materialized entities'],
  list_incremental_evolutions: [object({
    state: { type: 'string', enum: ['proposed', 'applied', 'rejected'] },
    missionId: idStr,
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0
  }, []), 'List incremental Foundation evolution proposals and their localized deltas']
};
},action:{type:'string',enum:['pause','resume','review']},reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','expectedSnapshotHash','action','reason','idempotencyKey']), 'Journal mission checkpoint; resume requires local authority and reconciled effects.'],
  escalate_expedition: [object({missionId:idStr,expectedSnapshotHash:{...str,pattern:'^[a-f0-9]{64}object({ missionId: idStr }, ['missionId']), 'Prepare current Core DAG and adaptive Oracle/team recommendations, without dispatch or write authorization'],
  spawn_temporary_mage: [object({temporaryId:idStr,missionId:idStr,role:idStr,paths:strArr({minItems:1,maxItems:20}),competencies:strArr({maxItems:20}),parentDefinitionId:idStr,budget:object({maxTasks:{type:'integer',minimum:1,maximum:20},maxRuns:{type:'integer',minimum:1,maximum:10},expiresAt:str},['maxTasks','maxRuns']),reason:{...nonEmptyStr,maxLength:500}},['temporaryId','missionId','paths','budget','reason']), 'Prepare a temporary scoped cooperative reference in a current durable mission. No host invocation. maxRuns counts reservation attempts, not provider usage.'],
  list_temporary_mages: [object({missionId:idStr},['missionId']), 'Read temporary mage definitions, reservation limits and preserved experiences for a mission.'],
  record_temporary_mage_experience: [object({temporaryId:idStr,runId:idStr,summary:{...nonEmptyStr,maxLength:1000},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','summary','evidenceRefs']), 'Preserve experience linked to actual scoped Core receipts; does not prove native invocation.'],
  archive_temporary_mage: [object({temporaryId:idStr,expectedRevision:intGe1,reason:{...nonEmptyStr,maxLength:500}},['temporaryId','expectedRevision','reason']), 'Archive a temporary reference after releasing cooperative reservations.'],
  propose_temporary_mage_ascension: [object({temporaryId:idStr,expectedRevision:intGe1,targetPermanentId:idStr,reason:{...nonEmptyStr,maxLength:800},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','expectedRevision','targetPermanentId','reason','evidenceRefs']), 'Prepare supervised ascension from preserved experience. No installation or native activation.'],
  open_council_request: [object({requestId:idStr,missionId:idStr,taskId:idStr,blocking:bool,tier:{type:'string',enum:['consultation','assistance','technical','supreme']},requesterId:idStr,question:{...nonEmptyStr,maxLength:1500},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','missionId','tier','requesterId','question']), 'Register a Council consultation for the current mission plan. Requester ID is declared, not native identity proof. Stable requestId required.'],
  list_council_requests: [object({missionId:idStr,limit:{type:'integer',minimum:1,maximum:100}},['missionId']), 'Read project-scoped Council requests; no authority grant or automatic dispatch'],
  submit_council_opinion: [object({requestId:idStr,expectedRevision:intGe0,authorId:idStr,sessionId:idStr,runId:idStr,recommendation:{...nonEmptyStr,maxLength:1500},divergence:{...nonEmptyStr,maxLength:1000},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','expectedRevision','authorId','recommendation']), 'Record an advisory opinion; project-agent token cannot establish independent reviewer identity. Final decision remains local-user-only.'],
  propose_engineering_tool_use: [object({
    useId: idStr,
    missionId: idStr,
    planVersion: intGe1,
    planHash: sha256Str,
    toolId: idStr,
    toolVersion: intGe1,
    packageHash: sha256Str,
    input: openObject({}, [], { description: 'Input arguments conforming to the staged tool manifest.inputSchema (inspect via read_engineering_tool).' }),
    purpose: nonEmptyStr
  }, ['useId', 'missionId', 'planVersion', 'planHash', 'toolId', 'toolVersion', 'packageHash', 'input', 'purpose']), 'Propose one bounded pure tool use; independent local-user review and execution required'],
  read_engineering_tool_use: [object({ useId: idStr }, ['useId']), 'Read exact mission tool request and receipt; no execution authority'],
  list_engineering_tool_reuse: [object({ toolId: idStr, version: intGe1, packageHash: sha256Str }, ['toolId', 'version', 'packageHash']), 'List exact-version observed use receipts; no host invocation inference'],
  read_adopted_global_summary: [object({ globalId: idStr, version: intGe1 }, ['globalId', 'version']), 'Read only an explicitly adopted, non-revoked generalized advisory summary; never raw origin or executable instructions'],
  list_engineering_tools: [object({}, []), 'List staged engineering tool versions; no execution authorization'],
  stage_engineering_tool: [object({
    expectedVersion: intGe0,
    manifest: object({
      toolId: idStr,
      title: { ...nonEmptyStr, maxLength: 120 },
      purpose: { ...nonEmptyStr, maxLength: 1000 },
      runtime: { type: 'string', enum: ['node', 'python', 'dotnet'] },
      entrypoint: { ...nonEmptyStr, maxLength: 300 },
      origin: { ...nonEmptyStr, maxLength: 500 },
      license: { ...nonEmptyStr, maxLength: 120 },
      dependencies: {
        type: 'array',
        maxItems: 23,
        items: object({ path: nonEmptyStr, sha256: sha256Str }, ['path', 'sha256'])
      },
      permissions: object({
        readPaths: strArr({ maxItems: 32 }),
        writePaths: strArr({ maxItems: 32 }),
        network: { type: 'boolean', const: false, description: 'Network must be false for staged tools.' }
      }, ['readPaths', 'writePaths', 'network']),
      risk: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
      timeoutMs: { type: 'integer', minimum: 50, maximum: 120000 },
      maxMemoryMiB: { type: 'integer', minimum: 16, maximum: 4096 },
      inputSchema: toolJsonSchemaNode,
      outputSchema: toolJsonSchemaNode,
      tests: { type: 'array', items: nonEmptyStr, minItems: 1, maxItems: 16 }
    }, ['toolId', 'title', 'purpose', 'runtime', 'entrypoint', 'origin', 'license', 'dependencies', 'permissions', 'risk', 'timeoutMs', 'maxMemoryMiB', 'inputSchema', 'outputSchema', 'tests']),
    files: {
      type: 'array',
      minItems: 1,
      maxItems: 24,
      items: object({ path: nonEmptyStr, sha256: sha256Str, content: str }, ['path', 'sha256', 'content'])
    }
  }, ['expectedVersion', 'manifest', 'files']), 'Stage immutable explicit source data for review; no execution, promotion or permissions'],
  read_engineering_tool: [object({ toolId: idStr, version: intGe1 }, ['toolId', 'version']), 'Read and verify explicit staged tool metadata; source review local user only'],
  list_research: [object({}, []), 'Read bounded Scriptorium queue and local reservation budget'],
  request_research: [object({ researchId: idStr, question: nonEmptyStr, impact: num, units: num, validUntil: nonEmptyStr }, ['researchId', 'question', 'impact', 'units', 'validUntil']), 'Queue research proposal; does not launch host or reserve resources'],
  read_research: [object({ researchId: idStr }, ['researchId']), 'Read reported research sources as unvalidated hypotheses'],
  get_creator_codex: [object({}, []), 'Read active project-local Creator Codex context; never execution permission'],
  list_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Read bounded Core criterion experience history; no promotion'],
  classify_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Review proposed learning destinations from Core receipts; no facts, promotion or execution granted'],
  capture_learning_proposal: [object({
    proposalKind: { type: 'string', enum: ['core_receipt', 'mission_experience'], description: 'Optional explicit variant discriminator ("core_receipt" or "mission_experience").' },
    sourceId: idStr,
    sourceHash: sha256Str,
    proposalId: idStr,
    missionId: idStr,
    runId: idStr,
    sessionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    epistemicStatus: { type: 'string', enum: ['fact', 'hypothesis'], description: 'Use "fact" (with evidenceRefs) or "hypothesis"; validated_learning cannot be declared by agents.' },
    title: { ...nonEmptyStr, maxLength: 300 },
    summary: { ...nonEmptyStr, maxLength: 2000 },
    attempt: { ...nonEmptyStr, maxLength: 2000 },
    errorObserved: { ...nonEmptyStr, maxLength: 2000 },
    rootCause: { ...nonEmptyStr, maxLength: 2000 },
    fixApplied: { ...nonEmptyStr, maxLength: 2000 },
    reproduction: { ...nonEmptyStr, maxLength: 2000 },
    entityIds: strArr({ maxItems: 32 }),
    evidenceRefs: strArr({ maxItems: 30 }),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, [], {
    oneOf: [
      {
        properties: { proposalKind: { type: 'string', const: 'core_receipt' }, proposalId: sha256Str },
        required: ['sourceId', 'sourceHash', 'proposalId'],
        not: { anyOf: [{ required: ['targetKind'] }, { required: ['epistemicStatus'] }, { required: ['title'] }, { required: ['summary'] }] },
        description: 'Variant A (core_receipt): curate Core learning observation by sourceId + sourceHash + 64-hex proposalId.'
      },
      {
        properties: { proposalKind: { type: 'string', const: 'mission_experience' } },
        required: ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs'],
        not: { anyOf: [{ required: ['sourceId'] }, { required: ['sourceHash'] }] },
        description: 'Variant B (mission_experience): capture structured mission experience (do not include sourceId/sourceHash).'
      }
    ],
    description: 'Persist either a Core-receipt curation (sourceId, sourceHash, proposalId) OR a structured mission experience (targetKind, epistemicStatus, title, summary, evidenceRefs).'
  }), 'Persist a Core-derived or structured mission experience learning proposal for independent Academy review; never auto-promotes.'],
  list_learning_curation: [object({
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0,
    missionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    state: { type: 'string', enum: ['awaiting_review', 'accepted_for_staging', 'candidate_linked', 'tool_linked', 'rejected', 'deferred'] }
  }, []), 'List persisted learning proposals and review states (optionally filtered by missionId/targetKind/state), not active instructions.'],
  get_entity_genealogy: [object({}, []), 'Read exact archived entity-version ancestry graph; no inferred competency or activation.'],
  list_entity_history: [object({}, []), 'List explicitly archived entity versions and declared ancestry; no activation'],
  read_entity_version: [object({ entityId: idStr, version: intGe1 }, ['entityId', 'version']), 'Read hash-bound historical version metadata; no source or inherited competence'],
  inspect_unity_assets: [object({ maxFiles: intGe1, maxBytes: intGe1 }, []), 'Bounded static Unity scene/prefab script-reference inspection; no Editor verification'],
  analyze_impact: [object({ paths: strArr({ minItems: 1 }), missionId: idStr }, ['paths']), 'Oracle: bounded observed change impact, uncertainty and specialist relevance; no write authorization'],
  build_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths']), 'Tear Arcano: selected evidence, mission-scoped competencies, dossiers and progressive continuation within byte budget'],
  verify_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    expectedPackHash: sha256Str,
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths', 'expectedPackHash']), 'Recompute bounded context and reject stale pack hashes; not execution permission'],
  list_missions: [object({ cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }), 'List durable project missions, independent of chat runs'],
  create_mission: [object({
    objective: { ...nonEmptyStr, maxLength: 2000 },
    scope: missionScopeSchema,
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['objective', 'scope', 'idempotencyKey'], {
    examples: [{ objective: 'Implement Pixel Art Studio', scope: { included: ['Assets/Tools'], excluded: [] }, idempotencyKey: 'create-m1' }]
  }), 'Create durable mission; server observes Git baseline; not permission to edit'],
  read_mission: [object({ missionId: idStr }, ['missionId']), 'Read persistent mission and immutable current plan'],
  request_domain_decision_intent: [object({operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile']},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},['operationKind','targetId','targetRevision','reason','idempotencyKey']), 'Prepare a Guild ascension or Council decision; never confirms or grants execution. Core validates the exact operation payload.'],
  request_task_authority_intent: [object({missionId:idStr,taskId:idStr,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','taskId','reason','idempotencyKey']), 'Request a human decision on a current task. Never grants authority, executes a task or confirms a decision.'],
  get_arcane_desk: [object({cursor:idStr,query:{type:'string',maxLength:160}},[]), 'Read bounded project-scoped Desk, attention and search projection. No privileged effect.'],
  get_current_task_intent: [object({missionId:idStr,taskId:idStr},['missionId','taskId']), 'Read latest task intent for current plan; never returns a confirmation nonce.'],
  get_human_intent: [object({intentId:idStr},['intentId']), 'Read the project-scoped intent and its canonical receipt if decided. No human approval capability.'],
  resume_mission: [object({ missionId: idStr }, ['missionId']), 'Read mission, explicit bindings, diagnostics, current baseline and change warning; no implicit rebind'],
  revise_mission_plan: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    expectedVersion: { ...intGe0, description: 'Expected current_plan_version (0 when no plan has been registered yet).' },
    plan: v2MissionPlanSchema,
    reason: { ...nonEmptyStr, maxLength: 500 },
    failedDelegationId: idStr,
    retrospective: { ...bool, description: 'Set true ONLY when recovering an existing mission that has planVersion: null; preserves absence of historical pre-registration.' },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'expectedVersion', 'plan', 'reason', 'idempotencyKey'], {
    examples: [{
      missionId: 'mission-123',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-v1',
      plan: { tasks: [{ id: 'task-1', title: 'Implement feature', weight: 1, dependsOn: [], criteria: [{ id: 'crit-1', description: 'Manual review', type: 'human' }] }] }
    }]
  }), 'Register immutable weighted DAG and criteria; existing criteria cannot be dropped or changed'],
  record_mission_strategy: [object({ missionId: idStr, expectedRevision: intGe0, expectedStrategyHash: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'Current strategyHash from resume_mission/list_mission_strategy; omit or pass null ONLY when no strategy has been recorded yet for this mission.' }, reason: { ...nonEmptyStr, maxLength: 500 }, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'reason', 'idempotencyKey']), 'Journal a current orchestration preview; no dispatch or write authorization'],
  list_mission_strategy: [object({ missionId: idStr, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, ['missionId']), 'Read bounded strategy and replan timeline'],
  bind_mission_session: [object({ missionId: idStr, expectedRevision: intGe0, sessionId: idStr, runId: idStr, replacePrimary: bool, expectedPrimaryVersion: intGe1, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'sessionId', 'idempotencyKey']), 'Explicitly bind session and optionally run; no host-observation inference'],
  branch_mission: [object({ missionId: idStr, objective: { ...nonEmptyStr, maxLength: 2000 }, scope: missionScopeSchema, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'objective', 'scope', 'idempotencyKey']), 'Create child mission with independent scope; not a Git worktree'],
  transition_mission: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    targetState: {
      type: 'string',
      enum: ['preparing', 'planned', 'executing', 'review', 'implemented', 'awaiting_creator', 'blocked', 'suspended', 'validated', 'archived'],
      description: 'Target lifecycle state. Note: "validated" cannot be declared by agents; "archived" requires local_user.'
    },
    reason: { ...nonEmptyStr, maxLength: 500 },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'targetState', 'reason', 'idempotencyKey']), 'Declare mission state; validated is not a client transition'],
  check_mission_criterion: [object({ missionId: idStr, expectedRevision: intGe0, planVersion: intGe1, taskId: idStr, criterionId: idStr, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'planVersion', 'taskId', 'criterionId', 'idempotencyKey']), 'Run exact-file SHA-256 criterion; not general technical validation or promotion'],
  list_mission_results: [object({ missionId: idStr }, ['missionId']), 'Read criterion history tied to immutable plan versions'],
  get_companion_capabilities: [object({}), 'Observe Core protocol/features; host discovery still requires real proof'],
  open_mission_question: [object({
    question: object({
      missionId: idStr,
      planVersion: intGe1,
      taskId: { type: ['string', 'null'], description: 'Required task ID when blocking is true.' },
      context: { ...nonEmptyStr, maxLength: 2000 },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 6,
        items: object({
          id: idStr,
          label: { ...nonEmptyStr, maxLength: 200 },
          impact: { ...nonEmptyStr, maxLength: 600 }
        }, ['id', 'label', 'impact'])
      },
      recommendation: { ...idStr, description: 'Must match one of options[].id.' },
      blocking: bool,
      expiresAt: { type: ['string', 'null'], maxLength: 40, description: 'Optional future ISO-8601 timestamp or null.' }
    }, ['missionId', 'planVersion', 'context', 'options', 'recommendation', 'blocking']),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['question', 'idempotencyKey'], {
    examples: [{
      idempotencyKey: 'q-1',
      question: {
        missionId: 'mission-123',
        planVersion: 1,
        taskId: 'task-1',
        context: 'Choose storage format',
        options: [{ id: 'opt-a', label: 'ScriptableObject', impact: 'Native Unity asset' }, { id: 'opt-b', label: 'JSON', impact: 'Plain text file' }],
        recommendation: 'opt-a',
        blocking: true
      }
    }]
  }), 'Open version-bound creator consultation, not an approval'],
  list_mission_answers: [object({ missionId: idStr, cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['missionId']), 'Read version-bound mission questions and answers; stale responses must not be used'],
  acknowledge_mission_answer: [object({ questionId: idStr, answerId: idStr, sessionId: idStr, planVersion: intGe1, expectedRevision: intGe0, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['questionId', 'answerId', 'sessionId', 'planVersion', 'expectedRevision', 'idempotencyKey']), 'Acknowledge a user answer from an explicitly bound session'],
  inspect_workspace: [object({ paths: strArr({ minItems: 1 }), idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['paths', 'idempotencyKey']), 'Queue bounded read-only file hash inspection; not a checkpoint validation'],
  get_operation: [object({ operationId: idStr }, ['operationId']), 'Read a durable operation in this project'],
  cancel_operation: [object({ operationId: idStr, expectedRevision: intGe0 }, ['operationId', 'expectedRevision']), 'Cancel pending operation or fence a running read-only result'],
  start_run: [object({ ...context, title: nonEmptyStr }, ['sessionId', 'runId', 'agentDefinitionId']), 'Start declared execution'],
  finish_run: [object({
    ...context,
    status: { type: 'string', enum: ['finished', 'failed'], description: 'Terminal status of the declared run ("finished" or "failed").' },
    summary: nonEmptyStr
  }, ['sessionId', 'runId', 'status'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'Completed implementation' }]
  }), 'End declared execution; not independently verified'],
  get_mission: [object({}), 'Project mission projection'],
  register_plan: [object({ ...context, plan: v1RunPlanSchema }, ['sessionId', 'runId', 'plan'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } }]
  }), 'Register versioned weighted V1 run plan (distinct from V2 revise_mission_plan)'],
  report_checkpoint: [object({
    ...context,
    checkpoint: object({
      milestoneId: idStr,
      planVersion: intGe1,
      status: { type: 'string', enum: ['completed', 'reopened'] }
    }, ['milestoneId', 'planVersion', 'status']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['sessionId', 'runId', 'taskId', 'checkpoint'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', taskId: 'task-1', checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' }, evidenceRefs: ['test-run-1'] }]
  }), 'Report checkpoint; not independent validation'],
  report_incident: [object({
    ...context,
    incident: object({
      id: idStr,
      status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'], description: 'New incidents must begin as "reported".' },
      title: str,
      summary: str,
      dossier: str,
      evidence: strArr({ description: 'Required when status is cause_confirmed or later.' }),
      causeHypothesis: str,
      causeConfirmed: str,
      fix: str,
      test: str,
      prevention: str,
      linkedDecrees: strArr(),
      linkedCheckers: strArr(),
      occurrence: object({
        occurrenceId: idStr,
        fingerprint: str,
        steps: str,
        expected: str,
        observed: str,
        environment: str,
        revision: str
      }, [], { additionalProperties: true })
    }, ['id', 'status'], { additionalProperties: true })
  }, ['incident']), 'Record versioned incident with evidence'],
  propose_candidate: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      alternatives: {
        oneOf: [nonEmptyStr, { type: 'array', items: nonEmptyStr, minItems: 1 }],
        description: 'Evaluated alternatives before proposing a new candidate (non-empty string or array of strings).'
      },
      version: intGe1,
      packageHash: str,
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree', 'grimoire', 'specialist'] },
      missionId: idStr,
      experienceProposalId: str
    }, ['candidateId', 'title', 'reason', 'alternatives'], { additionalProperties: true })
  }, ['candidate', 'agentDefinitionId'], {
    examples: [{
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: { candidateId: 'artifice-pixel-art', title: 'Pixel Art Specialist', reason: 'Dedicated Runtime/Editor split', alternatives: 'Expand artifice-editor-visual-tooling' }
    }]
  }), 'Propose candidate, not activation'],
  prepare_candidate: [object({
    ...context,
    spec: object({
      candidateId: idStr,
      role: { type: 'string', enum: ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree'] },
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree'] },
      title: nonEmptyStr,
      description: str,
      objective: str,
      reason: str,
      scope: { type: 'string', enum: ['project', 'general'] },
      paths: strArr(),
      competencies: strArr(),
      triggers: strArr(),
      whenToUse: strArr(),
      whenNotToUse: strArr(),
      exclusions: strArr(),
      systems: strArr(),
      keySymbols: strArr(),
      preconditions: strArr(),
      procedure: strArr(),
      contractsToPreserve: strArr(),
      requiredVerifications: strArr(),
      mandatoryCheckers: strArr(),
      acceptanceCriteria: strArr(),
      acceptance: { oneOf: [str, strArr()] },
      architecturalContext: strArr(),
      extensionStrategy: strArr(),
      knownPitfalls: strArr(),
      limitationsAndEscalation: strArr(),
      concreteScenarios: { type: 'array', items: { oneOf: [str, openObject({ situation: str, validAction: str, invalidAction: str })] } },
      evidenceIds: strArr(),
      rollbackPlan: str,
      dossier: str,
      responsibilities: strArr(),
      dependencies: strArr(),
      risks: strArr()
    }, ['candidateId', 'role'], { additionalProperties: true })
  }, ['spec']), 'Prepare deterministic candidate package in local staging'],
  get_candidate_diff: [object({ candidateId: idStr, version: intGe1 }, ['candidateId']), 'Preview staged candidate manifest and diff'],
  record_review: [object({
    ...context,
    review: object({
      candidateId: idStr,
      version: intGe1,
      packageHash: str,
      expectedCandidateRevision: intGe1,
      decision: { type: 'string', enum: ['recommend_approve', 'recommend_reject'] },
      reason: nonEmptyStr
    }, ['candidateId', 'decision', 'reason']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['review', 'agentDefinitionId', 'evidenceRefs']), 'Record review declaration (reviewer differs from proposer); not native independence proof. Successors require exact revision, version and package hash.'],
  record_candidate_trial: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      summary: str,
      suiteId: idStr
    }, ['candidateId'], { additionalProperties: true }),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Record candidate trial'],
  record_candidate_install: [object({
    ...context,
    candidate: object({ candidateId: idStr, version: intGe1, packageHash: str }, ['candidateId']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Local-user-only declaration: agents cannot claim installation; use local Academy install (/api/academy/install).'],
  record_decree: [object({
    ...context,
    decree: object({
      id: idStr,
      version: intGe1,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      status: { type: 'string', enum: ['draft', 'review', 'active', 'superseded', 'retired'], description: 'Agents may declare "draft" or "review"; active/superseded/retired require local user evidence.' }
    }, ['id', 'version', 'title', 'reason', 'status'])
  }, ['decree']), 'Propose versioned decree draft or review'],
  list_answers: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'Poll user answers at checkpoint; does not resume executor'],
  acknowledge_answer: [object({
    ...context,
    question: object({
      questionId: idStr,
      answerEventId: idStr
    }, ['questionId', 'answerEventId'])
  }, ['sessionId', 'runId', 'question']), 'Acknowledge one specific delivered answer'],
  list_open_questions: [object({}), 'List pending decisions'],
  list_pending_by_run: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'List pending questions and help requests scoped to a specific run'],
  open_question: [object({
    ...context,
    question: object({
      questionId: idStr,
      context: nonEmptyStr,
      planVersion: intGe1,
      blocking: bool,
      options: { type: 'array', items: { oneOf: [str, openObject({ id: idStr, label: str, impact: str })] } },
      recommendation: str,
      author: str,
      attempts: intGe0,
      impact: str,
      paths: strArr(),
      deadline: str
    }, ['questionId', 'context', 'planVersion'])
  }, ['question', 'sessionId', 'runId']), 'Register question without waiting'],
  list_help_requests: [object({ state: { type: 'string', enum: ['open', 'opinions_recorded', 'resolved', 'rejected'] } }, []), 'List help requests and council opinions'],
  request_help: [object({
    ...context,
    help: object({
      helpId: idStr,
      problem: nonEmptyStr,
      requestType: { type: 'string', enum: ['opinion', 'review', 'implementation'] },
      context: str,
      tried: str,
      suggestedSpecialist: idStr,
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      missionId: idStr
    }, ['helpId', 'problem'])
  }, ['help', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'artifice-ui', help: { helpId: 'help-1', problem: 'Clarify contract ownership', requestType: 'opinion' } }]
  }), 'Open structured help request (read-only opinion by default; never spawns new agents)'],
  record_opinion: [object({
    ...context,
    opinion: object({
      helpId: idStr,
      recommendation: nonEmptyStr,
      author: idStr,
      divergence: str,
      alternatives: { oneOf: [str, strArr()] },
      provenanceKind: { type: 'string', enum: ['skill_consultation', 'knowledge_retrieval', 'simulated_by_primary_agent', 'distinct_agent_opinion', 'real_delegation', 'verified_execution'] },
      missionId: idStr
    }, ['helpId', 'recommendation']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['opinion', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guardiao-contratos', opinion: { helpId: 'help-1', recommendation: 'Keep boundary explicit', divergence: 'Avoid shared mutable state' }, evidenceRefs: ['docs/dossier.md'] }]
  }), 'Record specialist opinion or divergence in council'],
  record_resolution: [object({
    ...context,
    agentDefinitionId: {
      ...idStr,
      description: 'Must be an authorized coordinator ("guild.archmage" or "abelha-rainha") when declared by an agent.'
    },
    resolution: object({
      helpId: idStr,
      decision: nonEmptyStr,
      reason: nonEmptyStr,
      author: idStr,
      missionId: idStr
    }, ['helpId', 'decision', 'reason']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['resolution', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', resolution: { helpId: 'help-1', decision: 'accept_recommendation', reason: 'Preserves boundary contract' }, evidenceRefs: ['help-1'] }]
  }), 'Record coordinator council resolution with author and reason (requires agentDefinitionId: "guild.archmage" or "abelha-rainha")'],
  buscar_conhecimento: [object({ query: str, limit: { type: 'integer', minimum: 1, maximum: 100 }, types: strArr(), paths: strArr(), system: str, status: str, scope: str, includeRetired: bool }, ['query']), 'Search bounded local knowledge'],
  ler_conhecimento: [object({ id: str, version: str, section: str, maxBytes: { type: 'integer', minimum: 128, maximum: 131072 } }, ['id']), 'Read bounded knowledge by ID and optional section'],
  get_system_context: [object({ system: str, paths: strArr(), maxBytes: { type: 'integer', minimum: 128, maximum: 131072 }, includeIncidents: bool }, []), 'Return minimal curated context for a system within byte budget'],
  search_incidents: [object({
    query: str,
    status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'] },
    dossier: str
  }, []), 'Search recorded incidents separating proven fixes from hypotheses'],
  listar_resumos_desatualizados: [object({ base: str }), 'Compare changed paths to dossiers'],
  registrar_revisao_sistema: [object({ ...context, id: idStr, evidenceRefs: strArr({ minItems: 1, maxItems: 30 }) }, ['id', 'agentDefinitionId', 'evidenceRefs']), 'Record dossier review and actual Git baseline without overwriting original dossier'],
  sugerir_verificadores: [object({
    paths: strArr(),
    detailed: bool,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    closing: bool
  }, ['paths']), 'Suggest checks by affected paths with valid recommendedScope and constraints'],
  executar_verificador: [object({
    ...context,
    id: { ...idStr, description: 'Canonical checker ID or alias (e.g. "unity-duplicate-guid", "knowledge-integrity").' },
    scope: strArr({ description: 'Optional project-relative scope paths within the checker allowedRoots (use recommendedScope from sugerir_verificadores).' }),
    timeoutMs: { type: 'integer', minimum: 500, maximum: 180000 },
    batchMethod: str,
    testFilter: str,
    testMode: { type: 'string', enum: ['EditMode', 'PlayMode', 'All'] },
    bindCheckpoint: object({
      sessionId: idStr,
      runId: idStr,
      taskId: idStr,
      planVersion: intGe1,
      milestoneId: idStr,
      expectedFingerprint: str,
      expectedCheckerId: idStr,
      expectedCheckerVersion: intGe1,
      expectedScope: strArr()
    }, ['sessionId', 'runId', 'taskId', 'planVersion', 'milestoneId'])
  }, ['id']), 'Run allowlisted read-only checker via authenticated local service'],
  record_delegation: [object({
    ...context,
    delegation: object({
      reason: nonEmptyStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      paths: strArr({ minItems: 1 }),
      depth: { type: 'integer', const: 1 },
      corrections: { type: 'integer', minimum: 0, maximum: 2 },
      specialistId: idStr
    }, ['reason', 'goal', 'acceptance', 'paths'], { additionalProperties: true })
  }, ['delegation']), 'Record delegation contract, not execution'],
  suggest_specialist: [object({
    paths: strArr(),
    system: str,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    competencies: strArr(),
    estimatedSize: { type: 'string', enum: ['small', 'medium', 'large'] }
  }, []), 'Suggest specialist deterministically with reasons and minimal context'],
  list_delegations: [object({
    state: { type: 'string', enum: ['planned', 'queued', 'reserved', 'running_declared', 'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'] },
    missionId: idStr
  }, []), 'List active and historical cooperative task delegations'],
  reserve_task: [object({
    contract: object({
      taskId: idStr,
      specialistId: idStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      delegationId: idStr,
      missionId: idStr,
      planVersion: intGe1,
      paths: strArr(),
      readScope: strArr(),
      writeScope: strArr(),
      depth: { type: 'integer', const: 1 },
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      prerequisites: strArr(),
      contextRefs: strArr(),
      deliverables: strArr(),
      parentRunId: idStr
    }, ['taskId', 'specialistId', 'goal', 'acceptance'])
  }, ['contract']), 'Reserve cooperative task lease enforcing worker and write-scope limits'],
  prepare_delegation_handoff: [object({
    missionId:idStr,delegationId:idStr,leaseId:idStr,fencingEpoch:intGe1,expectedRevision:intGe1,expectedMissionRevision:intGe0,expectedPlanHash:sha256Str,sessionId:idStr,runId:idStr
  },['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']), 'Prepare a durable read-only cooperative handoff from the current reservation and explicit mission/session/run binding; never launches an agent or grants write access'],
  renew_task_lease: [object({ delegationId: idStr, leaseId: idStr, fencingEpoch: intGe1, expectedRevision: intGe1 }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Renew an active cooperative task lease'],
  release_task: [object({
    delegationId: idStr,
    leaseId: idStr,
    fencingEpoch: intGe1,
    expectedRevision: intGe1,
    state: { type: 'string', enum: ['review', 'failed', 'cancelled'] },
    reason: str
  }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Release cooperative task lease'],
  record_task_result: [object({
    delegationId: idStr,
    result: object({
      state: { type: 'string', enum: ['running_declared', 'waiting', 'review', 'failed', 'cancelled'] },
      leaseId: idStr,
      fencingEpoch: intGe1,
      expectedRevision: intGe1,
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      evidenceRefs: strArr({ maxItems: 30 }),
      summary: str
    }, ['state', 'leaseId', 'fencingEpoch', 'expectedRevision'], { additionalProperties: true })
  }, ['delegationId', 'result']), 'Record a task result claim with leaseId, fencingEpoch and expectedRevision; validated is not a reportable state'],
  get_metrics: [object({ optIn: bool }, []), 'Read aggregated mechanical project metrics; unobserved values and tokens marked unavailable (null)'],
  record_outcome: [object({ runId: idStr, taskId: idStr, knowledgeId: idStr, checkerExecutionId: idStr, useful: bool, falsePositive: bool, note: str, hostTokens: { type: 'number', minimum: 0 } }, []), 'Record declared utility or false-positive outcome without storing prompts'],
  discover_project: [object({
    inventoryOnly: bool,
    rootScopes,
    focusPaths: strArr(),
    stage: { type: 'string', enum: ['overview', 'systems', 'docs', 'agents', 'dependencies', 'evidence', 'git', 'risks', 'full'] },
    page: intGe1,
    pageSize: { type: 'integer', minimum: 1, maximum: 50 },
    maxFiles: intGe1,
    maxBytesPerFile: intGe1,
    maxTotalReadBytes: intGe1,
    useCache: bool
  }, []), 'Start with inventoryOnly:true for metadata-only root/child summaries; then declare rootScopes with rationale and existing evidence paths, optional systemName for authored roots, and focusPaths. Query stages with pagination.'],
  begin_foundation_guidance: [object({
    refresh: bool,
    expectedGuidanceHash: str,
    requireGuildPlan: { ...bool, description: 'Require evidenced pre-composition guild planning' },
    requireQualityRubric: { ...bool, description: 'For a new V5 guided Foundation, require the operational entity rubric as an additional deterministic approval gate. Does not certify intellectual quality.' }
  }), 'Start or resume durable metadata inventory, no source reads. Refresh only with current guidance hash.'],
  get_foundation_guidance: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, maxBytes: intGe1, full: bool }, []), 'Read the durable inventory and scope planning stage, ID and hash (compact paginated by default).'],
  submit_foundation_guidance: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    inventoryHash: sha256Str,
    rootScopes,
    focusPaths: { type: 'array', items: str, maxItems: 32 },
    maxTotalReadBytes: { type: 'integer', minimum: 128, maximum: 2097152 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
    summary: str,
    preserveInvestigation: { ...bool, description: 'For uncomposed guidance, verify and retain the cumulative ledger and its budgets while revising named scopes.' }
  }, ['guidanceId', 'expectedGuidanceHash', 'inventoryHash', 'rootScopes', 'focusPaths', 'summary']), 'Persist Archmage scope classifications with existing evidence files, exact inventory hash and bounded budget. Inspect inventory subdomainLeads and use nested named scopes where justified. To refine an existing uncomposed plan without discarding its investigation, set preserveInvestigation:true; prepare a new guild plan afterward.'],
  advance_foundation_investigation: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Persist another bounded investigation round of previously unsampled project sources, using current guidance CAS. Up to eight rounds / 16 MiB; no source text stored. Review gaps before planning guild.'],
  prepare_foundation_guild_plan: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Investigate the persisted scope and store an evidence-bound system summary for explicit V4 guild planning; does not compose.'],
  submit_foundation_guild_plan: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    discoveryDigest: sha256Str,
    validateOnly: { ...bool, description: 'Validate complete ownership and evidence without persisting the plan or changing the guidance hash.' },
    groups: {
      type: 'array',
      maxItems: 64,
      items: object({
        id: { ...str, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$', description: 'New group must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$; for reuseExisting:true use the exact existingCandidates ID. IDs must be unique; narrative IDs are forbidden.' },
        name: { ...str, minLength: 1, maxLength: 100 },
        systemIds: { type: 'array', items: str, minItems: 1, uniqueItems: true },
        justification: { ...str, minLength: 1, maxLength: 2000 },
        evidenceRefs: { type: 'array', items: str, minItems: 1, description: 'Observed source paths within the group, at least one per system.' },
        reuseExisting: bool
      }, ['id', 'name', 'systemIds', 'justification', 'evidenceRefs'])
    }
  }, ['guidanceId', 'expectedGuidanceHash', 'discoveryDigest', 'groups']), 'Assign every significant system to exactly one coherent artifice group, citing observed source paths for each system. New IDs MUST match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (e.g. artifice-combat). To preserve a listed existingCandidates owner, use its exact id and reuseExisting:true within its existing declared paths. No permission or materialization granted.'],
  propose_foundation: [object({ guidanceId: idStr, guidanceHash: sha256Str, rootScopes, focusPaths: strArr(), force: bool, maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Start or resume Foundation with the reviewed rootScopes and focusPaths from discovery; no gameplay changes. For an existing unmaterialized session, force:true regenerates only if no accepted revisions.'],
  queue_foundation_revision: [object({ requestKey: nonEmptyStr, revision: revisionSchema }, ['requestKey', 'revision']), 'Queue a durable revision or dry run; returns jobId immediately. Poll get_foundation_revision_job, includeResult only when complete. Same requestKey is idempotent; never blind-retry after timeout.'],
  get_foundation_revision_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Read job progress, timings, durable receipt or error. includeResult:true returns the full revision result.'],
  cancel_foundation_revision_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued (not running) revision in this project.'],
  revise_foundation_proposal: [revisionSchema, 'Validate or apply a transactional semantic revision. Set dryRun:true for a non-persistent preview. Canonical semantic review fields: summary, scenarios, evidenceRefs, gaps; status reviewed or limited. Invalid operations reject the entire batch.'],
  get_foundation_status: [object({ full: bool }, []), 'Inspect compact Foundation Ritual summary (<=32 KiB by default), counts, gaps, hashes and pagination cursors.'],
  get_foundation_section: [object({
    section: { type: 'string', enum: ['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings'] },
    cursor: { type: ['string', 'number'] },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 },
    versionHash: str
  }, ['section']), 'Read origin-paginated Foundation section items bounded by count and bytes, bound to versionHash.'],
  get_foundation_entity_detail: [object({ entityId: str, entityKind: { type: 'string', enum: ['specialist', 'skill', 'dossier', 'contract', 'review', 'artifact'] }, maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 } }, ['entityId']), 'Read bounded detail for a single Foundation entity by ID without fetching full session payload.'],
  get_foundation_diff: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated Foundation revision history summary.'],
  queue_foundation_job: [object({
    jobKind: { type: 'string', enum: ['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery'] },
    requestKey: nonEmptyStr,
    payload: openObject({
      guidanceId: idStr,
      guidanceHash: sha256Str,
      expectedGuidanceHash: sha256Str,
      expectedProposalHash: sha256Str,
      dryRun: bool,
      forceRecompute: bool,
      selection: openObject({}, []),
      summary: str,
      allowMaterialized: bool,
      invalidateApproval: bool,
      historicalProjectIds: strArr(),
      reuseHistoricalReviews: bool,
      maxFiles: intGe1,
      maxTotalReadBytes: intGe1
    }, [], { description: 'Job-kind-specific parameters (e.g. guidanceId/expectedGuidanceHash for investigation/composition, revision fields for revision, summary/reuseHistoricalReviews for recovery).' }),
    dryRun: bool,
    expectedProposalHash: sha256Str,
    expectedGuidanceHash: sha256Str,
    dryRunReceiptId: idStr
  }, ['jobKind', 'requestKey', 'payload']), 'Enqueue a durable Foundation worker job with fast-fail validation and requestKey idempotency.'],
  get_foundation_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Inspect durable Foundation job phase, progress, receipt or error.'],
  cancel_foundation_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued Foundation job (refuses safely during atomic commit phase).'],
  get_foundation_telemetry: [object({ limit: { type: 'integer', minimum: 1, maximum: 500 } }, []), 'Read non-sensitive Foundation latency, byte, and cache hit/miss telemetry.'],
  get_arcane_world_layout: [object({}, []), 'Read persisted Arcane Library geometry for the authorized project. No generation, writes, or inferred live activity.'],
  get_foundation_preview: [object({}, []), 'Preview exact planned writes, base hashes and customization conflicts before approval'],
  read_foundation_preview_artifact: [object({ path: nonEmptyStr, expectedProposalHash: sha256Str, expectedPreviewHash: sha256Str, offset: intGe0, limit: { type: 'integer', minimum: 2, maximum: 16000 } }, ['path', 'expectedProposalHash', 'expectedPreviewHash']), 'Read full planned artifact content in bounded pages, bound to exact current proposal and preview hashes. Use nextOffset until null; no writes or arbitrary file reads.'],
  get_foundation_quality: [object({ full: bool, recompute: bool, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect Foundation Quality Gates report (compact paginated projection <=32 KiB by default; pass full:true for raw full report or recompute:true to re-evaluate)'],
  read_regeneration_learning: [object({ path: nonEmptyStr, offset: intGe0 }, ['path']), 'Read a prior learning artifact from the regeneration inventory in bounded pages'],
  review_regeneration_learning: [object({
    planId: idStr,
    reviews: {
      type: 'array',
      items: object({
        path: nonEmptyStr,
        baseHash: sha256Str,
        nextHash: sha256Str,
        disposition: { type: 'string', enum: ['integrated', 'superseded', 'preserve'] },
        summary: nonEmptyStr,
        consulted: {
          type: 'array',
          items: object({ path: nonEmptyStr, hash: sha256Str }, ['path', 'hash'])
        },
        evidence: str
      }, ['path', 'baseHash', 'nextHash', 'disposition', 'summary'])
    }
  }, ['planId', 'reviews']), 'Record reconciliation of prior learning against exact artifact hashes; never authorizes installation'],
  list_learning_events: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated learning history: Academy changes, incidents, dossier reviews, checks and entity use'],
  read_previous_foundation_review: [object({ offset: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect prior archived semantic review records and current target hashes, paginated; no approval'],
  reconcile_previous_foundation_review: [object({
    expectedProposalHash: sha256Str,
    expectedArchiveHash: sha256Str,
    expectedReviewHash: sha256Str,
    reviews: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: object({
        entityId: str,
        recordHash: str,
        disposition: { type: 'string', enum: ['integrated', 'historical_only'] },
        reason: str,
        targetEntityId: str,
        targetRecordHash: str
      }, ['entityId', 'recordHash', 'disposition', 'reason'])
    }
  }, ['expectedProposalHash', 'expectedArchiveHash', 'expectedReviewHash', 'reviews']), 'Reconcile archived V4 reviews against current reviewed evidence; historical_only retains record without claiming incorporation. No approval.'],
  list_learning_archives: [object({}, []), 'List historical foundation snapshots'],
  read_learning_archive: [object({ archiveId: idStr, path: nonEmptyStr, offset: intGe0 }, ['archiveId', 'path']), 'Read an archived prior artifact or @previous-proposal in bounded pages'],
  get_regeneration_plan: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, full: bool }, []), 'Read the current isolated regeneration candidate (compact paginated by default) for semantic review without replacing it'],
  plan_foundation_regeneration: [object({ maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Inspect existing foundation entities, compare with current evidence and preview selective regeneration diff/conflicts'],
  record_entity_usage: [object({
    ...context,
    entityId: idStr,
    entityVersion: {
      oneOf: [intGe1, { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$' }],
      description: 'Positive integer (>= 1) or canonical semver string (e.g. "1.0.0").'
    },
    entityHash: nonEmptyStr,
    executionMode: { type: 'string', enum: ['skill_reference_only', 'native_subagent', 'primary_agent_role', 'service_checker_role', 'local_service_allowlisted'] },
    entityKind: { type: 'string', enum: ['skill', 'skill_only', 'specialist', 'agent', 'guardian', 'sentinel', 'primary_agent_role'] },
    summary: str
  }, ['sessionId', 'runId', 'entityId', 'entityHash']), 'Record usage of a skill or specialist definition bound to its version and hash'],
  get_architecture_map: [object({}, []), 'Consult project architecture dependency map (nodes, typed edges and investigation state)'],
  run_reconnaissance: [object({}, []), 'Group incremental architectural changes and stale dossier signals into checkpoint recommendations'],
  simulate_foundation_routing: [object({
    cases: {
      type: 'array',
      items: object({
        id: idStr,
        category: str,
        prompt: nonEmptyStr,
        expectedOwnerId: str,
        expectedEscalation: str,
        ambiguous: bool,
        ambiguousCase: bool
      }, ['prompt'], { additionalProperties: true })
    }
  }, []), 'Simulate prompt routing against proposed specialists, OwnershipScopes, triggers and Council escalation rules before approval'],
  recover_foundation_session: [object({ requestKey: str, expectedProposalHash: sha256Str, dryRunReceiptId: idStr, summary: str, dryRun: bool, invalidateApproval: bool, historicalProjectIds: strArr(), reuseHistoricalReviews: bool }, []), 'Queue an async durable Foundation recovery job (returns jobId immediately; poll get_foundation_job for phase telemetry, migrationReceipt and result without timeout)'],
  list_foundation_risks: [object({
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    report: bool,
    limit: { type: 'integer', minimum: 1, maximum: 200 },
    offset: intGe0
  }, []), 'List persistent sanitized Foundation risks and opportunities'],
  record_foundation_risk: [object({
    action: { type: 'string', enum: ['upsert', 'transition'] },
    riskId: idStr,
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    category: str,
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    ownerId: idStr,
    systemId: idStr,
    title: str,
    summary: str,
    rationale: str,
    evidenceRefs: strArr({ maxItems: 32 }),
    seedFromProposal: bool,
    expectedUpdatedAt: str
  }, []), 'Record a new open reported Foundation risk or seed known findings. Creator decisions require local authority; deterministic risks are controlled only by the Core checker.'],
  get_project_activation: [object({}, []), 'Inspect project activation and local consent status with compact resume hint (never returns secrets)'],
  request_project_consent: [object({ ttlSeconds: { type: 'integer', minimum: 60, maximum: 3600 } }, []), 'Request human local consent for the current project without self-approving or exposing tokens'],
  propose_incremental_evolution: [object({
    targetPaths: strArr({ minItems: 1, maxItems: 50 }),
    missionId: idStr,
    reason: { ...nonEmptyStr, maxLength: 1000 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 2000 },
    maxTotalReadBytes: { type: 'integer', minimum: 1024, maximum: 2097152 }
  }, ['targetPaths'], {
    examples: [{ targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'], reason: 'Resolve gap:unmapped-impact with comparative specialist options' }]
  }), 'Inspect an unmapped or new domain incrementally and propose comparative Foundation evolution options without altering materialized entities'],
  list_incremental_evolutions: [object({
    state: { type: 'string', enum: ['proposed', 'applied', 'rejected'] },
    missionId: idStr,
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0
  }, []), 'List incremental Foundation evolution proposals and their localized deltas']
};
},taskId:idStr,requestId:idStr,reason:{...nonEmptyStr,maxLength:1200}},['missionId','expectedSnapshotHash','taskId','requestId','reason']), 'Escalate exhausted task to blocking technical Council; independent branches remain eligible.'],
  plan_orchestration: [object({ missionId: idStr }, ['missionId']), 'Prepare current Core DAG and adaptive Oracle/team recommendations, without dispatch or write authorization'],
  spawn_temporary_mage: [object({temporaryId:idStr,missionId:idStr,role:idStr,paths:strArr({minItems:1,maxItems:20}),competencies:strArr({maxItems:20}),parentDefinitionId:idStr,budget:object({maxTasks:{type:'integer',minimum:1,maximum:20},maxRuns:{type:'integer',minimum:1,maximum:10},expiresAt:str},['maxTasks','maxRuns']),reason:{...nonEmptyStr,maxLength:500}},['temporaryId','missionId','paths','budget','reason']), 'Prepare a temporary scoped cooperative reference in a current durable mission. No host invocation. maxRuns counts reservation attempts, not provider usage.'],
  list_temporary_mages: [object({missionId:idStr},['missionId']), 'Read temporary mage definitions, reservation limits and preserved experiences for a mission.'],
  record_temporary_mage_experience: [object({temporaryId:idStr,runId:idStr,summary:{...nonEmptyStr,maxLength:1000},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','summary','evidenceRefs']), 'Preserve experience linked to actual scoped Core receipts; does not prove native invocation.'],
  archive_temporary_mage: [object({temporaryId:idStr,expectedRevision:intGe1,reason:{...nonEmptyStr,maxLength:500}},['temporaryId','expectedRevision','reason']), 'Archive a temporary reference after releasing cooperative reservations.'],
  propose_temporary_mage_ascension: [object({temporaryId:idStr,expectedRevision:intGe1,targetPermanentId:idStr,reason:{...nonEmptyStr,maxLength:800},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','expectedRevision','targetPermanentId','reason','evidenceRefs']), 'Prepare supervised ascension from preserved experience. No installation or native activation.'],
  open_council_request: [object({requestId:idStr,missionId:idStr,taskId:idStr,blocking:bool,tier:{type:'string',enum:['consultation','assistance','technical','supreme']},requesterId:idStr,question:{...nonEmptyStr,maxLength:1500},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','missionId','tier','requesterId','question']), 'Register a Council consultation for the current mission plan. Requester ID is declared, not native identity proof. Stable requestId required.'],
  list_council_requests: [object({missionId:idStr,limit:{type:'integer',minimum:1,maximum:100}},['missionId']), 'Read project-scoped Council requests; no authority grant or automatic dispatch'],
  submit_council_opinion: [object({requestId:idStr,expectedRevision:intGe0,authorId:idStr,sessionId:idStr,runId:idStr,recommendation:{...nonEmptyStr,maxLength:1500},divergence:{...nonEmptyStr,maxLength:1000},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','expectedRevision','authorId','recommendation']), 'Record an advisory opinion; project-agent token cannot establish independent reviewer identity. Final decision remains local-user-only.'],
  propose_engineering_tool_use: [object({
    useId: idStr,
    missionId: idStr,
    planVersion: intGe1,
    planHash: sha256Str,
    toolId: idStr,
    toolVersion: intGe1,
    packageHash: sha256Str,
    input: openObject({}, [], { description: 'Input arguments conforming to the staged tool manifest.inputSchema (inspect via read_engineering_tool).' }),
    purpose: nonEmptyStr
  }, ['useId', 'missionId', 'planVersion', 'planHash', 'toolId', 'toolVersion', 'packageHash', 'input', 'purpose']), 'Propose one bounded pure tool use; independent local-user review and execution required'],
  read_engineering_tool_use: [object({ useId: idStr }, ['useId']), 'Read exact mission tool request and receipt; no execution authority'],
  list_engineering_tool_reuse: [object({ toolId: idStr, version: intGe1, packageHash: sha256Str }, ['toolId', 'version', 'packageHash']), 'List exact-version observed use receipts; no host invocation inference'],
  read_adopted_global_summary: [object({ globalId: idStr, version: intGe1 }, ['globalId', 'version']), 'Read only an explicitly adopted, non-revoked generalized advisory summary; never raw origin or executable instructions'],
  list_engineering_tools: [object({}, []), 'List staged engineering tool versions; no execution authorization'],
  stage_engineering_tool: [object({
    expectedVersion: intGe0,
    manifest: object({
      toolId: idStr,
      title: { ...nonEmptyStr, maxLength: 120 },
      purpose: { ...nonEmptyStr, maxLength: 1000 },
      runtime: { type: 'string', enum: ['node', 'python', 'dotnet'] },
      entrypoint: { ...nonEmptyStr, maxLength: 300 },
      origin: { ...nonEmptyStr, maxLength: 500 },
      license: { ...nonEmptyStr, maxLength: 120 },
      dependencies: {
        type: 'array',
        maxItems: 23,
        items: object({ path: nonEmptyStr, sha256: sha256Str }, ['path', 'sha256'])
      },
      permissions: object({
        readPaths: strArr({ maxItems: 32 }),
        writePaths: strArr({ maxItems: 32 }),
        network: { type: 'boolean', const: false, description: 'Network must be false for staged tools.' }
      }, ['readPaths', 'writePaths', 'network']),
      risk: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
      timeoutMs: { type: 'integer', minimum: 50, maximum: 120000 },
      maxMemoryMiB: { type: 'integer', minimum: 16, maximum: 4096 },
      inputSchema: toolJsonSchemaNode,
      outputSchema: toolJsonSchemaNode,
      tests: { type: 'array', items: nonEmptyStr, minItems: 1, maxItems: 16 }
    }, ['toolId', 'title', 'purpose', 'runtime', 'entrypoint', 'origin', 'license', 'dependencies', 'permissions', 'risk', 'timeoutMs', 'maxMemoryMiB', 'inputSchema', 'outputSchema', 'tests']),
    files: {
      type: 'array',
      minItems: 1,
      maxItems: 24,
      items: object({ path: nonEmptyStr, sha256: sha256Str, content: str }, ['path', 'sha256', 'content'])
    }
  }, ['expectedVersion', 'manifest', 'files']), 'Stage immutable explicit source data for review; no execution, promotion or permissions'],
  read_engineering_tool: [object({ toolId: idStr, version: intGe1 }, ['toolId', 'version']), 'Read and verify explicit staged tool metadata; source review local user only'],
  list_research: [object({}, []), 'Read bounded Scriptorium queue and local reservation budget'],
  request_research: [object({ researchId: idStr, question: nonEmptyStr, impact: num, units: num, validUntil: nonEmptyStr }, ['researchId', 'question', 'impact', 'units', 'validUntil']), 'Queue research proposal; does not launch host or reserve resources'],
  read_research: [object({ researchId: idStr }, ['researchId']), 'Read reported research sources as unvalidated hypotheses'],
  get_creator_codex: [object({}, []), 'Read active project-local Creator Codex context; never execution permission'],
  list_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Read bounded Core criterion experience history; no promotion'],
  classify_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Review proposed learning destinations from Core receipts; no facts, promotion or execution granted'],
  capture_learning_proposal: [object({
    proposalKind: { type: 'string', enum: ['core_receipt', 'mission_experience'], description: 'Optional explicit variant discriminator ("core_receipt" or "mission_experience").' },
    sourceId: idStr,
    sourceHash: sha256Str,
    proposalId: idStr,
    missionId: idStr,
    runId: idStr,
    sessionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    epistemicStatus: { type: 'string', enum: ['fact', 'hypothesis'], description: 'Use "fact" (with evidenceRefs) or "hypothesis"; validated_learning cannot be declared by agents.' },
    title: { ...nonEmptyStr, maxLength: 300 },
    summary: { ...nonEmptyStr, maxLength: 2000 },
    attempt: { ...nonEmptyStr, maxLength: 2000 },
    errorObserved: { ...nonEmptyStr, maxLength: 2000 },
    rootCause: { ...nonEmptyStr, maxLength: 2000 },
    fixApplied: { ...nonEmptyStr, maxLength: 2000 },
    reproduction: { ...nonEmptyStr, maxLength: 2000 },
    entityIds: strArr({ maxItems: 32 }),
    evidenceRefs: strArr({ maxItems: 30 }),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, [], {
    oneOf: [
      {
        properties: { proposalKind: { type: 'string', const: 'core_receipt' }, proposalId: sha256Str },
        required: ['sourceId', 'sourceHash', 'proposalId'],
        not: { anyOf: [{ required: ['targetKind'] }, { required: ['epistemicStatus'] }, { required: ['title'] }, { required: ['summary'] }] },
        description: 'Variant A (core_receipt): curate Core learning observation by sourceId + sourceHash + 64-hex proposalId.'
      },
      {
        properties: { proposalKind: { type: 'string', const: 'mission_experience' } },
        required: ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs'],
        not: { anyOf: [{ required: ['sourceId'] }, { required: ['sourceHash'] }] },
        description: 'Variant B (mission_experience): capture structured mission experience (do not include sourceId/sourceHash).'
      }
    ],
    description: 'Persist either a Core-receipt curation (sourceId, sourceHash, proposalId) OR a structured mission experience (targetKind, epistemicStatus, title, summary, evidenceRefs).'
  }), 'Persist a Core-derived or structured mission experience learning proposal for independent Academy review; never auto-promotes.'],
  list_learning_curation: [object({
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0,
    missionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    state: { type: 'string', enum: ['awaiting_review', 'accepted_for_staging', 'candidate_linked', 'tool_linked', 'rejected', 'deferred'] }
  }, []), 'List persisted learning proposals and review states (optionally filtered by missionId/targetKind/state), not active instructions.'],
  get_entity_genealogy: [object({}, []), 'Read exact archived entity-version ancestry graph; no inferred competency or activation.'],
  list_entity_history: [object({}, []), 'List explicitly archived entity versions and declared ancestry; no activation'],
  read_entity_version: [object({ entityId: idStr, version: intGe1 }, ['entityId', 'version']), 'Read hash-bound historical version metadata; no source or inherited competence'],
  inspect_unity_assets: [object({ maxFiles: intGe1, maxBytes: intGe1 }, []), 'Bounded static Unity scene/prefab script-reference inspection; no Editor verification'],
  analyze_impact: [object({ paths: strArr({ minItems: 1 }), missionId: idStr }, ['paths']), 'Oracle: bounded observed change impact, uncertainty and specialist relevance; no write authorization'],
  build_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths']), 'Tear Arcano: selected evidence, mission-scoped competencies, dossiers and progressive continuation within byte budget'],
  verify_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    expectedPackHash: sha256Str,
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths', 'expectedPackHash']), 'Recompute bounded context and reject stale pack hashes; not execution permission'],
  list_missions: [object({ cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }), 'List durable project missions, independent of chat runs'],
  create_mission: [object({
    objective: { ...nonEmptyStr, maxLength: 2000 },
    scope: missionScopeSchema,
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['objective', 'scope', 'idempotencyKey'], {
    examples: [{ objective: 'Implement Pixel Art Studio', scope: { included: ['Assets/Tools'], excluded: [] }, idempotencyKey: 'create-m1' }]
  }), 'Create durable mission; server observes Git baseline; not permission to edit'],
  read_mission: [object({ missionId: idStr }, ['missionId']), 'Read persistent mission and immutable current plan'],
  request_domain_decision_intent: [object({operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile']},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},['operationKind','targetId','targetRevision','reason','idempotencyKey']), 'Prepare a Guild ascension or Council decision; never confirms or grants execution. Core validates the exact operation payload.'],
  request_task_authority_intent: [object({missionId:idStr,taskId:idStr,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','taskId','reason','idempotencyKey']), 'Request a human decision on a current task. Never grants authority, executes a task or confirms a decision.'],
  get_arcane_desk: [object({cursor:idStr,query:{type:'string',maxLength:160}},[]), 'Read bounded project-scoped Desk, attention and search projection. No privileged effect.'],
  get_current_task_intent: [object({missionId:idStr,taskId:idStr},['missionId','taskId']), 'Read latest task intent for current plan; never returns a confirmation nonce.'],
  get_human_intent: [object({intentId:idStr},['intentId']), 'Read the project-scoped intent and its canonical receipt if decided. No human approval capability.'],
  resume_mission: [object({ missionId: idStr }, ['missionId']), 'Read mission, explicit bindings, diagnostics, current baseline and change warning; no implicit rebind'],
  revise_mission_plan: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    expectedVersion: { ...intGe0, description: 'Expected current_plan_version (0 when no plan has been registered yet).' },
    plan: v2MissionPlanSchema,
    reason: { ...nonEmptyStr, maxLength: 500 },
    failedDelegationId: idStr,
    retrospective: { ...bool, description: 'Set true ONLY when recovering an existing mission that has planVersion: null; preserves absence of historical pre-registration.' },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'expectedVersion', 'plan', 'reason', 'idempotencyKey'], {
    examples: [{
      missionId: 'mission-123',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-v1',
      plan: { tasks: [{ id: 'task-1', title: 'Implement feature', weight: 1, dependsOn: [], criteria: [{ id: 'crit-1', description: 'Manual review', type: 'human' }] }] }
    }]
  }), 'Register immutable weighted DAG and criteria; existing criteria cannot be dropped or changed'],
  record_mission_strategy: [object({ missionId: idStr, expectedRevision: intGe0, expectedStrategyHash: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'Current strategyHash from resume_mission/list_mission_strategy; omit or pass null ONLY when no strategy has been recorded yet for this mission.' }, reason: { ...nonEmptyStr, maxLength: 500 }, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'reason', 'idempotencyKey']), 'Journal a current orchestration preview; no dispatch or write authorization'],
  list_mission_strategy: [object({ missionId: idStr, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, ['missionId']), 'Read bounded strategy and replan timeline'],
  bind_mission_session: [object({ missionId: idStr, expectedRevision: intGe0, sessionId: idStr, runId: idStr, replacePrimary: bool, expectedPrimaryVersion: intGe1, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'sessionId', 'idempotencyKey']), 'Explicitly bind session and optionally run; no host-observation inference'],
  branch_mission: [object({ missionId: idStr, objective: { ...nonEmptyStr, maxLength: 2000 }, scope: missionScopeSchema, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'objective', 'scope', 'idempotencyKey']), 'Create child mission with independent scope; not a Git worktree'],
  transition_mission: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    targetState: {
      type: 'string',
      enum: ['preparing', 'planned', 'executing', 'review', 'implemented', 'awaiting_creator', 'blocked', 'suspended', 'validated', 'archived'],
      description: 'Target lifecycle state. Note: "validated" cannot be declared by agents; "archived" requires local_user.'
    },
    reason: { ...nonEmptyStr, maxLength: 500 },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'targetState', 'reason', 'idempotencyKey']), 'Declare mission state; validated is not a client transition'],
  check_mission_criterion: [object({ missionId: idStr, expectedRevision: intGe0, planVersion: intGe1, taskId: idStr, criterionId: idStr, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'planVersion', 'taskId', 'criterionId', 'idempotencyKey']), 'Run exact-file SHA-256 criterion; not general technical validation or promotion'],
  list_mission_results: [object({ missionId: idStr }, ['missionId']), 'Read criterion history tied to immutable plan versions'],
  get_companion_capabilities: [object({}), 'Observe Core protocol/features; host discovery still requires real proof'],
  open_mission_question: [object({
    question: object({
      missionId: idStr,
      planVersion: intGe1,
      taskId: { type: ['string', 'null'], description: 'Required task ID when blocking is true.' },
      context: { ...nonEmptyStr, maxLength: 2000 },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 6,
        items: object({
          id: idStr,
          label: { ...nonEmptyStr, maxLength: 200 },
          impact: { ...nonEmptyStr, maxLength: 600 }
        }, ['id', 'label', 'impact'])
      },
      recommendation: { ...idStr, description: 'Must match one of options[].id.' },
      blocking: bool,
      expiresAt: { type: ['string', 'null'], maxLength: 40, description: 'Optional future ISO-8601 timestamp or null.' }
    }, ['missionId', 'planVersion', 'context', 'options', 'recommendation', 'blocking']),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['question', 'idempotencyKey'], {
    examples: [{
      idempotencyKey: 'q-1',
      question: {
        missionId: 'mission-123',
        planVersion: 1,
        taskId: 'task-1',
        context: 'Choose storage format',
        options: [{ id: 'opt-a', label: 'ScriptableObject', impact: 'Native Unity asset' }, { id: 'opt-b', label: 'JSON', impact: 'Plain text file' }],
        recommendation: 'opt-a',
        blocking: true
      }
    }]
  }), 'Open version-bound creator consultation, not an approval'],
  list_mission_answers: [object({ missionId: idStr, cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['missionId']), 'Read version-bound mission questions and answers; stale responses must not be used'],
  acknowledge_mission_answer: [object({ questionId: idStr, answerId: idStr, sessionId: idStr, planVersion: intGe1, expectedRevision: intGe0, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['questionId', 'answerId', 'sessionId', 'planVersion', 'expectedRevision', 'idempotencyKey']), 'Acknowledge a user answer from an explicitly bound session'],
  inspect_workspace: [object({ paths: strArr({ minItems: 1 }), idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['paths', 'idempotencyKey']), 'Queue bounded read-only file hash inspection; not a checkpoint validation'],
  get_operation: [object({ operationId: idStr }, ['operationId']), 'Read a durable operation in this project'],
  cancel_operation: [object({ operationId: idStr, expectedRevision: intGe0 }, ['operationId', 'expectedRevision']), 'Cancel pending operation or fence a running read-only result'],
  start_run: [object({ ...context, title: nonEmptyStr }, ['sessionId', 'runId', 'agentDefinitionId']), 'Start declared execution'],
  finish_run: [object({
    ...context,
    status: { type: 'string', enum: ['finished', 'failed'], description: 'Terminal status of the declared run ("finished" or "failed").' },
    summary: nonEmptyStr
  }, ['sessionId', 'runId', 'status'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'Completed implementation' }]
  }), 'End declared execution; not independently verified'],
  get_mission: [object({}), 'Project mission projection'],
  register_plan: [object({ ...context, plan: v1RunPlanSchema }, ['sessionId', 'runId', 'plan'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } }]
  }), 'Register versioned weighted V1 run plan (distinct from V2 revise_mission_plan)'],
  report_checkpoint: [object({
    ...context,
    checkpoint: object({
      milestoneId: idStr,
      planVersion: intGe1,
      status: { type: 'string', enum: ['completed', 'reopened'] }
    }, ['milestoneId', 'planVersion', 'status']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['sessionId', 'runId', 'taskId', 'checkpoint'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', taskId: 'task-1', checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' }, evidenceRefs: ['test-run-1'] }]
  }), 'Report checkpoint; not independent validation'],
  report_incident: [object({
    ...context,
    incident: object({
      id: idStr,
      status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'], description: 'New incidents must begin as "reported".' },
      title: str,
      summary: str,
      dossier: str,
      evidence: strArr({ description: 'Required when status is cause_confirmed or later.' }),
      causeHypothesis: str,
      causeConfirmed: str,
      fix: str,
      test: str,
      prevention: str,
      linkedDecrees: strArr(),
      linkedCheckers: strArr(),
      occurrence: object({
        occurrenceId: idStr,
        fingerprint: str,
        steps: str,
        expected: str,
        observed: str,
        environment: str,
        revision: str
      }, [], { additionalProperties: true })
    }, ['id', 'status'], { additionalProperties: true })
  }, ['incident']), 'Record versioned incident with evidence'],
  propose_candidate: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      alternatives: {
        oneOf: [nonEmptyStr, { type: 'array', items: nonEmptyStr, minItems: 1 }],
        description: 'Evaluated alternatives before proposing a new candidate (non-empty string or array of strings).'
      },
      version: intGe1,
      packageHash: str,
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree', 'grimoire', 'specialist'] },
      missionId: idStr,
      experienceProposalId: str
    }, ['candidateId', 'title', 'reason', 'alternatives'], { additionalProperties: true })
  }, ['candidate', 'agentDefinitionId'], {
    examples: [{
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: { candidateId: 'artifice-pixel-art', title: 'Pixel Art Specialist', reason: 'Dedicated Runtime/Editor split', alternatives: 'Expand artifice-editor-visual-tooling' }
    }]
  }), 'Propose candidate, not activation'],
  prepare_candidate: [object({
    ...context,
    spec: object({
      candidateId: idStr,
      role: { type: 'string', enum: ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree'] },
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree'] },
      title: nonEmptyStr,
      description: str,
      objective: str,
      reason: str,
      scope: { type: 'string', enum: ['project', 'general'] },
      paths: strArr(),
      competencies: strArr(),
      triggers: strArr(),
      whenToUse: strArr(),
      whenNotToUse: strArr(),
      exclusions: strArr(),
      systems: strArr(),
      keySymbols: strArr(),
      preconditions: strArr(),
      procedure: strArr(),
      contractsToPreserve: strArr(),
      requiredVerifications: strArr(),
      mandatoryCheckers: strArr(),
      acceptanceCriteria: strArr(),
      acceptance: { oneOf: [str, strArr()] },
      architecturalContext: strArr(),
      extensionStrategy: strArr(),
      knownPitfalls: strArr(),
      limitationsAndEscalation: strArr(),
      concreteScenarios: { type: 'array', items: { oneOf: [str, openObject({ situation: str, validAction: str, invalidAction: str })] } },
      evidenceIds: strArr(),
      rollbackPlan: str,
      dossier: str,
      responsibilities: strArr(),
      dependencies: strArr(),
      risks: strArr()
    }, ['candidateId', 'role'], { additionalProperties: true })
  }, ['spec']), 'Prepare deterministic candidate package in local staging'],
  get_candidate_diff: [object({ candidateId: idStr, version: intGe1 }, ['candidateId']), 'Preview staged candidate manifest and diff'],
  record_review: [object({
    ...context,
    review: object({
      candidateId: idStr,
      version: intGe1,
      packageHash: str,
      expectedCandidateRevision: intGe1,
      decision: { type: 'string', enum: ['recommend_approve', 'recommend_reject'] },
      reason: nonEmptyStr
    }, ['candidateId', 'decision', 'reason']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['review', 'agentDefinitionId', 'evidenceRefs']), 'Record review declaration (reviewer differs from proposer); not native independence proof. Successors require exact revision, version and package hash.'],
  record_candidate_trial: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      summary: str,
      suiteId: idStr
    }, ['candidateId'], { additionalProperties: true }),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Record candidate trial'],
  record_candidate_install: [object({
    ...context,
    candidate: object({ candidateId: idStr, version: intGe1, packageHash: str }, ['candidateId']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Local-user-only declaration: agents cannot claim installation; use local Academy install (/api/academy/install).'],
  record_decree: [object({
    ...context,
    decree: object({
      id: idStr,
      version: intGe1,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      status: { type: 'string', enum: ['draft', 'review', 'active', 'superseded', 'retired'], description: 'Agents may declare "draft" or "review"; active/superseded/retired require local user evidence.' }
    }, ['id', 'version', 'title', 'reason', 'status'])
  }, ['decree']), 'Propose versioned decree draft or review'],
  list_answers: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'Poll user answers at checkpoint; does not resume executor'],
  acknowledge_answer: [object({
    ...context,
    question: object({
      questionId: idStr,
      answerEventId: idStr
    }, ['questionId', 'answerEventId'])
  }, ['sessionId', 'runId', 'question']), 'Acknowledge one specific delivered answer'],
  list_open_questions: [object({}), 'List pending decisions'],
  list_pending_by_run: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'List pending questions and help requests scoped to a specific run'],
  open_question: [object({
    ...context,
    question: object({
      questionId: idStr,
      context: nonEmptyStr,
      planVersion: intGe1,
      blocking: bool,
      options: { type: 'array', items: { oneOf: [str, openObject({ id: idStr, label: str, impact: str })] } },
      recommendation: str,
      author: str,
      attempts: intGe0,
      impact: str,
      paths: strArr(),
      deadline: str
    }, ['questionId', 'context', 'planVersion'])
  }, ['question', 'sessionId', 'runId']), 'Register question without waiting'],
  list_help_requests: [object({ state: { type: 'string', enum: ['open', 'opinions_recorded', 'resolved', 'rejected'] } }, []), 'List help requests and council opinions'],
  request_help: [object({
    ...context,
    help: object({
      helpId: idStr,
      problem: nonEmptyStr,
      requestType: { type: 'string', enum: ['opinion', 'review', 'implementation'] },
      context: str,
      tried: str,
      suggestedSpecialist: idStr,
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      missionId: idStr
    }, ['helpId', 'problem'])
  }, ['help', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'artifice-ui', help: { helpId: 'help-1', problem: 'Clarify contract ownership', requestType: 'opinion' } }]
  }), 'Open structured help request (read-only opinion by default; never spawns new agents)'],
  record_opinion: [object({
    ...context,
    opinion: object({
      helpId: idStr,
      recommendation: nonEmptyStr,
      author: idStr,
      divergence: str,
      alternatives: { oneOf: [str, strArr()] },
      provenanceKind: { type: 'string', enum: ['skill_consultation', 'knowledge_retrieval', 'simulated_by_primary_agent', 'distinct_agent_opinion', 'real_delegation', 'verified_execution'] },
      missionId: idStr
    }, ['helpId', 'recommendation']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['opinion', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guardiao-contratos', opinion: { helpId: 'help-1', recommendation: 'Keep boundary explicit', divergence: 'Avoid shared mutable state' }, evidenceRefs: ['docs/dossier.md'] }]
  }), 'Record specialist opinion or divergence in council'],
  record_resolution: [object({
    ...context,
    agentDefinitionId: {
      ...idStr,
      description: 'Must be an authorized coordinator ("guild.archmage" or "abelha-rainha") when declared by an agent.'
    },
    resolution: object({
      helpId: idStr,
      decision: nonEmptyStr,
      reason: nonEmptyStr,
      author: idStr,
      missionId: idStr
    }, ['helpId', 'decision', 'reason']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['resolution', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', resolution: { helpId: 'help-1', decision: 'accept_recommendation', reason: 'Preserves boundary contract' }, evidenceRefs: ['help-1'] }]
  }), 'Record coordinator council resolution with author and reason (requires agentDefinitionId: "guild.archmage" or "abelha-rainha")'],
  buscar_conhecimento: [object({ query: str, limit: { type: 'integer', minimum: 1, maximum: 100 }, types: strArr(), paths: strArr(), system: str, status: str, scope: str, includeRetired: bool }, ['query']), 'Search bounded local knowledge'],
  ler_conhecimento: [object({ id: str, version: str, section: str, maxBytes: { type: 'integer', minimum: 128, maximum: 131072 } }, ['id']), 'Read bounded knowledge by ID and optional section'],
  get_system_context: [object({ system: str, paths: strArr(), maxBytes: { type: 'integer', minimum: 128, maximum: 131072 }, includeIncidents: bool }, []), 'Return minimal curated context for a system within byte budget'],
  search_incidents: [object({
    query: str,
    status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'] },
    dossier: str
  }, []), 'Search recorded incidents separating proven fixes from hypotheses'],
  listar_resumos_desatualizados: [object({ base: str }), 'Compare changed paths to dossiers'],
  registrar_revisao_sistema: [object({ ...context, id: idStr, evidenceRefs: strArr({ minItems: 1, maxItems: 30 }) }, ['id', 'agentDefinitionId', 'evidenceRefs']), 'Record dossier review and actual Git baseline without overwriting original dossier'],
  sugerir_verificadores: [object({
    paths: strArr(),
    detailed: bool,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    closing: bool
  }, ['paths']), 'Suggest checks by affected paths with valid recommendedScope and constraints'],
  executar_verificador: [object({
    ...context,
    id: { ...idStr, description: 'Canonical checker ID or alias (e.g. "unity-duplicate-guid", "knowledge-integrity").' },
    scope: strArr({ description: 'Optional project-relative scope paths within the checker allowedRoots (use recommendedScope from sugerir_verificadores).' }),
    timeoutMs: { type: 'integer', minimum: 500, maximum: 180000 },
    batchMethod: str,
    testFilter: str,
    testMode: { type: 'string', enum: ['EditMode', 'PlayMode', 'All'] },
    bindCheckpoint: object({
      sessionId: idStr,
      runId: idStr,
      taskId: idStr,
      planVersion: intGe1,
      milestoneId: idStr,
      expectedFingerprint: str,
      expectedCheckerId: idStr,
      expectedCheckerVersion: intGe1,
      expectedScope: strArr()
    }, ['sessionId', 'runId', 'taskId', 'planVersion', 'milestoneId'])
  }, ['id']), 'Run allowlisted read-only checker via authenticated local service'],
  record_delegation: [object({
    ...context,
    delegation: object({
      reason: nonEmptyStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      paths: strArr({ minItems: 1 }),
      depth: { type: 'integer', const: 1 },
      corrections: { type: 'integer', minimum: 0, maximum: 2 },
      specialistId: idStr
    }, ['reason', 'goal', 'acceptance', 'paths'], { additionalProperties: true })
  }, ['delegation']), 'Record delegation contract, not execution'],
  suggest_specialist: [object({
    paths: strArr(),
    system: str,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    competencies: strArr(),
    estimatedSize: { type: 'string', enum: ['small', 'medium', 'large'] }
  }, []), 'Suggest specialist deterministically with reasons and minimal context'],
  list_delegations: [object({
    state: { type: 'string', enum: ['planned', 'queued', 'reserved', 'running_declared', 'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'] },
    missionId: idStr
  }, []), 'List active and historical cooperative task delegations'],
  reserve_task: [object({
    contract: object({
      taskId: idStr,
      specialistId: idStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      delegationId: idStr,
      missionId: idStr,
      planVersion: intGe1,
      paths: strArr(),
      readScope: strArr(),
      writeScope: strArr(),
      depth: { type: 'integer', const: 1 },
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      prerequisites: strArr(),
      contextRefs: strArr(),
      deliverables: strArr(),
      parentRunId: idStr
    }, ['taskId', 'specialistId', 'goal', 'acceptance'])
  }, ['contract']), 'Reserve cooperative task lease enforcing worker and write-scope limits'],
  prepare_delegation_handoff: [object({
    missionId:idStr,delegationId:idStr,leaseId:idStr,fencingEpoch:intGe1,expectedRevision:intGe1,expectedMissionRevision:intGe0,expectedPlanHash:sha256Str,sessionId:idStr,runId:idStr
  },['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']), 'Prepare a durable read-only cooperative handoff from the current reservation and explicit mission/session/run binding; never launches an agent or grants write access'],
  renew_task_lease: [object({ delegationId: idStr, leaseId: idStr, fencingEpoch: intGe1, expectedRevision: intGe1 }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Renew an active cooperative task lease'],
  release_task: [object({
    delegationId: idStr,
    leaseId: idStr,
    fencingEpoch: intGe1,
    expectedRevision: intGe1,
    state: { type: 'string', enum: ['review', 'failed', 'cancelled'] },
    reason: str
  }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Release cooperative task lease'],
  record_task_result: [object({
    delegationId: idStr,
    result: object({
      state: { type: 'string', enum: ['running_declared', 'waiting', 'review', 'failed', 'cancelled'] },
      leaseId: idStr,
      fencingEpoch: intGe1,
      expectedRevision: intGe1,
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      evidenceRefs: strArr({ maxItems: 30 }),
      summary: str
    }, ['state', 'leaseId', 'fencingEpoch', 'expectedRevision'], { additionalProperties: true })
  }, ['delegationId', 'result']), 'Record a task result claim with leaseId, fencingEpoch and expectedRevision; validated is not a reportable state'],
  get_metrics: [object({ optIn: bool }, []), 'Read aggregated mechanical project metrics; unobserved values and tokens marked unavailable (null)'],
  record_outcome: [object({ runId: idStr, taskId: idStr, knowledgeId: idStr, checkerExecutionId: idStr, useful: bool, falsePositive: bool, note: str, hostTokens: { type: 'number', minimum: 0 } }, []), 'Record declared utility or false-positive outcome without storing prompts'],
  discover_project: [object({
    inventoryOnly: bool,
    rootScopes,
    focusPaths: strArr(),
    stage: { type: 'string', enum: ['overview', 'systems', 'docs', 'agents', 'dependencies', 'evidence', 'git', 'risks', 'full'] },
    page: intGe1,
    pageSize: { type: 'integer', minimum: 1, maximum: 50 },
    maxFiles: intGe1,
    maxBytesPerFile: intGe1,
    maxTotalReadBytes: intGe1,
    useCache: bool
  }, []), 'Start with inventoryOnly:true for metadata-only root/child summaries; then declare rootScopes with rationale and existing evidence paths, optional systemName for authored roots, and focusPaths. Query stages with pagination.'],
  begin_foundation_guidance: [object({
    refresh: bool,
    expectedGuidanceHash: str,
    requireGuildPlan: { ...bool, description: 'Require evidenced pre-composition guild planning' },
    requireQualityRubric: { ...bool, description: 'For a new V5 guided Foundation, require the operational entity rubric as an additional deterministic approval gate. Does not certify intellectual quality.' }
  }), 'Start or resume durable metadata inventory, no source reads. Refresh only with current guidance hash.'],
  get_foundation_guidance: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, maxBytes: intGe1, full: bool }, []), 'Read the durable inventory and scope planning stage, ID and hash (compact paginated by default).'],
  submit_foundation_guidance: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    inventoryHash: sha256Str,
    rootScopes,
    focusPaths: { type: 'array', items: str, maxItems: 32 },
    maxTotalReadBytes: { type: 'integer', minimum: 128, maximum: 2097152 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
    summary: str,
    preserveInvestigation: { ...bool, description: 'For uncomposed guidance, verify and retain the cumulative ledger and its budgets while revising named scopes.' }
  }, ['guidanceId', 'expectedGuidanceHash', 'inventoryHash', 'rootScopes', 'focusPaths', 'summary']), 'Persist Archmage scope classifications with existing evidence files, exact inventory hash and bounded budget. Inspect inventory subdomainLeads and use nested named scopes where justified. To refine an existing uncomposed plan without discarding its investigation, set preserveInvestigation:true; prepare a new guild plan afterward.'],
  advance_foundation_investigation: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Persist another bounded investigation round of previously unsampled project sources, using current guidance CAS. Up to eight rounds / 16 MiB; no source text stored. Review gaps before planning guild.'],
  prepare_foundation_guild_plan: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Investigate the persisted scope and store an evidence-bound system summary for explicit V4 guild planning; does not compose.'],
  submit_foundation_guild_plan: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    discoveryDigest: sha256Str,
    validateOnly: { ...bool, description: 'Validate complete ownership and evidence without persisting the plan or changing the guidance hash.' },
    groups: {
      type: 'array',
      maxItems: 64,
      items: object({
        id: { ...str, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$', description: 'New group must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$; for reuseExisting:true use the exact existingCandidates ID. IDs must be unique; narrative IDs are forbidden.' },
        name: { ...str, minLength: 1, maxLength: 100 },
        systemIds: { type: 'array', items: str, minItems: 1, uniqueItems: true },
        justification: { ...str, minLength: 1, maxLength: 2000 },
        evidenceRefs: { type: 'array', items: str, minItems: 1, description: 'Observed source paths within the group, at least one per system.' },
        reuseExisting: bool
      }, ['id', 'name', 'systemIds', 'justification', 'evidenceRefs'])
    }
  }, ['guidanceId', 'expectedGuidanceHash', 'discoveryDigest', 'groups']), 'Assign every significant system to exactly one coherent artifice group, citing observed source paths for each system. New IDs MUST match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (e.g. artifice-combat). To preserve a listed existingCandidates owner, use its exact id and reuseExisting:true within its existing declared paths. No permission or materialization granted.'],
  propose_foundation: [object({ guidanceId: idStr, guidanceHash: sha256Str, rootScopes, focusPaths: strArr(), force: bool, maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Start or resume Foundation with the reviewed rootScopes and focusPaths from discovery; no gameplay changes. For an existing unmaterialized session, force:true regenerates only if no accepted revisions.'],
  queue_foundation_revision: [object({ requestKey: nonEmptyStr, revision: revisionSchema }, ['requestKey', 'revision']), 'Queue a durable revision or dry run; returns jobId immediately. Poll get_foundation_revision_job, includeResult only when complete. Same requestKey is idempotent; never blind-retry after timeout.'],
  get_foundation_revision_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Read job progress, timings, durable receipt or error. includeResult:true returns the full revision result.'],
  cancel_foundation_revision_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued (not running) revision in this project.'],
  revise_foundation_proposal: [revisionSchema, 'Validate or apply a transactional semantic revision. Set dryRun:true for a non-persistent preview. Canonical semantic review fields: summary, scenarios, evidenceRefs, gaps; status reviewed or limited. Invalid operations reject the entire batch.'],
  get_foundation_status: [object({ full: bool }, []), 'Inspect compact Foundation Ritual summary (<=32 KiB by default), counts, gaps, hashes and pagination cursors.'],
  get_foundation_section: [object({
    section: { type: 'string', enum: ['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings'] },
    cursor: { type: ['string', 'number'] },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 },
    versionHash: str
  }, ['section']), 'Read origin-paginated Foundation section items bounded by count and bytes, bound to versionHash.'],
  get_foundation_entity_detail: [object({ entityId: str, entityKind: { type: 'string', enum: ['specialist', 'skill', 'dossier', 'contract', 'review', 'artifact'] }, maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 } }, ['entityId']), 'Read bounded detail for a single Foundation entity by ID without fetching full session payload.'],
  get_foundation_diff: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated Foundation revision history summary.'],
  queue_foundation_job: [object({
    jobKind: { type: 'string', enum: ['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery'] },
    requestKey: nonEmptyStr,
    payload: openObject({
      guidanceId: idStr,
      guidanceHash: sha256Str,
      expectedGuidanceHash: sha256Str,
      expectedProposalHash: sha256Str,
      dryRun: bool,
      forceRecompute: bool,
      selection: openObject({}, []),
      summary: str,
      allowMaterialized: bool,
      invalidateApproval: bool,
      historicalProjectIds: strArr(),
      reuseHistoricalReviews: bool,
      maxFiles: intGe1,
      maxTotalReadBytes: intGe1
    }, [], { description: 'Job-kind-specific parameters (e.g. guidanceId/expectedGuidanceHash for investigation/composition, revision fields for revision, summary/reuseHistoricalReviews for recovery).' }),
    dryRun: bool,
    expectedProposalHash: sha256Str,
    expectedGuidanceHash: sha256Str,
    dryRunReceiptId: idStr
  }, ['jobKind', 'requestKey', 'payload']), 'Enqueue a durable Foundation worker job with fast-fail validation and requestKey idempotency.'],
  get_foundation_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Inspect durable Foundation job phase, progress, receipt or error.'],
  cancel_foundation_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued Foundation job (refuses safely during atomic commit phase).'],
  get_foundation_telemetry: [object({ limit: { type: 'integer', minimum: 1, maximum: 500 } }, []), 'Read non-sensitive Foundation latency, byte, and cache hit/miss telemetry.'],
  get_arcane_world_layout: [object({}, []), 'Read persisted Arcane Library geometry for the authorized project. No generation, writes, or inferred live activity.'],
  get_foundation_preview: [object({}, []), 'Preview exact planned writes, base hashes and customization conflicts before approval'],
  read_foundation_preview_artifact: [object({ path: nonEmptyStr, expectedProposalHash: sha256Str, expectedPreviewHash: sha256Str, offset: intGe0, limit: { type: 'integer', minimum: 2, maximum: 16000 } }, ['path', 'expectedProposalHash', 'expectedPreviewHash']), 'Read full planned artifact content in bounded pages, bound to exact current proposal and preview hashes. Use nextOffset until null; no writes or arbitrary file reads.'],
  get_foundation_quality: [object({ full: bool, recompute: bool, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect Foundation Quality Gates report (compact paginated projection <=32 KiB by default; pass full:true for raw full report or recompute:true to re-evaluate)'],
  read_regeneration_learning: [object({ path: nonEmptyStr, offset: intGe0 }, ['path']), 'Read a prior learning artifact from the regeneration inventory in bounded pages'],
  review_regeneration_learning: [object({
    planId: idStr,
    reviews: {
      type: 'array',
      items: object({
        path: nonEmptyStr,
        baseHash: sha256Str,
        nextHash: sha256Str,
        disposition: { type: 'string', enum: ['integrated', 'superseded', 'preserve'] },
        summary: nonEmptyStr,
        consulted: {
          type: 'array',
          items: object({ path: nonEmptyStr, hash: sha256Str }, ['path', 'hash'])
        },
        evidence: str
      }, ['path', 'baseHash', 'nextHash', 'disposition', 'summary'])
    }
  }, ['planId', 'reviews']), 'Record reconciliation of prior learning against exact artifact hashes; never authorizes installation'],
  list_learning_events: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated learning history: Academy changes, incidents, dossier reviews, checks and entity use'],
  read_previous_foundation_review: [object({ offset: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect prior archived semantic review records and current target hashes, paginated; no approval'],
  reconcile_previous_foundation_review: [object({
    expectedProposalHash: sha256Str,
    expectedArchiveHash: sha256Str,
    expectedReviewHash: sha256Str,
    reviews: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: object({
        entityId: str,
        recordHash: str,
        disposition: { type: 'string', enum: ['integrated', 'historical_only'] },
        reason: str,
        targetEntityId: str,
        targetRecordHash: str
      }, ['entityId', 'recordHash', 'disposition', 'reason'])
    }
  }, ['expectedProposalHash', 'expectedArchiveHash', 'expectedReviewHash', 'reviews']), 'Reconcile archived V4 reviews against current reviewed evidence; historical_only retains record without claiming incorporation. No approval.'],
  list_learning_archives: [object({}, []), 'List historical foundation snapshots'],
  read_learning_archive: [object({ archiveId: idStr, path: nonEmptyStr, offset: intGe0 }, ['archiveId', 'path']), 'Read an archived prior artifact or @previous-proposal in bounded pages'],
  get_regeneration_plan: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, full: bool }, []), 'Read the current isolated regeneration candidate (compact paginated by default) for semantic review without replacing it'],
  plan_foundation_regeneration: [object({ maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Inspect existing foundation entities, compare with current evidence and preview selective regeneration diff/conflicts'],
  record_entity_usage: [object({
    ...context,
    entityId: idStr,
    entityVersion: {
      oneOf: [intGe1, { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$' }],
      description: 'Positive integer (>= 1) or canonical semver string (e.g. "1.0.0").'
    },
    entityHash: nonEmptyStr,
    executionMode: { type: 'string', enum: ['skill_reference_only', 'native_subagent', 'primary_agent_role', 'service_checker_role', 'local_service_allowlisted'] },
    entityKind: { type: 'string', enum: ['skill', 'skill_only', 'specialist', 'agent', 'guardian', 'sentinel', 'primary_agent_role'] },
    summary: str
  }, ['sessionId', 'runId', 'entityId', 'entityHash']), 'Record usage of a skill or specialist definition bound to its version and hash'],
  get_architecture_map: [object({}, []), 'Consult project architecture dependency map (nodes, typed edges and investigation state)'],
  run_reconnaissance: [object({}, []), 'Group incremental architectural changes and stale dossier signals into checkpoint recommendations'],
  simulate_foundation_routing: [object({
    cases: {
      type: 'array',
      items: object({
        id: idStr,
        category: str,
        prompt: nonEmptyStr,
        expectedOwnerId: str,
        expectedEscalation: str,
        ambiguous: bool,
        ambiguousCase: bool
      }, ['prompt'], { additionalProperties: true })
    }
  }, []), 'Simulate prompt routing against proposed specialists, OwnershipScopes, triggers and Council escalation rules before approval'],
  recover_foundation_session: [object({ requestKey: str, expectedProposalHash: sha256Str, dryRunReceiptId: idStr, summary: str, dryRun: bool, invalidateApproval: bool, historicalProjectIds: strArr(), reuseHistoricalReviews: bool }, []), 'Queue an async durable Foundation recovery job (returns jobId immediately; poll get_foundation_job for phase telemetry, migrationReceipt and result without timeout)'],
  list_foundation_risks: [object({
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    report: bool,
    limit: { type: 'integer', minimum: 1, maximum: 200 },
    offset: intGe0
  }, []), 'List persistent sanitized Foundation risks and opportunities'],
  record_foundation_risk: [object({
    action: { type: 'string', enum: ['upsert', 'transition'] },
    riskId: idStr,
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    category: str,
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    ownerId: idStr,
    systemId: idStr,
    title: str,
    summary: str,
    rationale: str,
    evidenceRefs: strArr({ maxItems: 32 }),
    seedFromProposal: bool,
    expectedUpdatedAt: str
  }, []), 'Record a new open reported Foundation risk or seed known findings. Creator decisions require local authority; deterministic risks are controlled only by the Core checker.'],
  get_project_activation: [object({}, []), 'Inspect project activation and local consent status with compact resume hint (never returns secrets)'],
  request_project_consent: [object({ ttlSeconds: { type: 'integer', minimum: 60, maximum: 3600 } }, []), 'Request human local consent for the current project without self-approving or exposing tokens'],
  propose_incremental_evolution: [object({
    targetPaths: strArr({ minItems: 1, maxItems: 50 }),
    missionId: idStr,
    reason: { ...nonEmptyStr, maxLength: 1000 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 2000 },
    maxTotalReadBytes: { type: 'integer', minimum: 1024, maximum: 2097152 }
  }, ['targetPaths'], {
    examples: [{ targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'], reason: 'Resolve gap:unmapped-impact with comparative specialist options' }]
  }), 'Inspect an unmapped or new domain incrementally and propose comparative Foundation evolution options without altering materialized entities'],
  list_incremental_evolutions: [object({
    state: { type: 'string', enum: ['proposed', 'applied', 'rejected'] },
    missionId: idStr,
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0
  }, []), 'List incremental Foundation evolution proposals and their localized deltas']
};
},content:{type:['string','null'],maxLength:32768}},['path','expectedBaseHash','content'])}},['missionId','delegationId','expectedLeaseRevision','reason','idempotencyKey','files']), 'Stage exact bounded UTF-8 contribution on a live managed lease; request local expedition.contribution intent to apply to isolated Git worktree. No direct source write.'],
  preview_expedition_integration: [object({missionId:idStr},['missionId']), 'Prepare a current integration preview from verified scoped contribution manifests only; local approval required and no source merge.'],
  get_expedition: [object({missionId:idStr},['missionId']), 'Read current durable DAG waves, ready tasks, ownership, blockers and receipts; never infers host execution.'],
  advance_expedition: [object({missionId:idStr,expectedSnapshotHash:{...str,pattern:'^[a-f0-9]{64}object({ missionId: idStr }, ['missionId']), 'Prepare current Core DAG and adaptive Oracle/team recommendations, without dispatch or write authorization'],
  spawn_temporary_mage: [object({temporaryId:idStr,missionId:idStr,role:idStr,paths:strArr({minItems:1,maxItems:20}),competencies:strArr({maxItems:20}),parentDefinitionId:idStr,budget:object({maxTasks:{type:'integer',minimum:1,maximum:20},maxRuns:{type:'integer',minimum:1,maximum:10},expiresAt:str},['maxTasks','maxRuns']),reason:{...nonEmptyStr,maxLength:500}},['temporaryId','missionId','paths','budget','reason']), 'Prepare a temporary scoped cooperative reference in a current durable mission. No host invocation. maxRuns counts reservation attempts, not provider usage.'],
  list_temporary_mages: [object({missionId:idStr},['missionId']), 'Read temporary mage definitions, reservation limits and preserved experiences for a mission.'],
  record_temporary_mage_experience: [object({temporaryId:idStr,runId:idStr,summary:{...nonEmptyStr,maxLength:1000},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','summary','evidenceRefs']), 'Preserve experience linked to actual scoped Core receipts; does not prove native invocation.'],
  archive_temporary_mage: [object({temporaryId:idStr,expectedRevision:intGe1,reason:{...nonEmptyStr,maxLength:500}},['temporaryId','expectedRevision','reason']), 'Archive a temporary reference after releasing cooperative reservations.'],
  propose_temporary_mage_ascension: [object({temporaryId:idStr,expectedRevision:intGe1,targetPermanentId:idStr,reason:{...nonEmptyStr,maxLength:800},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','expectedRevision','targetPermanentId','reason','evidenceRefs']), 'Prepare supervised ascension from preserved experience. No installation or native activation.'],
  open_council_request: [object({requestId:idStr,missionId:idStr,taskId:idStr,blocking:bool,tier:{type:'string',enum:['consultation','assistance','technical','supreme']},requesterId:idStr,question:{...nonEmptyStr,maxLength:1500},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','missionId','tier','requesterId','question']), 'Register a Council consultation for the current mission plan. Requester ID is declared, not native identity proof. Stable requestId required.'],
  list_council_requests: [object({missionId:idStr,limit:{type:'integer',minimum:1,maximum:100}},['missionId']), 'Read project-scoped Council requests; no authority grant or automatic dispatch'],
  submit_council_opinion: [object({requestId:idStr,expectedRevision:intGe0,authorId:idStr,sessionId:idStr,runId:idStr,recommendation:{...nonEmptyStr,maxLength:1500},divergence:{...nonEmptyStr,maxLength:1000},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','expectedRevision','authorId','recommendation']), 'Record an advisory opinion; project-agent token cannot establish independent reviewer identity. Final decision remains local-user-only.'],
  propose_engineering_tool_use: [object({
    useId: idStr,
    missionId: idStr,
    planVersion: intGe1,
    planHash: sha256Str,
    toolId: idStr,
    toolVersion: intGe1,
    packageHash: sha256Str,
    input: openObject({}, [], { description: 'Input arguments conforming to the staged tool manifest.inputSchema (inspect via read_engineering_tool).' }),
    purpose: nonEmptyStr
  }, ['useId', 'missionId', 'planVersion', 'planHash', 'toolId', 'toolVersion', 'packageHash', 'input', 'purpose']), 'Propose one bounded pure tool use; independent local-user review and execution required'],
  read_engineering_tool_use: [object({ useId: idStr }, ['useId']), 'Read exact mission tool request and receipt; no execution authority'],
  list_engineering_tool_reuse: [object({ toolId: idStr, version: intGe1, packageHash: sha256Str }, ['toolId', 'version', 'packageHash']), 'List exact-version observed use receipts; no host invocation inference'],
  read_adopted_global_summary: [object({ globalId: idStr, version: intGe1 }, ['globalId', 'version']), 'Read only an explicitly adopted, non-revoked generalized advisory summary; never raw origin or executable instructions'],
  list_engineering_tools: [object({}, []), 'List staged engineering tool versions; no execution authorization'],
  stage_engineering_tool: [object({
    expectedVersion: intGe0,
    manifest: object({
      toolId: idStr,
      title: { ...nonEmptyStr, maxLength: 120 },
      purpose: { ...nonEmptyStr, maxLength: 1000 },
      runtime: { type: 'string', enum: ['node', 'python', 'dotnet'] },
      entrypoint: { ...nonEmptyStr, maxLength: 300 },
      origin: { ...nonEmptyStr, maxLength: 500 },
      license: { ...nonEmptyStr, maxLength: 120 },
      dependencies: {
        type: 'array',
        maxItems: 23,
        items: object({ path: nonEmptyStr, sha256: sha256Str }, ['path', 'sha256'])
      },
      permissions: object({
        readPaths: strArr({ maxItems: 32 }),
        writePaths: strArr({ maxItems: 32 }),
        network: { type: 'boolean', const: false, description: 'Network must be false for staged tools.' }
      }, ['readPaths', 'writePaths', 'network']),
      risk: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
      timeoutMs: { type: 'integer', minimum: 50, maximum: 120000 },
      maxMemoryMiB: { type: 'integer', minimum: 16, maximum: 4096 },
      inputSchema: toolJsonSchemaNode,
      outputSchema: toolJsonSchemaNode,
      tests: { type: 'array', items: nonEmptyStr, minItems: 1, maxItems: 16 }
    }, ['toolId', 'title', 'purpose', 'runtime', 'entrypoint', 'origin', 'license', 'dependencies', 'permissions', 'risk', 'timeoutMs', 'maxMemoryMiB', 'inputSchema', 'outputSchema', 'tests']),
    files: {
      type: 'array',
      minItems: 1,
      maxItems: 24,
      items: object({ path: nonEmptyStr, sha256: sha256Str, content: str }, ['path', 'sha256', 'content'])
    }
  }, ['expectedVersion', 'manifest', 'files']), 'Stage immutable explicit source data for review; no execution, promotion or permissions'],
  read_engineering_tool: [object({ toolId: idStr, version: intGe1 }, ['toolId', 'version']), 'Read and verify explicit staged tool metadata; source review local user only'],
  list_research: [object({}, []), 'Read bounded Scriptorium queue and local reservation budget'],
  request_research: [object({ researchId: idStr, question: nonEmptyStr, impact: num, units: num, validUntil: nonEmptyStr }, ['researchId', 'question', 'impact', 'units', 'validUntil']), 'Queue research proposal; does not launch host or reserve resources'],
  read_research: [object({ researchId: idStr }, ['researchId']), 'Read reported research sources as unvalidated hypotheses'],
  get_creator_codex: [object({}, []), 'Read active project-local Creator Codex context; never execution permission'],
  list_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Read bounded Core criterion experience history; no promotion'],
  classify_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Review proposed learning destinations from Core receipts; no facts, promotion or execution granted'],
  capture_learning_proposal: [object({
    proposalKind: { type: 'string', enum: ['core_receipt', 'mission_experience'], description: 'Optional explicit variant discriminator ("core_receipt" or "mission_experience").' },
    sourceId: idStr,
    sourceHash: sha256Str,
    proposalId: idStr,
    missionId: idStr,
    runId: idStr,
    sessionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    epistemicStatus: { type: 'string', enum: ['fact', 'hypothesis'], description: 'Use "fact" (with evidenceRefs) or "hypothesis"; validated_learning cannot be declared by agents.' },
    title: { ...nonEmptyStr, maxLength: 300 },
    summary: { ...nonEmptyStr, maxLength: 2000 },
    attempt: { ...nonEmptyStr, maxLength: 2000 },
    errorObserved: { ...nonEmptyStr, maxLength: 2000 },
    rootCause: { ...nonEmptyStr, maxLength: 2000 },
    fixApplied: { ...nonEmptyStr, maxLength: 2000 },
    reproduction: { ...nonEmptyStr, maxLength: 2000 },
    entityIds: strArr({ maxItems: 32 }),
    evidenceRefs: strArr({ maxItems: 30 }),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, [], {
    oneOf: [
      {
        properties: { proposalKind: { type: 'string', const: 'core_receipt' }, proposalId: sha256Str },
        required: ['sourceId', 'sourceHash', 'proposalId'],
        not: { anyOf: [{ required: ['targetKind'] }, { required: ['epistemicStatus'] }, { required: ['title'] }, { required: ['summary'] }] },
        description: 'Variant A (core_receipt): curate Core learning observation by sourceId + sourceHash + 64-hex proposalId.'
      },
      {
        properties: { proposalKind: { type: 'string', const: 'mission_experience' } },
        required: ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs'],
        not: { anyOf: [{ required: ['sourceId'] }, { required: ['sourceHash'] }] },
        description: 'Variant B (mission_experience): capture structured mission experience (do not include sourceId/sourceHash).'
      }
    ],
    description: 'Persist either a Core-receipt curation (sourceId, sourceHash, proposalId) OR a structured mission experience (targetKind, epistemicStatus, title, summary, evidenceRefs).'
  }), 'Persist a Core-derived or structured mission experience learning proposal for independent Academy review; never auto-promotes.'],
  list_learning_curation: [object({
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0,
    missionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    state: { type: 'string', enum: ['awaiting_review', 'accepted_for_staging', 'candidate_linked', 'tool_linked', 'rejected', 'deferred'] }
  }, []), 'List persisted learning proposals and review states (optionally filtered by missionId/targetKind/state), not active instructions.'],
  get_entity_genealogy: [object({}, []), 'Read exact archived entity-version ancestry graph; no inferred competency or activation.'],
  list_entity_history: [object({}, []), 'List explicitly archived entity versions and declared ancestry; no activation'],
  read_entity_version: [object({ entityId: idStr, version: intGe1 }, ['entityId', 'version']), 'Read hash-bound historical version metadata; no source or inherited competence'],
  inspect_unity_assets: [object({ maxFiles: intGe1, maxBytes: intGe1 }, []), 'Bounded static Unity scene/prefab script-reference inspection; no Editor verification'],
  analyze_impact: [object({ paths: strArr({ minItems: 1 }), missionId: idStr }, ['paths']), 'Oracle: bounded observed change impact, uncertainty and specialist relevance; no write authorization'],
  build_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths']), 'Tear Arcano: selected evidence, mission-scoped competencies, dossiers and progressive continuation within byte budget'],
  verify_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    expectedPackHash: sha256Str,
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths', 'expectedPackHash']), 'Recompute bounded context and reject stale pack hashes; not execution permission'],
  list_missions: [object({ cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }), 'List durable project missions, independent of chat runs'],
  create_mission: [object({
    objective: { ...nonEmptyStr, maxLength: 2000 },
    scope: missionScopeSchema,
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['objective', 'scope', 'idempotencyKey'], {
    examples: [{ objective: 'Implement Pixel Art Studio', scope: { included: ['Assets/Tools'], excluded: [] }, idempotencyKey: 'create-m1' }]
  }), 'Create durable mission; server observes Git baseline; not permission to edit'],
  read_mission: [object({ missionId: idStr }, ['missionId']), 'Read persistent mission and immutable current plan'],
  request_domain_decision_intent: [object({operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile']},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},['operationKind','targetId','targetRevision','reason','idempotencyKey']), 'Prepare a Guild ascension or Council decision; never confirms or grants execution. Core validates the exact operation payload.'],
  request_task_authority_intent: [object({missionId:idStr,taskId:idStr,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','taskId','reason','idempotencyKey']), 'Request a human decision on a current task. Never grants authority, executes a task or confirms a decision.'],
  get_arcane_desk: [object({cursor:idStr,query:{type:'string',maxLength:160}},[]), 'Read bounded project-scoped Desk, attention and search projection. No privileged effect.'],
  get_current_task_intent: [object({missionId:idStr,taskId:idStr},['missionId','taskId']), 'Read latest task intent for current plan; never returns a confirmation nonce.'],
  get_human_intent: [object({intentId:idStr},['intentId']), 'Read the project-scoped intent and its canonical receipt if decided. No human approval capability.'],
  resume_mission: [object({ missionId: idStr }, ['missionId']), 'Read mission, explicit bindings, diagnostics, current baseline and change warning; no implicit rebind'],
  revise_mission_plan: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    expectedVersion: { ...intGe0, description: 'Expected current_plan_version (0 when no plan has been registered yet).' },
    plan: v2MissionPlanSchema,
    reason: { ...nonEmptyStr, maxLength: 500 },
    failedDelegationId: idStr,
    retrospective: { ...bool, description: 'Set true ONLY when recovering an existing mission that has planVersion: null; preserves absence of historical pre-registration.' },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'expectedVersion', 'plan', 'reason', 'idempotencyKey'], {
    examples: [{
      missionId: 'mission-123',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-v1',
      plan: { tasks: [{ id: 'task-1', title: 'Implement feature', weight: 1, dependsOn: [], criteria: [{ id: 'crit-1', description: 'Manual review', type: 'human' }] }] }
    }]
  }), 'Register immutable weighted DAG and criteria; existing criteria cannot be dropped or changed'],
  record_mission_strategy: [object({ missionId: idStr, expectedRevision: intGe0, expectedStrategyHash: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'Current strategyHash from resume_mission/list_mission_strategy; omit or pass null ONLY when no strategy has been recorded yet for this mission.' }, reason: { ...nonEmptyStr, maxLength: 500 }, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'reason', 'idempotencyKey']), 'Journal a current orchestration preview; no dispatch or write authorization'],
  list_mission_strategy: [object({ missionId: idStr, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, ['missionId']), 'Read bounded strategy and replan timeline'],
  bind_mission_session: [object({ missionId: idStr, expectedRevision: intGe0, sessionId: idStr, runId: idStr, replacePrimary: bool, expectedPrimaryVersion: intGe1, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'sessionId', 'idempotencyKey']), 'Explicitly bind session and optionally run; no host-observation inference'],
  branch_mission: [object({ missionId: idStr, objective: { ...nonEmptyStr, maxLength: 2000 }, scope: missionScopeSchema, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'objective', 'scope', 'idempotencyKey']), 'Create child mission with independent scope; not a Git worktree'],
  transition_mission: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    targetState: {
      type: 'string',
      enum: ['preparing', 'planned', 'executing', 'review', 'implemented', 'awaiting_creator', 'blocked', 'suspended', 'validated', 'archived'],
      description: 'Target lifecycle state. Note: "validated" cannot be declared by agents; "archived" requires local_user.'
    },
    reason: { ...nonEmptyStr, maxLength: 500 },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'targetState', 'reason', 'idempotencyKey']), 'Declare mission state; validated is not a client transition'],
  check_mission_criterion: [object({ missionId: idStr, expectedRevision: intGe0, planVersion: intGe1, taskId: idStr, criterionId: idStr, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'planVersion', 'taskId', 'criterionId', 'idempotencyKey']), 'Run exact-file SHA-256 criterion; not general technical validation or promotion'],
  list_mission_results: [object({ missionId: idStr }, ['missionId']), 'Read criterion history tied to immutable plan versions'],
  get_companion_capabilities: [object({}), 'Observe Core protocol/features; host discovery still requires real proof'],
  open_mission_question: [object({
    question: object({
      missionId: idStr,
      planVersion: intGe1,
      taskId: { type: ['string', 'null'], description: 'Required task ID when blocking is true.' },
      context: { ...nonEmptyStr, maxLength: 2000 },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 6,
        items: object({
          id: idStr,
          label: { ...nonEmptyStr, maxLength: 200 },
          impact: { ...nonEmptyStr, maxLength: 600 }
        }, ['id', 'label', 'impact'])
      },
      recommendation: { ...idStr, description: 'Must match one of options[].id.' },
      blocking: bool,
      expiresAt: { type: ['string', 'null'], maxLength: 40, description: 'Optional future ISO-8601 timestamp or null.' }
    }, ['missionId', 'planVersion', 'context', 'options', 'recommendation', 'blocking']),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['question', 'idempotencyKey'], {
    examples: [{
      idempotencyKey: 'q-1',
      question: {
        missionId: 'mission-123',
        planVersion: 1,
        taskId: 'task-1',
        context: 'Choose storage format',
        options: [{ id: 'opt-a', label: 'ScriptableObject', impact: 'Native Unity asset' }, { id: 'opt-b', label: 'JSON', impact: 'Plain text file' }],
        recommendation: 'opt-a',
        blocking: true
      }
    }]
  }), 'Open version-bound creator consultation, not an approval'],
  list_mission_answers: [object({ missionId: idStr, cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['missionId']), 'Read version-bound mission questions and answers; stale responses must not be used'],
  acknowledge_mission_answer: [object({ questionId: idStr, answerId: idStr, sessionId: idStr, planVersion: intGe1, expectedRevision: intGe0, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['questionId', 'answerId', 'sessionId', 'planVersion', 'expectedRevision', 'idempotencyKey']), 'Acknowledge a user answer from an explicitly bound session'],
  inspect_workspace: [object({ paths: strArr({ minItems: 1 }), idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['paths', 'idempotencyKey']), 'Queue bounded read-only file hash inspection; not a checkpoint validation'],
  get_operation: [object({ operationId: idStr }, ['operationId']), 'Read a durable operation in this project'],
  cancel_operation: [object({ operationId: idStr, expectedRevision: intGe0 }, ['operationId', 'expectedRevision']), 'Cancel pending operation or fence a running read-only result'],
  start_run: [object({ ...context, title: nonEmptyStr }, ['sessionId', 'runId', 'agentDefinitionId']), 'Start declared execution'],
  finish_run: [object({
    ...context,
    status: { type: 'string', enum: ['finished', 'failed'], description: 'Terminal status of the declared run ("finished" or "failed").' },
    summary: nonEmptyStr
  }, ['sessionId', 'runId', 'status'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'Completed implementation' }]
  }), 'End declared execution; not independently verified'],
  get_mission: [object({}), 'Project mission projection'],
  register_plan: [object({ ...context, plan: v1RunPlanSchema }, ['sessionId', 'runId', 'plan'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } }]
  }), 'Register versioned weighted V1 run plan (distinct from V2 revise_mission_plan)'],
  report_checkpoint: [object({
    ...context,
    checkpoint: object({
      milestoneId: idStr,
      planVersion: intGe1,
      status: { type: 'string', enum: ['completed', 'reopened'] }
    }, ['milestoneId', 'planVersion', 'status']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['sessionId', 'runId', 'taskId', 'checkpoint'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', taskId: 'task-1', checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' }, evidenceRefs: ['test-run-1'] }]
  }), 'Report checkpoint; not independent validation'],
  report_incident: [object({
    ...context,
    incident: object({
      id: idStr,
      status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'], description: 'New incidents must begin as "reported".' },
      title: str,
      summary: str,
      dossier: str,
      evidence: strArr({ description: 'Required when status is cause_confirmed or later.' }),
      causeHypothesis: str,
      causeConfirmed: str,
      fix: str,
      test: str,
      prevention: str,
      linkedDecrees: strArr(),
      linkedCheckers: strArr(),
      occurrence: object({
        occurrenceId: idStr,
        fingerprint: str,
        steps: str,
        expected: str,
        observed: str,
        environment: str,
        revision: str
      }, [], { additionalProperties: true })
    }, ['id', 'status'], { additionalProperties: true })
  }, ['incident']), 'Record versioned incident with evidence'],
  propose_candidate: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      alternatives: {
        oneOf: [nonEmptyStr, { type: 'array', items: nonEmptyStr, minItems: 1 }],
        description: 'Evaluated alternatives before proposing a new candidate (non-empty string or array of strings).'
      },
      version: intGe1,
      packageHash: str,
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree', 'grimoire', 'specialist'] },
      missionId: idStr,
      experienceProposalId: str
    }, ['candidateId', 'title', 'reason', 'alternatives'], { additionalProperties: true })
  }, ['candidate', 'agentDefinitionId'], {
    examples: [{
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: { candidateId: 'artifice-pixel-art', title: 'Pixel Art Specialist', reason: 'Dedicated Runtime/Editor split', alternatives: 'Expand artifice-editor-visual-tooling' }
    }]
  }), 'Propose candidate, not activation'],
  prepare_candidate: [object({
    ...context,
    spec: object({
      candidateId: idStr,
      role: { type: 'string', enum: ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree'] },
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree'] },
      title: nonEmptyStr,
      description: str,
      objective: str,
      reason: str,
      scope: { type: 'string', enum: ['project', 'general'] },
      paths: strArr(),
      competencies: strArr(),
      triggers: strArr(),
      whenToUse: strArr(),
      whenNotToUse: strArr(),
      exclusions: strArr(),
      systems: strArr(),
      keySymbols: strArr(),
      preconditions: strArr(),
      procedure: strArr(),
      contractsToPreserve: strArr(),
      requiredVerifications: strArr(),
      mandatoryCheckers: strArr(),
      acceptanceCriteria: strArr(),
      acceptance: { oneOf: [str, strArr()] },
      architecturalContext: strArr(),
      extensionStrategy: strArr(),
      knownPitfalls: strArr(),
      limitationsAndEscalation: strArr(),
      concreteScenarios: { type: 'array', items: { oneOf: [str, openObject({ situation: str, validAction: str, invalidAction: str })] } },
      evidenceIds: strArr(),
      rollbackPlan: str,
      dossier: str,
      responsibilities: strArr(),
      dependencies: strArr(),
      risks: strArr()
    }, ['candidateId', 'role'], { additionalProperties: true })
  }, ['spec']), 'Prepare deterministic candidate package in local staging'],
  get_candidate_diff: [object({ candidateId: idStr, version: intGe1 }, ['candidateId']), 'Preview staged candidate manifest and diff'],
  record_review: [object({
    ...context,
    review: object({
      candidateId: idStr,
      version: intGe1,
      packageHash: str,
      expectedCandidateRevision: intGe1,
      decision: { type: 'string', enum: ['recommend_approve', 'recommend_reject'] },
      reason: nonEmptyStr
    }, ['candidateId', 'decision', 'reason']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['review', 'agentDefinitionId', 'evidenceRefs']), 'Record review declaration (reviewer differs from proposer); not native independence proof. Successors require exact revision, version and package hash.'],
  record_candidate_trial: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      summary: str,
      suiteId: idStr
    }, ['candidateId'], { additionalProperties: true }),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Record candidate trial'],
  record_candidate_install: [object({
    ...context,
    candidate: object({ candidateId: idStr, version: intGe1, packageHash: str }, ['candidateId']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Local-user-only declaration: agents cannot claim installation; use local Academy install (/api/academy/install).'],
  record_decree: [object({
    ...context,
    decree: object({
      id: idStr,
      version: intGe1,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      status: { type: 'string', enum: ['draft', 'review', 'active', 'superseded', 'retired'], description: 'Agents may declare "draft" or "review"; active/superseded/retired require local user evidence.' }
    }, ['id', 'version', 'title', 'reason', 'status'])
  }, ['decree']), 'Propose versioned decree draft or review'],
  list_answers: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'Poll user answers at checkpoint; does not resume executor'],
  acknowledge_answer: [object({
    ...context,
    question: object({
      questionId: idStr,
      answerEventId: idStr
    }, ['questionId', 'answerEventId'])
  }, ['sessionId', 'runId', 'question']), 'Acknowledge one specific delivered answer'],
  list_open_questions: [object({}), 'List pending decisions'],
  list_pending_by_run: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'List pending questions and help requests scoped to a specific run'],
  open_question: [object({
    ...context,
    question: object({
      questionId: idStr,
      context: nonEmptyStr,
      planVersion: intGe1,
      blocking: bool,
      options: { type: 'array', items: { oneOf: [str, openObject({ id: idStr, label: str, impact: str })] } },
      recommendation: str,
      author: str,
      attempts: intGe0,
      impact: str,
      paths: strArr(),
      deadline: str
    }, ['questionId', 'context', 'planVersion'])
  }, ['question', 'sessionId', 'runId']), 'Register question without waiting'],
  list_help_requests: [object({ state: { type: 'string', enum: ['open', 'opinions_recorded', 'resolved', 'rejected'] } }, []), 'List help requests and council opinions'],
  request_help: [object({
    ...context,
    help: object({
      helpId: idStr,
      problem: nonEmptyStr,
      requestType: { type: 'string', enum: ['opinion', 'review', 'implementation'] },
      context: str,
      tried: str,
      suggestedSpecialist: idStr,
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      missionId: idStr
    }, ['helpId', 'problem'])
  }, ['help', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'artifice-ui', help: { helpId: 'help-1', problem: 'Clarify contract ownership', requestType: 'opinion' } }]
  }), 'Open structured help request (read-only opinion by default; never spawns new agents)'],
  record_opinion: [object({
    ...context,
    opinion: object({
      helpId: idStr,
      recommendation: nonEmptyStr,
      author: idStr,
      divergence: str,
      alternatives: { oneOf: [str, strArr()] },
      provenanceKind: { type: 'string', enum: ['skill_consultation', 'knowledge_retrieval', 'simulated_by_primary_agent', 'distinct_agent_opinion', 'real_delegation', 'verified_execution'] },
      missionId: idStr
    }, ['helpId', 'recommendation']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['opinion', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guardiao-contratos', opinion: { helpId: 'help-1', recommendation: 'Keep boundary explicit', divergence: 'Avoid shared mutable state' }, evidenceRefs: ['docs/dossier.md'] }]
  }), 'Record specialist opinion or divergence in council'],
  record_resolution: [object({
    ...context,
    agentDefinitionId: {
      ...idStr,
      description: 'Must be an authorized coordinator ("guild.archmage" or "abelha-rainha") when declared by an agent.'
    },
    resolution: object({
      helpId: idStr,
      decision: nonEmptyStr,
      reason: nonEmptyStr,
      author: idStr,
      missionId: idStr
    }, ['helpId', 'decision', 'reason']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['resolution', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', resolution: { helpId: 'help-1', decision: 'accept_recommendation', reason: 'Preserves boundary contract' }, evidenceRefs: ['help-1'] }]
  }), 'Record coordinator council resolution with author and reason (requires agentDefinitionId: "guild.archmage" or "abelha-rainha")'],
  buscar_conhecimento: [object({ query: str, limit: { type: 'integer', minimum: 1, maximum: 100 }, types: strArr(), paths: strArr(), system: str, status: str, scope: str, includeRetired: bool }, ['query']), 'Search bounded local knowledge'],
  ler_conhecimento: [object({ id: str, version: str, section: str, maxBytes: { type: 'integer', minimum: 128, maximum: 131072 } }, ['id']), 'Read bounded knowledge by ID and optional section'],
  get_system_context: [object({ system: str, paths: strArr(), maxBytes: { type: 'integer', minimum: 128, maximum: 131072 }, includeIncidents: bool }, []), 'Return minimal curated context for a system within byte budget'],
  search_incidents: [object({
    query: str,
    status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'] },
    dossier: str
  }, []), 'Search recorded incidents separating proven fixes from hypotheses'],
  listar_resumos_desatualizados: [object({ base: str }), 'Compare changed paths to dossiers'],
  registrar_revisao_sistema: [object({ ...context, id: idStr, evidenceRefs: strArr({ minItems: 1, maxItems: 30 }) }, ['id', 'agentDefinitionId', 'evidenceRefs']), 'Record dossier review and actual Git baseline without overwriting original dossier'],
  sugerir_verificadores: [object({
    paths: strArr(),
    detailed: bool,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    closing: bool
  }, ['paths']), 'Suggest checks by affected paths with valid recommendedScope and constraints'],
  executar_verificador: [object({
    ...context,
    id: { ...idStr, description: 'Canonical checker ID or alias (e.g. "unity-duplicate-guid", "knowledge-integrity").' },
    scope: strArr({ description: 'Optional project-relative scope paths within the checker allowedRoots (use recommendedScope from sugerir_verificadores).' }),
    timeoutMs: { type: 'integer', minimum: 500, maximum: 180000 },
    batchMethod: str,
    testFilter: str,
    testMode: { type: 'string', enum: ['EditMode', 'PlayMode', 'All'] },
    bindCheckpoint: object({
      sessionId: idStr,
      runId: idStr,
      taskId: idStr,
      planVersion: intGe1,
      milestoneId: idStr,
      expectedFingerprint: str,
      expectedCheckerId: idStr,
      expectedCheckerVersion: intGe1,
      expectedScope: strArr()
    }, ['sessionId', 'runId', 'taskId', 'planVersion', 'milestoneId'])
  }, ['id']), 'Run allowlisted read-only checker via authenticated local service'],
  record_delegation: [object({
    ...context,
    delegation: object({
      reason: nonEmptyStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      paths: strArr({ minItems: 1 }),
      depth: { type: 'integer', const: 1 },
      corrections: { type: 'integer', minimum: 0, maximum: 2 },
      specialistId: idStr
    }, ['reason', 'goal', 'acceptance', 'paths'], { additionalProperties: true })
  }, ['delegation']), 'Record delegation contract, not execution'],
  suggest_specialist: [object({
    paths: strArr(),
    system: str,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    competencies: strArr(),
    estimatedSize: { type: 'string', enum: ['small', 'medium', 'large'] }
  }, []), 'Suggest specialist deterministically with reasons and minimal context'],
  list_delegations: [object({
    state: { type: 'string', enum: ['planned', 'queued', 'reserved', 'running_declared', 'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'] },
    missionId: idStr
  }, []), 'List active and historical cooperative task delegations'],
  reserve_task: [object({
    contract: object({
      taskId: idStr,
      specialistId: idStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      delegationId: idStr,
      missionId: idStr,
      planVersion: intGe1,
      paths: strArr(),
      readScope: strArr(),
      writeScope: strArr(),
      depth: { type: 'integer', const: 1 },
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      prerequisites: strArr(),
      contextRefs: strArr(),
      deliverables: strArr(),
      parentRunId: idStr
    }, ['taskId', 'specialistId', 'goal', 'acceptance'])
  }, ['contract']), 'Reserve cooperative task lease enforcing worker and write-scope limits'],
  prepare_delegation_handoff: [object({
    missionId:idStr,delegationId:idStr,leaseId:idStr,fencingEpoch:intGe1,expectedRevision:intGe1,expectedMissionRevision:intGe0,expectedPlanHash:sha256Str,sessionId:idStr,runId:idStr
  },['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']), 'Prepare a durable read-only cooperative handoff from the current reservation and explicit mission/session/run binding; never launches an agent or grants write access'],
  renew_task_lease: [object({ delegationId: idStr, leaseId: idStr, fencingEpoch: intGe1, expectedRevision: intGe1 }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Renew an active cooperative task lease'],
  release_task: [object({
    delegationId: idStr,
    leaseId: idStr,
    fencingEpoch: intGe1,
    expectedRevision: intGe1,
    state: { type: 'string', enum: ['review', 'failed', 'cancelled'] },
    reason: str
  }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Release cooperative task lease'],
  record_task_result: [object({
    delegationId: idStr,
    result: object({
      state: { type: 'string', enum: ['running_declared', 'waiting', 'review', 'failed', 'cancelled'] },
      leaseId: idStr,
      fencingEpoch: intGe1,
      expectedRevision: intGe1,
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      evidenceRefs: strArr({ maxItems: 30 }),
      summary: str
    }, ['state', 'leaseId', 'fencingEpoch', 'expectedRevision'], { additionalProperties: true })
  }, ['delegationId', 'result']), 'Record a task result claim with leaseId, fencingEpoch and expectedRevision; validated is not a reportable state'],
  get_metrics: [object({ optIn: bool }, []), 'Read aggregated mechanical project metrics; unobserved values and tokens marked unavailable (null)'],
  record_outcome: [object({ runId: idStr, taskId: idStr, knowledgeId: idStr, checkerExecutionId: idStr, useful: bool, falsePositive: bool, note: str, hostTokens: { type: 'number', minimum: 0 } }, []), 'Record declared utility or false-positive outcome without storing prompts'],
  discover_project: [object({
    inventoryOnly: bool,
    rootScopes,
    focusPaths: strArr(),
    stage: { type: 'string', enum: ['overview', 'systems', 'docs', 'agents', 'dependencies', 'evidence', 'git', 'risks', 'full'] },
    page: intGe1,
    pageSize: { type: 'integer', minimum: 1, maximum: 50 },
    maxFiles: intGe1,
    maxBytesPerFile: intGe1,
    maxTotalReadBytes: intGe1,
    useCache: bool
  }, []), 'Start with inventoryOnly:true for metadata-only root/child summaries; then declare rootScopes with rationale and existing evidence paths, optional systemName for authored roots, and focusPaths. Query stages with pagination.'],
  begin_foundation_guidance: [object({
    refresh: bool,
    expectedGuidanceHash: str,
    requireGuildPlan: { ...bool, description: 'Require evidenced pre-composition guild planning' },
    requireQualityRubric: { ...bool, description: 'For a new V5 guided Foundation, require the operational entity rubric as an additional deterministic approval gate. Does not certify intellectual quality.' }
  }), 'Start or resume durable metadata inventory, no source reads. Refresh only with current guidance hash.'],
  get_foundation_guidance: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, maxBytes: intGe1, full: bool }, []), 'Read the durable inventory and scope planning stage, ID and hash (compact paginated by default).'],
  submit_foundation_guidance: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    inventoryHash: sha256Str,
    rootScopes,
    focusPaths: { type: 'array', items: str, maxItems: 32 },
    maxTotalReadBytes: { type: 'integer', minimum: 128, maximum: 2097152 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
    summary: str,
    preserveInvestigation: { ...bool, description: 'For uncomposed guidance, verify and retain the cumulative ledger and its budgets while revising named scopes.' }
  }, ['guidanceId', 'expectedGuidanceHash', 'inventoryHash', 'rootScopes', 'focusPaths', 'summary']), 'Persist Archmage scope classifications with existing evidence files, exact inventory hash and bounded budget. Inspect inventory subdomainLeads and use nested named scopes where justified. To refine an existing uncomposed plan without discarding its investigation, set preserveInvestigation:true; prepare a new guild plan afterward.'],
  advance_foundation_investigation: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Persist another bounded investigation round of previously unsampled project sources, using current guidance CAS. Up to eight rounds / 16 MiB; no source text stored. Review gaps before planning guild.'],
  prepare_foundation_guild_plan: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Investigate the persisted scope and store an evidence-bound system summary for explicit V4 guild planning; does not compose.'],
  submit_foundation_guild_plan: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    discoveryDigest: sha256Str,
    validateOnly: { ...bool, description: 'Validate complete ownership and evidence without persisting the plan or changing the guidance hash.' },
    groups: {
      type: 'array',
      maxItems: 64,
      items: object({
        id: { ...str, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$', description: 'New group must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$; for reuseExisting:true use the exact existingCandidates ID. IDs must be unique; narrative IDs are forbidden.' },
        name: { ...str, minLength: 1, maxLength: 100 },
        systemIds: { type: 'array', items: str, minItems: 1, uniqueItems: true },
        justification: { ...str, minLength: 1, maxLength: 2000 },
        evidenceRefs: { type: 'array', items: str, minItems: 1, description: 'Observed source paths within the group, at least one per system.' },
        reuseExisting: bool
      }, ['id', 'name', 'systemIds', 'justification', 'evidenceRefs'])
    }
  }, ['guidanceId', 'expectedGuidanceHash', 'discoveryDigest', 'groups']), 'Assign every significant system to exactly one coherent artifice group, citing observed source paths for each system. New IDs MUST match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (e.g. artifice-combat). To preserve a listed existingCandidates owner, use its exact id and reuseExisting:true within its existing declared paths. No permission or materialization granted.'],
  propose_foundation: [object({ guidanceId: idStr, guidanceHash: sha256Str, rootScopes, focusPaths: strArr(), force: bool, maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Start or resume Foundation with the reviewed rootScopes and focusPaths from discovery; no gameplay changes. For an existing unmaterialized session, force:true regenerates only if no accepted revisions.'],
  queue_foundation_revision: [object({ requestKey: nonEmptyStr, revision: revisionSchema }, ['requestKey', 'revision']), 'Queue a durable revision or dry run; returns jobId immediately. Poll get_foundation_revision_job, includeResult only when complete. Same requestKey is idempotent; never blind-retry after timeout.'],
  get_foundation_revision_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Read job progress, timings, durable receipt or error. includeResult:true returns the full revision result.'],
  cancel_foundation_revision_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued (not running) revision in this project.'],
  revise_foundation_proposal: [revisionSchema, 'Validate or apply a transactional semantic revision. Set dryRun:true for a non-persistent preview. Canonical semantic review fields: summary, scenarios, evidenceRefs, gaps; status reviewed or limited. Invalid operations reject the entire batch.'],
  get_foundation_status: [object({ full: bool }, []), 'Inspect compact Foundation Ritual summary (<=32 KiB by default), counts, gaps, hashes and pagination cursors.'],
  get_foundation_section: [object({
    section: { type: 'string', enum: ['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings'] },
    cursor: { type: ['string', 'number'] },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 },
    versionHash: str
  }, ['section']), 'Read origin-paginated Foundation section items bounded by count and bytes, bound to versionHash.'],
  get_foundation_entity_detail: [object({ entityId: str, entityKind: { type: 'string', enum: ['specialist', 'skill', 'dossier', 'contract', 'review', 'artifact'] }, maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 } }, ['entityId']), 'Read bounded detail for a single Foundation entity by ID without fetching full session payload.'],
  get_foundation_diff: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated Foundation revision history summary.'],
  queue_foundation_job: [object({
    jobKind: { type: 'string', enum: ['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery'] },
    requestKey: nonEmptyStr,
    payload: openObject({
      guidanceId: idStr,
      guidanceHash: sha256Str,
      expectedGuidanceHash: sha256Str,
      expectedProposalHash: sha256Str,
      dryRun: bool,
      forceRecompute: bool,
      selection: openObject({}, []),
      summary: str,
      allowMaterialized: bool,
      invalidateApproval: bool,
      historicalProjectIds: strArr(),
      reuseHistoricalReviews: bool,
      maxFiles: intGe1,
      maxTotalReadBytes: intGe1
    }, [], { description: 'Job-kind-specific parameters (e.g. guidanceId/expectedGuidanceHash for investigation/composition, revision fields for revision, summary/reuseHistoricalReviews for recovery).' }),
    dryRun: bool,
    expectedProposalHash: sha256Str,
    expectedGuidanceHash: sha256Str,
    dryRunReceiptId: idStr
  }, ['jobKind', 'requestKey', 'payload']), 'Enqueue a durable Foundation worker job with fast-fail validation and requestKey idempotency.'],
  get_foundation_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Inspect durable Foundation job phase, progress, receipt or error.'],
  cancel_foundation_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued Foundation job (refuses safely during atomic commit phase).'],
  get_foundation_telemetry: [object({ limit: { type: 'integer', minimum: 1, maximum: 500 } }, []), 'Read non-sensitive Foundation latency, byte, and cache hit/miss telemetry.'],
  get_arcane_world_layout: [object({}, []), 'Read persisted Arcane Library geometry for the authorized project. No generation, writes, or inferred live activity.'],
  get_foundation_preview: [object({}, []), 'Preview exact planned writes, base hashes and customization conflicts before approval'],
  read_foundation_preview_artifact: [object({ path: nonEmptyStr, expectedProposalHash: sha256Str, expectedPreviewHash: sha256Str, offset: intGe0, limit: { type: 'integer', minimum: 2, maximum: 16000 } }, ['path', 'expectedProposalHash', 'expectedPreviewHash']), 'Read full planned artifact content in bounded pages, bound to exact current proposal and preview hashes. Use nextOffset until null; no writes or arbitrary file reads.'],
  get_foundation_quality: [object({ full: bool, recompute: bool, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect Foundation Quality Gates report (compact paginated projection <=32 KiB by default; pass full:true for raw full report or recompute:true to re-evaluate)'],
  read_regeneration_learning: [object({ path: nonEmptyStr, offset: intGe0 }, ['path']), 'Read a prior learning artifact from the regeneration inventory in bounded pages'],
  review_regeneration_learning: [object({
    planId: idStr,
    reviews: {
      type: 'array',
      items: object({
        path: nonEmptyStr,
        baseHash: sha256Str,
        nextHash: sha256Str,
        disposition: { type: 'string', enum: ['integrated', 'superseded', 'preserve'] },
        summary: nonEmptyStr,
        consulted: {
          type: 'array',
          items: object({ path: nonEmptyStr, hash: sha256Str }, ['path', 'hash'])
        },
        evidence: str
      }, ['path', 'baseHash', 'nextHash', 'disposition', 'summary'])
    }
  }, ['planId', 'reviews']), 'Record reconciliation of prior learning against exact artifact hashes; never authorizes installation'],
  list_learning_events: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated learning history: Academy changes, incidents, dossier reviews, checks and entity use'],
  read_previous_foundation_review: [object({ offset: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect prior archived semantic review records and current target hashes, paginated; no approval'],
  reconcile_previous_foundation_review: [object({
    expectedProposalHash: sha256Str,
    expectedArchiveHash: sha256Str,
    expectedReviewHash: sha256Str,
    reviews: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: object({
        entityId: str,
        recordHash: str,
        disposition: { type: 'string', enum: ['integrated', 'historical_only'] },
        reason: str,
        targetEntityId: str,
        targetRecordHash: str
      }, ['entityId', 'recordHash', 'disposition', 'reason'])
    }
  }, ['expectedProposalHash', 'expectedArchiveHash', 'expectedReviewHash', 'reviews']), 'Reconcile archived V4 reviews against current reviewed evidence; historical_only retains record without claiming incorporation. No approval.'],
  list_learning_archives: [object({}, []), 'List historical foundation snapshots'],
  read_learning_archive: [object({ archiveId: idStr, path: nonEmptyStr, offset: intGe0 }, ['archiveId', 'path']), 'Read an archived prior artifact or @previous-proposal in bounded pages'],
  get_regeneration_plan: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, full: bool }, []), 'Read the current isolated regeneration candidate (compact paginated by default) for semantic review without replacing it'],
  plan_foundation_regeneration: [object({ maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Inspect existing foundation entities, compare with current evidence and preview selective regeneration diff/conflicts'],
  record_entity_usage: [object({
    ...context,
    entityId: idStr,
    entityVersion: {
      oneOf: [intGe1, { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$' }],
      description: 'Positive integer (>= 1) or canonical semver string (e.g. "1.0.0").'
    },
    entityHash: nonEmptyStr,
    executionMode: { type: 'string', enum: ['skill_reference_only', 'native_subagent', 'primary_agent_role', 'service_checker_role', 'local_service_allowlisted'] },
    entityKind: { type: 'string', enum: ['skill', 'skill_only', 'specialist', 'agent', 'guardian', 'sentinel', 'primary_agent_role'] },
    summary: str
  }, ['sessionId', 'runId', 'entityId', 'entityHash']), 'Record usage of a skill or specialist definition bound to its version and hash'],
  get_architecture_map: [object({}, []), 'Consult project architecture dependency map (nodes, typed edges and investigation state)'],
  run_reconnaissance: [object({}, []), 'Group incremental architectural changes and stale dossier signals into checkpoint recommendations'],
  simulate_foundation_routing: [object({
    cases: {
      type: 'array',
      items: object({
        id: idStr,
        category: str,
        prompt: nonEmptyStr,
        expectedOwnerId: str,
        expectedEscalation: str,
        ambiguous: bool,
        ambiguousCase: bool
      }, ['prompt'], { additionalProperties: true })
    }
  }, []), 'Simulate prompt routing against proposed specialists, OwnershipScopes, triggers and Council escalation rules before approval'],
  recover_foundation_session: [object({ requestKey: str, expectedProposalHash: sha256Str, dryRunReceiptId: idStr, summary: str, dryRun: bool, invalidateApproval: bool, historicalProjectIds: strArr(), reuseHistoricalReviews: bool }, []), 'Queue an async durable Foundation recovery job (returns jobId immediately; poll get_foundation_job for phase telemetry, migrationReceipt and result without timeout)'],
  list_foundation_risks: [object({
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    report: bool,
    limit: { type: 'integer', minimum: 1, maximum: 200 },
    offset: intGe0
  }, []), 'List persistent sanitized Foundation risks and opportunities'],
  record_foundation_risk: [object({
    action: { type: 'string', enum: ['upsert', 'transition'] },
    riskId: idStr,
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    category: str,
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    ownerId: idStr,
    systemId: idStr,
    title: str,
    summary: str,
    rationale: str,
    evidenceRefs: strArr({ maxItems: 32 }),
    seedFromProposal: bool,
    expectedUpdatedAt: str
  }, []), 'Record a new open reported Foundation risk or seed known findings. Creator decisions require local authority; deterministic risks are controlled only by the Core checker.'],
  get_project_activation: [object({}, []), 'Inspect project activation and local consent status with compact resume hint (never returns secrets)'],
  request_project_consent: [object({ ttlSeconds: { type: 'integer', minimum: 60, maximum: 3600 } }, []), 'Request human local consent for the current project without self-approving or exposing tokens'],
  propose_incremental_evolution: [object({
    targetPaths: strArr({ minItems: 1, maxItems: 50 }),
    missionId: idStr,
    reason: { ...nonEmptyStr, maxLength: 1000 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 2000 },
    maxTotalReadBytes: { type: 'integer', minimum: 1024, maximum: 2097152 }
  }, ['targetPaths'], {
    examples: [{ targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'], reason: 'Resolve gap:unmapped-impact with comparative specialist options' }]
  }), 'Inspect an unmapped or new domain incrementally and propose comparative Foundation evolution options without altering materialized entities'],
  list_incremental_evolutions: [object({
    state: { type: 'string', enum: ['proposed', 'applied', 'rejected'] },
    missionId: idStr,
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0
  }, []), 'List incremental Foundation evolution proposals and their localized deltas']
};
},taskId:idStr,idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','expectedSnapshotHash','taskId','idempotencyKey']), 'Reserve one ready task using immutable scoped work contract; no host invocation or workspace write permission.'],
  checkpoint_expedition: [object({missionId:idStr,expectedSnapshotHash:{...str,pattern:'^[a-f0-9]{64}object({ missionId: idStr }, ['missionId']), 'Prepare current Core DAG and adaptive Oracle/team recommendations, without dispatch or write authorization'],
  spawn_temporary_mage: [object({temporaryId:idStr,missionId:idStr,role:idStr,paths:strArr({minItems:1,maxItems:20}),competencies:strArr({maxItems:20}),parentDefinitionId:idStr,budget:object({maxTasks:{type:'integer',minimum:1,maximum:20},maxRuns:{type:'integer',minimum:1,maximum:10},expiresAt:str},['maxTasks','maxRuns']),reason:{...nonEmptyStr,maxLength:500}},['temporaryId','missionId','paths','budget','reason']), 'Prepare a temporary scoped cooperative reference in a current durable mission. No host invocation. maxRuns counts reservation attempts, not provider usage.'],
  list_temporary_mages: [object({missionId:idStr},['missionId']), 'Read temporary mage definitions, reservation limits and preserved experiences for a mission.'],
  record_temporary_mage_experience: [object({temporaryId:idStr,runId:idStr,summary:{...nonEmptyStr,maxLength:1000},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','summary','evidenceRefs']), 'Preserve experience linked to actual scoped Core receipts; does not prove native invocation.'],
  archive_temporary_mage: [object({temporaryId:idStr,expectedRevision:intGe1,reason:{...nonEmptyStr,maxLength:500}},['temporaryId','expectedRevision','reason']), 'Archive a temporary reference after releasing cooperative reservations.'],
  propose_temporary_mage_ascension: [object({temporaryId:idStr,expectedRevision:intGe1,targetPermanentId:idStr,reason:{...nonEmptyStr,maxLength:800},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','expectedRevision','targetPermanentId','reason','evidenceRefs']), 'Prepare supervised ascension from preserved experience. No installation or native activation.'],
  open_council_request: [object({requestId:idStr,missionId:idStr,taskId:idStr,blocking:bool,tier:{type:'string',enum:['consultation','assistance','technical','supreme']},requesterId:idStr,question:{...nonEmptyStr,maxLength:1500},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','missionId','tier','requesterId','question']), 'Register a Council consultation for the current mission plan. Requester ID is declared, not native identity proof. Stable requestId required.'],
  list_council_requests: [object({missionId:idStr,limit:{type:'integer',minimum:1,maximum:100}},['missionId']), 'Read project-scoped Council requests; no authority grant or automatic dispatch'],
  submit_council_opinion: [object({requestId:idStr,expectedRevision:intGe0,authorId:idStr,sessionId:idStr,runId:idStr,recommendation:{...nonEmptyStr,maxLength:1500},divergence:{...nonEmptyStr,maxLength:1000},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','expectedRevision','authorId','recommendation']), 'Record an advisory opinion; project-agent token cannot establish independent reviewer identity. Final decision remains local-user-only.'],
  propose_engineering_tool_use: [object({
    useId: idStr,
    missionId: idStr,
    planVersion: intGe1,
    planHash: sha256Str,
    toolId: idStr,
    toolVersion: intGe1,
    packageHash: sha256Str,
    input: openObject({}, [], { description: 'Input arguments conforming to the staged tool manifest.inputSchema (inspect via read_engineering_tool).' }),
    purpose: nonEmptyStr
  }, ['useId', 'missionId', 'planVersion', 'planHash', 'toolId', 'toolVersion', 'packageHash', 'input', 'purpose']), 'Propose one bounded pure tool use; independent local-user review and execution required'],
  read_engineering_tool_use: [object({ useId: idStr }, ['useId']), 'Read exact mission tool request and receipt; no execution authority'],
  list_engineering_tool_reuse: [object({ toolId: idStr, version: intGe1, packageHash: sha256Str }, ['toolId', 'version', 'packageHash']), 'List exact-version observed use receipts; no host invocation inference'],
  read_adopted_global_summary: [object({ globalId: idStr, version: intGe1 }, ['globalId', 'version']), 'Read only an explicitly adopted, non-revoked generalized advisory summary; never raw origin or executable instructions'],
  list_engineering_tools: [object({}, []), 'List staged engineering tool versions; no execution authorization'],
  stage_engineering_tool: [object({
    expectedVersion: intGe0,
    manifest: object({
      toolId: idStr,
      title: { ...nonEmptyStr, maxLength: 120 },
      purpose: { ...nonEmptyStr, maxLength: 1000 },
      runtime: { type: 'string', enum: ['node', 'python', 'dotnet'] },
      entrypoint: { ...nonEmptyStr, maxLength: 300 },
      origin: { ...nonEmptyStr, maxLength: 500 },
      license: { ...nonEmptyStr, maxLength: 120 },
      dependencies: {
        type: 'array',
        maxItems: 23,
        items: object({ path: nonEmptyStr, sha256: sha256Str }, ['path', 'sha256'])
      },
      permissions: object({
        readPaths: strArr({ maxItems: 32 }),
        writePaths: strArr({ maxItems: 32 }),
        network: { type: 'boolean', const: false, description: 'Network must be false for staged tools.' }
      }, ['readPaths', 'writePaths', 'network']),
      risk: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
      timeoutMs: { type: 'integer', minimum: 50, maximum: 120000 },
      maxMemoryMiB: { type: 'integer', minimum: 16, maximum: 4096 },
      inputSchema: toolJsonSchemaNode,
      outputSchema: toolJsonSchemaNode,
      tests: { type: 'array', items: nonEmptyStr, minItems: 1, maxItems: 16 }
    }, ['toolId', 'title', 'purpose', 'runtime', 'entrypoint', 'origin', 'license', 'dependencies', 'permissions', 'risk', 'timeoutMs', 'maxMemoryMiB', 'inputSchema', 'outputSchema', 'tests']),
    files: {
      type: 'array',
      minItems: 1,
      maxItems: 24,
      items: object({ path: nonEmptyStr, sha256: sha256Str, content: str }, ['path', 'sha256', 'content'])
    }
  }, ['expectedVersion', 'manifest', 'files']), 'Stage immutable explicit source data for review; no execution, promotion or permissions'],
  read_engineering_tool: [object({ toolId: idStr, version: intGe1 }, ['toolId', 'version']), 'Read and verify explicit staged tool metadata; source review local user only'],
  list_research: [object({}, []), 'Read bounded Scriptorium queue and local reservation budget'],
  request_research: [object({ researchId: idStr, question: nonEmptyStr, impact: num, units: num, validUntil: nonEmptyStr }, ['researchId', 'question', 'impact', 'units', 'validUntil']), 'Queue research proposal; does not launch host or reserve resources'],
  read_research: [object({ researchId: idStr }, ['researchId']), 'Read reported research sources as unvalidated hypotheses'],
  get_creator_codex: [object({}, []), 'Read active project-local Creator Codex context; never execution permission'],
  list_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Read bounded Core criterion experience history; no promotion'],
  classify_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Review proposed learning destinations from Core receipts; no facts, promotion or execution granted'],
  capture_learning_proposal: [object({
    proposalKind: { type: 'string', enum: ['core_receipt', 'mission_experience'], description: 'Optional explicit variant discriminator ("core_receipt" or "mission_experience").' },
    sourceId: idStr,
    sourceHash: sha256Str,
    proposalId: idStr,
    missionId: idStr,
    runId: idStr,
    sessionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    epistemicStatus: { type: 'string', enum: ['fact', 'hypothesis'], description: 'Use "fact" (with evidenceRefs) or "hypothesis"; validated_learning cannot be declared by agents.' },
    title: { ...nonEmptyStr, maxLength: 300 },
    summary: { ...nonEmptyStr, maxLength: 2000 },
    attempt: { ...nonEmptyStr, maxLength: 2000 },
    errorObserved: { ...nonEmptyStr, maxLength: 2000 },
    rootCause: { ...nonEmptyStr, maxLength: 2000 },
    fixApplied: { ...nonEmptyStr, maxLength: 2000 },
    reproduction: { ...nonEmptyStr, maxLength: 2000 },
    entityIds: strArr({ maxItems: 32 }),
    evidenceRefs: strArr({ maxItems: 30 }),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, [], {
    oneOf: [
      {
        properties: { proposalKind: { type: 'string', const: 'core_receipt' }, proposalId: sha256Str },
        required: ['sourceId', 'sourceHash', 'proposalId'],
        not: { anyOf: [{ required: ['targetKind'] }, { required: ['epistemicStatus'] }, { required: ['title'] }, { required: ['summary'] }] },
        description: 'Variant A (core_receipt): curate Core learning observation by sourceId + sourceHash + 64-hex proposalId.'
      },
      {
        properties: { proposalKind: { type: 'string', const: 'mission_experience' } },
        required: ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs'],
        not: { anyOf: [{ required: ['sourceId'] }, { required: ['sourceHash'] }] },
        description: 'Variant B (mission_experience): capture structured mission experience (do not include sourceId/sourceHash).'
      }
    ],
    description: 'Persist either a Core-receipt curation (sourceId, sourceHash, proposalId) OR a structured mission experience (targetKind, epistemicStatus, title, summary, evidenceRefs).'
  }), 'Persist a Core-derived or structured mission experience learning proposal for independent Academy review; never auto-promotes.'],
  list_learning_curation: [object({
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0,
    missionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    state: { type: 'string', enum: ['awaiting_review', 'accepted_for_staging', 'candidate_linked', 'tool_linked', 'rejected', 'deferred'] }
  }, []), 'List persisted learning proposals and review states (optionally filtered by missionId/targetKind/state), not active instructions.'],
  get_entity_genealogy: [object({}, []), 'Read exact archived entity-version ancestry graph; no inferred competency or activation.'],
  list_entity_history: [object({}, []), 'List explicitly archived entity versions and declared ancestry; no activation'],
  read_entity_version: [object({ entityId: idStr, version: intGe1 }, ['entityId', 'version']), 'Read hash-bound historical version metadata; no source or inherited competence'],
  inspect_unity_assets: [object({ maxFiles: intGe1, maxBytes: intGe1 }, []), 'Bounded static Unity scene/prefab script-reference inspection; no Editor verification'],
  analyze_impact: [object({ paths: strArr({ minItems: 1 }), missionId: idStr }, ['paths']), 'Oracle: bounded observed change impact, uncertainty and specialist relevance; no write authorization'],
  build_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths']), 'Tear Arcano: selected evidence, mission-scoped competencies, dossiers and progressive continuation within byte budget'],
  verify_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    expectedPackHash: sha256Str,
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths', 'expectedPackHash']), 'Recompute bounded context and reject stale pack hashes; not execution permission'],
  list_missions: [object({ cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }), 'List durable project missions, independent of chat runs'],
  create_mission: [object({
    objective: { ...nonEmptyStr, maxLength: 2000 },
    scope: missionScopeSchema,
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['objective', 'scope', 'idempotencyKey'], {
    examples: [{ objective: 'Implement Pixel Art Studio', scope: { included: ['Assets/Tools'], excluded: [] }, idempotencyKey: 'create-m1' }]
  }), 'Create durable mission; server observes Git baseline; not permission to edit'],
  read_mission: [object({ missionId: idStr }, ['missionId']), 'Read persistent mission and immutable current plan'],
  request_domain_decision_intent: [object({operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile']},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},['operationKind','targetId','targetRevision','reason','idempotencyKey']), 'Prepare a Guild ascension or Council decision; never confirms or grants execution. Core validates the exact operation payload.'],
  request_task_authority_intent: [object({missionId:idStr,taskId:idStr,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','taskId','reason','idempotencyKey']), 'Request a human decision on a current task. Never grants authority, executes a task or confirms a decision.'],
  get_arcane_desk: [object({cursor:idStr,query:{type:'string',maxLength:160}},[]), 'Read bounded project-scoped Desk, attention and search projection. No privileged effect.'],
  get_current_task_intent: [object({missionId:idStr,taskId:idStr},['missionId','taskId']), 'Read latest task intent for current plan; never returns a confirmation nonce.'],
  get_human_intent: [object({intentId:idStr},['intentId']), 'Read the project-scoped intent and its canonical receipt if decided. No human approval capability.'],
  resume_mission: [object({ missionId: idStr }, ['missionId']), 'Read mission, explicit bindings, diagnostics, current baseline and change warning; no implicit rebind'],
  revise_mission_plan: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    expectedVersion: { ...intGe0, description: 'Expected current_plan_version (0 when no plan has been registered yet).' },
    plan: v2MissionPlanSchema,
    reason: { ...nonEmptyStr, maxLength: 500 },
    failedDelegationId: idStr,
    retrospective: { ...bool, description: 'Set true ONLY when recovering an existing mission that has planVersion: null; preserves absence of historical pre-registration.' },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'expectedVersion', 'plan', 'reason', 'idempotencyKey'], {
    examples: [{
      missionId: 'mission-123',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-v1',
      plan: { tasks: [{ id: 'task-1', title: 'Implement feature', weight: 1, dependsOn: [], criteria: [{ id: 'crit-1', description: 'Manual review', type: 'human' }] }] }
    }]
  }), 'Register immutable weighted DAG and criteria; existing criteria cannot be dropped or changed'],
  record_mission_strategy: [object({ missionId: idStr, expectedRevision: intGe0, expectedStrategyHash: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'Current strategyHash from resume_mission/list_mission_strategy; omit or pass null ONLY when no strategy has been recorded yet for this mission.' }, reason: { ...nonEmptyStr, maxLength: 500 }, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'reason', 'idempotencyKey']), 'Journal a current orchestration preview; no dispatch or write authorization'],
  list_mission_strategy: [object({ missionId: idStr, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, ['missionId']), 'Read bounded strategy and replan timeline'],
  bind_mission_session: [object({ missionId: idStr, expectedRevision: intGe0, sessionId: idStr, runId: idStr, replacePrimary: bool, expectedPrimaryVersion: intGe1, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'sessionId', 'idempotencyKey']), 'Explicitly bind session and optionally run; no host-observation inference'],
  branch_mission: [object({ missionId: idStr, objective: { ...nonEmptyStr, maxLength: 2000 }, scope: missionScopeSchema, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'objective', 'scope', 'idempotencyKey']), 'Create child mission with independent scope; not a Git worktree'],
  transition_mission: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    targetState: {
      type: 'string',
      enum: ['preparing', 'planned', 'executing', 'review', 'implemented', 'awaiting_creator', 'blocked', 'suspended', 'validated', 'archived'],
      description: 'Target lifecycle state. Note: "validated" cannot be declared by agents; "archived" requires local_user.'
    },
    reason: { ...nonEmptyStr, maxLength: 500 },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'targetState', 'reason', 'idempotencyKey']), 'Declare mission state; validated is not a client transition'],
  check_mission_criterion: [object({ missionId: idStr, expectedRevision: intGe0, planVersion: intGe1, taskId: idStr, criterionId: idStr, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'planVersion', 'taskId', 'criterionId', 'idempotencyKey']), 'Run exact-file SHA-256 criterion; not general technical validation or promotion'],
  list_mission_results: [object({ missionId: idStr }, ['missionId']), 'Read criterion history tied to immutable plan versions'],
  get_companion_capabilities: [object({}), 'Observe Core protocol/features; host discovery still requires real proof'],
  open_mission_question: [object({
    question: object({
      missionId: idStr,
      planVersion: intGe1,
      taskId: { type: ['string', 'null'], description: 'Required task ID when blocking is true.' },
      context: { ...nonEmptyStr, maxLength: 2000 },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 6,
        items: object({
          id: idStr,
          label: { ...nonEmptyStr, maxLength: 200 },
          impact: { ...nonEmptyStr, maxLength: 600 }
        }, ['id', 'label', 'impact'])
      },
      recommendation: { ...idStr, description: 'Must match one of options[].id.' },
      blocking: bool,
      expiresAt: { type: ['string', 'null'], maxLength: 40, description: 'Optional future ISO-8601 timestamp or null.' }
    }, ['missionId', 'planVersion', 'context', 'options', 'recommendation', 'blocking']),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['question', 'idempotencyKey'], {
    examples: [{
      idempotencyKey: 'q-1',
      question: {
        missionId: 'mission-123',
        planVersion: 1,
        taskId: 'task-1',
        context: 'Choose storage format',
        options: [{ id: 'opt-a', label: 'ScriptableObject', impact: 'Native Unity asset' }, { id: 'opt-b', label: 'JSON', impact: 'Plain text file' }],
        recommendation: 'opt-a',
        blocking: true
      }
    }]
  }), 'Open version-bound creator consultation, not an approval'],
  list_mission_answers: [object({ missionId: idStr, cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['missionId']), 'Read version-bound mission questions and answers; stale responses must not be used'],
  acknowledge_mission_answer: [object({ questionId: idStr, answerId: idStr, sessionId: idStr, planVersion: intGe1, expectedRevision: intGe0, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['questionId', 'answerId', 'sessionId', 'planVersion', 'expectedRevision', 'idempotencyKey']), 'Acknowledge a user answer from an explicitly bound session'],
  inspect_workspace: [object({ paths: strArr({ minItems: 1 }), idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['paths', 'idempotencyKey']), 'Queue bounded read-only file hash inspection; not a checkpoint validation'],
  get_operation: [object({ operationId: idStr }, ['operationId']), 'Read a durable operation in this project'],
  cancel_operation: [object({ operationId: idStr, expectedRevision: intGe0 }, ['operationId', 'expectedRevision']), 'Cancel pending operation or fence a running read-only result'],
  start_run: [object({ ...context, title: nonEmptyStr }, ['sessionId', 'runId', 'agentDefinitionId']), 'Start declared execution'],
  finish_run: [object({
    ...context,
    status: { type: 'string', enum: ['finished', 'failed'], description: 'Terminal status of the declared run ("finished" or "failed").' },
    summary: nonEmptyStr
  }, ['sessionId', 'runId', 'status'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'Completed implementation' }]
  }), 'End declared execution; not independently verified'],
  get_mission: [object({}), 'Project mission projection'],
  register_plan: [object({ ...context, plan: v1RunPlanSchema }, ['sessionId', 'runId', 'plan'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } }]
  }), 'Register versioned weighted V1 run plan (distinct from V2 revise_mission_plan)'],
  report_checkpoint: [object({
    ...context,
    checkpoint: object({
      milestoneId: idStr,
      planVersion: intGe1,
      status: { type: 'string', enum: ['completed', 'reopened'] }
    }, ['milestoneId', 'planVersion', 'status']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['sessionId', 'runId', 'taskId', 'checkpoint'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', taskId: 'task-1', checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' }, evidenceRefs: ['test-run-1'] }]
  }), 'Report checkpoint; not independent validation'],
  report_incident: [object({
    ...context,
    incident: object({
      id: idStr,
      status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'], description: 'New incidents must begin as "reported".' },
      title: str,
      summary: str,
      dossier: str,
      evidence: strArr({ description: 'Required when status is cause_confirmed or later.' }),
      causeHypothesis: str,
      causeConfirmed: str,
      fix: str,
      test: str,
      prevention: str,
      linkedDecrees: strArr(),
      linkedCheckers: strArr(),
      occurrence: object({
        occurrenceId: idStr,
        fingerprint: str,
        steps: str,
        expected: str,
        observed: str,
        environment: str,
        revision: str
      }, [], { additionalProperties: true })
    }, ['id', 'status'], { additionalProperties: true })
  }, ['incident']), 'Record versioned incident with evidence'],
  propose_candidate: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      alternatives: {
        oneOf: [nonEmptyStr, { type: 'array', items: nonEmptyStr, minItems: 1 }],
        description: 'Evaluated alternatives before proposing a new candidate (non-empty string or array of strings).'
      },
      version: intGe1,
      packageHash: str,
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree', 'grimoire', 'specialist'] },
      missionId: idStr,
      experienceProposalId: str
    }, ['candidateId', 'title', 'reason', 'alternatives'], { additionalProperties: true })
  }, ['candidate', 'agentDefinitionId'], {
    examples: [{
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: { candidateId: 'artifice-pixel-art', title: 'Pixel Art Specialist', reason: 'Dedicated Runtime/Editor split', alternatives: 'Expand artifice-editor-visual-tooling' }
    }]
  }), 'Propose candidate, not activation'],
  prepare_candidate: [object({
    ...context,
    spec: object({
      candidateId: idStr,
      role: { type: 'string', enum: ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree'] },
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree'] },
      title: nonEmptyStr,
      description: str,
      objective: str,
      reason: str,
      scope: { type: 'string', enum: ['project', 'general'] },
      paths: strArr(),
      competencies: strArr(),
      triggers: strArr(),
      whenToUse: strArr(),
      whenNotToUse: strArr(),
      exclusions: strArr(),
      systems: strArr(),
      keySymbols: strArr(),
      preconditions: strArr(),
      procedure: strArr(),
      contractsToPreserve: strArr(),
      requiredVerifications: strArr(),
      mandatoryCheckers: strArr(),
      acceptanceCriteria: strArr(),
      acceptance: { oneOf: [str, strArr()] },
      architecturalContext: strArr(),
      extensionStrategy: strArr(),
      knownPitfalls: strArr(),
      limitationsAndEscalation: strArr(),
      concreteScenarios: { type: 'array', items: { oneOf: [str, openObject({ situation: str, validAction: str, invalidAction: str })] } },
      evidenceIds: strArr(),
      rollbackPlan: str,
      dossier: str,
      responsibilities: strArr(),
      dependencies: strArr(),
      risks: strArr()
    }, ['candidateId', 'role'], { additionalProperties: true })
  }, ['spec']), 'Prepare deterministic candidate package in local staging'],
  get_candidate_diff: [object({ candidateId: idStr, version: intGe1 }, ['candidateId']), 'Preview staged candidate manifest and diff'],
  record_review: [object({
    ...context,
    review: object({
      candidateId: idStr,
      version: intGe1,
      packageHash: str,
      expectedCandidateRevision: intGe1,
      decision: { type: 'string', enum: ['recommend_approve', 'recommend_reject'] },
      reason: nonEmptyStr
    }, ['candidateId', 'decision', 'reason']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['review', 'agentDefinitionId', 'evidenceRefs']), 'Record review declaration (reviewer differs from proposer); not native independence proof. Successors require exact revision, version and package hash.'],
  record_candidate_trial: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      summary: str,
      suiteId: idStr
    }, ['candidateId'], { additionalProperties: true }),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Record candidate trial'],
  record_candidate_install: [object({
    ...context,
    candidate: object({ candidateId: idStr, version: intGe1, packageHash: str }, ['candidateId']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Local-user-only declaration: agents cannot claim installation; use local Academy install (/api/academy/install).'],
  record_decree: [object({
    ...context,
    decree: object({
      id: idStr,
      version: intGe1,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      status: { type: 'string', enum: ['draft', 'review', 'active', 'superseded', 'retired'], description: 'Agents may declare "draft" or "review"; active/superseded/retired require local user evidence.' }
    }, ['id', 'version', 'title', 'reason', 'status'])
  }, ['decree']), 'Propose versioned decree draft or review'],
  list_answers: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'Poll user answers at checkpoint; does not resume executor'],
  acknowledge_answer: [object({
    ...context,
    question: object({
      questionId: idStr,
      answerEventId: idStr
    }, ['questionId', 'answerEventId'])
  }, ['sessionId', 'runId', 'question']), 'Acknowledge one specific delivered answer'],
  list_open_questions: [object({}), 'List pending decisions'],
  list_pending_by_run: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'List pending questions and help requests scoped to a specific run'],
  open_question: [object({
    ...context,
    question: object({
      questionId: idStr,
      context: nonEmptyStr,
      planVersion: intGe1,
      blocking: bool,
      options: { type: 'array', items: { oneOf: [str, openObject({ id: idStr, label: str, impact: str })] } },
      recommendation: str,
      author: str,
      attempts: intGe0,
      impact: str,
      paths: strArr(),
      deadline: str
    }, ['questionId', 'context', 'planVersion'])
  }, ['question', 'sessionId', 'runId']), 'Register question without waiting'],
  list_help_requests: [object({ state: { type: 'string', enum: ['open', 'opinions_recorded', 'resolved', 'rejected'] } }, []), 'List help requests and council opinions'],
  request_help: [object({
    ...context,
    help: object({
      helpId: idStr,
      problem: nonEmptyStr,
      requestType: { type: 'string', enum: ['opinion', 'review', 'implementation'] },
      context: str,
      tried: str,
      suggestedSpecialist: idStr,
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      missionId: idStr
    }, ['helpId', 'problem'])
  }, ['help', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'artifice-ui', help: { helpId: 'help-1', problem: 'Clarify contract ownership', requestType: 'opinion' } }]
  }), 'Open structured help request (read-only opinion by default; never spawns new agents)'],
  record_opinion: [object({
    ...context,
    opinion: object({
      helpId: idStr,
      recommendation: nonEmptyStr,
      author: idStr,
      divergence: str,
      alternatives: { oneOf: [str, strArr()] },
      provenanceKind: { type: 'string', enum: ['skill_consultation', 'knowledge_retrieval', 'simulated_by_primary_agent', 'distinct_agent_opinion', 'real_delegation', 'verified_execution'] },
      missionId: idStr
    }, ['helpId', 'recommendation']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['opinion', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guardiao-contratos', opinion: { helpId: 'help-1', recommendation: 'Keep boundary explicit', divergence: 'Avoid shared mutable state' }, evidenceRefs: ['docs/dossier.md'] }]
  }), 'Record specialist opinion or divergence in council'],
  record_resolution: [object({
    ...context,
    agentDefinitionId: {
      ...idStr,
      description: 'Must be an authorized coordinator ("guild.archmage" or "abelha-rainha") when declared by an agent.'
    },
    resolution: object({
      helpId: idStr,
      decision: nonEmptyStr,
      reason: nonEmptyStr,
      author: idStr,
      missionId: idStr
    }, ['helpId', 'decision', 'reason']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['resolution', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', resolution: { helpId: 'help-1', decision: 'accept_recommendation', reason: 'Preserves boundary contract' }, evidenceRefs: ['help-1'] }]
  }), 'Record coordinator council resolution with author and reason (requires agentDefinitionId: "guild.archmage" or "abelha-rainha")'],
  buscar_conhecimento: [object({ query: str, limit: { type: 'integer', minimum: 1, maximum: 100 }, types: strArr(), paths: strArr(), system: str, status: str, scope: str, includeRetired: bool }, ['query']), 'Search bounded local knowledge'],
  ler_conhecimento: [object({ id: str, version: str, section: str, maxBytes: { type: 'integer', minimum: 128, maximum: 131072 } }, ['id']), 'Read bounded knowledge by ID and optional section'],
  get_system_context: [object({ system: str, paths: strArr(), maxBytes: { type: 'integer', minimum: 128, maximum: 131072 }, includeIncidents: bool }, []), 'Return minimal curated context for a system within byte budget'],
  search_incidents: [object({
    query: str,
    status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'] },
    dossier: str
  }, []), 'Search recorded incidents separating proven fixes from hypotheses'],
  listar_resumos_desatualizados: [object({ base: str }), 'Compare changed paths to dossiers'],
  registrar_revisao_sistema: [object({ ...context, id: idStr, evidenceRefs: strArr({ minItems: 1, maxItems: 30 }) }, ['id', 'agentDefinitionId', 'evidenceRefs']), 'Record dossier review and actual Git baseline without overwriting original dossier'],
  sugerir_verificadores: [object({
    paths: strArr(),
    detailed: bool,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    closing: bool
  }, ['paths']), 'Suggest checks by affected paths with valid recommendedScope and constraints'],
  executar_verificador: [object({
    ...context,
    id: { ...idStr, description: 'Canonical checker ID or alias (e.g. "unity-duplicate-guid", "knowledge-integrity").' },
    scope: strArr({ description: 'Optional project-relative scope paths within the checker allowedRoots (use recommendedScope from sugerir_verificadores).' }),
    timeoutMs: { type: 'integer', minimum: 500, maximum: 180000 },
    batchMethod: str,
    testFilter: str,
    testMode: { type: 'string', enum: ['EditMode', 'PlayMode', 'All'] },
    bindCheckpoint: object({
      sessionId: idStr,
      runId: idStr,
      taskId: idStr,
      planVersion: intGe1,
      milestoneId: idStr,
      expectedFingerprint: str,
      expectedCheckerId: idStr,
      expectedCheckerVersion: intGe1,
      expectedScope: strArr()
    }, ['sessionId', 'runId', 'taskId', 'planVersion', 'milestoneId'])
  }, ['id']), 'Run allowlisted read-only checker via authenticated local service'],
  record_delegation: [object({
    ...context,
    delegation: object({
      reason: nonEmptyStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      paths: strArr({ minItems: 1 }),
      depth: { type: 'integer', const: 1 },
      corrections: { type: 'integer', minimum: 0, maximum: 2 },
      specialistId: idStr
    }, ['reason', 'goal', 'acceptance', 'paths'], { additionalProperties: true })
  }, ['delegation']), 'Record delegation contract, not execution'],
  suggest_specialist: [object({
    paths: strArr(),
    system: str,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    competencies: strArr(),
    estimatedSize: { type: 'string', enum: ['small', 'medium', 'large'] }
  }, []), 'Suggest specialist deterministically with reasons and minimal context'],
  list_delegations: [object({
    state: { type: 'string', enum: ['planned', 'queued', 'reserved', 'running_declared', 'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'] },
    missionId: idStr
  }, []), 'List active and historical cooperative task delegations'],
  reserve_task: [object({
    contract: object({
      taskId: idStr,
      specialistId: idStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      delegationId: idStr,
      missionId: idStr,
      planVersion: intGe1,
      paths: strArr(),
      readScope: strArr(),
      writeScope: strArr(),
      depth: { type: 'integer', const: 1 },
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      prerequisites: strArr(),
      contextRefs: strArr(),
      deliverables: strArr(),
      parentRunId: idStr
    }, ['taskId', 'specialistId', 'goal', 'acceptance'])
  }, ['contract']), 'Reserve cooperative task lease enforcing worker and write-scope limits'],
  prepare_delegation_handoff: [object({
    missionId:idStr,delegationId:idStr,leaseId:idStr,fencingEpoch:intGe1,expectedRevision:intGe1,expectedMissionRevision:intGe0,expectedPlanHash:sha256Str,sessionId:idStr,runId:idStr
  },['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']), 'Prepare a durable read-only cooperative handoff from the current reservation and explicit mission/session/run binding; never launches an agent or grants write access'],
  renew_task_lease: [object({ delegationId: idStr, leaseId: idStr, fencingEpoch: intGe1, expectedRevision: intGe1 }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Renew an active cooperative task lease'],
  release_task: [object({
    delegationId: idStr,
    leaseId: idStr,
    fencingEpoch: intGe1,
    expectedRevision: intGe1,
    state: { type: 'string', enum: ['review', 'failed', 'cancelled'] },
    reason: str
  }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Release cooperative task lease'],
  record_task_result: [object({
    delegationId: idStr,
    result: object({
      state: { type: 'string', enum: ['running_declared', 'waiting', 'review', 'failed', 'cancelled'] },
      leaseId: idStr,
      fencingEpoch: intGe1,
      expectedRevision: intGe1,
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      evidenceRefs: strArr({ maxItems: 30 }),
      summary: str
    }, ['state', 'leaseId', 'fencingEpoch', 'expectedRevision'], { additionalProperties: true })
  }, ['delegationId', 'result']), 'Record a task result claim with leaseId, fencingEpoch and expectedRevision; validated is not a reportable state'],
  get_metrics: [object({ optIn: bool }, []), 'Read aggregated mechanical project metrics; unobserved values and tokens marked unavailable (null)'],
  record_outcome: [object({ runId: idStr, taskId: idStr, knowledgeId: idStr, checkerExecutionId: idStr, useful: bool, falsePositive: bool, note: str, hostTokens: { type: 'number', minimum: 0 } }, []), 'Record declared utility or false-positive outcome without storing prompts'],
  discover_project: [object({
    inventoryOnly: bool,
    rootScopes,
    focusPaths: strArr(),
    stage: { type: 'string', enum: ['overview', 'systems', 'docs', 'agents', 'dependencies', 'evidence', 'git', 'risks', 'full'] },
    page: intGe1,
    pageSize: { type: 'integer', minimum: 1, maximum: 50 },
    maxFiles: intGe1,
    maxBytesPerFile: intGe1,
    maxTotalReadBytes: intGe1,
    useCache: bool
  }, []), 'Start with inventoryOnly:true for metadata-only root/child summaries; then declare rootScopes with rationale and existing evidence paths, optional systemName for authored roots, and focusPaths. Query stages with pagination.'],
  begin_foundation_guidance: [object({
    refresh: bool,
    expectedGuidanceHash: str,
    requireGuildPlan: { ...bool, description: 'Require evidenced pre-composition guild planning' },
    requireQualityRubric: { ...bool, description: 'For a new V5 guided Foundation, require the operational entity rubric as an additional deterministic approval gate. Does not certify intellectual quality.' }
  }), 'Start or resume durable metadata inventory, no source reads. Refresh only with current guidance hash.'],
  get_foundation_guidance: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, maxBytes: intGe1, full: bool }, []), 'Read the durable inventory and scope planning stage, ID and hash (compact paginated by default).'],
  submit_foundation_guidance: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    inventoryHash: sha256Str,
    rootScopes,
    focusPaths: { type: 'array', items: str, maxItems: 32 },
    maxTotalReadBytes: { type: 'integer', minimum: 128, maximum: 2097152 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
    summary: str,
    preserveInvestigation: { ...bool, description: 'For uncomposed guidance, verify and retain the cumulative ledger and its budgets while revising named scopes.' }
  }, ['guidanceId', 'expectedGuidanceHash', 'inventoryHash', 'rootScopes', 'focusPaths', 'summary']), 'Persist Archmage scope classifications with existing evidence files, exact inventory hash and bounded budget. Inspect inventory subdomainLeads and use nested named scopes where justified. To refine an existing uncomposed plan without discarding its investigation, set preserveInvestigation:true; prepare a new guild plan afterward.'],
  advance_foundation_investigation: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Persist another bounded investigation round of previously unsampled project sources, using current guidance CAS. Up to eight rounds / 16 MiB; no source text stored. Review gaps before planning guild.'],
  prepare_foundation_guild_plan: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Investigate the persisted scope and store an evidence-bound system summary for explicit V4 guild planning; does not compose.'],
  submit_foundation_guild_plan: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    discoveryDigest: sha256Str,
    validateOnly: { ...bool, description: 'Validate complete ownership and evidence without persisting the plan or changing the guidance hash.' },
    groups: {
      type: 'array',
      maxItems: 64,
      items: object({
        id: { ...str, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$', description: 'New group must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$; for reuseExisting:true use the exact existingCandidates ID. IDs must be unique; narrative IDs are forbidden.' },
        name: { ...str, minLength: 1, maxLength: 100 },
        systemIds: { type: 'array', items: str, minItems: 1, uniqueItems: true },
        justification: { ...str, minLength: 1, maxLength: 2000 },
        evidenceRefs: { type: 'array', items: str, minItems: 1, description: 'Observed source paths within the group, at least one per system.' },
        reuseExisting: bool
      }, ['id', 'name', 'systemIds', 'justification', 'evidenceRefs'])
    }
  }, ['guidanceId', 'expectedGuidanceHash', 'discoveryDigest', 'groups']), 'Assign every significant system to exactly one coherent artifice group, citing observed source paths for each system. New IDs MUST match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (e.g. artifice-combat). To preserve a listed existingCandidates owner, use its exact id and reuseExisting:true within its existing declared paths. No permission or materialization granted.'],
  propose_foundation: [object({ guidanceId: idStr, guidanceHash: sha256Str, rootScopes, focusPaths: strArr(), force: bool, maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Start or resume Foundation with the reviewed rootScopes and focusPaths from discovery; no gameplay changes. For an existing unmaterialized session, force:true regenerates only if no accepted revisions.'],
  queue_foundation_revision: [object({ requestKey: nonEmptyStr, revision: revisionSchema }, ['requestKey', 'revision']), 'Queue a durable revision or dry run; returns jobId immediately. Poll get_foundation_revision_job, includeResult only when complete. Same requestKey is idempotent; never blind-retry after timeout.'],
  get_foundation_revision_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Read job progress, timings, durable receipt or error. includeResult:true returns the full revision result.'],
  cancel_foundation_revision_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued (not running) revision in this project.'],
  revise_foundation_proposal: [revisionSchema, 'Validate or apply a transactional semantic revision. Set dryRun:true for a non-persistent preview. Canonical semantic review fields: summary, scenarios, evidenceRefs, gaps; status reviewed or limited. Invalid operations reject the entire batch.'],
  get_foundation_status: [object({ full: bool }, []), 'Inspect compact Foundation Ritual summary (<=32 KiB by default), counts, gaps, hashes and pagination cursors.'],
  get_foundation_section: [object({
    section: { type: 'string', enum: ['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings'] },
    cursor: { type: ['string', 'number'] },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 },
    versionHash: str
  }, ['section']), 'Read origin-paginated Foundation section items bounded by count and bytes, bound to versionHash.'],
  get_foundation_entity_detail: [object({ entityId: str, entityKind: { type: 'string', enum: ['specialist', 'skill', 'dossier', 'contract', 'review', 'artifact'] }, maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 } }, ['entityId']), 'Read bounded detail for a single Foundation entity by ID without fetching full session payload.'],
  get_foundation_diff: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated Foundation revision history summary.'],
  queue_foundation_job: [object({
    jobKind: { type: 'string', enum: ['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery'] },
    requestKey: nonEmptyStr,
    payload: openObject({
      guidanceId: idStr,
      guidanceHash: sha256Str,
      expectedGuidanceHash: sha256Str,
      expectedProposalHash: sha256Str,
      dryRun: bool,
      forceRecompute: bool,
      selection: openObject({}, []),
      summary: str,
      allowMaterialized: bool,
      invalidateApproval: bool,
      historicalProjectIds: strArr(),
      reuseHistoricalReviews: bool,
      maxFiles: intGe1,
      maxTotalReadBytes: intGe1
    }, [], { description: 'Job-kind-specific parameters (e.g. guidanceId/expectedGuidanceHash for investigation/composition, revision fields for revision, summary/reuseHistoricalReviews for recovery).' }),
    dryRun: bool,
    expectedProposalHash: sha256Str,
    expectedGuidanceHash: sha256Str,
    dryRunReceiptId: idStr
  }, ['jobKind', 'requestKey', 'payload']), 'Enqueue a durable Foundation worker job with fast-fail validation and requestKey idempotency.'],
  get_foundation_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Inspect durable Foundation job phase, progress, receipt or error.'],
  cancel_foundation_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued Foundation job (refuses safely during atomic commit phase).'],
  get_foundation_telemetry: [object({ limit: { type: 'integer', minimum: 1, maximum: 500 } }, []), 'Read non-sensitive Foundation latency, byte, and cache hit/miss telemetry.'],
  get_arcane_world_layout: [object({}, []), 'Read persisted Arcane Library geometry for the authorized project. No generation, writes, or inferred live activity.'],
  get_foundation_preview: [object({}, []), 'Preview exact planned writes, base hashes and customization conflicts before approval'],
  read_foundation_preview_artifact: [object({ path: nonEmptyStr, expectedProposalHash: sha256Str, expectedPreviewHash: sha256Str, offset: intGe0, limit: { type: 'integer', minimum: 2, maximum: 16000 } }, ['path', 'expectedProposalHash', 'expectedPreviewHash']), 'Read full planned artifact content in bounded pages, bound to exact current proposal and preview hashes. Use nextOffset until null; no writes or arbitrary file reads.'],
  get_foundation_quality: [object({ full: bool, recompute: bool, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect Foundation Quality Gates report (compact paginated projection <=32 KiB by default; pass full:true for raw full report or recompute:true to re-evaluate)'],
  read_regeneration_learning: [object({ path: nonEmptyStr, offset: intGe0 }, ['path']), 'Read a prior learning artifact from the regeneration inventory in bounded pages'],
  review_regeneration_learning: [object({
    planId: idStr,
    reviews: {
      type: 'array',
      items: object({
        path: nonEmptyStr,
        baseHash: sha256Str,
        nextHash: sha256Str,
        disposition: { type: 'string', enum: ['integrated', 'superseded', 'preserve'] },
        summary: nonEmptyStr,
        consulted: {
          type: 'array',
          items: object({ path: nonEmptyStr, hash: sha256Str }, ['path', 'hash'])
        },
        evidence: str
      }, ['path', 'baseHash', 'nextHash', 'disposition', 'summary'])
    }
  }, ['planId', 'reviews']), 'Record reconciliation of prior learning against exact artifact hashes; never authorizes installation'],
  list_learning_events: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated learning history: Academy changes, incidents, dossier reviews, checks and entity use'],
  read_previous_foundation_review: [object({ offset: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect prior archived semantic review records and current target hashes, paginated; no approval'],
  reconcile_previous_foundation_review: [object({
    expectedProposalHash: sha256Str,
    expectedArchiveHash: sha256Str,
    expectedReviewHash: sha256Str,
    reviews: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: object({
        entityId: str,
        recordHash: str,
        disposition: { type: 'string', enum: ['integrated', 'historical_only'] },
        reason: str,
        targetEntityId: str,
        targetRecordHash: str
      }, ['entityId', 'recordHash', 'disposition', 'reason'])
    }
  }, ['expectedProposalHash', 'expectedArchiveHash', 'expectedReviewHash', 'reviews']), 'Reconcile archived V4 reviews against current reviewed evidence; historical_only retains record without claiming incorporation. No approval.'],
  list_learning_archives: [object({}, []), 'List historical foundation snapshots'],
  read_learning_archive: [object({ archiveId: idStr, path: nonEmptyStr, offset: intGe0 }, ['archiveId', 'path']), 'Read an archived prior artifact or @previous-proposal in bounded pages'],
  get_regeneration_plan: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, full: bool }, []), 'Read the current isolated regeneration candidate (compact paginated by default) for semantic review without replacing it'],
  plan_foundation_regeneration: [object({ maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Inspect existing foundation entities, compare with current evidence and preview selective regeneration diff/conflicts'],
  record_entity_usage: [object({
    ...context,
    entityId: idStr,
    entityVersion: {
      oneOf: [intGe1, { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$' }],
      description: 'Positive integer (>= 1) or canonical semver string (e.g. "1.0.0").'
    },
    entityHash: nonEmptyStr,
    executionMode: { type: 'string', enum: ['skill_reference_only', 'native_subagent', 'primary_agent_role', 'service_checker_role', 'local_service_allowlisted'] },
    entityKind: { type: 'string', enum: ['skill', 'skill_only', 'specialist', 'agent', 'guardian', 'sentinel', 'primary_agent_role'] },
    summary: str
  }, ['sessionId', 'runId', 'entityId', 'entityHash']), 'Record usage of a skill or specialist definition bound to its version and hash'],
  get_architecture_map: [object({}, []), 'Consult project architecture dependency map (nodes, typed edges and investigation state)'],
  run_reconnaissance: [object({}, []), 'Group incremental architectural changes and stale dossier signals into checkpoint recommendations'],
  simulate_foundation_routing: [object({
    cases: {
      type: 'array',
      items: object({
        id: idStr,
        category: str,
        prompt: nonEmptyStr,
        expectedOwnerId: str,
        expectedEscalation: str,
        ambiguous: bool,
        ambiguousCase: bool
      }, ['prompt'], { additionalProperties: true })
    }
  }, []), 'Simulate prompt routing against proposed specialists, OwnershipScopes, triggers and Council escalation rules before approval'],
  recover_foundation_session: [object({ requestKey: str, expectedProposalHash: sha256Str, dryRunReceiptId: idStr, summary: str, dryRun: bool, invalidateApproval: bool, historicalProjectIds: strArr(), reuseHistoricalReviews: bool }, []), 'Queue an async durable Foundation recovery job (returns jobId immediately; poll get_foundation_job for phase telemetry, migrationReceipt and result without timeout)'],
  list_foundation_risks: [object({
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    report: bool,
    limit: { type: 'integer', minimum: 1, maximum: 200 },
    offset: intGe0
  }, []), 'List persistent sanitized Foundation risks and opportunities'],
  record_foundation_risk: [object({
    action: { type: 'string', enum: ['upsert', 'transition'] },
    riskId: idStr,
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    category: str,
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    ownerId: idStr,
    systemId: idStr,
    title: str,
    summary: str,
    rationale: str,
    evidenceRefs: strArr({ maxItems: 32 }),
    seedFromProposal: bool,
    expectedUpdatedAt: str
  }, []), 'Record a new open reported Foundation risk or seed known findings. Creator decisions require local authority; deterministic risks are controlled only by the Core checker.'],
  get_project_activation: [object({}, []), 'Inspect project activation and local consent status with compact resume hint (never returns secrets)'],
  request_project_consent: [object({ ttlSeconds: { type: 'integer', minimum: 60, maximum: 3600 } }, []), 'Request human local consent for the current project without self-approving or exposing tokens'],
  propose_incremental_evolution: [object({
    targetPaths: strArr({ minItems: 1, maxItems: 50 }),
    missionId: idStr,
    reason: { ...nonEmptyStr, maxLength: 1000 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 2000 },
    maxTotalReadBytes: { type: 'integer', minimum: 1024, maximum: 2097152 }
  }, ['targetPaths'], {
    examples: [{ targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'], reason: 'Resolve gap:unmapped-impact with comparative specialist options' }]
  }), 'Inspect an unmapped or new domain incrementally and propose comparative Foundation evolution options without altering materialized entities'],
  list_incremental_evolutions: [object({
    state: { type: 'string', enum: ['proposed', 'applied', 'rejected'] },
    missionId: idStr,
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0
  }, []), 'List incremental Foundation evolution proposals and their localized deltas']
};
},action:{type:'string',enum:['pause','resume','review']},reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','expectedSnapshotHash','action','reason','idempotencyKey']), 'Journal mission checkpoint; resume requires local authority and reconciled effects.'],
  escalate_expedition: [object({missionId:idStr,expectedSnapshotHash:{...str,pattern:'^[a-f0-9]{64}object({ missionId: idStr }, ['missionId']), 'Prepare current Core DAG and adaptive Oracle/team recommendations, without dispatch or write authorization'],
  spawn_temporary_mage: [object({temporaryId:idStr,missionId:idStr,role:idStr,paths:strArr({minItems:1,maxItems:20}),competencies:strArr({maxItems:20}),parentDefinitionId:idStr,budget:object({maxTasks:{type:'integer',minimum:1,maximum:20},maxRuns:{type:'integer',minimum:1,maximum:10},expiresAt:str},['maxTasks','maxRuns']),reason:{...nonEmptyStr,maxLength:500}},['temporaryId','missionId','paths','budget','reason']), 'Prepare a temporary scoped cooperative reference in a current durable mission. No host invocation. maxRuns counts reservation attempts, not provider usage.'],
  list_temporary_mages: [object({missionId:idStr},['missionId']), 'Read temporary mage definitions, reservation limits and preserved experiences for a mission.'],
  record_temporary_mage_experience: [object({temporaryId:idStr,runId:idStr,summary:{...nonEmptyStr,maxLength:1000},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','summary','evidenceRefs']), 'Preserve experience linked to actual scoped Core receipts; does not prove native invocation.'],
  archive_temporary_mage: [object({temporaryId:idStr,expectedRevision:intGe1,reason:{...nonEmptyStr,maxLength:500}},['temporaryId','expectedRevision','reason']), 'Archive a temporary reference after releasing cooperative reservations.'],
  propose_temporary_mage_ascension: [object({temporaryId:idStr,expectedRevision:intGe1,targetPermanentId:idStr,reason:{...nonEmptyStr,maxLength:800},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','expectedRevision','targetPermanentId','reason','evidenceRefs']), 'Prepare supervised ascension from preserved experience. No installation or native activation.'],
  open_council_request: [object({requestId:idStr,missionId:idStr,taskId:idStr,blocking:bool,tier:{type:'string',enum:['consultation','assistance','technical','supreme']},requesterId:idStr,question:{...nonEmptyStr,maxLength:1500},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','missionId','tier','requesterId','question']), 'Register a Council consultation for the current mission plan. Requester ID is declared, not native identity proof. Stable requestId required.'],
  list_council_requests: [object({missionId:idStr,limit:{type:'integer',minimum:1,maximum:100}},['missionId']), 'Read project-scoped Council requests; no authority grant or automatic dispatch'],
  submit_council_opinion: [object({requestId:idStr,expectedRevision:intGe0,authorId:idStr,sessionId:idStr,runId:idStr,recommendation:{...nonEmptyStr,maxLength:1500},divergence:{...nonEmptyStr,maxLength:1000},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','expectedRevision','authorId','recommendation']), 'Record an advisory opinion; project-agent token cannot establish independent reviewer identity. Final decision remains local-user-only.'],
  propose_engineering_tool_use: [object({
    useId: idStr,
    missionId: idStr,
    planVersion: intGe1,
    planHash: sha256Str,
    toolId: idStr,
    toolVersion: intGe1,
    packageHash: sha256Str,
    input: openObject({}, [], { description: 'Input arguments conforming to the staged tool manifest.inputSchema (inspect via read_engineering_tool).' }),
    purpose: nonEmptyStr
  }, ['useId', 'missionId', 'planVersion', 'planHash', 'toolId', 'toolVersion', 'packageHash', 'input', 'purpose']), 'Propose one bounded pure tool use; independent local-user review and execution required'],
  read_engineering_tool_use: [object({ useId: idStr }, ['useId']), 'Read exact mission tool request and receipt; no execution authority'],
  list_engineering_tool_reuse: [object({ toolId: idStr, version: intGe1, packageHash: sha256Str }, ['toolId', 'version', 'packageHash']), 'List exact-version observed use receipts; no host invocation inference'],
  read_adopted_global_summary: [object({ globalId: idStr, version: intGe1 }, ['globalId', 'version']), 'Read only an explicitly adopted, non-revoked generalized advisory summary; never raw origin or executable instructions'],
  list_engineering_tools: [object({}, []), 'List staged engineering tool versions; no execution authorization'],
  stage_engineering_tool: [object({
    expectedVersion: intGe0,
    manifest: object({
      toolId: idStr,
      title: { ...nonEmptyStr, maxLength: 120 },
      purpose: { ...nonEmptyStr, maxLength: 1000 },
      runtime: { type: 'string', enum: ['node', 'python', 'dotnet'] },
      entrypoint: { ...nonEmptyStr, maxLength: 300 },
      origin: { ...nonEmptyStr, maxLength: 500 },
      license: { ...nonEmptyStr, maxLength: 120 },
      dependencies: {
        type: 'array',
        maxItems: 23,
        items: object({ path: nonEmptyStr, sha256: sha256Str }, ['path', 'sha256'])
      },
      permissions: object({
        readPaths: strArr({ maxItems: 32 }),
        writePaths: strArr({ maxItems: 32 }),
        network: { type: 'boolean', const: false, description: 'Network must be false for staged tools.' }
      }, ['readPaths', 'writePaths', 'network']),
      risk: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
      timeoutMs: { type: 'integer', minimum: 50, maximum: 120000 },
      maxMemoryMiB: { type: 'integer', minimum: 16, maximum: 4096 },
      inputSchema: toolJsonSchemaNode,
      outputSchema: toolJsonSchemaNode,
      tests: { type: 'array', items: nonEmptyStr, minItems: 1, maxItems: 16 }
    }, ['toolId', 'title', 'purpose', 'runtime', 'entrypoint', 'origin', 'license', 'dependencies', 'permissions', 'risk', 'timeoutMs', 'maxMemoryMiB', 'inputSchema', 'outputSchema', 'tests']),
    files: {
      type: 'array',
      minItems: 1,
      maxItems: 24,
      items: object({ path: nonEmptyStr, sha256: sha256Str, content: str }, ['path', 'sha256', 'content'])
    }
  }, ['expectedVersion', 'manifest', 'files']), 'Stage immutable explicit source data for review; no execution, promotion or permissions'],
  read_engineering_tool: [object({ toolId: idStr, version: intGe1 }, ['toolId', 'version']), 'Read and verify explicit staged tool metadata; source review local user only'],
  list_research: [object({}, []), 'Read bounded Scriptorium queue and local reservation budget'],
  request_research: [object({ researchId: idStr, question: nonEmptyStr, impact: num, units: num, validUntil: nonEmptyStr }, ['researchId', 'question', 'impact', 'units', 'validUntil']), 'Queue research proposal; does not launch host or reserve resources'],
  read_research: [object({ researchId: idStr }, ['researchId']), 'Read reported research sources as unvalidated hypotheses'],
  get_creator_codex: [object({}, []), 'Read active project-local Creator Codex context; never execution permission'],
  list_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Read bounded Core criterion experience history; no promotion'],
  classify_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Review proposed learning destinations from Core receipts; no facts, promotion or execution granted'],
  capture_learning_proposal: [object({
    proposalKind: { type: 'string', enum: ['core_receipt', 'mission_experience'], description: 'Optional explicit variant discriminator ("core_receipt" or "mission_experience").' },
    sourceId: idStr,
    sourceHash: sha256Str,
    proposalId: idStr,
    missionId: idStr,
    runId: idStr,
    sessionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    epistemicStatus: { type: 'string', enum: ['fact', 'hypothesis'], description: 'Use "fact" (with evidenceRefs) or "hypothesis"; validated_learning cannot be declared by agents.' },
    title: { ...nonEmptyStr, maxLength: 300 },
    summary: { ...nonEmptyStr, maxLength: 2000 },
    attempt: { ...nonEmptyStr, maxLength: 2000 },
    errorObserved: { ...nonEmptyStr, maxLength: 2000 },
    rootCause: { ...nonEmptyStr, maxLength: 2000 },
    fixApplied: { ...nonEmptyStr, maxLength: 2000 },
    reproduction: { ...nonEmptyStr, maxLength: 2000 },
    entityIds: strArr({ maxItems: 32 }),
    evidenceRefs: strArr({ maxItems: 30 }),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, [], {
    oneOf: [
      {
        properties: { proposalKind: { type: 'string', const: 'core_receipt' }, proposalId: sha256Str },
        required: ['sourceId', 'sourceHash', 'proposalId'],
        not: { anyOf: [{ required: ['targetKind'] }, { required: ['epistemicStatus'] }, { required: ['title'] }, { required: ['summary'] }] },
        description: 'Variant A (core_receipt): curate Core learning observation by sourceId + sourceHash + 64-hex proposalId.'
      },
      {
        properties: { proposalKind: { type: 'string', const: 'mission_experience' } },
        required: ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs'],
        not: { anyOf: [{ required: ['sourceId'] }, { required: ['sourceHash'] }] },
        description: 'Variant B (mission_experience): capture structured mission experience (do not include sourceId/sourceHash).'
      }
    ],
    description: 'Persist either a Core-receipt curation (sourceId, sourceHash, proposalId) OR a structured mission experience (targetKind, epistemicStatus, title, summary, evidenceRefs).'
  }), 'Persist a Core-derived or structured mission experience learning proposal for independent Academy review; never auto-promotes.'],
  list_learning_curation: [object({
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0,
    missionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    state: { type: 'string', enum: ['awaiting_review', 'accepted_for_staging', 'candidate_linked', 'tool_linked', 'rejected', 'deferred'] }
  }, []), 'List persisted learning proposals and review states (optionally filtered by missionId/targetKind/state), not active instructions.'],
  get_entity_genealogy: [object({}, []), 'Read exact archived entity-version ancestry graph; no inferred competency or activation.'],
  list_entity_history: [object({}, []), 'List explicitly archived entity versions and declared ancestry; no activation'],
  read_entity_version: [object({ entityId: idStr, version: intGe1 }, ['entityId', 'version']), 'Read hash-bound historical version metadata; no source or inherited competence'],
  inspect_unity_assets: [object({ maxFiles: intGe1, maxBytes: intGe1 }, []), 'Bounded static Unity scene/prefab script-reference inspection; no Editor verification'],
  analyze_impact: [object({ paths: strArr({ minItems: 1 }), missionId: idStr }, ['paths']), 'Oracle: bounded observed change impact, uncertainty and specialist relevance; no write authorization'],
  build_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths']), 'Tear Arcano: selected evidence, mission-scoped competencies, dossiers and progressive continuation within byte budget'],
  verify_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    expectedPackHash: sha256Str,
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths', 'expectedPackHash']), 'Recompute bounded context and reject stale pack hashes; not execution permission'],
  list_missions: [object({ cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }), 'List durable project missions, independent of chat runs'],
  create_mission: [object({
    objective: { ...nonEmptyStr, maxLength: 2000 },
    scope: missionScopeSchema,
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['objective', 'scope', 'idempotencyKey'], {
    examples: [{ objective: 'Implement Pixel Art Studio', scope: { included: ['Assets/Tools'], excluded: [] }, idempotencyKey: 'create-m1' }]
  }), 'Create durable mission; server observes Git baseline; not permission to edit'],
  read_mission: [object({ missionId: idStr }, ['missionId']), 'Read persistent mission and immutable current plan'],
  request_domain_decision_intent: [object({operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile']},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},['operationKind','targetId','targetRevision','reason','idempotencyKey']), 'Prepare a Guild ascension or Council decision; never confirms or grants execution. Core validates the exact operation payload.'],
  request_task_authority_intent: [object({missionId:idStr,taskId:idStr,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','taskId','reason','idempotencyKey']), 'Request a human decision on a current task. Never grants authority, executes a task or confirms a decision.'],
  get_arcane_desk: [object({cursor:idStr,query:{type:'string',maxLength:160}},[]), 'Read bounded project-scoped Desk, attention and search projection. No privileged effect.'],
  get_current_task_intent: [object({missionId:idStr,taskId:idStr},['missionId','taskId']), 'Read latest task intent for current plan; never returns a confirmation nonce.'],
  get_human_intent: [object({intentId:idStr},['intentId']), 'Read the project-scoped intent and its canonical receipt if decided. No human approval capability.'],
  resume_mission: [object({ missionId: idStr }, ['missionId']), 'Read mission, explicit bindings, diagnostics, current baseline and change warning; no implicit rebind'],
  revise_mission_plan: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    expectedVersion: { ...intGe0, description: 'Expected current_plan_version (0 when no plan has been registered yet).' },
    plan: v2MissionPlanSchema,
    reason: { ...nonEmptyStr, maxLength: 500 },
    failedDelegationId: idStr,
    retrospective: { ...bool, description: 'Set true ONLY when recovering an existing mission that has planVersion: null; preserves absence of historical pre-registration.' },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'expectedVersion', 'plan', 'reason', 'idempotencyKey'], {
    examples: [{
      missionId: 'mission-123',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-v1',
      plan: { tasks: [{ id: 'task-1', title: 'Implement feature', weight: 1, dependsOn: [], criteria: [{ id: 'crit-1', description: 'Manual review', type: 'human' }] }] }
    }]
  }), 'Register immutable weighted DAG and criteria; existing criteria cannot be dropped or changed'],
  record_mission_strategy: [object({ missionId: idStr, expectedRevision: intGe0, expectedStrategyHash: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'Current strategyHash from resume_mission/list_mission_strategy; omit or pass null ONLY when no strategy has been recorded yet for this mission.' }, reason: { ...nonEmptyStr, maxLength: 500 }, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'reason', 'idempotencyKey']), 'Journal a current orchestration preview; no dispatch or write authorization'],
  list_mission_strategy: [object({ missionId: idStr, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, ['missionId']), 'Read bounded strategy and replan timeline'],
  bind_mission_session: [object({ missionId: idStr, expectedRevision: intGe0, sessionId: idStr, runId: idStr, replacePrimary: bool, expectedPrimaryVersion: intGe1, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'sessionId', 'idempotencyKey']), 'Explicitly bind session and optionally run; no host-observation inference'],
  branch_mission: [object({ missionId: idStr, objective: { ...nonEmptyStr, maxLength: 2000 }, scope: missionScopeSchema, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'objective', 'scope', 'idempotencyKey']), 'Create child mission with independent scope; not a Git worktree'],
  transition_mission: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    targetState: {
      type: 'string',
      enum: ['preparing', 'planned', 'executing', 'review', 'implemented', 'awaiting_creator', 'blocked', 'suspended', 'validated', 'archived'],
      description: 'Target lifecycle state. Note: "validated" cannot be declared by agents; "archived" requires local_user.'
    },
    reason: { ...nonEmptyStr, maxLength: 500 },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'targetState', 'reason', 'idempotencyKey']), 'Declare mission state; validated is not a client transition'],
  check_mission_criterion: [object({ missionId: idStr, expectedRevision: intGe0, planVersion: intGe1, taskId: idStr, criterionId: idStr, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'planVersion', 'taskId', 'criterionId', 'idempotencyKey']), 'Run exact-file SHA-256 criterion; not general technical validation or promotion'],
  list_mission_results: [object({ missionId: idStr }, ['missionId']), 'Read criterion history tied to immutable plan versions'],
  get_companion_capabilities: [object({}), 'Observe Core protocol/features; host discovery still requires real proof'],
  open_mission_question: [object({
    question: object({
      missionId: idStr,
      planVersion: intGe1,
      taskId: { type: ['string', 'null'], description: 'Required task ID when blocking is true.' },
      context: { ...nonEmptyStr, maxLength: 2000 },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 6,
        items: object({
          id: idStr,
          label: { ...nonEmptyStr, maxLength: 200 },
          impact: { ...nonEmptyStr, maxLength: 600 }
        }, ['id', 'label', 'impact'])
      },
      recommendation: { ...idStr, description: 'Must match one of options[].id.' },
      blocking: bool,
      expiresAt: { type: ['string', 'null'], maxLength: 40, description: 'Optional future ISO-8601 timestamp or null.' }
    }, ['missionId', 'planVersion', 'context', 'options', 'recommendation', 'blocking']),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['question', 'idempotencyKey'], {
    examples: [{
      idempotencyKey: 'q-1',
      question: {
        missionId: 'mission-123',
        planVersion: 1,
        taskId: 'task-1',
        context: 'Choose storage format',
        options: [{ id: 'opt-a', label: 'ScriptableObject', impact: 'Native Unity asset' }, { id: 'opt-b', label: 'JSON', impact: 'Plain text file' }],
        recommendation: 'opt-a',
        blocking: true
      }
    }]
  }), 'Open version-bound creator consultation, not an approval'],
  list_mission_answers: [object({ missionId: idStr, cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['missionId']), 'Read version-bound mission questions and answers; stale responses must not be used'],
  acknowledge_mission_answer: [object({ questionId: idStr, answerId: idStr, sessionId: idStr, planVersion: intGe1, expectedRevision: intGe0, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['questionId', 'answerId', 'sessionId', 'planVersion', 'expectedRevision', 'idempotencyKey']), 'Acknowledge a user answer from an explicitly bound session'],
  inspect_workspace: [object({ paths: strArr({ minItems: 1 }), idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['paths', 'idempotencyKey']), 'Queue bounded read-only file hash inspection; not a checkpoint validation'],
  get_operation: [object({ operationId: idStr }, ['operationId']), 'Read a durable operation in this project'],
  cancel_operation: [object({ operationId: idStr, expectedRevision: intGe0 }, ['operationId', 'expectedRevision']), 'Cancel pending operation or fence a running read-only result'],
  start_run: [object({ ...context, title: nonEmptyStr }, ['sessionId', 'runId', 'agentDefinitionId']), 'Start declared execution'],
  finish_run: [object({
    ...context,
    status: { type: 'string', enum: ['finished', 'failed'], description: 'Terminal status of the declared run ("finished" or "failed").' },
    summary: nonEmptyStr
  }, ['sessionId', 'runId', 'status'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'Completed implementation' }]
  }), 'End declared execution; not independently verified'],
  get_mission: [object({}), 'Project mission projection'],
  register_plan: [object({ ...context, plan: v1RunPlanSchema }, ['sessionId', 'runId', 'plan'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } }]
  }), 'Register versioned weighted V1 run plan (distinct from V2 revise_mission_plan)'],
  report_checkpoint: [object({
    ...context,
    checkpoint: object({
      milestoneId: idStr,
      planVersion: intGe1,
      status: { type: 'string', enum: ['completed', 'reopened'] }
    }, ['milestoneId', 'planVersion', 'status']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['sessionId', 'runId', 'taskId', 'checkpoint'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', taskId: 'task-1', checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' }, evidenceRefs: ['test-run-1'] }]
  }), 'Report checkpoint; not independent validation'],
  report_incident: [object({
    ...context,
    incident: object({
      id: idStr,
      status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'], description: 'New incidents must begin as "reported".' },
      title: str,
      summary: str,
      dossier: str,
      evidence: strArr({ description: 'Required when status is cause_confirmed or later.' }),
      causeHypothesis: str,
      causeConfirmed: str,
      fix: str,
      test: str,
      prevention: str,
      linkedDecrees: strArr(),
      linkedCheckers: strArr(),
      occurrence: object({
        occurrenceId: idStr,
        fingerprint: str,
        steps: str,
        expected: str,
        observed: str,
        environment: str,
        revision: str
      }, [], { additionalProperties: true })
    }, ['id', 'status'], { additionalProperties: true })
  }, ['incident']), 'Record versioned incident with evidence'],
  propose_candidate: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      alternatives: {
        oneOf: [nonEmptyStr, { type: 'array', items: nonEmptyStr, minItems: 1 }],
        description: 'Evaluated alternatives before proposing a new candidate (non-empty string or array of strings).'
      },
      version: intGe1,
      packageHash: str,
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree', 'grimoire', 'specialist'] },
      missionId: idStr,
      experienceProposalId: str
    }, ['candidateId', 'title', 'reason', 'alternatives'], { additionalProperties: true })
  }, ['candidate', 'agentDefinitionId'], {
    examples: [{
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: { candidateId: 'artifice-pixel-art', title: 'Pixel Art Specialist', reason: 'Dedicated Runtime/Editor split', alternatives: 'Expand artifice-editor-visual-tooling' }
    }]
  }), 'Propose candidate, not activation'],
  prepare_candidate: [object({
    ...context,
    spec: object({
      candidateId: idStr,
      role: { type: 'string', enum: ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree'] },
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree'] },
      title: nonEmptyStr,
      description: str,
      objective: str,
      reason: str,
      scope: { type: 'string', enum: ['project', 'general'] },
      paths: strArr(),
      competencies: strArr(),
      triggers: strArr(),
      whenToUse: strArr(),
      whenNotToUse: strArr(),
      exclusions: strArr(),
      systems: strArr(),
      keySymbols: strArr(),
      preconditions: strArr(),
      procedure: strArr(),
      contractsToPreserve: strArr(),
      requiredVerifications: strArr(),
      mandatoryCheckers: strArr(),
      acceptanceCriteria: strArr(),
      acceptance: { oneOf: [str, strArr()] },
      architecturalContext: strArr(),
      extensionStrategy: strArr(),
      knownPitfalls: strArr(),
      limitationsAndEscalation: strArr(),
      concreteScenarios: { type: 'array', items: { oneOf: [str, openObject({ situation: str, validAction: str, invalidAction: str })] } },
      evidenceIds: strArr(),
      rollbackPlan: str,
      dossier: str,
      responsibilities: strArr(),
      dependencies: strArr(),
      risks: strArr()
    }, ['candidateId', 'role'], { additionalProperties: true })
  }, ['spec']), 'Prepare deterministic candidate package in local staging'],
  get_candidate_diff: [object({ candidateId: idStr, version: intGe1 }, ['candidateId']), 'Preview staged candidate manifest and diff'],
  record_review: [object({
    ...context,
    review: object({
      candidateId: idStr,
      version: intGe1,
      packageHash: str,
      expectedCandidateRevision: intGe1,
      decision: { type: 'string', enum: ['recommend_approve', 'recommend_reject'] },
      reason: nonEmptyStr
    }, ['candidateId', 'decision', 'reason']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['review', 'agentDefinitionId', 'evidenceRefs']), 'Record review declaration (reviewer differs from proposer); not native independence proof. Successors require exact revision, version and package hash.'],
  record_candidate_trial: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      summary: str,
      suiteId: idStr
    }, ['candidateId'], { additionalProperties: true }),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Record candidate trial'],
  record_candidate_install: [object({
    ...context,
    candidate: object({ candidateId: idStr, version: intGe1, packageHash: str }, ['candidateId']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Local-user-only declaration: agents cannot claim installation; use local Academy install (/api/academy/install).'],
  record_decree: [object({
    ...context,
    decree: object({
      id: idStr,
      version: intGe1,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      status: { type: 'string', enum: ['draft', 'review', 'active', 'superseded', 'retired'], description: 'Agents may declare "draft" or "review"; active/superseded/retired require local user evidence.' }
    }, ['id', 'version', 'title', 'reason', 'status'])
  }, ['decree']), 'Propose versioned decree draft or review'],
  list_answers: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'Poll user answers at checkpoint; does not resume executor'],
  acknowledge_answer: [object({
    ...context,
    question: object({
      questionId: idStr,
      answerEventId: idStr
    }, ['questionId', 'answerEventId'])
  }, ['sessionId', 'runId', 'question']), 'Acknowledge one specific delivered answer'],
  list_open_questions: [object({}), 'List pending decisions'],
  list_pending_by_run: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'List pending questions and help requests scoped to a specific run'],
  open_question: [object({
    ...context,
    question: object({
      questionId: idStr,
      context: nonEmptyStr,
      planVersion: intGe1,
      blocking: bool,
      options: { type: 'array', items: { oneOf: [str, openObject({ id: idStr, label: str, impact: str })] } },
      recommendation: str,
      author: str,
      attempts: intGe0,
      impact: str,
      paths: strArr(),
      deadline: str
    }, ['questionId', 'context', 'planVersion'])
  }, ['question', 'sessionId', 'runId']), 'Register question without waiting'],
  list_help_requests: [object({ state: { type: 'string', enum: ['open', 'opinions_recorded', 'resolved', 'rejected'] } }, []), 'List help requests and council opinions'],
  request_help: [object({
    ...context,
    help: object({
      helpId: idStr,
      problem: nonEmptyStr,
      requestType: { type: 'string', enum: ['opinion', 'review', 'implementation'] },
      context: str,
      tried: str,
      suggestedSpecialist: idStr,
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      missionId: idStr
    }, ['helpId', 'problem'])
  }, ['help', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'artifice-ui', help: { helpId: 'help-1', problem: 'Clarify contract ownership', requestType: 'opinion' } }]
  }), 'Open structured help request (read-only opinion by default; never spawns new agents)'],
  record_opinion: [object({
    ...context,
    opinion: object({
      helpId: idStr,
      recommendation: nonEmptyStr,
      author: idStr,
      divergence: str,
      alternatives: { oneOf: [str, strArr()] },
      provenanceKind: { type: 'string', enum: ['skill_consultation', 'knowledge_retrieval', 'simulated_by_primary_agent', 'distinct_agent_opinion', 'real_delegation', 'verified_execution'] },
      missionId: idStr
    }, ['helpId', 'recommendation']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['opinion', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guardiao-contratos', opinion: { helpId: 'help-1', recommendation: 'Keep boundary explicit', divergence: 'Avoid shared mutable state' }, evidenceRefs: ['docs/dossier.md'] }]
  }), 'Record specialist opinion or divergence in council'],
  record_resolution: [object({
    ...context,
    agentDefinitionId: {
      ...idStr,
      description: 'Must be an authorized coordinator ("guild.archmage" or "abelha-rainha") when declared by an agent.'
    },
    resolution: object({
      helpId: idStr,
      decision: nonEmptyStr,
      reason: nonEmptyStr,
      author: idStr,
      missionId: idStr
    }, ['helpId', 'decision', 'reason']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['resolution', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', resolution: { helpId: 'help-1', decision: 'accept_recommendation', reason: 'Preserves boundary contract' }, evidenceRefs: ['help-1'] }]
  }), 'Record coordinator council resolution with author and reason (requires agentDefinitionId: "guild.archmage" or "abelha-rainha")'],
  buscar_conhecimento: [object({ query: str, limit: { type: 'integer', minimum: 1, maximum: 100 }, types: strArr(), paths: strArr(), system: str, status: str, scope: str, includeRetired: bool }, ['query']), 'Search bounded local knowledge'],
  ler_conhecimento: [object({ id: str, version: str, section: str, maxBytes: { type: 'integer', minimum: 128, maximum: 131072 } }, ['id']), 'Read bounded knowledge by ID and optional section'],
  get_system_context: [object({ system: str, paths: strArr(), maxBytes: { type: 'integer', minimum: 128, maximum: 131072 }, includeIncidents: bool }, []), 'Return minimal curated context for a system within byte budget'],
  search_incidents: [object({
    query: str,
    status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'] },
    dossier: str
  }, []), 'Search recorded incidents separating proven fixes from hypotheses'],
  listar_resumos_desatualizados: [object({ base: str }), 'Compare changed paths to dossiers'],
  registrar_revisao_sistema: [object({ ...context, id: idStr, evidenceRefs: strArr({ minItems: 1, maxItems: 30 }) }, ['id', 'agentDefinitionId', 'evidenceRefs']), 'Record dossier review and actual Git baseline without overwriting original dossier'],
  sugerir_verificadores: [object({
    paths: strArr(),
    detailed: bool,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    closing: bool
  }, ['paths']), 'Suggest checks by affected paths with valid recommendedScope and constraints'],
  executar_verificador: [object({
    ...context,
    id: { ...idStr, description: 'Canonical checker ID or alias (e.g. "unity-duplicate-guid", "knowledge-integrity").' },
    scope: strArr({ description: 'Optional project-relative scope paths within the checker allowedRoots (use recommendedScope from sugerir_verificadores).' }),
    timeoutMs: { type: 'integer', minimum: 500, maximum: 180000 },
    batchMethod: str,
    testFilter: str,
    testMode: { type: 'string', enum: ['EditMode', 'PlayMode', 'All'] },
    bindCheckpoint: object({
      sessionId: idStr,
      runId: idStr,
      taskId: idStr,
      planVersion: intGe1,
      milestoneId: idStr,
      expectedFingerprint: str,
      expectedCheckerId: idStr,
      expectedCheckerVersion: intGe1,
      expectedScope: strArr()
    }, ['sessionId', 'runId', 'taskId', 'planVersion', 'milestoneId'])
  }, ['id']), 'Run allowlisted read-only checker via authenticated local service'],
  record_delegation: [object({
    ...context,
    delegation: object({
      reason: nonEmptyStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      paths: strArr({ minItems: 1 }),
      depth: { type: 'integer', const: 1 },
      corrections: { type: 'integer', minimum: 0, maximum: 2 },
      specialistId: idStr
    }, ['reason', 'goal', 'acceptance', 'paths'], { additionalProperties: true })
  }, ['delegation']), 'Record delegation contract, not execution'],
  suggest_specialist: [object({
    paths: strArr(),
    system: str,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    competencies: strArr(),
    estimatedSize: { type: 'string', enum: ['small', 'medium', 'large'] }
  }, []), 'Suggest specialist deterministically with reasons and minimal context'],
  list_delegations: [object({
    state: { type: 'string', enum: ['planned', 'queued', 'reserved', 'running_declared', 'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'] },
    missionId: idStr
  }, []), 'List active and historical cooperative task delegations'],
  reserve_task: [object({
    contract: object({
      taskId: idStr,
      specialistId: idStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      delegationId: idStr,
      missionId: idStr,
      planVersion: intGe1,
      paths: strArr(),
      readScope: strArr(),
      writeScope: strArr(),
      depth: { type: 'integer', const: 1 },
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      prerequisites: strArr(),
      contextRefs: strArr(),
      deliverables: strArr(),
      parentRunId: idStr
    }, ['taskId', 'specialistId', 'goal', 'acceptance'])
  }, ['contract']), 'Reserve cooperative task lease enforcing worker and write-scope limits'],
  prepare_delegation_handoff: [object({
    missionId:idStr,delegationId:idStr,leaseId:idStr,fencingEpoch:intGe1,expectedRevision:intGe1,expectedMissionRevision:intGe0,expectedPlanHash:sha256Str,sessionId:idStr,runId:idStr
  },['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']), 'Prepare a durable read-only cooperative handoff from the current reservation and explicit mission/session/run binding; never launches an agent or grants write access'],
  renew_task_lease: [object({ delegationId: idStr, leaseId: idStr, fencingEpoch: intGe1, expectedRevision: intGe1 }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Renew an active cooperative task lease'],
  release_task: [object({
    delegationId: idStr,
    leaseId: idStr,
    fencingEpoch: intGe1,
    expectedRevision: intGe1,
    state: { type: 'string', enum: ['review', 'failed', 'cancelled'] },
    reason: str
  }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Release cooperative task lease'],
  record_task_result: [object({
    delegationId: idStr,
    result: object({
      state: { type: 'string', enum: ['running_declared', 'waiting', 'review', 'failed', 'cancelled'] },
      leaseId: idStr,
      fencingEpoch: intGe1,
      expectedRevision: intGe1,
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      evidenceRefs: strArr({ maxItems: 30 }),
      summary: str
    }, ['state', 'leaseId', 'fencingEpoch', 'expectedRevision'], { additionalProperties: true })
  }, ['delegationId', 'result']), 'Record a task result claim with leaseId, fencingEpoch and expectedRevision; validated is not a reportable state'],
  get_metrics: [object({ optIn: bool }, []), 'Read aggregated mechanical project metrics; unobserved values and tokens marked unavailable (null)'],
  record_outcome: [object({ runId: idStr, taskId: idStr, knowledgeId: idStr, checkerExecutionId: idStr, useful: bool, falsePositive: bool, note: str, hostTokens: { type: 'number', minimum: 0 } }, []), 'Record declared utility or false-positive outcome without storing prompts'],
  discover_project: [object({
    inventoryOnly: bool,
    rootScopes,
    focusPaths: strArr(),
    stage: { type: 'string', enum: ['overview', 'systems', 'docs', 'agents', 'dependencies', 'evidence', 'git', 'risks', 'full'] },
    page: intGe1,
    pageSize: { type: 'integer', minimum: 1, maximum: 50 },
    maxFiles: intGe1,
    maxBytesPerFile: intGe1,
    maxTotalReadBytes: intGe1,
    useCache: bool
  }, []), 'Start with inventoryOnly:true for metadata-only root/child summaries; then declare rootScopes with rationale and existing evidence paths, optional systemName for authored roots, and focusPaths. Query stages with pagination.'],
  begin_foundation_guidance: [object({
    refresh: bool,
    expectedGuidanceHash: str,
    requireGuildPlan: { ...bool, description: 'Require evidenced pre-composition guild planning' },
    requireQualityRubric: { ...bool, description: 'For a new V5 guided Foundation, require the operational entity rubric as an additional deterministic approval gate. Does not certify intellectual quality.' }
  }), 'Start or resume durable metadata inventory, no source reads. Refresh only with current guidance hash.'],
  get_foundation_guidance: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, maxBytes: intGe1, full: bool }, []), 'Read the durable inventory and scope planning stage, ID and hash (compact paginated by default).'],
  submit_foundation_guidance: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    inventoryHash: sha256Str,
    rootScopes,
    focusPaths: { type: 'array', items: str, maxItems: 32 },
    maxTotalReadBytes: { type: 'integer', minimum: 128, maximum: 2097152 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
    summary: str,
    preserveInvestigation: { ...bool, description: 'For uncomposed guidance, verify and retain the cumulative ledger and its budgets while revising named scopes.' }
  }, ['guidanceId', 'expectedGuidanceHash', 'inventoryHash', 'rootScopes', 'focusPaths', 'summary']), 'Persist Archmage scope classifications with existing evidence files, exact inventory hash and bounded budget. Inspect inventory subdomainLeads and use nested named scopes where justified. To refine an existing uncomposed plan without discarding its investigation, set preserveInvestigation:true; prepare a new guild plan afterward.'],
  advance_foundation_investigation: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Persist another bounded investigation round of previously unsampled project sources, using current guidance CAS. Up to eight rounds / 16 MiB; no source text stored. Review gaps before planning guild.'],
  prepare_foundation_guild_plan: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Investigate the persisted scope and store an evidence-bound system summary for explicit V4 guild planning; does not compose.'],
  submit_foundation_guild_plan: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    discoveryDigest: sha256Str,
    validateOnly: { ...bool, description: 'Validate complete ownership and evidence without persisting the plan or changing the guidance hash.' },
    groups: {
      type: 'array',
      maxItems: 64,
      items: object({
        id: { ...str, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$', description: 'New group must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$; for reuseExisting:true use the exact existingCandidates ID. IDs must be unique; narrative IDs are forbidden.' },
        name: { ...str, minLength: 1, maxLength: 100 },
        systemIds: { type: 'array', items: str, minItems: 1, uniqueItems: true },
        justification: { ...str, minLength: 1, maxLength: 2000 },
        evidenceRefs: { type: 'array', items: str, minItems: 1, description: 'Observed source paths within the group, at least one per system.' },
        reuseExisting: bool
      }, ['id', 'name', 'systemIds', 'justification', 'evidenceRefs'])
    }
  }, ['guidanceId', 'expectedGuidanceHash', 'discoveryDigest', 'groups']), 'Assign every significant system to exactly one coherent artifice group, citing observed source paths for each system. New IDs MUST match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (e.g. artifice-combat). To preserve a listed existingCandidates owner, use its exact id and reuseExisting:true within its existing declared paths. No permission or materialization granted.'],
  propose_foundation: [object({ guidanceId: idStr, guidanceHash: sha256Str, rootScopes, focusPaths: strArr(), force: bool, maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Start or resume Foundation with the reviewed rootScopes and focusPaths from discovery; no gameplay changes. For an existing unmaterialized session, force:true regenerates only if no accepted revisions.'],
  queue_foundation_revision: [object({ requestKey: nonEmptyStr, revision: revisionSchema }, ['requestKey', 'revision']), 'Queue a durable revision or dry run; returns jobId immediately. Poll get_foundation_revision_job, includeResult only when complete. Same requestKey is idempotent; never blind-retry after timeout.'],
  get_foundation_revision_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Read job progress, timings, durable receipt or error. includeResult:true returns the full revision result.'],
  cancel_foundation_revision_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued (not running) revision in this project.'],
  revise_foundation_proposal: [revisionSchema, 'Validate or apply a transactional semantic revision. Set dryRun:true for a non-persistent preview. Canonical semantic review fields: summary, scenarios, evidenceRefs, gaps; status reviewed or limited. Invalid operations reject the entire batch.'],
  get_foundation_status: [object({ full: bool }, []), 'Inspect compact Foundation Ritual summary (<=32 KiB by default), counts, gaps, hashes and pagination cursors.'],
  get_foundation_section: [object({
    section: { type: 'string', enum: ['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings'] },
    cursor: { type: ['string', 'number'] },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 },
    versionHash: str
  }, ['section']), 'Read origin-paginated Foundation section items bounded by count and bytes, bound to versionHash.'],
  get_foundation_entity_detail: [object({ entityId: str, entityKind: { type: 'string', enum: ['specialist', 'skill', 'dossier', 'contract', 'review', 'artifact'] }, maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 } }, ['entityId']), 'Read bounded detail for a single Foundation entity by ID without fetching full session payload.'],
  get_foundation_diff: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated Foundation revision history summary.'],
  queue_foundation_job: [object({
    jobKind: { type: 'string', enum: ['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery'] },
    requestKey: nonEmptyStr,
    payload: openObject({
      guidanceId: idStr,
      guidanceHash: sha256Str,
      expectedGuidanceHash: sha256Str,
      expectedProposalHash: sha256Str,
      dryRun: bool,
      forceRecompute: bool,
      selection: openObject({}, []),
      summary: str,
      allowMaterialized: bool,
      invalidateApproval: bool,
      historicalProjectIds: strArr(),
      reuseHistoricalReviews: bool,
      maxFiles: intGe1,
      maxTotalReadBytes: intGe1
    }, [], { description: 'Job-kind-specific parameters (e.g. guidanceId/expectedGuidanceHash for investigation/composition, revision fields for revision, summary/reuseHistoricalReviews for recovery).' }),
    dryRun: bool,
    expectedProposalHash: sha256Str,
    expectedGuidanceHash: sha256Str,
    dryRunReceiptId: idStr
  }, ['jobKind', 'requestKey', 'payload']), 'Enqueue a durable Foundation worker job with fast-fail validation and requestKey idempotency.'],
  get_foundation_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Inspect durable Foundation job phase, progress, receipt or error.'],
  cancel_foundation_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued Foundation job (refuses safely during atomic commit phase).'],
  get_foundation_telemetry: [object({ limit: { type: 'integer', minimum: 1, maximum: 500 } }, []), 'Read non-sensitive Foundation latency, byte, and cache hit/miss telemetry.'],
  get_arcane_world_layout: [object({}, []), 'Read persisted Arcane Library geometry for the authorized project. No generation, writes, or inferred live activity.'],
  get_foundation_preview: [object({}, []), 'Preview exact planned writes, base hashes and customization conflicts before approval'],
  read_foundation_preview_artifact: [object({ path: nonEmptyStr, expectedProposalHash: sha256Str, expectedPreviewHash: sha256Str, offset: intGe0, limit: { type: 'integer', minimum: 2, maximum: 16000 } }, ['path', 'expectedProposalHash', 'expectedPreviewHash']), 'Read full planned artifact content in bounded pages, bound to exact current proposal and preview hashes. Use nextOffset until null; no writes or arbitrary file reads.'],
  get_foundation_quality: [object({ full: bool, recompute: bool, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect Foundation Quality Gates report (compact paginated projection <=32 KiB by default; pass full:true for raw full report or recompute:true to re-evaluate)'],
  read_regeneration_learning: [object({ path: nonEmptyStr, offset: intGe0 }, ['path']), 'Read a prior learning artifact from the regeneration inventory in bounded pages'],
  review_regeneration_learning: [object({
    planId: idStr,
    reviews: {
      type: 'array',
      items: object({
        path: nonEmptyStr,
        baseHash: sha256Str,
        nextHash: sha256Str,
        disposition: { type: 'string', enum: ['integrated', 'superseded', 'preserve'] },
        summary: nonEmptyStr,
        consulted: {
          type: 'array',
          items: object({ path: nonEmptyStr, hash: sha256Str }, ['path', 'hash'])
        },
        evidence: str
      }, ['path', 'baseHash', 'nextHash', 'disposition', 'summary'])
    }
  }, ['planId', 'reviews']), 'Record reconciliation of prior learning against exact artifact hashes; never authorizes installation'],
  list_learning_events: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated learning history: Academy changes, incidents, dossier reviews, checks and entity use'],
  read_previous_foundation_review: [object({ offset: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect prior archived semantic review records and current target hashes, paginated; no approval'],
  reconcile_previous_foundation_review: [object({
    expectedProposalHash: sha256Str,
    expectedArchiveHash: sha256Str,
    expectedReviewHash: sha256Str,
    reviews: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: object({
        entityId: str,
        recordHash: str,
        disposition: { type: 'string', enum: ['integrated', 'historical_only'] },
        reason: str,
        targetEntityId: str,
        targetRecordHash: str
      }, ['entityId', 'recordHash', 'disposition', 'reason'])
    }
  }, ['expectedProposalHash', 'expectedArchiveHash', 'expectedReviewHash', 'reviews']), 'Reconcile archived V4 reviews against current reviewed evidence; historical_only retains record without claiming incorporation. No approval.'],
  list_learning_archives: [object({}, []), 'List historical foundation snapshots'],
  read_learning_archive: [object({ archiveId: idStr, path: nonEmptyStr, offset: intGe0 }, ['archiveId', 'path']), 'Read an archived prior artifact or @previous-proposal in bounded pages'],
  get_regeneration_plan: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, full: bool }, []), 'Read the current isolated regeneration candidate (compact paginated by default) for semantic review without replacing it'],
  plan_foundation_regeneration: [object({ maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Inspect existing foundation entities, compare with current evidence and preview selective regeneration diff/conflicts'],
  record_entity_usage: [object({
    ...context,
    entityId: idStr,
    entityVersion: {
      oneOf: [intGe1, { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$' }],
      description: 'Positive integer (>= 1) or canonical semver string (e.g. "1.0.0").'
    },
    entityHash: nonEmptyStr,
    executionMode: { type: 'string', enum: ['skill_reference_only', 'native_subagent', 'primary_agent_role', 'service_checker_role', 'local_service_allowlisted'] },
    entityKind: { type: 'string', enum: ['skill', 'skill_only', 'specialist', 'agent', 'guardian', 'sentinel', 'primary_agent_role'] },
    summary: str
  }, ['sessionId', 'runId', 'entityId', 'entityHash']), 'Record usage of a skill or specialist definition bound to its version and hash'],
  get_architecture_map: [object({}, []), 'Consult project architecture dependency map (nodes, typed edges and investigation state)'],
  run_reconnaissance: [object({}, []), 'Group incremental architectural changes and stale dossier signals into checkpoint recommendations'],
  simulate_foundation_routing: [object({
    cases: {
      type: 'array',
      items: object({
        id: idStr,
        category: str,
        prompt: nonEmptyStr,
        expectedOwnerId: str,
        expectedEscalation: str,
        ambiguous: bool,
        ambiguousCase: bool
      }, ['prompt'], { additionalProperties: true })
    }
  }, []), 'Simulate prompt routing against proposed specialists, OwnershipScopes, triggers and Council escalation rules before approval'],
  recover_foundation_session: [object({ requestKey: str, expectedProposalHash: sha256Str, dryRunReceiptId: idStr, summary: str, dryRun: bool, invalidateApproval: bool, historicalProjectIds: strArr(), reuseHistoricalReviews: bool }, []), 'Queue an async durable Foundation recovery job (returns jobId immediately; poll get_foundation_job for phase telemetry, migrationReceipt and result without timeout)'],
  list_foundation_risks: [object({
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    report: bool,
    limit: { type: 'integer', minimum: 1, maximum: 200 },
    offset: intGe0
  }, []), 'List persistent sanitized Foundation risks and opportunities'],
  record_foundation_risk: [object({
    action: { type: 'string', enum: ['upsert', 'transition'] },
    riskId: idStr,
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    category: str,
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    ownerId: idStr,
    systemId: idStr,
    title: str,
    summary: str,
    rationale: str,
    evidenceRefs: strArr({ maxItems: 32 }),
    seedFromProposal: bool,
    expectedUpdatedAt: str
  }, []), 'Record a new open reported Foundation risk or seed known findings. Creator decisions require local authority; deterministic risks are controlled only by the Core checker.'],
  get_project_activation: [object({}, []), 'Inspect project activation and local consent status with compact resume hint (never returns secrets)'],
  request_project_consent: [object({ ttlSeconds: { type: 'integer', minimum: 60, maximum: 3600 } }, []), 'Request human local consent for the current project without self-approving or exposing tokens'],
  propose_incremental_evolution: [object({
    targetPaths: strArr({ minItems: 1, maxItems: 50 }),
    missionId: idStr,
    reason: { ...nonEmptyStr, maxLength: 1000 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 2000 },
    maxTotalReadBytes: { type: 'integer', minimum: 1024, maximum: 2097152 }
  }, ['targetPaths'], {
    examples: [{ targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'], reason: 'Resolve gap:unmapped-impact with comparative specialist options' }]
  }), 'Inspect an unmapped or new domain incrementally and propose comparative Foundation evolution options without altering materialized entities'],
  list_incremental_evolutions: [object({
    state: { type: 'string', enum: ['proposed', 'applied', 'rejected'] },
    missionId: idStr,
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0
  }, []), 'List incremental Foundation evolution proposals and their localized deltas']
};
},taskId:idStr,requestId:idStr,reason:{...nonEmptyStr,maxLength:1200}},['missionId','expectedSnapshotHash','taskId','requestId','reason']), 'Escalate exhausted task to blocking technical Council; independent branches remain eligible.'],
  plan_orchestration: [object({ missionId: idStr }, ['missionId']), 'Prepare current Core DAG and adaptive Oracle/team recommendations, without dispatch or write authorization'],
  spawn_temporary_mage: [object({temporaryId:idStr,missionId:idStr,role:idStr,paths:strArr({minItems:1,maxItems:20}),competencies:strArr({maxItems:20}),parentDefinitionId:idStr,budget:object({maxTasks:{type:'integer',minimum:1,maximum:20},maxRuns:{type:'integer',minimum:1,maximum:10},expiresAt:str},['maxTasks','maxRuns']),reason:{...nonEmptyStr,maxLength:500}},['temporaryId','missionId','paths','budget','reason']), 'Prepare a temporary scoped cooperative reference in a current durable mission. No host invocation. maxRuns counts reservation attempts, not provider usage.'],
  list_temporary_mages: [object({missionId:idStr},['missionId']), 'Read temporary mage definitions, reservation limits and preserved experiences for a mission.'],
  record_temporary_mage_experience: [object({temporaryId:idStr,runId:idStr,summary:{...nonEmptyStr,maxLength:1000},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','summary','evidenceRefs']), 'Preserve experience linked to actual scoped Core receipts; does not prove native invocation.'],
  archive_temporary_mage: [object({temporaryId:idStr,expectedRevision:intGe1,reason:{...nonEmptyStr,maxLength:500}},['temporaryId','expectedRevision','reason']), 'Archive a temporary reference after releasing cooperative reservations.'],
  propose_temporary_mage_ascension: [object({temporaryId:idStr,expectedRevision:intGe1,targetPermanentId:idStr,reason:{...nonEmptyStr,maxLength:800},evidenceRefs:strArr({minItems:1,maxItems:20})},['temporaryId','expectedRevision','targetPermanentId','reason','evidenceRefs']), 'Prepare supervised ascension from preserved experience. No installation or native activation.'],
  open_council_request: [object({requestId:idStr,missionId:idStr,taskId:idStr,blocking:bool,tier:{type:'string',enum:['consultation','assistance','technical','supreme']},requesterId:idStr,question:{...nonEmptyStr,maxLength:1500},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','missionId','tier','requesterId','question']), 'Register a Council consultation for the current mission plan. Requester ID is declared, not native identity proof. Stable requestId required.'],
  list_council_requests: [object({missionId:idStr,limit:{type:'integer',minimum:1,maximum:100}},['missionId']), 'Read project-scoped Council requests; no authority grant or automatic dispatch'],
  submit_council_opinion: [object({requestId:idStr,expectedRevision:intGe0,authorId:idStr,sessionId:idStr,runId:idStr,recommendation:{...nonEmptyStr,maxLength:1500},divergence:{...nonEmptyStr,maxLength:1000},evidenceRefs:{type:'array',maxItems:20,items:{...nonEmptyStr,maxLength:300}}},['requestId','expectedRevision','authorId','recommendation']), 'Record an advisory opinion; project-agent token cannot establish independent reviewer identity. Final decision remains local-user-only.'],
  propose_engineering_tool_use: [object({
    useId: idStr,
    missionId: idStr,
    planVersion: intGe1,
    planHash: sha256Str,
    toolId: idStr,
    toolVersion: intGe1,
    packageHash: sha256Str,
    input: openObject({}, [], { description: 'Input arguments conforming to the staged tool manifest.inputSchema (inspect via read_engineering_tool).' }),
    purpose: nonEmptyStr
  }, ['useId', 'missionId', 'planVersion', 'planHash', 'toolId', 'toolVersion', 'packageHash', 'input', 'purpose']), 'Propose one bounded pure tool use; independent local-user review and execution required'],
  read_engineering_tool_use: [object({ useId: idStr }, ['useId']), 'Read exact mission tool request and receipt; no execution authority'],
  list_engineering_tool_reuse: [object({ toolId: idStr, version: intGe1, packageHash: sha256Str }, ['toolId', 'version', 'packageHash']), 'List exact-version observed use receipts; no host invocation inference'],
  read_adopted_global_summary: [object({ globalId: idStr, version: intGe1 }, ['globalId', 'version']), 'Read only an explicitly adopted, non-revoked generalized advisory summary; never raw origin or executable instructions'],
  list_engineering_tools: [object({}, []), 'List staged engineering tool versions; no execution authorization'],
  stage_engineering_tool: [object({
    expectedVersion: intGe0,
    manifest: object({
      toolId: idStr,
      title: { ...nonEmptyStr, maxLength: 120 },
      purpose: { ...nonEmptyStr, maxLength: 1000 },
      runtime: { type: 'string', enum: ['node', 'python', 'dotnet'] },
      entrypoint: { ...nonEmptyStr, maxLength: 300 },
      origin: { ...nonEmptyStr, maxLength: 500 },
      license: { ...nonEmptyStr, maxLength: 120 },
      dependencies: {
        type: 'array',
        maxItems: 23,
        items: object({ path: nonEmptyStr, sha256: sha256Str }, ['path', 'sha256'])
      },
      permissions: object({
        readPaths: strArr({ maxItems: 32 }),
        writePaths: strArr({ maxItems: 32 }),
        network: { type: 'boolean', const: false, description: 'Network must be false for staged tools.' }
      }, ['readPaths', 'writePaths', 'network']),
      risk: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
      timeoutMs: { type: 'integer', minimum: 50, maximum: 120000 },
      maxMemoryMiB: { type: 'integer', minimum: 16, maximum: 4096 },
      inputSchema: toolJsonSchemaNode,
      outputSchema: toolJsonSchemaNode,
      tests: { type: 'array', items: nonEmptyStr, minItems: 1, maxItems: 16 }
    }, ['toolId', 'title', 'purpose', 'runtime', 'entrypoint', 'origin', 'license', 'dependencies', 'permissions', 'risk', 'timeoutMs', 'maxMemoryMiB', 'inputSchema', 'outputSchema', 'tests']),
    files: {
      type: 'array',
      minItems: 1,
      maxItems: 24,
      items: object({ path: nonEmptyStr, sha256: sha256Str, content: str }, ['path', 'sha256', 'content'])
    }
  }, ['expectedVersion', 'manifest', 'files']), 'Stage immutable explicit source data for review; no execution, promotion or permissions'],
  read_engineering_tool: [object({ toolId: idStr, version: intGe1 }, ['toolId', 'version']), 'Read and verify explicit staged tool metadata; source review local user only'],
  list_research: [object({}, []), 'Read bounded Scriptorium queue and local reservation budget'],
  request_research: [object({ researchId: idStr, question: nonEmptyStr, impact: num, units: num, validUntil: nonEmptyStr }, ['researchId', 'question', 'impact', 'units', 'validUntil']), 'Queue research proposal; does not launch host or reserve resources'],
  read_research: [object({ researchId: idStr }, ['researchId']), 'Read reported research sources as unvalidated hypotheses'],
  get_creator_codex: [object({}, []), 'Read active project-local Creator Codex context; never execution permission'],
  list_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Read bounded Core criterion experience history; no promotion'],
  classify_learning: [object({ missionId: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 }, cursor: intGe0 }, []), 'Review proposed learning destinations from Core receipts; no facts, promotion or execution granted'],
  capture_learning_proposal: [object({
    proposalKind: { type: 'string', enum: ['core_receipt', 'mission_experience'], description: 'Optional explicit variant discriminator ("core_receipt" or "mission_experience").' },
    sourceId: idStr,
    sourceHash: sha256Str,
    proposalId: idStr,
    missionId: idStr,
    runId: idStr,
    sessionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    epistemicStatus: { type: 'string', enum: ['fact', 'hypothesis'], description: 'Use "fact" (with evidenceRefs) or "hypothesis"; validated_learning cannot be declared by agents.' },
    title: { ...nonEmptyStr, maxLength: 300 },
    summary: { ...nonEmptyStr, maxLength: 2000 },
    attempt: { ...nonEmptyStr, maxLength: 2000 },
    errorObserved: { ...nonEmptyStr, maxLength: 2000 },
    rootCause: { ...nonEmptyStr, maxLength: 2000 },
    fixApplied: { ...nonEmptyStr, maxLength: 2000 },
    reproduction: { ...nonEmptyStr, maxLength: 2000 },
    entityIds: strArr({ maxItems: 32 }),
    evidenceRefs: strArr({ maxItems: 30 }),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, [], {
    oneOf: [
      {
        properties: { proposalKind: { type: 'string', const: 'core_receipt' }, proposalId: sha256Str },
        required: ['sourceId', 'sourceHash', 'proposalId'],
        not: { anyOf: [{ required: ['targetKind'] }, { required: ['epistemicStatus'] }, { required: ['title'] }, { required: ['summary'] }] },
        description: 'Variant A (core_receipt): curate Core learning observation by sourceId + sourceHash + 64-hex proposalId.'
      },
      {
        properties: { proposalKind: { type: 'string', const: 'mission_experience' } },
        required: ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs'],
        not: { anyOf: [{ required: ['sourceId'] }, { required: ['sourceHash'] }] },
        description: 'Variant B (mission_experience): capture structured mission experience (do not include sourceId/sourceHash).'
      }
    ],
    description: 'Persist either a Core-receipt curation (sourceId, sourceHash, proposalId) OR a structured mission experience (targetKind, epistemicStatus, title, summary, evidenceRefs).'
  }), 'Persist a Core-derived or structured mission experience learning proposal for independent Academy review; never auto-promotes.'],
  list_learning_curation: [object({
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0,
    missionId: idStr,
    targetKind: { type: 'string', enum: ['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree'] },
    state: { type: 'string', enum: ['awaiting_review', 'accepted_for_staging', 'candidate_linked', 'tool_linked', 'rejected', 'deferred'] }
  }, []), 'List persisted learning proposals and review states (optionally filtered by missionId/targetKind/state), not active instructions.'],
  get_entity_genealogy: [object({}, []), 'Read exact archived entity-version ancestry graph; no inferred competency or activation.'],
  list_entity_history: [object({}, []), 'List explicitly archived entity versions and declared ancestry; no activation'],
  read_entity_version: [object({ entityId: idStr, version: intGe1 }, ['entityId', 'version']), 'Read hash-bound historical version metadata; no source or inherited competence'],
  inspect_unity_assets: [object({ maxFiles: intGe1, maxBytes: intGe1 }, []), 'Bounded static Unity scene/prefab script-reference inspection; no Editor verification'],
  analyze_impact: [object({ paths: strArr({ minItems: 1 }), missionId: idStr }, ['paths']), 'Oracle: bounded observed change impact, uncertainty and specialist relevance; no write authorization'],
  build_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths']), 'Tear Arcano: selected evidence, mission-scoped competencies, dossiers and progressive continuation within byte budget'],
  verify_context_pack: [object({
    paths: strArr({ minItems: 1 }),
    missionId: idStr,
    maxBytes: { type: 'integer', minimum: 512, maximum: 128000 },
    expectedPackHash: sha256Str,
    specialistId: idStr,
    prompt: str,
    competencyIds: strArr(),
    proposalHash: sha256Str,
    continuation: continuationSchema
  }, ['paths', 'expectedPackHash']), 'Recompute bounded context and reject stale pack hashes; not execution permission'],
  list_missions: [object({ cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }), 'List durable project missions, independent of chat runs'],
  create_mission: [object({
    objective: { ...nonEmptyStr, maxLength: 2000 },
    scope: missionScopeSchema,
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['objective', 'scope', 'idempotencyKey'], {
    examples: [{ objective: 'Implement Pixel Art Studio', scope: { included: ['Assets/Tools'], excluded: [] }, idempotencyKey: 'create-m1' }]
  }), 'Create durable mission; server observes Git baseline; not permission to edit'],
  read_mission: [object({ missionId: idStr }, ['missionId']), 'Read persistent mission and immutable current plan'],
  request_domain_decision_intent: [object({operationKind:{type:'string',enum:['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile']},targetId:{type:'string',minLength:1,maxLength:128},targetRevision:{type:'integer',minimum:1},reviewRequestId:{type:'string',minLength:1,maxLength:128},reviewRevision:{type:'integer',minimum:1},modelId:{type:'string',minLength:1,maxLength:100},effort:{type:'string',enum:['low','medium','high','xhigh','max']},reason:{type:'string',minLength:1,maxLength:500},idempotencyKey:{type:'string',minLength:1,maxLength:128},outcome:{type:'string',enum:['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme']},decision:{type:'string',minLength:1,maxLength:1000},criteriaUsed:{type:'array',maxItems:20,items:{type:'string',maxLength:200}},evidenceRefs:{type:'array',maxItems:20,items:{type:'string',maxLength:300}}},['operationKind','targetId','targetRevision','reason','idempotencyKey']), 'Prepare a Guild ascension or Council decision; never confirms or grants execution. Core validates the exact operation payload.'],
  request_task_authority_intent: [object({missionId:idStr,taskId:idStr,reason:{...nonEmptyStr,maxLength:500},idempotencyKey:{...nonEmptyStr,maxLength:128}},['missionId','taskId','reason','idempotencyKey']), 'Request a human decision on a current task. Never grants authority, executes a task or confirms a decision.'],
  get_arcane_desk: [object({cursor:idStr,query:{type:'string',maxLength:160}},[]), 'Read bounded project-scoped Desk, attention and search projection. No privileged effect.'],
  get_current_task_intent: [object({missionId:idStr,taskId:idStr},['missionId','taskId']), 'Read latest task intent for current plan; never returns a confirmation nonce.'],
  get_human_intent: [object({intentId:idStr},['intentId']), 'Read the project-scoped intent and its canonical receipt if decided. No human approval capability.'],
  resume_mission: [object({ missionId: idStr }, ['missionId']), 'Read mission, explicit bindings, diagnostics, current baseline and change warning; no implicit rebind'],
  revise_mission_plan: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    expectedVersion: { ...intGe0, description: 'Expected current_plan_version (0 when no plan has been registered yet).' },
    plan: v2MissionPlanSchema,
    reason: { ...nonEmptyStr, maxLength: 500 },
    failedDelegationId: idStr,
    retrospective: { ...bool, description: 'Set true ONLY when recovering an existing mission that has planVersion: null; preserves absence of historical pre-registration.' },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'expectedVersion', 'plan', 'reason', 'idempotencyKey'], {
    examples: [{
      missionId: 'mission-123',
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'plan-v1',
      plan: { tasks: [{ id: 'task-1', title: 'Implement feature', weight: 1, dependsOn: [], criteria: [{ id: 'crit-1', description: 'Manual review', type: 'human' }] }] }
    }]
  }), 'Register immutable weighted DAG and criteria; existing criteria cannot be dropped or changed'],
  record_mission_strategy: [object({ missionId: idStr, expectedRevision: intGe0, expectedStrategyHash: { type: ['string', 'null'], pattern: '^[a-f0-9]{64}$', description: 'Current strategyHash from resume_mission/list_mission_strategy; omit or pass null ONLY when no strategy has been recorded yet for this mission.' }, reason: { ...nonEmptyStr, maxLength: 500 }, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'reason', 'idempotencyKey']), 'Journal a current orchestration preview; no dispatch or write authorization'],
  list_mission_strategy: [object({ missionId: idStr, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, ['missionId']), 'Read bounded strategy and replan timeline'],
  bind_mission_session: [object({ missionId: idStr, expectedRevision: intGe0, sessionId: idStr, runId: idStr, replacePrimary: bool, expectedPrimaryVersion: intGe1, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'sessionId', 'idempotencyKey']), 'Explicitly bind session and optionally run; no host-observation inference'],
  branch_mission: [object({ missionId: idStr, objective: { ...nonEmptyStr, maxLength: 2000 }, scope: missionScopeSchema, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'objective', 'scope', 'idempotencyKey']), 'Create child mission with independent scope; not a Git worktree'],
  transition_mission: [object({
    missionId: idStr,
    expectedRevision: intGe0,
    targetState: {
      type: 'string',
      enum: ['preparing', 'planned', 'executing', 'review', 'implemented', 'awaiting_creator', 'blocked', 'suspended', 'validated', 'archived'],
      description: 'Target lifecycle state. Note: "validated" cannot be declared by agents; "archived" requires local_user.'
    },
    reason: { ...nonEmptyStr, maxLength: 500 },
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['missionId', 'expectedRevision', 'targetState', 'reason', 'idempotencyKey']), 'Declare mission state; validated is not a client transition'],
  check_mission_criterion: [object({ missionId: idStr, expectedRevision: intGe0, planVersion: intGe1, taskId: idStr, criterionId: idStr, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['missionId', 'expectedRevision', 'planVersion', 'taskId', 'criterionId', 'idempotencyKey']), 'Run exact-file SHA-256 criterion; not general technical validation or promotion'],
  list_mission_results: [object({ missionId: idStr }, ['missionId']), 'Read criterion history tied to immutable plan versions'],
  get_companion_capabilities: [object({}), 'Observe Core protocol/features; host discovery still requires real proof'],
  open_mission_question: [object({
    question: object({
      missionId: idStr,
      planVersion: intGe1,
      taskId: { type: ['string', 'null'], description: 'Required task ID when blocking is true.' },
      context: { ...nonEmptyStr, maxLength: 2000 },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 6,
        items: object({
          id: idStr,
          label: { ...nonEmptyStr, maxLength: 200 },
          impact: { ...nonEmptyStr, maxLength: 600 }
        }, ['id', 'label', 'impact'])
      },
      recommendation: { ...idStr, description: 'Must match one of options[].id.' },
      blocking: bool,
      expiresAt: { type: ['string', 'null'], maxLength: 40, description: 'Optional future ISO-8601 timestamp or null.' }
    }, ['missionId', 'planVersion', 'context', 'options', 'recommendation', 'blocking']),
    idempotencyKey: { ...nonEmptyStr, maxLength: 128 }
  }, ['question', 'idempotencyKey'], {
    examples: [{
      idempotencyKey: 'q-1',
      question: {
        missionId: 'mission-123',
        planVersion: 1,
        taskId: 'task-1',
        context: 'Choose storage format',
        options: [{ id: 'opt-a', label: 'ScriptableObject', impact: 'Native Unity asset' }, { id: 'opt-b', label: 'JSON', impact: 'Plain text file' }],
        recommendation: 'opt-a',
        blocking: true
      }
    }]
  }), 'Open version-bound creator consultation, not an approval'],
  list_mission_answers: [object({ missionId: idStr, cursor: idStr, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['missionId']), 'Read version-bound mission questions and answers; stale responses must not be used'],
  acknowledge_mission_answer: [object({ questionId: idStr, answerId: idStr, sessionId: idStr, planVersion: intGe1, expectedRevision: intGe0, idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['questionId', 'answerId', 'sessionId', 'planVersion', 'expectedRevision', 'idempotencyKey']), 'Acknowledge a user answer from an explicitly bound session'],
  inspect_workspace: [object({ paths: strArr({ minItems: 1 }), idempotencyKey: { ...nonEmptyStr, maxLength: 128 } }, ['paths', 'idempotencyKey']), 'Queue bounded read-only file hash inspection; not a checkpoint validation'],
  get_operation: [object({ operationId: idStr }, ['operationId']), 'Read a durable operation in this project'],
  cancel_operation: [object({ operationId: idStr, expectedRevision: intGe0 }, ['operationId', 'expectedRevision']), 'Cancel pending operation or fence a running read-only result'],
  start_run: [object({ ...context, title: nonEmptyStr }, ['sessionId', 'runId', 'agentDefinitionId']), 'Start declared execution'],
  finish_run: [object({
    ...context,
    status: { type: 'string', enum: ['finished', 'failed'], description: 'Terminal status of the declared run ("finished" or "failed").' },
    summary: nonEmptyStr
  }, ['sessionId', 'runId', 'status'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'Completed implementation' }]
  }), 'End declared execution; not independently verified'],
  get_mission: [object({}), 'Project mission projection'],
  register_plan: [object({ ...context, plan: v1RunPlanSchema }, ['sessionId', 'runId', 'plan'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', plan: { version: 1, tasks: [{ id: 'task-1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } }]
  }), 'Register versioned weighted V1 run plan (distinct from V2 revise_mission_plan)'],
  report_checkpoint: [object({
    ...context,
    checkpoint: object({
      milestoneId: idStr,
      planVersion: intGe1,
      status: { type: 'string', enum: ['completed', 'reopened'] }
    }, ['milestoneId', 'planVersion', 'status']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['sessionId', 'runId', 'taskId', 'checkpoint'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', taskId: 'task-1', checkpoint: { milestoneId: 'm1', planVersion: 1, status: 'completed' }, evidenceRefs: ['test-run-1'] }]
  }), 'Report checkpoint; not independent validation'],
  report_incident: [object({
    ...context,
    incident: object({
      id: idStr,
      status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'], description: 'New incidents must begin as "reported".' },
      title: str,
      summary: str,
      dossier: str,
      evidence: strArr({ description: 'Required when status is cause_confirmed or later.' }),
      causeHypothesis: str,
      causeConfirmed: str,
      fix: str,
      test: str,
      prevention: str,
      linkedDecrees: strArr(),
      linkedCheckers: strArr(),
      occurrence: object({
        occurrenceId: idStr,
        fingerprint: str,
        steps: str,
        expected: str,
        observed: str,
        environment: str,
        revision: str
      }, [], { additionalProperties: true })
    }, ['id', 'status'], { additionalProperties: true })
  }, ['incident']), 'Record versioned incident with evidence'],
  propose_candidate: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      alternatives: {
        oneOf: [nonEmptyStr, { type: 'array', items: nonEmptyStr, minItems: 1 }],
        description: 'Evaluated alternatives before proposing a new candidate (non-empty string or array of strings).'
      },
      version: intGe1,
      packageHash: str,
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree', 'grimoire', 'specialist'] },
      missionId: idStr,
      experienceProposalId: str
    }, ['candidateId', 'title', 'reason', 'alternatives'], { additionalProperties: true })
  }, ['candidate', 'agentDefinitionId'], {
    examples: [{
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      candidate: { candidateId: 'artifice-pixel-art', title: 'Pixel Art Specialist', reason: 'Dedicated Runtime/Editor split', alternatives: 'Expand artifice-editor-visual-tooling' }
    }]
  }), 'Propose candidate, not activation'],
  prepare_candidate: [object({
    ...context,
    spec: object({
      candidateId: idStr,
      role: { type: 'string', enum: ['coordinator', 'discipline', 'builder', 'checker', 'reporter', 'walkthrough', 'gdd', 'decree'] },
      targetKind: { type: 'string', enum: ['skill', 'agent', 'rule', 'workflow', 'decree'] },
      title: nonEmptyStr,
      description: str,
      objective: str,
      reason: str,
      scope: { type: 'string', enum: ['project', 'general'] },
      paths: strArr(),
      competencies: strArr(),
      triggers: strArr(),
      whenToUse: strArr(),
      whenNotToUse: strArr(),
      exclusions: strArr(),
      systems: strArr(),
      keySymbols: strArr(),
      preconditions: strArr(),
      procedure: strArr(),
      contractsToPreserve: strArr(),
      requiredVerifications: strArr(),
      mandatoryCheckers: strArr(),
      acceptanceCriteria: strArr(),
      acceptance: { oneOf: [str, strArr()] },
      architecturalContext: strArr(),
      extensionStrategy: strArr(),
      knownPitfalls: strArr(),
      limitationsAndEscalation: strArr(),
      concreteScenarios: { type: 'array', items: { oneOf: [str, openObject({ situation: str, validAction: str, invalidAction: str })] } },
      evidenceIds: strArr(),
      rollbackPlan: str,
      dossier: str,
      responsibilities: strArr(),
      dependencies: strArr(),
      risks: strArr()
    }, ['candidateId', 'role'], { additionalProperties: true })
  }, ['spec']), 'Prepare deterministic candidate package in local staging'],
  get_candidate_diff: [object({ candidateId: idStr, version: intGe1 }, ['candidateId']), 'Preview staged candidate manifest and diff'],
  record_review: [object({
    ...context,
    review: object({
      candidateId: idStr,
      version: intGe1,
      packageHash: str,
      expectedCandidateRevision: intGe1,
      decision: { type: 'string', enum: ['recommend_approve', 'recommend_reject'] },
      reason: nonEmptyStr
    }, ['candidateId', 'decision', 'reason']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['review', 'agentDefinitionId', 'evidenceRefs']), 'Record review declaration (reviewer differs from proposer); not native independence proof. Successors require exact revision, version and package hash.'],
  record_candidate_trial: [object({
    ...context,
    candidate: object({
      candidateId: idStr,
      summary: str,
      suiteId: idStr
    }, ['candidateId'], { additionalProperties: true }),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Record candidate trial'],
  record_candidate_install: [object({
    ...context,
    candidate: object({ candidateId: idStr, version: intGe1, packageHash: str }, ['candidateId']),
    evidenceRefs: strArr({ minItems: 1, maxItems: 30 })
  }, ['candidate', 'evidenceRefs']), 'Local-user-only declaration: agents cannot claim installation; use local Academy install (/api/academy/install).'],
  record_decree: [object({
    ...context,
    decree: object({
      id: idStr,
      version: intGe1,
      title: nonEmptyStr,
      reason: nonEmptyStr,
      status: { type: 'string', enum: ['draft', 'review', 'active', 'superseded', 'retired'], description: 'Agents may declare "draft" or "review"; active/superseded/retired require local user evidence.' }
    }, ['id', 'version', 'title', 'reason', 'status'])
  }, ['decree']), 'Propose versioned decree draft or review'],
  list_answers: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'Poll user answers at checkpoint; does not resume executor'],
  acknowledge_answer: [object({
    ...context,
    question: object({
      questionId: idStr,
      answerEventId: idStr
    }, ['questionId', 'answerEventId'])
  }, ['sessionId', 'runId', 'question']), 'Acknowledge one specific delivered answer'],
  list_open_questions: [object({}), 'List pending decisions'],
  list_pending_by_run: [object({ sessionId: idStr, runId: idStr }, ['sessionId', 'runId']), 'List pending questions and help requests scoped to a specific run'],
  open_question: [object({
    ...context,
    question: object({
      questionId: idStr,
      context: nonEmptyStr,
      planVersion: intGe1,
      blocking: bool,
      options: { type: 'array', items: { oneOf: [str, openObject({ id: idStr, label: str, impact: str })] } },
      recommendation: str,
      author: str,
      attempts: intGe0,
      impact: str,
      paths: strArr(),
      deadline: str
    }, ['questionId', 'context', 'planVersion'])
  }, ['question', 'sessionId', 'runId']), 'Register question without waiting'],
  list_help_requests: [object({ state: { type: 'string', enum: ['open', 'opinions_recorded', 'resolved', 'rejected'] } }, []), 'List help requests and council opinions'],
  request_help: [object({
    ...context,
    help: object({
      helpId: idStr,
      problem: nonEmptyStr,
      requestType: { type: 'string', enum: ['opinion', 'review', 'implementation'] },
      context: str,
      tried: str,
      suggestedSpecialist: idStr,
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      missionId: idStr
    }, ['helpId', 'problem'])
  }, ['help', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'artifice-ui', help: { helpId: 'help-1', problem: 'Clarify contract ownership', requestType: 'opinion' } }]
  }), 'Open structured help request (read-only opinion by default; never spawns new agents)'],
  record_opinion: [object({
    ...context,
    opinion: object({
      helpId: idStr,
      recommendation: nonEmptyStr,
      author: idStr,
      divergence: str,
      alternatives: { oneOf: [str, strArr()] },
      provenanceKind: { type: 'string', enum: ['skill_consultation', 'knowledge_retrieval', 'simulated_by_primary_agent', 'distinct_agent_opinion', 'real_delegation', 'verified_execution'] },
      missionId: idStr
    }, ['helpId', 'recommendation']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['opinion', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guardiao-contratos', opinion: { helpId: 'help-1', recommendation: 'Keep boundary explicit', divergence: 'Avoid shared mutable state' }, evidenceRefs: ['docs/dossier.md'] }]
  }), 'Record specialist opinion or divergence in council'],
  record_resolution: [object({
    ...context,
    agentDefinitionId: {
      ...idStr,
      description: 'Must be an authorized coordinator ("guild.archmage" or "abelha-rainha") when declared by an agent.'
    },
    resolution: object({
      helpId: idStr,
      decision: nonEmptyStr,
      reason: nonEmptyStr,
      author: idStr,
      missionId: idStr
    }, ['helpId', 'decision', 'reason']),
    evidenceRefs: strArr({ maxItems: 30 })
  }, ['resolution', 'sessionId', 'runId', 'agentDefinitionId'], {
    examples: [{ sessionId: 'sess-1', runId: 'run-1', agentDefinitionId: 'guild.archmage', resolution: { helpId: 'help-1', decision: 'accept_recommendation', reason: 'Preserves boundary contract' }, evidenceRefs: ['help-1'] }]
  }), 'Record coordinator council resolution with author and reason (requires agentDefinitionId: "guild.archmage" or "abelha-rainha")'],
  buscar_conhecimento: [object({ query: str, limit: { type: 'integer', minimum: 1, maximum: 100 }, types: strArr(), paths: strArr(), system: str, status: str, scope: str, includeRetired: bool }, ['query']), 'Search bounded local knowledge'],
  ler_conhecimento: [object({ id: str, version: str, section: str, maxBytes: { type: 'integer', minimum: 128, maximum: 131072 } }, ['id']), 'Read bounded knowledge by ID and optional section'],
  get_system_context: [object({ system: str, paths: strArr(), maxBytes: { type: 'integer', minimum: 128, maximum: 131072 }, includeIncidents: bool }, []), 'Return minimal curated context for a system within byte budget'],
  search_incidents: [object({
    query: str,
    status: { type: 'string', enum: ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'] },
    dossier: str
  }, []), 'Search recorded incidents separating proven fixes from hypotheses'],
  listar_resumos_desatualizados: [object({ base: str }), 'Compare changed paths to dossiers'],
  registrar_revisao_sistema: [object({ ...context, id: idStr, evidenceRefs: strArr({ minItems: 1, maxItems: 30 }) }, ['id', 'agentDefinitionId', 'evidenceRefs']), 'Record dossier review and actual Git baseline without overwriting original dossier'],
  sugerir_verificadores: [object({
    paths: strArr(),
    detailed: bool,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    closing: bool
  }, ['paths']), 'Suggest checks by affected paths with valid recommendedScope and constraints'],
  executar_verificador: [object({
    ...context,
    id: { ...idStr, description: 'Canonical checker ID or alias (e.g. "unity-duplicate-guid", "knowledge-integrity").' },
    scope: strArr({ description: 'Optional project-relative scope paths within the checker allowedRoots (use recommendedScope from sugerir_verificadores).' }),
    timeoutMs: { type: 'integer', minimum: 500, maximum: 180000 },
    batchMethod: str,
    testFilter: str,
    testMode: { type: 'string', enum: ['EditMode', 'PlayMode', 'All'] },
    bindCheckpoint: object({
      sessionId: idStr,
      runId: idStr,
      taskId: idStr,
      planVersion: intGe1,
      milestoneId: idStr,
      expectedFingerprint: str,
      expectedCheckerId: idStr,
      expectedCheckerVersion: intGe1,
      expectedScope: strArr()
    }, ['sessionId', 'runId', 'taskId', 'planVersion', 'milestoneId'])
  }, ['id']), 'Run allowlisted read-only checker via authenticated local service'],
  record_delegation: [object({
    ...context,
    delegation: object({
      reason: nonEmptyStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      paths: strArr({ minItems: 1 }),
      depth: { type: 'integer', const: 1 },
      corrections: { type: 'integer', minimum: 0, maximum: 2 },
      specialistId: idStr
    }, ['reason', 'goal', 'acceptance', 'paths'], { additionalProperties: true })
  }, ['delegation']), 'Record delegation contract, not execution'],
  suggest_specialist: [object({
    paths: strArr(),
    system: str,
    risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
    competencies: strArr(),
    estimatedSize: { type: 'string', enum: ['small', 'medium', 'large'] }
  }, []), 'Suggest specialist deterministically with reasons and minimal context'],
  list_delegations: [object({
    state: { type: 'string', enum: ['planned', 'queued', 'reserved', 'running_declared', 'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'] },
    missionId: idStr
  }, []), 'List active and historical cooperative task delegations'],
  reserve_task: [object({
    contract: object({
      taskId: idStr,
      specialistId: idStr,
      goal: nonEmptyStr,
      acceptance: nonEmptyStr,
      delegationId: idStr,
      missionId: idStr,
      planVersion: intGe1,
      paths: strArr(),
      readScope: strArr(),
      writeScope: strArr(),
      depth: { type: 'integer', const: 1 },
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      risk: { type: 'string', enum: ['low', 'medium', 'high', 'critical', 'R0', 'R1', 'R2', 'R3'] },
      prerequisites: strArr(),
      contextRefs: strArr(),
      deliverables: strArr(),
      parentRunId: idStr
    }, ['taskId', 'specialistId', 'goal', 'acceptance'])
  }, ['contract']), 'Reserve cooperative task lease enforcing worker and write-scope limits'],
  prepare_delegation_handoff: [object({
    missionId:idStr,delegationId:idStr,leaseId:idStr,fencingEpoch:intGe1,expectedRevision:intGe1,expectedMissionRevision:intGe0,expectedPlanHash:sha256Str,sessionId:idStr,runId:idStr
  },['missionId','delegationId','leaseId','fencingEpoch','expectedRevision','expectedMissionRevision','expectedPlanHash','sessionId','runId']), 'Prepare a durable read-only cooperative handoff from the current reservation and explicit mission/session/run binding; never launches an agent or grants write access'],
  renew_task_lease: [object({ delegationId: idStr, leaseId: idStr, fencingEpoch: intGe1, expectedRevision: intGe1 }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Renew an active cooperative task lease'],
  release_task: [object({
    delegationId: idStr,
    leaseId: idStr,
    fencingEpoch: intGe1,
    expectedRevision: intGe1,
    state: { type: 'string', enum: ['review', 'failed', 'cancelled'] },
    reason: str
  }, ['delegationId', 'leaseId', 'fencingEpoch', 'expectedRevision']), 'Release cooperative task lease'],
  record_task_result: [object({
    delegationId: idStr,
    result: object({
      state: { type: 'string', enum: ['running_declared', 'waiting', 'review', 'failed', 'cancelled'] },
      leaseId: idStr,
      fencingEpoch: intGe1,
      expectedRevision: intGe1,
      correctionCount: { type: 'integer', minimum: 0, maximum: 2 },
      evidenceRefs: strArr({ maxItems: 30 }),
      summary: str
    }, ['state', 'leaseId', 'fencingEpoch', 'expectedRevision'], { additionalProperties: true })
  }, ['delegationId', 'result']), 'Record a task result claim with leaseId, fencingEpoch and expectedRevision; validated is not a reportable state'],
  get_metrics: [object({ optIn: bool }, []), 'Read aggregated mechanical project metrics; unobserved values and tokens marked unavailable (null)'],
  record_outcome: [object({ runId: idStr, taskId: idStr, knowledgeId: idStr, checkerExecutionId: idStr, useful: bool, falsePositive: bool, note: str, hostTokens: { type: 'number', minimum: 0 } }, []), 'Record declared utility or false-positive outcome without storing prompts'],
  discover_project: [object({
    inventoryOnly: bool,
    rootScopes,
    focusPaths: strArr(),
    stage: { type: 'string', enum: ['overview', 'systems', 'docs', 'agents', 'dependencies', 'evidence', 'git', 'risks', 'full'] },
    page: intGe1,
    pageSize: { type: 'integer', minimum: 1, maximum: 50 },
    maxFiles: intGe1,
    maxBytesPerFile: intGe1,
    maxTotalReadBytes: intGe1,
    useCache: bool
  }, []), 'Start with inventoryOnly:true for metadata-only root/child summaries; then declare rootScopes with rationale and existing evidence paths, optional systemName for authored roots, and focusPaths. Query stages with pagination.'],
  begin_foundation_guidance: [object({
    refresh: bool,
    expectedGuidanceHash: str,
    requireGuildPlan: { ...bool, description: 'Require evidenced pre-composition guild planning' },
    requireQualityRubric: { ...bool, description: 'For a new V5 guided Foundation, require the operational entity rubric as an additional deterministic approval gate. Does not certify intellectual quality.' }
  }), 'Start or resume durable metadata inventory, no source reads. Refresh only with current guidance hash.'],
  get_foundation_guidance: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, maxBytes: intGe1, full: bool }, []), 'Read the durable inventory and scope planning stage, ID and hash (compact paginated by default).'],
  submit_foundation_guidance: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    inventoryHash: sha256Str,
    rootScopes,
    focusPaths: { type: 'array', items: str, maxItems: 32 },
    maxTotalReadBytes: { type: 'integer', minimum: 128, maximum: 2097152 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
    summary: str,
    preserveInvestigation: { ...bool, description: 'For uncomposed guidance, verify and retain the cumulative ledger and its budgets while revising named scopes.' }
  }, ['guidanceId', 'expectedGuidanceHash', 'inventoryHash', 'rootScopes', 'focusPaths', 'summary']), 'Persist Archmage scope classifications with existing evidence files, exact inventory hash and bounded budget. Inspect inventory subdomainLeads and use nested named scopes where justified. To refine an existing uncomposed plan without discarding its investigation, set preserveInvestigation:true; prepare a new guild plan afterward.'],
  advance_foundation_investigation: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Persist another bounded investigation round of previously unsampled project sources, using current guidance CAS. Up to eight rounds / 16 MiB; no source text stored. Review gaps before planning guild.'],
  prepare_foundation_guild_plan: [object({ guidanceId: idStr, expectedGuidanceHash: sha256Str }, ['guidanceId', 'expectedGuidanceHash']), 'Investigate the persisted scope and store an evidence-bound system summary for explicit V4 guild planning; does not compose.'],
  submit_foundation_guild_plan: [object({
    guidanceId: idStr,
    expectedGuidanceHash: sha256Str,
    discoveryDigest: sha256Str,
    validateOnly: { ...bool, description: 'Validate complete ownership and evidence without persisting the plan or changing the guidance hash.' },
    groups: {
      type: 'array',
      maxItems: 64,
      items: object({
        id: { ...str, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$', description: 'New group must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$; for reuseExisting:true use the exact existingCandidates ID. IDs must be unique; narrative IDs are forbidden.' },
        name: { ...str, minLength: 1, maxLength: 100 },
        systemIds: { type: 'array', items: str, minItems: 1, uniqueItems: true },
        justification: { ...str, minLength: 1, maxLength: 2000 },
        evidenceRefs: { type: 'array', items: str, minItems: 1, description: 'Observed source paths within the group, at least one per system.' },
        reuseExisting: bool
      }, ['id', 'name', 'systemIds', 'justification', 'evidenceRefs'])
    }
  }, ['guidanceId', 'expectedGuidanceHash', 'discoveryDigest', 'groups']), 'Assign every significant system to exactly one coherent artifice group, citing observed source paths for each system. New IDs MUST match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (e.g. artifice-combat). To preserve a listed existingCandidates owner, use its exact id and reuseExisting:true within its existing declared paths. No permission or materialization granted.'],
  propose_foundation: [object({ guidanceId: idStr, guidanceHash: sha256Str, rootScopes, focusPaths: strArr(), force: bool, maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Start or resume Foundation with the reviewed rootScopes and focusPaths from discovery; no gameplay changes. For an existing unmaterialized session, force:true regenerates only if no accepted revisions.'],
  queue_foundation_revision: [object({ requestKey: nonEmptyStr, revision: revisionSchema }, ['requestKey', 'revision']), 'Queue a durable revision or dry run; returns jobId immediately. Poll get_foundation_revision_job, includeResult only when complete. Same requestKey is idempotent; never blind-retry after timeout.'],
  get_foundation_revision_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Read job progress, timings, durable receipt or error. includeResult:true returns the full revision result.'],
  cancel_foundation_revision_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued (not running) revision in this project.'],
  revise_foundation_proposal: [revisionSchema, 'Validate or apply a transactional semantic revision. Set dryRun:true for a non-persistent preview. Canonical semantic review fields: summary, scenarios, evidenceRefs, gaps; status reviewed or limited. Invalid operations reject the entire batch.'],
  get_foundation_status: [object({ full: bool }, []), 'Inspect compact Foundation Ritual summary (<=32 KiB by default), counts, gaps, hashes and pagination cursors.'],
  get_foundation_section: [object({
    section: { type: 'string', enum: ['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings'] },
    cursor: { type: ['string', 'number'] },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 },
    versionHash: str
  }, ['section']), 'Read origin-paginated Foundation section items bounded by count and bytes, bound to versionHash.'],
  get_foundation_entity_detail: [object({ entityId: str, entityKind: { type: 'string', enum: ['specialist', 'skill', 'dossier', 'contract', 'review', 'artifact'] }, maxBytes: { type: 'integer', minimum: 1024, maximum: 32768 } }, ['entityId']), 'Read bounded detail for a single Foundation entity by ID without fetching full session payload.'],
  get_foundation_diff: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated Foundation revision history summary.'],
  queue_foundation_job: [object({
    jobKind: { type: 'string', enum: ['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery'] },
    requestKey: nonEmptyStr,
    payload: openObject({
      guidanceId: idStr,
      guidanceHash: sha256Str,
      expectedGuidanceHash: sha256Str,
      expectedProposalHash: sha256Str,
      dryRun: bool,
      forceRecompute: bool,
      selection: openObject({}, []),
      summary: str,
      allowMaterialized: bool,
      invalidateApproval: bool,
      historicalProjectIds: strArr(),
      reuseHistoricalReviews: bool,
      maxFiles: intGe1,
      maxTotalReadBytes: intGe1
    }, [], { description: 'Job-kind-specific parameters (e.g. guidanceId/expectedGuidanceHash for investigation/composition, revision fields for revision, summary/reuseHistoricalReviews for recovery).' }),
    dryRun: bool,
    expectedProposalHash: sha256Str,
    expectedGuidanceHash: sha256Str,
    dryRunReceiptId: idStr
  }, ['jobKind', 'requestKey', 'payload']), 'Enqueue a durable Foundation worker job with fast-fail validation and requestKey idempotency.'],
  get_foundation_job: [object({ jobId: idStr, includeResult: bool }, ['jobId']), 'Inspect durable Foundation job phase, progress, receipt or error.'],
  cancel_foundation_job: [object({ jobId: idStr }, ['jobId']), 'Cancel a queued Foundation job (refuses safely during atomic commit phase).'],
  get_foundation_telemetry: [object({ limit: { type: 'integer', minimum: 1, maximum: 500 } }, []), 'Read non-sensitive Foundation latency, byte, and cache hit/miss telemetry.'],
  get_arcane_world_layout: [object({}, []), 'Read persisted Arcane Library geometry for the authorized project. No generation, writes, or inferred live activity.'],
  get_foundation_preview: [object({}, []), 'Preview exact planned writes, base hashes and customization conflicts before approval'],
  read_foundation_preview_artifact: [object({ path: nonEmptyStr, expectedProposalHash: sha256Str, expectedPreviewHash: sha256Str, offset: intGe0, limit: { type: 'integer', minimum: 2, maximum: 16000 } }, ['path', 'expectedProposalHash', 'expectedPreviewHash']), 'Read full planned artifact content in bounded pages, bound to exact current proposal and preview hashes. Use nextOffset until null; no writes or arbitrary file reads.'],
  get_foundation_quality: [object({ full: bool, recompute: bool, cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect Foundation Quality Gates report (compact paginated projection <=32 KiB by default; pass full:true for raw full report or recompute:true to re-evaluate)'],
  read_regeneration_learning: [object({ path: nonEmptyStr, offset: intGe0 }, ['path']), 'Read a prior learning artifact from the regeneration inventory in bounded pages'],
  review_regeneration_learning: [object({
    planId: idStr,
    reviews: {
      type: 'array',
      items: object({
        path: nonEmptyStr,
        baseHash: sha256Str,
        nextHash: sha256Str,
        disposition: { type: 'string', enum: ['integrated', 'superseded', 'preserve'] },
        summary: nonEmptyStr,
        consulted: {
          type: 'array',
          items: object({ path: nonEmptyStr, hash: sha256Str }, ['path', 'hash'])
        },
        evidence: str
      }, ['path', 'baseHash', 'nextHash', 'disposition', 'summary'])
    }
  }, ['planId', 'reviews']), 'Record reconciliation of prior learning against exact artifact hashes; never authorizes installation'],
  list_learning_events: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Read paginated learning history: Academy changes, incidents, dossier reviews, checks and entity use'],
  read_previous_foundation_review: [object({ offset: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 } }, []), 'Inspect prior archived semantic review records and current target hashes, paginated; no approval'],
  reconcile_previous_foundation_review: [object({
    expectedProposalHash: sha256Str,
    expectedArchiveHash: sha256Str,
    expectedReviewHash: sha256Str,
    reviews: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: object({
        entityId: str,
        recordHash: str,
        disposition: { type: 'string', enum: ['integrated', 'historical_only'] },
        reason: str,
        targetEntityId: str,
        targetRecordHash: str
      }, ['entityId', 'recordHash', 'disposition', 'reason'])
    }
  }, ['expectedProposalHash', 'expectedArchiveHash', 'expectedReviewHash', 'reviews']), 'Reconcile archived V4 reviews against current reviewed evidence; historical_only retains record without claiming incorporation. No approval.'],
  list_learning_archives: [object({}, []), 'List historical foundation snapshots'],
  read_learning_archive: [object({ archiveId: idStr, path: nonEmptyStr, offset: intGe0 }, ['archiveId', 'path']), 'Read an archived prior artifact or @previous-proposal in bounded pages'],
  get_regeneration_plan: [object({ cursor: intGe0, limit: { type: 'integer', minimum: 1, maximum: 100 }, full: bool }, []), 'Read the current isolated regeneration candidate (compact paginated by default) for semantic review without replacing it'],
  plan_foundation_regeneration: [object({ maxFiles: intGe1, maxTotalReadBytes: intGe1 }, []), 'Inspect existing foundation entities, compare with current evidence and preview selective regeneration diff/conflicts'],
  record_entity_usage: [object({
    ...context,
    entityId: idStr,
    entityVersion: {
      oneOf: [intGe1, { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$' }],
      description: 'Positive integer (>= 1) or canonical semver string (e.g. "1.0.0").'
    },
    entityHash: nonEmptyStr,
    executionMode: { type: 'string', enum: ['skill_reference_only', 'native_subagent', 'primary_agent_role', 'service_checker_role', 'local_service_allowlisted'] },
    entityKind: { type: 'string', enum: ['skill', 'skill_only', 'specialist', 'agent', 'guardian', 'sentinel', 'primary_agent_role'] },
    summary: str
  }, ['sessionId', 'runId', 'entityId', 'entityHash']), 'Record usage of a skill or specialist definition bound to its version and hash'],
  get_architecture_map: [object({}, []), 'Consult project architecture dependency map (nodes, typed edges and investigation state)'],
  run_reconnaissance: [object({}, []), 'Group incremental architectural changes and stale dossier signals into checkpoint recommendations'],
  simulate_foundation_routing: [object({
    cases: {
      type: 'array',
      items: object({
        id: idStr,
        category: str,
        prompt: nonEmptyStr,
        expectedOwnerId: str,
        expectedEscalation: str,
        ambiguous: bool,
        ambiguousCase: bool
      }, ['prompt'], { additionalProperties: true })
    }
  }, []), 'Simulate prompt routing against proposed specialists, OwnershipScopes, triggers and Council escalation rules before approval'],
  recover_foundation_session: [object({ requestKey: str, expectedProposalHash: sha256Str, dryRunReceiptId: idStr, summary: str, dryRun: bool, invalidateApproval: bool, historicalProjectIds: strArr(), reuseHistoricalReviews: bool }, []), 'Queue an async durable Foundation recovery job (returns jobId immediately; poll get_foundation_job for phase telemetry, migrationReceipt and result without timeout)'],
  list_foundation_risks: [object({
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    report: bool,
    limit: { type: 'integer', minimum: 1, maximum: 200 },
    offset: intGe0
  }, []), 'List persistent sanitized Foundation risks and opportunities'],
  record_foundation_risk: [object({
    action: { type: 'string', enum: ['upsert', 'transition'] },
    riskId: idStr,
    severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
    category: str,
    state: { type: 'string', enum: ['open', 'mitigated', 'accepted_with_rationale', 'superseded'] },
    ownerId: idStr,
    systemId: idStr,
    title: str,
    summary: str,
    rationale: str,
    evidenceRefs: strArr({ maxItems: 32 }),
    seedFromProposal: bool,
    expectedUpdatedAt: str
  }, []), 'Record a new open reported Foundation risk or seed known findings. Creator decisions require local authority; deterministic risks are controlled only by the Core checker.'],
  get_project_activation: [object({}, []), 'Inspect project activation and local consent status with compact resume hint (never returns secrets)'],
  request_project_consent: [object({ ttlSeconds: { type: 'integer', minimum: 60, maximum: 3600 } }, []), 'Request human local consent for the current project without self-approving or exposing tokens'],
  propose_incremental_evolution: [object({
    targetPaths: strArr({ minItems: 1, maxItems: 50 }),
    missionId: idStr,
    reason: { ...nonEmptyStr, maxLength: 1000 },
    maxFiles: { type: 'integer', minimum: 1, maximum: 2000 },
    maxTotalReadBytes: { type: 'integer', minimum: 1024, maximum: 2097152 }
  }, ['targetPaths'], {
    examples: [{ targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'], reason: 'Resolve gap:unmapped-impact with comparative specialist options' }]
  }), 'Inspect an unmapped or new domain incrementally and propose comparative Foundation evolution options without altering materialized entities'],
  list_incremental_evolutions: [object({
    state: { type: 'string', enum: ['proposed', 'applied', 'rejected'] },
    missionId: idStr,
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    offset: intGe0
  }, []), 'List incremental Foundation evolution proposals and their localized deltas']
};
