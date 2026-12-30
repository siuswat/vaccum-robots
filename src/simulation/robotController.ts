import { DOCK_CONFIG, HEAVY_DIRT_ZONES, ROOMS } from './apartmentLayout';
import { planFullApartmentCoverage, planHeavyZonePass } from './coveragePlanner';
import { scanLidar } from './lidar';
import { OccupancyGrid } from './occupancyGrid';
import { findPath, hasLineOfSight } from './pathfinding';
import {
  BASE_SPEED_MPS,
  CleanBrushEvent,
  CleaningSubPhase,
  DockPhase,
  LidarHit,
  MOP_LIFT_MM,
  MOP_MAX_EXTEND,
  ROBOT_RADIUS,
  RobotPose,
  RobotState,
  RoomId,
  SIDE_BRUSH_MAX_EXTEND,
  SimSnapshot,
  SpeedMultiplier,
  SuctionPower,
  Vec2,
  Waypoint,
} from './types';

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function getRoomLabel(roomId: RoomId): string {
  return ROOMS.find((r) => r.id === roomId)?.label ?? 'Living Room';
}

export type TransitionEvent =
  | 'start'
  | 'pause'
  | 'home'
  | 'docked'
  | 'finished'
  | null;

export interface StepResult {
  cleanEvent: CleanBrushEvent | null;
  transitionEvent: TransitionEvent;
}

const AUTO_EMPTY_END = 2.0;
const MOP_WASH_END = 4.5;
const HOT_AIR_DRY_END = 6.0;
const MAX_TRAIL_POINTS = 1400;

export class RobotController {
  private readonly grid: OccupancyGrid;
  private state: RobotState = 'DOCKED_IDLE';
  private pausedFromState: RobotState | null = null;
  private dockPhase: DockPhase = 'NONE';
  private maintenanceTimer = 0;
  private cleaningSubPhase: CleaningSubPhase = 'NONE';
  private speedMultiplier: SpeedMultiplier = 1;
  private suctionPower: SuctionPower = 'normal';

  private pose: RobotPose = { ...DOCK_CONFIG.dockedPose };
  private linearSpeed = 0;
  private angularSpeed = 0;

  private waypoints: Waypoint[] = [];
  private waypointIndex = 0;
  private undockRotating = false;
  private dockingAligning = false;
  private detourRetries = 0;
  private detourRemaining = 0;
  private homeRetries = 0;
  private pendingHeavyZones = new Set<number>();
  private heavyZonePasses = new Map<number, number>();

  // Actuators
  private lidarAngle = 0;
  private sideBrushSpin = 0;
  private sideBrushExtend = 0;
  private mopSpin = 0;
  private mopExtend = 0;
  private mopLiftMm = 0;
  private wheelDistance = 0;
  private suctionBoost = false;
  private wetMopActive = false;
  private rightWallDist = 1.0;

  private sideBrushSpeed = 0;
  private mopSpinSpeed = 0;

  private lidarTimer = 0;
  private lidarHits: LidarHit[] = [];
  private trail: Vec2[] = [];
  private visitedRooms = new Set<RoomId>(['living']);

  constructor(grid: OccupancyGrid) {
    this.grid = grid;
    // Seed initial subtle LiDAR map around dock bay so mini-map isn't completely blank
    this.lidarHits = scanLidar(
      this.grid,
      { x: DOCK_CONFIG.dockedPose.x, z: DOCK_CONFIG.dockedPose.z + 0.14, yaw: 0 },
      72,
      6.5,
    );
  }

  public start(): boolean {
    if (this.state === 'PAUSED' && this.pausedFromState) {
      this.state = this.pausedFromState;
      this.pausedFromState = null;
      return true;
    }

    if (this.state === 'DOCKED_IDLE' || this.state === 'DOCK_MAINTENANCE') {
      this.dockPhase = 'NONE';
      this.maintenanceTimer = 0;
      this.pausedFromState = null;
      this.undockRotating = false;
      this.dockingAligning = false;
      this.detourRetries = 0;
      this.detourRemaining = 0;
      this.homeRetries = 0;
      this.pendingHeavyZones.clear();
      this.heavyZonePasses.clear();
      this.grid.clearHeavyPassTracking();
      this.trail = [{ x: this.pose.x, z: this.pose.z }];
      this.visitedRooms = new Set<RoomId>(['living']);
      this.waypoints = planFullApartmentCoverage(
        this.grid,
        DOCK_CONFIG.approachPoint,
      );
      this.waypointIndex = 0;
      this.state = 'UNDOCKING';
      this.cleaningSubPhase = 'NONE';
      return true;
    }

    return false;
  }

