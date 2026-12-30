import {
  DOCK_CONFIG,
  OBSTACLES,
  ROOMS,
  RUGS,
  WALLS,
} from './apartmentLayout';
import {
  APARTMENT_DEPTH,
  APARTMENT_WIDTH,
  GRID_CELL_SIZE,
  INFLATION_RADIUS,
  Rect,
  RoomId,
} from './types';

function pointInRect(x: number, z: number, r: Rect, pad = 0): boolean {
  return (
    x >= r.minX - pad &&
    x <= r.maxX + pad &&
    z >= r.minZ - pad &&
    z <= r.maxZ + pad
  );
}

function pointToRectDistSq(x: number, z: number, r: Rect): number {
  const dx = Math.max(r.minX - x, 0, x - r.maxX);
  const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
  return dx * dx + dz * dz;
}

const ROOM_INDEX_TO_ID: RoomId[] = [
  'living',
  'dining',
  'kitchen',
  'hallway',
  'bedroom',
];
const ROOM_ID_TO_INDEX: Record<RoomId, number> = {
  living: 0,
  dining: 1,
  kitchen: 2,
  hallway: 3,
  bedroom: 4,
};

export interface RaycastResult {
  hit: boolean;
  distance: number;
  x: number;
  z: number;
}

export interface CleanStats {
  cleanedCells: number;
  totalReachableCells: number;
  cleanedPercent: number;
  cleanedM2: number;
  totalReachableM2: number;
}

export class OccupancyGrid {
  public readonly cols: number;
  public readonly rows: number;
  public readonly cellSize: number;
  public readonly rawBlocked: Uint8Array;
  public readonly cameraBlocked: Uint8Array;
  public readonly walkable: Uint8Array;
  public readonly reachable: Uint8Array;
  public readonly roomGrid: Int8Array;
  public readonly rugGrid: Uint8Array;
  public readonly cleanGrid: Uint8Array;
  /** 0 = unknown, 1 = scanned free space, 2 = scanned wall/obstacle */
  public readonly discoveredGrid: Uint8Array;

  private readonly totalReachableCount: number;
  private cleanedCount = 0;

