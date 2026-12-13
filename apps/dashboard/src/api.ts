import type {
  CatalogAgent,
  CheckerDefinition,
  CheckerRunResult,
  DiagnosticsReport,
  HistoryEvent,
  KnowledgeEntry,
  SnapshotState
} from './types';
import type { WorldLayout } from './world/model';

export function getToken(): string {
  const fromHash = location.hash.slice(1);
  if (fromHash) {
    sessionStorage.setItem('ma-token', fromHash);
    history.replaceState(null, '', location.pathname);
    return fromHash;
  }
  return sessionStorage.getItem('ma-token') ?? '';
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T>(
  path: string,
  token: string,
  body?: unknown,
  signal?: AbortSignal,
  methodOverride?: 'GET' | 'POST' | 'DELETE',
  idempotencyKey?: string
): Promise<T> {
  const method = methodOverride ?? (body ? 'POST' : 'GET');
  const headers: Record<string, string> = {
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
  };
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {const err=data.error;throw new ApiError(typeof err==='object'&&err!==null&&'message' in err ? String(err.message) : String(err??'HTTP '+res.status),res.status,data);}
  return data as T;
}

export interface StatusResponse {
  projectLabels?: Record<string,{name:string;source:string}>;
  demo: boolean;
  projects: string[];
  catalog: CatalogAgent[];
  coverage: string;
}

export interface KnowledgeResponse {
  results: KnowledgeEntry[];
  dossiers: KnowledgeEntry[];
}

export interface EventStreamCallbacks {
  onEvent: (event: HistoryEvent) => void;
  onStatus: (status: 'connected' | 'reconnecting' | 'disconnected', message?: string) => void;
}

export function subscribeEventStream(
  project: string,
  initialCursor: number,
  token: string,
  callbacks: EventStreamCallbacks
): () => void {
  const controller = new AbortController();
  let cursor = initialCursor;

  (async () => {
    while (!controller.signal.aborted) {
      try {
        const res = await fetch(`/api/stream?project=${encodeURIComponent(project)}&cursor=${cursor}`, {
          credentials: 'same-origin',
          headers: token ? { Authorization: 'Bearer ' + token } : {},
          signal: controller.signal
        });
        if (!res.ok || !res.body) throw new Error('Stream unavailable');
        callbacks.onStatus('connected');

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let sepIdx;
          while ((sepIdx = buffer.indexOf('\n\n')) >= 0) {
            const chunk = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            const dataLine = chunk.split('\n').find(l => l.startsWith('data: '));
            if (!dataLine) continue;
            const parsed = JSON.parse(dataLine.slice(6)) as HistoryEvent;
            if (!Number.isSafeInteger(parsed.cursor) || parsed.cursor <= cursor) continue;
            cursor = parsed.cursor;
            callbacks.onEvent(parsed);
          }
        }
        if (!controller.signal.aborted) throw new Error('Stream ended');
      } catch (err) {
        if (controller.signal.aborted) break;
        callbacks.onStatus('reconnecting', err instanceof Error ? err.message : 'Reconectando…');
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  })();

  return () => controller.abort();
}

export interface OperationView {
 operationId:string; kind:string; status:string; revision:number; epoch:number;
 input:{paths:string[]}; createdAt:string; updatedAt:string; reason?:string;
 result?:{files:{path:string;bytes:number;sha256:string}[];manifestHash:string;limitations:string[]};
}
export interface MissionCriterion {id:string;description:string;type:'technical'|'human'}
export interface ManualEvidenceEntry {
 evidenceId:string;planVersion:number;taskId:string;criterionId:string;outcome:'passed'|'failed';notes:string;evidenceRefs?:string[];actor:string;at:string;
}
export interface IncrementalEvolutionProposal {
 evolutionId:string;projectId:string;missionId?:string|null;targetPaths:string[];recommendedStrategy:string;state:string;revision:number;proposalHash:string;reason?:string;selectedStrategy?:string;rejectionReason?:string;rejectedAt?:string;appliedAt?:string;createdAt:string;updatedAt:string;
}
export interface MissionView {
 missionId:string;projectId:string;parentMissionId:string|null;objective:string;state:string;revision:number;planVersion:number|null;
 scope:{included:string[];excluded:string[]};
 plan:{version:number;hash:string;tasks:{id:string;title:string;weight:number;dependsOn:string[];criteria:MissionCriterion[]}[]}|null;
 manualEvidence?:ManualEvidenceEntry[];
 humanHomologation?:{approved:boolean;planVersion?:number;planHash?:string;reason:string;evidenceRefs?:string[];actor:string;at:string};
 archive?:{archivedFromState:string;closureKind:string;validated:boolean;archivedAt:string;archivedBy:string;reason:string};
}
export interface MissionClosureGates {
 runFinished:boolean;openRunIds?:string[];implemented:boolean;validated:boolean;archived:boolean;closureKind:string|null;staleHomologation?:boolean;
 blockingDecisions:string[];
 pendingHumanCriteria:Array<{taskId:string;criterionId:string;description:string}>;
 failedHumanCriteria:Array<{taskId:string;criterionId:string;description:string}>;
 pendingTechnicalCriteria:Array<{taskId:string;criterionId:string;description:string;checkKind?:string}>;
 failedTechnicalCriteria:Array<{taskId:string;criterionId:string;description:string}>;
 canValidate:boolean;canArchive:boolean;nextAction:string;
}
export interface MissionQuestionView {
 questionId:string;missionId:string;planVersion:number;taskId:string|null;context:string;blocking:boolean;options:{id:string;label:string;impact:string}[];recommendation:string;revision:number;state:string;stale:boolean;expired:boolean;
 answer:{answerId:string;choiceId:string|null;notes:string;action:string;technicalValidation:false}|null;supersedesQuestionId?:string;
}
export interface MissionResume {mission:MissionView;baselineChanged:boolean;liveBaseline:{status:string;commit:string|null;dirtyDigest:string|null;reason?:string};bindings:{sessionId:string;version:number;state:string}[];blockingTaskIds:string[];acceptedTaskIds?:string[];questions:{items:MissionQuestionView[];nextCursor:string|null};diagnostics?:{baselineMatches:boolean;allowedTransitions?:string[];inconsistencies?:Array<{code:string;severity:string;message:string}>;closureGates?:MissionClosureGates};limitations:string[]}
export interface CriterionResult {resultId:string;planVersion:number;taskId:string;criterionId:string;accepted:boolean;reasonCodes:string[];gateVersion:string}
export interface ObservatorySummary {enabled:boolean;provenance:string;hostDiscovery:string;tokens:{status:string;value:null};quota:{status:string;value:null};attribution:string;observations:number;identifiedInvocations:number;unidentifiedObservations:number;models:{modelName:string|null;count:number}[];conflictingModelInvocations?:number}
export interface CodexEntry {preferenceId:string;revision:number;type:'rule'|'preference'|'hypothesis'|'context_decision';subject:string;text:string;state:'active'|'disabled';authority:string}
export interface CodexView {items:CodexEntry[];truncated:boolean;possibleConflicts:{subject:string;preferenceIds:string[];status:string}[]}
export const dashboardApi = {
 codex:(project:string,token:string,signal?:AbortSignal)=>apiFetch<CodexView>(`/api/v1/codex?project=${encodeURIComponent(project)}&includeDisabled=true`,token,undefined,signal),
 saveCodex:(project:string,token:string,entry:Omit<CodexEntry,'revision'|'authority'>&{expectedRevision:number})=>apiFetch<CodexEntry>(`/api/v1/codex?project=${encodeURIComponent(project)}`,token,entry),
 removeCodex:(project:string,token:string,entry:CodexEntry)=>apiFetch<unknown>(`/api/v1/codex/remove?project=${encodeURIComponent(project)}`,token,{preferenceId:entry.preferenceId,expectedRevision:entry.revision,confirm:true}),
 observatory: (project:string,token:string,signal?:AbortSignal) => apiFetch<ObservatorySummary>(`/api/v1/observatory?project=${encodeURIComponent(project)}`,token,undefined,signal),
 setObservatory: (project:string,token:string,enabled:boolean) => apiFetch<{enabled:boolean}>(`/api/v1/observatory?project=${encodeURIComponent(project)}`,token,{enabled}),
 purgeObservatory: (project:string,token:string) => apiFetch<{deleted:number}>(`/api/v1/observatory?project=${encodeURIComponent(project)}`,token,undefined,undefined,'DELETE'),
 missions: (project:string,token:string,cursor?:string,signal?:AbortSignal) => apiFetch<{items:MissionView[];nextCursor:string|null}>(`/api/v1/missions?project=${encodeURIComponent(project)}${cursor?'&cursor='+encodeURIComponent(cursor):''}`,token,undefined,signal),
 createMission: (project:string,token:string,objective:string,scope:MissionView['scope'],key:string) => apiFetch<MissionView>(`/api/v1/missions?project=${encodeURIComponent(project)}`,token,{objective,scope},undefined,'POST',key),
 resumeMission: (project:string,token:string,id:string,signal?:AbortSignal) => apiFetch<MissionResume>(`/api/v1/missions/${encodeURIComponent(id)}/resume?project=${encodeURIComponent(project)}`,token,undefined,signal),
 missionResults: (project:string,token:string,id:string,signal?:AbortSignal) => apiFetch<{items:CriterionResult[]}>(`/api/v1/missions/${encodeURIComponent(id)}/results?project=${encodeURIComponent(project)}`,token,undefined,signal),
 missionQuestions: (project:string,token:string,id:string,cursor:string) => apiFetch<{items:MissionQuestionView[];nextCursor:string|null}>(`/api/v1/questions?project=${encodeURIComponent(project)}&missionId=${encodeURIComponent(id)}&cursor=${encodeURIComponent(cursor)}`,token),
 recordManualEvidence: (project:string,token:string,id:string,body:{expectedRevision:number;planVersion:number;taskId:string;criterionId:string;outcome:'passed'|'failed';notes:string;evidenceRefs?:string[]},key:string) => apiFetch<{recorded:boolean;evidenceId:string;mission:MissionView}>(`/api/v1/missions/${encodeURIComponent(id)}/manual-evidence?project=${encodeURIComponent(project)}`,token,body,undefined,'POST',key),
 acceptTask: (project:string,token:string,id:string,body:{expectedRevision:number;expectedPlanVersion:number;expectedPlanHash:string;taskId:string;reason:string},key:string) => apiFetch<{receipt:{receiptHash:string;taskId:string;nativeIndependentReviewVerified:false;writeAuthorized:false};mission:MissionView;executionAuthorized:false}>(`/api/v1/missions/${encodeURIComponent(id)}/task-acceptance?project=${encodeURIComponent(project)}`,token,body,undefined,'POST',key),
 validateMission: (project:string,token:string,id:string,body:{expectedRevision:number;expectedPlanVersion?:number;expectedPlanHash?:string;acceptAllHumanCriteria?:boolean;acceptCriterionIds?:string[];reason:string;evidenceRefs?:string[]},key:string) => apiFetch<MissionView>(`/api/v1/missions/${encodeURIComponent(id)}/validate?project=${encodeURIComponent(project)}`,token,body,undefined,'POST',key),
 transitionMission: (project:string,token:string,id:string,body:{expectedRevision:number;targetState:string;reason:string},key:string) => apiFetch<MissionView>(`/api/v1/missions/${encodeURIComponent(id)}/transitions?project=${encodeURIComponent(project)}`,token,body,undefined,'POST',key),
 answerMissionQuestion: (project:string,token:string,q:MissionQuestionView,action:'choose'|'defer',choiceId:string|null,notes:string,key:string) => apiFetch<MissionQuestionView>(`/api/v1/questions/${encodeURIComponent(q.questionId)}/answers?project=${encodeURIComponent(project)}`,token,{expectedRevision:q.revision,planVersion:q.planVersion,action,choiceId,notes},undefined,'POST',key),
 operations: (project:string,token:string,cursor?:string) => apiFetch<{items:OperationView[];nextCursor:string|null}>(`/api/v1/operations?project=${encodeURIComponent(project)}${cursor?'&cursor='+encodeURIComponent(cursor):''}`,token),
 inspectWorkspace: (project:string,token:string,paths:string[],key:string) => apiFetch<OperationView>(`/api/v1/operations?project=${encodeURIComponent(project)}`,token,{kind:'workspace.inspect',input:{paths}},undefined,'POST',key),
 cancelOperation: (project:string,token:string,op:OperationView) => apiFetch<OperationView>(`/api/v1/operations/${encodeURIComponent(op.operationId)}/cancel?project=${encodeURIComponent(project)}`,token,{expectedRevision:op.revision}),
 reconcileOperation: (project:string,token:string,op:OperationView,reason:string) => apiFetch<OperationView>(`/api/v1/operations/${encodeURIComponent(op.operationId)}/reconcile?project=${encodeURIComponent(project)}`,token,{expectedRevision:op.revision,reason}),
  status: (token: string, signal?: AbortSignal) => apiFetch<StatusResponse>('/api/status', token, undefined, signal),
  catalog: (project: string, token: string, signal?: AbortSignal) =>
    apiFetch<{ agents: CatalogAgent[]; conflicts?: unknown[]; warnings?: string[] }>(`/api/catalog?project=${encodeURIComponent(project)}`, token, undefined, signal),
  snapshot: (project: string, token: string, through?: number, signal?: AbortSignal) =>
    apiFetch<SnapshotState>(`/api/snapshot?project=${encodeURIComponent(project)}${through !== undefined ? '&through=' + through : ''}`, token, undefined, signal),
  history: (project: string, cursor: number, token: string, signal?: AbortSignal) =>
    apiFetch<HistoryEvent[]>(`/api/history?project=${encodeURIComponent(project)}&cursor=${cursor}`, token, undefined, signal),
  knowledge: (project: string, query: string, token: string, signal?: AbortSignal) =>
    apiFetch<KnowledgeResponse>(`/api/knowledge?project=${encodeURIComponent(project)}&q=${encodeURIComponent(query)}`, token, undefined, signal),
  diagnostics: (project: string, token: string) =>
    apiFetch<DiagnosticsReport>(`/api/diagnostics?project=${encodeURIComponent(project)}`, token),
  exportEvents: (project: string, token: string) =>
    apiFetch<unknown>(`/api/export?project=${encodeURIComponent(project)}`, token),
  checkers: (project: string, token: string, signal?: AbortSignal) =>
    apiFetch<{ checkers: CheckerDefinition[] }>(`/api/checkers?project=${encodeURIComponent(project)}`, token, undefined, signal),
  runChecker: (project: string, id: string, token: string) =>
    apiFetch<CheckerRunResult>(`/api/checkers/run?project=${encodeURIComponent(project)}`, token, { id }),
  decision: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<unknown>(`/api/decision?project=${encodeURIComponent(project)}`, token, payload),
  academyDiff: (project: string, candidateId: string, token: string,version?:number) =>
    apiFetch<unknown>(`/api/academy/diff?project=${encodeURIComponent(project)}&candidateId=${encodeURIComponent(candidateId)}${version===undefined?'':'&version='+version}`, token),
  promotionGates:(project:string,token:string)=>apiFetch<{items:Array<{gateId:string;gateHash:string;eligibleForLocalInstall:boolean;candidatePackageHash:string;spec:{candidate:{entityId:string;version:number}}}>}>(`/api/v1/promotion-gates?project=${encodeURIComponent(project)}`,token),
  academyInstall: (project: string, candidateId: string, expectedHash: string, token: string,gate?:{gateId:string;gateHash:string},binding?:{version:number;expectedCandidateRevision:number}) =>
    apiFetch<unknown>(`/api/academy/install?project=${encodeURIComponent(project)}`, token, { candidateId, expectedHash,...gate,...binding }),
  academyRollback: (project: string, operationId: string, reason: string, token: string) =>
    apiFetch<unknown>(`/api/academy/rollback?project=${encodeURIComponent(project)}`, token, { operationId, reason }),
  metrics: (project: string, token: string) =>
    apiFetch<Record<string, unknown>>(`/api/metrics?project=${encodeURIComponent(project)}`, token),
  metricsSettings: (project: string, token: string) =>
    apiFetch<{ projectId: string; optIn: boolean }>(`/api/metrics/settings?project=${encodeURIComponent(project)}`, token),
  setMetricsSettings: (project: string, token: string, optIn: boolean) =>
    apiFetch<{ projectId: string; optIn: boolean }>(`/api/metrics/settings?project=${encodeURIComponent(project)}`, token, { optIn }),
  purgeTelemetry: (project: string, token: string) =>
    apiFetch<{ purgedOutcomes: number; purgedTelemetry: number }>(`/api/metrics/telemetry?project=${encodeURIComponent(project)}`, token, undefined, undefined, 'DELETE'),
  getWorldLayout: (project: string, token: string, signal?: AbortSignal, through?: number) =>
    apiFetch<{ exists: boolean; historicalMatch?: boolean; fallbackCurrent?: boolean; layout: WorldLayout | null }>(
      `/api/world/layout?project=${encodeURIComponent(project)}${through !== undefined ? '&through=' + through : ''}`,
      token,
      undefined,
      signal
    ),
  saveWorldLayout: (project: string, token: string, layout: WorldLayout, expectedRevision?: number, forceSeedReset = false) =>
    apiFetch<{ saved: boolean; revision?: number }>(
      `/api/world/layout?project=${encodeURIComponent(project)}`,
      token,
      { layout, ...(expectedRevision !== undefined ? { expectedRevision } : {}), ...(forceSeedReset ? { forceSeedReset: true } : {}) }
    ),
  helpOpinion: (project: string, token: string, body: Record<string, unknown>) =>
    apiFetch<unknown>(`/api/help/opinion?project=${encodeURIComponent(project)}`, token, body),
  helpResolve: (project: string, token: string, body: Record<string, unknown>) =>
    apiFetch<unknown>(`/api/help/resolve?project=${encodeURIComponent(project)}`, token, body),
  foundationProgress: (project: string, token: string, signal?: AbortSignal) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/progress?project=${encodeURIComponent(project)}`, token, undefined, signal),
  foundationBeginGuidance: (project: string, token: string, payload: Record<string, unknown> = {}) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/guidance?project=${encodeURIComponent(project)}`, token, payload),
  foundationComposeGuided: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/propose?project=${encodeURIComponent(project)}`, token, payload),
  foundationCancelRevisionJob: (project: string, token: string, jobId: string) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/revision-jobs/cancel?project=${encodeURIComponent(project)}`, token, {jobId}),
  foundationStatus: (project: string, token: string, signal?: AbortSignal) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/status?project=${encodeURIComponent(project)}`, token, undefined, signal),
  foundationPreviewArtifact: (project: string, token: string, path: string, proposalHash: string, previewHash: string, offset: number, signal?: AbortSignal, reconciliationDecisions?: Record<string, unknown>) =>
    reconciliationDecisions && Object.keys(reconciliationDecisions).length > 0
      ? apiFetch<{content:string;nextOffset:number|null;offset:number;totalCharacters:number;artifactHash:string;proposalHash:string;previewHash:string}>(`/api/foundation/preview/artifact?project=${encodeURIComponent(project)}`, token, { path, expectedProposalHash: proposalHash, expectedPreviewHash: previewHash, offset, reconciliationDecisions }, signal, 'POST')
      : apiFetch<{content:string;nextOffset:number|null;offset:number;totalCharacters:number;artifactHash:string;proposalHash:string;previewHash:string}>(`/api/foundation/preview/artifact?project=${encodeURIComponent(project)}&path=${encodeURIComponent(path)}&expectedProposalHash=${encodeURIComponent(proposalHash)}&expectedPreviewHash=${encodeURIComponent(previewHash)}&offset=${offset}`,token,undefined,signal),
  foundationPreview: (project: string, token: string, signal?: AbortSignal) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/preview?project=${encodeURIComponent(project)}`, token, undefined, signal),
  foundationPreviewWithDecisions: (project: string, token: string, payload: Record<string, unknown>, signal?: AbortSignal) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/preview?project=${encodeURIComponent(project)}`, token, payload, signal, 'POST'),
  foundationDiscover: (project: string, token: string, force = false) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/discover?project=${encodeURIComponent(project)}`, token, { force }),
  foundationPropose: (project: string, token: string, force = false) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/propose?project=${encodeURIComponent(project)}`, token, { force }),
  foundationRevise: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/revise?project=${encodeURIComponent(project)}`, token, payload),
  foundationDecision: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/decision?project=${encodeURIComponent(project)}`,token,payload),
  foundationApprove: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/approve?project=${encodeURIComponent(project)}`, token, payload),
  foundationMaterialize: (project: string, token: string, payload: Record<string, unknown> = {}) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/materialize?project=${encodeURIComponent(project)}`, token, payload),
  foundationActivate: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/activate?project=${encodeURIComponent(project)}`, token, payload),
  foundationArchitectureMap: (project: string, token: string) =>
    apiFetch<{ available: boolean; reviewedCommit?: string; investigationState?: string; nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>> }>(
      `/api/foundation/architecture-map?project=${encodeURIComponent(project)}`,
      token
    ),
  foundationQuality: (project: string, token: string) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/quality?project=${encodeURIComponent(project)}`, token),
  foundationRegeneratePlan: (project: string, token: string) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/regenerate/plan?project=${encodeURIComponent(project)}`, token, {}),
  foundationRegenerateApply: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/regenerate/apply?project=${encodeURIComponent(project)}`, token, payload),
  foundationReconnaissance: (project: string, token: string) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/reconnaissance?project=${encodeURIComponent(project)}`, token, {}),
  listIncrementalEvolutions: (project: string, token: string, signal?: AbortSignal) =>
    apiFetch<{ items: IncrementalEvolutionProposal[]; totalCount: number; nextOffset: number | null }>(
      `/api/foundation/evolution/list?project=${encodeURIComponent(project)}`,
      token,
      undefined,
      signal
    ),
  applyIncrementalEvolution: (project: string, token: string, payload: { evolutionId: string; expectedHash: string; selectedStrategy?: string }) =>
    apiFetch<IncrementalEvolutionProposal>(`/api/foundation/evolution/apply?project=${encodeURIComponent(project)}`, token, payload),
  rejectIncrementalEvolution: (project: string, token: string, payload: { evolutionId: string; expectedHash: string; reason: string }) =>
    apiFetch<IncrementalEvolutionProposal>(`/api/foundation/evolution/reject?project=${encodeURIComponent(project)}`, token, payload)
};