  public pause(): boolean {
    if (
      this.state === 'UNDOCKING' ||
      this.state === 'CLEANING' ||
      this.state === 'RETURNING_HOME'
    ) {
      this.pausedFromState = this.state;
      this.state = 'PAUSED';
      this.linearSpeed = 0;
      this.angularSpeed = 0;
      return true;
    }
    return false;
  }

  public goHome(): boolean {
    if (
      this.state === 'DOCKED_IDLE' ||
      this.state === 'DOCK_MAINTENANCE' ||
      this.state === 'RETURNING_HOME' ||
      this.state === 'DOCKING'
    ) {
      return false;
    }

    const fromState =
      this.state === 'PAUSED' ? this.pausedFromState : this.state;
    this.pausedFromState = null;
    this.cleaningSubPhase = 'TRANSIT';
    this.dockingAligning = false;
    this.undockRotating = false;
    this.detourRetries = 0;
    this.detourRemaining = 0;
    this.homeRetries = 0;

    if (fromState === 'UNDOCKING' && this.pose.z < 0.72) {
      // Straight back into dock from ramp
      this.waypoints = [];
      this.waypointIndex = 0;
      this.state = 'DOCKING';
      this.dockingAligning = true;
      return true;
    }

    const homePath = findPath(
      this.grid,
      { x: this.pose.x, z: this.pose.z },
      DOCK_CONFIG.approachPoint,
    );
    this.waypoints = homePath.map((p) => ({
      x: p.x,
      z: p.z,
      roomId: this.grid.getRoomAt(p.x, p.z),
      mode: 'transit',
    }));
    this.waypointIndex = 0;
    this.state = 'RETURNING_HOME';
    return true;
  }

  public resetMess(): void {
    this.grid.resetCleanState();
    this.pendingHeavyZones.clear();
    this.heavyZonePasses.clear();
    this.trail = [{ x: this.pose.x, z: this.pose.z }];

    if (this.state === 'CLEANING') {
      const curRoom = this.grid.getRoomAt(this.pose.x, this.pose.z);
      this.visitedRooms = new Set<RoomId>([curRoom]);
      this.waypoints = planFullApartmentCoverage(
        this.grid,
        { x: this.pose.x, z: this.pose.z },
        curRoom,
      );
      this.waypointIndex = 0;
      this.detourRetries = 0;
      this.detourRemaining = 0;
    } else if (this.state === 'PAUSED' && this.pausedFromState === 'CLEANING') {
      const curRoom = this.grid.getRoomAt(this.pose.x, this.pose.z);
      this.visitedRooms = new Set<RoomId>([curRoom]);
      this.waypoints = planFullApartmentCoverage(
        this.grid,
        { x: this.pose.x, z: this.pose.z },
        curRoom,
      );
      this.waypointIndex = 0;
      this.detourRetries = 0;
      this.detourRemaining = 0;
    }
  }

  public setSpeedMultiplier(speed: SpeedMultiplier): void {
    this.speedMultiplier = speed;
  }

  public getSpeedMultiplier(): SpeedMultiplier {
    return this.speedMultiplier;
  }

  public setSuctionPower(power: SuctionPower): void {
    this.suctionPower = power;
  }

  public getSuctionPower(): SuctionPower {
    return this.suctionPower;
  }

