import React, { useState } from 'react';
import type { CandidateProjection, EntityEvidenceProjection } from '../types';
import { dashboardApi } from '../api';
import {LivingLibraryPanel} from './LivingLibraryPanel';
import {PromotionPanel} from './PromotionPanel';
import {ErrorBoundary} from './feedback/ErrorBoundary';

interface AcademyPanelProps {
  project: string;
  token: string;
  demo: boolean;
  replayMode: boolean;
  candidates: CandidateProjection[];
  entityEvidence?: EntityEvidenceProjection[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export const AcademyPanel: React.FC<AcademyPanelProps> = ({
  project,
  token,
  demo,
  replayMode,
  candidates,
  entityEvidence = [],
  onRefresh,
  onError
}) => {
  const [diffPreview, setDiffPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const readOnly = demo || replayMode;

  const reportError = (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    setLocalError(msg);
    onError(msg);
  };

  const act = async (eventType: string, candidateId: string, extra: Record<string, unknown> = {}, needsEvidence = false) => {
    setLocalError(null);
    try {
      const reason = window.prompt('Motivo da decisão');
      if (!reason?.trim()) return;
      const evidence = needsEvidence ? window.prompt('Referência de evidência (arquivo ou teste)') : null;
      if (needsEvidence && !evidence?.trim()) return;
      const hostDefinitionId = eventType === 'candidate.activated' ? window.prompt('ID da definição descoberta no Antigravity') : null;
      if (eventType === 'candidate.activated' && !hostDefinitionId?.trim()) return;

      const candidate=candidates.find(x=>x.candidateId===candidateId);
      await dashboardApi.decision(project, token, {
        eventType,
        payload: { candidateId, reason, ...extra, ...(candidate?.successorOf?{expectedCandidateRevision:candidate.revision,version:candidate.version,packageHash:candidate.packageHash}:{}), ...(hostDefinitionId ? { hostDefinitionId } : {}) },
        evidenceRefs: evidence ? [evidence] : []
      });
      await onRefresh();
    } catch (e) {
      reportError(e);
    }
  };

  if (!candidates.length) {
    return <div>{!readOnly&&<><ErrorBoundary title="Biblioteca Viva"><LivingLibraryPanel key={'living-'+project} project={project} token={token}/></ErrorBoundary><ErrorBoundary title="Promoção comportamental V5"><PromotionPanel key={'promotion-'+project} project={project} token={token}/></ErrorBoundary></>}<div className="entry"><p className="meta">Nenhuma candidata na Academia.</p></div></div>;
  }

  return (
    <div>
      {!readOnly&&<><ErrorBoundary title="Biblioteca Viva"><LivingLibraryPanel key={'living-'+project} project={project} token={token}/></ErrorBoundary><ErrorBoundary title="Promoção comportamental V5"><PromotionPanel key={'promotion-'+project} project={project} token={token}/></ErrorBoundary></>}
      {localError && (
        <div className="entry" role="alert">
          <div className="entry-head">
            <strong>Ação bloqueada na Academia</strong>
            <button type="button" onClick={() => setLocalError(null)}>Dispensar</button>
          </div>
          <p className="meta">{localError}</p>
        </div>
      )}
      {candidates.map(c => {
        const ev = entityEvidence.find(e => e.entityId === c.candidateId);
        const st = c.stagingIntegrity;
        const effectiveHash = st?.computedHash ?? c.packageHash;
        const stagingBroken = Boolean(st?.exists && (!st.integrityOk || st.matchesProposed === false));
        return (
        <div key={c.candidateId} className="entry">
          <div className="entry-head">
            <strong>{c.title ?? c.candidateId}</strong>
            <span className="badge">{c.state}{c.revision && c.revision > 1 ? ` · rev ${c.revision}` : ''}</span>
          </div>
          <p className="meta">{c.reason ?? 'Sem motivo informado'}</p>
          {c.successorOf&&<p className="meta">Sucessora v{c.version} · última ativação registrada v{c.lastActivation?.version??'—'} (relato local) · pacote instalado registrado v{c.installedRecord?.version??'não confirmado'}. A proposta não altera os arquivos.</p>}
          {effectiveHash && <p className="meta">Hash pacote: <code>{effectiveHash.slice(0, 16)}…</code>{st?.exists ? (st.integrityOk && st.matchesProposed !== false ? ' · integridade verificada' : ' · divergência/corrupção em staging') : ''}</p>}
          {stagingBroken && (
            <p className="meta" role="alert">
              {!st?.integrityOk
                ? 'Pacote em staging com integridade comprometida. Rejeite este candidato e execute prepare_candidate novamente.'
                : 'O hash do pacote em staging diverge do hash proposto. Rejeite este candidato e reapresente-o para vincular o hash atual.'}
            </p>
          )}
          {ev && (
            <p className="meta">
              Usos em missão: {ev.usedInMission?.count ?? 0} · Relatos: {ev.outcomeReported?.count ?? 0} · Validado: {ev.independentlyValidated?.count ?? 0}
            </p>
          )}
          <details>
            <summary>Histórico de evidências</summary>
            <pre>{JSON.stringify(c.history ?? [], null, 2)}</pre>
          </details>
          <div className="btn-row">
            <button
              type="button"
              onClick={async () => {
                try {
                  const d = await dashboardApi.academyDiff(project, c.candidateId, token,c.version??undefined);
                  setDiffPreview(JSON.stringify(d, null, 2));
                } catch (e) {
                  onError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Ver Diff Staging
            </button>
            {!readOnly && c.state === 'trialed' && (
              <>
                <button type="button" onClick={() => act('candidate.reviewed', c.candidateId, { reviewer: 'local-user', decision: 'recommend_approve' }, true)}>
                  Revisar (Recomendar Aprovação)
                </button>
                <button type="button" onClick={() => act('candidate.reviewed', c.candidateId, { reviewer: 'local-user', decision: 'recommend_reject' }, true)}>
                  Revisar (Recomendar Rejeição)
                </button>
              </>
            )}
            {!readOnly && c.state === 'reviewed' && c.decision === 'recommend_approve' && (
              <button
                type="button"
                disabled={stagingBroken}
                onClick={() => act('candidate.approved', c.candidateId, effectiveHash ? { packageHash: effectiveHash } : {}, true)}
              >
                Aprovar
              </button>
            )}
            {!readOnly && c.state === 'approved' && effectiveHash && (
              <button
                type="button"
                disabled={stagingBroken}
                onClick={async () => {
                  setLocalError(null);
                  try {
                    const gates=await dashboardApi.promotionGates(project,token);
                    const matches=gates.items.filter(g=>g.eligibleForLocalInstall&&g.spec.candidate.entityId===c.candidateId&&g.candidatePackageHash===effectiveHash);
                    let gate:{gateId:string;gateHash:string}|undefined;
                    if(matches.length){
                      const selected=matches[0];if(!window.confirm('Instalar a versão exata com recibo comportamental '+selected.gateId+'? O Core revalidará a prova; não confirma ativação no host.'))return;
                      gate={gateId:selected.gateId,gateHash:selected.gateHash};
                    }
                    await dashboardApi.academyInstall(project, c.candidateId, effectiveHash, token,gate,c.successorOf&&c.version&&c.revision?{version:c.version,expectedCandidateRevision:c.revision}:undefined);
                    await onRefresh();
                  } catch (e) {
                    reportError(e);
                  }
                }}
              >
                Instalar Transacional
              </button>
            )}
            {!readOnly && c.state === 'installed' && (
              <button type="button" onClick={() => act('candidate.activated', c.candidateId, {}, true)}>
                Confirmar Ativação
              </button>
            )}
            {!readOnly && c.state === 'activated' && (
              <button type="button" onClick={() => act('candidate.retired', c.candidateId)}>
                Aposentar
              </button>
            )}
            {!readOnly && ['proposed', 'trialed', 'reviewed', 'approved', 'installed', 'deferred'].includes(c.state) && (
              <button type="button" onClick={() => act('candidate.rejected', c.candidateId)}>
                Rejeitar
              </button>
            )}
          </div>
        </div>
        );
      })}
      {diffPreview && (
        <div className="entry">
          <div className="entry-head">
            <strong>Preview de Staging</strong>
            <button type="button" onClick={() => setDiffPreview(null)}>Fechar</button>
          </div>
          <pre>{diffPreview}</pre>
        </div>
      )}
    </div>
  );
};
