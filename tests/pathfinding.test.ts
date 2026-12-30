import { describe, expect, it } from 'vitest';
import { DOCK_CONFIG } from '../src/simulation/apartmentLayout';
import { scanLidar } from '../src/simulation/lidar';
import { OccupancyGrid } from '../src/simulation/occupancyGrid';
import { findPath, hasLineOfSight } from '../src/simulation/pathfinding';

describe('A* pathfinding and LiDAR', () => {
  it('finds collision-free paths from every room and under coffee table back to dock approach', () => {
    const grid = new OccupancyGrid();
    const starts = [
      { x: 2.8, z: 2.325 }, // under coffee table
      { x: 7.6, z: 3.65 }, // dining
      { x: 7.2, z: 5.6 }, // kitchen
      { x: 4.8, z: 5.5 }, // hallway
      { x: 2.9, z: 5.8 }, // bedroom
    ];

    for (const start of starts) {
      const path = findPath(grid, start, DOCK_CONFIG.approachPoint);
      expect(path.length).toBeGreaterThanOrEqual(2);
      expect(Math.hypot(path[path.length - 1].x - DOCK_CONFIG.approachPoint.x, path[path.length - 1].z - DOCK_CONFIG.approachPoint.z)).toBeLessThan(0.12);

      for (let i = 0; i < path.length; i++) {
        expect(grid.isWalkableWorld(path[i].x, path[i].z)).toBe(true);
        if (i > 0) {
          expect(hasLineOfSight(grid, path[i - 1], path[i])).toBe(true);
        }
      }
    }
  });

  it('snaps gracefully when start or goal lies inside wall inflation zone', () => {
    const grid = new OccupancyGrid();
    const nearWall = { x: 0.14, z: 0.8 };
    const path = findPath(grid, nearWall, DOCK_CONFIG.approachPoint);
    expect(path.length).toBeGreaterThanOrEqual(2);
    for (const pt of path) {
      expect(grid.isWalkableWorld(pt.x, pt.z)).toBe(true);
    }
  });

  it('populates discoveredGrid with free and wall cells during LiDAR scan', () => {
    const grid = new OccupancyGrid();
    const hits = scanLidar(grid, { x: 1.8, z: 1.1, yaw: 0 }, 72, 6.5);
    expect(hits.length).toBe(72);

    let freeCount = 0;
    let wallCount = 0;
    for (let i = 0; i < grid.discoveredGrid.length; i++) {
      if (grid.discoveredGrid[i] === 1) freeCount++;
      else if (grid.discoveredGrid[i] === 2) wallCount++;
    }
    expect(freeCount).toBeGreaterThan(200);
    expect(wallCount).toBeGreaterThan(20);
  });
});
