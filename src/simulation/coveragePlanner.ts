import { HEAVY_DIRT_ZONES, ROOM_CLEAN_ORDER } from './apartmentLayout';
import { OccupancyGrid } from './occupancyGrid';
import { findPath, hasLineOfSight } from './pathfinding';
import {
  GRID_CELL_SIZE,
  LANE_SPACING,
  RoomId,
  Vec2,
  Waypoint,
} from './types';

function cellKey(cx: number, cz: number, cols: number): number {
  return cz * cols + cx;
}

function appendBridged(
  grid: OccupancyGrid,
  out: Waypoint[],
  from: Vec2,
  to: Vec2,
  targetRoom: RoomId,
  targetMode: Waypoint['mode'],
): void {
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  if (dist < 0.03) return;

  if (hasLineOfSight(grid, from, to)) {
    if (out.length === 0) {
      out.push({ x: from.x, z: from.z, roomId: targetRoom, mode: 'transit' });
    }
    out.push({ x: to.x, z: to.z, roomId: targetRoom, mode: targetMode });
    return;
  }

  const bridge = findPath(grid, from, to);
  for (let i = 0; i < bridge.length; i++) {
    const pt = bridge[i];
    if (i === 0 && out.length > 0) {
      const last = out[out.length - 1];
      if (Math.hypot(pt.x - last.x, pt.z - last.z) < 0.06) continue;
    }
    const mode = i === bridge.length - 1 ? targetMode : 'transit';
    out.push({ x: pt.x, z: pt.z, roomId: targetRoom, mode });
  }
}

/**
 * Estimates unit normal pointing INTO free space from a boundary cell so we
 * can orient perimeter chains with walls on the robot's RIGHT flank.
 * With yaw rotation mapping +Z->forward and -X->right:
 * right = (-fz, fx) = -normal  =>  tangent = (-normalZ, normalX).
 */
function getFreeNormal(
  grid: OccupancyGrid,
  cx: number,
  cz: number,
): { nx: number; nz: number } {
  let nx = 0;
  let nz = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      if (grid.isReachableCell(cx + dx, cz + dz)) {
        nx += dx;
        nz += dz;
      } else {
        nx -= dx;
        nz -= dz;
      }
    }
  }
  const len = Math.hypot(nx, nz) || 1;
  return { nx: nx / len, nz: nz / len };
}

