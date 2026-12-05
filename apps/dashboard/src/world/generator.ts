import type { CatalogAgent, RoomId, SnapshotState } from '../types.ts';
import type {
  CardinalDir,
  DecorInstance,
  ExpansionDemand,
  ExpansionPatch,
  MaskShapeKind,
  Portal,
  RestSlot,
  RoomFamily,
  RoomInstance,
  RoomPort,
  RoomTemplate,
  StationInstance,
  TileCoord,
  WorldLayout,
  WorldTile
} from './model.ts';
import { deriveSubSeed, hashSeed, mulberry32 } from './rng.ts';
import { getTemplatesForFamily, ROOM_TEMPLATES } from './templates.ts';

const AFFINITY: Record<RoomFamily, RoomFamily[]> = {
  council: ['reporter', 'correspondence', 'workshops', 'academy', 'gallery', 'lounge'],
  workshops: ['guardians', 'lounge', 'courtyard', 'gallery', 'council'],
  academy: ['guardians', 'council', 'correspondence', 'lounge'],
  archive: ['scribes', 'courtyard', 'gallery', 'council'],
  guardians: ['workshops', 'academy', 'council'],
  scribes: ['archive', 'reporter', 'courtyard'],
  reporter: ['council', 'scribes', 'correspondence'],
  correspondence: ['council', 'academy', 'reporter'],
  lounge: ['workshops', 'courtyard', 'refectory', 'council'],
  refectory: ['lounge', 'courtyard', 'workshops'],
  courtyard: ['archive', 'scribes', 'lounge', 'workshops', 'gallery'],
  gallery: ['council', 'workshops', 'archive', 'courtyard', 'lounge']
};

export function roleToSector(role: string): RoomId {
  switch (role) {
    case 'coordinator':
    case 'discipline':
      return 'council';
    case 'builder':
    case 'specialist':
      return 'workshops';
    case 'checker':
      return 'guardians';
    case 'walkthrough':
    case 'gdd':
      return 'scribes';
    case 'reporter':
      return 'reporter';
    default:
      return 'workshops';
  }
}

function oppositeDir(dir: CardinalDir): CardinalDir {
  if (dir === 'n') return 's';
  if (dir === 's') return 'n';
  if (dir === 'e') return 'w';
  return 'e';
}

function dirDelta(dir: CardinalDir): { dx: number; dy: number } {
  if (dir === 'n') return { dx: 0, dy: -1 };
  if (dir === 's') return { dx: 0, dy: 1 };
  if (dir === 'e') return { dx: 1, dy: 0 };
  return { dx: -1, dy: 0 };
}

function rotateCoord(dx: number, dy: number, w: number, h: number, rot: 0 | 90 | 180 | 270) {
  if (rot === 0) return { dx, dy };
  if (rot === 90) return { dx: h - 1 - dy, dy: dx };
  if (rot === 180) return { dx: w - 1 - dx, dy: h - 1 - dy };
  return { dx: dy, dy: w - 1 - dx };
}

function rotateDir(dir: CardinalDir, rot: 0 | 90 | 180 | 270): CardinalDir {
  const order: CardinalDir[] = ['n', 'e', 's', 'w'];
  const idx = order.indexOf(dir);
  return order[(idx + rot / 90) % 4];
}

function portFootprint(port: RoomPort, roomX: number, roomY: number): TileCoord[] {
  const bx = roomX + port.dx;
  const by = roomY + port.dy;
  if (port.dir === 'n' || port.dir === 's') {
    return [{ x: bx, y: by }, { x: bx + 1, y: by }];
  }
  return [{ x: bx, y: by }, { x: bx, y: by + 1 }];
}

