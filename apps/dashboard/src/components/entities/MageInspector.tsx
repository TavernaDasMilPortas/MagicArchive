import React from 'react';
import {MageEvidencePanel} from '../ReviewWorkbench';
import type { CatalogAgent, EntityEvidenceProjection, KnowledgeEntry, RunProjection } from '../../types';
import type { AgentAvatar } from '../../world/model';

interface MageInspectorProps {
  evidenceContext?: {project:string;token:string};
  avatar: AgentAvatar;
  catalogEntry: CatalogAgent | undefined;
  entityEvidence?: EntityEvidenceProjection;
  runs: RunProjection[];
  knowledge: KnowledgeEntry[];
  incidents: Array<Record<string, unknown>>;
  onLocate: () => void;
}

export const MageInspector: React.FC<MageInspectorProps> = ({
  evidenceContext,
  avatar,
  catalogEntry,
  entityEvidence,
  runs,
  knowledge,
  incidents,
  onLocate
}) => {
  const agentRuns = runs.filter(r => r.agent === avatar.agentId);
  const paths = catalogEntry?.paths ?? [];
  const competencies = catalogEntry?.competencies ?? [];
  const relatedDocs = knowledge.filter(k => paths.some(p => k.path.includes(p)) || k.title.toLowerCase().includes(avatar.family));
  const badgeClass = avatar.isStaleUnknown
    ? 'unknown'
    : avatar.visualState === 'error'
    ? 'err'
    : avatar.visualState === 'waiting'
    ? 'warn'
    : avatar.visualState === 'reviewing'
    ? 'review'
    : avatar.activeRun?.state === 'working'
    ? 'ok'
    : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="folio-card parchment">
        <div className="entry-head">
          <h3 className="folio-title">{avatar.title}</h3>
          <span className="badge">{avatar.family} · {avatar.variant}</span>
        </div>
        <p className="meta">ID: <code>{avatar.agentId}</code> · Papel: {avatar.role}</p>
        {catalogEntry?.description && <p style={{ margin: '6px 0 0', fontSize: 13 }}>{catalogEntry.description}</p>}
        <div className="btn-row">
          <button type="button" className="btn-gold" onClick={onLocate}>Localizar na Biblioteca</button>
        </div>
      </div>

      <div className="folio-card">
        <div className="entry-head">
          <strong>Estado Observado</strong>
          <span className={`badge ${badgeClass}`}>{avatar.visualState}</span>
        </div>
        <p className="meta" style={{ marginTop: 6, color: '#eae4d5' }}>{avatar.stateLabel}</p>
        {avatar.isAmbientDecorative && (
          <p className="meta">O deslocamento ou leitura no repouso é apenas ambientação visual; não indica trabalho no host nem consumo de tokens.</p>
        )}
      </div>

      <div className="folio-card">
        <strong>Competências &amp; Escopo</strong>
        <p className="meta">Escopo: {catalogEntry?.scope ?? 'geral'} · Versão: {String(catalogEntry?.version ?? 1)}</p>
        <p className="meta">Modo: {catalogEntry?.executionMode ?? 'specialist_definition'} · Disponibilidade host: {catalogEntry?.hostAvailability ?? 'registered_not_confirmed_in_host'}</p>
        <p className="meta">Competências: {competencies.length ? competencies.join(', ') : 'n/d'}</p>
        <p className="meta">Caminhos: {paths.length ? paths.join(', ') : 'n/d'}</p>
      </div>

      {entityEvidence && (
        <div className="folio-card">
          <strong>Ciclo de Evidências (v{entityEvidence.entityVersion ?? 1})</strong>
          {entityEvidence.entityHash && (
            <p className="meta">Hash: <code>{entityEvidence.entityHash.slice(0, 12)}…</code></p>
          )}
          <p className="meta">
            Proposta: {entityEvidence.proposed ? 'sim' : 'não'} · Aprovada: {entityEvidence.approved ? 'sim' : 'não'} · Materializada: {entityEvidence.materialized ? 'sim' : 'não'}
          </p>
          <p className="meta">
            Host: {entityEvidence.hostDiscovered?.confirmed ? (entityEvidence.hostDiscovered.primaryAgentConfirmed ? 'papel principal' : entityEvidence.hostDiscovered.subagentConfirmed ? 'subagente' : 'skill descoberta') : 'não confirmado'} · Usos: {entityEvidence.usedInMission?.count ?? 0}
          </p>
          <p className="meta">
            Relatos: {entityEvidence.outcomeReported?.count ?? 0} · Validação independente: {entityEvidence.independentlyValidated?.count ?? 0}
          </p>
        </div>
      )}

      {evidenceContext&&<MageEvidencePanel key={evidenceContext.project+':'+evidenceContext.token+':'+avatar.agentId} {...evidenceContext} entityId={avatar.agentId}/>}
      <div className="folio-card">
        <strong>Execuções Declaradas ({agentRuns.length})</strong>
        {!agentRuns.length && <p className="meta">Nenhuma execução registrada para este mago.</p>}
        {agentRuns.map(r => (
          <div key={`${r.sessionId}:${r.id}`} style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid #2b2e3d' }}>
            <div className="entry-head">
              <strong>{r.plan?.title ?? r.id}</strong>
              <span className="badge">{r.state}</span>
            </div>
            <p className="meta">
              Sessão {r.sessionId} · {r.progress.percent==null?'validação indisponível':r.progress.percent+'% conforme projeção histórica'} ({r.progress.coverage==null?'cobertura indisponível':r.progress.coverage+'% relatado'})
            </p>
          </div>
        ))}
      </div>

      {relatedDocs.length > 0 && (
        <div className="folio-card">
          <strong>Dossiês Relacionados ({relatedDocs.length})</strong>
          {relatedDocs.slice(0, 4).map(d => (
            <p key={d.id} className="meta">{d.title} ({d.path})</p>
          ))}
        </div>
      )}

      {incidents.length > 0 && (
        <div className="folio-card">
          <strong>Incidentes no Projeto ({incidents.length})</strong>
          {incidents.slice(0, 3).map((inc, idx) => (
            <p key={idx} className="meta">{String(inc.title ?? inc.id)} · {String(inc.status ?? 'aberto')}</p>
          ))}
        </div>
      )}
    </div>
  );
};
