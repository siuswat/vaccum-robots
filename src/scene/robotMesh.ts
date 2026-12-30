import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ROBOT_HEIGHT, ROBOT_RADIUS, SimSnapshot } from '../simulation/types';
import { createMopPadTexture } from './textures';

/**
 * Detailed 3D model of the Dreame L50 Ultra CE robot vacuum & mop:
 * - Local +Z = forward (3DAdapt™ structured light sensor bumper)
 * - Local -X = right flank (SideReach™ brush + MopExtend™ swinging right mop)
 * - Physical scale: 350 mm diameter (r=0.175 m) × 97 mm tall
 */
export class DreameRobotMesh {
  public readonly group = new THREE.Group();
  private readonly lidarHeadGroup = new THREE.Group();
  private readonly sideBrushPivot = new THREE.Group();
  private readonly sideBrushArm: THREE.Mesh;
  private readonly sideBrushHub = new THREE.Group();
  private readonly mopLeftGroup = new THREE.Group();
  private readonly mopRightGroup = new THREE.Group();
  private readonly mopRightArm: THREE.Mesh;
  private readonly leftWheel: THREE.Mesh;
  private readonly rightWheel: THREE.Mesh;
  private readonly statusRingMat: THREE.MeshStandardMaterial;
  private readonly lidarRays: THREE.LineSegments;
  private readonly lidarPositions: Float32Array;
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private lastWheelDistance = 0;

