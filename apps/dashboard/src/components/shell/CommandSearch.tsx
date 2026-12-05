import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CheckerDefinition, KnowledgeEntry, QuestionProjection, RunProjection } from '../../types';
import { TILE_SIZE, type AgentAvatar, type WorldLayout } from '../../world/model';

export interface SearchResultItem {
  id: string;
  kind: 'Mago' | 'Sala' | 'Missão' | 'Grimório' | 'Carta' | 'Guardião' | 'Incidente';
  title: string;
  subtitle: string;
  roomId?: string;
  worldX?: number;
  worldY?: number;
  agentId?: string;
  openDrawer?: 'inbox' | 'missions' | 'grimoires' | 'guardians';
}

interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
  layout: WorldLayout;
  avatars: AgentAvatar[];
  runs: RunProjection[];
  knowledge: KnowledgeEntry[];
  questions: QuestionProjection[];
  checkers: CheckerDefinition[];
  incidents: Array<Record<string, unknown>>;
  onSelectResult: (item: SearchResultItem) => void;
}

export const CommandSearch: React.FC<CommandSearchProps> = ({
  open,
  onClose,
  layout,
  avatars,
  runs,
  knowledge,
  questions,
  checkers,
  incidents,
  onSelectResult
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all: SearchResultItem[] = [];

    for (const av of avatars) {
      all.push({
        id: `av:${av.agentId}`,
        kind: 'Mago',
        title: av.title,
        subtitle: `${av.role} · ${av.stateLabel}`,
        roomId: av.homeRoomId,
        worldX: av.x * TILE_SIZE + 8,
        worldY: av.y * TILE_SIZE + 8,
        agentId: av.agentId
      });
    }
    for (const rm of layout.rooms) {
      all.push({
        id: `rm:${rm.roomId}`,
        kind: 'Sala',
        title: rm.title,
        subtitle: `${rm.subtitle} · forma ${rm.shapeKind}`,
        roomId: rm.roomId,
        worldX: (rm.x + rm.width / 2) * TILE_SIZE,
        worldY: (rm.y + rm.height / 2) * TILE_SIZE
      });
    }
    for (const r of runs) {
      const av = avatars.find(a => a.agentId === r.agent);
      all.push({
        id: `run:${r.id}`,
        kind: 'Missão',
        title: r.plan?.title ?? r.id,
        subtitle: `${r.state} · agente ${r.agent}`,
        worldX: av ? av.x * TILE_SIZE + 8 : undefined,
        worldY: av ? av.y * TILE_SIZE + 8 : undefined,
        agentId: av?.agentId,
        openDrawer: 'missions'
      });
    }
    for (const k of knowledge) {
      all.push({
        id: `kn:${k.id}`,
        kind: 'Grimório',
        title: k.title,
        subtitle: `${k.path} · ${k.needsReview ? 'revisão recomendada' : 'atualizado'}`,
        openDrawer: 'grimoires'
      });
    }
    for (const qs of questions) {
      all.push({
        id: `qs:${qs.questionId}`,
        kind: 'Carta',
        title: qs.context ?? qs.questionId,
        subtitle: `Estado: ${qs.state} · run ${qs.runId}`,
        openDrawer: 'inbox'
      });
    }
    for (const ch of checkers) {
      all.push({
        id: `chk:${ch.checkerId}`,
        kind: 'Guardião',
        title: ch.checkerId,
        subtitle: ch.description,
        openDrawer: 'guardians'
      });
    }
    for (const inc of incidents) {
      all.push({
        id: `inc:${String(inc.id ?? Math.random())}`,
        kind: 'Incidente',
        title: String(inc.title ?? inc.id ?? 'Incidente'),
        subtitle: String(inc.status ?? 'aberto'),
        openDrawer: 'grimoires'
      });
    }

    return all
      .filter(item => !q || item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q) || item.kind.toLowerCase().includes(q))
      .slice(0, 30);
  }, [query, avatars, layout.rooms, runs, knowledge, questions, checkers, incidents]);

  if (!open) return null;

  return (
    <div className="search-modal-backdrop" role="dialog" aria-modal="true" aria-label="Busca global na Biblioteca" onClick={onClose}>
      <div className="search-modal" onClick={e => e.stopPropagation()}>
        <input
          ref={inputRef}
          type="search"
          aria-label="Buscar mago, sala, missão, grimório, carta ou guardião"
          placeholder="Buscar mago, sala, missão, grimório, carta ou guardião..."
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        <div className="search-results" role="listbox" aria-label="Resultados da busca">
          {!results.length && (
            <div className="entry"><p className="meta">Nenhum resultado encontrado para "{query}".</p></div>
          )}
          {results.map(item => (
            <button
              key={item.id}
              type="button"
              className="search-item"
              onClick={() => {
                onSelectResult(item);
                onClose();
              }}
            >
              <div>
                <strong>{item.title}</strong>
                <div className="meta">{item.subtitle}</div>
              </div>
              <span className="badge">{item.kind}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
