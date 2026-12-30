import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DOCK_CONFIG } from '../simulation/apartmentLayout';
import { OccupancyGrid } from '../simulation/occupancyGrid';
import {
  APARTMENT_DEPTH,
  APARTMENT_WIDTH,
  CameraViewId,
  SimSnapshot,
} from '../simulation/types';

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const DEFAULT_ORBIT_POS = new THREE.Vector3(9.1, 7.4, 10.9);
const DEFAULT_ORBIT_TARGET = new THREE.Vector3(4.8, 0.2, 3.8);

const TOPDOWN_POS = new THREE.Vector3(4.8, 13.5, 3.92);
const TOPDOWN_TARGET = new THREE.Vector3(4.8, 0.0, 3.8);

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  private readonly grid: OccupancyGrid;

  private activeView: CameraViewId = 'orbit';
  private transitioning = false;
  private transitionTime = 0;
  private transitionDuration = 0.55;

  private transFromPos = new THREE.Vector3();
  private transFromTarget = new THREE.Vector3();
  private currentTarget = new THREE.Vector3().copy(DEFAULT_ORBIT_TARGET);
  private savedOrbitPos = new THREE.Vector3().copy(DEFAULT_ORBIT_POS);
  private savedOrbitTarget = new THREE.Vector3().copy(DEFAULT_ORBIT_TARGET);

  private smoothedPos = new THREE.Vector3().copy(DEFAULT_ORBIT_POS);
  private smoothedTarget = new THREE.Vector3().copy(DEFAULT_ORBIT_TARGET);

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly reducedMotion: boolean;

  constructor(
    domElement: HTMLElement,
    grid: OccupancyGrid,
    width: number,
    height: number,
  ) {
    this.grid = grid;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    this.camera = new THREE.PerspectiveCamera(46, Math.max(1, width) / Math.max(1, height), 0.04, 80);
    this.camera.position.copy(DEFAULT_ORBIT_POS);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.copy(DEFAULT_ORBIT_TARGET);
    this.configureControlsForView('orbit');
    this.controls.update();
  }

  public getView(): CameraViewId {
    return this.activeView;
  }

  public setView(view: CameraViewId): void {
    if (view === this.activeView && !this.transitioning) return;

    if (this.activeView === 'orbit' && !this.transitioning) {
      this.savedOrbitPos.copy(this.camera.position);
      this.savedOrbitTarget.copy(this.controls.target);
    }

    this.activeView = view;
    this.transFromPos.copy(this.camera.position);
    this.transFromTarget.copy(this.currentTarget);
    this.transitionTime = 0;
    this.transitionDuration = this.reducedMotion ? 0.08 : 0.55;
    this.transitioning = true;

    this.configureControlsForView(view);
  }

  private configureControlsForView(view: CameraViewId): void {
    if (view === 'orbit') {
      this.controls.enabled = true;
      this.controls.enableRotate = true;
      this.controls.enablePan = true;
      this.controls.enableZoom = true;
      this.controls.minPolarAngle = 0.22;
      this.controls.maxPolarAngle = 1.38;
      this.controls.minDistance = 1.8;
      this.controls.maxDistance = 18.0;
    } else if (view === 'topdown') {
      this.controls.enabled = true;
      this.controls.enableRotate = false;
      this.controls.enablePan = true;
      this.controls.enableZoom = true;
      this.controls.minPolarAngle = 0.0;
      this.controls.maxPolarAngle = 0.16;
      this.controls.minDistance = 4.0;
      this.controls.maxDistance = 20.0;
    } else {
      this.controls.enabled = false;
    }
  }

  private isInDockZone(snapshot: SimSnapshot): boolean {
    return (
      snapshot.state === 'DOCKED_IDLE' ||
      snapshot.state === 'DOCKING' ||
      snapshot.state === 'DOCK_MAINTENANCE' ||
      snapshot.state === 'UNDOCKING' ||
      (snapshot.state === 'PAUSED' && snapshot.pausedFromState === 'UNDOCKING')
    );
  }

  private computeDesiredPose(
    view: CameraViewId,
    snapshot: SimSnapshot,
    outPos: THREE.Vector3,
    outTarget: THREE.Vector3,
  ): void {
    const { x, z, yaw } = snapshot.pose;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = -Math.cos(yaw);
    const rightZ = Math.sin(yaw);
    const inDockZone = this.isInDockZone(snapshot);

    if (view === 'orbit') {
      outPos.copy(this.savedOrbitPos);
      outTarget.copy(this.savedOrbitTarget);
      return;
    }

    if (view === 'topdown') {
      outPos.copy(TOPDOWN_POS);
      outTarget.copy(TOPDOWN_TARGET);
      return;
    }

    if (view === 'follow') {
      if (inDockZone) {
        // Open Living Room front-side 3/4 view showing PowerDock, robot & wash steam
        outPos.set(DOCK_CONFIG.x + 0.56, 0.58, DOCK_CONFIG.dockedPose.z + 0.96);
        outTarget.set(x, 0.14, Math.max(z - 0.04, 0.36));
        return;
      }
      const desiredBack = 1.32;
      const hit = this.grid.raycastCamera(x, z, -fwdX, -fwdZ, desiredBack);
      const safeDist = hit.hit
        ? Math.max(0.08, hit.distance - 0.14)
        : desiredBack;
      const tightFactor = 1 - Math.min(1, safeDist / desiredBack);
      const camY = 0.72 + tightFactor * 0.44;
      outPos.set(x - fwdX * safeDist, camY, z - fwdZ * safeDist);
      outTarget.set(x + fwdX * 0.12, 0.06, z + fwdZ * 0.12);
      return;
    }

    if (view === 'pov') {
      outPos.set(x + fwdX * 0.095, 0.142, z + fwdZ * 0.095);
      outTarget.set(
        x + fwdX * 1.15 + rightX * 0.04,
        0.04,
        z + fwdZ * 1.15 + rightZ * 0.04,
      );
      return;
    }

    // 'edge': Grazing macro view cleanly inside walls & PowerDock
    if (inDockZone) {
      outPos.set(DOCK_CONFIG.x + 0.44, 0.26, DOCK_CONFIG.dockedPose.z + 0.62);
      outTarget.set(x - 0.03, 0.08, z + 0.02);
      return;
    }
    const offX = rightX * 0.34 - fwdX * 0.5;
    const offZ = rightZ * 0.34 - fwdZ * 0.5;
    const offDist = Math.hypot(offX, offZ);
    const ray = this.grid.raycastCamera(x, z, offX / offDist, offZ / offDist, offDist + 0.08);
    const clampedDist = ray.hit
      ? Math.max(0.08, ray.distance - 0.09)
      : offDist;
    const scale = clampedDist / offDist;

    // Lift smoothly when a wall pulls camera inward so right flank stays framed clearly
    const liftY = 0.24 + (1 - Math.min(1, scale)) * 0.2;
    outPos.set(x + offX * scale, liftY, z + offZ * scale);
    outTarget.set(
      x + rightX * 0.14 + fwdX * 0.04,
      0.032,
      z + rightZ * 0.14 + fwdZ * 0.04,
    );
  }

  private clampCameraInsideWalls(
    robotX: number,
    robotZ: number,
    pos: THREE.Vector3,
  ): void {
    const startCell = this.grid.worldToCell(robotX, robotZ);
    if (
      !this.grid.inBounds(startCell.cx, startCell.cz) ||
      this.grid.cameraBlocked[startCell.cz * this.grid.cols + startCell.cx] === 1
    ) {
      pos.x = THREE.MathUtils.clamp(pos.x, 0.16, APARTMENT_WIDTH - 0.16);
      pos.z = THREE.MathUtils.clamp(pos.z, 0.16, APARTMENT_DEPTH - 0.16);
      return;
    }

    const dx = pos.x - robotX;
    const dz = pos.z - robotZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const hit = this.grid.raycastCamera(robotX, robotZ, dx / dist, dz / dist, dist);
      if (hit.hit) {
        const safe = Math.max(0.08, hit.distance - 0.08);
        const s = safe / dist;
        pos.x = robotX + dx * s;
        pos.z = robotZ + dz * s;
      }
    }
    pos.x = THREE.MathUtils.clamp(pos.x, 0.16, APARTMENT_WIDTH - 0.16);
    pos.z = THREE.MathUtils.clamp(pos.z, 0.16, APARTMENT_DEPTH - 0.16);
  }

  public update(dt: number, snapshot: SimSnapshot): void {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    const isInteractiveOrbit =
      this.activeView === 'orbit' || this.activeView === 'topdown';

    if (this.transitioning) {
      this.transitionTime += safeDt;
      const u = Math.min(1, this.transitionTime / this.transitionDuration);
      const e = easeInOutCubic(u);

      this.computeDesiredPose(this.activeView, snapshot, this.tmpPos, this.tmpTarget);
      this.camera.position.lerpVectors(this.transFromPos, this.tmpPos, e);
      this.currentTarget.lerpVectors(this.transFromTarget, this.tmpTarget, e);
      this.camera.lookAt(this.currentTarget);

      if (u >= 1) {
        this.transitioning = false;
        this.smoothedPos.copy(this.camera.position);
        this.smoothedTarget.copy(this.currentTarget);
        if (isInteractiveOrbit) {
          this.controls.target.copy(this.currentTarget);
          this.controls.update();
        }
      }
      return;
    }

    if (isInteractiveOrbit) {
      this.controls.update();
      // Gently keep interactive target inside apartment bounds
      this.controls.target.x = THREE.MathUtils.clamp(
        this.controls.target.x,
        0.2,
        APARTMENT_WIDTH - 0.2,
      );
      this.controls.target.z = THREE.MathUtils.clamp(
        this.controls.target.z,
        0.2,
        APARTMENT_DEPTH - 0.2,
      );
      this.controls.target.y = THREE.MathUtils.clamp(
        this.controls.target.y,
        -0.1,
        1.5,
      );
      this.currentTarget.copy(this.controls.target);
      return;
    }

    this.computeDesiredPose(this.activeView, snapshot, this.tmpPos, this.tmpTarget);
    const kPos = this.activeView === 'pov' ? 1 : Math.min(1, safeDt * 7.5);
    const kTgt = this.activeView === 'pov' ? 1 : Math.min(1, safeDt * 10.0);

    this.smoothedPos.lerp(this.tmpPos, kPos);
    this.smoothedTarget.lerp(this.tmpTarget, kTgt);
    if (
      (this.activeView === 'follow' || this.activeView === 'edge') &&
      !this.isInDockZone(snapshot)
    ) {
      this.clampCameraInsideWalls(snapshot.pose.x, snapshot.pose.z, this.smoothedPos);
    }
    this.camera.position.copy(this.smoothedPos);
    this.currentTarget.copy(this.smoothedTarget);
    this.camera.lookAt(this.currentTarget);
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public dispose(): void {
    this.controls.dispose();
  }
}