  constructor(cellSize = GRID_CELL_SIZE) {
    this.cellSize = cellSize;
    this.cols = Math.round(APARTMENT_WIDTH / cellSize);
    this.rows = Math.round(APARTMENT_DEPTH / cellSize);
    const total = this.cols * this.rows;

    this.rawBlocked = new Uint8Array(total);
    this.cameraBlocked = new Uint8Array(total);
    this.walkable = new Uint8Array(total);
    this.reachable = new Uint8Array(total);
    this.roomGrid = new Int8Array(total).fill(-1);
    this.rugGrid = new Uint8Array(total);
    this.cleanGrid = new Uint8Array(total);
    this.discoveredGrid = new Uint8Array(total);

    const inflationSq = INFLATION_RADIUS * INFLATION_RADIUS;

    for (let cz = 0; cz < this.rows; cz++) {
      const z = (cz + 0.5) * cellSize;
      for (let cx = 0; cx < this.cols; cx++) {
        const x = (cx + 0.5) * cellSize;
        const idx = cz * this.cols + cx;

        // Room assignment
        for (const room of ROOMS) {
          if (pointInRect(x, z, room.rect, 0)) {
            this.roomGrid[idx] = ROOM_ID_TO_INDEX[room.id];
            break;
          }
        }

        // Rug assignment
        for (const rug of RUGS) {
          if (pointInRect(x, z, rug.rect, 0)) {
            this.rugGrid[idx] = 1;
            break;
          }
        }

        let blocked = false;
        let camBlocked = false;
        let inflated = false;

        for (const wall of WALLS) {
          const d2 = pointToRectDistSq(x, z, wall.rect);
          if (d2 === 0) {
            blocked = true;
            camBlocked = true;
            inflated = true;
            break;
          }
          if (d2 <= inflationSq) {
            inflated = true;
          }
        }

        if (!blocked) {
          for (const obs of OBSTACLES) {
            if (obs.shape === 'rect') {
              const d2 = pointToRectDistSq(x, z, obs.rect);
              if (d2 === 0) {
                blocked = true;
                if (obs.height >= 0.4) camBlocked = true;
                inflated = true;
                break;
              }
              if (d2 <= inflationSq) {
                inflated = true;
              }
            } else {
              const dx = x - obs.center.x;
              const dz = z - obs.center.z;
              const dist = Math.hypot(dx, dz);
              if (dist <= obs.radius) {
                blocked = true;
                if (obs.height >= 0.4) camBlocked = true;
                inflated = true;
                break;
              }
              if (dist <= obs.radius + INFLATION_RADIUS) {
                inflated = true;
              }
            }
          }
        }

        this.rawBlocked[idx] = blocked ? 1 : 0;
        this.cameraBlocked[idx] = camBlocked ? 1 : 0;
        this.walkable[idx] = inflated ? 0 : 1;
      }
    }

    // BFS flood fill from PowerDock approach point
    const startCell = this.worldToCell(
      DOCK_CONFIG.approachPoint.x,
      DOCK_CONFIG.approachPoint.z,
    );
    let reachCount = 0;
    if (this.isWalkableCell(startCell.cx, startCell.cz)) {
      const queue = new Int32Array(total);
      let head = 0;
      let tail = 0;
      const startIdx = startCell.cz * this.cols + startCell.cx;
      this.reachable[startIdx] = 1;
      queue[tail++] = startIdx;

      while (head < tail) {
        const cur = queue[head++];
        reachCount++;
        const cx = cur % this.cols;
        const cz = (cur - cx) / this.cols;

        if (cx > 0) {
          const n = cur - 1;
          if (this.walkable[n] && !this.reachable[n]) {
            this.reachable[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cx + 1 < this.cols) {
          const n = cur + 1;
          if (this.walkable[n] && !this.reachable[n]) {
            this.reachable[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cz > 0) {
          const n = cur - this.cols;
          if (this.walkable[n] && !this.reachable[n]) {
            this.reachable[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cz + 1 < this.rows) {
          const n = cur + this.cols;
          if (this.walkable[n] && !this.reachable[n]) {
            this.reachable[n] = 1;
            queue[tail++] = n;
          }
        }
      }
    }
    this.totalReachableCount = reachCount;
  }

  public inBounds(cx: number, cz: number): boolean {
    return cx >= 0 && cx < this.cols && cz >= 0 && cz < this.rows;
  }

  public worldToCell(x: number, z: number): { cx: number; cz: number } {
    return {
      cx: Math.floor(x / this.cellSize),
      cz: Math.floor(z / this.cellSize),
    };
  }

  public cellToWorld(cx: number, cz: number): { x: number; z: number } {
    return {
      x: (cx + 0.5) * this.cellSize,
      z: (cz + 0.5) * this.cellSize,
    };
  }

  public isRawBlockedCell(cx: number, cz: number): boolean {
    if (!this.inBounds(cx, cz)) return true;
    return this.rawBlocked[cz * this.cols + cx] === 1;
  }

  public isWalkableCell(cx: number, cz: number): boolean {
    if (!this.inBounds(cx, cz)) return false;
    return this.walkable[cz * this.cols + cx] === 1;
  }

  public isWalkableWorld(x: number, z: number): boolean {
    const { cx, cz } = this.worldToCell(x, z);
    return this.isWalkableCell(cx, cz);
  }

  public isReachableCell(cx: number, cz: number): boolean {
    if (!this.inBounds(cx, cz)) return false;
    return this.reachable[cz * this.cols + cx] === 1;
  }

  public isPointOnRug(x: number, z: number): boolean {
    const { cx, cz } = this.worldToCell(x, z);
    if (!this.inBounds(cx, cz)) return false;
    return this.rugGrid[cz * this.cols + cx] === 1;
  }

  public getRoomAtCell(cx: number, cz: number): RoomId {
    if (!this.inBounds(cx, cz)) return 'living';
    const idx = this.roomGrid[cz * this.cols + cx];
    return idx >= 0 ? ROOM_INDEX_TO_ID[idx] : 'living';
  }

  public getRoomAt(x: number, z: number): RoomId {
    const { cx, cz } = this.worldToCell(x, z);
    return this.getRoomAtCell(cx, cz);
  }

  /**
   * Raycast against raw (uninflated) walls and obstacles using fine marching.
   * Returns exact distance to first solid obstacle hit, or maxDist if clear.
   */
  public raycastRaw(
    ox: number,
    oz: number,
    dirX: number,
    dirZ: number,
    maxDist = 6.5,
  ): RaycastResult {
    const len = Math.hypot(dirX, dirZ) || 1;
    const dx = dirX / len;
    const dz = dirZ / len;
    const step = 0.025;
    let dist = step;

    while (dist <= maxDist) {
      const px = ox + dx * dist;
      const pz = oz + dz * dist;
      const { cx, cz } = this.worldToCell(px, pz);
      if (!this.inBounds(cx, cz) || this.rawBlocked[cz * this.cols + cx] === 1) {
        return { hit: true, distance: dist, x: px, z: pz };
      }
      dist += step;
    }

    return {
      hit: false,
      distance: maxDist,
      x: ox + dx * maxDist,
      z: oz + dz * maxDist,
    };
  }

  /**
   * Raycast against camera-blocking geometry (walls and obstacles >= 0.4 m tall),
   * ignoring low floor clutter like slippers and pet bowls.
   */
  public raycastCamera(
    ox: number,
    oz: number,
    dirX: number,
    dirZ: number,
    maxDist = 6.5,
  ): RaycastResult {
    const len = Math.hypot(dirX, dirZ) || 1;
    const dx = dirX / len;
    const dz = dirZ / len;
    const step = 0.025;
    let dist = step;

    while (dist <= maxDist) {
      const px = ox + dx * dist;
      const pz = oz + dz * dist;
      const { cx, cz } = this.worldToCell(px, pz);
      if (!this.inBounds(cx, cz) || this.cameraBlocked[cz * this.cols + cx] === 1) {
        return { hit: true, distance: dist, x: px, z: pz };
      }
      dist += step;
    }

    return {
      hit: false,
      distance: maxDist,
      x: ox + dx * maxDist,
      z: oz + dz * maxDist,
    };
  }

  /**
   * Find the nearest reachable cell to a world coordinate (used for snapping).
   */
  public findNearestReachable(
    x: number,
    z: number,
    maxSearchRadiusCells = 24,
  ): { cx: number; cz: number } | null {
    const start = this.worldToCell(x, z);
    if (this.isReachableCell(start.cx, start.cz)) return start;

    let best: { cx: number; cz: number } | null = null;
    let bestD2 = Infinity;

    for (let r = 1; r <= maxSearchRadiusCells; r++) {
      let foundAtRadius = false;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const cx = start.cx + dx;
          const cz = start.cz + dz;
          if (!this.isReachableCell(cx, cz)) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = { cx, cz };
            foundAtRadius = true;
          }
        }
      }
      if (foundAtRadius && best) return best;
    }
    return best;
  }

  public markCleanedDisc(x: number, z: number, radius: number): number {
    const minCx = Math.max(0, Math.floor((x - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((x + radius) / this.cellSize));
    const minCz = Math.max(0, Math.floor((z - radius) / this.cellSize));
    const maxCz = Math.min(this.rows - 1, Math.floor((z + radius) / this.cellSize));
    const r2 = radius * radius;
    let newlyCleaned = 0;

    for (let cz = minCz; cz <= maxCz; cz++) {
      const wz = (cz + 0.5) * this.cellSize;
      const dz = wz - z;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const idx = cz * this.cols + cx;
        if (!this.reachable[idx] || this.cleanGrid[idx]) continue;
        const wx = (cx + 0.5) * this.cellSize;
        const dx = wx - x;
        if (dx * dx + dz * dz <= r2) {
          this.cleanGrid[idx] = 1;
          this.cleanedCount++;
          newlyCleaned++;
        }
      }
    }
    return newlyCleaned;
  }

  public getCleanStats(): CleanStats {
    const cellArea = this.cellSize * this.cellSize;
    const totalReachableM2 = this.totalReachableCount * cellArea;
    const cleanedM2 = this.cleanedCount * cellArea;
    const cleanedPercent =
      this.totalReachableCount > 0
        ? Math.min(100, (this.cleanedCount / this.totalReachableCount) * 100)
        : 0;

    return {
      cleanedCells: this.cleanedCount,
      totalReachableCells: this.totalReachableCount,
      cleanedPercent,
      cleanedM2,
      totalReachableM2,
    };
  }

  /** Resets cleaned state while preserving already-discovered LiDAR walls. */
  public resetCleanState(): void {
    this.cleanGrid.fill(0);
    this.cleanedCount = 0;
  }
}
