import React, { useCallback, useEffect, useState } from 'react';
import { dashboardApi } from '../api';
import { FoundationMapPreview } from './foundation/FoundationMapPreview';
import type { WorldLayout } from '../world/model';
import type { CatalogAgent, SnapshotState } from '../types';

interface FoundationPanelProps {
  currentLayout: WorldLayout;
  currentCatalog: CatalogAgent[];
  snapshot: SnapshotState;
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
  kind?: string;
  confidence?: string;
  evidence?: string;
}

interface PreviewFile {
  relativePath: string;
  kind: string;
  action: string;
  diffSummary: string;
  customizedExternally?: boolean;
  beforeText?: string | null;
  afterText?: string | null;
}

interface MaterializedDef {
  id: string;
  title?: string;
  targetKind: string;
  skillPath?: string | null;
  version: number;
  packageHash?: string | null;
}

interface FoundationSessionView {
  sessionId?: string;
  stage?: string;
  updatedAt?: string;
  rollbackConflicts?: Array<{ relativePath?: string; reason?: string; kind?: string }>;
  discovery?: {
    isEmptyProject?: boolean;
    completeness?: { truncated?: boolean; truncationReasons?: string[] };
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
    proposalVersion?: number;
    proposalHash?: string;
    revisions?: Array<{ version: number; author: string; summary: string; at: string }>;
    colmeiaPreserved?: boolean;
    libraryProfile?: string;
    universalCore?: Array<{ id: string; title?: string; family?: string; executionMode?: string; objective?: string; reusedFromExisting?: boolean }>;
    reusedDefinitions?: Array<{ id: string; title?: string; family?: string; entityKind?: string; scope?: string }>;
    proposedSpecialists?: Array<{
      id: string;
      title?: string;
      family?: string;
      role?: string;
      objective?: string;
      paths?: string[];
      evidence?: string[];
      hostAvailability?: string;
    }>;
    proposedSkills?:Array<{id:string}>;
    proposedContracts?:Array<{id:string}>;
    selectedGuardians?: Array<{ checkerId: string; category?: string; reason?: string }>;
    proposedDecrees?: Array<{ id: string; title?: string; reason?: string }>;
    systemDossiers?: Array<{ systemId: string; title?: string; dossierPath?: string; observedFacts?: string[] }>;
    architectureMap?: {
      reviewedCommit?: string;
      investigationState?: string;
      nodes?: ArchitectureNode[];
      edges?: ArchitectureEdge[];
    };
  };
  qualityReport?: {
    foundationSummary?: {eligibleForApproval?:boolean; readyToMaterialize?:boolean; state?:string};
    deterministicValidation?: {
      passed?: boolean;
      blockingCount?: number;
      warningCount?: number;
      acceptableGapCount?: number;
    };
    semanticReview?: {
      status?: string;
      certifiesIntellectualQuality?: boolean;
      complete?: boolean;
      revisionCount?: number;
    };
  };
  materialization?: {
    materializedDefinitions?: MaterializedDef[];
    journalOperationId?: string;
  };
  activation?: {
    confirmedHostIds?: string[];
    requiredCount?: number;
    confirmedCount?: number;
    coverageRatio?: number;
    note?: string;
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
  { id: 'awaiting_host_discovery', label: '6. Aguardando / Parcial' },
  { id: 'completed', label: '7. Concluído' }
];

function stageIndex(stage: string | undefined): number {
  if (!stage || stage === 'not_started') return -1;
  if (stage === 'discovery') return 0;
  if (stage === 'analysis') return 1;
  if (stage === 'composition' || stage === 'rolled_back' || stage === 'rollback_incomplete') return 2;
  if (stage === 'approval') return 3;
  if (stage === 'materialization' || stage === 'activation') return 4;
  if (stage === 'awaiting_host_discovery' || stage === 'partially_confirmed') return 5;
  if (stage === 'completed') return 6;
  return 2;
}

export const FoundationPanel: React.FC<FoundationPanelProps> = ({
  currentLayout,currentCatalog,snapshot,
  project,
  token,
  demo,
  replayMode,
  onRefresh,
  onError
}) => {
  const [statusData, setStatusData] = useState<{ exists: boolean; stage: string; session: FoundationSessionView | null } | null>(null);
  const [previewData, setPreviewData] = useState<{ proposalVersion?: number; proposalHash?: string; previewHash?: string; hasConflicts?: boolean; files: PreviewFile[] } | null>(null);
  const [archMap, setArchMap] = useState<{ available: boolean; reviewedCommit?: string; investigationState?: string; nodes: ArchitectureNode[]; edges: ArchitectureEdge[] } | null>(null);
  const [recon, setRecon] = useState<ReconnaissanceResult | null>(null);
  const [regenPlan, setRegenPlan] = useState<{ planId?: string; projectId?: string; hasConflicts?: boolean; semanticReviewed?: boolean; learningReviewRequired?:number; learningInventory?:{entries:Array<{path:string;hash:string}>;excluded:Array<{path:string;reason:string}>;events:{count:number;cursor:number}}; learningReviews?:Array<{path:string;disposition:string;summary:string}>; proposedSpecialists?: Array<{id:string;title?:string;role?:string;family?:string}>; proposalHash?: string; proposalVersion?: number; entityPlan?: Array<{ relativePath: string; action: string; reason: string; beforeText?: string|null; afterText?: string|null }> } | null>(null);
  const [regenChoices,setRegenChoices] = useState<Record<string,string>>({});
  useEffect(()=>{ setRegenPlan(null); setRegenChoices({}); },[project]);
  const [selectedConfirmIds, setSelectedConfirmIds] = useState<string[]>([]);
  const [confirmEvidence, setConfirmEvidence] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const readOnly = demo || replayMode;

  const reload = useCallback(async () => {
    if (!project) return;
    const ac = new AbortController();
    try {
      const [st, map] = await Promise.all([
        dashboardApi.foundationStatus(project, token, ac.signal),
        dashboardApi.foundationArchitectureMap(project, token)
      ]);
      const sessionObj = (st.session as FoundationSessionView | null) ?? null;
      setStatusData({
        exists: Boolean(st.exists),
        stage: String(st.stage ?? 'not_started'),
        session: sessionObj
      });
      setArchMap({
        available: Boolean(map.available),
        reviewedCommit: map.reviewedCommit,
        investigationState: map.investigationState,
        nodes: (map.nodes ?? []) as unknown as ArchitectureNode[],
        edges: (map.edges ?? []) as unknown as ArchitectureEdge[]
      });
      if (sessionObj && !demo) {
        try {
          const prev = await dashboardApi.foundationPreview(project, token, ac.signal);
          setPreviewData({
            proposalVersion: Number(prev.proposalVersion ?? 1),
            proposalHash: String(prev.proposalHash ?? ''),
            previewHash: String(prev.previewHash ?? ''),
            hasConflicts: Boolean(prev.hasConflicts),
            files: (prev.files ?? []) as PreviewFile[]
          });
        } catch {
          setPreviewData(null);
        }
      } else {
        setPreviewData(null);
      }
    } catch (e) {
      if (!ac.signal.aborted) onError(e instanceof Error ? e.message : String(e));
    }
    return () => ac.abort();
  }, [project, token, demo, onError]);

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
  const matDefs = session?.materialization?.materializedDefinitions ?? [];

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText('/magicarchive-bootstrap');
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      onError('Não foi possível copiar o comando para a área de transferência.');
    }
  };

  const toggleConfirmId = (id: string) => {
    setSelectedConfirmIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {replayMode && (
        <div className="entry" style={{ borderColor: 'var(--gold)' }}>
          <p className="meta" style={{ color: 'var(--gold-soft)' }}>
            <strong>Aviso de Replay:</strong> O estado da Fundação reflete a configuração atual do repositório local (somente leitura), não o cursor histórico selecionado.
          </p>
        </div>
      )}

      <div className="entry">
        <div className="entry-head">
          <strong>Ritual de Fundação da Biblioteca</strong>
          <span className="badge">{currentStage}</span>
        </div>
        <p className="meta">
          Inventário determinístico, revisão semântica do Arquimago, preview com hash-base, journal durável e confirmação explícita do host.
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

        {proposal && <p className="meta">Papéis gerais: {proposal.universalCore?.length??0} · especialistas propostos: {proposal.proposedSpecialists?.length??0} · skills propostas: {proposal.proposedSkills?.length??0} · verificadores selecionados: {proposal.selectedGuardians?.length??0} · dossiês: {proposal.systemDossiers?.length??0} · contratos propostos: {proposal.proposedContracts?.length??0} · definições materializadas: {matDefs.length}. Propostas não representam agentes ativos.</p>}
        {(session?.rollbackConflicts?.length ?? 0) > 0 && (
          <p className="meta" style={{ color: '#ff8a8a', marginTop: 8 }}>
            <strong>Rollback incompleto:</strong> conflitos externos detectados em{' '}
            {session?.rollbackConflicts?.map(c => c.relativePath ?? c.kind).join(', ')}. Resolva manualmente antes de prosseguir.
          </p>
        )}

        <div className="entry-actions" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn-gold"
            disabled={readOnly || Boolean(busy) || ['activation','awaiting_host_discovery','partially_confirmed','completed'].includes(currentStage)}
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
              disabled={readOnly || Boolean(busy) || !session?.qualityReport?.foundationSummary?.eligibleForApproval || !previewData?.previewHash || previewData.proposalHash !== proposal?.proposalHash}
              onClick={() =>
                runAction('approve', async () => {
                  await dashboardApi.foundationApprove(project, token, {
                    expectedProposalHash: proposal?.proposalHash,
                    expectedVersion: proposal?.proposalVersion,
                    expectedPreviewHash: previewData?.previewHash,
                    note: 'Aprovado pelo usuário no Grimório Vivo após conferência de preview'
                  });
                })
              }
            >
              {busy === 'approve' ? 'Aprovando…' : `Aprovar Proposta v${proposal?.proposalVersion ?? 1}`}
            </button>
          )}

          {session && currentStage === 'approval' && (
            <button
              type="button"
              className="btn-gold"
              disabled={readOnly || Boolean(busy) || Boolean(previewData?.hasConflicts)}
              onClick={() =>
                runAction('materialize', async () => {
                  await dashboardApi.foundationMaterialize(project, token);
                })
              }
            >
              {busy === 'materialize' ? 'Materializando…' : 'Materializar na Academia'}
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

          {session && (
            <button
              type="button"
              disabled={readOnly || Boolean(busy)}
              onClick={() =>
                runAction('regen-plan', async () => {
                  const res = await dashboardApi.foundationRegeneratePlan(project, token);
                  setRegenPlan(res as typeof regenPlan); setRegenChoices({});
                })
              }
            >
              {busy === 'regen-plan' ? 'Comparando…' : 'Planejar Regeneração'}
            </button>
          )}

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

      {!replayMode && !demo && (regenPlan?.projectId === project || proposal) && currentLayout.projectId === project && (
        <FoundationMapPreview project={project} current={currentLayout} catalog={currentCatalog} snapshot={snapshot}
          proposed={regenPlan?.projectId === project ? regenPlan.proposedSpecialists ?? [] : proposal?.proposedSpecialists ?? []}/>
      )}
      {previewData && (
        <div className="entry">
          <div className="entry-head">
            <strong>Preview & Diff de Materialização (v{previewData.proposalVersion})</strong>
            <span className="badge">{previewData.hasConflicts ? 'Conflito detectado' : `${previewData.files.length} arquivos`}</span>
          </div>
          <p className="meta">
            Hash da proposta: <code>{previewData.proposalHash?.slice(0, 14) ?? '—'}</code>
          </p>
          {previewData.files.map(f => (
            <details key={f.relativePath} className="meta" style={{ color: f.customizedExternally ? '#ff9c9c' : undefined }}>
              <summary><code>[{f.action}]</code> {f.relativePath} — {f.diffSummary}</summary>
              <p>Atual</p><pre style={{whiteSpace:'pre-wrap',maxHeight:180,overflow:'auto'}}>{f.beforeText ?? '(novo arquivo)'}</pre>
              <p>Proposto</p><pre style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{f.afterText ?? '(sem conteúdo de prévia)'}</pre>
            </details>
          ))}
        </div>
      )}

      {session && ['activation', 'awaiting_host_discovery', 'partially_confirmed', 'completed'].includes(currentStage) && (
        <div className="entry">
          <div className="entry-head">
            <strong>Discovery & Disponibilidade no Host</strong>
            <span className="badge">
              {session.activation?.confirmedCount ?? 0}/{matDefs.length} confirmados
            </span>
          </div>
          <p className="meta">
            {session.activation?.note ?? 'Aguardando confirmação explícita de discovery no Antigravity com evidência.'}
          </p>
          <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
            {matDefs.map(def => {
              const checked = selectedConfirmIds.includes(def.id);
              const confirmed = session.activation?.confirmedHostIds?.includes(def.id);
              return (
                <label key={def.id} className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={checked}
                    onChange={() => toggleConfirmId(def.id)}
                  />
                  <span>
                    <code>{def.id}</code> ({def.targetKind} v{def.version}) —{' '}
                    <strong>{confirmed ? 'Descoberto no host' : 'Cadastrado localmente'}</strong>
                  </span>
                </label>
              );
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            <input
              type="text"
              disabled={readOnly}
              placeholder="Evidência do host (ex.: agy plugin validate / skill listada)"
              value={confirmEvidence}
              onChange={e => setConfirmEvidence(e.target.value)}
              style={{ flex: '1 1 180px', minWidth: 0, padding: '6px 8px', background: '#140f21', color: '#efe4cf', border: '1px solid rgba(200,155,75,0.35)', borderRadius: 4 }}
            />
            <button
              type="button"
              className="btn-gold"
              disabled={readOnly || Boolean(busy) || selectedConfirmIds.length === 0 || !confirmEvidence.trim()}
              onClick={() =>
                runAction('activate', async () => {
                  const confirmations = selectedConfirmIds.map(id => {
                    const def = matDefs.find(d => d.id === id);
                    return {
                      id,
                      version: def?.version,
                      packageHash: def?.packageHash,
                      hostType: def?.targetKind,
                      evidence: confirmEvidence.trim()
                    };
                  });
                  await dashboardApi.foundationActivate(project, token, { confirmations });
                })
              }
            >
              {busy === 'activate' ? 'Confirmando…' : 'Confirmar Discovery'}
            </button>
          </div>
        </div>
      )}

      {discovery && (
        <div className="entry">
          <div className="entry-head">
            <strong>Descoberta do Projeto</strong>
            <span className="badge">
              {discovery.completeness?.truncated
                ? 'Inventário parcial'
                : discovery.isEmptyProject
                ? 'Vazio / Inicial'
                : `Perfil ${proposal?.libraryProfile ?? 'standard'}`}
            </span>
          </div>
          {discovery.completeness?.truncated && (
            <p className="meta" style={{ color: 'var(--gold-soft)' }}>
              Atenção: {(discovery.completeness.truncationReasons ?? []).join('; ')}
            </p>
          )}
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
            <strong>Constituição Adaptativa da Guilda (v{proposal.proposalVersion ?? 1})</strong>
            <span className="badge">{proposal.proposedSpecialists?.length ?? 0} novo(s) especialista(s)</span>
          </div>
          <p className="meta">
            Núcleo universal ({proposal.universalCore?.length ?? 0}):{' '}
            {(proposal.universalCore ?? [])
              .map(u => `${u.title ?? u.id} [${u.executionMode ?? 'core'}]${u.reusedFromExisting ? ' [reaproveitado]' : ''}`)
              .join(', ') || '—'}
          </p>
          {(proposal.reusedDefinitions?.length ?? 0) > 0 && (
            <p className="meta">
              Definições importadas/preservadas: {proposal.reusedDefinitions?.map(r => `${r.id}${r.entityKind === 'skill_only' ? ' (skill_only)' : ''}`).join(', ')}
            </p>
          )}
          {(proposal.revisions?.length ?? 0) > 0 && (
            <p className="meta" style={{ color: 'var(--gold-soft)' }}>
              Revisões do Arquimago: {proposal.revisions?.map(rv => `v${rv.version} (${rv.author}: ${rv.summary})`).join(' · ')}
            </p>
          )}
          {(proposal.proposedSpecialists ?? []).map(s => (
            <div key={s.id} style={{ padding: '6px 0', borderTop: '1px solid rgba(200,155,75,0.14)' }}>
              <div className="entry-head">
                <strong>{s.title ?? s.id}</strong>
                <span className="badge">{s.hostAvailability ?? s.family}</span>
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
          {session?.qualityReport?.foundationSummary && <p role="status">{session.qualityReport.foundationSummary.readyToMaterialize ? 'Proposta aprovada para instalação.' : session.qualityReport.foundationSummary.eligibleForApproval ? 'Revisão completa. Confira o preview antes de aprovar.' : 'Instalação bloqueada: resolva os bloqueios e conclua a revisão semântica de cada especialista.'} Configuração MCP, descoberta pelo host e ativação são verificações distintas.</p>}
          {session?.qualityReport?.deterministicValidation && (
            <p className="meta" style={{ marginTop: 6 }}>
              Validação estrutural: {session.qualityReport.deterministicValidation.passed ? 'passou' : 'bloqueada'} · bloqueios: {session.qualityReport.deterministicValidation.blockingCount ?? 0} · avisos: {session.qualityReport.deterministicValidation.warningCount ?? 0} · lacunas: {session.qualityReport.deterministicValidation.acceptableGapCount ?? 0} · revisão semântica: {session.qualityReport.semanticReview?.status ?? 'pendente'}
            </p>
          )}
        </div>
      )}

      {regenPlan && regenPlan.projectId === project && (
        <div className="entry">
          <div className="entry-head">
            <strong>Plano de Regeneração Controlada</strong>
            <span className="badge">{regenPlan.hasConflicts ? 'conflitos preservados' : 'pronto'}</span>
          </div>
          <p className="meta">Prévia isolada. Nenhum arquivo existente sem proveniência é substituído sem confirmação individual. Conflitos de catálogo/mapa não resolvidos bloqueiam a operação.</p>
          <p className="meta">Revisão do Arquimago: {regenPlan.semanticReviewed ? 'registrada' : 'pendente'}. ID da candidata: <code>{regenPlan.planId}</code>.</p>
          <button type="button" onClick={()=>runAction('regen-refresh',async()=>{const res=await fetch('/api/foundation/regenerate/plan?project='+encodeURIComponent(project),{headers:{Authorization:'Bearer '+token}});if(!res.ok)throw Error('Não foi possível consultar candidata');const data=await res.json();setRegenPlan(data.plan);setRegenChoices({});})}>Atualizar prévia da candidata</button>
          {(!regenPlan.semanticReviewed || (regenPlan.learningReviews?.length??0)<(regenPlan.learningReviewRequired??0)) && <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText('Revise a candidata de regeneração MagicArchive '+regenPlan.planId+' (hash '+regenPlan.proposalHash+', versão '+regenPlan.proposalVersion+'). Consulte o plano e registre a revisão semântica por revise_foundation_proposal com regenerationPlanId, baseProposalHash e evidências. Depois de revisar, consulte a candidata novamente e reconcilie cada substituição usando read_regeneration_learning e review_regeneration_learning. Preserve aprendizados anteriores; não materialize.');}catch{onError('Não foi possível copiar o comando.');}}}>Copiar pedido de revisão ao Arquimago</button>}
          <p className="meta">Continuidade do acervo: {regenPlan.learningInventory?.entries.length??0} artefatos inventariados · {regenPlan.learningInventory?.events.count??0} eventos relevantes · {regenPlan.learningReviews?.length??0}/{regenPlan.learningReviewRequired??0} substituições reconciliadas. O histórico permanece intacto. O Arquimago deve consultar também os incidentes, decisões e versões anteriores da Academia.</p>
          <details><summary>Conhecimentos existentes</summary>{regenPlan.learningInventory?.entries.map(e=><p key={e.path}><code>{e.path}</code></p>)}{regenPlan.learningInventory?.excluded.map(e=><p key={e.path}>{e.path} — {e.reason}</p>)}</details>
          {(regenPlan.entityPlan ?? []).map((ep, idx) => (
            <div key={idx} className="meta">
              <span className="badge">{ep.action}</span> <code>{ep.relativePath}</code> — {ep.reason}
              {ep.afterText && <details><summary>Examinar conteúdo proposto</summary><p>Atual</p><pre style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{ep.beforeText ?? '(novo arquivo)'}</pre><p>Proposto</p><pre style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{ep.afterText}</pre></details>}
              {regenPlan.learningReviews?.find(r=>r.path===ep.relativePath) && <p className="meta">{regenPlan.learningReviews.find(r=>r.path===ep.relativePath)?.disposition}: {regenPlan.learningReviews.find(r=>r.path===ep.relativePath)?.summary}</p>}
              {ep.action === 'conflict_customized' && <label style={{display:'block'}}><input type="checkbox" disabled={readOnly || Boolean(busy) || !regenPlan.learningReviews?.some(r=>r.path===ep.relativePath&&r.disposition!=='preserve')} checked={regenChoices[ep.relativePath]==='upgrade'} onChange={e=>setRegenChoices(old=>{const next={...old}; if(e.target.checked)next[ep.relativePath]='upgrade';else delete next[ep.relativePath];return next;})}/> Autorizar substituição deste arquivo</label>}
            </div>
          ))}
          <button type="button" className="btn-gold" disabled={readOnly || Boolean(busy) || !regenPlan.planId || !regenPlan.semanticReviewed} onClick={()=>runAction('regen-apply',async()=>{
            if(!window.confirm('Aplicar esta regeneração? As substituições selecionadas serão registradas no journal.'))return;
            await dashboardApi.foundationRegenerateApply(project,token,{planId:regenPlan.planId,conflictResolutions:regenChoices});
            setRegenPlan(null);setRegenChoices({});
          })}>Aplicar regeneração revisada</button>
        </div>
      )}

      <div className="entry">
        <div className="entry-head">
          <strong>Mapa Arquitetônico & Dependências</strong>
          <span className="badge">
            {nodes.length} nós · {edges.length} arestas · {proposal?.architectureMap?.investigationState ?? archMap?.investigationState ?? 'n/d'}
          </span>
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
                  <code>{e.from}</code> → <code>{e.to}</code> [{e.kind ?? 'rel'}] ({e.evidence ?? 'dependência observada'})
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
