import {
  DockConfig,
  HeavyDirtZone,
  ObstacleDef,
  RoomDef,
  RoomId,
  RugDef,
  WallSegment,
} from './types';

export const ROOM_CLEAN_ORDER: RoomId[] = [
  'living',
  'dining',
  'kitchen',
  'hallway',
  'bedroom',
];

export const ROOMS: RoomDef[] = [
  {
    id: 'living',
    label: 'Living Room',
    rect: { minX: 0.0, minZ: 0.0, maxX: 5.4, maxZ: 4.2 },
    floorMaterial: 'oak',
  },
  {
    id: 'dining',
    label: 'Dining Area',
    rect: { minX: 5.4, minZ: 0.0, maxX: 9.6, maxZ: 4.2 },
    floorMaterial: 'oak',
  },
  {
    id: 'bedroom',
    label: 'Bedroom',
    rect: { minX: 0.0, minZ: 4.2, maxX: 4.0, maxZ: 7.6 },
    floorMaterial: 'oak',
  },
  {
    id: 'hallway',
    label: 'Hallway',
    rect: { minX: 4.0, minZ: 4.2, maxX: 5.6, maxZ: 7.6 },
    floorMaterial: 'oak',
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    rect: { minX: 5.6, minZ: 4.2, maxX: 9.6, maxZ: 7.6 },
    floorMaterial: 'tile',
  },
];

export const DOCK_CONFIG: DockConfig = {
  x: 1.15,
  wallZ: 0.08,
  dockedPose: { x: 1.15, z: 0.4, yaw: 0 },
  approachPoint: { x: 1.15, z: 1.1 },
  dockBodyRect: { minX: 0.98, minZ: 0.08, maxX: 1.32, maxZ: 0.5 },
};

export const WALLS: WallSegment[] = [
  // Exterior walls — North & West full height (2.6 m) with sunlit windows and auto-fade
  {
    id: 'ext-north',
    rect: { minX: 0.0, minZ: 0.0, maxX: 9.6, maxZ: 0.08 },
    height: 2.6,
    fadeGroup: 'north',
    isExterior: true,
    windows: [
      { offsetStart: 2.35, length: 2.0, sillY: 0.88, height: 1.25 },
      { offsetStart: 6.35, length: 2.15, sillY: 0.88, height: 1.25 },
    ],
  },
  {
    id: 'ext-west',
    rect: { minX: 0.0, minZ: 0.08, maxX: 0.08, maxZ: 7.52 },
    height: 2.6,
    fadeGroup: 'west',
    isExterior: true,
    windows: [
      { offsetStart: 1.65, length: 1.95, sillY: 0.88, height: 1.25 },
      { offsetStart: 5.15, length: 1.6, sillY: 0.88, height: 1.25 },
    ],
  },
  // South & East cutaway exterior walls (0.45 m)
  {
    id: 'ext-south',
    rect: { minX: 0.0, minZ: 7.52, maxX: 9.6, maxZ: 7.6 },
    height: 0.45,
    isExterior: true,
  },
  {
    id: 'ext-east',
    rect: { minX: 9.52, minZ: 0.08, maxX: 9.6, maxZ: 7.52 },
    height: 0.45,
    isExterior: true,
  },
  // Interior partitions (1.55 m height)
  {
    id: 'int-living-bedroom',
    rect: { minX: 0.08, minZ: 4.16, maxX: 4.04, maxZ: 4.24 },
    height: 1.55,
  },
  // Bedroom <-> Hallway (1.10 m doorway at z ∈ [4.60, 5.70])
  {
    id: 'int-bed-hall-n',
    rect: { minX: 3.96, minZ: 4.2, maxX: 4.04, maxZ: 4.6 },
    height: 1.55,
  },
  {
    id: 'int-bed-hall-s',
    rect: { minX: 3.96, minZ: 5.7, maxX: 4.04, maxZ: 7.52 },
    height: 1.55,
  },
  // Hallway <-> Kitchen (1.10 m doorway at z ∈ [4.60, 5.70])
  {
    id: 'int-hall-kit-n',
    rect: { minX: 5.56, minZ: 4.2, maxX: 5.64, maxZ: 4.6 },
    height: 1.55,
  },
  {
    id: 'int-hall-kit-s',
    rect: { minX: 5.56, minZ: 5.7, maxX: 5.64, maxZ: 7.52 },
    height: 1.55,
  },
  // Dining <-> Kitchen (1.40 m passthrough at x ∈ [6.20, 7.60])
  {
    id: 'int-din-kit-w',
    rect: { minX: 5.6, minZ: 4.16, maxX: 6.2, maxZ: 4.24 },
    height: 1.55,
  },
  {
    id: 'int-din-kit-e',
    rect: { minX: 7.6, minZ: 4.16, maxX: 9.52, maxZ: 4.24 },
    height: 1.55,
  },
];

