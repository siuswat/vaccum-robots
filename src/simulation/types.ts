export const APARTMENT_WIDTH = 9.6;
export const APARTMENT_DEPTH = 7.6;

// Dreame L50 Ultra CE exact hardware dimensions (meters)
export const ROBOT_RADIUS = 0.175; // 350 mm diameter
export const ROBOT_HEIGHT = 0.097; // 97 mm total height incl. LDS turret
export const DOCK_WIDTH = 0.34; // 340 mm wide
export const DOCK_DEPTH = 0.457; // 457 mm deep
export const DOCK_HEIGHT = 0.59; // 590 mm tall

// Occupancy grid & planning constants
export const GRID_CELL_SIZE = 0.05;
export const INFLATION_RADIUS = 0.21; // 0.175 robot radius + 0.035 clearance
export const BASE_SPEED_MPS = 0.45;
export const LANE_SPACING = 0.26;

// Actuator limits
export const MOP_LIFT_MM = 10.5;
export const SIDE_BRUSH_MAX_EXTEND = 0.045;
export const MOP_MAX_EXTEND = 0.04;

export type RobotState =
  | 'DOCKED_IDLE'
  | 'UNDOCKING'
  | 'CLEANING'
  | 'PAUSED'
  | 'RETURNING_HOME'
  | 'DOCKING'
  | 'DOCK_MAINTENANCE';

export type DockPhase = 'NONE' | 'AUTO_EMPTY' | 'MOP_WASH' | 'HOT_AIR_DRY';

export type CleaningSubPhase =
  | 'NONE'
  | 'PERIMETER'
  | 'STRIPES'
  | 'TRANSIT'
  | 'SPOT_DEEP';

export type SuctionPower = 'silent' | 'normal' | 'high' | 'max';

export const NORMAL_DIRT_LOAD = 3;
export const HEAVY_DIRT_LOAD = 12;

export const SUCTION_POWER_STRENGTH: Record<SuctionPower, number> = {
  silent: 3, // 4 passes on heavy dirt, 1 on normal dust
  normal: 4, // 3 passes on heavy dirt, 1 on normal dust
  high: 6, // 2 passes on heavy dirt, 1 on normal dust
  max: 12, // 1 pass on heavy dirt and normal dust
};

export const SUCTION_POWER_LABELS: Record<SuctionPower, string> = {
  silent: 'Silent',
  normal: 'Normal',
  high: 'High',
  max: 'Max',
};

export type CameraViewId = 'orbit' | 'follow' | 'pov' | 'edge' | 'topdown';

export type SpeedMultiplier = 1 | 2 | 4;

export type RoomId = 'living' | 'dining' | 'kitchen' | 'hallway' | 'bedroom';

export interface HeavyDirtZone {
  id: string;
  roomId: RoomId;
  x: number;
  z: number;
  radius: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface Rect {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface WindowSpec {
  offsetStart: number; // distance along wall segment from its min corner
  length: number;
  sillY: number;
  height: number;
}

export interface WallSegment {
  id: string;
  rect: Rect;
  height: number;
  fadeGroup?: 'north' | 'west';
  windows?: WindowSpec[];
  isExterior?: boolean;
}

export interface RoomDef {
  id: RoomId;
  label: string;
  rect: Rect;
  floorMaterial: 'oak' | 'tile';
}

export type ObstacleKind =
  | 'dock'
  | 'tv-console'
  | 'monstera'
  | 'sofa'
  | 'armchair'
  | 'coffee-leg'
  | 'slippers'
  | 'dining-leg'
  | 'dining-chair'
  | 'sideboard'
  | 'bed'
  | 'nightstand'
  | 'wardrobe'
  | 'shoe-bench'
  | 'kitchen-cabinet'
  | 'pet-bowls';

export type ObstacleDef =
  | {
      id: string;
      kind: ObstacleKind;
      shape: 'rect';
      rect: Rect;
      height: number;
      isDock?: boolean;
      label?: string;
    }
  | {
      id: string;
      kind: ObstacleKind;
      shape: 'circle';
      center: Vec2;
      radius: number;
      height: number;
      isDock?: boolean;
      label?: string;
    };

export interface RugDef {
  id: string;
  rect: Rect;
  height: number;
  baseHex: string;
  accentHex: string;
}

export interface DockConfig {
  x: number;
  wallZ: number;
  dockedPose: RobotPose;
  approachPoint: Vec2;
  dockBodyRect: Rect;
}

export interface Waypoint {
  x: number;
  z: number;
  roomId: RoomId;
  mode: 'perimeter' | 'stripe' | 'transit' | 'spot';
}

export interface LidarHit {
  angle: number; // world angle in radians (0 = +Z, PI/2 = +X)
  distance: number;
  x: number;
  z: number;
  hit: boolean;
}

export interface RobotPose {
  x: number;
  z: number;
  yaw: number; // THREE rotation.y: local +Z -> (sin(yaw), 0, cos(yaw))
}

export interface RobotActuators {
  lidarAngle: number;
  sideBrushSpin: number;
  sideBrushExtend: number; // 0..0.045 m
  mopSpin: number;
  mopExtend: number; // 0..0.040 m
  mopLiftMm: number; // 0..10.5 mm
  wheelDistance: number;
  suctionBoost: boolean;
  wetMopActive: boolean;
  rightWallDist: number;
}

export interface CleanBrushEvent {
  center: Vec2;
  mopLeftPos: Vec2;
  mopRightPos: Vec2;
  sideBrushPos: Vec2;
  wetMopActive: boolean;
  radius: number;
  suctionPower: SuctionPower;
  heavyDirtChanged: boolean;
}

export interface SimSnapshot {
  state: RobotState;
  pausedFromState: RobotState | null;
  dockPhase: DockPhase;
  dockPhaseProgress: number; // 0..1
  cleaningSubPhase: CleaningSubPhase;
  currentRoom: RoomId;
  currentRoomLabel: string;
  pose: RobotPose;
  linearSpeed: number;
  angularSpeed: number;
  batteryPercent: 100;
  cleanedPercent: number;
  cleanedM2: number;
  totalReachableM2: number;
  speedMultiplier: SpeedMultiplier;
  suctionPower: SuctionPower;
  onRug: boolean;
  activeBadges: string[];
  actuators: RobotActuators;
  lidarHits: LidarHit[];
  trail: Vec2[];
  visitedRooms: RoomId[];
}