function instantiateRoom(
  tpl: RoomTemplate,
  roomId: string,
  x: number,
  y: number,
  rotation: 0 | 90 | 180 | 270,
  revisionAdded: number,
  expansionCause: string,
  seed: number,
  suffixIdx: number
): {
  room: RoomInstance;
  stations: StationInstance[];
  restSlots: RestSlot[];
  decor: DecorInstance[];
} {
  const rotW = rotation === 90 || rotation === 270 ? tpl.height : tpl.width;
  const rotH = rotation === 90 || rotation === 270 ? tpl.width : tpl.height;
  const cells = tpl.cells.map(c => {
    const r = rotateCoord(c.dx, c.dy, tpl.width, tpl.height, rotation);
    return { x: x + r.dx, y: y + r.dy };
  });
  const voidCells = (tpl.voidCells ?? []).map(c => {
    const r = rotateCoord(c.dx, c.dy, tpl.width, tpl.height, rotation);
    return { x: x + r.dx, y: y + r.dy };
  });
  const ports: RoomPort[] = tpl.ports.map((p, idx) => {
    const r = rotateCoord(p.dx, p.dy, tpl.width, tpl.height, rotation);
    const rDir = rotateDir(p.dir, rotation);
    return {
      portId: `${roomId}:p${idx}`,
      dx: r.dx,
      dy: r.dy,
      dir: rDir,
      width: p.width,
      used: false
    };
  });

  const roomRng = mulberry32(deriveSubSeed(seed, roomId, 1, 'furnish'));
  const lightSources: RoomInstance['lightSources'] = [];
  const decor: DecorInstance[] = [];

  if (tpl.accentCarpet) {
    const cx = x + Math.floor(rotW / 2);
    const cy = y + Math.floor(rotH / 2);
    decor.push({
      decorId: `${roomId}:carpet`,
      roomId,
      x: cx,
      y: cy,
      sprite: tpl.accentCarpet,
      layer: 'carpet',
      collision: false
    });
  }

  tpl.decorAnchors.forEach((d, idx) => {
    const r = rotateCoord(d.dx, d.dy, tpl.width, tpl.height, rotation);
    if (!d.required && roomRng() < 0.25) return;
    const wx = x + r.dx;
    const wy = y + r.dy;
    decor.push({
      decorId: `${roomId}:decor:${idx}`,
      roomId,
      x: wx,
      y: wy,
      sprite: d.sprite,
      layer: d.sprite.includes('bookshelf') || d.sprite.includes('hearth') || d.sprite.includes('pillar') || d.sprite.includes('tree') ? 'tall' : 'props',
      collision: d.sprite.includes('bookshelf') || d.sprite.includes('pillar') || d.sprite.includes('fountain') || d.sprite.includes('tree')
    });
    if (d.light) {
      lightSources.push({ x: wx * 16 + 8, y: wy * 16 + 8, radius: 72, color: 'rgba(255, 198, 108, 0.24)' });
    }
  });

  const stations: StationInstance[] = tpl.stationAnchors.map((st, idx) => {
    const r = rotateCoord(st.dx, st.dy, tpl.width, tpl.height, rotation);
    return {
      stationId: `${roomId}:st:${idx}`,
      roomId,
      sectorId: tpl.family,
      agentId: null,
      title: `Estação ${idx + 1}`,
      role: 'specialist',
      x: x + r.dx,
      y: y + r.dy,
      width: 1,
      height: 1,
      deskSprite: st.deskSprite,
      occupied: false
    };
  });

  const restSlots: RestSlot[] = tpl.restAnchors.map((rs, idx) => {
    const r = rotateCoord(rs.dx, rs.dy, tpl.width, tpl.height, rotation);
    return {
      slotId: `${roomId}:rest:${idx}`,
      roomId,
      x: x + r.dx,
      y: y + r.dy,
      slotKind: rs.slotKind,
      sprite: rs.sprite,
      reservedByAgentId: null
    };
  });

  const title = suffixIdx > 1 ? `${tpl.titlePrefix} · Ala ${suffixIdx}` : tpl.titlePrefix;
  return {
    room: {
      roomId,
      sectorId: tpl.family,
      templateId: tpl.templateId,
      shapeKind: tpl.shapeKind,
      title,
      subtitle: tpl.subtitle,
      x,
      y,
      width: rotW,
      height: rotH,
      rotation,
      floorSprite: tpl.floorSprite,
      cells,
      voidCells,
      ports,
      lightSources,
      revisionAdded,
      expansionCause
    },
    stations,
    restSlots,
    decor
  };
}

