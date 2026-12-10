export type RoomId =
  | 'council'
  | 'workshops'
  | 'academy'
  | 'archive'
  | 'guardians'
  | 'scribes'
  | 'reporter'
  | 'correspondence';

export interface CatalogAgent {
  id: string;
  family?: string;
  role: string;
  title: string;
  scope?: string;
  origin?: string;
  version?: string | number;
  description?: string;
  competencies?: string[];
  triggers?: string[];
  paths?: string[];
  state?: string;
  entityKind?: string;
  executionMode?: string;
  lifecycleKind?: 'permanent' | 'temporary';
  executableMage?: boolean;
  skillPath?: string | null;
  hostAvailability?: string;
  definition?: { artifactKind?: string; scope?: string; executableMage?: boolean };
  projection?: { hostSurface?: string; hostDiscoveryStatus?: string };
}

export interface EntityEvidenceProjection {
  entityId: string;
  entityVersion?: number;
  entityHash?: string | null;
  executionMode?: string | null;
  proposed: boolean;
  approved: boolean;
  materialized: boolean;
  hostDiscovered: {
    confirmed: boolean;
    skillConfirmedInHost?: boolean;
    subagentConfirmed?: boolean;
    primaryAgentConfirmed?: boolean;
    hostDefinitionId?: string | null;
  };
  usedInMission: {
    count: number;
    runIds?: string[];
    lastUsedAt?: string | null;
  };
  outcomeReported: {
    count: number;
    lastReportedAt?: string | null;
  };
  independentlyValidated: {
    count: number;
    evidenceRefs?: string[];
    lastValidatedAt?: string | null;
  };
}

export interface PlanLeafProgress {
  id: string;
  title?: string;
  weight: number;
  validated: number;
  reported: number;
}

export interface RunProjection {
  id: string;
  sessionId: string;
  agent: string;
  state: string;
  last?: string;
  plan?: {
    version: number;
    title?: string;
    tasks: Array<{ id: string; title?: string; weight: number; parentId?: string; dependsOn?: string[] }>;
  } | null;
  blockedTasks?: string[];
  progress: {
    percent: number | null;
    coverage: number | null;
    leaves: PlanLeafProgress[];
  };
}

export interface QuestionProjection {
  questionId: string;
  sessionId: string;
  runId: string;
  taskId?: string;
  planVersion?: number;
  context?: string;
  blocking?: boolean;
  impact?: string;
  author?: string;
  options?: string[];
  recommendation?: string;
  paths?: string[];
  deadline?: string;
  answer?: string;
  answerEventId?: string;
  deferReason?: string;
  closeReason?: string;
  dismissReason?: string;
  state: string;
  stale?: boolean;
  openedAt?: string;
}

export interface HelpRequestProjection {
  helpId: string;
  sessionId: string;
  runId: string;
  taskId?: string;
  problem: string;
  context?: string;
  tried?: string;
  suggestedSpecialist?: string;
  requestType: 'opinion' | 'review' | 'implementation';
  risk?: string;
  state: 'open' | 'opinions_recorded' | 'resolved' | 'rejected';
  opinions: Array<{
    author: string;
    recommendation: string;
    divergence?: string;
    evidenceRefs?: string[];
    at: string;
  }>;
  resolution?: {
    author: string;
    decision: string;
    reason: string;
    at: string;
  } | null;
}

export interface CandidateProjection {
  successorOf?: {version:number|null;packageHash:string|null}|null;
  lastActivation?: {version:number|null;packageHash:string|null;hostDefinitionId:string;provenance:string}|null;
  installedRecord?: {version:number|null;packageHash:string|null;operationId:string|null}|null;
  candidateId: string;
  title?: string;
  reason?: string;
  alternatives?: string;
  decision?: string;
  version?: number;
  revision?: number;
  packageHash?: string;
  approvedHash?: string;
  hostDefinitionId?: string;
  state: string;
  stagingIntegrity?: {
    exists: boolean;
    integrityOk: boolean;
    computedHash?: string | null;
    matchesProposed?: boolean;
    version?: number | null;
    conflictCount?: number;
  };
  history?: Array<{ type: string; source: string; actor: string; revision?: number; packageHash?: string; evidence?: string[]; at: string }>;
}

export interface SnapshotState {
  cursor: number;
  runs: RunProjection[];
  questions: QuestionProjection[];
  helpRequests?: HelpRequestProjection[];
  relations?: Array<{ type: string; from: string; to: string; helpId?: string; taskId?: string }>;
  candidates: CandidateProjection[];
  decrees: Array<Record<string, unknown>>;
  incidents: Array<Record<string, unknown>>;
  tools: Array<{ type: string; source: string; runId: string; sessionId: string; toolName?: string; toolId?: string }>;
  entityEvidence?: EntityEvidenceProjection[];
  academySummary?: {
    candidates: number;
    curationPending: number;
    stagedEntities: number;
    total: number;
  };
  correlation?: { hookEvents: number; declaredRuns: number; sharedSessionIds: string[] };
  unattributed?: number;
  lastEvent?: string | null;
}

export interface KnowledgeEntry {
  id: string;
  type: string;
  title: string;
  path: string;
  scope?: string;
  status?: string;
  version?: string;
  needsReview?: boolean | null;
  reviewState?: string;
  reviewReason?: string;
  stalenessKind?: string;
  propagationNote?: string;
  matchReason?: string;
  snippet?: string;
  description?: string;
}

export interface CheckerDefinition {
  checkerId: string;
  version: number;
  description: string;
  category: string;
  sideEffects: string;
  requiredCapabilities: string[];
}

export interface CheckerRunResult {
  executionId: string;
  checkerId: string;
  status: string;
  totalFindings: number;
  durationMs: number;
  findings: Array<{ code: string; severity: string; path: string; expected: string; observed: string; suggestion: string }>;
  limitations: string[];
}

export interface HistoryEvent {
  cursor: number;
  eventId: string;
  eventType: string;
  projectId: string;
  sessionId: string;
  runId: string;
  taskId?: string;
  agentDefinitionId: string;
  source: string;
  occurredAt: string;
  receivedAt: string;
  payload: Record<string, unknown>;
  evidenceRefs: string[];
}

export interface DiagnosticsReport {
  service: boolean;
  demo: boolean;
  project: string;
  registered: boolean;
  correlation?: { hookEvents: number; declaredRuns: number; sharedSessionIds: string[] };
  lastEvent?: string | null;
  queueFailed?: number;
  queue?: { pending: number; retrying: number; failed: number; totalBytes: number };
  hostAcceptance?: string;
}