export const RUGS: RugDef[] = [
  {
    id: 'living-rug',
    rect: { minX: 1.55, minZ: 1.45, maxX: 4.05, maxZ: 3.25 },
    height: 0.008,
    baseHex: '#d9d2c5',
    accentHex: '#b9ae9c',
  },
  {
    id: 'bedroom-rug',
    rect: { minX: 2.35, minZ: 5.25, maxX: 3.45, maxZ: 6.75 },
    height: 0.008,
    baseHex: '#d3d7d6',
    accentHex: '#9eaaa8',
  },
];

export const OBSTACLES: ObstacleDef[] = [
  // PowerDock™ body (approach point is (1.15, 1.10), bay front z=0.50)
  {
    id: 'dock-body',
    kind: 'dock',
    shape: 'rect',
    rect: { ...DOCK_CONFIG.dockBodyRect },
    height: 0.59,
    isDock: true,
    label: 'PowerDock',
  },
  // Living Room
  {
    id: 'tv-console',
    kind: 'tv-console',
    shape: 'rect',
    rect: { minX: 2.15, minZ: 0.08, maxX: 4.55, maxZ: 0.52 },
    height: 0.48,
  },
  {
    id: 'monstera',
    kind: 'monstera',
    shape: 'circle',
    center: { x: 4.95, z: 0.45 },
    radius: 0.22,
    height: 1.05,
  },
  {
    id: 'sofa',
    kind: 'sofa',
    shape: 'rect',
    rect: { minX: 0.1, minZ: 1.48, maxX: 0.98, maxZ: 3.85 },
    height: 0.78,
  },
  {
    id: 'armchair',
    kind: 'armchair',
    shape: 'rect',
    rect: { minX: 4.25, minZ: 2.95, maxX: 5.05, maxZ: 3.75 },
    height: 0.76,
  },
  // Coffee table 4 slim corner legs (top at 0.42 m allows robot underneath)
  {
    id: 'coffee-leg-nw',
    kind: 'coffee-leg',
    shape: 'circle',
    center: { x: 2.2, z: 2.0 },
    radius: 0.035,
    height: 0.4,
  },
  {
    id: 'coffee-leg-ne',
    kind: 'coffee-leg',
    shape: 'circle',
    center: { x: 3.4, z: 2.0 },
    radius: 0.035,
    height: 0.4,
  },
  {
    id: 'coffee-leg-sw',
    kind: 'coffee-leg',
    shape: 'circle',
    center: { x: 2.2, z: 2.65 },
    radius: 0.035,
    height: 0.4,
  },
  {
    id: 'coffee-leg-se',
    kind: 'coffee-leg',
    shape: 'circle',
    center: { x: 3.4, z: 2.65 },
    radius: 0.035,
    height: 0.4,
  },
  {
    id: 'slippers',
    kind: 'slippers',
    shape: 'rect',
    rect: { minX: 4.5, minZ: 1.22, maxX: 4.82, maxZ: 1.48 },
    height: 0.09,
    label: 'Slippers',
  },
  // Dining Area
  {
    id: 'dining-leg-nw',
    kind: 'dining-leg',
    shape: 'circle',
    center: { x: 6.72, z: 1.42 },
    radius: 0.04,
    height: 0.73,
  },
  {
    id: 'dining-leg-ne',
    kind: 'dining-leg',
    shape: 'circle',
    center: { x: 8.48, z: 1.42 },
    radius: 0.04,
    height: 0.73,
  },
  {
    id: 'dining-leg-sw',
    kind: 'dining-leg',
    shape: 'circle',
    center: { x: 6.72, z: 2.58 },
    radius: 0.04,
    height: 0.73,
  },
  {
    id: 'dining-leg-se',
    kind: 'dining-leg',
    shape: 'circle',
    center: { x: 8.48, z: 2.58 },
    radius: 0.04,
    height: 0.73,
  },
  // 4 solid dining chair footprints (prevents chair-leg trapping)
  {
    id: 'dining-chair-nw',
    kind: 'dining-chair',
    shape: 'rect',
    rect: { minX: 6.95, minZ: 0.88, maxX: 7.43, maxZ: 1.34 },
    height: 0.82,
  },
  {
    id: 'dining-chair-ne',
    kind: 'dining-chair',
    shape: 'rect',
    rect: { minX: 7.77, minZ: 0.88, maxX: 8.25, maxZ: 1.34 },
    height: 0.82,
  },
  {
    id: 'dining-chair-sw',
    kind: 'dining-chair',
    shape: 'rect',
    rect: { minX: 6.95, minZ: 2.66, maxX: 7.43, maxZ: 3.12 },
    height: 0.82,
  },
  {
    id: 'dining-chair-se',
    kind: 'dining-chair',
    shape: 'rect',
    rect: { minX: 7.77, minZ: 2.66, maxX: 8.25, maxZ: 3.12 },
    height: 0.82,
  },
  {
    id: 'sideboard',
    kind: 'sideboard',
    shape: 'rect',
    rect: { minX: 9.06, minZ: 0.65, maxX: 9.52, maxZ: 2.35 },
    height: 0.76,
  },
  // Bedroom
  {
    id: 'bed',
    kind: 'bed',
    shape: 'rect',
    rect: { minX: 0.1, minZ: 5.15, maxX: 2.15, maxZ: 6.85 },
    height: 0.52,
  },
  {
    id: 'nightstand-n',
    kind: 'nightstand',
    shape: 'rect',
    rect: { minX: 0.1, minZ: 4.45, maxX: 0.6, maxZ: 4.95 },
    height: 0.48,
  },
  {
    id: 'nightstand-s',
    kind: 'nightstand',
    shape: 'rect',
    rect: { minX: 0.1, minZ: 7.0, maxX: 0.6, maxZ: 7.46 },
    height: 0.48,
  },
  {
    id: 'wardrobe',
    kind: 'wardrobe',
    shape: 'rect',
    rect: { minX: 2.6, minZ: 7.0, maxX: 3.85, maxZ: 7.5 },
    height: 1.9,
  },
  // Hallway
  {
    id: 'shoe-bench',
    kind: 'shoe-bench',
    shape: 'rect',
    rect: { minX: 4.2, minZ: 7.05, maxX: 5.4, maxZ: 7.48 },
    height: 0.44,
  },
  // Kitchen
  {
    id: 'kitchen-east',
    kind: 'kitchen-cabinet',
    shape: 'rect',
    rect: { minX: 8.95, minZ: 4.35, maxX: 9.52, maxZ: 7.5 },
    height: 0.9,
  },
  {
    id: 'kitchen-south',
    kind: 'kitchen-cabinet',
    shape: 'rect',
    rect: { minX: 6.8, minZ: 6.95, maxX: 8.95, maxZ: 7.5 },
    height: 0.9,
  },
  {
    id: 'pet-bowls',
    kind: 'pet-bowls',
    shape: 'rect',
    rect: { minX: 5.9, minZ: 6.72, maxX: 6.38, maxZ: 7.16 },
    height: 0.08,
    label: 'Pet Bowls',
  },
];

// Decorative elevated tabletop bounds (consumed only by 3D scene builders)
export const COFFEE_TABLE_TOP = {
  rect: { minX: 2.15, minZ: 1.95, maxX: 3.45, maxZ: 2.7 },
  topY: 0.42,
  thickness: 0.036,
};

export const DINING_TABLE_TOP = {
  rect: { minX: 6.65, minZ: 1.35, maxX: 8.55, maxZ: 2.65 },
  topY: 0.75,
  thickness: 0.042,
};

export const HEAVY_DIRT_ZONES: HeavyDirtZone[] = [
  { id: 'heavy-living', roomId: 'living', x: 3.2, z: 1.05, radius: 0.34 },
  { id: 'heavy-dining', roomId: 'dining', x: 7.6, z: 3.6, radius: 0.34 },
  { id: 'heavy-kitchen', roomId: 'kitchen', x: 7.45, z: 5.55, radius: 0.38 },
  { id: 'heavy-hallway', roomId: 'hallway', x: 4.8, z: 5.35, radius: 0.34 },
  { id: 'heavy-bedroom', roomId: 'bedroom', x: 2.95, z: 4.78, radius: 0.32 },
];