function computeDemands(catalog: CatalogAgent[], snapshot: SnapshotState): ExpansionDemand[] {
  const demands: ExpansionDemand[] = [
    { id: 'root:council', cause: 'root_council', sourceRef: 'council', capacity: 1, roomFamily: 'council' }
  ];

  const bySector = new Map<RoomFamily, CatalogAgent[]>();
  for (const a of catalog) {
    const sec = roleToSector(a.role);
    if (!bySector.has(sec)) bySector.set(sec, []);
    bySector.get(sec)!.push(a);
  }

  for (const [sec, agents] of bySector.entries()) {
    demands.push({
      id: `sector:${sec}:${agents.length}`,
      cause: 'catalog_specialty',
      sourceRef: sec,
      capacity: agents.length,
      roomFamily: sec
    });
  }

  const isCompactProject =
    catalog.length <= 3 &&
    snapshot.candidates.length === 0 &&
    snapshot.questions.length === 0 &&
    snapshot.runs.length <= 2;

  if (isCompactProject) {
    if (!bySector.has('archive')) {
      demands.push({
        id: 'core:archive',
        cause: 'grimoire_archive',
        sourceRef: 'archive',
        capacity: 1,
        roomFamily: 'archive'
      });
    }
    demands.push({
      id: 'rest:lounge:1',
      cause: 'rest_capacity',
      sourceRef: 'lounge',
      capacity: 4,
      roomFamily: 'lounge'
    });
    return demands;
  }

  // Medium and large guilds provision core Academy, Correspondence, Scribes, and Archive wings
  for (const coreSec of ['archive', 'academy', 'correspondence', 'scribes'] as RoomFamily[]) {
    if (!bySector.has(coreSec)) {
      demands.push({
        id: `core:${coreSec}`,
        cause: coreSec === 'archive' ? 'grimoire_archive' : 'catalog_specialty',
        sourceRef: coreSec,
        capacity: 1,
        roomFamily: coreSec
      });
    }
  }

  const restNeed = Math.max(4, Math.ceil(catalog.length * 0.45));
  demands.push({
    id: `rest:lounge:${Math.ceil(restNeed / 6)}`,
    cause: 'rest_capacity',
    sourceRef: 'lounge',
    capacity: Math.ceil(restNeed / 2),
    roomFamily: 'lounge'
  });

  if (catalog.length >= 6 || snapshot.candidates.length > 0 || snapshot.questions.length > 0) {
    demands.push({
      id: `social:courtyard:1`,
      cause: 'social_courtyard',
      sourceRef: 'courtyard',
      capacity: Math.max(2, Math.floor(restNeed / 3)),
      roomFamily: 'courtyard'
    });
  }

  if (catalog.length >= 12) {
    demands.push({
      id: `rest:refectory:${Math.ceil(catalog.length / 20)}`,
      cause: 'rest_capacity',
      sourceRef: 'refectory',
      capacity: Math.ceil(restNeed / 3),
      roomFamily: 'refectory'
    });
  }

  return demands;
}

function buildOccupancySets(rooms: RoomInstance[], portals: Portal[]) {
  const roomCells = new Set<string>();
  const paddedCells = new Set<string>();
  const corridorCells = new Set<string>();
  for (const rm of rooms) {
    for (const c of rm.cells) {
      roomCells.add(`${c.x},${c.y}`);
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          paddedCells.add(`${c.x + ox},${c.y + oy}`);
        }
      }
    }
  }
  for (const p of portals) {
    for (const c of p.corridorCells) corridorCells.add(`${c.x},${c.y}`);
  }
  return { roomCells, paddedCells, corridorCells };
}