  constructor() {
    const whiteShellMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: '#f6f5f2',
        roughness: 0.22,
        metalness: 0.03,
        clearcoat: 0.55,
        clearcoatRoughness: 0.14,
      }),
    );
    const champagneMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#d2cec4',
        roughness: 0.28,
        metalness: 0.72,
      }),
    );
    const darkTrimMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#252930',
        roughness: 0.42,
        metalness: 0.25,
      }),
    );
    const glassSensorMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: '#111419',
        roughness: 0.06,
        metalness: 0.15,
        clearcoat: 1.0,
      }),
    );
    const bristleMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#c9a675',
        roughness: 0.65,
      }),
    );
    const wheelRubberMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#202226',
        roughness: 0.88,
      }),
    );

    // Lower dark chassis belly & skirt
    const lowerBody = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(ROBOT_RADIUS - 0.004, ROBOT_RADIUS - 0.012, 0.044, 48)),
      darkTrimMat,
    );
    lowerBody.position.y = 0.03;
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    this.group.add(lowerBody);

    // Satin pearl-white main cylindrical shell (slight chamfer via lathe/top cap)
    const upperBody = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(ROBOT_RADIUS - 0.002, ROBOT_RADIUS, 0.038, 48)),
      whiteShellMat,
    );
    upperBody.position.y = 0.056;
    upperBody.castShadow = true;
    upperBody.receiveShadow = true;
    this.group.add(upperBody);

    // Chamfered top crown ring
    const topCrown = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(ROBOT_RADIUS - 0.02, ROBOT_RADIUS - 0.003, 0.009, 48)),
      whiteShellMat,
    );
    topCrown.position.y = 0.075;
    topCrown.receiveShadow = true;
    this.group.add(topCrown);

    // Subtle champagne lid seam line
    const lidSeam = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(ROBOT_RADIUS - 0.028, 0.0018, 8, 48)),
      champagneMat,
    );
    lidSeam.rotation.x = Math.PI / 2;
    lidSeam.position.y = 0.079;
    this.group.add(lidSeam);

    // Front-half movable bumper seam & 3DAdapt™ dark structured-light sensor window (+Z)
    const bumperArc = new THREE.Mesh(
      this.track(
        new THREE.CylinderGeometry(
          ROBOT_RADIUS + 0.002,
          ROBOT_RADIUS + 0.002,
          0.034,
          36,
          1,
          true,
          -Math.PI * 0.42,
          Math.PI * 0.84,
        ),
      ),
      whiteShellMat,
    );
    bumperArc.position.y = 0.044;
    this.group.add(bumperArc);

    const sensorWindow = new THREE.Mesh(
      this.track(
        new THREE.CylinderGeometry(
          ROBOT_RADIUS + 0.0035,
          ROBOT_RADIUS + 0.0035,
          0.021,
          24,
          1,
          true,
          -0.36,
          0.72,
        ),
      ),
      glassSensorMat,
    );
    sensorWindow.position.y = 0.043;
    this.group.add(sensorWindow);

    // Subtle twin optical sensor lenses inside 3DAdapt™ window
    const lensMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#2c3d4f',
        emissive: '#38bdf8',
        emissiveIntensity: 0.35,
        roughness: 0.1,
        metalness: 0.9,
      }),
    );
    for (const sx of [-0.032, 0.032]) {
      const lens = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.0065, 0.0065, 0.006, 12)),
        lensMat,
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.set(sx, 0.043, ROBOT_RADIUS + 0.001);
      this.group.add(lens);
    }

    // Top physical buttons (Power + Home) forward of LiDAR turret
    const btnRingMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#e2e0da', roughness: 0.3, metalness: 0.4 }),
    );
    for (const bx of [-0.022, 0.022]) {
      const btn = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.011, 0.011, 0.004, 18)),
        btnRingMat,
      );
      btn.position.set(bx, 0.08, 0.112);
      this.group.add(btn);
    }

    // LED status ring curving cleanly in front of the turret
    this.statusRingMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#10b981',
        emissiveIntensity: 0.9,
        roughness: 0.2,
      }),
    );
    const statusBar = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(0.068, 0.004, 0.007, 2, 0.0015)),
      this.statusRingMat,
    );
    statusBar.position.set(0, 0.08, 0.132);
    this.group.add(statusBar);

    // Top LDS LiDAR turret (exact total height = ROBOT_HEIGHT = 0.097 m)
    const turretZ = 0.02;
    const turretR = 0.052;
    const turretBase = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(turretR, turretR + 0.005, 0.018, 36)),
      darkTrimMat,
    );
    turretBase.position.set(0, 0.086, turretZ);
    turretBase.castShadow = true;
    this.group.add(turretBase);

    // Rotating internal optical emitter + warm amber laser diode dot
    this.lidarHeadGroup.position.set(0, 0.087, turretZ);
    const emitterBody = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.024, 0.024, 0.01, 20)),
      champagneMat,
    );
    this.lidarHeadGroup.add(emitterBody);
    const laserDot = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.004, 8, 8)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: '#fbbf24',
        }),
      ),
    );
    laserDot.position.set(0, 0, 0.026);
    this.lidarHeadGroup.add(laserDot);
    this.group.add(this.lidarHeadGroup);

    // Champagne metallic-rimmed top cap of LDS turret
    const turretCap = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(turretR - 0.002, turretR, 0.006, 36)),
      whiteShellMat,
    );
    turretCap.position.set(0, ROBOT_HEIGHT - 0.003, turretZ);
    turretCap.castShadow = true;
    this.group.add(turretCap);

    const turretRim = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(turretR - 0.002, 0.0022, 8, 36)),
      champagneMat,
    );
    turretRim.rotation.x = Math.PI / 2;
    turretRim.position.set(0, ROBOT_HEIGHT - 0.005, turretZ);
    this.group.add(turretRim);

    // Main TriCut drive wheels (side-by-side underneath chassis)
    const wheelGeo = this.track(new THREE.CylinderGeometry(0.032, 0.032, 0.018, 24));
    wheelGeo.rotateZ(Math.PI / 2);
    this.leftWheel = new THREE.Mesh(wheelGeo, wheelRubberMat);
    this.leftWheel.position.set(0.118, 0.032, 0.008);
    this.group.add(this.leftWheel);

    this.rightWheel = new THREE.Mesh(wheelGeo, wheelRubberMat);
    this.rightWheel.position.set(-0.118, 0.032, 0.008);
    this.group.add(this.rightWheel);

    // SideReach™ extendable side brush (front-right flank: local -X, +Z)
    this.sideBrushPivot.position.set(-0.095, 0.014, 0.098);
    this.sideBrushArm = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(0.055, 0.012, 0.022, 2, 0.004)),
      champagneMat,
    );
    this.sideBrushArm.position.set(-0.016, 0.006, 0);
    this.sideBrushPivot.add(this.sideBrushArm);

    this.sideBrushHub.position.set(-0.018, -0.004, 0.006);
    const hubCap = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 16)),
      darkTrimMat,
    );
    this.sideBrushHub.add(hubCap);

    // 3 swept flexible nylon arms reaching cleanly outward
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const arm = new THREE.Mesh(
        this.track(new RoundedBoxGeometry(0.004, 0.004, 0.068, 1, 0.0015)),
        bristleMat,
      );
      arm.position.set(Math.sin(a) * 0.032, -0.003, Math.cos(a) * 0.032);
      arm.rotation.y = a;
      this.sideBrushHub.add(arm);
      const tip = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.009, 0.005, 0.014)),
        bristleMat,
      );
      tip.position.set(Math.sin(a) * 0.062, -0.003, Math.cos(a) * 0.062);
      tip.rotation.y = a + 0.3;
      this.sideBrushHub.add(tip);
    }
    this.sideBrushPivot.add(this.sideBrushHub);
    this.group.add(this.sideBrushPivot);

    // MopExtend™ RoboSwing dual rear rotary microfiber mop pads
    const mopTex = this.track(createMopPadTexture());
    const mopMat = this.track(
      new THREE.MeshStandardMaterial({
        map: mopTex,
        roughness: 0.92,
      }),
    );
    const mopGeo = this.track(new THREE.CylinderGeometry(0.068, 0.07, 0.012, 32));
    const mopPlateGeo = this.track(new THREE.CylinderGeometry(0.044, 0.052, 0.014, 20));

    // Left mop pad (+X)
    const leftPad = new THREE.Mesh(mopGeo, mopMat);
    leftPad.castShadow = true;
    leftPad.receiveShadow = true;
    const leftPlate = new THREE.Mesh(mopPlateGeo, whiteShellMat);
    leftPlate.position.y = 0.011;
    this.mopLeftGroup.add(leftPad, leftPlate);
    this.mopLeftGroup.position.set(0.072, 0.006, -0.088);
    this.group.add(this.mopLeftGroup);

    // Right mop pad (-X) on visible articulated MopExtend™ swing arm
    const rightPad = new THREE.Mesh(mopGeo, mopMat);
    rightPad.castShadow = true;
    rightPad.receiveShadow = true;
    const rightPlate = new THREE.Mesh(mopPlateGeo, whiteShellMat);
    rightPlate.position.y = 0.011;
    this.mopRightGroup.add(rightPad, rightPlate);
    this.mopRightGroup.position.set(-0.072, 0.006, -0.088);
    this.group.add(this.mopRightGroup);

    this.mopRightArm = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(0.075, 0.012, 0.028, 2, 0.004)),
      champagneMat,
    );
    this.mopRightArm.position.set(-0.045, 0.024, -0.088);
    this.group.add(this.mopRightArm);

    // Optional 3D LiDAR laser fan (hidden by default, toggled in HUD)
    const rayCount = 72;
    this.lidarPositions = new Float32Array(rayCount * 2 * 3);
    const lidarGeo = this.track(new THREE.BufferGeometry());
    lidarGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.lidarPositions, 3),
    );
    const lidarMat = this.track(
      new THREE.LineBasicMaterial({
        color: '#0d9488',
        transparent: true,
        opacity: 0.36,
      }),
    );
    this.lidarRays = new THREE.LineSegments(lidarGeo, lidarMat);
    this.lidarRays.visible = false;
    this.lidarRays.frustumCulled = false;
    this.group.add(this.lidarRays);
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  public setLidarRaysVisible(visible: boolean): void {
    this.lidarRays.visible = visible;
  }

  public update(snapshot: SimSnapshot): void {
    const { pose, actuators, state, dockPhase } = snapshot;

    // Position and orient robot in world space (+Z forward, -X right flank)
    this.group.position.set(pose.x, 0, pose.z);
    this.group.rotation.y = pose.yaw;

    // Spin turret optics
    this.lidarHeadGroup.rotation.y = actuators.lidarAngle;

    // Roll wheels from travel distance
    const distDelta = actuators.wheelDistance - this.lastWheelDistance;
    this.lastWheelDistance = actuators.wheelDistance;
    const wheelDeltaRot = distDelta / 0.032;
    this.leftWheel.rotation.x += wheelDeltaRot;
    this.rightWheel.rotation.x += wheelDeltaRot;

    // SideReach™ articulated extension (along local -X / +Z)
    const sExt = actuators.sideBrushExtend;
    this.sideBrushHub.position.set(
      -0.018 - sExt * 0.92,
      -0.004,
      0.006 + sExt * 0.32,
    );
    this.sideBrushArm.scale.x = 1 + (sExt / 0.045) * 0.72;
    this.sideBrushArm.position.x = -0.016 - sExt * 0.45;
    this.sideBrushHub.rotation.y = -actuators.sideBrushSpin;

    // MopExtend™ RoboSwing right pad + 10.5 mm vertical rug lift on both pads
    const liftY = 0.006 + actuators.mopLiftMm * 0.001;
    const mExt = actuators.mopExtend;
    this.mopLeftGroup.position.set(0.072, liftY, -0.088);
    this.mopLeftGroup.rotation.y = actuators.mopSpin;

    this.mopRightGroup.position.set(-0.072 - mExt, liftY, -0.088);
    this.mopRightGroup.rotation.y = -actuators.mopSpin;

    this.mopRightArm.position.set(-0.048 - mExt * 0.5, 0.018 + liftY, -0.088);
    this.mopRightArm.scale.x = 1 + (mExt / 0.04) * 0.65;

    // LED status ring color cues
    const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.005);
    if (state === 'CLEANING') {
      this.statusRingMat.emissive.set(actuators.suctionBoost ? '#0ea5e9' : '#f8fafc');
      this.statusRingMat.emissiveIntensity = actuators.suctionBoost ? 1.1 : 0.85;
    } else if (state === 'PAUSED') {
      this.statusRingMat.emissive.set('#f59e0b');
      this.statusRingMat.emissiveIntensity = 0.5 + pulse * 0.7;
    } else if (state === 'RETURNING_HOME' || state === 'DOCKING') {
      this.statusRingMat.emissive.set('#06b6d4');
      this.statusRingMat.emissiveIntensity = 0.8 + pulse * 0.5;
    } else if (state === 'DOCK_MAINTENANCE') {
      this.statusRingMat.emissive.set(dockPhase === 'MOP_WASH' ? '#fb923c' : '#60a5fa');
      this.statusRingMat.emissiveIntensity = 0.85 + pulse * 0.6;
    } else {
      this.statusRingMat.emissive.set('#10b981');
      this.statusRingMat.emissiveIntensity = 0.55;
    }

    // Update 3D LiDAR laser fan in robot local coordinates when visible
    if (this.lidarRays.visible && snapshot.lidarHits.length > 0) {
      const cos = Math.cos(-pose.yaw);
      const sin = Math.sin(-pose.yaw);
      const y = 0.086;
      const count = Math.min(72, snapshot.lidarHits.length);
      for (let i = 0; i < count; i++) {
        const hit = snapshot.lidarHits[i];
        const dx = hit.x - pose.x;
        const dz = hit.z - pose.z;
        const lx = dx * cos + dz * sin;
        const lz = -dx * sin + dz * cos;
        const base = i * 6;
        this.lidarPositions[base] = 0;
        this.lidarPositions[base + 1] = y;
        this.lidarPositions[base + 2] = 0.02;
        this.lidarPositions[base + 3] = lx;
        this.lidarPositions[base + 4] = y;
        this.lidarPositions[base + 5] = lz;
      }
      this.lidarRays.geometry.attributes.position.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  }
}