  public step(rawDt: number): StepResult {
    const clampedDt = Math.max(0, Math.min(0.05, Number.isFinite(rawDt) ? rawDt : 0));
    const dt = clampedDt * this.speedMultiplier;
    let cleanEvent: CleanBrushEvent | null = null;
    let transitionEvent: TransitionEvent = null;

    // Spin down gently when paused or docked idle
    if (this.state === 'PAUSED') {
      this.sideBrushSpeed = moveToward(this.sideBrushSpeed, 0, clampedDt * 24);
      this.mopSpinSpeed = moveToward(this.mopSpinSpeed, 0, clampedDt * 24);
      this.sideBrushSpin += this.sideBrushSpeed * clampedDt;
      this.mopSpin += this.mopSpinSpeed * clampedDt;
      this.linearSpeed = 0;
      this.angularSpeed = 0;
      return { cleanEvent: null, transitionEvent: null };
    }

    if (this.state === 'DOCKED_IDLE') {
      this.lidarAngle += clampedDt * 1.2;
      this.sideBrushSpeed = moveToward(this.sideBrushSpeed, 0, clampedDt * 20);
      this.mopSpinSpeed = moveToward(this.mopSpinSpeed, 0, clampedDt * 20);
      this.sideBrushSpin += this.sideBrushSpeed * clampedDt;
      this.mopSpin += this.mopSpinSpeed * clampedDt;
      this.sideBrushExtend = moveToward(this.sideBrushExtend, 0, clampedDt * 0.25);
      this.mopExtend = moveToward(this.mopExtend, 0, clampedDt * 0.25);
      this.mopLiftMm = moveToward(this.mopLiftMm, 0, clampedDt * 30);
      this.suctionBoost = false;
      this.wetMopActive = false;
      this.linearSpeed = 0;
      this.angularSpeed = 0;
      return { cleanEvent: null, transitionEvent: null };
    }

    // Active states spin LiDAR turret briskly
    this.lidarAngle += dt * 7.5;

    if (this.state === 'DOCK_MAINTENANCE') {
      this.maintenanceTimer += clampedDt;
      if (this.maintenanceTimer < AUTO_EMPTY_END) {
        this.dockPhase = 'AUTO_EMPTY';
        this.mopSpinSpeed = moveToward(this.mopSpinSpeed, 0, clampedDt * 15);
      } else if (this.maintenanceTimer < MOP_WASH_END) {
        this.dockPhase = 'MOP_WASH';
        this.mopSpinSpeed = moveToward(this.mopSpinSpeed, 14, clampedDt * 25);
      } else if (this.maintenanceTimer < HOT_AIR_DRY_END) {
        this.dockPhase = 'HOT_AIR_DRY';
        this.mopSpinSpeed = moveToward(this.mopSpinSpeed, 3.0, clampedDt * 20);
      } else {
        this.dockPhase = 'NONE';
        this.maintenanceTimer = 0;
        this.state = 'DOCKED_IDLE';
        this.mopSpinSpeed = 0;
        this.sideBrushSpeed = 0;
      }
      this.mopSpin += this.mopSpinSpeed * clampedDt;
      this.sideBrushExtend = moveToward(this.sideBrushExtend, 0, clampedDt * 0.2);
      this.mopExtend = moveToward(this.mopExtend, 0, clampedDt * 0.2);
      this.mopLiftMm = moveToward(this.mopLiftMm, 0, clampedDt * 25);
      this.linearSpeed = 0;
      this.angularSpeed = 0;
      return { cleanEvent: null, transitionEvent };
    }

    // Periodic virtual LiDAR scan for live mini-map reveal & rays
    this.lidarTimer += dt;
    if (this.lidarTimer >= 0.1) {
      this.lidarTimer = 0;
      this.lidarHits = scanLidar(this.grid, this.pose, 72, 6.5);
    }

    if (this.state === 'UNDOCKING') {
      this.suctionBoost = false;
      this.wetMopActive = false;
      this.sideBrushSpeed = moveToward(this.sideBrushSpeed, 6, dt * 18);
      this.mopSpinSpeed = moveToward(this.mopSpinSpeed, 0, dt * 18);
      this.sideBrushExtend = moveToward(this.sideBrushExtend, 0, dt * 0.25);
      this.mopExtend = moveToward(this.mopExtend, 0, dt * 0.25);
      this.mopLiftMm = moveToward(this.mopLiftMm, MOP_LIFT_MM, dt * 35);

      if (!this.undockRotating) {
        // Drive smoothly forward (+Z) off the PowerDock ramp
        const targetZ = DOCK_CONFIG.approachPoint.z;
        const speed = 0.26;
        const stepDist = speed * dt;
        const nextZ = Math.min(targetZ, this.pose.z + stepDist);
        const actualMoved = nextZ - this.pose.z;
        this.pose.x = DOCK_CONFIG.approachPoint.x;
        this.pose.z = nextZ;
        this.pose.yaw = 0;
        this.linearSpeed = actualMoved / Math.max(dt, 1e-4);
        this.wheelDistance += actualMoved;
        this.angularSpeed = 0;

        if (this.pose.z >= targetZ - 0.005) {
          this.undockRotating = true;
        }
      } else {
        const firstWp = this.waypoints[0];
        const targetYaw = firstWp
          ? Math.atan2(firstWp.x - this.pose.x, firstWp.z - this.pose.z)
          : 0;
        const diff = normalizeAngle(targetYaw - this.pose.yaw);
        const maxTurn = 2.8 * dt;
        this.pose.yaw = normalizeAngle(
          this.pose.yaw + Math.sign(diff) * Math.min(Math.abs(diff), maxTurn),
        );
        this.linearSpeed = 0;
        this.angularSpeed = Math.sign(diff) * Math.min(Math.abs(diff) / Math.max(dt, 1e-4), 2.8);

        if (Math.abs(diff) < 0.06) {
          this.pose.yaw = targetYaw;
          this.state = 'CLEANING';
          this.undockRotating = false;
          transitionEvent = 'start';
        }
      }
      this.pushTrailPoint();
      this.sideBrushSpin += this.sideBrushSpeed * dt;
      this.mopSpin += this.mopSpinSpeed * dt;
      return { cleanEvent: null, transitionEvent };
    }

    if (this.state === 'DOCKING') {
      this.suctionBoost = false;
      this.wetMopActive = false;
      this.sideBrushSpeed = moveToward(this.sideBrushSpeed, 0, dt * 18);
      this.mopSpinSpeed = moveToward(this.mopSpinSpeed, 0, dt * 18);
      this.sideBrushExtend = moveToward(this.sideBrushExtend, 0, dt * 0.25);
      this.mopExtend = moveToward(this.mopExtend, 0, dt * 0.25);
      this.mopLiftMm = moveToward(this.mopLiftMm, MOP_LIFT_MM, dt * 35);

      if (!this.dockingAligning) {
        this.dockingAligning = true;
      }
      const diff = normalizeAngle(0 - this.pose.yaw);
      if (Math.abs(diff) > 0.04) {
        const maxTurn = 2.6 * dt;
        this.pose.yaw = normalizeAngle(
          this.pose.yaw + Math.sign(diff) * Math.min(Math.abs(diff), maxTurn),
        );
        this.linearSpeed = 0;
        this.angularSpeed = Math.sign(diff) * 2.6;
      } else {
        this.pose.yaw = 0;
        this.pose.x = moveToward(this.pose.x, DOCK_CONFIG.dockedPose.x, 0.2 * dt);
        const prevZ = this.pose.z;
        this.pose.z = moveToward(
          this.pose.z,
          DOCK_CONFIG.dockedPose.z,
          0.22 * dt,
        );
        const moved = this.pose.z - prevZ;
        this.linearSpeed = Math.abs(moved) / Math.max(dt, 1e-4);
        this.wheelDistance += moved;
        this.angularSpeed = 0;

        if (
          Math.abs(this.pose.x - DOCK_CONFIG.dockedPose.x) < 0.01 &&
          Math.abs(this.pose.z - DOCK_CONFIG.dockedPose.z) < 0.01
        ) {
          this.pose = { ...DOCK_CONFIG.dockedPose };
          this.state = 'DOCK_MAINTENANCE';
          this.dockPhase = 'AUTO_EMPTY';
          this.maintenanceTimer = 0;
          this.dockingAligning = false;
          this.homeRetries = 0;
          this.detourRetries = 0;
          this.detourRemaining = 0;
          this.linearSpeed = 0;
          this.angularSpeed = 0;
          transitionEvent = 'docked';
        }
      }
      this.sideBrushSpin += this.sideBrushSpeed * dt;
      this.mopSpin += this.mopSpinSpeed * dt;
      return { cleanEvent: null, transitionEvent };
    }

    if (this.state === 'RETURNING_HOME') {
      this.cleaningSubPhase = 'TRANSIT';
      this.suctionBoost = false;
      this.wetMopActive = false;
      this.sideBrushSpeed = moveToward(this.sideBrushSpeed, 0, dt * 20);
      this.mopSpinSpeed = moveToward(this.mopSpinSpeed, 0, dt * 20);
      this.sideBrushExtend = moveToward(this.sideBrushExtend, 0, dt * 0.25);
      this.mopExtend = moveToward(this.mopExtend, 0, dt * 0.25);
      this.mopLiftMm = moveToward(this.mopLiftMm, MOP_LIFT_MM, dt * 35);

      const done = this.followWaypoints(dt, BASE_SPEED_MPS * 1.12);
      if (done) {
        const distToApproach = Math.hypot(
          this.pose.x - DOCK_CONFIG.approachPoint.x,
          this.pose.z - DOCK_CONFIG.approachPoint.z,
        );
        if (distToApproach > 0.14 && this.homeRetries < 4) {
          const retryPath = findPath(
            this.grid,
            { x: this.pose.x, z: this.pose.z },
            DOCK_CONFIG.approachPoint,
          );
          if (retryPath.length > 0) {
            this.homeRetries++;
            this.waypoints = retryPath.map((p) => ({
              x: p.x,
              z: p.z,
              roomId: this.grid.getRoomAt(p.x, p.z),
              mode: 'transit',
            }));
            this.waypointIndex = 0;
            this.detourRetries = 0;
            this.detourRemaining = 0;
          } else {
            this.homeRetries = 0;
            this.state = 'DOCKING';
            this.dockingAligning = true;
            this.waypoints = [];
            this.waypointIndex = 0;
          }
        } else {
          this.homeRetries = 0;
          this.state = 'DOCKING';
          this.dockingAligning = true;
          this.waypoints = [];
          this.waypointIndex = 0;
        }
      }
      this.sideBrushSpin += this.sideBrushSpeed * dt;
      this.mopSpin += this.mopSpinSpeed * dt;
      return { cleanEvent: null, transitionEvent };
    }

    // CLEANING state
    const activeWp = this.waypoints[this.waypointIndex];
    this.cleaningSubPhase = activeWp
      ? activeWp.mode === 'perimeter'
        ? 'PERIMETER'
        : activeWp.mode === 'stripe'
          ? 'STRIPES'
          : activeWp.mode === 'spot'
            ? 'SPOT_DEEP'
            : 'TRANSIT'
      : 'NONE';

    const onRug = this.grid.isPointOnRug(this.pose.x, this.pose.z);
    const isTransit = this.cleaningSubPhase === 'TRANSIT';

    // Right flank unit vector: local -X -> (-cos(yaw), 0, sin(yaw))
    const rightX = -Math.cos(this.pose.yaw);
    const rightZ = Math.sin(this.pose.yaw);
    const fwdX = Math.sin(this.pose.yaw);
    const fwdZ = Math.cos(this.pose.yaw);

    const rightHit = this.grid.raycastRaw(
      this.pose.x,
      this.pose.z,
      rightX,
      rightZ,
      0.8,
    );
    const frontRightHit = this.grid.raycastRaw(
      this.pose.x,
      this.pose.z,
      (rightX + fwdX * 0.55) / Math.hypot(rightX + fwdX * 0.55, rightZ + fwdZ * 0.55),
      (rightZ + fwdZ * 0.55) / Math.hypot(rightX + fwdX * 0.55, rightZ + fwdZ * 0.55),
      0.8,
    );
    this.rightWallDist = rightHit.distance;

    const nearWallRight = Math.min(rightHit.distance, frontRightHit.distance) < 0.36;

    const maxSafeSide = Math.max(
      0,
      Math.min(rightHit.distance, frontRightHit.distance) - (ROBOT_RADIUS + 0.018),
    );
    const maxSafeMop = Math.max(
      0,
      rightHit.distance - (ROBOT_RADIUS + 0.014),
    );
    const targetSideExtend =
      !isTransit && nearWallRight
        ? Math.min(SIDE_BRUSH_MAX_EXTEND, maxSafeSide)
        : 0;
    const targetMopExtend =
      !isTransit && !onRug && nearWallRight
        ? Math.min(MOP_MAX_EXTEND, maxSafeMop)
        : 0;

    this.sideBrushExtend = Math.min(
      moveToward(this.sideBrushExtend, targetSideExtend, dt * 0.22),
      maxSafeSide,
    );
    this.mopExtend = Math.min(
      moveToward(this.mopExtend, targetMopExtend, dt * 0.2),
      maxSafeMop,
    );

    const targetLift = onRug || isTransit ? MOP_LIFT_MM : 0;
    this.mopLiftMm = moveToward(this.mopLiftMm, targetLift, dt * 42);
    this.suctionBoost = onRug;
    this.wetMopActive = !onRug && !isTransit && this.mopLiftMm < 3.5;

    this.sideBrushSpeed = moveToward(this.sideBrushSpeed, 12.5, dt * 24);
    this.mopSpinSpeed = moveToward(
      this.mopSpinSpeed,
      onRug || isTransit ? 0 : 11.5,
      dt * 24,
    );

    const moveSpeed =
      this.cleaningSubPhase === 'SPOT_DEEP'
        ? BASE_SPEED_MPS * 0.85
        : this.cleaningSubPhase === 'PERIMETER'
          ? BASE_SPEED_MPS * 0.9
          : this.cleaningSubPhase === 'TRANSIT'
            ? BASE_SPEED_MPS * 1.12
            : BASE_SPEED_MPS;

    let finishedClean = this.followWaypoints(dt, moveSpeed);

    // Update room visit tracking
    const curRoom = this.grid.getRoomAt(this.pose.x, this.pose.z);
    this.visitedRooms.add(curRoom);

    // Mark cleaned footprint on grid (and slightly wider on right when arms extended)
    const reachRadius = ROBOT_RADIUS + Math.max(this.sideBrushExtend, this.mopExtend) * 0.65;
    const cleanRes = this.grid.markCleanedDiscDetailed(
      this.pose.x,
      this.pose.z,
      reachRadius,
      this.suctionPower,
    );
    for (let i = 0; i < cleanRes.incompleteHeavyZones.length; i++) {
      this.pendingHeavyZones.add(cleanRes.incompleteHeavyZones[i]);
    }

    // Re-queue multi-pass spot cleans for any heavy dirt patch that still needs passes
    if (
      this.pendingHeavyZones.size > 0 &&
      (this.cleaningSubPhase !== 'SPOT_DEEP' || finishedClean)
    ) {
      for (const zIdx of Array.from(this.pendingHeavyZones)) {
        const zone = HEAVY_DIRT_ZONES[zIdx];
        if (!zone) {
          this.pendingHeavyZones.delete(zIdx);
          continue;
        }
        const outsideZone =
          Math.hypot(this.pose.x - zone.x, this.pose.z - zone.z) >
          zone.radius + 0.26;
        if (!outsideZone && !finishedClean) continue;

        if (finishedClean && !outsideZone) {
          this.grid.releaseHeavyZonePass(zIdx);
        }

        const status = this.grid.getHeavyZoneStatus(zIdx);
        const passes = this.heavyZonePasses.get(zIdx) ?? 0;
        if (status.dirty > 0 && passes < 6) {
          const spotWps = planHeavyZonePass(this.grid, this.pose, zIdx);
          if (spotWps.length > 0) {
            this.heavyZonePasses.set(zIdx, passes + 1);
            this.pendingHeavyZones.delete(zIdx);
            const nextOrig = this.waypoints[this.waypointIndex];
            const resumeBridge: Waypoint[] = [];
            if (nextOrig) {
              const lastSpot = spotWps[spotWps.length - 1];
              const bridgePts = findPath(
                this.grid,
                { x: lastSpot.x, z: lastSpot.z },
                { x: nextOrig.x, z: nextOrig.z },
              );
              for (const p of bridgePts) {
                if (
                  Math.hypot(p.x - lastSpot.x, p.z - lastSpot.z) < 0.03 ||
                  Math.hypot(p.x - nextOrig.x, p.z - nextOrig.z) < 0.03
                ) {
                  continue;
                }
                resumeBridge.push({
                  x: p.x,
                  z: p.z,
                  roomId: this.grid.getRoomAt(p.x, p.z),
                  mode: 'transit',
                });
              }
            }
            this.waypoints.splice(
              this.waypointIndex,
              0,
              ...spotWps,
              ...resumeBridge,
            );
            this.detourRetries = 0;
            this.detourRemaining = 0;
            finishedClean = false;
            break;
          }
          this.pendingHeavyZones.delete(zIdx);
        } else {
          this.pendingHeavyZones.delete(zIdx);
        }
      }
    }

    // Emit world positions of brushes and dual rear mop pads for live canvas layers
    const mopLocalZ = -0.075;
    const mopBaseX = 0.07; // left is +X, right is -X
    const rightMopLocalX = -mopBaseX - this.mopExtend;
    const brushLocalX = -0.105 - this.sideBrushExtend * 0.9;
    const brushLocalZ = 0.095 + this.sideBrushExtend * 0.35;

    const toWorld = (lx: number, lz: number): Vec2 => ({
      x: this.pose.x + lx * Math.cos(this.pose.yaw) + lz * Math.sin(this.pose.yaw),
      z: this.pose.z - lx * Math.sin(this.pose.yaw) + lz * Math.cos(this.pose.yaw),
    });

    cleanEvent = {
      center: { x: this.pose.x, z: this.pose.z },
      mopLeftPos: toWorld(mopBaseX, mopLocalZ),
      mopRightPos: toWorld(rightMopLocalX, mopLocalZ),
      sideBrushPos: toWorld(brushLocalX, brushLocalZ),
      wetMopActive: this.wetMopActive,
      radius: reachRadius,
      suctionPower: this.suctionPower,
      heavyDirtChanged: cleanRes.heavyDirtChanged,
    };

    if (finishedClean) {
      transitionEvent = 'finished';
      this.goHome();
    }

    this.sideBrushSpin += this.sideBrushSpeed * dt;
    this.mopSpin += this.mopSpinSpeed * dt;
    return { cleanEvent, transitionEvent };
  }