function tryPlaceConnectedRoom(
  family: RoomFamily,
  existingRooms: RoomInstance[],
  existingPortals: Portal[],
  seed: number,
  revision: number,
  expansionCause: string,
  suffixIdx: number
): {
  room: RoomInstance;
  portal: Portal;
  stations: StationInstance[];
  restSlots: RestSlot[];
  decor: DecorInstance[];
} | null {
  const templates = getTemplatesForFamily(family);
  const candidatesPool = templates.length ? templates : ROOM_TEMPLATES;
  const usedShapes = new Set(existingRooms.map(r => r.shapeKind));
  const { roomCells, paddedCells, corridorCells } = buildOccupancySets(existingRooms, existingPortals);
  const rng = mulberry32(deriveSubSeed(seed, family, revision, suffixIdx));

  // Rank parent rooms by semantic affinity & open ports
  const preferredParents = AFFINITY[family] ?? ['council'];
  const parentCandidates = existingRooms
    .filter(r => r.ports.some(p => !p.used))
    .map(r => ({
      room: r,
      affinityScore: preferredParents.includes(r.sectorId) ? (10 - preferredParents.indexOf(r.sectorId)) : 1
    }))
    .sort((a, b) => b.affinityScore - a.affinityScore);

  type PlacementCandidate = {
    score: number;
    parentRoom: RoomInstance;
    parentPort: RoomPort;
    childPortIdx: number;
    corridor: TileCoord[];
    built: ReturnType<typeof instantiateRoom>;
  };

  let best: PlacementCandidate | null = null;

  const rotations: Array<0 | 90 | 180 | 270> = [0, 90, 180, 270];
  const corridorLens = [3, 4, 2, 5, 6, 8];

  for (const { room: parent, affinityScore } of parentCandidates) {
    const openPorts = parent.ports.filter(p => !p.used);
    for (const pPort of openPorts) {
      const wantDir = oppositeDir(pPort.dir);
      const step = dirDelta(pPort.dir);
      const pFeet = portFootprint(pPort, parent.x, parent.y);

      for (const tpl of candidatesPool) {
        const shapeBonus = !usedShapes.has(tpl.shapeKind) && tpl.shapeKind !== 'nave' ? 18 : tpl.shapeKind !== 'nave' ? 6 : 0;
        const sizeBonus = tpl.stationAnchors.length * 1.5;

        for (const rot of rotations) {
          const matchingPorts = tpl.ports
            .map((cp, idx) => ({ cp, idx, rDir: rotateDir(cp.dir, rot) }))
            .filter(x => x.rDir === wantDir);
          if (!matchingPorts.length) continue;

          for (const mp of matchingPorts) {
            const cRel = rotateCoord(mp.cp.dx, mp.cp.dy, tpl.width, tpl.height, rot);

            for (const cLen of corridorLens) {
              // Compute child origin so child port aligns across corridor of length cLen
              const targetPortX = parent.x + pPort.dx + step.dx * (cLen + 1);
              const targetPortY = parent.y + pPort.dy + step.dy * (cLen + 1);
              const childX = targetPortX - cRel.dx;
              const childY = targetPortY - cRel.dy;

              // Check collision of child cells against existing padded room cells & corridors
              let collides = false;
              const childKeys = new Set<string>();
              for (const cell of tpl.cells) {
                const rc = rotateCoord(cell.dx, cell.dy, tpl.width, tpl.height, rot);
                const wx = childX + rc.dx;
                const wy = childY + rc.dy;
                const k = `${wx},${wy}`;
                childKeys.add(k);
                if (paddedCells.has(k) || corridorCells.has(k)) {
                  collides = true;
                  break;
                }
              }
              if (collides) continue;

              // Build 2-tile-wide straight corridor between pFeet and child port
              const corr: TileCoord[] = [];
              let corrBad = false;
              for (let d = 1; d <= cLen; d++) {
                for (const pf of pFeet) {
                  const cx = pf.x + step.dx * d;
                  const cy = pf.y + step.dy * d;
                  const ck = `${cx},${cy}`;
                  if (roomCells.has(ck) || childKeys.has(ck)) {
                    corrBad = true;
                    break;
                  }
                  corr.push({ x: cx, y: cy });
                }
                if (corrBad) break;
              }
              if (corrBad) continue;

              const distOrigin = Math.hypot(childX, childY);
              const score = affinityScore * 5 + shapeBonus + sizeBonus - cLen * 1.8 - distOrigin * 0.15 + rng() * 0.5;
              if (!best || score > best.score) {
                const roomId = `${family}-${revision}-${suffixIdx}`;
                const built = instantiateRoom(tpl, roomId, childX, childY, rot, revision, expansionCause, seed, suffixIdx);
                best = {
                  score,
                  parentRoom: parent,
                  parentPort: pPort,
                  childPortIdx: mp.idx,
                  corridor: corr,
                  built
                };
              }
              break; // Shorter corridor is strictly preferred for the same port/rotation
            }
          }
        }
      }
    }
    const curBest = best as PlacementCandidate | null;
    if (curBest && curBest.score > 20) break;
  }

  const chosen = best as PlacementCandidate | null;
  if (!chosen) return null;

  chosen.parentPort.used = true;
  chosen.built.room.ports[chosen.childPortIdx].used = true;
  const portal: Portal = {
    portalId: `portal:${chosen.parentRoom.roomId}->${chosen.built.room.roomId}`,
    fromRoomId: chosen.parentRoom.roomId,
    toRoomId: chosen.built.room.roomId,
    cells: portFootprint(chosen.parentPort, chosen.parentRoom.x, chosen.parentRoom.y),
    corridorCells: chosen.corridor,
    dir: chosen.parentPort.dir,
    sprite: chosen.built.room.sectorId === 'council' || chosen.parentRoom.sectorId === 'council' ? 'door.arch.violet' : 'door.arch.stone'
  };

  return {
    room: chosen.built.room,
    portal,
    stations: chosen.built.stations,
    restSlots: chosen.built.restSlots,
    decor: chosen.built.decor
  };
}

