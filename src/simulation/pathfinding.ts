import { OccupancyGrid } from './occupancyGrid';
import { Vec2 } from './types';

/**
 * Checks straight-line walkability by fine sampling along the segment.
 */
export function hasLineOfSight(grid: OccupancyGrid, a: Vec2, b: Vec2): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return grid.isWalkableWorld(a.x, a.z);

  const step = 0.025;
  const steps = Math.max(1, Math.ceil(dist / step));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!grid.isWalkableWorld(a.x + dx * t, a.z + dz * t)) {
      return false;
    }
  }
  return true;
}

class MinHeap {
  private readonly nodes: number[] = [];
  private readonly priorities: number[] = [];

  public get size(): number {
    return this.nodes.length;
  }

  public push(node: number, priority: number): void {
    const idx = this.nodes.length;
    this.nodes.push(node);
    this.priorities.push(priority);
    this.bubbleUp(idx);
  }

  public pop(): number {
    const top = this.nodes[0];
    const lastNode = this.nodes.pop()!;
    const lastPrio = this.priorities.pop()!;
    if (this.nodes.length > 0) {
      this.nodes[0] = lastNode;
      this.priorities[0] = lastPrio;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(i: number): void {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.priorities[i] >= this.priorities[parent]) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  private sinkDown(i: number): void {
    const n = this.nodes.length;
    while (true) {
      let smallest = i;
      const left = i * 2 + 1;
      const right = left + 1;
      if (left < n && this.priorities[left] < this.priorities[smallest]) {
        smallest = left;
      }
      if (right < n && this.priorities[right] < this.priorities[smallest]) {
        smallest = right;
      }
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }

  private swap(a: number, b: number): void {
    const tn = this.nodes[a];
    this.nodes[a] = this.nodes[b];
    this.nodes[b] = tn;
    const tp = this.priorities[a];
    this.priorities[a] = this.priorities[b];
    this.priorities[b] = tp;
  }
}

const NEIGHBORS = [
  { dx: 1, dz: 0, cost: 1.0 },
  { dx: -1, dz: 0, cost: 1.0 },
  { dx: 0, dz: 1, cost: 1.0 },
  { dx: 0, dz: -1, cost: 1.0 },
  { dx: 1, dz: 1, cost: Math.SQRT2 },
  { dx: 1, dz: -1, cost: Math.SQRT2 },
  { dx: -1, dz: 1, cost: Math.SQRT2 },
  { dx: -1, dz: -1, cost: Math.SQRT2 },
];

/**
 * Greedy string-pulling path smoothing ensuring every kept segment maintains
 * strict collision-free line of sight.
 */
function smoothPath(grid: OccupancyGrid, raw: Vec2[]): Vec2[] {
  if (raw.length <= 2) return raw;
  const result: Vec2[] = [raw[0]];
  let anchor = 0;

  while (anchor < raw.length - 1) {
    let farthest = anchor + 1;
    for (let probe = raw.length - 1; probe > anchor + 1; probe--) {
      if (hasLineOfSight(grid, raw[anchor], raw[probe])) {
        farthest = probe;
        break;
      }
    }
    result.push(raw[farthest]);
    anchor = farthest;
  }
  return result;
}

/**
 * 8-connected A* pathfinding over the inflated occupancy grid with
 * corner-cut prevention, nearest-reachable snapping, and LOS smoothing.
 */
export function findPath(
  grid: OccupancyGrid,
  start: Vec2,
  goal: Vec2,
): Vec2[] {
  const sCell = grid.findNearestReachable(start.x, start.z);
  const gCell = grid.findNearestReachable(goal.x, goal.z);
  if (!sCell || !gCell) return [];

  const sWorld = grid.cellToWorld(sCell.cx, sCell.cz);
  const gWorld = grid.cellToWorld(gCell.cx, gCell.cz);

  if (sCell.cx === gCell.cx && sCell.cz === gCell.cz) {
    return [sWorld, gWorld];
  }

  if (hasLineOfSight(grid, sWorld, gWorld)) {
    return [sWorld, gWorld];
  }

  const total = grid.cols * grid.rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const heap = new MinHeap();

  const startIdx = sCell.cz * grid.cols + sCell.cx;
  const goalIdx = gCell.cz * grid.cols + gCell.cx;

  gScore[startIdx] = 0;
  const h0 = Math.hypot(gCell.cx - sCell.cx, gCell.cz - sCell.cz);
  heap.push(startIdx, h0);

  let found = false;
  while (heap.size > 0) {
    const current = heap.pop();
    if (closed[current]) continue;
    closed[current] = 1;

    if (current === goalIdx) {
      found = true;
      break;
    }

    const cx = current % grid.cols;
    const cz = (current - cx) / grid.cols;

    for (const n of NEIGHBORS) {
      const nx = cx + n.dx;
      const nz = cz + n.dz;
      if (!grid.isWalkableCell(nx, nz)) continue;

      // Prevent diagonal corner cutting through inflated obstacles
      if (n.dx !== 0 && n.dz !== 0) {
        if (!grid.isWalkableCell(cx + n.dx, cz) || !grid.isWalkableCell(cx, cz + n.dz)) {
          continue;
        }
      }

      const nIdx = nz * grid.cols + nx;
      if (closed[nIdx]) continue;

      const tentative = gScore[current] + n.cost;
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentative;
        const h = Math.hypot(gCell.cx - nx, gCell.cz - nz);
        heap.push(nIdx, tentative + h * 1.001);
      }
    }
  }

  if (!found) return [];

  const raw: Vec2[] = [];
  let trace = goalIdx;
  while (trace !== -1) {
    const cx = trace % grid.cols;
    const cz = (trace - cx) / grid.cols;
    raw.push(grid.cellToWorld(cx, cz));
    trace = cameFrom[trace];
  }
  raw.reverse();

  return smoothPath(grid, raw);
}
