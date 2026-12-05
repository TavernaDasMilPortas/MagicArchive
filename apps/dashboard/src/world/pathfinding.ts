import type { TileCoord, WorldLayout } from './model.ts';

function isWalkableOrGoal(layout: WorldLayout, x: number, y: number, goalX: number, goalY: number): boolean {
  const t = layout.tiles[`${x},${y}`];
  if (!t) return false;
  if (x === goalX && y === goalY) return t.kind !== 'wall';
  return t.walkable;
}

export function findPath(
  layout: WorldLayout,
  start: TileCoord,
  goal: TileCoord,
  maxNodes = 4000
): TileCoord[] {
  const sx = Math.round(start.x);
  const sy = Math.round(start.y);
  const gx = Math.round(goal.x);
  const gy = Math.round(goal.y);
  if (sx === gx && sy === gy) return [];

  const startKey = `${sx},${sy}`;
  const goalKey = `${gx},${gy}`;

  const open: Array<{ x: number; y: number; g: number; f: number }> = [
    { x: sx, y: sy, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) }
  ];
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const closed = new Set<string>();
  let steps = 0;

  while (open.length && steps < maxNodes) {
    steps++;
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    const curKey = `${cur.x},${cur.y}`;
    if (curKey === goalKey) {
      const path: TileCoord[] = [];
      let trace = goalKey;
      while (trace && trace !== startKey) {
        const [px, py] = trace.split(',').map(Number);
        path.push({ x: px, y: py });
        trace = cameFrom.get(trace) ?? '';
      }
      return path.reverse();
    }
    closed.add(curKey);

    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = `${nx},${ny}`;
      if (closed.has(nk)) continue;
      if (!isWalkableOrGoal(layout, nx, ny, gx, gy)) continue;
      const tentativeG = cur.g + 1;
      if (tentativeG < (gScore.get(nk) ?? Infinity)) {
        cameFrom.set(nk, curKey);
        gScore.set(nk, tentativeG);
        open.push({
          x: nx,
          y: ny,
          g: tentativeG,
          f: tentativeG + Math.abs(gx - nx) + Math.abs(gy - ny)
        });
      }
    }
  }
  return [];
}
