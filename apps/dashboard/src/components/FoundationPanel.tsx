import React, { useCallback, useEffect, useState } from 'react';
import { dashboardApi } from '../api';

interface FoundationPanelProps {
  project: string;
  token: string;
  demo: boolean;
  replayMode: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

interface ArchitectureNode {
  id: string;
  label?: string;
  name?: string;
  rootPath?: string;
  fileCount?: number;
}

interface ArchitectureEdge {
  from: string;
  to: string;
  evidence?: string;
}

interface FoundationSessionView {
  sessionId?: string;
  stage?: string;
  updatedAt?: string;
  discovery?: {
    isEmptyProject?: boolean;
    stack?: {
      languages?: string[];
      engines?: Array<{ name: string; version?: string | null }>;
      frameworks?: string[];
    };
    systems?: Array<{ id: string; name: string; rootPath: string; fileCount: number }>;
    existingAgents?: { colmeiaPresent?: boolean; catalogAgents?: unknown[]; installedSkills?: string[]; installedRules?: string[] };
    risksAndGaps?: Array<{ severity: string; id?: string; summary?: string }>;
  };
  proposal?: {
    colmeiaPreserved?: boolean;
    libraryProfile?: string;
    universalCore?: Array<{ id: string; title?: string; family?: string; objective?: string; reusedFromExisting?: boolean }>;
    reusedDefinitions?: Array<{ id: string; title?: string; family?: string; scope?: string }>;
    proposedSpecialists?: Array<{
      id: string;
      title?: string;
      family?: string;
      objective?: string;
      paths?: string[];
      evidence?: string[];
    }>;
    selectedGuardians?: Array<{ checkerId: string; category?: string; reason?: string }>;
    proposedDecrees?: Array<{ id: string; title?: string; reason?: string }>;
    systemDossiers?: Array<{ systemId: string; title?: string; dossierPath?: string; observedFacts?: string[] }>;
    architectureMap?: {
      reviewedCommit?: string;
      nodes?: ArchitectureNode[];
      edges?: ArchitectureEdge[];
    };
  };
  observableCosts?: {
    discoveryBytesRead?: number;
    discoveryDurationMs?: number;
    filesScanned?: number;
    tokenCountStatus?: string;
  };
}

interface ReconnaissanceResult {
  evaluatedAt?: string;
  signalsCount?: number;
  newSystemsCount?: number;
  newEdgesCount?: number;
  recommendations?: Array<{
    action: string;
    targetId: string;
    reason: string;
    evidence?: string[];
  }>;
  metrics?: {
    contextBytesRead?: number;
    durationMs?: number;
    tokenCountStatus?: string;
  };
}

const STAGE_STEPS = [
  { id: 'discovery', label: '1. Descoberta' },
  { id: 'analysis', label: '2. Análise' },
  { id: 'composition', label: '3. Constituição' },
  { id: 'approval', label: '4. Aprovação' },
  { id: 'materialization', label: '5. Materialização' },
  { id: 'completed', label: '6. Ativação' }
];

function stageIndex(stage: string | undefined): number {
  if (!stage || stage === 'not_started') return -1;
  if (stage === 'discovery') return 0;
  if (stage === 'analysis') return 1;
  if (stage === 'composition') return 2;
  if (stage === 'approval') return 3;
  if (stage === 'materialization' || stage === 'activation') return 4;
  if (stage === 'completed') return 5;
  return 2;
}

export const FoundationPanel: React.FC<FoundationPanelProps> = ({
  project,
  token,
  demo,
  replayMode,
  onRefresh,
  onError
}) => {
  const [statusData, setStatusData] = useState<{ exists: boolean; stage: string; session: FoundationSessionView | null } | null>(null);
  const [archMap, setArchMap] = useState<{ available: boolean; reviewedCommit?: string; nodes: ArchitectureNode[]; edges: ArchitectureEdge[] } | null>(null);
  const [recon, setRecon] = useState<ReconnaissanceResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const readOnly = demo || replayMode;

  const reload = useCallback(async () => {
    if (!project) return;
    try {
      const [st, map] = await Promise.all([
        dashboardApi.foundationStatus(project, token),
        dashboardApi.foundationArchitectureMap(project, token)
      ]);
      setStatusData({
        exists: Boolean(st.exists),
        stage: String(st.stage ?? 'not_started'),
        session: (st.session as FoundationSessionView | null) ?? null
      });
      setArchMap({
        available: Boolean(map.available),
        reviewedCommit: map.reviewedCommit,
        nodes: (map.nodes ?? []) as unknown as ArchitectureNode[],
        edges: (map.edges ?? []) as unknown as ArchitectureEdge[]
      });
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  }, [project, token, onError]);

  useEffect(() => {
    reload();
  }, [reload]);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
      await reload();
      await onRefresh();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const session = statusData?.session ?? null;
  const proposal = session?.proposal;
  const discovery = session?.discovery;
  const currentStage = statusData?.stage ?? 'not_started';
  const curIdx = stageIndex(currentStage);

  const nodes = proposal?.architectureMap?.nodes ?? archMap?.nodes ?? [];
  const edges = proposal?.architectureMap?.edges ?? archMap?.edges ?? [];

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText('/magicarchive-bootstrap');
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      onError('Não foi possível copiar o comando para a área de transferência.');
    }
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="entry">
        <div className="entry-head">
          <strong>Ritual de Fundação da Biblioteca</strong>
          <span className="badge">{currentStage}</span>
        </div>
        <p className="meta">
          Inventário determinístico, mapa arquitetônico, Guilda inicial adaptativa e materialização segura pela Academia.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {STAGE_STEPS.map((st, idx) => (
            <span
              key={st.id}
              className="badge"
              style={{
                borderColor: idx <= curIdx ? 'var(--gold)' : 'rgba(200,155,75,0.22)',
                color: idx <= curIdx ? 'var(--gold-soft)' : 'var(--muted)'
              }}
            >
              {st.label}
            </span>
          ))}
        </div>

        <div className="entry-actions" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn-gold"
            disabled={readOnly || Boolean(busy)}
            onClick={() =>
              runAction('propose', async () => {
                await dashboardApi.foundationPropose(project, token, Boolean(session));
              })
            }
          >
            {busy === 'propose' ? 'Inspecionando…' : session ? 'Reinspecionar Projeto' : 'Iniciar Fundação'}
          </button>

          {session && ['composition', 'rolled_back'].includes(currentStage) && (
            <button
              type="button"
              className="btn-gold"
              disabled={readOnly || Boolean(busy)}
              onClick={() =>
                runAction('approve', async () => {
                  await dashboardApi.foundationApprove(project, token, {
                    note: 'Aprovado pelo usuário no Grimório Vivo'
                  });
                })
              }
            >
              {busy === 'approve' ? 'Aprovando…' : 'Aprovar Proposta'}
            </button>
          )}

          {session && currentStage === 'approval' && (
            <button
              type="button"
              className="btn-gold"
              disabled={readOnly || Boolean(busy)}
              onClick={() =>
                runAction('materialize', async () => {
                  await dashboardApi.foundationMaterialize(project, token);
                })
              }
            >
              {busy === 'materialize' ? 'Materializando…' : 'Materializar na Academia'}
            </button>
          )}

          {session && currentStage === 'activation' && (
            <button
              type="button"
              className="btn-gold"
              disabled={readOnly || Boolean(busy)}
              onClick={() =>
                runAction('activate', async () => {
                  await dashboardApi.foundationActivate(project, token, {
                    note: 'Descoberta confirmada no Antigravity'
                  });
                })
              }
            >
              {busy === 'activate' ? 'Confirmando…' : 'Confirmar Ativação no Host'}
            </button>
          )}

          <button
            type="button"
            disabled={readOnly || Boolean(busy)}
            onClick={() =>
              runAction('recon', async () => {
                const res = await dashboardApi.foundationReconnaissance(project, token);
                setRecon(res as unknown as ReconnaissanceResult);
              })
            }
          >
            {busy === 'recon' ? 'Reconhecendo…' : 'Ritual de Reconhecimento'}
          </button>

          <button type="button" onClick={copyCommand}>
            {copiedCmd ? 'Copiado: /magicarchive-bootstrap' : 'Copiar /magicarchive-bootstrap'}
          </button>
        </div>

        {session?.observableCosts && (
          <p className="meta" style={{ marginTop: 8 }}>
            Custo observável: <strong>{session.observableCosts.discoveryBytesRead ?? 0}</strong> bytes lidos ·{' '}
            {session.observableCosts.filesScanned ?? 0} arquivo(s) varrido(s) ·{' '}
            {session.observableCosts.discoveryDurationMs ?? 0} ms · tokens:{' '}
            <code>{session.observableCosts.tokenCountStatus ?? 'unavailable_not_fabricated'}</code>
          </p>
        )}
      </div>

      {discovery && (
        <div className="entry">
          <div className="entry-head">
            <strong>Descoberta do Projeto</strong>
            <span className="badge">{discovery.isEmptyProject ? 'Vazio / Inicial' : `Perfil ${proposal?.libraryProfile ?? 'standard'}`}</span>
          </div>
          <p className="meta">
            Stack: {(discovery.stack?.languages ?? []).join(', ') || 'nenhuma detectada'} · Engines:{' '}
            {(discovery.stack?.engines ?? []).map(e => `${e.name}${e.version ? ' ' + e.version : ''}`).join(', ') || 'nenhuma'}
          </p>
          {discovery.existingAgents?.colmeiaPresent && (
            <p className="meta" style={{ color: 'var(--gold-soft)' }}>
              Colmeia detectada e preservada integralmente ({discovery.existingAgents.catalogAgents?.length ?? 0} definições); nenhum segundo coordenador criado.
            </p>
          )}
          {(discovery.risksAndGaps ?? []).slice(0, 4).map((r, i) => (
            <p key={i} className="meta">
              [{r.severity}] {r.summary ?? r.id}
            </p>
          ))}
        </div>
      )}

      {proposal && (
        <div className="entry">
          <div className="entry-head">
            <strong>Constituição Adaptativa da Guilda</strong>
            <span className="badge">{proposal.proposedSpecialists?.length ?? 0} novo(s) especialista(s)</span>
          </div>
          <p className="meta">
            Núcleo universal ({proposal.universalCore?.length ?? 0}):{' '}
            {(proposal.universalCore ?? []).map(u => `${u.title ?? u.id}${u.reusedFromExisting ? ' [reaproveitado]' : ''}`).join(', ') || '—'}
          </p>
          {(proposal.reusedDefinitions?.length ?? 0) > 0 && (
            <p className="meta">
              Definições importadas/preservadas: {proposal.reusedDefinitions?.map(r => r.id).join(', ')}
            </p>
          )}
          {(proposal.proposedSpecialists ?? []).map(s => (
            <div key={s.id} style={{ padding: '6px 0', borderTop: '1px solid rgba(200,155,75,0.14)' }}>
              <div className="entry-head">
                <strong>{s.title ?? s.id}</strong>
                <span className="badge">{s.family}</span>
              </div>
              <p className="meta">{s.objective}</p>
              <p className="meta">Caminhos: {(s.paths ?? []).join(', ') || '—'}</p>
            </div>
          ))}
          {(proposal.selectedGuardians?.length ?? 0) > 0 && (
            <p className="meta" style={{ marginTop: 6 }}>
              Guardiões: {proposal.selectedGuardians?.map(g => g.checkerId).join(', ')}
            </p>
          )}
          {(proposal.proposedDecrees?.length ?? 0) > 0 && (
            <p className="meta">
              Decretos propostos: {proposal.proposedDecrees?.map(d => d.title ?? d.id).join('; ')}
            </p>
          )}
        </div>
      )}

      <div className="entry">
        <div className="entry-head">
          <strong>Mapa Arquitetônico & Dependências</strong>
          <span className="badge">{nodes.length} nós · {edges.length} arestas</span>
        </div>
        {nodes.length === 0 ? (
          <p className="meta">Nenhum mapa arquitetônico gerado ainda. Inicie a Fundação para mapear os sistemas.</p>
        ) : (
          <>
            <svg
              viewBox="0 0 360 150"
              style={{ width: '100%', height: 150, background: 'rgba(13,10,20,0.72)', border: '1px solid rgba(200,155,75,0.22)', borderRadius: 4, marginTop: 6 }}
              aria-label="Mapa de dependências dos sistemas"
            >
              {nodes.slice(0, 8).map((n, idx, list) => {
                const cols = Math.min(4, Math.max(1, list.length));
                const nx = 48 + (idx % cols) * 84;
                const ny = 38 + Math.floor(idx / cols) * 66;
                return edges
                  .filter(e => e.from === n.id)
                  .map(e => {
                    const targetIdx = list.findIndex(x => x.id === e.to);
                    if (targetIdx < 0) return null;
                    const tx = 48 + (targetIdx % cols) * 84;
                    const ty = 38 + Math.floor(targetIdx / cols) * 66;
                    return (
                      <line
                        key={`${e.from}->${e.to}`}
                        x1={nx}
                        y1={ny}
                        x2={tx}
                        y2={ty}
                        stroke="rgba(216,171,90,0.65)"
                        strokeWidth={1.6}
                      />
                    );
                  });
              })}
              {nodes.slice(0, 8).map((n, idx, list) => {
                const cols = Math.min(4, Math.max(1, list.length));
                const nx = 48 + (idx % cols) * 84;
                const ny = 38 + Math.floor(idx / cols) * 66;
                return (
                  <g key={n.id}>
                    <rect x={nx - 36} y={ny - 15} width={72} height={30} rx={4} fill="#1f1731" stroke="#c89b4b" strokeWidth={1.2} />
                    <text x={nx} y={ny + 3} textAnchor="middle" fill="#efe4cf" fontSize="9">
                      {(n.label ?? n.name ?? n.id).slice(0, 12)}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
              {edges.slice(0, 8).map((e, i) => (
                <p key={i} className="meta">
                  <code>{e.from}</code> → <code>{e.to}</code> ({e.evidence ?? 'dependência observada'})
                </p>
              ))}
            </div>
          </>
        )}
      </div>

      {recon && (
        <div className="entry">
          <div className="entry-head">
            <strong>Ritual de Reconhecimento</strong>
            <span className="badge">{recon.signalsCount ?? 0} sinal(is)</span>
          </div>
          {(recon.recommendations ?? []).length === 0 ? (
            <p className="meta">Nenhuma mudança arquitetônica ou lacuna nova detectada desde a revisão base.</p>
          ) : (
            (recon.recommendations ?? []).map((rec, idx) => (
              <div key={idx} style={{ padding: '4px 0', borderTop: '1px solid rgba(200,155,75,0.14)' }}>
                <p className="meta">
                  <span className="badge">{rec.action}</span> <strong>{rec.targetId}</strong> — {rec.reason}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