function rasterizeTilesAndValidate(rooms: RoomInstance[], portals: Portal[], decor: DecorInstance[]) {
  const tiles: Record<string, WorldTile> = {};
  const collisionSet = new Set<string>();
  for (const d of decor) {
    if (d.collision) collisionSet.add(`${d.x},${d.y}`);
  }
  const voidSet = new Set<string>();
  for (const r of rooms) {
    for (const v of r.voidCells) voidSet.add(`${v.x},${v.y}`);
  }

  for (const r of rooms) {
    const kind = r.sectorId === 'courtyard' ? 'courtyard' : 'floor';
    for (const c of r.cells) {
      const k = `${c.x},${c.y}`;
      tiles[k] = {
        x: c.x,
        y: c.y,
        kind,
        roomId: r.roomId,
        floorSprite: r.floorSprite,
        wallMask: 0,
        walkable: !collisionSet.has(k) && !voidSet.has(k)
      };
    }
  }

  for (const p of portals) {
    for (const c of p.corridorCells) {
      const k = `${c.x},${c.y}`;
      tiles[k] = {
        x: c.x,
        y: c.y,
        kind: 'corridor',
        roomId: null,
        floorSprite: 'floor.stone.flagstone',
        wallMask: 0,
        walkable: true
      };
    }
  }

  // Generate 1-tile perimeter walls around all floor/corridor tiles
  const floorKeys = Object.keys(tiles);
  for (const k of floorKeys) {
    const t = tiles[k];
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (ox === 0 && oy === 0) continue;
        const wx = t.x + ox;
        const wy = t.y + oy;
        const wk = `${wx},${wy}`;
        if (!tiles[wk] && !voidSet.has(wk)) {
          tiles[wk] = {
            x: wx,
            y: wy,
            kind: 'wall',
            roomId: null,
            floorSprite: 'wall.stone.mask_00',
            wallMask: 0,
            walkable: false
          };
        }
      }
    }
  }

  // Compute 4-neighbor autotile wall bitmasks (1=N, 2=E, 4=S, 8=W)
  for (const t of Object.values(tiles)) {
    if (t.kind !== 'wall') continue;
    let mask = 0;
    if (tiles[`${t.x},${t.y - 1}`]?.kind === 'wall') mask |= 1;
    if (tiles[`${t.x + 1},${t.y}`]?.kind === 'wall') mask |= 2;
    if (tiles[`${t.x},${t.y + 1}`]?.kind === 'wall') mask |= 4;
    if (tiles[`${t.x - 1},${t.y}`]?.kind === 'wall') mask |= 8;
    t.wallMask = mask;
    t.floorSprite = `wall.stone.mask_${String(mask).padStart(2, '0')}`;
  }

  // BFS connectivity check from council room center
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const t of Object.values(tiles)) {
    if (t.x < minX) minX = t.x;
    if (t.y < minY) minY = t.y;
    if (t.x > maxX) maxX = t.x;
    if (t.y > maxY) maxY = t.y;
  }

  const visited = new Set<string>();
  const rootRoom = rooms[0];
  if (rootRoom) {
    const startTile = rootRoom.cells.find(c => tiles[`${c.x},${c.y}`]?.walkable);
    if (startTile) {
      const queue = [startTile];
      visited.add(`${startTile.x},${startTile.y}`);
      while (queue.length) {
        const cur = queue.shift()!;
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const nk = `${cur.x + dx},${cur.y + dy}`;
          if (visited.has(nk)) continue;
          const nt = tiles[nk];
          if (nt && nt.walkable) {
            visited.add(nk);
            queue.push({ x: cur.x + dx, y: cur.y + dy });
          }
        }
      }
    }
  }

  const allRoomsReachable = rooms.every(r => r.cells.some(c => visited.has(`${c.x},${c.y}`)));
  return {
    tiles,
    bounds: {
      minX: Number.isFinite(minX) ? minX : 0,
      minY: Number.isFinite(minY) ? minY : 0,
      maxX: Number.isFinite(maxX) ? maxX : 10,
      maxY: Number.isFinite(maxY) ? maxY : 10,
      width: Number.isFinite(maxX) ? (maxX - minX + 1) : 10,
      height: Number.isFinite(maxY) ? (maxY - minY + 1) : 10
    },
    connectivityOk: allRoomsReachable
  };
}

