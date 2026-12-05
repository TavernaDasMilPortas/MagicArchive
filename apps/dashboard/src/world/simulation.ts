import type { CandidateProjection, CatalogAgent, QuestionProjection, RunProjection, SnapshotState } from '../types.ts';
import type { AgentAvatar, CardinalDir, RestSlot, WorldLayout } from './model.ts';
import { deriveMageVisualState, type MageVisualState } from './animation.ts';
import { findPath } from './pathfinding.ts';
import { deriveSubSeed, hashSeed } from './rng.ts';

export function mapRoleToForgeFamily(role: string, agentId: string): string {
  if (agentId.includes('rainha') || agentId.includes('archmage')) return 'archmage';
  switch (role) {
    case 'coordinator': return 'archmage';
    case 'discipline': return 'mistress';
    case 'builder':
    case 'specialist': return 'artificer';
    case 'checker': return 'guardian';
    case 'walkthrough': return 'chronicler';
    case 'gdd': return 'cartographer';
    case 'reporter': return 'reporter';
    default: return 'apprentice';
  }
}

export function mapVisualStateToAnim(state: MageVisualState, facing: CardinalDir): string {
  if (state === 'walking') return `walk_${facing}`;
  if (state === 'reading') return 'read';
  if (state === 'writing') return 'work';
  if (state === 'reviewing') return 'review';
  if (state === 'delivering') return 'deliver';
  if (state === 'waiting') return 'wait';
  if (state === 'error') return 'error';
  if (state === 'entering') return 'arrive';
  return 'idle';
}

export function describeAvatarState(
  visualState: MageVisualState,
  activeRun: RunProjection | undefined,
  isStaleUnknown: boolean,
  isAmbientDecorative: boolean
): string {
  if (isStaleUnknown) return 'Sem atualização recente (estado desconhecido)';
  if (activeRun) {
    if (visualState === 'waiting') return `Aguardando decisão · ${activeRun.id}`;
    if (visualState === 'error') return `Falha relatada · ${activeRun.id}`;
    if (visualState === 'reviewing') return `Inspecionando com Guardião · ${activeRun.id}`;
    if (visualState === 'delivering') return `Entregando parecer/marco · ${activeRun.id}`;
    if (visualState === 'reading') return `Consultando grimórios · ${activeRun.id}`;
    if (visualState === 'writing') return `Em execução declarada · ${activeRun.id}`;
  }
  if (isAmbientDecorative) return 'Repouso ambiental (decorativo · sem execução observada)';
  return 'Cadastrado (ocioso · sem execução observada)';
}

export class SimulationEngine {
  avatars = new Map<string, AgentAvatar>();
  private restReservations = new Map<string, string>(); // agentId -> slotId

