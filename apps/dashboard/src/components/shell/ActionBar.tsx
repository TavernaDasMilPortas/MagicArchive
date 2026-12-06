import React from 'react';

export type DrawerKind =
  | 'entities'
  | 'foundation'
  | 'inbox'
  | 'missions'
  | 'global-guild'
  | 'scriptorium'
  | 'grimoires'
  | 'academy'
  | 'guardians'
  | 'chronicle'
  | 'diagnostics';

interface ActionBarProps {
  activeDrawer: DrawerKind | null;
  onToggleDrawer: (drawer: DrawerKind) => void;
  entitiesCount: number;
  activeEntitiesCount: number;
  inboxCount: number;
  missionsCount: number;
  academyCount: number;
  staleGrimoiresCount: number;
  historyCount: number;
}

export const ActionBar: React.FC<ActionBarProps> = ({
  activeDrawer,
  onToggleDrawer,
  entitiesCount,
  activeEntitiesCount,
  inboxCount,
  missionsCount,
  academyCount,
  staleGrimoiresCount,
  historyCount
}) => {
  const items: Array<{ id: DrawerKind; label: string; count?: number; warn?: boolean; ok?: boolean }> = [
    { id: 'entities', label: 'Entidades', count: activeEntitiesCount > 0 ? activeEntitiesCount : entitiesCount, ok: activeEntitiesCount > 0 },
    { id: 'foundation', label: 'Fundação' },
    { id: 'inbox', label: 'Corresp.', count: inboxCount, warn: inboxCount > 0 },
    { id: 'missions', label: 'Missões', count: missionsCount },
    { id: 'grimoires', label: 'Grimórios', count: staleGrimoiresCount, warn: staleGrimoiresCount > 0 },
    { id: 'global-guild', label: 'Grande Biblioteca' },
    { id: 'scriptorium', label: 'Scriptorium' },
    { id: 'academy', label: 'Academia', count: academyCount },
    { id: 'guardians', label: 'Guardiões' },
    { id: 'chronicle', label: 'Crônica', count: historyCount },
    { id: 'diagnostics', label: 'Diagnóstico' }
  ];

  return (
    <nav className="action-bar" aria-label="Inventário Arcano de Ferramentas">
      {items.map(item => (
        <button
          key={item.id}
          type="button"
          className="action-slot"
          aria-expanded={activeDrawer === item.id}
          onClick={() => onToggleDrawer(item.id)}
        >
          <span>{item.label}</span>
          {item.count !== undefined && (
            <span className={`count-chip ${item.warn ? 'warn' : item.ok ? 'ok' : ''}`}>{item.count}</span>
          )}
        </button>
      ))}
    </nav>
  );
};
