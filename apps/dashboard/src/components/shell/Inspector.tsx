import React from 'react';
import type { CatalogAgent, KnowledgeEntry, SnapshotState } from '../../types';
import { TILE_SIZE, type AgentAvatar, type HitTarget, type WorldLayout } from '../../world/model';
import type { DrawerKind } from './ActionBar';
import { MageInspector } from '../entities/MageInspector';
import { RoomInspector } from '../entities/RoomInspector';
import { StationInspector } from '../entities/StationInspector';
import { ArtifactInspector } from '../entities/ArtifactInspector';

interface InspectorProps {
  evidenceContext?: {project:string;token:string};
  collapsed: boolean;
  isCompact?: boolean;
  onToggleCollapse: () => void;
  selectedTarget: HitTarget | null;
  onClearSelection: () => void;
  layout: WorldLayout;
  avatars: AgentAvatar[];
  catalog: CatalogAgent[];
  snapshot: SnapshotState;
  knowledge: KnowledgeEntry[];
  onFocusWorld: (wx: number, wy: number, zoom?: number) => void;
  onSelectTarget: (target: HitTarget) => void;
  onOpenDrawer: (drawer: DrawerKind) => void;
}

export const Inspector: React.FC<InspectorProps> = ({
  evidenceContext,
  collapsed,
  isCompact = false,
  onToggleCollapse,
  selectedTarget,
  onClearSelection,
  layout,
  avatars,
  catalog,
  snapshot,
  knowledge,
  onFocusWorld,
  onSelectTarget,
  onOpenDrawer
}) => {
  const selectMageById = (agentId: string) => {
    const av = avatars.find(a => a.agentId === agentId);
    if (!av) return;
    onSelectTarget({
      kind: 'mage',
      id: `mage:${av.agentId}`,
      label: av.title,
      roomId: av.homeRoomId,
      worldX: av.x * TILE_SIZE + 8,
      worldY: av.y * TILE_SIZE + 8,
      width: 16,
      height: 24,
      agentId: av.agentId
    });
    onFocusWorld(av.x * TILE_SIZE + 8, av.y * TILE_SIZE + 8, 2.0);
  };

  if (collapsed) {
    if (isCompact) {
      return (
        <aside className="book-inspector collapsed compact-peek" aria-label="Inspetor contextual recolhido">
          <button
            type="button"
            className="inspector-peek-btn"
            onClick={onToggleCollapse}
            aria-expanded={false}
            aria-label="Expandir Fólio Inspetor"
          >
            <span className="inspector-peek-title">
              {selectedTarget
                ? selectedTarget.label
                : `Fólio · ${layout.rooms.length} alas · ${avatars.length} magos`}
            </span>
            <span className="inspector-peek-chevron" aria-hidden="true">▲</span>
          </button>
        </aside>
      );
    }
    return (
      <aside className="book-inspector collapsed" aria-label="Inspetor contextual recolhido">
        <div className="inspector-head" style={{ justifyContent: 'center', padding: '10px 4px' }}>
          <button type="button" onClick={onToggleCollapse} aria-label="Expandir Inspetor" title="Expandir Fólio Inspetor">
            «
          </button>
        </div>
      </aside>
    );
  }

  const selectedAvatar = selectedTarget?.agentId ? avatars.find(a => a.agentId === selectedTarget.agentId) : undefined;
  const selectedRoom = selectedTarget?.kind === 'room' ? layout.rooms.find(r => r.roomId === selectedTarget.roomId) : undefined;
  const selectedStation = selectedTarget?.kind === 'station' ? layout.stations.find(s => s.stationId === selectedTarget.stationId) : undefined;
  const selectedDecor = selectedTarget?.kind === 'decor' ? layout.decor.find(d => d.decorId === selectedTarget.decorId) : undefined;

  const pendingQuestions = snapshot.questions.filter(q => ['open', 'awaiting_delivery'].includes(q.state) && !q.stale);
  const activeRuns = snapshot.runs.filter(r => ['working', 'blocked'].includes(r.state));

  return (
    <aside className={`book-inspector ${isCompact ? 'compact-sheet' : ''}`} aria-label="Fólio Inspetor Contextual">
      {isCompact && (
        <div className="sheet-grab-bar" onClick={onToggleCollapse} aria-hidden="true">
          <span className="sheet-grab-pill" />
        </div>
      )}
      <div className="inspector-head">
        <h2>{selectedTarget ? selectedTarget.label : 'Fólio da Biblioteca'}</h2>
        <div className="inspector-head-actions">
          {selectedTarget && (
            <button type="button" onClick={onClearSelection} title="Limpar seleção (Esc)">Limpar</button>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Recolher Inspetor"
            title="Recolher Fólio"
          >
            {isCompact ? '▼' : '»'}
          </button>
        </div>
      </div>

      <div className="inspector-body">
        {selectedTarget?.kind === 'mage' && selectedAvatar && (
          <MageInspector
            evidenceContext={evidenceContext}
            avatar={selectedAvatar}
            catalogEntry={catalog.find(c => c.id === selectedAvatar.agentId)}
            entityEvidence={(snapshot.entityEvidence ?? []).find(e => e.entityId === selectedAvatar.agentId)}
            runs={snapshot.runs}
            knowledge={knowledge}
            incidents={snapshot.incidents}
            onLocate={() => onFocusWorld(selectedAvatar.x * TILE_SIZE + 8, selectedAvatar.y * TILE_SIZE + 8, 2.2)}
          />
        )}

        {selectedTarget?.kind === 'room' && selectedRoom && (
          <RoomInspector
            room={selectedRoom}
            occupants={avatars.filter(a => a.homeRoomId === selectedRoom.roomId)}
            stations={layout.stations.filter(s => s.roomId === selectedRoom.roomId)}
            onLocateRoom={() => onFocusWorld((selectedRoom.x + selectedRoom.width / 2) * TILE_SIZE, (selectedRoom.y + selectedRoom.height / 2) * TILE_SIZE, 1.4)}
            onSelectMage={selectMageById}
            onOpenDrawer={onOpenDrawer}
          />
        )}

        {selectedTarget?.kind === 'station' && selectedStation && (
          <StationInspector
            station={selectedStation}
            onSelectMage={selectedStation.agentId ? selectMageById : undefined}
            onLocate={() => onFocusWorld(selectedStation.x * TILE_SIZE + 8, selectedStation.y * TILE_SIZE + 8, 2.2)}
          />
        )}

        {selectedTarget?.kind === 'decor' && selectedDecor && (
          <ArtifactInspector
            decor={selectedDecor}
            onLocate={() => onFocusWorld(selectedDecor.x * TILE_SIZE + 8, selectedDecor.y * TILE_SIZE + 8, 2.2)}
            onOpenDrawer={onOpenDrawer}
          />
        )}

        {!selectedTarget && (
          <>
            <div className="folio-card parchment">
              <h3 className="folio-title">Visão Geral da Biblioteca</h3>
              <p className="meta">
                {layout.rooms.length} alas conectadas · {avatars.length} magos no catálogo · seed {layout.seed} (R{layout.revision}).
              </p>
              <p className="meta">Clique em qualquer mago, sala, mesa ou estante no mapa para fixar seu fólio detalhado aqui.</p>
            </div>

            <div className="folio-card">
              <div className="entry-head">
                <strong>Missões Ativas ({activeRuns.length})</strong>
                <button type="button" onClick={() => onOpenDrawer('missions')}>Ver todas</button>
              </div>
              {!activeRuns.length && <p className="meta">Nenhuma missão ativa em andamento.</p>}
              {activeRuns.slice(0, 4).map(r => (
                <div key={`${r.sessionId}:${r.id}`} style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid #2b2e3d' }}>
                  <div className="entry-head">
                    <strong>{r.plan?.title ?? r.id}</strong>
                    <span className="badge ok">{r.state}</span>
                  </div>
                  <p className="meta">{r.agent} · {r.progress.percent ?? 0}% validado</p>
                </div>
              ))}
            </div>

            <div className="folio-card">
              <div className="entry-head">
                <strong>Cartas Pendentes ({pendingQuestions.length})</strong>
                <button type="button" onClick={() => onOpenDrawer('inbox')}>Abrir Correio</button>
              </div>
              {!pendingQuestions.length && <p className="meta">Nenhuma pergunta bloqueante ou pendente.</p>}
              {pendingQuestions.slice(0, 3).map(q => (
                <p key={q.questionId} className="meta" style={{ marginTop: 4 }}>
                  • {q.context ?? q.questionId} ({q.state})
                </p>
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
