import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DOCK_CONFIG } from '../simulation/apartmentLayout';
import {
  DOCK_DEPTH,
  DOCK_HEIGHT,
  DOCK_WIDTH,
  DockPhase,
} from '../simulation/types';

interface SteamParticle {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
  speedY: number;
}

/**
 * Dreame L50 Ultra CE Multifunctional PowerDock™ (340 W × 457 D × 590 H mm).
 * Features matte-white tower, champagne front panel, recessed AceClean™ DryBoard
 * washboard bay + ramp, translucent dual water tanks, LED status bar, and
 * animated 80°C hot-water wash steam wisps.
 */
export class PowerDockMesh {
  public readonly group = new THREE.Group();
  private readonly statusLedMat: THREE.MeshStandardMaterial;
  private readonly washGlowMat: THREE.MeshStandardMaterial;
  private readonly washLight: THREE.PointLight;
  private readonly steamParticles: SteamParticle[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    // Dock sits against North wall (z = 0.08), facing +Z
    this.group.position.set(DOCK_CONFIG.x, 0, DOCK_CONFIG.wallZ);

    const whiteMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: '#f5f4f0',
        roughness: 0.28,
        metalness: 0.02,
        clearcoat: 0.35,
      }),
    );
    const champagneMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#d8d4cc',
        roughness: 0.32,
        metalness: 0.38,
      }),
    );
    const darkTrayMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#32363c',
        roughness: 0.55,
        metalness: 0.12,
      }),
    );
    const cleanTankMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: '#a8d4ee',
        transparent: true,
        opacity: 0.58,
        roughness: 0.08,
        clearcoat: 1.0,
      }),
    );
    const dirtyTankMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: '#76828b',
        transparent: true,
        opacity: 0.56,
        roughness: 0.1,
        clearcoat: 0.9,
      }),
    );

    // Main rounded rear tower housing
    const towerDepth = 0.32;
    const tower = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(DOCK_WIDTH, DOCK_HEIGHT, towerDepth, 4, 0.022)),
      whiteMat,
    );
    tower.position.set(0, DOCK_HEIGHT / 2, towerDepth / 2);
    tower.castShadow = true;
    tower.receiveShadow = true;
    this.group.add(tower);

    // Champagne brushed front dust-bag service cover
    const frontCover = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(DOCK_WIDTH - 0.048, 0.24, 0.018, 3, 0.008)),
      champagneMat,
    );
    frontCover.position.set(0, 0.34, towerDepth + 0.003);
    frontCover.castShadow = true;
    this.group.add(frontCover);

    // Recessed AceClean™ DryBoard washboard base deck
    const baseDeck = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(DOCK_WIDTH, 0.036, DOCK_DEPTH - 0.03, 3, 0.01)),
      whiteMat,
    );
    baseDeck.position.set(0, 0.018, (DOCK_DEPTH - 0.03) / 2);
    baseDeck.castShadow = true;
    baseDeck.receiveShadow = true;
    this.group.add(baseDeck);

    // Dark washboard bay insert
    const bayInsert = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(DOCK_WIDTH - 0.04, 0.018, 0.24)),
      darkTrayMat,
    );
    bayInsert.position.set(0, 0.034, towerDepth * 0.62);
    bayInsert.receiveShadow = true;
    this.group.add(bayInsert);

    // Ribbed DryBoard ridges inside bay
    for (let i = -3; i <= 3; i++) {
      const rib = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.012, 0.012, 0.14)),
        whiteMat,
      );
      rib.position.set(i * 0.032, 0.042, towerDepth * 0.55);
      this.group.add(rib);
    }

    // Gently sloped textured entry ramp
    const ramp = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(DOCK_WIDTH - 0.016, 0.014, 0.11, 2, 0.004)),
      champagneMat,
    );
    ramp.position.set(0, 0.015, DOCK_DEPTH - 0.025);
    ramp.rotation.x = 0.14;
    ramp.receiveShadow = true;
    this.group.add(ramp);

    // Recessed docking overhang hood sides
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(
        this.track(new RoundedBoxGeometry(0.028, 0.145, 0.11, 2, 0.008)),
        whiteMat,
      );
      side.position.set(sx * (DOCK_WIDTH / 2 - 0.014), 0.095, towerDepth + 0.035);
      side.castShadow = true;
      this.group.add(side);
    }

    // Top dual translucent water tanks (4.5L Clean & 4.0L Used) peeking under lid rim
    const cleanTank = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(0.138, 0.095, 0.25, 3, 0.014)),
      cleanTankMat,
    );
    cleanTank.position.set(-0.078, DOCK_HEIGHT - 0.056, 0.16);
    this.group.add(cleanTank);

    const dirtyTank = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(0.138, 0.095, 0.25, 3, 0.014)),
      dirtyTankMat,
    );
    dirtyTank.position.set(0.078, DOCK_HEIGHT - 0.056, 0.16);
    this.group.add(dirtyTank);

    // Hinged top lid floating slightly above water tank rim for architectural realism
    const lid = new THREE.Mesh(
      this.track(new RoundedBoxGeometry(DOCK_WIDTH - 0.012, 0.02, towerDepth - 0.012, 3, 0.008)),
      whiteMat,
    );
    lid.position.set(0, DOCK_HEIGHT + 0.008, towerDepth / 2);
    lid.castShadow = true;
    this.group.add(lid);

    // Subtle front LED status bar
    this.statusLedMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#38bdf8',
        emissiveIntensity: 0.7,
        roughness: 0.2,
      }),
    );
    const ledStrip = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.09, 0.008, 0.006)),
      this.statusLedMat,
    );
    ledStrip.position.set(0, 0.485, towerDepth + 0.008);
    this.group.add(ledStrip);

    // Wash bay warm glow strip (activates during 80°C hot-water mop wash & dry)
    this.washGlowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffedd5',
        emissive: '#fb923c',
        emissiveIntensity: 0,
        roughness: 0.4,
      }),
    );
    const washStrip = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.24, 0.014, 0.01)),
      this.washGlowMat,
    );
    washStrip.position.set(0, 0.145, towerDepth + 0.004);
    this.group.add(washStrip);

    this.washLight = new THREE.PointLight('#fdba74', 0, 1.0, 2);
    this.washLight.position.set(0, 0.12, towerDepth + 0.06);
    this.group.add(this.washLight);

    // Lightweight translucent steam wisps for 80°C hot-water wash
    const steamGeo = this.track(new THREE.SphereGeometry(0.036, 10, 8));
    for (let i = 0; i < 18; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(steamGeo, mat);
      mesh.position.set((Math.random() - 0.5) * 0.2, 0.1, 0.28);
      this.group.add(mesh);
      this.steamParticles.push({
        mesh,
        age: Math.random() * 1.4,
        life: 1.1 + Math.random() * 0.7,
        driftX: (Math.random() - 0.5) * 0.05,
        driftZ: 0.03 + Math.random() * 0.04,
        speedY: 0.16 + Math.random() * 0.12,
      });
    }
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  public update(phase: DockPhase, phaseProgress: number, dt: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);

    if (phase === 'AUTO_EMPTY') {
      this.statusLedMat.emissive.set('#60a5fa');
      this.statusLedMat.emissiveIntensity = 0.7 + pulse * 0.8;
      this.washGlowMat.emissiveIntensity = 0;
      this.washLight.intensity = 0;
    } else if (phase === 'MOP_WASH') {
      this.statusLedMat.emissive.set('#fb923c');
      this.statusLedMat.emissiveIntensity = 0.8 + pulse * 0.9;
      this.washGlowMat.emissiveIntensity = 1.4 + pulse * 0.6;
      this.washLight.intensity = 0.85 + pulse * 0.35;
    } else if (phase === 'HOT_AIR_DRY') {
      this.statusLedMat.emissive.set('#fbbf24');
      this.statusLedMat.emissiveIntensity = 0.65 + pulse * 0.45;
      this.washGlowMat.emissiveIntensity = 0.75 * (1 - phaseProgress * 0.4);
      this.washLight.intensity = 0.45;
    } else {
      this.statusLedMat.emissive.set('#10b981');
      this.statusLedMat.emissiveIntensity = 0.55;
      this.washGlowMat.emissiveIntensity = 0;
      this.washLight.intensity = 0;
    }

    const emitSteam = phase === 'MOP_WASH' || phase === 'HOT_AIR_DRY';
    for (const p of this.steamParticles) {
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      if (!emitSteam) {
        mat.opacity = Math.max(0, mat.opacity - dt * 1.5);
        continue;
      }

      p.age += dt;
      if (p.age >= p.life) {
        p.age = 0;
        p.mesh.position.set(
          (Math.random() - 0.5) * 0.2,
          0.08 + Math.random() * 0.04,
          0.27 + Math.random() * 0.06,
        );
      }
      const t = p.age / p.life;
      p.mesh.position.x += p.driftX * dt;
      p.mesh.position.y += p.speedY * dt;
      p.mesh.position.z += p.driftZ * dt;
      const scale = 0.7 + t * 1.9;
      p.mesh.scale.setScalar(scale);
      const strength = phase === 'MOP_WASH' ? 0.3 : 0.14;
      mat.opacity = Math.sin(t * Math.PI) * strength;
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