  sync(
    layout: WorldLayout,
    catalog: CatalogAgent[],
    snapshot: SnapshotState,
    options: { reducedMotion?: boolean } = {}
  ): AgentAvatar[] {
    const activeByAgent = new Map<string, RunProjection>();
    for (const r of snapshot.runs) {
      const prev = activeByAgent.get(r.agent);
      if (!prev || ['working', 'blocked', 'failed'].includes(r.state)) {
        activeByAgent.set(r.agent, r);
      }
    }

    const candById = new Map<string, CandidateProjection>();
    for (const c of snapshot.candidates) candById.set(c.candidateId, c);

    const lastToolByRun = new Map<string, string>();
    for (const t of snapshot.tools) {
      if (t.toolName) lastToolByRun.set(t.runId, t.toolName);
    }

    const catalogIds = new Set(catalog.map(a => a.id));
    for (const existingId of [...this.avatars.keys()]) {
      if (!catalogIds.has(existingId)) {
        this.avatars.delete(existingId);
        this.restReservations.delete(existingId);
      }
    }

    const usedSlots = new Set<string>();
    const restPool: RestSlot[] = layout.restSlots;

    for (const agent of catalog) {
      const home = layout.agentHomes[agent.id];
      const station = home ? layout.stations.find(s => s.stationId === home.stationId) : undefined;
      const run = activeByAgent.get(agent.id);
      const recentTool = run ? lastToolByRun.get(run.id) : undefined;
      const candState = candById.get(agent.id)?.state;
      const derived = deriveMageVisualState(run, snapshot.questions as QuestionProjection[], recentTool, candState);
      const isStaleUnknown = Boolean(run && run.state === 'unknown');
      const isAmbientDecorative = !run && derived === 'idle' && restPool.length > 0;

      const family = mapRoleToForgeFamily(agent.role, agent.id);
      const variant = `v${(hashSeed(agent.id) % 5) + 1}`;
      const spawnTile = station
        ? { x: station.x, y: station.y }
        : layout.rooms[0]?.cells[0] ?? { x: 2, y: 2 };

      let avatar = this.avatars.get(agent.id);
      if (!avatar) {
        avatar = {
          agentId: agent.id,
          title: agent.title,
          role: agent.role,
          family,
          variant,
          homeRoomId: home?.roomId ?? layout.rooms[0]?.roomId ?? 'council-1',
          stationId: home?.stationId ?? null,
          x: spawnTile.x,
          y: spawnTile.y,
          facing: 's',
          visualState: derived,
          stateLabel: describeAvatarState(derived, run, isStaleUnknown, isAmbientDecorative),
          isAmbientDecorative,
          isStaleUnknown,
          activeRun: run,
          path: [],
          targetSlotId: null,
          animTime: (hashSeed(agent.id) % 100) * 0.03
        };
        this.avatars.set(agent.id, avatar);
      } else {
        avatar.title = agent.title;
        avatar.role = agent.role;
        avatar.family = family;
        avatar.homeRoomId = home?.roomId ?? avatar.homeRoomId;
        avatar.stationId = home?.stationId ?? null;
        avatar.activeRun = run;
        avatar.isStaleUnknown = isStaleUnknown;
        avatar.isAmbientDecorative = isAmbientDecorative;
        avatar.visualState = derived;
        avatar.stateLabel = describeAvatarState(derived, run, isStaleUnknown, isAmbientDecorative);
      }

      // Compute deterministic route target
      let goalTile = spawnTile;
      if (run && !isStaleUnknown) {
        if (derived === 'waiting') {
          const corrRoom = layout.rooms.find(r => r.sectorId === 'correspondence');
          goalTile = corrRoom?.cells[Math.floor(corrRoom.cells.length / 2)] ?? spawnTile;
        } else if (derived === 'delivering') {
          const councilRoom = layout.rooms.find(r => r.sectorId === 'council');
          goalTile = councilRoom?.cells[Math.floor(councilRoom.cells.length / 2)] ?? spawnTile;
        } else if (station) {
          goalTile = { x: station.x, y: station.y };
        }
        this.restReservations.delete(agent.id);
        avatar.targetSlotId = station?.stationId ?? null;
      } else if (isAmbientDecorative && restPool.length > 0) {
        let slotId = this.restReservations.get(agent.id);
        let slot = slotId ? restPool.find(s => s.slotId === slotId) : undefined;
        if (!slot || usedSlots.has(slot.slotId)) {
          const pickIdx = deriveSubSeed(layout.seed, agent.id, 'rest') % restPool.length;
          slot = restPool.find((_s, idx) => !usedSlots.has(restPool[(pickIdx + idx) % restPool.length].slotId))
            ? restPool.find((_, idx) => !usedSlots.has(restPool[(pickIdx + idx) % restPool.length].slotId))
            : restPool[pickIdx];
          if (slot) {
            // Re-resolve exact unreserved slot
            for (let off = 0; off < restPool.length; off++) {
              const cand = restPool[(pickIdx + off) % restPool.length];
              if (!usedSlots.has(cand.slotId)) {
                slot = cand;
                break;
              }
            }
          }
        }
        if (slot) {
          usedSlots.add(slot.slotId);
          this.restReservations.set(agent.id, slot.slotId);
          avatar.targetSlotId = slot.slotId;
          goalTile = { x: slot.x, y: slot.y };
        }
      }

      if (options.reducedMotion) {
        avatar.x = goalTile.x;
        avatar.y = goalTile.y;
        avatar.path = [];
      } else {
        const curTile = { x: Math.round(avatar.x), y: Math.round(avatar.y) };
        if (Math.hypot(curTile.x - goalTile.x, curTile.y - goalTile.y) > 0.5 && avatar.path.length === 0) {
          avatar.path = findPath(layout, curTile, goalTile, 2500);
        }
      }
    }

    return [...this.avatars.values()];
  }

  step(dtSec: number, reducedMotion = false) {
    const clampedDt = Math.min(0.1, Math.max(0, dtSec));
    const speedTilesPerSec = 3.2;

    for (const avatar of this.avatars.values()) {
      avatar.animTime += clampedDt;
      if (reducedMotion || !avatar.path.length) continue;

      const next = avatar.path[0];
      const dx = next.x - avatar.x;
      const dy = next.y - avatar.y;
      const dist = Math.hypot(dx, dy);

      if (Math.abs(dx) > Math.abs(dy)) {
        avatar.facing = dx > 0 ? 'e' : 'w';
      } else if (Math.abs(dy) > 0.001) {
        avatar.facing = dy > 0 ? 's' : 'n';
      }

      const stepDist = speedTilesPerSec * clampedDt;
      if (dist <= stepDist) {
        avatar.x = next.x;
        avatar.y = next.y;
        avatar.path.shift();
      } else {
        avatar.x += (dx / dist) * stepDist;
        avatar.y += (dy / dist) * stepDist;
      }
    }
  }
}
