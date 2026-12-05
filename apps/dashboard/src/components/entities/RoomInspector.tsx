import React from 'react';
import type { AgentAvatar, RoomInstance, StationInstance } from '../../world/model';
import type { DrawerKind } from '../shell/ActionBar';

interface RoomInspectorProps {
  room: RoomInstance;
  occupants: AgentAvatar[];
  stations: StationInstance[];
  onLocateRoom: () => void;
  onSelectMage: (agentId: string) => void;
  onOpenDrawer: (drawer: DrawerKind) => void;
}

export const RoomInspector: React.FC<RoomInspectorProps> = ({
  room,
  occupants,
  stations,
  onLocateRoom,
  onSelectMage,
  onOpenDrawer
}) => {
  const sectorDrawer: Partial<Record<string, { label: string; drawer: DrawerKind }>> = {
    council: { label: 'Abrir Missões', drawer: 'missions' },
    archive: { label: 'Abrir Grimórios', drawer: 'grimoires' },
    academy: { label: 'Abrir Academia', drawer: 'academy' },
    guardians: { label: 'Abrir Guardiões', drawer: 'guardians' },
    correspondence: { label: 'Abrir Correspondência', drawer: 'inbox' }
  };
  const action = sectorDrawer[room.sectorId];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="folio-card parchment">
        <div className="entry-head">
          <h3 className="folio-title">{room.title}</h3>
          <span className="badge">{room.shapeKind}</span>
        </div>
        <p className="meta">{room.subtitle}</p>
        <p className="meta">Setor: {room.sectorId} · Área: {room.cells.length} tiles · Revisão R{room.revisionAdded}</p>
        <div className="btn-row">
          <button type="button" className="btn-gold" onClick={onLocateRoom}>Centralizar Câmera</button>
          {action && <button type="button" onClick={() => onOpenDrawer(action.drawer)}>{action.label}</button>}
        </div>
      </div>

      <div className="folio-card">
        <strong>Estações ({stations.length})</strong>
        <p className="meta">Ocupadas: {stations.filter(s => s.occupied).length} · Memoriais: {stations.filter(s => s.retiredMemorial).length}</p>
        <p className="meta">Causa de expansão: <code>{room.expansionCause}</code></p>
      </div>

      <div className="folio-card">
        <strong>Magos Nesta Ala ({occupants.length})</strong>
        {!occupants.length && <p className="meta">Nenhum mago alocado permanentemente nesta ala.</p>}
        {occupants.map(av => (
          <div key={av.agentId} className="entry-head" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid #2b2e3d' }}>
            <div>
              <strong>{av.title}</strong>
              <div className="meta">{av.stateLabel}</div>
            </div>
            <button type="button" onClick={() => onSelectMage(av.agentId)}>Ficha</button>
          </div>
        ))}
      </div>
    </div>
  );
};
