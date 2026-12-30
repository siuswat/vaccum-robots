import { describe, expect, it } from 'vitest';
import {
  DOCK_CONFIG,
  OBSTACLES,
  ROOMS,
  RUGS,
  WALLS,
} from '../src/simulation/apartmentLayout';
import { OccupancyGrid } from '../src/simulation/occupancyGrid';
import {
  APARTMENT_DEPTH,
  APARTMENT_WIDTH,
  GRID_CELL_SIZE,
} from '../src/simulation/types';

describe('OccupancyGrid and apartmentLayout', () => {
  it('initializes with expected dimensions', () => {
    const grid = new OccupancyGrid();
    expect(grid.cols).toBe(Math.round(APARTMENT_WIDTH / GRID_CELL_SIZE));
    expect(grid.rows).toBe(Math.round(APARTMENT_DEPTH / GRID_CELL_SIZE));
    expect(WALLS.length).toBeGreaterThanOrEqual(8);
    expect(ROOMS.length).toBe(5);
    expect(RUGS.length).toBe(2);
    expect(OBSTACLES.some((o) => o.isDock)).toBe(true);
  });

  it('keeps dock approach, room centers, doorways, and under coffee table walkable and reachable', () => {
    const grid = new OccupancyGrid();
    const keyPoints = [
      DOCK_CONFIG.approachPoint,
      // room open centers
      { x: 2.8, z: 1.1 }, // living north open
      { x: 2.8, z: 2.325 }, // under coffee table center
      { x: 7.6, z: 3.65 }, // dining south open
      { x: 4.8, z: 5.5 }, // hallway center
      { x: 2.9, z: 5.8 }, // bedroom bedside runner
      { x: 7.2, z: 5.6 }, // kitchen center
      // doorway midpoints
      { x: 4.0, z: 5.15 }, // bedroom <-> hallway
      { x: 5.6, z: 5.15 }, // hallway <-> kitchen
      { x: 6.9, z: 4.2 }, // dining <-> kitchen
    ];

    for (const pt of keyPoints) {
      expect(grid.isWalkableWorld(pt.x, pt.z)).toBe(true);
      const cell = grid.worldToCell(pt.x, pt.z);
      expect(grid.isReachableCell(cell.cx, cell.cz)).toBe(true);
    }
  });

  it('blocks interior of walls, dock body, sofa, bed, and solid dining chairs', () => {
    const grid = new OccupancyGrid();
    const blockedPoints = [
      { x: 0.04, z: 2.0 }, // west wall
      { x: 2.0, z: 0.04 }, // north wall
      { x: 1.15, z: 0.25 }, // dock body
      { x: 0.5, z: 2.6 }, // sofa
      { x: 1.1, z: 6.0 }, // bed
      { x: 7.19, z: 1.1 }, // dining chair north-west
      { x: 8.01, z: 2.9 }, // dining chair south-east
      { x: 9.2, z: 6.0 }, // kitchen east cabinets
      { x: 6.14, z: 6.94 }, // pet bowls
    ];
    for (const p of blockedPoints) {
      expect(grid.isWalkableWorld(p.x, p.z)).toBe(false);
    }
  });

  it('accurately detects rugs and room IDs', () => {
    const grid = new OccupancyGrid();
    expect(grid.isPointOnRug(2.8, 2.3)).toBe(true);
    expect(grid.isPointOnRug(2.85, 6.0)).toBe(true);
    expect(grid.isPointOnRug(7.2, 5.6)).toBe(false);
    expect(grid.isPointOnRug(1.15, 1.1)).toBe(false);

    expect(grid.getRoomAt(1.5, 1.5)).toBe('living');
    expect(grid.getRoomAt(7.5, 1.5)).toBe('dining');
    expect(grid.getRoomAt(7.5, 5.5)).toBe('kitchen');
    expect(grid.getRoomAt(4.8, 5.5)).toBe('hallway');
    expect(grid.getRoomAt(2.5, 5.5)).toBe('bedroom');
  });

  it('raycasts straight to the north wall from dock approach', () => {
    const grid = new OccupancyGrid();
    // Directly to north wall at x = 2.0 (avoiding dock body at x=1.15)
    const hit = grid.raycastRaw(1.8, 1.1, 0, -1, 5.0);
    expect(hit.hit).toBe(true);
    expect(hit.distance).toBeGreaterThan(0.9);
    expect(hit.distance).toBeLessThan(1.12);
    expect(hit.z).toBeLessThan(0.15);
  });

  it('raycastCamera ignores low floor clutter (slippers, pet bowls) while hitting walls and sofa', () => {
    const grid = new OccupancyGrid();
    // Slippers at (4.65, 1.35) are 0.09 m tall — camera ray passes right through toward north wall
    const overSlippers = grid.raycastCamera(4.65, 1.8, 0, -1, 3.0);
    expect(overSlippers.hit).toBe(true);
    expect(overSlippers.z).toBeLessThan(0.15);

    // Pet bowls at (6.14, 6.94) are 0.08 m tall — camera ray passes over them to south wall
    const overBowls = grid.raycastCamera(6.14, 6.2, 0, 1, 2.0);
    expect(overBowls.hit).toBe(true);
    expect(overBowls.z).toBeGreaterThan(7.45);

    // Sofa (0.78 m tall) at x ∈ [0.1, 0.98], z ∈ [1.48, 3.85] blocks camera rays
    const hitSofa = grid.raycastCamera(1.6, 2.6, -1, 0, 2.0);
    expect(hitSofa.hit).toBe(true);
    expect(hitSofa.x).toBeGreaterThan(0.88);
    expect(hitSofa.x).toBeLessThan(1.06);
  });

  it('tracks cleaning stats and preserves discovered walls across resetCleanState', () => {
    const grid = new OccupancyGrid();
    const cell = grid.worldToCell(2.0, 0.05);
    grid.discoveredGrid[cell.cz * grid.cols + cell.cx] = 2;

    const before = grid.getCleanStats();
    expect(before.cleanedPercent).toBe(0);
    expect(before.totalReachableM2).toBeGreaterThan(25);

    const newlyCleaned = grid.markCleanedDisc(2.8, 1.1, 0.175);
    expect(newlyCleaned).toBeGreaterThan(0);
    const after = grid.getCleanStats();
    expect(after.cleanedPercent).toBeGreaterThan(0);
    expect(after.cleanedM2).toBeGreaterThan(0);

    grid.resetCleanState();
    const resetStats = grid.getCleanStats();
    expect(resetStats.cleanedPercent).toBe(0);
    expect(grid.discoveredGrid[cell.cz * grid.cols + cell.cx]).toBe(2);
  });
});
