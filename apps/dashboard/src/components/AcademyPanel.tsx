import React, { useState } from 'react';
import type { CandidateProjection, EntityEvidenceProjection } from '../types';
import { dashboardApi } from '../api';
import {LivingLibraryPanel} from './LivingLibraryPanel';
import {PromotionPanel} from './PromotionPanel';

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
  const readOnly = demo || replayMode;

  const act = async (eventType: string, candidateId: string, extra: Record<string, unknown> = {}, needsEvidence = false) => {
    try {
      const reason = window.prompt('Motivo da decisão');
      if (!reason?.trim()) return;
      const evidence = needsEvidence ? window.prompt('Referência de evidência (arquivo ou teste)') : null;
      if (needsEvidence && !evidence?.trim()) return;
      const hostDefinitionId = eventType === 'candidate.activated' ? window.prompt('ID da definição descoberta no Antigravity') : null;
      if (eventType === 'candidate.activated' && !hostDefinitionId?.trim()) return;

      await dashboardApi.decision(project, token, {
        eventType,
        payload: { candidateId, reason, ...extra, ...(hostDefinitionId ? { hostDefinitionId } : {}) },
        evidenceRefs: evidence ? [evidence] : []
      });
      await onRefresh();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  if (!candidates.length) {
    return <div>{!readOnly&&<><LivingLibraryPanel key={'living-'+project} project={project} token={token}/><PromotionPanel key={'promotion-'+project} project={project} token={token}/></>}<div className="entry"><p className="meta">Nenhuma candidata na Academia.</p></div></div>;
  }

  return (
    <div>
      {!readOnly&&<><LivingLibraryPanel key={'living-'+project} project={project} token={token}/><PromotionPanel key={'promotion-'+project} project={project} token={token}/></>}
      {candidates.map(c => {
        const ev = entityEvidence.find(e => e.entityId === c.candidateId);
        return (
        <div key={c.candidateId} className="entry">
          <div className="entry-head">
            <strong>{c.title ?? c.candidateId}</strong>
            <span className="badge">{c.state}</span>
          </div>
          <p className="meta">{c.reason ?? 'Sem motivo informado'}</p>
          {c.packageHash && <p className="meta">Hash pacote: <code>{c.packageHash.slice(0, 16)}…</code></p>}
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
                  const d = await dashboardApi.academyDiff(project, c.candidateId, token);
                  setDiffPreview(JSON.stringify(d, null, 2));
                } catch (e) {
                  onError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Ver Diff Staging
            </button>
            {!readOnly && c.state === 'reviewed' && c.decision === 'recommend_approve' && (
              <button type="button" onClick={() => act('candidate.approved', c.candidateId, { packageHash: c.packageHash }, true)}>
                Aprovar
              </button>
            )}
            {!readOnly && c.state === 'approved' && c.packageHash && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const gates=await dashboardApi.promotionGates(project,token);
                    const matches=gates.items.filter(g=>g.eligibleForLocalInstall&&g.spec.candidate.entityId===c.candidateId&&g.candidatePackageHash===c.packageHash);
                    let gate:{gateId:string;gateHash:string}|undefined;
                    if(matches.length){
                      const selected=matches[0];if(!window.confirm('Instalar a versão exata com recibo comportamental '+selected.gateId+'? O Core revalidará a prova; não confirma ativação no host.'))return;
                      gate={gateId:selected.gateId,gateHash:selected.gateHash};
                    }
                    await dashboardApi.academyInstall(project, c.candidateId, c.packageHash!, token,gate);
                    await onRefresh();
                  } catch (e) {
                    onError(e instanceof Error ? e.message : String(e));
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
