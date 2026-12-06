import { TILE_SIZE, type AgentAvatar, type HitTarget, type WorldLayout } from './model.ts';

export function hitTestWorld(
  layout: WorldLayout,
  avatars: AgentAvatar[],
  wx: number,
  wy: number
): HitTarget | null {
  // 1. Mages (highest priority)
  for (let i = avatars.length - 1; i >= 0; i--) {
    const av = avatars[i];
    const ax = av.x * TILE_SIZE;
    const ay = av.y * TILE_SIZE - 8;
    if (wx >= ax - 2 && wx <= ax + 18 && wy >= ay - 4 && wy <= ay + 24) {
      return {
        kind: 'mage',
        id: `mage:${av.agentId}`,
        label: av.title,
        roomId: av.homeRoomId,
        worldX: ax + 8,
        worldY: ay + 12,
        width: 16,
        height: 24,
        agentId: av.agentId,
        stationId: av.stationId ?? undefined
      };
    }
  }

  // 2. Workstations
  for (const st of layout.stations) {
    const sx = st.x * TILE_SIZE;
    const sy = st.y * TILE_SIZE;
    if (wx >= sx && wx <= sx + st.width * TILE_SIZE && wy >= sy && wy <= sy + st.height * TILE_SIZE) {
      return {
        kind: 'station',
        id: `station:${st.stationId}`,
        label: st.title,
        roomId: st.roomId,
        worldX: sx + 8,
        worldY: sy + 8,
        width: st.width * TILE_SIZE,
        height: st.height * TILE_SIZE,
        stationId: st.stationId,
        agentId: st.agentId ?? undefined
      };
    }
  }

  // 3. Notable Artifacts / Furniture (bookshelves, mail rack, memorial plinth, fountain, notice board)
  for (const d of layout.decor) {
    if (d.layer === 'carpet') continue;
    const dx = d.x * TILE_SIZE;
    const dy = d.y * TILE_SIZE;
    if (wx >= dx && wx <= dx + TILE_SIZE && wy >= dy - 4 && wy <= dy + TILE_SIZE) {
      return {
        kind: 'decor',
        id: `decor:${d.decorId}`,
        label: d.label ?? d.sprite,
        roomId: d.roomId,
        worldX: dx + 8,
        worldY: dy + 8,
        width: 16,
        height: 16,
        decorId: d.decorId
      };
    }
  }

  // 4. Room tile check
  const tx = Math.floor(wx / TILE_SIZE);
  const ty = Math.floor(wy / TILE_SIZE);
  const tile = layout.tiles[`${tx},${ty}`];
  if (tile?.roomId) {
    const room = layout.rooms.find(r => r.roomId === tile.roomId);
    if (room) {
      return {
        kind: 'room',
        id: `room:${room.roomId}`,
        label: room.title,
        roomId: room.roomId,
        worldX: (room.x + room.width / 2) * TILE_SIZE,
        worldY: (room.y + room.height / 2) * TILE_SIZE,
        width: room.width * TILE_SIZE,
        height: room.height * TILE_SIZE
      };
    }
  }

  return null;
}

/** DOM navigation exposes the same entity classes as pointer hit-testing, even when sprites overlap. */
export function worldNavigationTargets(layout: WorldLayout, avatars: AgentAvatar[]): HitTarget[] {
  return [
    ...layout.rooms.map((r): HitTarget => ({kind:'room',id:`room:${r.roomId}`,label:r.title,roomId:r.roomId,worldX:(r.x+r.width/2)*TILE_SIZE,worldY:(r.y+r.height/2)*TILE_SIZE,width:r.width*TILE_SIZE,height:r.height*TILE_SIZE})),
    ...avatars.map((av): HitTarget => ({kind:'mage',id:`mage:${av.agentId}`,label:av.title,roomId:av.homeRoomId,worldX:av.x*TILE_SIZE+8,worldY:av.y*TILE_SIZE+4,width:16,height:24,agentId:av.agentId,stationId:av.stationId??undefined})),
    ...layout.stations.map((st): HitTarget => ({kind:'station',id:`station:${st.stationId}`,label:st.title,roomId:st.roomId,worldX:st.x*TILE_SIZE+8,worldY:st.y*TILE_SIZE+8,width:st.width*TILE_SIZE,height:st.height*TILE_SIZE,stationId:st.stationId,agentId:st.agentId??undefined})),
    ...layout.decor.filter(d=>d.layer!=='carpet').map((d): HitTarget => ({kind:'decor',id:`decor:${d.decorId}`,label:d.label??d.sprite,roomId:d.roomId,worldX:d.x*TILE_SIZE+8,worldY:d.y*TILE_SIZE+8,width:16,height:16,decorId:d.decorId}))
  ];
}
