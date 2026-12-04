import React from 'react';
import type { RunProjection } from '../types';

interface MissionPanelProps {
  runs: RunProjection[];
  searchQuery: string;
}

export const MissionPanel: React.FC<MissionPanelProps> = ({ runs, searchQuery }) => {
  const q = searchQuery.trim().toLowerCase();
  const visible = runs.filter(r => !q || JSON.stringify(r).toLowerCase().includes(q));

  if (!visible.length) {
    return <div className="entry"><strong>Nenhuma missão registrada</strong><p className="meta">Aguardando eventos do projeto.</p></div>;
  }

  return (
    <div>
      {visible.map(r => {
        const p = r.progress;
        return (
          <div key={`${r.sessionId}:${r.id}`} className="entry">
            <div className="entry-head">
              <strong>{r.plan?.title ?? r.id}</strong>
              <span className="badge">{r.state}</span>
            </div>
            <p className="meta">{r.agent} · sessão {r.sessionId} · última atualização {r.last ?? 'n/d'}</p>
            {p.percent === null ? (
              <p className="meta">Levantamento em andamento; sem plano ponderado registrado.</p>
            ) : (
              <>
                <progress max={100} value={p.percent} aria-label="Progresso validado" />
                <p className="meta">
                  {p.percent}% validado · {p.coverage ?? 0}% relatado · plano v{r.plan?.version ?? 1}
                </p>
                {p.leaves.map(t => (
                  <p key={t.id} className="meta">
                    {t.title ?? t.id} · peso {t.weight} · {Math.round(t.validated * 100)}% validado
                    {r.blockedTasks?.includes(t.id) ? ' · aguardando usuário' : ''}
                  </p>
                ))}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