  private advanceWaypoint(): void {
    this.waypointIndex++;
    if (this.detourRemaining > 0) {
      this.detourRemaining--;
      if (this.detourRemaining === 0) {
        this.detourRetries = 0;
      }
    } else {
      this.detourRetries = 0;
    }
  }

  private followWaypoints(dt: number, speed: number): boolean {
    if (this.waypointIndex >= this.waypoints.length) {
      this.linearSpeed = 0;
      this.angularSpeed = 0;
      this.detourRetries = 0;
      this.detourRemaining = 0;
      return true;
    }

    let remainingMove = speed * dt;
    let totalMoved = 0;
    let lastAngSpeed = 0;

    while (remainingMove > 0 && this.waypointIndex < this.waypoints.length) {
      const target = this.waypoints[this.waypointIndex];
      const dx = target.x - this.pose.x;
      const dz = target.z - this.pose.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= 0.012) {
        this.advanceWaypoint();
        continue;
      }

      const desiredYaw = Math.atan2(dx, dz);
      const yawErr = normalizeAngle(desiredYaw - this.pose.yaw);
      const turnRate = 4.6;
      const maxTurn = turnRate * dt;

      if (Math.abs(yawErr) > 0.42) {
        // Rotate crisply in place before driving sharp corner
        const deltaYaw = Math.sign(yawErr) * Math.min(Math.abs(yawErr), maxTurn);
        this.pose.yaw = normalizeAngle(this.pose.yaw + deltaYaw);
        lastAngSpeed = deltaYaw / Math.max(dt, 1e-4);
        break;
      }

      const deltaYaw = Math.sign(yawErr) * Math.min(Math.abs(yawErr), maxTurn);
      this.pose.yaw = normalizeAngle(this.pose.yaw + deltaYaw);
      lastAngSpeed = deltaYaw / Math.max(dt, 1e-4);

      const moveDist = Math.min(dist, remainingMove);
      const snapToTarget = dist <= remainingMove;
      const nextX = snapToTarget ? target.x : this.pose.x + (dx / dist) * moveDist;
      const nextZ = snapToTarget ? target.z : this.pose.z + (dz / dist) * moveDist;

      // Strict segment line-of-sight guard — never clip corners or skip blindly
      if (hasLineOfSight(this.grid, this.pose, { x: nextX, z: nextZ })) {
        this.pose.x = nextX;
        this.pose.z = nextZ;
        this.wheelDistance += moveDist;
        totalMoved += moveDist;
        remainingMove -= moveDist;
        if (snapToTarget) {
          this.advanceWaypoint();
        }
      } else if (this.detourRetries < 4) {
        const detour = findPath(
          this.grid,
          { x: this.pose.x, z: this.pose.z },
          { x: target.x, z: target.z },
        );
        const filtered =
          detour.length > 1 &&
          Math.hypot(detour[0].x - this.pose.x, detour[0].z - this.pose.z) <= 0.012
            ? detour.slice(1)
            : detour;
        if (filtered.length > 0) {
          this.detourRetries++;
          const detourWps: Waypoint[] = filtered.map((p, idx) => ({
            x: p.x,
            z: p.z,
            roomId: this.grid.getRoomAt(p.x, p.z),
            mode: idx === filtered.length - 1 ? target.mode : 'transit',
          }));
          this.waypoints.splice(this.waypointIndex, 1, ...detourWps);
          this.detourRemaining =
            this.detourRemaining > 0
              ? this.detourRemaining - 1 + detourWps.length
              : detourWps.length;
        } else {
          this.advanceWaypoint();
        }
        break;
      } else {
        this.advanceWaypoint();
        break;
      }
    }

