import { describe, expect, it } from 'vitest';
import { DOCK_CONFIG, ROOM_CLEAN_ORDER } from '../src/simulation/apartmentLayout';
import {
  planFullApartmentCoverage,
  planRoomCoverage,
} from '../src/simulation/coveragePlanner';
import { OccupancyGrid } from '../src/simulation/occupancyGrid';
import { hasLineOfSight } from '../src/simulation/pathfinding';
import { ROBOT_RADIUS } from '../src/simulation/types';

describe('Coverage planner', () => {
  it('plans perimeter and stripe passes for every room with collision-free segments', () => {
    const grid = new OccupancyGrid();
    for (const roomId of ROOM_CLEAN_ORDER) {
      const wps = planRoomCoverage(grid, roomId, DOCK_CONFIG.approachPoint);
      expect(wps.some((w) => w.mode === 'perimeter')).toBe(true);
      expect(wps.some((w) => w.mode === 'stripe')).toBe(true);
      for (const wp of wps) {
        expect(grid.isWalkableWorld(wp.x, wp.z)).toBe(true);
      }
    }
  });

  it('achieves >= 92% reachable floor coverage across the full apartment with zero wall clipping', () => {
    const grid = new OccupancyGrid();
    const wps = planFullApartmentCoverage(grid, DOCK_CONFIG.approachPoint);
    expect(wps.length).toBeGreaterThan(100);

    // Every room is represented
    const roomsSeen = new Set(wps.map((w) => w.roomId));
    for (const r of ROOM_CLEAN_ORDER) {
      expect(roomsSeen.has(r)).toBe(true);
    }

    // Check every consecutive segment stays walkable and mark cleaned discs along it
    for (let i = 0; i < wps.length; i++) {
      expect(grid.isWalkableWorld(wps[i].x, wps[i].z)).toBe(true);
      if (i > 0) {
        const a = wps[i - 1];
        const b = wps[i];
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        if (dist > 0.08) {
          expect(hasLineOfSight(grid, a, b)).toBe(true);
        }
        const steps = Math.max(1, Math.ceil(dist / 0.05));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          grid.markCleanedDisc(
            a.x + (b.x - a.x) * t,
            a.z + (b.z - a.z) * t,
            ROBOT_RADIUS,
          );
        }
      } else {
        grid.markCleanedDisc(wps[i].x, wps[i].z, ROBOT_RADIUS);
      }
    }

    const stats = grid.getCleanStats();
    expect(stats.cleanedPercent).toBeGreaterThanOrEqual(92);
  });
});
