import React from 'react';
import type { HistoryEvent } from '../../types';

interface ReplayBarProps {
  history: HistoryEvent[];
  replayCursor: number | null;
  onEnterReplay: (cursor: number) => void;
  onExitReplay: () => void;
}

export const ReplayBar: React.FC<ReplayBarProps> = ({
  history,
  replayCursor,
  onEnterReplay,
  onExitReplay
}) => {
  if (!history.length) {
    return <div className="entry"><p className="meta">Nenhum evento registrado na crônica ainda.</p></div>;
  }

  const maxIdx = history.length - 1;
  const activeIdx = replayCursor === null
    ? maxIdx
    : Math.max(0, history.findIndex(h => h.cursor >= replayCursor));

  return (
    <div>
      <div className="entry">
        <div className="entry-head">
          <strong>Linha do Tempo da Crônica ({history.length} eventos)</strong>
          {replayCursor !== null && (
            <button type="button" className="btn-gold" onClick={onExitReplay}>Voltar ao vivo</button>
          )}
        </div>
        <p className="meta">Modo somente leitura. Navegar pela crônica preserva sua câmera atual.</p>
        <input
          type="range"
          aria-label="Linha do tempo de replay histórico"
          min={0}
          max={maxIdx}
          value={activeIdx}
          onChange={e => {
            const item = history[Number(e.target.value)];
            if (item) onEnterReplay(item.cursor);
          }}
          style={{ width: '100%', marginTop: 8 }}
        />
      </div>

      {[...history].reverse().slice(0, 60).map(e => (
        <div key={e.cursor} className="entry">
          <div className="entry-head">
            <strong>#{e.cursor} · {e.eventType}</strong>
            <span className="badge">{e.source}</span>
          </div>
          <p className="meta">{e.occurredAt} · run {e.runId} · {e.evidenceRefs.join(', ') || 'sem refs'}</p>
          <details>
            <summary>Detalhes do evento</summary>
            <pre>{JSON.stringify(e.payload, null, 2)}</pre>
          </details>
          <div className="btn-row">
            <button type="button" onClick={() => onEnterReplay(e.cursor)}>Reproduzir até #{e.cursor}</button>
          </div>
        </div>
      ))}
    </div>
  );
};
