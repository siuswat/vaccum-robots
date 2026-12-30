import * as THREE from 'three';
import { DOCK_CONFIG, HEAVY_DIRT_ZONES, RUGS } from '../simulation/apartmentLayout';
import { OccupancyGrid } from '../simulation/occupancyGrid';
import {
  APARTMENT_DEPTH,
  APARTMENT_WIDTH,
  CleanBrushEvent,
  HEAVY_DIRT_LOAD,
  Vec2,
} from '../simulation/types';

const CANVAS_W = 1024;
const CANVAS_H = Math.round((APARTMENT_DEPTH / APARTMENT_WIDTH) * CANVAS_W); // 810

interface ParticleItem {
  x: number;
  z: number;
  baseY: number;
  scale: number;
  rotY: number;
  rotZ: number;
  state: 'idle' | 'sucking' | 'gone';
  suckProgress: number;
  startX: number;
  startZ: number;
}

interface HeavyClumpItem extends ParticleItem {
  cellIdx: number;
  suckThreshold: number;
  lastRatio: number;
}

/**
 * Four-layer visual floor feedback:
 * 1) Live-erasing floor dirt/scuff canvas mask
 * 2) Grid-driven heavy dirty dust patches (fading across multiple passes below Max!)
 * 3) Glistening evaporating wet-mop sheen canvas trail (masked off rugs!)
 * 4) ~720 instanced 3D dust/crumbs/hair + 180 heavy dirt clumps
 */
export class FloorCleaningLayer {
  public readonly group = new THREE.Group();
  private readonly grid: OccupancyGrid;

  private readonly dirtCanvas: HTMLCanvasElement;
  private readonly dirtCtx: CanvasRenderingContext2D;
  private readonly dirtTex: THREE.CanvasTexture;
  private dirtDirty = false;

  private readonly heavyColorCanvas: HTMLCanvasElement;
  private readonly heavyColorCtx: CanvasRenderingContext2D;
  private readonly heavyColorTex: THREE.CanvasTexture;
  private readonly heavyMaskCanvas: HTMLCanvasElement;
  private readonly heavyMaskCtx: CanvasRenderingContext2D;
  private readonly heavyMaskImage: ImageData;
  private readonly heavyMaskTex: THREE.CanvasTexture;
  private heavyMaskDirty = false;

  private readonly wetCanvas: HTMLCanvasElement;
  private readonly wetCtx: CanvasRenderingContext2D;
  private readonly wetTex: THREE.CanvasTexture;
  private wetDirty = false;
  private wetFadeTimer = 0;
  private wetRemainingSec = 0;