function buildPerimeterWaypoints(
  grid: OccupancyGrid,
  roomId: RoomId,
): { chains: Vec2[][]; allBoundaryCells: number[] } {
  const boundarySet = new Set<number>();
  const allBoundaryCells: number[] = [];

  for (let cz = 0; cz < grid.rows; cz++) {
    for (let cx = 0; cx < grid.cols; cx++) {
      const idx = cellKey(cx, cz, grid.cols);
      if (!grid.reachable[idx]) continue;
      if (grid.getRoomAtCell(cx, cz) !== roomId) continue;

      let isEdge = false;
      for (let dz = -1; dz <= 1 && !isEdge; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (
            !grid.isWalkableCell(nx, nz) ||
            grid.getRoomAtCell(nx, nz) !== roomId
          ) {
            isEdge = true;
            break;
          }
        }
      }
      if (isEdge) {
        boundarySet.add(idx);
        allBoundaryCells.push(idx);
      }
    }
  }

  const visited = new Set<number>();
  const chains: Vec2[][] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  // Trace contiguous contour chains keeping walls on the robot's right flank.
  for (const seed of allBoundaryCells) {
    if (visited.has(seed)) continue;

    const rawChain: Vec2[] = [];
    let current = seed;
    let prevDx = 0;
    let prevDz = 0;

    while (true) {
      visited.add(current);
      const cx = current % grid.cols;
      const cz = (current - cx) / grid.cols;
      rawChain.push(grid.cellToWorld(cx, cz));

      const normal = getFreeNormal(grid, cx, cz);
      // Preferred tangent keeps walls on robot's right flank (-X in robot frame)
      const prefX = -normal.nz;
      const prefZ = normal.nx;

      let bestNext = -1;
      let bestScore = -Infinity;
      let bestDx = 0;
      let bestDz = 0;

      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!grid.inBounds(nx, nz)) continue;
        const nIdx = cellKey(nx, nz, grid.cols);
        if (!boundarySet.has(nIdx) || visited.has(nIdx)) continue;
        // Avoid diagonal step cutting a corner
        if (dx !== 0 && dz !== 0) {
          if (
            !grid.isWalkableCell(cx + dx, cz) ||
            !grid.isWalkableCell(cx, cz + dz)
          ) {
            continue;
          }
        }
        const len = Math.hypot(dx, dz);
        const ux = dx / len;
        const uz = dz / len;
        const rightScore = ux * prefX + uz * prefZ;
        const contScore =
          prevDx === 0 && prevDz === 0
            ? 0
            : (ux * prevDx + uz * prevDz) * 0.45;
        const cardBonus = dx === 0 || dz === 0 ? 0.12 : 0;
        const score = rightScore + contScore + cardBonus;

        if (score > bestScore) {
          bestScore = score;
          bestNext = nIdx;
          bestDx = ux;
          bestDz = uz;
        }
      }

      if (bestNext === -1) break;
      prevDx = bestDx;
      prevDz = bestDz;
      current = bestNext;
    }

    if (rawChain.length >= 2) {
      // Subsample/simplify keeping ~0.25m steps and guaranteed LOS
      const simplified: Vec2[] = [rawChain[0]];
      let last = rawChain[0];
      for (let i = 1; i < rawChain.length; i++) {
        const pt = rawChain[i];
        const dist = Math.hypot(pt.x - last.x, pt.z - last.z);
        const isEnd = i === rawChain.length - 1;
        if (!isEnd && dist < 0.22 && hasLineOfSight(grid, last, pt)) continue;
        if (!hasLineOfSight(grid, last, pt) && i > 1) {
          const prev = rawChain[i - 1];
          if (Math.hypot(prev.x - last.x, prev.z - last.z) > 0.04) {
            simplified.push(prev);
            last = prev;
          }
        }
        simplified.push(pt);
        last = pt;
      }
      chains.push(simplified);
    }
  }

  return { chains, allBoundaryCells };
}

interface LaneRun {
  a: Vec2;
  b: Vec2;
  done: boolean;
}

/**
 * Generates parallel boustrophedon cleaning runs across reachable interior cells
 * of a room, ordered greedily from current position to avoid erratic jumping.
 */
function buildStripeRuns(
  grid: OccupancyGrid,
  roomId: RoomId,
  perimeterPts: Vec2[],
): LaneRun[] {
  const rowStep = Math.max(4, Math.floor(LANE_SPACING / GRID_CELL_SIZE)); // 5 cells = 0.25 m
  const runs: LaneRun[] = [];

  // Build quick lookup grid of rows inside room
  const roomRows: number[] = [];
  for (let cz = 0; cz < grid.rows; cz++) {
    for (let cx = 0; cx < grid.cols; cx++) {
      const idx = cellKey(cx, cz, grid.cols);
      if (grid.reachable[idx] && grid.getRoomAtCell(cx, cz) === roomId) {
        roomRows.push(cz);
        break;
      }
    }
  }
  if (roomRows.length === 0) return [];

  const minRow = roomRows[0];
  const maxRow = roomRows[roomRows.length - 1];
  const candidateRows: number[] = [];
  for (let cz = minRow; cz <= maxRow; cz += rowStep) {
    candidateRows.push(cz);
  }
  if (candidateRows[candidateRows.length - 1] !== maxRow) {
    candidateRows.push(maxRow);
  }

  const isNearPerimeter = (wx: number, wz: number): boolean => {
    for (let i = 0; i < perimeterPts.length; i++) {
      const p = perimeterPts[i];
      if (Math.hypot(p.x - wx, p.z - wz) < 0.14) return true;
    }
    return false;
  };

  for (const cz of candidateRows) {
    let cx = 0;
    while (cx < grid.cols) {
      const idx = cellKey(cx, cz, grid.cols);
      if (!grid.reachable[idx] || grid.getRoomAtCell(cx, cz) !== roomId) {
        cx++;
        continue;
      }

      const startCx = cx;
      while (cx < grid.cols) {
        const curIdx = cellKey(cx, cz, grid.cols);
        if (
          !grid.reachable[curIdx] ||
          grid.getRoomAtCell(cx, cz) !== roomId
        ) {
          break;
        }
        cx++;
      }
      const endCx = cx - 1;
      const a = grid.cellToWorld(startCx, cz);
      const b = grid.cellToWorld(endCx, cz);

      // Skip tiny slivers fully covered by perimeter pass
      let anyUncovered = false;
      for (let sx = startCx; sx <= endCx; sx++) {
        const pt = grid.cellToWorld(sx, cz);
        if (!isNearPerimeter(pt.x, pt.z)) {
          anyUncovered = true;
          break;
        }
      }
      if (anyUncovered) {
        runs.push({ a, b, done: false });
      }
    }
  }

  return runs;
}

