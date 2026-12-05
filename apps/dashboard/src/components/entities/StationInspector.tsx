import React from 'react';
import type { StationInstance } from '../../world/model';

interface StationInspectorProps {
  station: StationInstance;
  onSelectMage?: (agentId: string) => void;
  onLocate: () => void;
}

export const StationInspector: React.FC<StationInspectorProps> = ({ station, onSelectMage, onLocate }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="folio-card parchment">
        <div className="entry-head">
          <h3 className="folio-title">{station.title}</h3>
          <span className="badge">{station.retiredMemorial ? 'memorial' : station.occupied ? 'alocada' : 'livre'}</span>
        </div>
        <p className="meta">Estação: <code>{station.stationId}</code> · Setor: {station.sectorId}</p>
        <p className="meta">Mobília: {station.deskSprite} · Coordenadas: ({station.x}, {station.y})</p>
        <div className="btn-row">
          <button type="button" className="btn-gold" onClick={onLocate}>Localizar Estação</button>
          {station.agentId && onSelectMage && (
            <button type="button" onClick={() => onSelectMage(station.agentId!)}>Abrir Ficha do Mago</button>
          )}
        </div>
      </div>

      {station.activeRun ? (
        <div className="folio-card">
          <div className="entry-head">
            <strong>Contrato da Missão</strong>
            <span className="badge ok">{station.activeRun.state}</span>
          </div>
          <p className="meta">{station.activeRun.plan?.title ?? station.activeRun.id}</p>
          <p className="meta">
            Validado: {station.activeRun.progress.percent ?? 0}% · Relatado: {station.activeRun.progress.coverage ?? 0}%
          </p>
          {station.activeRun.progress.leaves.map(leaf => (
            <div key={leaf.id} className="meta" style={{ marginTop: 4 }}>
              • {leaf.title ?? leaf.id} (peso {leaf.weight}): {Math.round(leaf.validated * 100)}% validado
            </div>
          ))}
        </div>
      ) : (
        <div className="folio-card">
          <p className="meta">
            {station.retiredMemorial
              ? 'Estação preservada como memorial de especialista aposentado.'
              : 'Nenhuma execução ativa declarada nesta estação no momento.'}
          </p>
        </div>
      )}
    </div>
  );
};