  private readonly dustMesh: THREE.InstancedMesh;
  private readonly crumbMesh: THREE.InstancedMesh;
  private readonly hairMesh: THREE.InstancedMesh;
  private readonly heavyClumpMesh: THREE.InstancedMesh;
  private readonly dustItems: ParticleItem[] = [];
  private readonly crumbItems: ParticleItem[] = [];
  private readonly hairItems: ParticleItem[] = [];
  private readonly heavyClumpItems: HeavyClumpItem[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(grid: OccupancyGrid) {
    this.grid = grid;

    // Layer 1: Dirt & scuff mask plane (y = 0.0018)
    this.dirtCanvas = document.createElement('canvas');
    this.dirtCanvas.width = CANVAS_W;
    this.dirtCanvas.height = CANVAS_H;
    this.dirtCtx = this.dirtCanvas.getContext('2d')!;
    this.dirtTex = this.track(new THREE.CanvasTexture(this.dirtCanvas));
    this.dirtTex.colorSpace = THREE.SRGBColorSpace;
    this.dirtTex.anisotropy = 4;

    const dirtMat = this.track(
      new THREE.MeshStandardMaterial({
        map: this.dirtTex,
        transparent: true,
        depthWrite: false,
        roughness: 0.96,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const planeGeo = this.track(
      new THREE.PlaneGeometry(APARTMENT_WIDTH, APARTMENT_DEPTH),
    );
    const dirtPlane = new THREE.Mesh(planeGeo, dirtMat);
    dirtPlane.rotation.x = -Math.PI / 2;
    dirtPlane.position.set(APARTMENT_WIDTH / 2, 0.0018, APARTMENT_DEPTH / 2);
    dirtPlane.receiveShadow = true;
    this.group.add(dirtPlane);

    // Layer 2: Heavy dirty dust patches driven directly by OccupancyGrid.dirtGrid (y = 0.0020)
    this.heavyColorCanvas = document.createElement('canvas');
    this.heavyColorCanvas.width = CANVAS_W;
    this.heavyColorCanvas.height = CANVAS_H;
    this.heavyColorCtx = this.heavyColorCanvas.getContext('2d')!;
    this.paintHeavyDirtVisuals();
    this.heavyColorTex = this.track(new THREE.CanvasTexture(this.heavyColorCanvas));
    this.heavyColorTex.colorSpace = THREE.SRGBColorSpace;
    this.heavyColorTex.anisotropy = 4;

    this.heavyMaskCanvas = document.createElement('canvas');
    this.heavyMaskCanvas.width = grid.cols;
    this.heavyMaskCanvas.height = grid.rows;
    this.heavyMaskCtx = this.heavyMaskCanvas.getContext('2d')!;
    this.heavyMaskImage = this.heavyMaskCtx.createImageData(grid.cols, grid.rows);
    this.heavyMaskTex = this.track(new THREE.CanvasTexture(this.heavyMaskCanvas));
    this.heavyMaskTex.minFilter = THREE.LinearFilter;
    this.heavyMaskTex.magFilter = THREE.LinearFilter;

    const heavyMat = this.track(
      new THREE.MeshStandardMaterial({
        map: this.heavyColorTex,
        alphaMap: this.heavyMaskTex,
        transparent: true,
        depthWrite: false,
        roughness: 0.98,
        polygonOffset: true,
        polygonOffsetFactor: -1.5,
      }),
    );
    const heavyPlane = new THREE.Mesh(planeGeo, heavyMat);
    heavyPlane.rotation.x = -Math.PI / 2;
    heavyPlane.position.set(APARTMENT_WIDTH / 2, 0.002, APARTMENT_DEPTH / 2);
    heavyPlane.receiveShadow = true;
    this.group.add(heavyPlane);

    // Layer 3: Glistening wet-mop sheen plane (y = 0.0024, clearcoat specular)
    this.wetCanvas = document.createElement('canvas');
    this.wetCanvas.width = CANVAS_W;
    this.wetCanvas.height = CANVAS_H;
    this.wetCtx = this.wetCanvas.getContext('2d')!;
    this.wetTex = this.track(new THREE.CanvasTexture(this.wetCanvas));
    this.wetTex.colorSpace = THREE.SRGBColorSpace;

    const wetMat = this.track(
      new THREE.MeshPhysicalMaterial({
        map: this.wetTex,
        transparent: true,
        depthWrite: false,
        roughness: 0.05,
        metalness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    const wetPlane = new THREE.Mesh(planeGeo, wetMat);
    wetPlane.rotation.x = -Math.PI / 2;
    wetPlane.position.set(APARTMENT_WIDTH / 2, 0.0024, APARTMENT_DEPTH / 2);
    wetPlane.receiveShadow = true;
    this.group.add(wetPlane);

    // Layer 4: Instanced 3D debris particles + heavy dirt clumps
    const dustGeo = this.track(new THREE.DodecahedronGeometry(0.011, 0));
    const dustMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#9c9284', roughness: 0.96 }),
    );
    this.dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, 280);
    this.dustMesh.receiveShadow = true;
    this.group.add(this.dustMesh);

    const crumbGeo = this.track(new THREE.BoxGeometry(0.013, 0.008, 0.012));
    const crumbMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#b48752', roughness: 0.85 }),
    );
    this.crumbMesh = new THREE.InstancedMesh(crumbGeo, crumbMat, 260);
    this.crumbMesh.receiveShadow = true;
    this.group.add(this.crumbMesh);

    const hairGeo = this.track(new THREE.BoxGeometry(0.032, 0.0028, 0.004));
    const hairMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#6b5c4d', roughness: 0.9 }),
    );
    this.hairMesh = new THREE.InstancedMesh(hairGeo, hairMat, 180);
    this.group.add(this.hairMesh);

    const heavyClumpGeo = this.track(new THREE.DodecahedronGeometry(0.016, 0));
    const heavyClumpMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#5b4331', roughness: 0.96 }),
    );
    this.heavyClumpMesh = new THREE.InstancedMesh(
      heavyClumpGeo,
      heavyClumpMat,
      180,
    );
    this.heavyClumpMesh.receiveShadow = true;
    this.group.add(this.heavyClumpMesh);

    this.resetMess();
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private worldToPx(x: number, z: number): { px: number; py: number } {
    return {
      px: (x / APARTMENT_WIDTH) * CANVAS_W,
      py: (z / APARTMENT_DEPTH) * CANVAS_H,
    };
  }

  private paintHeavyDirtVisuals(): void {
    const ctx = this.heavyColorCtx;
    ctx.fillStyle = '#5f4632';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const pxScale = CANVAS_W / APARTMENT_WIDTH;
    for (const zone of HEAVY_DIRT_ZONES) {
      const { px, py } = this.worldToPx(zone.x, zone.z);
      const rad = (zone.radius + 0.08) * pxScale;

      const grad = ctx.createRadialGradient(px, py, rad * 0.1, px, py, rad);
      grad.addColorStop(0, 'rgba(68, 46, 30, 0.98)');
      grad.addColorStop(0.55, 'rgba(92, 66, 44, 0.92)');
      grad.addColorStop(1, 'rgba(116, 88, 62, 0.72)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();

      // Gritty speckled dust/soil grains for tactile close-up contrast
      for (let i = 0; i < 140; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * rad * 0.92;
        const sx = px + Math.cos(a) * d;
        const sy = py + Math.sin(a) * d;
        const r = 1.2 + Math.random() * 3.8;
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(46, 31, 21, 0.78)'
            : i % 3 === 1
              ? 'rgba(130, 102, 74, 0.65)'
              : 'rgba(84, 62, 42, 0.72)';
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private syncHeavyMaskFromGrid(): void {
    const { cols, rows, heavyDirtZoneGrid, dirtGrid } = this.grid;
    const data = this.heavyMaskImage.data;
    for (let i = 0; i < cols * rows; i++) {
      const p = i * 4;
      const val =
        heavyDirtZoneGrid[i] >= 0
          ? Math.round((dirtGrid[i] / HEAVY_DIRT_LOAD) * 255)
          : 0;
      data[p] = val;
      data[p + 1] = val;
      data[p + 2] = val;
      data[p + 3] = 255;
    }
    this.heavyMaskCtx.putImageData(this.heavyMaskImage, 0, 0);
    this.heavyMaskDirty = true;
  }

  private spawnHeavyClumps(): void {
    this.heavyClumpItems.length = 0;
    const perZone = Math.floor(180 / HEAVY_DIRT_ZONES.length);
    for (let zIdx = 0; zIdx < HEAVY_DIRT_ZONES.length; zIdx++) {
      const zone = HEAVY_DIRT_ZONES[zIdx];
      const status = this.grid.getHeavyZoneStatus(zIdx);
      if (status.cells.length === 0) continue;

      for (let j = 0; j < perZone; j++) {
        const cellIdx = status.cells[j % status.cells.length];
        const cx = cellIdx % this.grid.cols;
        const cz = (cellIdx - cx) / this.grid.cols;
        const base = this.grid.cellToWorld(cx, cz);
        const jitterX = (Math.random() - 0.5) * this.grid.cellSize * 0.8;
        const jitterZ = (Math.random() - 0.5) * this.grid.cellSize * 0.8;
        const wx = base.x + jitterX;
        const wz = base.z + jitterZ;
        const ratio = this.grid.dirtGrid[cellIdx] / HEAVY_DIRT_LOAD;
        const suckThreshold =
          perZone > 1 ? (j / (perZone - 1)) * 0.74 : 0;

        this.heavyClumpItems.push({
          x: Math.hypot(wx - zone.x, wz - zone.z) <= zone.radius ? wx : base.x,
          z: Math.hypot(wx - zone.x, wz - zone.z) <= zone.radius ? wz : base.z,
          baseY: 0.006,
          scale: 0.82 + Math.random() * 0.62,
          rotY: Math.random() * Math.PI * 2,
          rotZ: (Math.random() - 0.5) * 0.3,
          state: 'idle',
          suckProgress: 0,
          startX: base.x,
          startZ: base.z,
          cellIdx,
          suckThreshold,
          lastRatio: ratio,
        });
      }
    }
  }

  public resetMess(): void {
    this.paintInitialDirt();
    this.syncHeavyMaskFromGrid();
    this.wetCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this.wetDirty = true;
    this.dirtDirty = true;
    this.wetFadeTimer = 0;
    this.wetRemainingSec = 0;

    this.spawnParticles(this.dustItems, 280, (r) => r === 'living' || r === 'bedroom' || r === 'hallway');
    this.spawnParticles(this.crumbItems, 260, (r) => r === 'dining' || r === 'kitchen' || r === 'living');
    this.spawnParticles(this.hairItems, 180, (r) => r === 'living' || r === 'bedroom');
    this.spawnHeavyClumps();

    this.syncInstancedMesh(this.dustMesh, this.dustItems);
    this.syncInstancedMesh(this.crumbMesh, this.crumbItems);
    this.syncInstancedMesh(this.hairMesh, this.hairItems);
    this.syncHeavyClumpMesh();
    this.flushTextures();
  }

  private paintInitialDirt(): void {
    const ctx = this.dirtCtx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle overall warm dust veil
    for (let i = 0; i < 420; i++) {
      const wx = 0.25 + Math.random() * (APARTMENT_WIDTH - 0.5);
      const wz = 0.25 + Math.random() * (APARTMENT_DEPTH - 0.5);
      if (this.grid.isPointOnRug(wx, wz)) continue;
      if (Math.hypot(wx - DOCK_CONFIG.x, wz - DOCK_CONFIG.dockedPose.z) < 0.65) {
        continue;
      }
      if (!this.grid.isWalkableWorld(wx, wz)) continue;

      const { px, py } = this.worldToPx(wx, wz);
      const r = 10 + Math.random() * 26;
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      const alpha = 0.1 + Math.random() * 0.16;
      g.addColorStop(0, `rgba(116, 102, 84, ${alpha})`);
      g.addColorStop(1, 'rgba(116, 102, 84, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Punch clean holes over PowerDock bay so dock looks spotless
    const dockPt = this.worldToPx(DOCK_CONFIG.x, 0.35);
    ctx.globalCompositeOperation = 'destination-out';
    const dGrad = ctx.createRadialGradient(dockPt.px, dockPt.py, 10, dockPt.px, dockPt.py, 48);
    dGrad.addColorStop(0, 'rgba(0,0,0,1)');
    dGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = dGrad;
    ctx.beginPath();
    ctx.arc(dockPt.px, dockPt.py, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  private spawnParticles(
    out: ParticleItem[],
    count: number,
    preferRoom: (room: string) => boolean,
  ): void {
    out.length = 0;
    let attempts = 0;
    while (out.length < count && attempts < count * 20) {
      attempts++;
      const wx = 0.2 + Math.random() * (APARTMENT_WIDTH - 0.4);
      const wz = 0.2 + Math.random() * (APARTMENT_DEPTH - 0.4);
      const { cx, cz } = this.grid.worldToCell(wx, wz);
      if (!this.grid.isReachableCell(cx, cz)) continue;
      if (Math.hypot(wx - DOCK_CONFIG.x, wz - DOCK_CONFIG.dockedPose.z) < 0.72) {
        continue;
      }
      const room = this.grid.getRoomAtCell(cx, cz);
      if (!preferRoom(room) && Math.random() > 0.28) continue;

      const onRug = this.grid.isPointOnRug(wx, wz);
      out.push({
        x: wx,
        z: wz,
        baseY: onRug ? 0.011 : 0.004,
        scale: 0.72 + Math.random() * 0.72,
        rotY: Math.random() * Math.PI * 2,
        rotZ: (Math.random() - 0.5) * 0.25,
        state: 'idle',
        suckProgress: 0,
        startX: wx,
        startZ: wz,
      });
    }
  }

  private syncInstancedMesh(
    mesh: THREE.InstancedMesh,
    items: ParticleItem[],
  ): void {
    for (let i = 0; i < mesh.count; i++) {
      const it = items[i];
      if (!it || it.state === 'gone') {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.position.set(0, -1, 0);
      } else {
        const s = it.state === 'sucking' ? it.scale * (1 - it.suckProgress) : it.scale;
        const yLift = it.state === 'sucking' ? Math.sin(it.suckProgress * Math.PI) * 0.03 : 0;
        this.dummy.position.set(it.x, it.baseY + yLift, it.z);
        this.dummy.rotation.set(0, it.rotY, it.rotZ);
        this.dummy.scale.setScalar(Math.max(0.001, s));
      }
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private syncHeavyClumpMesh(): void {
    const mesh = this.heavyClumpMesh;
    for (let i = 0; i < mesh.count; i++) {
      const it = this.heavyClumpItems[i];
      if (!it || it.state === 'gone') {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.position.set(0, -1, 0);
      } else {
        const ratio = Math.max(0, this.grid.dirtGrid[it.cellIdx] / HEAVY_DIRT_LOAD);
        const shrink = it.state === 'sucking'
          ? 1 - it.suckProgress
          : 0.55 + 0.45 * ratio;
        const yLift = it.state === 'sucking' ? Math.sin(it.suckProgress * Math.PI) * 0.03 : 0;
        this.dummy.position.set(it.x, it.baseY + yLift, it.z);
        this.dummy.rotation.set(0, it.rotY, it.rotZ);
        this.dummy.scale.setScalar(Math.max(0.001, it.scale * shrink));
      }
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  public applyClean(ev: CleanBrushEvent): void {
    // Erase dirt under main intake, side brush tip, and both mops
    const dCtx = this.dirtCtx;
    dCtx.globalCompositeOperation = 'destination-out';
    const pxScale = CANVAS_W / APARTMENT_WIDTH;

    const eraseDisc = (pt: Vec2, radiusM: number, hardness = 0.85) => {
      const { px, py } = this.worldToPx(pt.x, pt.z);
      const r = radiusM * pxScale;
      const g = dCtx.createRadialGradient(px, py, r * 0.15, px, py, r);
      g.addColorStop(0, `rgba(0,0,0,${hardness})`);
      g.addColorStop(0.7, `rgba(0,0,0,${hardness * 0.65})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      dCtx.fillStyle = g;
      dCtx.beginPath();
      dCtx.arc(px, py, r, 0, Math.PI * 2);
      dCtx.fill();
    };

    eraseDisc(ev.center, ev.radius * 0.92, 0.9);
    eraseDisc(ev.sideBrushPos, 0.095, 0.82);
    eraseDisc(ev.mopLeftPos, 0.085, 0.95);
    eraseDisc(ev.mopRightPos, 0.085, 0.95);
    dCtx.globalCompositeOperation = 'source-over';
    this.dirtDirty = true;

    if (ev.heavyDirtChanged) {
      this.syncHeavyMaskFromGrid();
    }

    // Paint glistening wet-mop sheen strictly on hard floors (clipped away from rugs!)
    if (ev.wetMopActive) {
      const wCtx = this.wetCtx;
      wCtx.save();
      // Mask out rugs cleanly so rugs never glisten wet
      wCtx.beginPath();
      wCtx.rect(0, 0, CANVAS_W, CANVAS_H);
      for (const rug of RUGS) {
        const minP = this.worldToPx(rug.rect.minX, rug.rect.minZ);
        const maxP = this.worldToPx(rug.rect.maxX, rug.rect.maxZ);
        wCtx.rect(
          maxP.px,
          minP.py,
          minP.px - maxP.px,
          maxP.py - minP.py,
        );
      }
      wCtx.clip('evenodd');

      const paintPad = (pt: Vec2) => {
        const { px, py } = this.worldToPx(pt.x, pt.z);
        const r = 0.072 * pxScale;
        const g = wCtx.createRadialGradient(px, py, r * 0.1, px, py, r);
        g.addColorStop(0, 'rgba(218, 236, 248, 0.34)');
        g.addColorStop(0.68, 'rgba(202, 228, 244, 0.22)');
        g.addColorStop(1, 'rgba(202, 228, 244, 0)');
        wCtx.fillStyle = g;
        wCtx.beginPath();
        wCtx.arc(px, py, r, 0, Math.PI * 2);
        wCtx.fill();
      };
      paintPad(ev.mopLeftPos);
      paintPad(ev.mopRightPos);
      wCtx.restore();
      this.wetDirty = true;
      this.wetRemainingSec = 20.0;
    }
  }

  public update(
    dt: number,
    isPaused: boolean,
    robotPos: Vec2,
    sideBrushPos: Vec2,
    isCleaning: boolean,
  ): void {
    // Evaporate wet-mop sheen to complete dryness over ~20 s (stops GPU uploads once dry)
    if (!isPaused && this.wetRemainingSec > 0) {
      this.wetRemainingSec = Math.max(0, this.wetRemainingSec - dt);
      this.wetFadeTimer += dt;
      if (this.wetRemainingSec <= 0) {
        this.wetCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
        this.wetFadeTimer = 0;
        this.wetDirty = true;
      } else if (this.wetFadeTimer >= 0.25) {
        this.wetFadeTimer -= 0.25;
        const wCtx = this.wetCtx;
        wCtx.globalCompositeOperation = 'destination-out';
        wCtx.fillStyle = 'rgba(0,0,0,0.065)';
        wCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        wCtx.globalCompositeOperation = 'source-over';
        this.wetDirty = true;
      }
    }

    // Update particle suction animations
    const stepPool = (items: ParticleItem[], mesh: THREE.InstancedMesh) => {
      let changed = false;
      for (const it of items) {
        if (it.state === 'gone') continue;
        if (it.state === 'idle' && isCleaning) {
          const dRobot = Math.hypot(it.x - robotPos.x, it.z - robotPos.z);
          const dBrush = Math.hypot(it.x - sideBrushPos.x, it.z - sideBrushPos.z);
          if (dRobot < 0.2 || dBrush < 0.1) {
            it.state = 'sucking';
            it.suckProgress = 0;
            it.startX = it.x;
            it.startZ = it.z;
            changed = true;
          }
        } else if (it.state === 'sucking' && !isPaused) {
          it.suckProgress += dt / 0.18;
          if (it.suckProgress >= 1) {
            it.state = 'gone';
            it.suckProgress = 1;
          } else {
            const k = it.suckProgress * it.suckProgress;
            it.x = it.startX + (robotPos.x - it.startX) * k;
            it.z = it.startZ + (robotPos.z - it.startZ) * k;
          }
          changed = true;
        }
      }
      if (changed) this.syncInstancedMesh(mesh, items);
    };

    stepPool(this.dustItems, this.dustMesh);
    stepPool(this.crumbItems, this.crumbMesh);
    stepPool(this.hairItems, this.hairMesh);

    // Update heavy 3D dirt clumps proportional to remaining dirt load
    let heavyChanged = false;
    for (const it of this.heavyClumpItems) {
      if (it.state === 'gone') continue;
      if (it.state === 'idle') {
        const ratio = this.grid.dirtGrid[it.cellIdx] / HEAVY_DIRT_LOAD;
        if (isCleaning && ratio <= it.suckThreshold) {
          it.state = 'sucking';
          it.suckProgress = 0;
          it.startX = it.x;
          it.startZ = it.z;
          heavyChanged = true;
        } else if (Math.abs(ratio - it.lastRatio) > 0.01) {
          it.lastRatio = ratio;
          heavyChanged = true;
        }
      } else if (it.state === 'sucking' && !isPaused) {
        it.suckProgress += dt / 0.2;
        if (it.suckProgress >= 1) {
          it.state = 'gone';
          it.suckProgress = 1;
        } else {
          const k = it.suckProgress * it.suckProgress;
          it.x = it.startX + (robotPos.x - it.startX) * k;
          it.z = it.startZ + (robotPos.z - it.startZ) * k;
        }
        heavyChanged = true;
      }
    }
    if (heavyChanged) this.syncHeavyClumpMesh();

    this.flushTextures();
  }

  private flushTextures(): void {
    if (this.dirtDirty) {
      this.dirtTex.needsUpdate = true;
      this.dirtDirty = false;
    }
    if (this.heavyMaskDirty) {
      this.heavyMaskTex.needsUpdate = true;
      this.heavyMaskDirty = false;
    }
    if (this.wetDirty) {
      this.wetTex.needsUpdate = true;
      this.wetDirty = false;
    }
  }

  public dispose(): void {
    this.dustMesh.dispose();
    this.crumbMesh.dispose();
    this.hairMesh.dispose();
    this.heavyClumpMesh.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
