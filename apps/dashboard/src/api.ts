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
  const res = await fetch(path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    signal
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {const err=data.error;throw new ApiError(typeof err==='object'&&err!==null&&'message' in err ? String(err.message) : String(err??'HTTP '+res.status),res.status,data);}
  return data as T;
}

export interface StatusResponse {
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
          headers: { Authorization: 'Bearer ' + token },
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
export const dashboardApi = {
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
  academyDiff: (project: string, candidateId: string, token: string) =>
    apiFetch<unknown>(`/api/academy/diff?project=${encodeURIComponent(project)}&candidateId=${encodeURIComponent(candidateId)}`, token),
  academyInstall: (project: string, candidateId: string, expectedHash: string, token: string) =>
    apiFetch<unknown>(`/api/academy/install?project=${encodeURIComponent(project)}`, token, { candidateId, expectedHash }),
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
  foundationStatus: (project: string, token: string, signal?: AbortSignal) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/status?project=${encodeURIComponent(project)}`, token, undefined, signal),
  foundationPreview: (project: string, token: string, signal?: AbortSignal) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/preview?project=${encodeURIComponent(project)}`, token, undefined, signal),
  foundationDiscover: (project: string, token: string, force = false) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/discover?project=${encodeURIComponent(project)}`, token, { force }),
  foundationPropose: (project: string, token: string, force = false) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/propose?project=${encodeURIComponent(project)}`, token, { force }),
  foundationRevise: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/revise?project=${encodeURIComponent(project)}`, token, payload),
  foundationApprove: (project: string, token: string, payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/approve?project=${encodeURIComponent(project)}`, token, payload),
  foundationMaterialize: (project: string, token: string) =>
    apiFetch<Record<string, unknown>>(`/api/foundation/materialize?project=${encodeURIComponent(project)}`, token, {}),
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
    apiFetch<Record<string, unknown>>(`/api/foundation/reconnaissance?project=${encodeURIComponent(project)}`, token, {})
};