/**
 * Plans complete perimeter + parallel boustrophedon coverage for a single room.
 */
export function planRoomCoverage(
  grid: OccupancyGrid,
  roomId: RoomId,
  startPos: Vec2,
): Waypoint[] {
  const waypoints: Waypoint[] = [];
  let cursor: Vec2 = { x: startPos.x, z: startPos.z };

  // 1) Perimeter contour chains (walls kept on robot's right flank)
  const { chains, allBoundaryCells } = buildPerimeterWaypoints(grid, roomId);
  const remainingChains = chains.slice();
  while (remainingChains.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remainingChains.length; i++) {
      const first = remainingChains[i][0];
      const d = Math.hypot(first.x - cursor.x, first.z - cursor.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const chain = remainingChains.splice(bestIdx, 1)[0];
    appendBridged(grid, waypoints, cursor, chain[0], roomId, 'perimeter');
    cursor = chain[0];
    for (let i = 1; i < chain.length; i++) {
      appendBridged(grid, waypoints, cursor, chain[i], roomId, 'perimeter');
      cursor = chain[i];
    }
  }

  // 2) Parallel boustrophedon stripe runs ordered cleanly by nearest endpoint
  const denseBoundaryPts = allBoundaryCells.map((idx) => {
    const cx = idx % grid.cols;
    const cz = (idx - cx) / grid.cols;
    return grid.cellToWorld(cx, cz);
  });
  const runs = buildStripeRuns(grid, roomId, denseBoundaryPts);
  let remaining = runs.length;

  while (remaining > 0) {
    let bestRun: LaneRun | null = null;
    let forward = true;
    let bestCost = Infinity;

    for (const run of runs) {
      if (run.done) continue;
      const dA = Math.hypot(run.a.x - cursor.x, run.a.z - cursor.z);
      const dB = Math.hypot(run.b.x - cursor.x, run.b.z - cursor.z);
      // Light preference for staying on nearby rows for crisp visual stripes
      const rowPenaltyA = Math.abs(run.a.z - cursor.z) * 0.65;
      const rowPenaltyB = Math.abs(run.b.z - cursor.z) * 0.65;
      if (dA + rowPenaltyA < bestCost) {
        bestCost = dA + rowPenaltyA;
        bestRun = run;
        forward = true;
      }
      if (dB + rowPenaltyB < bestCost) {
        bestCost = dB + rowPenaltyB;
        bestRun = run;
        forward = false;
      }
    }

    if (!bestRun) break;
    bestRun.done = true;
    remaining--;

    const entry = forward ? bestRun.a : bestRun.b;
    const exit = forward ? bestRun.b : bestRun.a;
    appendBridged(grid, waypoints, cursor, entry, roomId, 'transit');
    cursor = entry;
    appendBridged(grid, waypoints, cursor, exit, roomId, 'stripe');
    cursor = exit;
  }

  return waypoints;
}

/**
 * Plans full apartment coverage room-by-room, optionally rotating the order
 * so cleaning begins with startRoomId (used by Reset Mess mid-run).
 */
export function planFullApartmentCoverage(
  grid: OccupancyGrid,
  startPos: Vec2,
  startRoomId?: RoomId,
): Waypoint[] {
  const order = [...ROOM_CLEAN_ORDER];
  if (startRoomId) {
    const startIndex = order.indexOf(startRoomId);
    if (startIndex > 0) {
      order.splice(0, 0, ...order.splice(startIndex));
    }
  }

  const all: Waypoint[] = [];
  let cursor: Vec2 = { x: startPos.x, z: startPos.z };

  for (const roomId of order) {
    const roomWps = planRoomCoverage(grid, roomId, cursor);
    if (roomWps.length === 0) continue;

    if (all.length > 0) {
      const last = all[all.length - 1];
      appendBridged(grid, all, last, roomWps[0], roomId, 'transit');
      all.push(...roomWps.slice(1));
    } else {
      all.push(...roomWps);
    }
    const end = all[all.length - 1];
    cursor = { x: end.x, z: end.z };
  }

  return all;
}

/**
 * Generates an alternating horizontal spot-cleaning sweep over remaining dirty
 * cells in a heavy-dirt zone, ending outside zone.radius + 0.30 m so the next
 * pass lock is released cleanly.
 */
export function planHeavyZonePass(
  grid: OccupancyGrid,
  startPos: Vec2,
  zoneIdx: number,
): Waypoint[] {
  const zone = HEAVY_DIRT_ZONES[zoneIdx];
  if (!zone) return [];

  const status = grid.getHeavyZoneStatus(zoneIdx);
  if (status.dirty === 0) return [];

  const rowMap = new Map<number, { minCx: number; maxCx: number }>();
  for (let i = 0; i < status.cells.length; i++) {
    const idx = status.cells[i];
    if (grid.dirtGrid[idx] <= 0) continue;
    const cx = idx % grid.cols;
    const cz = (idx - cx) / grid.cols;
    const existing = rowMap.get(cz);
    if (!existing) {
      rowMap.set(cz, { minCx: cx, maxCx: cx });
    } else {
      if (cx < existing.minCx) existing.minCx = cx;
      if (cx > existing.maxCx) existing.maxCx = cx;
    }
  }

  const rows = Array.from(rowMap.keys()).sort((a, b) => a - b);
  if (rows.length === 0) return [];

  const selectedRows: number[] = [];
  for (let i = 0; i < rows.length; i += 3) {
    selectedRows.push(rows[i]);
  }
  const lastRow = rows[rows.length - 1];
  if (selectedRows[selectedRows.length - 1] !== lastRow) {
    selectedRows.push(lastRow);
  }

  const out: Waypoint[] = [];
  let cursor: Vec2 = { x: startPos.x, z: startPos.z };
  let goRight = true;

  for (const cz of selectedRows) {
    const bounds = rowMap.get(cz)!;
    let startCx = bounds.minCx;
    let endCx = bounds.maxCx;

    // Pad up to 2 walkable cells outward so the central intake crosses cleanly
    for (let pad = 0; pad < 2; pad++) {
      if (grid.isWalkableCell(startCx - 1, cz)) startCx--;
      else break;
    }
    for (let pad = 0; pad < 2; pad++) {
      if (grid.isWalkableCell(endCx + 1, cz)) endCx++;
      else break;
    }

    const leftPt = grid.cellToWorld(startCx, cz);
    const rightPt = grid.cellToWorld(endCx, cz);
    const entry = goRight ? leftPt : rightPt;
    const exit = goRight ? rightPt : leftPt;
    goRight = !goRight;

    appendBridged(grid, out, cursor, entry, zone.roomId, 'spot');
    cursor = entry;
    appendBridged(grid, out, cursor, exit, zone.roomId, 'spot');
    cursor = exit;
  }

  // Exit outside zone.radius + 0.30 m so heavyVisitedThisPass unlocks cleanly
  const exitRadius = zone.radius + 0.36;
  let bestExit: Vec2 | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const ex = zone.x + Math.cos(angle) * exitRadius;
    const ez = zone.z + Math.sin(angle) * exitRadius;
    if (!grid.isWalkableWorld(ex, ez)) continue;
    const cell = grid.worldToCell(ex, ez);
    if (!grid.isReachableCell(cell.cx, cell.cz)) continue;
    const d = Math.hypot(ex - cursor.x, ez - cursor.z);
    if (d < bestDist) {
      bestDist = d;
      bestExit = { x: ex, z: ez };
    }
  }
  if (bestExit) {
    appendBridged(grid, out, cursor, bestExit, zone.roomId, 'spot');
  }

  return out;
}