    this.linearSpeed = totalMoved / Math.max(dt, 1e-4);
    this.angularSpeed = lastAngSpeed;
    this.pushTrailPoint();

    return this.waypointIndex >= this.waypoints.length;
  }

  private pushTrailPoint(): void {
    const last = this.trail[this.trail.length - 1];
    if (
      !last ||
      Math.hypot(this.pose.x - last.x, this.pose.z - last.z) >= 0.08
    ) {
      this.trail.push({ x: this.pose.x, z: this.pose.z });
      if (this.trail.length > MAX_TRAIL_POINTS) {
        this.trail.shift();
      }
    }
  }

  public getSnapshot(): SimSnapshot {
    const stats = this.grid.getCleanStats();
    const onRug = this.grid.isPointOnRug(this.pose.x, this.pose.z);

    let dockPhaseProgress = 0;
    if (this.state === 'DOCK_MAINTENANCE') {
      if (this.dockPhase === 'AUTO_EMPTY') {
        dockPhaseProgress = this.maintenanceTimer / AUTO_EMPTY_END;
      } else if (this.dockPhase === 'MOP_WASH') {
        dockPhaseProgress =
          (this.maintenanceTimer - AUTO_EMPTY_END) /
          (MOP_WASH_END - AUTO_EMPTY_END);
      } else if (this.dockPhase === 'HOT_AIR_DRY') {
        dockPhaseProgress =
          (this.maintenanceTimer - MOP_WASH_END) /
          (HOT_AIR_DRY_END - MOP_WASH_END);
      }
    }

    const activeBadges: string[] = [];
    if (this.state === 'CLEANING') {
      if (this.suctionPower === 'max') activeBadges.push('Max Suction');
      if (this.cleaningSubPhase === 'SPOT_DEEP') activeBadges.push('Deep Spot Clean');
      if (this.suctionBoost) activeBadges.push('Carpet Boost');
      if (this.mopLiftMm >= 5) activeBadges.push('10.5mm Mop Lift');
      if (this.sideBrushExtend > 0.01) activeBadges.push('SideReach™');
      if (this.mopExtend > 0.01) activeBadges.push('MopExtend™');
    } else if (this.state === 'DOCK_MAINTENANCE') {
      if (this.dockPhase === 'AUTO_EMPTY') activeBadges.push('Auto-Empty');
      if (this.dockPhase === 'MOP_WASH') activeBadges.push('80°C Mop Wash');
      if (this.dockPhase === 'HOT_AIR_DRY') activeBadges.push('Hot-Air Dry');
    } else if (this.state === 'RETURNING_HOME' || this.state === 'DOCKING') {
      activeBadges.push('10.5mm Dry Lift');
    }

    const liveRoom = this.grid.getRoomAt(this.pose.x, this.pose.z);

    return {
      state: this.state,
      pausedFromState: this.pausedFromState,
      dockPhase: this.dockPhase,
      dockPhaseProgress: Math.max(0, Math.min(1, dockPhaseProgress)),
      cleaningSubPhase: this.cleaningSubPhase,
      currentRoom: liveRoom,
      currentRoomLabel: getRoomLabel(liveRoom),
      pose: { ...this.pose },
      linearSpeed: this.linearSpeed,
      angularSpeed: this.angularSpeed,
      batteryPercent: 100,
      cleanedPercent: stats.cleanedPercent,
      cleanedM2: stats.cleanedM2,
      totalReachableM2: stats.totalReachableM2,
      speedMultiplier: this.speedMultiplier,
      suctionPower: this.suctionPower,
      onRug,
      activeBadges,
      actuators: {
        lidarAngle: this.lidarAngle,
        sideBrushSpin: this.sideBrushSpin,
        sideBrushExtend: this.sideBrushExtend,
        mopSpin: this.mopSpin,
        mopExtend: this.mopExtend,
        mopLiftMm: this.mopLiftMm,
        wheelDistance: this.wheelDistance,
        suctionBoost: this.suctionBoost,
        wetMopActive: this.wetMopActive,
        rightWallDist: this.rightWallDist,
      },
      lidarHits: this.lidarHits,
      trail: this.trail,
      visitedRooms: Array.from(this.visitedRooms),
    };
  }
}
