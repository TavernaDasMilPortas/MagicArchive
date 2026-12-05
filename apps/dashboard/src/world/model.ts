import type { RoomId, RunProjection } from '../types.ts';
import type { MageVisualState } from './animation.ts';

export const TILE_SIZE = 16;

export type RoomFamily =
  | RoomId
  | 'lounge'
  | 'courtyard'
  | 'gallery'
  | 'refectory';

export type MaskShapeKind =
  | 'nave'
  | 'l_shape'
  | 't_shape'
  | 'u_shape'
  | 'cross'
  | 'chamfered'
  | 'alcove'
  | 'courtyard'
  | 'amphitheater'
  | 'elbow'
  | 'portico';

export type CardinalDir = 'n' | 'e' | 's' | 'w';

export type WorldOverlayLayer =
  | 'default'
  | 'missions'
  | 'knowledge'
  | 'guardians'
  | 'relations'
  | 'history';

export interface TileCoord {
  x: number;
  y: number;
}

export interface RoomPort {
  portId: string;
  dx: number;
  dy: number;
  dir: CardinalDir;
  width: number;
  used: boolean;
}

export interface RoomTemplate {
  templateId: string;
  family: RoomFamily;
  shapeKind: MaskShapeKind;
  titlePrefix: string;
  subtitle: string;
  floorSprite: string;
  accentCarpet?: string;
  bannerSprite?: string;
  width: number;
  height: number;
  cells: Array<{ dx: number; dy: number }>;
  voidCells?: Array<{ dx: number; dy: number }>;
  ports: Array<{ dx: number; dy: number; dir: CardinalDir; width: number }>;
  stationAnchors: Array<{ dx: number; dy: number; deskSprite: string }>;
  restAnchors: Array<{ dx: number; dy: number; slotKind: 'sofa' | 'armchair' | 'hearth' | 'garden' | 'reading' | 'tea'; sprite: string }>;
  decorAnchors: Array<{ dx: number; dy: number; sprite: string; required?: boolean; light?: boolean }>;
  minArea: number;
  maxArea: number;
}

export interface RoomInstance {
  roomId: string;
  sectorId: RoomFamily;
  templateId: string;
  shapeKind: MaskShapeKind;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  floorSprite: string;
  cells: TileCoord[];
  voidCells: TileCoord[];
  ports: RoomPort[];
  lightSources: Array<{ x: number; y: number; radius: number; color: string }>;
  revisionAdded: number;
  expansionCause: string;
}

export interface Portal {
  portalId: string;
  fromRoomId: string;
  toRoomId: string;
  cells: TileCoord[];
  corridorCells: TileCoord[];
  dir: CardinalDir;
  sprite: string;
}

export interface StationInstance {
  stationId: string;
  roomId: string;
  sectorId: RoomFamily;
  agentId: string | null;
  title: string;
  role: string;
  x: number;
  y: number;
  width: number;
  height: number;
  deskSprite: string;
  activeRun?: RunProjection;
  occupied: boolean;
  retiredMemorial?: boolean;
}

export interface RestSlot {
  slotId: string;
  roomId: string;
  x: number;
  y: number;
  slotKind: 'sofa' | 'armchair' | 'hearth' | 'garden' | 'reading' | 'tea';
  sprite: string;
  reservedByAgentId: string | null;
}

export interface DecorInstance {
  decorId: string;
  roomId: string;
  x: number;
  y: number;
  sprite: string;
  layer: 'carpet' | 'furniture' | 'props' | 'tall' | 'wall';
  collision: boolean;
  label?: string;
}

export interface ExpansionDemand {
  id: string;
  cause: 'root_council' | 'catalog_specialty' | 'station_capacity' | 'grimoire_archive' | 'rest_capacity' | 'social_courtyard';
  sourceRef: string;
  capacity: number;
  roomFamily: RoomFamily;
}

export interface ExpansionPatch {
  previousRevision: number;
  newRevision: number;
  addedRooms: string[];
  addedPortals: string[];
  addedStations: string[];
  causeRefs: string[];
  at: string;
}

export interface WorldTile {
  x: number;
  y: number;
  kind: 'floor' | 'corridor' | 'portal' | 'courtyard' | 'wall';
  roomId: string | null;
  floorSprite: string;
  wallMask: number;
  walkable: boolean;
}

export interface WorldLayout {
  version: number;
  generatorVersion: number;
  projectId: string;
  seed: number;
  revision: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  rooms: RoomInstance[];
  portals: Portal[];
  stations: StationInstance[];
  restSlots: RestSlot[];
  decor: DecorInstance[];
  tiles: Record<string, WorldTile>;
  agentHomes: Record<string, { roomId: string; stationId: string }>;
  fulfilledDemandIds: string[];
  expansionHistory: ExpansionPatch[];
  connectivityOk: boolean;
  nonRectangularFamilies: MaskShapeKind[];
  pendingDemands: string[];
}

export interface AgentAvatar {
  agentId: string;
  title: string;
  role: string;
  family: string;
  variant: string;
  homeRoomId: string;
  stationId: string | null;
  x: number;
  y: number;
  facing: CardinalDir;
  visualState: MageVisualState;
  stateLabel: string;
  isAmbientDecorative: boolean;
  isStaleUnknown: boolean;
  activeRun?: RunProjection;
  path: TileCoord[];
  targetSlotId: string | null;
  animTime: number;
}

export interface CameraState {
  centerX: number;
  centerY: number;
  zoom: number;
  targetCenterX: number;
  targetCenterY: number;
  targetZoom: number;
}

export type HitTargetKind = 'mage' | 'station' | 'decor' | 'room';

export interface HitTarget {
  kind: HitTargetKind;
  id: string;
  label: string;
  roomId: string;
  worldX: number;
  worldY: number;
  width: number;
  height: number;
  agentId?: string;
  stationId?: string;
  decorId?: string;
}