export function buildLibraryWorld(
  projectId: string,
  catalog: CatalogAgent[],
  snapshot: SnapshotState,
  previousLayout: WorldLayout | null = null,
  options: { seed?: number } = {}
): WorldLayout {
  const seed = options.seed ?? previousLayout?.seed ?? hashSeed(projectId);
  const canReusePrevious = Boolean(previousLayout && previousLayout.generatorVersion === 1 && previousLayout.seed === seed && previousLayout.rooms.length > 0);

  let rooms: RoomInstance[] = canReusePrevious ? structuredClone(previousLayout!.rooms) : [];
  let portals: Portal[] = canReusePrevious ? structuredClone(previousLayout!.portals) : [];
  let stations: StationInstance[] = canReusePrevious ? structuredClone(previousLayout!.stations) : [];
  let restSlots: RestSlot[] = canReusePrevious ? structuredClone(previousLayout!.restSlots) : [];
  let decor: DecorInstance[] = canReusePrevious ? structuredClone(previousLayout!.decor) : [];
  const fulfilled = new Set<string>(canReusePrevious ? previousLayout!.fulfilledDemandIds : []);
  const expansionHistory: ExpansionPatch[] = canReusePrevious ? [...previousLayout!.expansionHistory] : [];
  let revision = canReusePrevious ? previousLayout!.revision : 0;

  // Root Council chamber (if fresh)
  if (!rooms.length) {
    const councilTpls = getTemplatesForFamily('council');
    const rootTpl = councilTpls[seed % councilTpls.length];
    const rootBuilt = instantiateRoom(rootTpl, 'council-1', 0, 0, 0, 1, 'root:council', seed, 1);
    rooms.push(rootBuilt.room);
    stations.push(...rootBuilt.stations);
    restSlots.push(...rootBuilt.restSlots);
    decor.push(...rootBuilt.decor);
    fulfilled.add('root:council');
    revision = 1;
    expansionHistory.push({
      previousRevision: 0,
      newRevision: 1,
      addedRooms: [rootBuilt.room.roomId],
      addedPortals: [],
      addedStations: rootBuilt.stations.map(s => s.stationId),
      causeRefs: ['root:council'],
      at: new Date(0).toISOString()
    });
  }

  const demands = computeDemands(catalog, snapshot);
  const pendingDemands: string[] = [];

  for (const demand of demands) {
    if (demand.id === 'root:council') continue;
    const countRoomsOfFamily = () => rooms.filter(r => r.sectorId === demand.roomFamily).length;
    const countCapacityOfFamily = () => {
      if (demand.cause === 'rest_capacity' || demand.cause === 'social_courtyard') {
        return restSlots.filter(rs => rs.roomId.startsWith(demand.roomFamily)).length;
      }
      return stations.filter(st => st.sectorId === demand.roomFamily).length;
    };

    let guard = 0;
    while ((countRoomsOfFamily() === 0 || countCapacityOfFamily() < demand.capacity) && guard < 24) {
      guard++;
      const nextRev = revision + 1;
      const suffix = countRoomsOfFamily() + 1;
      let placed = tryPlaceConnectedRoom(demand.roomFamily, rooms, portals, seed, nextRev, demand.id, suffix);

      // If all ports are tight, attach an auxiliary gallery connector first to open 3 new ports
      if (!placed) {
        const gallery = tryPlaceConnectedRoom('gallery', rooms, portals, seed, nextRev, `connector:${demand.id}`, rooms.length + 1);
        if (gallery) {
          rooms.push(gallery.room);
          portals.push(gallery.portal);
          stations.push(...gallery.stations);
          restSlots.push(...gallery.restSlots);
          decor.push(...gallery.decor);
          revision = nextRev;
          expansionHistory.push({
            previousRevision: nextRev - 1,
            newRevision: nextRev,
            addedRooms: [gallery.room.roomId],
            addedPortals: [gallery.portal.portalId],
            addedStations: [],
            causeRefs: [`connector:${demand.id}`],
            at: new Date(0).toISOString()
          });
          placed = tryPlaceConnectedRoom(demand.roomFamily, rooms, portals, seed, revision + 1, demand.id, suffix);
        }
      }

      if (!placed) {
        pendingDemands.push(demand.id);
        break;
      }

      const prevRev = revision;
      revision = prevRev + 1;
      placed.room.revisionAdded = revision;
      rooms.push(placed.room);
      portals.push(placed.portal);
      stations.push(...placed.stations);
      restSlots.push(...placed.restSlots);
      decor.push(...placed.decor);
      expansionHistory.push({
        previousRevision: prevRev,
        newRevision: revision,
        addedRooms: [placed.room.roomId],
        addedPortals: [placed.portal.portalId],
        addedStations: placed.stations.map(s => s.stationId),
        causeRefs: [demand.id],
        at: new Date(0).toISOString()
      });
    }
    fulfilled.add(demand.id);
  }

  // Deterministically assign each catalog agent a persistent home station (without cloning agents)
  const activeRuns = snapshot.runs.filter(r => ['working', 'blocked'].includes(r.state));
  const activeByAgent = new Map<string, typeof activeRuns[number]>();
  for (const r of activeRuns) activeByAgent.set(r.agent, r);

  const agentHomes: Record<string, { roomId: string; stationId: string }> = canReusePrevious
    ? { ...previousLayout!.agentHomes }
    : {};

  // Clear stale run references before re-binding
  for (const st of stations) {
    st.activeRun = undefined;
  }

  const sortedAgents = [...catalog].sort((a, b) => hashSeed(`${seed}:${a.id}`) - hashSeed(`${seed}:${b.id}`) || a.id.localeCompare(b.id));
  for (const agent of sortedAgents) {
    const existingHome = agentHomes[agent.id];
    let st = existingHome ? stations.find(s => s.stationId === existingHome.stationId) : undefined;
    if (!st) {
      const targetSector = roleToSector(agent.role);
      st = stations.find(s => s.sectorId === targetSector && !s.occupied)
        ?? stations.find(s => !s.occupied);
    }
    if (st) {
      st.occupied = true;
      st.agentId = agent.id;
      st.title = agent.title;
      st.role = agent.role;
      st.activeRun = activeByAgent.get(agent.id);
      agentHomes[agent.id] = { roomId: st.roomId, stationId: st.stationId };
    }
  }

  // Mark any previously occupied station whose agent left/retired as preserved memorial
  const activeAgentIds = new Set(catalog.map(a => a.id));
  for (const st of stations) {
    if (st.agentId && !activeAgentIds.has(st.agentId)) {
      st.retiredMemorial = true;
      st.occupied = false;
    }
  }

  const { tiles, bounds, connectivityOk } = rasterizeTilesAndValidate(rooms, portals, decor);
  const nonRectangularFamilies = [...new Set(rooms.map(r => r.shapeKind).filter(s => s !== 'nave'))];

  return {
    version: 1,
    generatorVersion: 1,
    projectId,
    seed,
    revision,
    bounds,
    rooms,
    portals,
    stations,
    restSlots,
    decor,
    tiles,
    agentHomes,
    fulfilledDemandIds: [...fulfilled],
    expansionHistory,
    connectivityOk,
    nonRectangularFamilies,
    pendingDemands
  };
}
