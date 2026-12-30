import { describe, expect, it } from 'vitest';
import { DOCK_CONFIG, ROOM_CLEAN_ORDER } from '../src/simulation/apartmentLayout';
import { OccupancyGrid } from '../src/simulation/occupancyGrid';
import { RobotController } from '../src/simulation/robotController';
import {
  BASE_SPEED_MPS,
  MOP_LIFT_MM,
  MOP_MAX_EXTEND,
  ROBOT_RADIUS,
  SIDE_BRUSH_MAX_EXTEND,
} from '../src/simulation/types';

function advance(ctrl: RobotController, seconds: number, stepDt = 0.04) {
  let elapsed = 0;
  let lastEvent: string | null = null;
  while (elapsed < seconds) {
    const dt = Math.min(stepDt, seconds - elapsed);
    const res = ctrl.step(dt);
    if (res.transitionEvent) lastEvent = res.transitionEvent;
    elapsed += dt;
  }
  return lastEvent;
}

describe('RobotController', () => {
  it('keeps battery locked at 100% across all lifecycle states and supports pause/resume fidelity', () => {
    const grid = new OccupancyGrid();
    const ctrl = new RobotController(grid);

    expect(ctrl.getSnapshot().state).toBe('DOCKED_IDLE');
    expect(ctrl.getSnapshot().batteryPercent).toBe(100);
    expect(ctrl.pause()).toBe(false);
    expect(ctrl.goHome()).toBe(false);

    expect(ctrl.start()).toBe(true);
    expect(ctrl.getSnapshot().state).toBe('UNDOCKING');
    expect(ctrl.getSnapshot().batteryPercent).toBe(100);

    // Advance until cleaning
    for (let i = 0; i < 200; i++) {
      ctrl.step(0.04);
      expect(ctrl.getSnapshot().batteryPercent).toBe(100);
      if (ctrl.getSnapshot().state === 'CLEANING') break;
    }
    expect(ctrl.getSnapshot().state).toBe('CLEANING');

    // Move a bit while cleaning then pause
    advance(ctrl, 2.0);
    expect(ctrl.pause()).toBe(true);
    const pausedSnap = ctrl.getSnapshot();
    expect(pausedSnap.state).toBe('PAUSED');
    expect(pausedSnap.pausedFromState).toBe('CLEANING');
    expect(pausedSnap.batteryPercent).toBe(100);

    // Stepping while paused must freeze position & clean percent
    const resWhilePaused = ctrl.step(0.05);
    expect(resWhilePaused.cleanEvent).toBeNull();
    advance(ctrl, 1.5);
    expect(ctrl.getSnapshot().pose.x).toBeCloseTo(pausedSnap.pose.x, 6);
    expect(ctrl.getSnapshot().pose.z).toBeCloseTo(pausedSnap.pose.z, 6);
    expect(ctrl.getSnapshot().cleanedPercent).toBeCloseTo(
      pausedSnap.cleanedPercent,
      6,
    );

    // Resume from pause restores exact CLEANING state without jumping
    expect(ctrl.start()).toBe(true);
    expect(ctrl.getSnapshot().state).toBe('CLEANING');
    expect(ctrl.getSnapshot().pose.x).toBeCloseTo(pausedSnap.pose.x, 6);
    expect(ctrl.getSnapshot().pose.z).toBeCloseTo(pausedSnap.pose.z, 6);
  });

  it('returns home cleanly from cleaning, paused, and undocking, runs dock maintenance, and can be interrupted by Start', () => {
    const grid = new OccupancyGrid();
    const ctrl = new RobotController(grid);
    ctrl.setSpeedMultiplier(4);

    // Home from UNDOCKING right on the ramp backs straight into DOCKING
    ctrl.start();
    ctrl.step(0.04);
    expect(ctrl.getSnapshot().state).toBe('UNDOCKING');
    expect(ctrl.goHome()).toBe(true);
    expect(ctrl.getSnapshot().state).toBe('DOCKING');

    const phasesSeen = new Set<string>();
    for (let i = 0; i < 800; i++) {
      ctrl.step(0.04);
      const snap = ctrl.getSnapshot();
      expect(snap.batteryPercent).toBe(100);
      if (snap.state === 'DOCK_MAINTENANCE') {
        phasesSeen.add(snap.dockPhase);
      }
      if (snap.state === 'DOCKED_IDLE' && i > 10) break;
    }
    expect(ctrl.getSnapshot().state).toBe('DOCKED_IDLE');
    expect(ctrl.getSnapshot().pose.x).toBeCloseTo(DOCK_CONFIG.dockedPose.x, 2);
    expect(ctrl.getSnapshot().pose.z).toBeCloseTo(DOCK_CONFIG.dockedPose.z, 2);
    expect(phasesSeen.has('AUTO_EMPTY')).toBe(true);
    expect(phasesSeen.has('MOP_WASH')).toBe(true);
    expect(phasesSeen.has('HOT_AIR_DRY')).toBe(true);

    // Home from PAUSED during CLEANING enters RETURNING_HOME and reaches DOCK_MAINTENANCE
    ctrl.start();
    advance(ctrl, 2.0);
    ctrl.pause();
    expect(ctrl.getSnapshot().state).toBe('PAUSED');
    expect(ctrl.goHome()).toBe(true);
    expect(ctrl.getSnapshot().state).toBe('RETURNING_HOME');
    for (let i = 0; i < 600; i++) {
      ctrl.step(0.04);
      if (ctrl.getSnapshot().state === 'DOCK_MAINTENANCE') break;
    }
    expect(ctrl.getSnapshot().state).toBe('DOCK_MAINTENANCE');
    // Interrupt maintenance mid-way with Start
    expect(ctrl.start()).toBe(true);
    expect(ctrl.getSnapshot().state).toBe('UNDOCKING');
  });

  it('activates mop lift + suction boost on carpet and clamps arm extension strictly inside wall clearance', () => {
    const grid = new OccupancyGrid();
    const ctrl = new RobotController(grid);
    ctrl.setSpeedMultiplier(4);
    ctrl.start();

    let sawCarpetLift = false;
    let sawEdgeExtend = false;
    let maxObservedLift = 0;

    for (let i = 0; i < 2000; i++) {
      ctrl.step(0.04);
      const snap = ctrl.getSnapshot();
      if (snap.state !== 'CLEANING') continue;

      if (snap.onRug && snap.actuators.mopLiftMm >= MOP_LIFT_MM - 0.5) {
        sawCarpetLift = true;
        expect(snap.actuators.suctionBoost).toBe(true);
        expect(snap.actuators.wetMopActive).toBe(false);
      }
      if (snap.actuators.mopLiftMm > maxObservedLift) {
        maxObservedLift = snap.actuators.mopLiftMm;
      }

      if (snap.actuators.sideBrushExtend > 0.01 && snap.actuators.mopExtend > 0.01) {
        sawEdgeExtend = true;
        const maxAllowable = Math.max(
          0,
          snap.actuators.rightWallDist - ROBOT_RADIUS - 0.002,
        );
        expect(snap.actuators.sideBrushExtend).toBeLessThanOrEqual(
          Math.min(SIDE_BRUSH_MAX_EXTEND, maxAllowable) + 0.003,
        );
        expect(snap.actuators.mopExtend).toBeLessThanOrEqual(
          Math.min(MOP_MAX_EXTEND, maxAllowable) + 0.003,
        );
      }

      if (sawCarpetLift && sawEdgeExtend) break;
    }

    expect(sawCarpetLift).toBe(true);
    expect(sawEdgeExtend).toBe(true);
    expect(maxObservedLift).toBeGreaterThanOrEqual(MOP_LIFT_MM - 0.5);
  });

  // Review Focus 1: Tab-switch dt spike
  it('clamps huge dt spikes so robot never teleports or leaves walkable space', () => {
    const grid = new OccupancyGrid();
    const ctrl = new RobotController(grid);
    ctrl.setSpeedMultiplier(4);
    ctrl.start();
    advance(ctrl, 1.5);
    const before = { ...ctrl.getSnapshot().pose };

    ctrl.step(10.0);
    const after = ctrl.getSnapshot().pose;
    const displacement = Math.hypot(after.x - before.x, after.z - before.z);
    // Max clamped displacement for 0.05s at 4x speed is 0.05 * 0.45 * 4 = 0.09 m
    expect(displacement).toBeLessThanOrEqual(0.05 * BASE_SPEED_MPS * 4 + 0.005);
    if (ctrl.getSnapshot().state === 'CLEANING') {
      expect(grid.isWalkableWorld(after.x, after.z)).toBe(true);
    }
  });

  // Review Focus 2: Reset Mess mid-clean / paused / docked
  it('handles Reset Mess cleanly in docked, cleaning, and paused states while keeping discovered walls', () => {
    const grid = new OccupancyGrid();
    const ctrl = new RobotController(grid);
    ctrl.setSpeedMultiplier(4);

    // Docked reset stays docked
    ctrl.resetMess();
    expect(ctrl.getSnapshot().state).toBe('DOCKED_IDLE');
    expect(ctrl.getSnapshot().cleanedPercent).toBe(0);

    // Cleaning reset zeroes percent, preserves discovered walls, continues cleaning
    ctrl.start();
    advance(ctrl, 4.0);
    expect(ctrl.getSnapshot().cleanedPercent).toBeGreaterThan(0);
    let wallCountBefore = 0;
    for (let i = 0; i < grid.discoveredGrid.length; i++) {
      if (grid.discoveredGrid[i] === 2) wallCountBefore++;
    }
    expect(wallCountBefore).toBeGreaterThan(0);

    ctrl.resetMess();
    expect(ctrl.getSnapshot().cleanedPercent).toBe(0);
    expect(ctrl.getSnapshot().state).toBe('CLEANING');
    let wallCountAfter = 0;
    for (let i = 0; i < grid.discoveredGrid.length; i++) {
      if (grid.discoveredGrid[i] === 2) wallCountAfter++;
    }
    expect(wallCountAfter).toBe(wallCountBefore);

    // Paused reset stays paused and zeroes percent
    ctrl.pause();
    advance(ctrl, 0.2);
    ctrl.resetMess();
    expect(ctrl.getSnapshot().state).toBe('PAUSED');
    expect(ctrl.getSnapshot().cleanedPercent).toBe(0);
  });

  // Review Focus 3: Rapid control hammering
  it('remains consistent under rapid control hammering and docks cleanly on goHome', () => {
    const grid = new OccupancyGrid();
    const ctrl = new RobotController(grid);

    for (let i = 0; i < 40; i++) {
      ctrl.start();
      ctrl.setSpeedMultiplier((i % 3 === 0 ? 1 : i % 3 === 1 ? 2 : 4) as 1 | 2 | 4);
      ctrl.step(0.03);
      ctrl.pause();
      ctrl.step(0.02);
      if (i % 5 === 0) ctrl.goHome();
      ctrl.step(0.03);
    }

    ctrl.setSpeedMultiplier(4);
    ctrl.goHome();
    for (let i = 0; i < 1200; i++) {
      ctrl.step(0.05);
      if (ctrl.getSnapshot().state === 'DOCKED_IDLE') break;
    }
    expect(ctrl.getSnapshot().state).toBe('DOCKED_IDLE');
    expect(ctrl.getSnapshot().batteryPercent).toBe(100);
  });

  // Review Focus 4 & 5: Full autonomous end-to-end clean + second run after completion
  it('completes a full autonomous clean across all 5 rooms with >= 90% coverage, zero clipping, auto-docks, and supports a second run', () => {
    const grid = new OccupancyGrid();
    const ctrl = new RobotController(grid);
    ctrl.setSpeedMultiplier(4);
    ctrl.start();

    const visited = new Set<string>();
    let dockedAfterRun = false;

    for (let i = 0; i < 12000; i++) {
      ctrl.step(0.05);
      const snap = ctrl.getSnapshot();
      expect(snap.batteryPercent).toBe(100);
      if (snap.state === 'CLEANING' || snap.state === 'RETURNING_HOME') {
        expect(grid.isWalkableWorld(snap.pose.x, snap.pose.z)).toBe(true);
        visited.add(snap.currentRoom);
      }
      if (i > 100 && snap.state === 'DOCKED_IDLE') {
        dockedAfterRun = true;
        break;
      }
    }

    expect(dockedAfterRun).toBe(true);
    for (const room of ROOM_CLEAN_ORDER) {
      expect(visited.has(room)).toBe(true);
    }
    expect(ctrl.getSnapshot().cleanedPercent).toBeGreaterThanOrEqual(90);

    // Review Focus 5: Second run starts cleanly
    expect(ctrl.start()).toBe(true);
    expect(ctrl.getSnapshot().state).toBe('UNDOCKING');
    advance(ctrl, 2.0);
    expect(['UNDOCKING', 'CLEANING']).toContain(ctrl.getSnapshot().state);
  });
});
