import React, { useCallback, useEffect, useRef, useState } from 'react';
import { dashboardApi, type IncrementalEvolutionProposal } from '../api';
import { FoundationMapPreview } from './foundation/FoundationMapPreview';
import {
  type ArtifactPageState,
  FoundationReconciliationPanel
} from './foundation/FoundationReconciliationPanel';
import {
  emptyReconciliationDecisions,
  evaluateApprovalEligibility,
  evaluateMaterializationEligibility,
  hasAnyReconciliationDecision,
  invalidateIncompatibleDecisions,
  type PreviewData,
  type PreviewFile,
  type PreviewReconciliation,
  type ReconciliationDecisions,
  sanitizeReconciliationPayload,
  summarizeReconciliationConsequences
} from './foundation/reconciliationModel';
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
  classification?: string;
}

interface ArchitectureEdge {
  from: string;
  to: string;
  kind?: string;
  confidence?: string;
  evidence?: string;
  resolution?: string;
}

interface MaterializedDef {
  id: string;
  title?: string;
  targetKind: string;
  skillPath?: string | null;
  version: number;
  packageHash?: string | null;
}

interface GuidanceView {
  exists?: boolean; state?: string; guidanceId?: string; guidanceHash?: string; requireGuildPlan?: boolean;
  guildPlanning?: {systems?: Array<{id:string;name:string;rootPath:string;observedPaths?:string[]}>;boundaryInvestigation?:{total:number;truncated:boolean;items:Array<{fromSystemId:string;toSystemId:string;sourcePath:string;targetPath:string}>}};
  investigation?: {rounds:Array<{number:number;bytesRead:number;filesRead:number;readErrors:number}>;sampleCount:number;totalBytes:number;remainingSources:number|null;limits:{maxRounds:number;maxBytes:number}};
  guildPlan?: {groups?: Array<{id:string;name:string;systemIds:string[];justification:string}>};
  inventory?: {inventoryHash?:string;groups?:Array<{rootPath:string;eligibleFiles:number;codeFiles:number;classificationCounts:Record<string,number>}>;pagination?:{total:number};completeness?:{inventoryEntries:number;eligibleFiles:number;truncated:boolean}};
  plan?: {summary:string;rootScopes?:Array<{path:string;classification:string;reason?:string}>;focusPaths?:string[];maxTotalReadBytes?:number;maxFiles?:number};
}
interface RevisionJobView {jobId:string;state:string;dryRun?:boolean;progress?:{phase?:string};error?:{code?:string;message?:string};receipt?:unknown;}
interface FoundationSessionView {
  sessionId?: string;
  requiresV5Recomposition?:boolean;
  previousProposalArchiveId?:string;
  previousProposalReview?:{reviews:Array<{entityId:string;disposition:string;reason:string;targetEntityId?:string|null}>};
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
  humanDecision?:{revision:number;decision:string;reason:string;proposalHash:string;at:string}|null;
  decisionHistory?:Array<{revision:number;decision:string;reason:string;at:string}>;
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
    proposedBoundaryContracts?:Array<{id:string;kind?:string;state?:string;producer?:{systemId:string;path:string};consumer?:{systemId:string;path:string};invariant?:string;verification?:{kind:string}}>;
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
    previousProposalReview?:{complete:boolean;total:number|null;reviewed:number;reviewHash:string|null;integrated:number;historicalOnly:number};
    foundationSummary?: {eligibleForApproval?:boolean; readyToMaterialize?:boolean; state?:string};
    deterministicValidation?: {
      passed?: boolean;
      blockingCount?: number;
      warningCount?: number;
      acceptableGapCount?: number;
      findings?:Array<{entityId:string;entityKind:string;code:string;classification:string;message:string}>;
    };
    semanticReview?: {
      status?: string;
      certifiesIntellectualQuality?: boolean;
      complete?: boolean;
      revisionCount?: number;
      requiredCount?:number; reviewedCount?:number; missing?:string[]; limited?:string[]; requiredEntities?:Array<{entityId:string;entityKind:string;paths:string[]}>;
    };
  };
  approval?: {
    approvedAt?: string;
    actor?: string;
    note?: string;
    proposalVersion?: number;
    proposalHash?: string;
    previewHash?: string;
    reconciliationDecisions?: Partial<ReconciliationDecisions>;
  } | null;
  materialization?: {
    materializedDefinitions?: MaterializedDef[];
    journalOperationId?: string;
    materializedAt?: string;
    writtenFiles?: Array<{ relativePath: string; action?: string; sha256?: string }>;
    archivedLegacySkills?: Array<{
      entityId: string;
      archivePath: string;
      hostDiscoveryPath: string;
      contentHash?: string;
      restoreProcedure?: string;
    }>;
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
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);
  const [reconciliationDecisions, setReconciliationDecisions] = useState<ReconciliationDecisions>(emptyReconciliationDecisions);
  const [consequencesConfirmed, setConsequencesConfirmed] = useState(false);
  const [materializeConfirmed, setMaterializeConfirmed] = useState(false);
  const [previewUpdating, setPreviewUpdating] = useState(false);
  const [invalidationNotice, setInvalidationNotice] = useState('');
  const previewDataRef = useRef<PreviewData | null>(null);
  const decisionsRef = useRef<ReconciliationDecisions>(reconciliationDecisions);
  decisionsRef.current = reconciliationDecisions;
  const previewRecomputeAbort = useRef<AbortController | null>(null);
  const [archMap, setArchMap] = useState<{ available: boolean; reviewedCommit?: string; investigationState?: string; nodes: ArchitectureNode[]; edges: ArchitectureEdge[] } | null>(null);
  const [evolutions, setEvolutions] = useState<IncrementalEvolutionProposal[]>([]);
  const [recon, setRecon] = useState<ReconnaissanceResult | null>(null);
  const [regenPlan, setRegenPlan] = useState<{ planId?: string; projectId?: string; hasConflicts?: boolean; semanticReviewed?: boolean; learningReviewRequired?:number; learningInventory?:{entries:Array<{path:string;hash:string}>;excluded:Array<{path:string;reason:string}>;events:{count:number;cursor:number}}; learningReviews?:Array<{path:string;disposition:string;summary:string}>; proposedSpecialists?: Array<{id:string;title?:string;role?:string;family?:string}>; proposalHash?: string; proposalVersion?: number; entityPlan?: Array<{ relativePath: string; action: string; reason: string; beforeText?: string|null; afterText?: string|null }> } | null>(null);
  const [regenChoices,setRegenChoices] = useState<Record<string,string>>({});
  useEffect(()=>{
    setRegenPlan(null);
    setRegenChoices({});
    setReconciliationDecisions(emptyReconciliationDecisions());
    setConsequencesConfirmed(false);
    setMaterializeConfirmed(false);
    setInvalidationNotice('');
    previewDataRef.current = null;
  },[project]);
  const [selectedConfirmIds, setSelectedConfirmIds] = useState<string[]>([]);
  const [confirmEvidence, setConfirmEvidence] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [decisionReason,setDecisionReason]=useState('');
  useEffect(()=>setDecisionReason(''),[project]);

  const [guidance,setGuidance]=useState<GuidanceView|null>(null);
  const [revisionJob,setRevisionJob]=useState<RevisionJobView|null>(null);
  const [reviewFilter,setReviewFilter]=useState('all');
  const [reviewQuery,setReviewQuery]=useState('');
  const [previewQuery,setPreviewQuery]=useState('');
  const [artifactPage,setArtifactPage]=useState<ArtifactPageState|null>(null);
  const [artifactBusy,setArtifactBusy]=useState(false);
  const [artifactError,setArtifactError]=useState('');
  const artifactAbort=useRef<AbortController|null>(null);
  useEffect(()=>{artifactAbort.current?.abort();setArtifactPage(null);setArtifactBusy(false);setArtifactError('');return ()=>artifactAbort.current?.abort();},[project,previewData?.proposalHash,previewData?.previewHash]);
  async function readArtifact(path:string,offset=0){
    if(!previewData?.proposalHash||!previewData.previewHash)return;
    artifactAbort.current?.abort();const controller=new AbortController();artifactAbort.current=controller;
    setArtifactBusy(true);setArtifactError('');
    const activeDecisions = hasAnyReconciliationDecision(decisionsRef.current)
      ? (sanitizeReconciliationPayload(decisionsRef.current) as unknown as Record<string, unknown>)
      : undefined;
    try{const page=await dashboardApi.foundationPreviewArtifact(project,token,path,previewData.proposalHash,previewData.previewHash,offset,controller.signal,activeDecisions);if(!controller.signal.aborted)setArtifactPage({...page,path});}
    catch(e){if(!controller.signal.aborted){setArtifactPage(null);setArtifactError(e instanceof Error?e.message:'Não foi possível ler o artefato.');}}
    finally{if(!controller.signal.aborted)setArtifactBusy(false);}
  }
  const [previewFilter,setPreviewFilter]=useState('all');
  const [mapFilter,setMapFilter]=useState('all');
  const [mapPage,setMapPage]=useState(0);
  const [selectedSystem,setSelectedSystem]=useState('');
  const abortRef=useRef<AbortController|null>(null);
  const signatureRef=useRef('');
  const readOnly = demo || replayMode;
  const jobActive=revisionJob?.state==='queued'||revisionJob?.state==='running';
  const guidancePending=Boolean(guidance?.exists&&guidance.state!=='composed');

  const toPreviewData = (prev: Record<string, unknown>): PreviewData => ({
    proposalVersion: Number(prev.proposalVersion ?? 1),
    proposalHash: String(prev.proposalHash ?? ''),
    previewHash: String(prev.previewHash ?? ''),
    hasConflicts: Boolean(prev.hasConflicts),
    baseHashes: (prev.baseHashes ?? undefined) as Record<string, string | null> | undefined,
    files: (prev.files ?? []) as PreviewFile[],
    conflicts: (prev.conflicts ?? undefined) as PreviewFile[] | undefined,
    reconciliation: (prev.reconciliation ?? undefined) as PreviewReconciliation | undefined
  });

  const handleChangeDecisions = useCallback((next: ReconciliationDecisions) => {
    setReconciliationDecisions(next);
    decisionsRef.current = next;
    setConsequencesConfirmed(false);
    setMaterializeConfirmed(false);
    setInvalidationNotice('');
    if (!project || demo) return;
    previewRecomputeAbort.current?.abort();
    const ac = new AbortController();
    previewRecomputeAbort.current = ac;
    setPreviewUpdating(true);
    void (async () => {
      try {
        const raw = await dashboardApi.foundationPreviewWithDecisions(
          project,
          token,
          { reconciliationDecisions: sanitizeReconciliationPayload(next) },
          ac.signal
        );
        if (ac.signal.aborted) return;
        const mapped = toPreviewData(raw);
        previewDataRef.current = mapped;
        setPreviewData(mapped);
      } catch (e) {
        if (!ac.signal.aborted) onError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!ac.signal.aborted) setPreviewUpdating(false);
      }
    })();
  }, [project, token, demo, onError]);

  const reload = useCallback(async () => {
    if (!project) return;
    abortRef.current?.abort();
    previewRecomputeAbort.current?.abort();
    const ac = new AbortController();abortRef.current=ac;
    const oldPreview = previewDataRef.current;
    setPreviewData(null);
    try {
      const [st, map, evo] = await Promise.all([
        dashboardApi.foundationStatus(project, token, ac.signal),
        dashboardApi.foundationArchitectureMap(project, token),
        demo ? Promise.resolve({ items: [] as IncrementalEvolutionProposal[], totalCount: 0, nextOffset: null }) : dashboardApi.listIncrementalEvolutions(project, token, ac.signal).catch(() => ({ items: [] as IncrementalEvolutionProposal[], totalCount: 0, nextOffset: null }))
      ]);
      if(ac.signal.aborted)return;
      setEvolutions(evo.items ?? []);
      const sessionObj = (st.session as FoundationSessionView | null) ?? null;
      signatureRef.current=JSON.stringify([st.stage,sessionObj?.sessionId??null,sessionObj?.proposal?.proposalHash??null]);
      setGuidance((st.guidance as GuidanceView|null)??null);setRevisionJob((st.revisionJob as RevisionJobView|null)??null);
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
          const prevRaw = await dashboardApi.foundationPreview(project, token, ac.signal);
          if(ac.signal.aborted)return;
          let mapped = toPreviewData(prevRaw);
          if (
            st.stage === 'approval' &&
            sessionObj.approval?.proposalHash === sessionObj.proposal?.proposalHash &&
            sessionObj.approval?.reconciliationDecisions
          ) {
            const approvedDecs: ReconciliationDecisions = {
              ...emptyReconciliationDecisions(),
              ...sessionObj.approval.reconciliationDecisions,
              fileDecisions: { ...(sessionObj.approval.reconciliationDecisions.fileDecisions ?? {}) },
              archiveSupersededSkills: [...(sessionObj.approval.reconciliationDecisions.archiveSupersededSkills ?? [])],
              upgradeSkillIds: [...(sessionObj.approval.reconciliationDecisions.upgradeSkillIds ?? [])],
              upgradeRuleIds: [...(sessionObj.approval.reconciliationDecisions.upgradeRuleIds ?? [])]
            };
            setReconciliationDecisions(approvedDecs);
            decisionsRef.current = approvedDecs;
            if (oldPreview && oldPreview.previewHash !== mapped.previewHash) {
              setMaterializeConfirmed(false);
            }
          } else {
            const inv = invalidateIncompatibleDecisions(decisionsRef.current, oldPreview, mapped);
            let effectiveDecisions = inv.decisions;
            if (inv.invalidated) {
              setReconciliationDecisions(effectiveDecisions);
              decisionsRef.current = effectiveDecisions;
              setConsequencesConfirmed(false);
              setMaterializeConfirmed(false);
              setInvalidationNotice(
                inv.reason === 'proposal_changed'
                  ? 'A proposta mudou; as decisões de reconciliação anteriores foram redefinidas.'
                  : `Hashes em disco mudaram (${inv.invalidatedPaths.join(', ')}); revise e confirme novamente.`
              );
            } else if (oldPreview?.previewHash && mapped.previewHash && oldPreview.previewHash !== mapped.previewHash) {
              setConsequencesConfirmed(false);
              setMaterializeConfirmed(false);
            }
            if (hasAnyReconciliationDecision(effectiveDecisions)) {
              const updatedRaw = await dashboardApi.foundationPreviewWithDecisions(
                project,
                token,
                { reconciliationDecisions: sanitizeReconciliationPayload(effectiveDecisions) },
                ac.signal
              );
              if (ac.signal.aborted) return;
              mapped = toPreviewData(updatedRaw);
            }
          }
          previewDataRef.current = mapped;
          setPreviewData(mapped);
        } catch {
          if(!ac.signal.aborted){previewDataRef.current=null;setPreviewData(null);}
        }
      } else {
        previewDataRef.current = null;
        setPreviewData(null);
      }
    } catch (e) {
      if (!ac.signal.aborted) onError(e instanceof Error ? e.message : String(e));
    }
  }, [project, token, demo, onError]);

  useEffect(() => {
    setStatusData(null);setGuidance(null);setRevisionJob(null);setArchMap(null);setPreviewData(null);
    setSelectedSystem('');setMapPage(0);signatureRef.current='';
    void reload();
    return ()=>abortRef.current?.abort();
  }, [reload]);
  useEffect(()=>{
    if(!project||demo||replayMode)return;
    const ac=new AbortController();let polling=false;
    const tick=async()=>{
      if(polling||ac.signal.aborted)return;polling=true;
      try{
        const p=await dashboardApi.foundationProgress(project,token,ac.signal);
        if(ac.signal.aborted)return;
        setGuidance((p.guidance as GuidanceView|null)??null);
        setRevisionJob((p.revisionJob as RevisionJobView|null)??null);
        const sig=JSON.stringify([p.stage,p.sessionId??null,p.proposalHash??null]);
        if(signatureRef.current&&sig!==signatureRef.current)await reload();
      }catch{/* Keep last observed state; explicit actions still report errors. */}
      finally{polling=false;}
    };
    const timer=setInterval(()=>void tick(),2000);
    return ()=>{clearInterval(timer);ac.abort();};
  },[project,token,demo,replayMode,reload]);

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
  const curIdx = guidancePending ? (guidance?.state==='awaiting_scope_plan'?0:1) : stageIndex(currentStage);

  const nodes = proposal?.architectureMap?.nodes ?? archMap?.nodes ?? [];
  const edges = proposal?.architectureMap?.edges ?? archMap?.edges ?? [];
  const matDefs = session?.materialization?.materializedDefinitions ?? [];
  const filteredNodes=nodes.filter(n=>mapFilter==='all'||(n.classification??'unknown')===mapFilter);
  const pageCount=Math.max(1,Math.ceil(filteredNodes.length/12));
  const shownNodes=filteredNodes.slice(Math.min(mapPage,pageCount-1)*12,Math.min(mapPage,pageCount-1)*12+12);
  const focusNode=nodes.find(n=>n.id===selectedSystem);
  const shownEdges=focusNode?edges.filter(e=>e.from===focusNode.id||e.to===focusNode.id):edges;
  const review=session?.qualityReport?.semanticReview;
   const limitedReviewCount=review?.limited?.length??null;
   const completeReviewCount=limitedReviewCount===null||review?.reviewedCount===undefined?null:Math.max(0,review.reviewedCount-limitedReviewCount);
  const missing=new Set(review?.missing??[]);
  const limited=new Set(review?.limited??[]);
  const reviewItems=(review?.requiredEntities??[]).filter(e=>{
    const state=missing.has(e.entityId)?'pending':limited.has(e.entityId)?'limited':'reviewed';
    return (reviewFilter==='all'||reviewFilter===state)&&[e.entityId,e.entityKind,...e.paths].join(' ').toLowerCase().includes(reviewQuery.toLowerCase());
  });
  const previewItems=(previewData?.files??[]).filter(f=>(previewFilter==='all'||f.action===previewFilter)&&f.relativePath.toLowerCase().includes(previewQuery.toLowerCase()));
  const reconciliationSummary = summarizeReconciliationConsequences(previewData, reconciliationDecisions);
  const approvalEligibility = evaluateApprovalEligibility({
    readOnly,
    busy,
    jobActive,
    guidancePending,
    session,
    proposal: proposal ?? null,
    preview: previewData,
    decisions: reconciliationDecisions,
    consequencesConfirmed
  });
  const confirmationReady = evaluateApprovalEligibility({readOnly,busy,jobActive,guidancePending,session,proposal:proposal??null,preview:previewData,decisions:reconciliationDecisions,consequencesConfirmed:true}).allowed&&!previewUpdating;
  const materializeEligibility = evaluateMaterializationEligibility({
    readOnly,
    busy,
    jobActive,
    guidancePending,
    session,
    proposal: proposal ?? null,
    preview: previewData,
    materializeConfirmed
  });
  const canRecomposeMigrated=Boolean(session?.requiresV5Recomposition&&currentStage==='composition'&&!session.materialization&&!['reject','defer'].includes(session.humanDecision?.decision??''));
  const nextStep=!statusData?'Consultando o Core…':jobActive?'Acompanhe o recibo da revisão atual. Não envie outra operação.':guidance?.state==='awaiting_scope_plan'?'Copie as instruções e peça ao Arquimago para delimitar o projeto.':guidance?.state==='planned'&&guidance.requireGuildPlan?'Peça ao Arquimago para preparar o plano de responsabilidade da guilda.':guidance?.state==='guild_planning'?'Peça ao Arquimago para agrupar todos os sistemas relevantes com evidências.':guidance?.state==='guild_planned'?'Confira os responsáveis e componha a proposta guiada.':guidance?.state==='planned'?'Confira os escopos e componha a proposta guiada.':!session?'Comece pelo inventário. Nenhum arquivo será materializado.':session.requiresV5Recomposition?(canRecomposeMigrated?'Recomponha a Fundação V5. A proposta anterior será arquivada e não herdará aprovação.':session.materialization?'Use a regeneração com continuidade de aprendizado.':'Reabra a decisão local anterior antes de recompor.') :currentStage==='approval'?'Confira a prévia aprovada e confirme a materialização separadamente.':currentStage==='completed'?'Fundação concluída segundo os registros do Core.':session.materialization?'Confira a descoberta real das definições no host.':!review?.complete?'Revise as entidades pendentes com o Arquimago.':!session.qualityReport?.foundationSummary?.eligibleForApproval?'Resolva os bloqueios estruturais antes de aprovar.':reconciliationSummary.blockingConflicts.length>0?'Resolva os conflitos na seção de Reconciliação antes de aprovar.':'Confira o resumo das consequências e aprove somente se estiver de acordo.';
  const sections=[{id:'scope',name:'Delimitação',visible:guidance?.exists},{id:'guild',name:'Guilda e revisão',visible:Boolean(proposal)},{id:'architecture',name:'Arquitetura',visible:true},{id:'library',name:'Biblioteca proposta',visible:!replayMode&&!demo&&Boolean(proposal||regenPlan)&&currentLayout.projectId===project},{id:'reconciliation',name:'Reconciliação',visible:Boolean(previewData)},{id:'diff',name:'Arquivos e diff',visible:Boolean(previewData)},{id:'host',name:'Ativação',visible:Boolean(session?.materialization)},{id:'continuity',name:'Continuidade',visible:Boolean(regenPlan||recon)}];
  const goSection=(id:string)=>document.getElementById('foundation-'+id)?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText('Use get_foundation_guidance (ou begin_foundation_guidance se não existir). Examine o inventário e os arquivos de evidência. Classifique as raízes autorais, externas, geradas e desconhecidas com justificativas e evidência. Use submit_foundation_guidance com guidanceId, expectedGuidanceHash, inventoryHash, rootScopes, focusPaths e orçamento explícito. Na V4, use advance_foundation_investigation com guidanceId e expectedGuidanceHash em rodadas limitadas; consulte a cobertura e lacunas a cada recibo. Depois use prepare_foundation_guild_plan com guidanceId e expectedGuidanceHash. Analise os sistemas, evidências e boundaryInvestigation (indícios, não contratos comprovados); registre invariantes verificáveis por boundaryContractRefinements na revisão, sem afirmar runtime não observado. Envie submit_foundation_guild_plan com o discoveryDigest, grupos de responsabilidade completos e evidenceRefs. Só depois use propose_foundation com guidanceId e guidanceHash retornados. Revise as entidades obrigatórias em qualityReport.semanticReview.requiredEntities, com evidências do escopo. Use queue_foundation_revision primeiro em dryRun, consulte get_foundation_revision_job e só aplique após conferir o recibo e a versão atual. Não materialize nem confirme discovery do host sem o usuário.');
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
    <div className="foundation-workspace">
      {replayMode && (
        <div className="entry" style={{ borderColor: 'var(--gold)' }}>
          <p className="meta" style={{ color: 'var(--gold-soft)' }}>
            <strong>Aviso de Replay:</strong> O estado da Fundação reflete a configuração atual do repositório local (somente leitura), não o cursor histórico selecionado.
          </p>
        </div>
      )}

      <div className="entry foundation-hero">
        <div className="entry-head">
          <strong>Ritual de Fundação da Biblioteca</strong>
          <span className="badge">{guidancePending ? guidance?.state : currentStage}</span>
        </div>
        <p className="meta">
          Inventário determinístico, revisão semântica do Arquimago, preview com hash-base, journal durável e confirmação explícita do host.
        </p>

        <ol className="foundation-steps" aria-label="Etapas do ritual">
          {STAGE_STEPS.map((st,idx)=><li key={st.id} data-state={idx<curIdx?'done':idx===curIdx?'current':'pending'} aria-current={idx===curIdx?'step':undefined}><span>{idx+1}</span>{st.label.replace(/^\d+\. /,'')}</li>)}
        </ol>
        <div className="foundation-next"><span className="foundation-eyebrow">Próximo passo</span><p role="status">{nextStep}</p></div>
        <div className="foundation-metrics" aria-label="Resumo da proposta">
          {[['Sistemas',nodes.length],['Especialistas propostos',proposal?.proposedSpecialists?.length??0],['Skills propostas',proposal?.proposedSkills?.length??0],['Dossiês',proposal?.systemDossiers?.length??0],['Guardiões selecionados',proposal?.selectedGuardians?.length??0],['Contratos', (proposal?.proposedContracts?.length??0)+(proposal?.proposedBoundaryContracts?.length??0)],['Revisão semântica',review?String(review.reviewedCount??0)+'/'+String(review.requiredCount??0):'—'],['Materializados',matDefs.length]].map(([label,value])=><div key={label}><b>{value}</b><span>{label}</span></div>)}
        </div>
        {review && <p role="status" className="meta">Revisões sem lacunas declaradas: <strong>{completeReviewCount??'n/d'}</strong> · com lacunas: <strong>{limitedReviewCount??'n/d'}</strong> · pendentes: <strong>{review.missing?.length??'n/d'}</strong>. Revisão registrada não certifica qualidade intelectual nem execução em runtime.</p>}
        {session?.previousProposalArchiveId&&<details className="entry"><summary>Reconciliação da proposta anterior: {session.qualityReport?.previousProposalReview?.reviewed??0}/{session.qualityReport?.previousProposalReview?.total??'n/d'}</summary><p className="meta">Acervo: {session.previousProposalArchiveId}. Nenhuma aprovação herdada. Peça ao Arquimago read_previous_foundation_review e reconcile_previous_foundation_review depois de concluir as revisões atuais. Confira cada disposição antes de aprovar.</p><p>Integradas: {session.qualityReport?.previousProposalReview?.integrated??0} · somente históricas: {session.qualityReport?.previousProposalReview?.historicalOnly??0}.</p>{session.previousProposalReview?.reviews.map(v=><p key={v.entityId} className="meta">{v.entityId}: {v.disposition}{v.targetEntityId?' → '+v.targetEntityId:''} — {v.reason}</p>)}</details>}
        <p className="meta">Proposta ≠ instalação ≠ descoberta pelo host ≠ execução. Papéis gerais: {proposal?.universalCore?.length??0}.</p>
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
            disabled={readOnly || Boolean(busy) || jobActive || Boolean(session && !canRecomposeMigrated && (currentStage!=='composition'||session.materialization||proposal?.revisions?.length)) || (guidance?.state==='composed'&&!canRecomposeMigrated)}
            onClick={() =>
              runAction('propose', async () => {
                await dashboardApi.foundationBeginGuidance(project, token, guidance?.exists?{refresh:true,expectedGuidanceHash:guidance.guidanceHash,requireGuildPlan:true,requireQualityRubric:true}:{requireGuildPlan:true,requireQualityRubric:true});
              })
            }
          >
            {busy === 'propose' ? 'Inventariando…' : guidancePending ? 'Atualizar inventário' : canRecomposeMigrated ? 'Recompor Fundação V5' : session ? 'Planejar delimitação' : 'Iniciar Fundação'}
          </button>

          {(guidance?.state==='guild_planned'||(guidance?.state==='planned'&&!guidance.requireGuildPlan))&&<button type="button" className="btn-gold" disabled={readOnly||Boolean(busy)||jobActive} onClick={()=>runAction('compose',async()=>{await dashboardApi.foundationComposeGuided(project,token,{guidanceId:guidance.guidanceId,guidanceHash:guidance.guidanceHash});})}>Compor proposta guiada</button>}
          {session && ['composition', 'rolled_back'].includes(currentStage) && (
            <div className="entry" style={{ width: '100%' }}>
              <p><strong>1. Aprovação Explícita da Proposta e Decisões</strong></p>
              <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '6px 0' }}>
                <input
                  type="checkbox"
                  disabled={!confirmationReady}
                  checked={consequencesConfirmed}
                  onChange={e => setConsequencesConfirmed(confirmationReady&&e.target.checked)}
                />
                <span>
                  Confirmo que examinei os diffs, o resumo das consequências e vinculo as decisões à proposta{' '}
                  <code>{previewData?.proposalHash?.slice(0, 12) ?? '—'}</code> e prévia{' '}
                  <code>{previewData?.previewHash?.slice(0, 12) ?? '—'}</code>.
                </span>
              </label>
              {!approvalEligibility.allowed && session?.qualityReport?.foundationSummary?.eligibleForApproval && (
                <p className="meta" style={{ color: 'var(--gold-soft)' }}>{approvalEligibility.reasons[0]}</p>
              )}
              <button
                type="button"
                className="btn-gold"
                disabled={!approvalEligibility.allowed || previewUpdating}
                onClick={() =>
                  runAction('approve', async () => {
                    await dashboardApi.foundationApprove(project, token, {
                      expectedProposalHash: proposal?.proposalHash,
                      expectedVersion: proposal?.proposalVersion,
                      expectedPreviewHash: previewData?.previewHash,
                      expectedPreviousReviewHash: session.qualityReport?.previousProposalReview?.reviewHash,
                      reconciliationDecisions: sanitizeReconciliationPayload(reconciliationDecisions),
                      note: 'Aprovado pelo usuário no Grimório Vivo após conferência de preview e reconciliação'
                    });
                    setConsequencesConfirmed(false);
                    setMaterializeConfirmed(false);
                  })
                }
              >
                {busy === 'approve' ? 'Aprovando…' : `Aprovar Proposta v${proposal?.proposalVersion ?? 1}`}
              </button>
            </div>
          )}

          {session&&['composition','approval','rolled_back'].includes(currentStage)&&<div className="entry">
            <p><strong>Decisão do criador</strong> · {session.humanDecision?.decision??'aguardando decisão'}</p>
            {session.humanDecision&&<p className="meta">{session.humanDecision.reason}</p>}
            <label>Motivo da decisão<input value={decisionReason} maxLength={2000} onChange={e=>setDecisionReason(e.target.value)} placeholder="Registre por que deve revisar, adiar ou rejeitar"/></label>
            <div className="foundation-filters">{([['request_changes','Solicitar revisão'],['defer','Adiar'],['reject','Rejeitar'],['reopen','Reabrir decisão']] as const).filter(([id])=>id!=='reopen'||['request_changes','defer','reject'].includes(session.humanDecision?.decision??'')).map(([id,label])=><button key={id} type="button" className="btn-arcane" disabled={readOnly||Boolean(busy)||jobActive||!decisionReason.trim()||!previewData?.previewHash||!previewData?.proposalHash} onClick={()=>runAction('decision',async()=>{await dashboardApi.foundationDecision(project,token,{decision:id,reason:decisionReason,expectedProposalHash:previewData?.proposalHash,expectedPreviewHash:previewData?.previewHash,expectedDecisionRevision:session.decisionHistory?.at(-1)?.revision??session.humanDecision?.revision??0});setDecisionReason('');})}>{label}</button>)}</div>
            {session.decisionHistory?.length? <details><summary>Histórico de decisões</summary>{session.decisionHistory.map(d=><p key={d.revision}>{d.decision} · {d.reason} · {d.at}</p>)}</details>:null}
          </div>}
          {session && currentStage === 'approval' && (
            <div className="entry" style={{ width: '100%' }}>
              <p><strong>2. Materialização Separada na Academia</strong></p>
              <p className="meta">
                Proposta aprovada: <code>{session.approval?.proposalHash?.slice(0, 12) ?? '—'}</code> · Prévia aprovada:{' '}
                <code>{session.approval?.previewHash?.slice(0, 12) ?? '—'}</code>
              </p>
              <label className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '6px 0' }}>
                <input
                  type="checkbox"
                  disabled={readOnly || Boolean(busy) || jobActive || previewUpdating}
                  checked={materializeConfirmed}
                  onChange={e => setMaterializeConfirmed(e.target.checked)}
                />
                <span>
                  Confirmo separadamente a escrita em disco e o registro no journal durável conforme a prévia aprovada.
                </span>
              </label>
              {!materializeEligibility.allowed && (
                <p className="meta" style={{ color: 'var(--gold-soft)' }}>{materializeEligibility.reasons[0]}</p>
              )}
              <button
                type="button"
                className="btn-gold"
                disabled={!materializeEligibility.allowed || previewUpdating}
                onClick={() =>
                  runAction('materialize', async () => {
                    const approvedDecs = session.approval?.reconciliationDecisions
                      ? sanitizeReconciliationPayload({
                          ...emptyReconciliationDecisions(),
                          ...session.approval.reconciliationDecisions,
                          fileDecisions: { ...(session.approval.reconciliationDecisions.fileDecisions ?? {}) },
                          archiveSupersededSkills: [...(session.approval.reconciliationDecisions.archiveSupersededSkills ?? [])],
                          upgradeSkillIds: [...(session.approval.reconciliationDecisions.upgradeSkillIds ?? [])],
                          upgradeRuleIds: [...(session.approval.reconciliationDecisions.upgradeRuleIds ?? [])]
                        })
                      : sanitizeReconciliationPayload(reconciliationDecisions);
                    await dashboardApi.foundationMaterialize(project, token, {
                      reconciliationDecisions: approvedDecs
                    });
                    setMaterializeConfirmed(false);
                  })
                }
              >
                {busy === 'materialize' ? 'Materializando…' : 'Materializar na Academia'}
              </button>
            </div>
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
            {copiedCmd ? 'Instruções copiadas' : 'Copiar instruções do Arquimago'}
          </button>
        </div>

        {session?.observableCosts && (
          <p className="meta" style={{ marginTop: 8 }}>
            Custo observável: <strong title={String(session.observableCosts.discoveryBytesRead ?? 0)+' bytes'}>{((session.observableCosts.discoveryBytesRead ?? 0)/1048576).toLocaleString('pt-BR',{maximumFractionDigits:2})} MiB</strong> lidos ·{' '}
            {session.observableCosts.filesScanned ?? 0} arquivo(s) varrido(s) ·{' '}
            <span title={String(session.observableCosts.discoveryDurationMs ?? 0)+' ms'}>{((session.observableCosts.discoveryDurationMs ?? 0)/1000).toLocaleString('pt-BR',{maximumFractionDigits:2})} s</span> · tokens:{' '}
            <code>{session.observableCosts.tokenCountStatus ?? 'unavailable_not_fabricated'}</code>
          </p>
        )}
      </div>

      <nav className="foundation-section-nav" aria-label="Seções da Fundação">{sections.filter(s=>s.visible).map(s=><button key={s.id} type="button" onClick={()=>goSection(s.id)}>{s.name}</button>)}</nav>
      {guidance?.exists&&<section className="entry foundation-section" id="foundation-scope">
        <div className="entry-head"><strong>Delimitação guiada</strong><span className="badge">{guidance.state}</span></div>
        <p className="meta">{guidance.state==='awaiting_scope_plan'?'Inventário pronto. Solicite ao Arquimago uma delimitação baseada em evidências antes de compor.':guidance.state==='planned'?'Plano persistido. A composição usa somente este escopo e orçamento.':'Escopo aplicado à proposta. Autoria declarada pelo Arquimago, não certificada.'}</p>
        <p className="meta">Entradas: {guidance.inventory?.completeness?.inventoryEntries??0} · elegíveis: {guidance.inventory?.completeness?.eligibleFiles??0} · leitura de código no inventário: 0 bytes · raízes: {guidance.inventory?.pagination?.total??0}{guidance.inventory?.completeness?.truncated?' · inventário parcial':''}</p>
        <details><summary>Examinar raízes inventariadas ({guidance.inventory?.groups?.length??0} exibidas)</summary>{guidance.inventory?.groups?.map(g=><p key={g.rootPath} className="meta"><code>{g.rootPath}</code> · {g.codeFiles} arquivos de código / {g.eligibleFiles} elegíveis · {Object.entries(g.classificationCounts).map(([k,v])=>k+': '+v).join(', ')}</p>)}</details>
        {guidance.plan&&<><p>{guidance.plan.summary}</p><p className="meta">Orçamento: {guidance.plan.maxTotalReadBytes} bytes / {guidance.plan.maxFiles} arquivos · focos: {guidance.plan.focusPaths?.join(', ')||'nenhum'}</p><details><summary>Classificações declaradas</summary>{guidance.plan.rootScopes?.map((g,i)=><p className="meta" key={i}><code>{g.path}</code> · {g.classification} — {g.reason}</p>)}</details></>}
        {guidance.guildPlanning&&<details open><summary>Sistemas para planejar ({guidance.guildPlanning.systems?.length??0})</summary>{guidance.guildPlanning.systems?.map(sys=><p key={sys.id} className="meta">{sys.name} · {sys.rootPath} · {sys.observedPaths?.length??0} fontes observadas</p>)}</details>}
        {guidance.investigation&&<details open><summary>Investigação cumulativa — {guidance.investigation.rounds.length}/{guidance.investigation.limits.maxRounds} rodadas</summary><p className="meta">{guidance.investigation.sampleCount} amostras · {guidance.investigation.totalBytes.toLocaleString('pt-BR')} / {guidance.investigation.limits.maxBytes.toLocaleString('pt-BR')} bytes · {guidance.investigation.remainingSources??'não calculado'} fontes restantes</p>{guidance.investigation.rounds.map(r=><p className="meta" key={r.number}>Rodada {r.number}: {r.filesRead} arquivos, {r.bytesRead} bytes, {r.readErrors} erros</p>)}</details>}
        {guidance.guildPlanning?.boundaryInvestigation&&<details><summary>Fronteiras para investigar ({guidance.guildPlanning.boundaryInvestigation.total})</summary><p className="meta">Indícios de dependências entre fontes observadas. Não são contratos validados.{guidance.guildPlanning.boundaryInvestigation.truncated?' Lista limitada.':''}</p>{guidance.guildPlanning.boundaryInvestigation.items.map((b,i)=><p className="meta" key={i}>{b.fromSystemId} → {b.toSystemId}: {b.sourcePath} / {b.targetPath}</p>)}</details>}
        {guidance.guildPlan&&<details open><summary>Responsabilidades planejadas</summary>{guidance.guildPlan.groups?.map(group=><div key={group.id}><strong>{group.name}</strong><p className="meta">{group.systemIds.join(', ')} — {group.justification}</p></div>)}</details>}
        <code className="meta">Plano: {guidance.guidanceId} · {guidance.guidanceHash?.slice(0,12)}</code>
      </section>}
      {revisionJob&&<section className="entry" aria-label="Operação de revisão da Fundação">
        <div className="entry-head"><strong>Revisão persistente {revisionJob.dryRun?'· simulação':''}</strong><span className="badge">{revisionJob.state}</span></div>
        <p className="meta" role="status">Fase observada: {revisionJob.progress?.phase??'—'} · ID <code>{revisionJob.jobId}</code></p>
        {jobActive&&<p className="meta">Não reenvie a revisão. Acompanhe o mesmo identificador; a proposta permanece bloqueada para aprovação durante o processamento.</p>}
        {revisionJob.error&&<p role="alert">{revisionJob.error.code}: {revisionJob.error.message}</p>}
        {revisionJob.receipt!=null&&<details><summary>Recibo persistido</summary><pre style={{whiteSpace:'pre-wrap',maxHeight:260,overflow:'auto'}}>{JSON.stringify(revisionJob.receipt,null,2)}</pre></details>}
        {revisionJob.state==='queued'&&<button type="button" disabled={readOnly||Boolean(busy)} onClick={()=>runAction('cancel-job',async()=>{await dashboardApi.foundationCancelRevisionJob(project,token,revisionJob.jobId);})}>Cancelar revisão na fila</button>}
      </section>}
      {!replayMode && !demo && (regenPlan?.projectId === project || proposal) && currentLayout.projectId === project && (
        <FoundationMapPreview project={project} current={currentLayout} catalog={currentCatalog} snapshot={snapshot}
          proposed={regenPlan?.projectId === project ? regenPlan.proposedSpecialists ?? [] : proposal?.proposedSpecialists ?? []}/>
      )}
      {previewData && (
        <FoundationReconciliationPanel
          previewData={previewData}
          decisions={reconciliationDecisions}
          disabled={readOnly || Boolean(busy) || jobActive || currentStage === 'approval' || currentStage === 'completed'}
          previewUpdating={previewUpdating}
          invalidationNotice={invalidationNotice}
          artifactPage={artifactPage}
          artifactBusy={artifactBusy}
          onChangeDecisions={handleChangeDecisions}
          onReadArtifact={readArtifact}
        />
      )}
      {previewData && (
        <div className="entry foundation-section" id="foundation-diff">
          <div className="entry-head">
            <strong>Preview & Diff de Materialização (v{previewData.proposalVersion})</strong>
            <span className="badge">{previewData.hasConflicts ? 'Conflito detectado' : `${previewData.files.length} arquivos`}</span>
          </div>
          <p className="meta">
            Hash da proposta: <code>{previewData.proposalHash?.slice(0, 14) ?? '—'}</code>
          </p>
          <div className="foundation-filters"><label>Filtrar arquivos<input type="search" value={previewQuery} onChange={e=>setPreviewQuery(e.target.value)} placeholder="Caminho do arquivo"/></label><label>Ação<select value={previewFilter} onChange={e=>setPreviewFilter(e.target.value)}><option value="all">Todas</option>{[...new Set(previewData.files.map(f=>f.action))].map(a=><option key={a}>{a}</option>)}</select></label></div>
          <p className="meta">{previewItems.length} de {previewData.files.length} arquivos · {previewData.files.filter(f=>f.customizedExternally).length} conflitos</p>
          {artifactError&&<p role="alert">{artifactError}</p>}
          {!previewItems.length&&<p>Nenhum arquivo corresponde aos filtros.</p>}
          {previewItems.map(f => (
            <details key={f.relativePath} className="meta" style={{ color: f.customizedExternally ? '#ff9c9c' : undefined }}>
              <summary><code>[{f.action}]</code> {f.relativePath} — {f.diffSummary}</summary>
              <div className="foundation-diff-grid"><div><p>Atual</p><pre>{f.beforeText ?? '(novo arquivo)'}</pre></div><div><p>Proposto</p><pre>{f.afterText ?? '(sem conteúdo de prévia)'}</pre></div></div>
              <button type="button" className="btn-arcane" disabled={artifactBusy||!previewData.previewHash||!previewData.proposalHash} onClick={()=>readArtifact(f.relativePath)}>Ler conteúdo proposto integral</button>
              {artifactPage?.path===f.relativePath&&artifactPage.previewHash===previewData.previewHash&&<div><p className="meta">Caracteres {artifactPage.offset+1}–{artifactPage.offset+artifactPage.content.length} de {artifactPage.totalCharacters} · trecho da proposta verificada</p><pre style={{whiteSpace:'pre-wrap',maxHeight:360,overflow:'auto'}}>{artifactPage.content}</pre><button type="button" className="btn-arcane" disabled={artifactBusy||artifactPage.offset===0} onClick={()=>readArtifact(f.relativePath,0)}>Início</button>{artifactPage.nextOffset!==null&&<button type="button" className="btn-arcane" disabled={artifactBusy} onClick={()=>readArtifact(f.relativePath,artifactPage.nextOffset!)}>Próxima página</button>}</div>}
            </details>
          ))}
        </div>
      )}

      {session?.materialization && (
        <div className="entry" aria-label="Recibo de Materialização">
          <div className="entry-head">
            <strong>Recibo de Materialização</strong>
            <span className="badge">Journal {session.materialization.journalOperationId ?? '—'}</span>
          </div>
          <p className="meta">
            Arquivos gravados: <strong>{session.materialization.writtenFiles?.length ?? 0}</strong> · Definições na Academia:{' '}
            <strong>{matDefs.length}</strong> · Skills arquivadas reversivelmente:{' '}
            <strong>{session.materialization.archivedLegacySkills?.length ?? 0}</strong>
          </p>
          {(session.materialization.archivedLegacySkills?.length ?? 0) > 0 && (
            <details>
              <summary>Skills arquivadas e procedimento de restauração</summary>
              {session.materialization.archivedLegacySkills?.map(item => (
                <p key={item.entityId} className="meta">
                  <code>{item.entityId}</code> → <code>{item.archivePath}</code> (hash{' '}
                  <code>{item.contentHash?.slice(0, 12) ?? '—'}</code>). {item.restoreProcedure}
                </p>
              ))}
            </details>
          )}
        </div>
      )}
      {session && ['activation', 'awaiting_host_discovery', 'partially_confirmed', 'completed'].includes(currentStage) && (
        <div className="entry foundation-section" id="foundation-host">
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
        <div className="entry foundation-section" id="foundation-guild">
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
          <details><summary>Especialistas propostos ({proposal.proposedSpecialists?.length??0})</summary>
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
          </details>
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
          {session?.qualityReport?.foundationSummary && <p role="status">{session.qualityReport.foundationSummary.readyToMaterialize ? 'Proposta aprovada para instalação.' : session.qualityReport.foundationSummary.eligibleForApproval ? 'Revisão completa. Confira o preview antes de aprovar.' : 'Instalação bloqueada: resolva os bloqueios e conclua a revisão semântica das entidades obrigatórias.'} Configuração MCP, descoberta pelo host e ativação são verificações distintas.</p>}
          {review&&<section className="foundation-review" aria-label="Revisão semântica">
            <h3>Revisão semântica · {review.reviewedCount??0}/{review.requiredCount??0}</h3>
            <progress aria-label="Entidades revisadas" max={Math.max(1,review.requiredCount??0)} value={review.reviewedCount??0}/>
            <p className="meta">{missing.size} pendentes · {limited.size} com lacunas declaradas. Revisão registrada não certifica qualidade intelectual ou runtime.</p>
            <div className="foundation-filters"><label>Buscar entidade<input type="search" value={reviewQuery} onChange={e=>setReviewQuery(e.target.value)} placeholder="ID, tipo ou caminho"/></label><label>Estado da revisão<select value={reviewFilter} onChange={e=>setReviewFilter(e.target.value)}><option value="all">Todas</option><option value="pending">Pendentes</option><option value="limited">Com lacunas</option><option value="reviewed">Revisadas sem lacunas declaradas</option></select></label></div>
            <div className="foundation-review-list" aria-label="Entidades da revisão">{reviewItems.map(e=><details key={e.entityId}><summary><span className={'badge '+(missing.has(e.entityId)?'warn':limited.has(e.entityId)?'review':'ok')}>{missing.has(e.entityId)?'Pendente':limited.has(e.entityId)?'Com lacunas':'Revisada'}</span> <span>{e.entityKind}</span> <code>{e.entityId}</code></summary><p className="meta">Escopo: {(e.paths??[]).join(', ')||'não declarado'}</p></details>)}{!reviewItems.length&&<p>Nenhuma entidade corresponde aos filtros.</p>}</div>
          </section>}
          {Boolean(session?.qualityReport?.deterministicValidation?.findings?.length)&&<details><summary>Diagnóstico estrutural ({session?.qualityReport?.deterministicValidation?.findings?.length})</summary>{session?.qualityReport?.deterministicValidation?.findings?.map((f,i)=><div key={i} className="foundation-finding"><span className={'badge '+(f.classification==='blocking'?'err':f.classification==='warning'?'warn':'')}>{f.classification}</span> <code>{f.code}</code><p>{f.message}</p><p className="meta">{f.entityKind} · {f.entityId}</p></div>)}</details>}
          {Boolean(proposal.proposedBoundaryContracts?.length)&&<details><summary>Contratos entre sistemas ({proposal.proposedBoundaryContracts?.length})</summary>{proposal.proposedBoundaryContracts?.map(c=><div key={c.id}><p><strong>{c.id}</strong> · {c.state} · {c.verification?.kind}</p><p className="meta">{c.producer?.systemId} ({c.producer?.path}) → {c.consumer?.systemId} ({c.consumer?.path})</p><p>{c.invariant}</p></div>)}</details>}
          {session?.qualityReport?.deterministicValidation && (
            <p className="meta" style={{ marginTop: 6 }}>
              Validação estrutural: {session.qualityReport.deterministicValidation.passed ? 'passou' : 'bloqueada'} · bloqueios: {session.qualityReport.deterministicValidation.blockingCount ?? 0} · avisos: {session.qualityReport.deterministicValidation.warningCount ?? 0} · lacunas: {session.qualityReport.deterministicValidation.acceptableGapCount ?? 0} · revisão semântica: {session.qualityReport.semanticReview?.status ?? 'pendente'}
            </p>
          )}
        </div>
      )}

      {regenPlan && regenPlan.projectId === project && (
        <div className="entry foundation-section" id="foundation-continuity">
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

      <div className="entry foundation-section" id="foundation-architecture">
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
            <label>Classificação <select value={mapFilter} onChange={e=>{setMapFilter(e.target.value);setMapPage(0);setSelectedSystem('');}}><option value="all">Todas</option>{[...new Set(nodes.map(n=>n.classification??'unknown'))].map(c=><option key={c} value={c}>{c}</option>)}</select></label>
            <div className="entry-actions"><button type="button" disabled={mapPage===0} onClick={()=>setMapPage(p=>Math.max(0,p-1))}>Anterior</button><span>Página {Math.min(mapPage+1,pageCount)} / {pageCount}</span><button type="button" disabled={mapPage>=pageCount-1} onClick={()=>setMapPage(p=>p+1)}>Próxima</button></div>
            <svg
              viewBox="0 0 480 210"
              style={{ width: '100%', height: 210, background: 'rgba(13,10,20,0.72)', border: '1px solid rgba(200,155,75,0.22)', borderRadius: 4, marginTop: 6 }}
              aria-label="Mapa de dependências dos sistemas"
            >
              {shownNodes.map((n, idx, list) => {
                const cols = Math.min(4, Math.max(1, list.length));
                const nx = 60 + (idx % cols) * 120;
                const ny = 38 + Math.floor(idx / cols) * 66;
                return edges
                  .filter(e => e.from === n.id)
                  .map(e => {
                    const targetIdx = list.findIndex(x => x.id === e.to);
                    if (targetIdx < 0) return null;
                    const tx = 60 + (targetIdx % cols) * 120;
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
              {shownNodes.map((n, idx, list) => {
                const cols = Math.min(4, Math.max(1, list.length));
                const nx = 60 + (idx % cols) * 120;
                const ny = 38 + Math.floor(idx / cols) * 66;
                return (
                  <g key={n.id}>
                    <rect x={nx - 54} y={ny - 15} width={108} height={30} rx={4} fill="#1f1731" stroke="#c89b4b" strokeWidth={1.2} />
                    <text x={nx} y={ny + 3} textAnchor="middle" fill="#efe4cf" fontSize="9">
                      {(n.label ?? n.name ?? n.id).slice(0, 18)}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="entry-actions"><button type="button" aria-pressed={!selectedSystem} onClick={()=>setSelectedSystem('')}>Todas as relações</button>{shownNodes.map(n=><button key={n.id} type="button" aria-pressed={selectedSystem===n.id} onClick={()=>setSelectedSystem(n.id)}>{n.label??n.name??n.id}</button>)}</div>
            {focusNode&&<p className="meta"><code>{focusNode.rootPath??focusNode.id}</code> · {focusNode.classification??'unknown'} · {focusNode.fileCount??0} arquivos</p>}
            <details open={Boolean(focusNode)}><summary>Relações {focusNode?'do sistema':'completas'} ({shownEdges.length})</summary>
              {shownEdges.map((e,i)=><p key={i} className="meta"><code>{e.from}</code> → <code>{e.to}</code> [{e.kind??'rel'}; {e.resolution??'resolução não registrada'}] ({e.evidence??'sem evidência exibida'})</p>)}
            </details>
          </>
        )}
      </div>

      {!demo && (
        <div className="entry foundation-section" aria-label="Evoluções Incrementais">
          <div className="entry-head">
            <strong>Evoluções Incrementais</strong>
            <span className="badge">{evolutions.filter(ev => ev.state === 'proposed').length} pendente(s)</span>
          </div>
          {!evolutions.length ? (
            <p className="meta">Nenhuma proposta de evolução incremental registrada.</p>
          ) : (
            evolutions.map(ev => (
              <div key={ev.evolutionId} className="entry">
                <div className="entry-head">
                  <strong>{(ev.targetPaths ?? []).join(', ') || ev.evolutionId}</strong>
                  <span className="badge">{ev.state}</span>
                </div>
                <p className="meta">
                  Estratégia recomendada: <code>{ev.recommendedStrategy}</code> · Revisão {ev.revision}
                  {ev.missionId ? ` · Missão ${ev.missionId}` : ''}
                </p>
                {ev.reason && <p className="meta">{ev.reason}</p>}
                {ev.rejectionReason && <p className="meta">Motivo da rejeição: {ev.rejectionReason}</p>}
                {!readOnly && ev.state === 'proposed' && (
                  <div className="btn-row">
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => runAction('evolution-apply', async () => {
                        if (!window.confirm('Aplicar esta evolução incremental usando a estratégia recomendada?')) return;
                        await dashboardApi.applyIncrementalEvolution(project, token, {
                          evolutionId: ev.evolutionId,
                          expectedHash: ev.proposalHash
                        });
                      })}
                    >
                      Aplicar evolução
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => runAction('evolution-reject', async () => {
                        const reason = window.prompt('Motivo para rejeitar esta proposta de evolução incremental');
                        if (!reason?.trim()) return;
                        await dashboardApi.rejectIncrementalEvolution(project, token, {
                          evolutionId: ev.evolutionId,
                          expectedHash: ev.proposalHash,
                          reason: reason.trim()
                        });
                      })}
                    >
                      Rejeitar proposta
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {recon && (
        <div className="entry foundation-section" id={regenPlan?undefined:"foundation-continuity"}>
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
