import React, { useMemo, useState } from 'react';
import type { CatalogAgent, CheckerDefinition, EntityEvidenceProjection } from '../types';
import {
  TILE_SIZE,
  type AgentAvatar,
  type DecorInstance,
  type HitTarget,
  type RoomInstance,
  type StationInstance,
  type WorldLayout
} from '../world/model';
import type { DrawerKind } from './shell/ActionBar';
import { SpriteIcon } from './world/SpriteIcon';
import { activeHighlightColor } from '../world/animation';

interface EntitiesPanelProps {
  layout: WorldLayout;
  avatars: AgentAvatar[];
  catalog: CatalogAgent[];
  checkers: CheckerDefinition[];
  entityEvidence:EntityEvidenceProjection[];
  onInspectTarget: (target: HitTarget, zoom?: number) => void;
  onOpenDrawer: (drawer: DrawerKind) => void;
}

type EntityGroupKey = 'catalog' | 'all' | 'mages' | 'rooms' | 'stations' | 'artifacts' | 'guardians';
type ActivityFilter = 'all' | 'active' | 'inactive';
type ViewMode = 'grid' | 'list';

function formatDecorName(decor: DecorInstance): string {
  const s = (decor.label ?? decor.sprite).toLowerCase();
  if (s.includes('bookshelf')) return 'Estante do Acervo';
  if (s.includes('mail') || s.includes('notice')) return 'Correio / Mural Arcano';
  if (s.includes('memorial')) return 'Plinto Memorial';
  if (s.includes('fountain')) return 'Fonte do Claustro';
  if (s.includes('hearth') || s.includes('fireplace')) return 'Lareira Arcana';
  if (s.includes('table') || s.includes('desk')) return 'Mesa da Biblioteca';
  if (decor.label && !decor.label.includes('.')) return decor.label;
  const last = decor.sprite.split('.').pop() ?? decor.sprite;
  return last.charAt(0).toUpperCase() + last.slice(1).replace(/[_-]/g, ' ');
}

function isMageActive(av: AgentAvatar): boolean {
  return Boolean(av.activeRun && ['working', 'blocked', 'failed'].includes(av.activeRun.state));
}

function isStationActive(st: StationInstance): boolean {
  return Boolean(st.activeRun && ['working', 'blocked', 'failed'].includes(st.activeRun.state));
}

function mageStatusBadge(av: AgentAvatar): { label: string; tone: 'ok' | 'warn' | 'err' | 'review' | 'unknown' | '' } {
  if (av.isStaleUnknown) return { label: 'Desconhecido', tone: 'unknown' };
  if (!isMageActive(av)) return { label: 'Inativo', tone: '' };
  if (av.activeRun?.state === 'failed' || av.visualState === 'error') return { label: 'Erro', tone: 'err' };
  if (av.activeRun?.state === 'blocked' || av.visualState === 'waiting') return { label: 'Aguardando', tone: 'warn' };
  if (av.visualState === 'reviewing') return { label: 'Revisando', tone: 'review' };
  return { label: 'Ativo', tone: 'ok' };
}

