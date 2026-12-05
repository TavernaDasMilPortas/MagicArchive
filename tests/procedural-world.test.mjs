import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLibraryWorld } from '../apps/dashboard/src/world/generator.ts';
import { findPath } from '../apps/dashboard/src/world/pathfinding.ts';
import { SimulationEngine } from '../apps/dashboard/src/world/simulation.ts';
import { ROOM_TEMPLATES } from '../apps/dashboard/src/world/templates.ts';

function makeCatalog(count) {
  const roles = ['coordinator', 'discipline', 'builder', 'checker', 'walkthrough', 'gdd', 'reporter'];
  return Array.from({ length: count }, (_, i) => ({
    id: i === 0 ? 'guild.archmage' : `agent-${i}`,
    role: roles[i % roles.length],
    title: `Mago ${i}`
  }));
}

const emptySnapshot = { cursor: 0, runs: [], questions: [], candidates: [], decrees: [], incidents: [], tools: [] };

test('procedural library provides >=18 distinct orthogonal room templates including L/T/U/cross/chamfered/courtyard', () => {
  assert(ROOM_TEMPLATES.length >= 20);
  const shapes = new Set(ROOM_TEMPLATES.map(t => t.shapeKind));
  for (const req of ['l_shape', 't_shape', 'u_shape', 'cross', 'chamfered', 'alcove', 'courtyard', 'amphitheater', 'elbow', 'portico']) {
    assert(shapes.has(req), `Missing shape kind: ${req}`);
  }
});

test('property test: 100 seeds x 5 population scales (1, 10, 30, 60, 100 mages) are connected, non-overlapping and diverse', () => {
  const scales = [1, 10, 30, 60, 100];
  const catalogs = new Map(scales.map(s => [s, makeCatalog(s)]));

  for (let seedIdx = 1; seedIdx <= 100; seedIdx++) {
    const seed = 1000 + seedIdx * 7919;
    for (const count of scales) {
      const cat = catalogs.get(count);
      const world = buildLibraryWorld(`proj-${seedIdx}`, cat, emptySnapshot, null, { seed });

      assert.equal(world.connectivityOk, true, `Disconnected world at seed=${seed}, scale=${count}`);
      assert.equal(Object.keys(world.agentHomes).length, count, `Not all agents housed at seed=${seed}, scale=${count}`);
      assert.equal(world.pendingDemands.length, 0, `Unfulfilled demands at seed=${seed}, scale=${count}: ${world.pendingDemands.join(',')}`);
      assert(world.restSlots.length >= 4, `Insufficient rest slots at seed=${seed}, scale=${count}`);

      // Verify zero room floor tile overlap
      const seenFloor = new Set();
      for (const room of world.rooms) {
        for (const c of room.cells) {
          const k = `${c.x},${c.y}`;
          assert(!seenFloor.has(k), `Room overlap at (${k}) seed=${seed}, scale=${count}`);
          seenFloor.add(k);
        }
      }

      // Verify zero station overlap
      const seenStation = new Set();
      for (const st of world.stations) {
        const k = `${st.x},${st.y}`;
        assert(!seenStation.has(k), `Station overlap at (${k}) seed=${seed}, scale=${count}`);
        seenStation.add(k);
      }

      // Shape diversity requirement on 8+ room worlds
      if (world.rooms.length >= 8) {
        assert(world.nonRectangularFamilies.length >= 3, `Insufficient shape diversity at seed=${seed}, scale=${count}`);
      }
    }
  }
});

test('determinism, incremental growth stability, retirement preservation and A* pathfinding', () => {
  const cat5 = makeCatalog(5);
  const wA = buildLibraryWorld('proj-det', cat5, emptySnapshot, null, { seed: 4242 });
  const wB = buildLibraryWorld('proj-det', cat5, emptySnapshot, null, { seed: 4242 });
  assert.deepEqual(wA, wB, 'World generation must be strictly deterministic');

  // Incremental expansion: 5 -> 25 -> 60 agents must preserve all previous room & station coordinates
  const cat25 = makeCatalog(25);
  const w25 = buildLibraryWorld('proj-det', cat25, emptySnapshot, wA, { seed: 4242 });
  assert(w25.revision >= wA.revision);
  for (const oldRoom of wA.rooms) {
    const preserved = w25.rooms.find(r => r.roomId === oldRoom.roomId);
    assert(preserved, `Missing old room ${oldRoom.roomId}`);
    assert.equal(preserved.x, oldRoom.x);
    assert.equal(preserved.y, oldRoom.y);
    assert.equal(preserved.rotation, oldRoom.rotation);
  }
  for (const oldHomeAgent of Object.keys(wA.agentHomes)) {
    assert.equal(w25.agentHomes[oldHomeAgent].stationId, wA.agentHomes[oldHomeAgent].stationId);
  }

  // Retirement preserves room and marks memorial
  const catRetired = cat25.slice(0, 20);
  const wRet = buildLibraryWorld('proj-det', catRetired, emptySnapshot, w25, { seed: 4242 });
  assert.equal(wRet.rooms.length, w25.rooms.length, 'Retiring agents must not delete rooms');
  assert(wRet.stations.some(s => s.retiredMemorial === true));

  // A* pathfinding connects Council to Courtyard / Archive
  const council = w25.rooms.find(r => r.sectorId === 'council');
  const courtyard = w25.rooms.find(r => r.sectorId === 'courtyard');
  const start = council.cells.find(c => w25.tiles[`${c.x},${c.y}`]?.walkable);
  const goal = courtyard.cells.find(c => w25.tiles[`${c.x},${c.y}`]?.walkable);
  const route = findPath(w25, start, goal);
  assert(route.length > 0, 'A* must find a route between Council and Courtyard');
});

test('SimulationEngine separates observed execution, decorative rest and unknown state without duplicating avatars', () => {
  const cat = makeCatalog(6);
  const world = buildLibraryWorld('proj-sim', cat, emptySnapshot, null, { seed: 9001 });
  const snap = {
    ...emptySnapshot,
    runs: [
      { id: 'run-1', sessionId: 's1', agent: 'guild.archmage', state: 'working', progress: { percent: 50, coverage: 50, leaves: [] } },
      { id: 'run-1b', sessionId: 's2', agent: 'guild.archmage', state: 'reported_finished', progress: { percent: 100, coverage: 100, leaves: [] } },
      { id: 'run-2', sessionId: 's1', agent: 'agent-1', state: 'unknown', progress: { percent: 0, coverage: 0, leaves: [] } }
    ]
  };
  const sim = new SimulationEngine();
  const avatars = sim.sync(world, cat, snap, { reducedMotion: false });
  assert.equal(avatars.length, 6, 'Must have exactly one avatar per catalog definition even with multiple runs');

  const arch = avatars.find(a => a.agentId === 'guild.archmage');
  assert.equal(arch.isAmbientDecorative, false);
  assert.equal(arch.visualState, 'writing');

  const unk = avatars.find(a => a.agentId === 'agent-1');
  assert.equal(unk.isStaleUnknown, true);
  assert.equal(unk.isAmbientDecorative, false);

  const idle = avatars.find(a => a.agentId === 'agent-2');
  assert.equal(idle.isAmbientDecorative, true);
  assert(idle.stateLabel.includes('decorativo'));
});
