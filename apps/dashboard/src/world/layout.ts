import type { CatalogAgent, RoomId, RunProjection } from '../types';

export interface ChamberMeta {
  roomId: RoomId;
  title: string;
  subtitle: string;
  accentColor: string;
  doorLabel: string;
  neighborRooms: RoomId[];
}

export const CHAMBERS: ChamberMeta[] = [
  { roomId: 'council', title: 'Câmara do Conselho', subtitle: 'Coordenação, planos e delegação', accentColor: '#4e3658', doorLabel: 'Conselho', neighborRooms: ['workshops', 'correspondence', 'reporter'] },
  { roomId: 'workshops', title: 'Oficinas dos Artífices', subtitle: 'Sistemas especializados e código', accentColor: '#55483c', doorLabel: 'Oficinas', neighborRooms: ['council', 'guardians', 'archive'] },
  { roomId: 'academy', title: 'Academia / Sala de Provas', subtitle: 'Candidatas, ensaios e instalação', accentColor: '#51465f', doorLabel: 'Academia', neighborRooms: ['council', 'guardians'] },
  { roomId: 'archive', title: 'Arquivo de Grimórios', subtitle: 'Conhecimento, decretos e dossiês', accentColor: '#344d4e', doorLabel: 'Grimórios', neighborRooms: ['workshops', 'scribes'] },
  { roomId: 'guardians', title: 'Posto dos Guardiões', subtitle: 'Checkers determinísticos e evidências', accentColor: '#3e4459', doorLabel: 'Guardiões', neighborRooms: ['workshops', 'academy'] },
  { roomId: 'scribes', title: 'Escrivãs e Cartografia', subtitle: 'Walkthrough, GDD e revisões', accentColor: '#465043', doorLabel: 'Escrivãs', neighborRooms: ['archive', 'reporter'] },
  { roomId: 'reporter', title: 'Posto da Relatora', subtitle: 'Pareceres e fechamento', accentColor: '#5a4352', doorLabel: 'Relatora', neighborRooms: ['council', 'scribes'] },
  { roomId: 'correspondence', title: 'Correspondência e Memorial', subtitle: 'Perguntas, conselho, incidentes e replay', accentColor: '#4e4234', doorLabel: 'Correspondência', neighborRooms: ['council', 'academy'] }
];

export interface DeskStation {
  stationId: string;
  agentId: string;
  title: string;
  role: string;
  roomId: RoomId;
  x: number;
  y: number;
  width: number;
  height: number;
  spriteCell: number;
  badgeType: 'star' | 'shield' | 'wrench' | 'scroll' | 'book' | 'quill';
  activeRun?: RunProjection;
}

export interface RoomLayoutResult {
  roomId: RoomId;
  canvasWidth: number;
  canvasHeight: number;
  stations: DeskStation[];
  overflowCount: number;
}

export function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function roleToRoom(role: string): RoomId {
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

export function badgeForRole(role: string): DeskStation['badgeType'] {
  switch (role) {
    case 'coordinator': return 'star';
    case 'checker': return 'shield';
    case 'builder': return 'wrench';
    case 'reporter': return 'scroll';
    case 'walkthrough':
    case 'gdd': return 'quill';
    default: return 'book';
  }
}

export function spriteCellForAgent(agentId: string, role: string): number {
  if (role === 'coordinator' || agentId.includes('rainha') || agentId.includes('archmage')) return 4;
  return 5 + (hashSeed(agentId) % 7);
}

/**
 * Computes a deterministic, non-overlapping modular grid layout for up to 100+
 * agent definitions across 8 chambers. Canvas expands in fixed 16px tile rings
 * when station count grows, ensuring zero station overlap.
 */
export function buildChamberLayout(
  projectId: string,
  roomId: RoomId,
  catalog: CatalogAgent[],
  runs: RunProjection[],
  options: { maxVisiblePerRoom?: number } = {}
): RoomLayoutResult {
  const activeRuns = runs.filter(r => ['working', 'blocked'].includes(r.state));
  const activeByAgent = new Map<string, RunProjection>();
  for (const r of activeRuns) activeByAgent.set(r.agent, r);

  // Deduplicate stable agent definitions for seating, sorted deterministically by seed + ID
  const relevant = catalog
    .filter(a => {
      if (roomId === 'council') return roleToRoom(a.role) === 'council' || activeByAgent.has(a.id);
      if (roomId === 'academy' || roomId === 'archive' || roomId === 'correspondence') return false;
      return roleToRoom(a.role) === roomId;
    })
    .slice()
    .sort((a, b) => {
      const ha = hashSeed(projectId + ':' + a.id);
      const hb = hashSeed(projectId + ':' + b.id);
      return ha - hb || a.id.localeCompare(b.id);
    });

  const cols = 6;
  const cellW = 56;
  const cellH = 44;
  const padX = 32;
  const padY = 64;
  const maxStations = options.maxVisiblePerRoom ?? 120;
  const visible = relevant.slice(0, maxStations);
  const rowsNeeded = Math.max(2, Math.ceil(visible.length / cols));
  const canvasWidth = 384;
  const canvasHeight = Math.max(224, padY + rowsNeeded * cellH + 32);

  const stations: DeskStation[] = visible.map((a, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * cellW;
    const y = padY + row * cellH;
    return {
      stationId: `${roomId}:${a.id}`,
      agentId: a.id,
      title: a.title,
      role: a.role,
      roomId,
      x,
      y,
      width: 24,
      height: 36,
      spriteCell: spriteCellForAgent(a.id, a.role),
      badgeType: badgeForRole(a.role),
      activeRun: activeByAgent.get(a.id)
    };
  });

  return {
    roomId,
    canvasWidth,
    canvasHeight,
    stations,
    overflowCount: Math.max(0, relevant.length - visible.length)
  };
}