export const EntitiesPanel: React.FC<EntitiesPanelProps> = ({
  layout,
  avatars,
  catalog,
  checkers,
  entityEvidence,
  onInspectTarget,
  onOpenDrawer
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [groupFilter, setGroupFilter] = useState<EntityGroupKey>('catalog');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [query, setQuery] = useState('');

  const roomTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of layout.rooms) map.set(r.roomId, r.title);
    return map;
  }, [layout.rooms]);

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogAgent>();
    for (const c of catalog) map.set(c.id, c);
    return map;
  }, [catalog]);

  const artifacts = useMemo(
    () => layout.decor.filter(d => d.layer !== 'carpet'),
    [layout.decor]
  );

  const activeRoomIds = useMemo(() => {
    const set = new Set<string>();
    for (const av of avatars) {
      if (isMageActive(av)) set.add(av.homeRoomId);
    }
    for (const st of layout.stations) {
      if (isStationActive(st)) set.add(st.roomId);
    }
    return set;
  }, [avatars, layout.stations]);

  const totals = useMemo(() => {
    const activeMages = avatars.filter(isMageActive).length;
    const activeRooms = layout.rooms.filter(r => activeRoomIds.has(r.roomId)).length;
    const activeStations = layout.stations.filter(isStationActive).length;
    const totalAll = avatars.length + layout.rooms.length + layout.stations.length + artifacts.length + checkers.length;
    const totalActive = activeMages + activeRooms + activeStations;
    return {
      activeMages,
      activeRooms,
      activeStations,
      totalAll,
      totalActive,
      totalInactive: Math.max(0, totalAll - totalActive)
    };
  }, [avatars, layout.rooms, layout.stations, artifacts.length, checkers.length, activeRoomIds]);

  const q = query.trim().toLowerCase();

  const matchesQuery = (...fields: Array<string | undefined | null>): boolean => {
    if (!q) return true;
    return fields.some(f => Boolean(f && f.toLowerCase().includes(q)));
  };

  const matchesActivity = (active: boolean): boolean => {
    if (activityFilter === 'active') return active;
    if (activityFilter === 'inactive') return !active;
    return true;
  };

  const filteredMages = useMemo(
    () =>
      avatars.filter(av => {
        const active = isMageActive(av);
        if (!matchesActivity(active)) return false;
        const cat = catalogById.get(av.agentId);
        return matchesQuery(av.title, av.agentId, av.role, av.family, av.stateLabel, roomTitleById.get(av.homeRoomId), cat?.description);
      }),
    [avatars, activityFilter, q, catalogById, roomTitleById]
  );

  const filteredRooms = useMemo(
    () =>
      layout.rooms.filter(rm => {
        const active = activeRoomIds.has(rm.roomId);
        if (!matchesActivity(active)) return false;
        return matchesQuery(rm.title, rm.subtitle, rm.sectorId, rm.roomId, rm.shapeKind);
      }),
    [layout.rooms, activeRoomIds, activityFilter, q]
  );

  const filteredStations = useMemo(
    () =>
      layout.stations.filter(st => {
        const active = isStationActive(st);
        if (!matchesActivity(active)) return false;
        return matchesQuery(st.title, st.stationId, st.sectorId, st.agentId, roomTitleById.get(st.roomId), st.activeRun?.plan?.title);
      }),
    [layout.stations, activityFilter, q, roomTitleById]
  );

  const filteredArtifacts = useMemo(
    () =>
      artifacts.filter(d => {
        if (!matchesActivity(false)) return false;
        return matchesQuery(formatDecorName(d), d.sprite, d.layer, roomTitleById.get(d.roomId), d.roomId);
      }),
    [artifacts, activityFilter, q, roomTitleById]
  );

  const filteredGuardians = useMemo(
    () =>
      checkers.filter(c => {
        if (!matchesActivity(false)) return false;
        return matchesQuery(c.checkerId, c.category, c.description);
      }),
    [checkers, activityFilter, q]
  );

  const filteredCatalog=catalog.filter(c=>matchesQuery(c.title,c.id,c.role,c.description,c.entityKind)&&matchesActivity(avatars.some(a=>a.agentId===c.id&&isMageActive(a))));
  const showGroup = (key: Exclude<EntityGroupKey, 'all'|'catalog'>) => groupFilter === 'all' || groupFilter === key;

  const selectMage = (av: AgentAvatar) => {
    onInspectTarget(
      {
        kind: 'mage',
        id: `mage:${av.agentId}`,
        label: av.title,
        roomId: av.homeRoomId,
        worldX: av.x * TILE_SIZE + 8,
        worldY: av.y * TILE_SIZE + 8,
        width: 16,
        height: 24,
        agentId: av.agentId,
        stationId: av.stationId ?? undefined
      },
      2.1
    );
  };

  const selectRoom = (rm: RoomInstance) => {
    onInspectTarget(
      {
        kind: 'room',
        id: `room:${rm.roomId}`,
        label: rm.title,
        roomId: rm.roomId,
        worldX: (rm.x + rm.width / 2) * TILE_SIZE,
        worldY: (rm.y + rm.height / 2) * TILE_SIZE,
        width: rm.width * TILE_SIZE,
        height: rm.height * TILE_SIZE
      },
      1.4
    );
  };

  const selectStation = (st: StationInstance) => {
    onInspectTarget(
      {
        kind: 'station',
        id: `station:${st.stationId}`,
        label: st.title,
        roomId: st.roomId,
        worldX: st.x * TILE_SIZE + 8,
        worldY: st.y * TILE_SIZE + 8,
        width: st.width * TILE_SIZE,
        height: st.height * TILE_SIZE,
        stationId: st.stationId,
        agentId: st.agentId ?? undefined
      },
      2.1
    );
  };

  const selectArtifact = (d: DecorInstance) => {
    onInspectTarget(
      {
        kind: 'decor',
        id: `decor:${d.decorId}`,
        label: d.label ?? d.sprite,
        roomId: d.roomId,
        worldX: d.x * TILE_SIZE + 8,
        worldY: d.y * TILE_SIZE + 8,
        width: 16,
        height: 16,
        decorId: d.decorId
      },
      2.1
    );
  };

  const visibleCount = groupFilter==='catalog'?filteredCatalog.length:
    (showGroup('mages') ? filteredMages.length : 0) +
    (showGroup('rooms') ? filteredRooms.length : 0) +
    (showGroup('stations') ? filteredStations.length : 0) +
    (showGroup('artifacts') ? filteredArtifacts.length : 0) +
    (showGroup('guardians') ? filteredGuardians.length : 0);

  return (
    <div className="entities-panel">
      <div className="foundation-metrics" aria-label="Composição da biblioteca">{[['Definições no catálogo',catalog.length],['Magos representados',avatars.length],['Host confirmado',catalog.filter(c=>entityEvidence.some(e=>e.entityId===c.id&&e.hostDiscovered.confirmed)).length],['Execuções em trabalho',avatars.filter(a=>!a.isAmbientDecorative&&!a.isStaleUnknown&&a.activeRun?.state==='working').length],['Verificadores',checkers.length],['Artefatos de cenário',artifacts.length]].map(([label,value])=><div key={label}><b>{value}</b><span>{label}</span></div>)}</div>
      <p className="meta">A contagem do catálogo não equivale à de magos, objetos ou execuções. Confirmações refletem evidência registrada, não um novo teste do host.</p>
      {/* KPI Summary Strip */}
      <div className="entities-kpi-row" role="group" aria-label="Filtrar por estado de atividade">
        <button
          type="button"
          className={`entities-kpi ${activityFilter === 'all' ? 'selected' : ''}`}
          aria-pressed={activityFilter === 'all'}
          onClick={() => setActivityFilter('all')}
        >
          <span className="entities-kpi-val">{totals.totalAll}</span>
          <span className="entities-kpi-label">Itens do mapa e verificadores</span>
        </button>
        <button
          type="button"
          className={`entities-kpi kpi-active ${activityFilter === 'active' ? 'selected' : ''}`}
          aria-pressed={activityFilter === 'active'}
          onClick={() => setActivityFilter('active')}
        >
          <span className="entities-kpi-val">
            <span className="entity-dot active" aria-hidden="true" />
            {totals.totalActive}
          </span>
          <span className="entities-kpi-label">Com atividade observada</span>
        </button>
        <button
          type="button"
          className={`entities-kpi kpi-inactive ${activityFilter === 'inactive' ? 'selected' : ''}`}
          aria-pressed={activityFilter === 'inactive'}
          onClick={() => setActivityFilter('inactive')}
        >
          <span className="entities-kpi-val">
            <span className="entity-dot inactive" aria-hidden="true" />
            {totals.totalInactive}
          </span>
          <span className="entities-kpi-label">Sem atividade observada</span>
        </button>
      </div>

      {/* Search & View Toggle */}
      <div className="entities-toolbar">
        <input
          type="search"
          className="entities-search"
          aria-label="Filtrar entidades"
          placeholder="Filtrar mago, ala, estação, artefato..."
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        <div className="entities-view-toggle" role="group" aria-label="Modo de visualização">
          <button
            type="button"
            className="pill-btn"
            aria-pressed={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
            title="Visualização em grade"
          >
            ⊞ Grade
          </button>
          <button
            type="button"
            className="pill-btn"
            aria-pressed={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            title="Visualização em lista"
          >
            ☰ Lista
          </button>
        </div>
      </div>

      {/* Type Filter Chips */}
      <div className="entities-type-tabs" role="tablist" aria-label="Filtrar por tipo de entidade">
        {(
          [
            { id: 'catalog', label: 'Catálogo', count: catalog.length },
            { id: 'all', label: 'Mapa e verificadores', count: totals.totalAll },
            { id: 'mages', label: 'Magos', count: avatars.length },
            { id: 'rooms', label: 'Alas', count: layout.rooms.length },
            { id: 'stations', label: 'Estações', count: layout.stations.length },
            { id: 'artifacts', label: 'Artefatos', count: artifacts.length },
            { id: 'guardians', label: 'Guardiões', count: checkers.length }
          ] as Array<{ id: EntityGroupKey; label: string; count: number }>
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            className="pill-btn"
            aria-selected={groupFilter === tab.id}
            aria-pressed={groupFilter === tab.id}
            onClick={() => setGroupFilter(tab.id)}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      {visibleCount === 0 && (
        <div className="entry">
          <p className="meta">Nenhuma entidade corresponde aos filtros atuais.</p>
        </div>
      )}

      {groupFilter==='catalog'&&<section className="entities-section" aria-label="Catálogo de definições">
        <div className="entities-collection grid">{filteredCatalog.map(c=>{
          const e=entityEvidence.find(e=>e.entityId===c.id),mage=avatars.find(a=>a.agentId===c.id);
          const isSkillOnly=c.entityKind==='skill_only'||c.definition?.artifactKind==='skill_only'||c.executionMode==='skill_reference_only';
          const kindBadge=isSkillOnly?'Skill de referência':c.executableMage===true?'Mago executável':(c.entityKind??'Definição');
          const discoveryLabel=e?.hostDiscovered?.confirmed?'descoberta confirmada no host':e?.materialized?'somente arquivo materializado (não descoberto)':'não testado no host';
          return <article key={c.id} className="entity-card catalog-entry"><div className="entry-head"><strong>{c.title||c.id}</strong><span className="badge">{kindBadge}</span></div><p className="meta">{c.role} · {c.lifecycleKind==='temporary'?'temporário':'permanente'} · {c.executionMode??'modo não informado'}</p><p>{c.description??'Descrição não registrada.'}</p><p className="meta">Instalação: {e?.materialized?'registrada':'sem recibo confirmado'} · Descoberta: {discoveryLabel}</p><p className="meta">Instâncias/execuções: {e?.usedInMission?.count??0} · validações independentes: {e?.independentlyValidated?.count??0}</p><details><summary>Identidade e escopo</summary><code>{c.id}</code><p>{c.paths?.join(', ')||'Escopo não declarado'}</p></details>{mage&&<button type="button" onClick={()=>selectMage(mage)}>Localizar mago</button>}</article>;
        })}</div>
      </section>}
      {/* 1. Magos */}
      {showGroup('mages') && filteredMages.length > 0 && (
        <section className="entities-section" aria-label="Magos">
          <div className="entities-section-head">
            <h3>Magos ({filteredMages.length})</h3>
            <span className="badge ok">{totals.activeMages} ativo(s)</span>
          </div>
          <div className={`entities-collection ${viewMode}`}>
            {filteredMages.map(av => {
              const active = isMageActive(av);
              const badge = mageStatusBadge(av);
              const outline = active
                ? activeHighlightColor(av.visualState === 'idle' ? 'writing' : av.visualState, av.family)
                : null;
              return (
                <button
                  key={av.agentId}
                  type="button"
                  className={`entity-card has-sprite ${active ? 'is-active' : 'is-inactive'}`}
                  onClick={() => selectMage(av)}
                >
                  <div className="entity-card-row">
                    <div className="entity-sprite-box">
                      <SpriteIcon
                        spriteId={`mage.${av.family}.${av.variant}.idle.01`}
                        fallbackSpriteId={`mage.${av.family}.v1.idle.01`}
                        size={36}
                        outlineColor={outline}
                      />
                    </div>
                    <div className="entity-card-body">
                      <div className="entity-card-top">
                        <span className="entity-card-title">
                          <span className={`entity-dot ${active ? 'active' : 'inactive'}`} aria-hidden="true" />
                          <strong>{av.title}</strong>
                        </span>
                        <span className={`badge ${badge.tone}`}>{badge.label}</span>
                      </div>
                      <div className="meta">
                        {av.role} · {roomTitleById.get(av.homeRoomId) ?? av.homeRoomId}
                      </div>
                      {av.activeRun ? (
                        <div className="entity-card-sub">
                          {av.activeRun.plan?.title ?? av.activeRun.id} ({av.activeRun.progress.percent ?? 0}%)
                        </div>
                      ) : (
                        <div className="meta">{av.stateLabel}</div>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Alas / Salas */}
      {showGroup('rooms') && filteredRooms.length > 0 && (
        <section className="entities-section" aria-label="Alas da Biblioteca">
          <div className="entities-section-head">
            <h3>Alas ({filteredRooms.length})</h3>
            <span className="badge ok">{totals.activeRooms} com atividade</span>
          </div>
          <div className={`entities-collection ${viewMode}`}>
            {filteredRooms.map(rm => {
              const active = activeRoomIds.has(rm.roomId);
              const occCount = avatars.filter(a => a.homeRoomId === rm.roomId).length;
              const stCount = layout.stations.filter(s => s.roomId === rm.roomId).length;
              return (
                <button
                  key={rm.roomId}
                  type="button"
                  className={`entity-card ${active ? 'is-active' : 'is-inactive'}`}
                  onClick={() => selectRoom(rm)}
                >
                  <div className="entity-card-top">
                    <span className="entity-card-title">
                      <span className={`entity-dot ${active ? 'active' : 'inactive'}`} aria-hidden="true" />
                      <strong>{rm.title}</strong>
                    </span>
                    <span className={`badge ${active ? 'ok' : ''}`}>{active ? 'Ativa' : 'Ociosa'}</span>
                  </div>
                  <div className="meta">{rm.subtitle}</div>
                  <div className="meta">
                    {occCount} mago(s) · {stCount} estação(ões)
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Estações */}
      {showGroup('stations') && filteredStations.length > 0 && (
        <section className="entities-section" aria-label="Estações de Trabalho">
          <div className="entities-section-head">
            <h3>Estações ({filteredStations.length})</h3>
            <span className="badge ok">{totals.activeStations} em uso</span>
          </div>
          <div className={`entities-collection ${viewMode}`}>
            {filteredStations.map(st => {
              const active = isStationActive(st);
              const statusLabel = st.retiredMemorial ? 'Memorial' : active ? 'Ativa' : st.occupied ? 'Alocada' : 'Livre';
              const tone = active ? 'ok' : st.retiredMemorial ? 'review' : '';
              const outline = active
                ? (activeHighlightColor(
                    st.activeRun?.state === 'blocked' ? 'waiting' : st.activeRun?.state === 'failed' ? 'error' : 'writing',
                    st.role
                  ) ?? '#55a66d')
                : null;
              return (
                <button
                  key={st.stationId}
                  type="button"
                  className={`entity-card has-sprite ${active ? 'is-active' : 'is-inactive'}`}
                  onClick={() => selectStation(st)}
                >
                  <div className="entity-card-row">
                    <div className="entity-sprite-box">
                      <SpriteIcon spriteId={st.deskSprite} size={34} outlineColor={outline} />
                    </div>
                    <div className="entity-card-body">
                      <div className="entity-card-top">
                        <span className="entity-card-title">
                          <span className={`entity-dot ${active ? 'active' : 'inactive'}`} aria-hidden="true" />
                          <strong>{st.title}</strong>
                        </span>
                        <span className={`badge ${tone}`}>{statusLabel}</span>
                      </div>
                      <div className="meta">{roomTitleById.get(st.roomId) ?? st.roomId}</div>
                      {st.activeRun && (
                        <div className="entity-card-sub">
                          {st.activeRun.plan?.title ?? st.activeRun.id}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Artefatos */}
      {showGroup('artifacts') && filteredArtifacts.length > 0 && (
        <section className="entities-section" aria-label="Artefatos">
          <div className="entities-section-head">
            <h3>Artefatos ({filteredArtifacts.length})</h3>
            <span className="badge">Cenário</span>
          </div>
          <div className={`entities-collection ${viewMode}`}>
            {filteredArtifacts.map(d => (
              <button
                key={d.decorId}
                type="button"
                className="entity-card has-sprite is-inactive"
                onClick={() => selectArtifact(d)}
              >
                <div className="entity-card-row">
                  <div className="entity-sprite-box">
                    <SpriteIcon spriteId={d.sprite} size={34} />
                  </div>
                  <div className="entity-card-body">
                    <div className="entity-card-top">
                      <span className="entity-card-title">
                        <span className="entity-dot inactive" aria-hidden="true" />
                        <strong>{formatDecorName(d)}</strong>
                      </span>
                      <span className="badge">{d.layer}</span>
                    </div>
                    <div className="meta">
                      {roomTitleById.get(d.roomId) ?? d.roomId} · ({d.x}, {d.y})
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 5. Guardiões */}
      {showGroup('guardians') && filteredGuardians.length > 0 && (
        <section className="entities-section" aria-label="Guardiões">
          <div className="entities-section-head">
            <h3>Guardiões ({filteredGuardians.length})</h3>
            <span className="badge">Somente leitura</span>
          </div>
          <div className={`entities-collection ${viewMode}`}>
            {filteredGuardians.map(chk => (
              <button
                key={chk.checkerId}
                type="button"
                className="entity-card has-sprite is-inactive"
                onClick={() => onOpenDrawer('guardians')}
              >
                <div className="entity-card-row">
                  <div className="entity-sprite-box">
                    <SpriteIcon spriteId="fx.seal.approved" size={32} />
                  </div>
                  <div className="entity-card-body">
                    <div className="entity-card-top">
                      <span className="entity-card-title">
                        <span className="entity-dot inactive" aria-hidden="true" />
                        <strong>{chk.checkerId}</strong>
                      </span>
                      <span className="badge">{chk.category}</span>
                    </div>
                    <div className="meta">{chk.description}</div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
