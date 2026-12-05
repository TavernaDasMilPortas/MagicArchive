import React from 'react';
import type { KnowledgeEntry } from '../types';

interface GrimoiresPanelProps {
  results: KnowledgeEntry[];
  dossiers: KnowledgeEntry[];
  decrees: Array<Record<string, unknown>>;
  incidents: Array<Record<string, unknown>>;
  searchQuery: string;
}

export const GrimoiresPanel: React.FC<GrimoiresPanelProps> = ({
  results,
  dossiers,
  decrees,
  incidents,
  searchQuery
}) => {
  const q = searchQuery.trim().toLowerCase();
  const match = (x: unknown) => !q || JSON.stringify(x).toLowerCase().includes(q);

  return (
    <div>
      {decrees.filter(match).map((d, idx) => (
        <div key={`dec-${idx}`} className="entry">
          <strong>Decreto: {String(d.title ?? d.id)}</strong>
          <p className="meta">v{String(d.version ?? 1)} · {String(d.status ?? 'unknown')}</p>
        </div>
      ))}
      {incidents.filter(match).map((inc, idx) => (
        <div key={`inc-${idx}`} className="entry">
          <strong>Incidente: {String(inc.title ?? inc.id)}</strong>
          <p className="meta">{String(inc.status ?? 'unknown')}</p>
        </div>
      ))}
      {dossiers.filter(match).map(d => (
        <div key={`dos-${d.id}`} className="entry">
          <div className="entry-head">
            <strong>{d.title}</strong>
            <span className={`badge ${d.needsReview === true ? 'warn' : d.needsReview === false ? 'ok' : ''}`}>
              {d.needsReview === true ? 'Precisa revisão' : d.needsReview === false ? 'Atual' : 'Desconhecido'}
            </span>
          </div>
          <p className="meta">
            {d.path} · {d.reviewReason ?? 'Status de revisão Git'}
            {d.stalenessKind && d.stalenessKind !== 'current' ? ` [${d.stalenessKind}]` : ''}
          </p>
          {d.propagationNote && d.needsReview === true && (
            <p className="meta">{d.propagationNote}</p>
          )}
        </div>
      ))}
      {results.filter(match).map(r => (
        <div key={r.id} className="entry">
          <div className="entry-head">
            <strong>{r.title}</strong>
            <span className="badge">{r.type}</span>
          </div>
          <p className="meta">{r.path} · {r.matchReason ?? ''} · v{r.version ?? '?'}</p>
          {r.snippet && <p className="meta">{r.snippet}</p>}
        </div>
      ))}
    </div>
  );
};
