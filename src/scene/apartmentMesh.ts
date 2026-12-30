import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  COFFEE_TABLE_TOP,
  DINING_TABLE_TOP,
  OBSTACLES,
  RUGS,
  WALLS,
} from '../simulation/apartmentLayout';
import {
  APARTMENT_DEPTH,
  APARTMENT_WIDTH,
  CameraViewId,
  WallSegment,
} from '../simulation/types';
import {
  createFabricTexture,
  createOakFloorTextures,
  createRugTextures,
  createTravertineTileTextures,
} from './textures';

function makeRounded(
  w: number,
  h: number,
  d: number,
  radius: number,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const geo = new RoundedBoxGeometry(
    w,
    h,
    d,
    3,
    Math.min(radius, w * 0.45, h * 0.45, d * 0.45),
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

export class ApartmentScene {
  public readonly group = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly northFadeMats: Array<{
    mat: THREE.Material & { opacity: number; depthWrite: boolean };
    baseOpacity: number;
  }> = [];
  private readonly westFadeMats: Array<{
    mat: THREE.Material & { opacity: number; depthWrite: boolean };
    baseOpacity: number;
  }> = [];
  private northOpacity = 1;
  private westOpacity = 1;

  constructor() {
    this.buildFloors();
    this.buildRugs();
    this.buildWalls();
    this.buildFurniture();
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildFloors(): void {
    // Subfloor slab giving crisp architectural thickness beneath the cutaway
    const slabGeo = this.track(
      new THREE.BoxGeometry(APARTMENT_WIDTH + 0.16, 0.16, APARTMENT_DEPTH + 0.16),
    );
    const slabMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#d8d2c7',
        roughness: 0.9,
      }),
    );
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.set(APARTMENT_WIDTH / 2, -0.081, APARTMENT_DEPTH / 2);
    slab.receiveShadow = true;
    this.group.add(slab);

    // Warm Scandinavian oak plank floor across Living, Dining, Bedroom, Hallway
    const oakNorthTex = createOakFloorTextures(5.2, 2.3);
    this.track(oakNorthTex.map);
    this.track(oakNorthTex.bumpMap);
    this.track(oakNorthTex.roughnessMap);

    const oakNorthMat = this.track(
      new THREE.MeshStandardMaterial({
        map: oakNorthTex.map,
        bumpMap: oakNorthTex.bumpMap,
        bumpScale: 0.008,
        roughnessMap: oakNorthTex.roughnessMap,
        roughness: 0.56,
        metalness: 0.02,
      }),
    );

    // Main oak expanse (north wing 0..9.6 x 0..4.2)
    const oakNorthGeo = this.track(new THREE.PlaneGeometry(9.6, 4.2));
    const oakNorth = new THREE.Mesh(oakNorthGeo, oakNorthMat);
    oakNorth.rotation.x = -Math.PI / 2;
    oakNorth.position.set(4.8, 0, 2.1);
    oakNorth.receiveShadow = true;
    this.group.add(oakNorth);

    // South-west oak expanse (Bedroom + Hallway 0..5.6 x 4.2..7.6) with matched plank scale
    const oakSWTex = createOakFloorTextures(3.03, 1.86);
    this.track(oakSWTex.map);
    this.track(oakSWTex.bumpMap);
    this.track(oakSWTex.roughnessMap);

    const oakSWMat = this.track(
      new THREE.MeshStandardMaterial({
        map: oakSWTex.map,
        bumpMap: oakSWTex.bumpMap,
        bumpScale: 0.008,
        roughnessMap: oakSWTex.roughnessMap,
        roughness: 0.56,
        metalness: 0.02,
      }),
    );

    const oakSWGeo = this.track(new THREE.PlaneGeometry(5.6, 3.4));
    const oakSW = new THREE.Mesh(oakSWGeo, oakSWMat);
    oakSW.rotation.x = -Math.PI / 2;
    oakSW.position.set(2.8, 0, 5.9);
    oakSW.receiveShadow = true;
    this.group.add(oakSW);

    // Kitchen travertine tile floor (5.6..9.6 x 4.2..7.6)
    const tile = createTravertineTileTextures(4, 3.4);
    this.track(tile.map);
    this.track(tile.bumpMap);
    this.track(tile.roughnessMap);

    const tileMat = this.track(
      new THREE.MeshStandardMaterial({
        map: tile.map,
        bumpMap: tile.bumpMap,
        bumpScale: 0.01,
        roughnessMap: tile.roughnessMap,
        roughness: 0.44,
        metalness: 0.04,
      }),
    );

    const kitGeo = this.track(new THREE.PlaneGeometry(4.0, 3.4));
    const kitFloor = new THREE.Mesh(kitGeo, tileMat);
    kitFloor.rotation.x = -Math.PI / 2;
    kitFloor.position.set(7.6, 0.0005, 5.9);
    kitFloor.receiveShadow = true;
    this.group.add(kitFloor);

    // Subtle brushed-brass transition strips at kitchen doorways
    const brassMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#b59d6c',
        roughness: 0.32,
        metalness: 0.78,
      }),
    );
    const stripDining = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(1.4, 0.004, 0.03)),
      brassMat,
    );
    stripDining.position.set(6.9, 0.001, 4.2);
    stripDining.receiveShadow = true;
    this.group.add(stripDining);

    const stripHall = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.03, 0.004, 1.1)),
      brassMat,
    );
    stripHall.position.set(5.6, 0.001, 5.15);
    stripHall.receiveShadow = true;
    this.group.add(stripHall);
  }

  private buildRugs(): void {
    for (const rug of RUGS) {
      const w = rug.rect.maxX - rug.rect.minX;
      const d = rug.rect.maxZ - rug.rect.minZ;
      const cx = (rug.rect.minX + rug.rect.maxX) / 2;
      const cz = (rug.rect.minZ + rug.rect.maxZ) / 2;

      const tex = createRugTextures(rug.baseHex, rug.accentHex, w * 1.4, d * 1.4);
      this.track(tex.map);
      this.track(tex.bumpMap);

      const mat = this.track(
        new THREE.MeshStandardMaterial({
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: 0.015,
          roughness: 0.96,
          metalness: 0.0,
        }),
      );
      const mesh = makeRounded(w, rug.height, d, 0.003, mat, false, true);
      mesh.position.set(cx, rug.height * 0.5, cz);
      this.group.add(mesh);

      // Subtle bound edge trim
      const trimMat = this.track(
        new THREE.MeshStandardMaterial({
          color: rug.accentHex,
          roughness: 0.95,
        }),
      );
      const trimGeo = this.track(
        new RoundedBoxGeometry(w + 0.012, rug.height * 0.7, d + 0.012, 2, 0.003),
      );
      const trim = new THREE.Mesh(trimGeo, trimMat);
      trim.position.set(cx, rug.height * 0.35, cz);
      trim.receiveShadow = true;
      this.group.add(trim);
    }
  }

  private registerFadeMat(
    wall: WallSegment,
    mat: THREE.Material & { opacity: number; depthWrite: boolean },
    baseOpacity = 1,
  ): void {
    if (wall.fadeGroup === 'north') {
      this.northFadeMats.push({ mat, baseOpacity });
    } else if (wall.fadeGroup === 'west') {
      this.westFadeMats.push({ mat, baseOpacity });
    }
  }

  private makeWallMat(
    wall: WallSegment,
    color = '#e8e1d5',
    roughness = 0.88,
  ): THREE.MeshStandardMaterial {
    const mat = this.track(
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness: 0.0,
        transparent: Boolean(wall.fadeGroup),
        opacity: 1,
      }),
    );
    this.registerFadeMat(wall, mat, 1);
    return mat;
  }

  private buildWalls(): void {
    const baseboardColor = '#fbfaf7';
    const trimColor = '#e9e4da';

    for (const wall of WALLS) {
      const w = wall.rect.maxX - wall.rect.minX;
      const d = wall.rect.maxZ - wall.rect.minZ;
      const wallMat = this.makeWallMat(wall);
      const baseMat = this.makeWallMat(wall, baseboardColor, 0.65);
      const capMat = this.makeWallMat(wall, trimColor, 0.75);

      const alongX = w >= d;
      if (wall.windows && wall.windows.length > 0) {
        const frameMat = this.track(
          new THREE.MeshStandardMaterial({
            color: '#e6e2da',
            roughness: 0.55,
            transparent: Boolean(wall.fadeGroup),
            opacity: 1,
          }),
        );
        const glassMat = this.track(
          new THREE.MeshPhysicalMaterial({
            color: '#dfeeff',
            emissive: '#fff4df',
            emissiveIntensity: 0.55,
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
            roughness: 0.06,
            metalness: 0.0,
          }),
        );
        this.registerFadeMat(wall, frameMat, 1);
        this.registerFadeMat(wall, glassMat, 0.42);

        // Construct solid wall piers + window sills + headers around sunlit cutouts
        const totalLen = alongX ? w : d;
        const thick = alongX ? d : w;
        const sorted = [...wall.windows].sort(
          (a, b) => a.offsetStart - b.offsetStart,
        );
        let cursor = 0;

        const addBox = (
          startAlong: number,
          lenAlong: number,
          y0: number,
          y1: number,
          mat: THREE.Material,
          cast = true,
        ) => {
          if (lenAlong <= 0.001 || y1 <= y0) return;
          const h = y1 - y0;
          const geo = this.track(
            new THREE.BoxGeometry(
              alongX ? lenAlong : thick,
              h,
              alongX ? thick : lenAlong,
            ),
          );
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(
            alongX ? wall.rect.minX + startAlong + lenAlong / 2 : (wall.rect.minX + wall.rect.maxX) / 2,
            y0 + h / 2,
            alongX ? (wall.rect.minZ + wall.rect.maxZ) / 2 : wall.rect.minZ + startAlong + lenAlong / 2,
          );
          mesh.castShadow = cast;
          mesh.receiveShadow = true;
          this.group.add(mesh);
        };

        for (const win of sorted) {
          addBox(cursor, win.offsetStart - cursor, 0, wall.height, wallMat);
          // Sill below window
          addBox(win.offsetStart, win.length, 0, win.sillY, wallMat);
          // Header above window
          addBox(
            win.offsetStart,
            win.length,
            win.sillY + win.height,
            wall.height,
            wallMat,
          );
          // Glowing daylight window glass (does NOT cast shadow so sunlight pours in!)
          addBox(
            win.offsetStart,
            win.length,
            win.sillY,
            win.sillY + win.height,
            glassMat,
            false,
          );

          // Window frame & center mullion
          const frameDepth = thick + 0.025;
          const sillGeo = this.track(
            new THREE.BoxGeometry(
              alongX ? win.length + 0.06 : frameDepth,
              0.035,
              alongX ? frameDepth : win.length + 0.06,
            ),
          );
          const sillMesh = new THREE.Mesh(sillGeo, frameMat);
          sillMesh.position.set(
            alongX ? wall.rect.minX + win.offsetStart + win.length / 2 : (wall.rect.minX + wall.rect.maxX) / 2,
            win.sillY,
            alongX ? (wall.rect.minZ + wall.rect.maxZ) / 2 : wall.rect.minZ + win.offsetStart + win.length / 2,
          );
          this.group.add(sillMesh);

          const mullionGeo = this.track(
            new THREE.BoxGeometry(
              alongX ? 0.03 : thick + 0.015,
              win.height,
              alongX ? thick + 0.015 : 0.03,
            ),
          );
          const mullion = new THREE.Mesh(mullionGeo, frameMat);
          mullion.position.set(
            alongX ? wall.rect.minX + win.offsetStart + win.length / 2 : (wall.rect.minX + wall.rect.maxX) / 2,
            win.sillY + win.height / 2,
            alongX ? (wall.rect.minZ + wall.rect.maxZ) / 2 : wall.rect.minZ + win.offsetStart + win.length / 2,
          );
          this.group.add(mullion);

          cursor = win.offsetStart + win.length;
        }
        addBox(cursor, totalLen - cursor, 0, wall.height, wallMat);
      } else {
        const geo = this.track(new THREE.BoxGeometry(w, wall.height, d));
        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.position.set(
          (wall.rect.minX + wall.rect.maxX) / 2,
          wall.height / 2,
          (wall.rect.minZ + wall.rect.maxZ) / 2,
        );
        mesh.castShadow = wall.height > 0.6;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }

      // Baseboard trim (0.08 m tall, crisp white — iconic for SideReach & MopExtend close-ups!)
      const bb = new THREE.Mesh(
        this.track(
          new THREE.BoxGeometry(
            w + (alongX ? 0 : 0.016),
            0.08,
            d + (alongX ? 0.016 : 0),
          ),
        ),
        baseMat,
      );
      bb.position.set(
        (wall.rect.minX + wall.rect.maxX) / 2,
        0.04,
        (wall.rect.minZ + wall.rect.maxZ) / 2,
      );
      bb.receiveShadow = true;
      this.group.add(bb);

      // Clean cutaway top trim cap
      const cap = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w + 0.008, 0.022, d + 0.008)),
        capMat,
      );
      cap.position.set(
        (wall.rect.minX + wall.rect.maxX) / 2,
        wall.height + 0.011,
        (wall.rect.minZ + wall.rect.maxZ) / 2,
      );
      cap.receiveShadow = true;
      this.group.add(cap);
    }
  }

  private buildFurniture(): void {
    const oakMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#c49d70', roughness: 0.5, metalness: 0.02 }),
    );
    const darkWalnutMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#6b4f39', roughness: 0.52, metalness: 0.02 }),
    );
    const sofaTex = this.track(createFabricTexture('#e6dfd5'));
    const sofaMat = this.track(
      new THREE.MeshStandardMaterial({ map: sofaTex, roughness: 0.94 }),
    );
    const chairTex = this.track(createFabricTexture('#9ba89a'));
    const sageFabricMat = this.track(
      new THREE.MeshStandardMaterial({ map: chairTex, roughness: 0.92 }),
    );
    const terraMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#c98063', roughness: 0.9 }),
    );
    const bedTex = this.track(createFabricTexture('#ece8e0'));
    const duvetMat = this.track(
      new THREE.MeshStandardMaterial({ map: bedTex, roughness: 0.95 }),
    );
    const cabinetMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#f3f1ec', roughness: 0.45 }),
    );
    const cabinetLowerMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#d7dcd4', roughness: 0.52 }),
    );
    const quartzMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#f8f7f4', roughness: 0.18, metalness: 0.04 }),
    );
    const charcoalMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.45, metalness: 0.15 }),
    );
    const brushedMetalMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#cfd4d8', roughness: 0.25, metalness: 0.85 }),
    );
    const brassMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#c0a268', roughness: 0.28, metalness: 0.82 }),
    );

    // Living Room TV Console + slim TV
    const tvObs = OBSTACLES.find((o) => o.id === 'tv-console')!;
    if (tvObs.shape === 'rect') {
      const w = tvObs.rect.maxX - tvObs.rect.minX;
      const d = tvObs.rect.maxZ - tvObs.rect.minZ;
      const cx = (tvObs.rect.minX + tvObs.rect.maxX) / 2;
      const cz = (tvObs.rect.minZ + tvObs.rect.maxZ) / 2;
      const body = makeRounded(w, 0.38, d, 0.02, oakMat);
      body.position.set(cx, 0.28, cz);
      this.group.add(body);
      // Recessed dark plinth base
      const plinth = makeRounded(w - 0.12, 0.09, d - 0.08, 0.01, charcoalMat);
      plinth.position.set(cx, 0.045, cz);
      this.group.add(plinth);
      // Drawer seam lines
      const seamMat = this.track(
        new THREE.MeshStandardMaterial({ color: '#9e7a52', roughness: 0.7 }),
      );
      for (const ox of [-0.6, 0, 0.6]) {
        const pull = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.18, 0.012, 0.02)),
          brassMat,
        );
        pull.position.set(cx + ox, 0.36, cz + d / 2 + 0.006);
        this.group.add(pull);
        if (ox !== 0.6) {
          const seam = new THREE.Mesh(
            this.track(new THREE.BoxGeometry(0.008, 0.34, 0.01)),
            seamMat,
          );
          seam.position.set(cx + ox + 0.3, 0.28, cz + d / 2 + 0.002);
          this.group.add(seam);
        }
      }
      // Slim modern TV on console
      const screen = makeRounded(1.56, 0.88, 0.03, 0.01, charcoalMat);
      screen.position.set(cx, 1.0, cz - 0.05);
      this.group.add(screen);
      const stand = makeRounded(0.46, 0.02, 0.2, 0.006, brushedMetalMat);
      stand.position.set(cx, 0.48, cz - 0.04);
      this.group.add(stand);
      const neck = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.1, 0.12, 0.04)),
        brushedMetalMat,
      );
      neck.position.set(cx, 0.54, cz - 0.05);
      this.group.add(neck);
    }

    // Potted Monstera Plant
    const plantObs = OBSTACLES.find((o) => o.id === 'monstera')!;
    if (plantObs.shape === 'circle') {
      const pGroup = new THREE.Group();
      pGroup.position.set(plantObs.center.x, 0, plantObs.center.z);
      const potMat = this.track(
        new THREE.MeshStandardMaterial({ color: '#ede7dc', roughness: 0.7 }),
      );
      const pot = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.19, 0.145, 0.34, 24)),
        potMat,
      );
      pot.position.y = 0.17;
      pot.castShadow = true;
      pot.receiveShadow = true;
      pGroup.add(pot);
      const soil = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.175, 0.175, 0.03, 18)),
        this.track(new THREE.MeshStandardMaterial({ color: '#4c3829', roughness: 1 })),
      );
      soil.position.y = 0.33;
      pGroup.add(soil);

      const leafMat = this.track(
        new THREE.MeshStandardMaterial({
          color: '#466a4b',
          roughness: 0.48,
          side: THREE.DoubleSide,
        }),
      );
      const stemMat = this.track(
        new THREE.MeshStandardMaterial({ color: '#39573d', roughness: 0.65 }),
      );
      const leafAngles = [0.2, 1.1, 2.0, 2.9, 3.8, 4.7, 5.5];
      leafAngles.forEach((a, i) => {
        const stemH = 0.38 + (i % 3) * 0.14;
        const stem = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.01, 0.013, stemH, 8)),
          stemMat,
        );
        stem.position.set(Math.cos(a) * 0.08, 0.32 + stemH * 0.45, Math.sin(a) * 0.08);
        stem.rotation.z = -Math.cos(a) * 0.42;
        stem.rotation.x = Math.sin(a) * 0.42;
        pGroup.add(stem);

        const leaf = new THREE.Mesh(
          this.track(new THREE.SphereGeometry(0.13 + (i % 2) * 0.03, 12, 8)),
          leafMat,
        );
        leaf.scale.set(1.2, 0.12, 0.92);
        leaf.position.set(
          Math.cos(a) * (0.18 + (i % 2) * 0.06),
          0.32 + stemH * 0.85,
          Math.sin(a) * (0.18 + (i % 2) * 0.06),
        );
        leaf.rotation.y = -a;
        leaf.rotation.z = -0.35;
        leaf.castShadow = true;
        pGroup.add(leaf);
      });
      this.group.add(pGroup);
    }

    // Living Room Sofa
    const sofaObs = OBSTACLES.find((o) => o.id === 'sofa')!;
    if (sofaObs.shape === 'rect') {
      const w = sofaObs.rect.maxX - sofaObs.rect.minX;
      const d = sofaObs.rect.maxZ - sofaObs.rect.minZ;
      const cx = (sofaObs.rect.minX + sofaObs.rect.maxX) / 2;
      const cz = (sofaObs.rect.minZ + sofaObs.rect.maxZ) / 2;
      const base = makeRounded(w, 0.24, d, 0.04, sofaMat);
      base.position.set(cx, 0.16, cz);
      this.group.add(base);
      const plinth = makeRounded(w - 0.08, 0.06, d - 0.1, 0.015, darkWalnutMat);
      plinth.position.set(cx, 0.03, cz);
      this.group.add(plinth);
      const back = makeRounded(0.22, 0.56, d, 0.07, sofaMat);
      back.position.set(sofaObs.rect.minX + 0.11, 0.48, cz);
      this.group.add(back);
      for (const zOff of [-d / 2 + 0.1, d / 2 - 0.1]) {
        const arm = makeRounded(w, 0.36, 0.18, 0.05, sofaMat);
        arm.position.set(cx, 0.38, cz + zOff);
        this.group.add(arm);
      }
      // 3 plush seat cushions + back cushions
      const cCount = 3;
      const cLen = (d - 0.38) / cCount;
      for (let i = 0; i < cCount; i++) {
        const zc = sofaObs.rect.minZ + 0.19 + cLen * (i + 0.5);
        const seat = makeRounded(w - 0.22, 0.15, cLen - 0.02, 0.045, sofaMat);
        seat.position.set(cx + 0.1, 0.34, zc);
        this.group.add(seat);
        const backC = makeRounded(0.16, 0.32, cLen - 0.04, 0.05, sofaMat);
        backC.position.set(sofaObs.rect.minX + 0.28, 0.54, zc);
        backC.rotation.z = 0.14;
        this.group.add(backC);
      }
      // Throw pillows
      const p1 = makeRounded(0.11, 0.32, 0.34, 0.045, terraMat);
      p1.position.set(sofaObs.rect.minX + 0.36, 0.54, sofaObs.rect.minZ + 0.38);
      p1.rotation.set(0.2, 0.22, 0.28);
      this.group.add(p1);
      const p2 = makeRounded(0.11, 0.3, 0.32, 0.045, sageFabricMat);
      p2.position.set(sofaObs.rect.minX + 0.36, 0.53, sofaObs.rect.maxZ - 0.4);
      p2.rotation.set(-0.22, -0.18, 0.26);
      this.group.add(p2);
    }

    // Lounge Armchair
    const armObs = OBSTACLES.find((o) => o.id === 'armchair')!;
    if (armObs.shape === 'rect') {
      const cx = (armObs.rect.minX + armObs.rect.maxX) / 2;
      const cz = (armObs.rect.minZ + armObs.rect.maxZ) / 2;
      const ag = new THREE.Group();
      ag.position.set(cx, 0, cz);
      ag.rotation.y = -0.65;
      const seat = makeRounded(0.68, 0.16, 0.64, 0.04, sageFabricMat);
      seat.position.set(0, 0.32, 0);
      ag.add(seat);
      const back = makeRounded(0.68, 0.42, 0.16, 0.05, sageFabricMat);
      back.position.set(0, 0.56, 0.24);
      back.rotation.x = -0.14;
      ag.add(back);
      for (const sx of [-0.3, 0.3]) {
        const arm = makeRounded(0.1, 0.24, 0.6, 0.03, sageFabricMat);
        arm.position.set(sx, 0.42, 0);
        ag.add(arm);
        for (const sz of [-0.24, 0.24]) {
          const leg = new THREE.Mesh(
            this.track(new THREE.CylinderGeometry(0.022, 0.015, 0.26, 12)),
            darkWalnutMat,
          );
          leg.position.set(sx * 0.9, 0.13, sz);
          leg.castShadow = true;
          ag.add(leg);
        }
      }
      this.group.add(ag);
    }

    // Coffee Table (4 slim legs from OBSTACLES + rounded elevated top)
    for (const obs of OBSTACLES) {
      if (obs.kind === 'coffee-leg' && obs.shape === 'circle') {
        const leg = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(obs.radius, obs.radius * 0.72, obs.height, 16)),
          oakMat,
        );
        leg.position.set(obs.center.x, obs.height / 2, obs.center.z);
        leg.castShadow = true;
        leg.receiveShadow = true;
        this.group.add(leg);
      }
    }
    const ctW = COFFEE_TABLE_TOP.rect.maxX - COFFEE_TABLE_TOP.rect.minX;
    const ctD = COFFEE_TABLE_TOP.rect.maxZ - COFFEE_TABLE_TOP.rect.minZ;
    const ctTop = makeRounded(ctW, COFFEE_TABLE_TOP.thickness, ctD, 0.016, oakMat);
    ctTop.position.set(
      (COFFEE_TABLE_TOP.rect.minX + COFFEE_TABLE_TOP.rect.maxX) / 2,
      COFFEE_TABLE_TOP.topY - COFFEE_TABLE_TOP.thickness / 2,
      (COFFEE_TABLE_TOP.rect.minZ + COFFEE_TABLE_TOP.rect.maxZ) / 2,
    );
    this.group.add(ctTop);
    // Decorative coffee table book + ceramic mug
    const book = makeRounded(0.28, 0.032, 0.22, 0.004, this.track(new THREE.MeshStandardMaterial({ color: '#455966', roughness: 0.7 })));
    book.position.set(2.58, COFFEE_TABLE_TOP.topY + 0.016, 2.3);
    book.rotation.y = 0.16;
    this.group.add(book);
    const mug = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.042, 0.038, 0.08, 18)),
      this.track(new THREE.MeshStandardMaterial({ color: '#f5f0e7', roughness: 0.28 })),
    );
    mug.position.set(3.04, COFFEE_TABLE_TOP.topY + 0.04, 2.36);
    mug.castShadow = true;
    this.group.add(mug);

    // Slippers obstacle (3DAdapt™ floor object)
    const slipObs = OBSTACLES.find((o) => o.id === 'slippers')!;
    if (slipObs.shape === 'rect') {
      const cx = (slipObs.rect.minX + slipObs.rect.maxX) / 2;
      const cz = (slipObs.rect.minZ + slipObs.rect.maxZ) / 2;
      const slipMat = this.track(
        new THREE.MeshStandardMaterial({ color: '#a29280', roughness: 0.92 }),
      );
      const soleMat = this.track(
        new THREE.MeshStandardMaterial({ color: '#e5ddd2', roughness: 0.7 }),
      );
      for (const [ox, oz, ry] of [
        [-0.07, 0.01, 0.18],
        [0.07, -0.01, -0.14],
      ]) {
        const sg = new THREE.Group();
        sg.position.set(cx + ox, 0, cz + oz);
        sg.rotation.y = ry;
        const sole = makeRounded(0.09, 0.018, 0.23, 0.008, soleMat);
        sole.position.y = 0.009;
        sg.add(sole);
        const vamp = makeRounded(0.086, 0.055, 0.12, 0.024, slipMat);
        vamp.position.set(0, 0.038, 0.03);
        sg.add(vamp);
        this.group.add(sg);
      }
    }

    // Dining Table & 4 Chairs & Sideboard
    for (const obs of OBSTACLES) {
      if (obs.kind === 'dining-leg' && obs.shape === 'circle') {
        const leg = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(obs.radius, obs.radius * 0.7, obs.height, 16)),
          darkWalnutMat,
        );
        leg.position.set(obs.center.x, obs.height / 2, obs.center.z);
        leg.castShadow = true;
        this.group.add(leg);
      } else if (obs.kind === 'dining-chair' && obs.shape === 'rect') {
        const cx = (obs.rect.minX + obs.rect.maxX) / 2;
        const cz = (obs.rect.minZ + obs.rect.maxZ) / 2;
        const faceSign = cz < 2.0 ? 1 : -1;
        const cg = new THREE.Group();
        cg.position.set(cx, 0, cz);
        const seat = makeRounded(0.42, 0.055, 0.4, 0.02, sageFabricMat);
        seat.position.y = 0.45;
        cg.add(seat);
        const back = makeRounded(0.4, 0.34, 0.045, 0.018, darkWalnutMat);
        back.position.set(0, 0.65, -faceSign * 0.19);
        cg.add(back);
        for (const lx of [-0.17, 0.17]) {
          for (const lz of [-0.16, 0.16]) {
            const leg = new THREE.Mesh(
              this.track(new THREE.CylinderGeometry(0.018, 0.014, 0.44, 12)),
              darkWalnutMat,
            );
            leg.position.set(lx, 0.22, lz);
            leg.castShadow = true;
            cg.add(leg);
          }
        }
        this.group.add(cg);
      }
    }
    const dtW = DINING_TABLE_TOP.rect.maxX - DINING_TABLE_TOP.rect.minX;
    const dtD = DINING_TABLE_TOP.rect.maxZ - DINING_TABLE_TOP.rect.minZ;
    const dtTop = makeRounded(dtW, DINING_TABLE_TOP.thickness, dtD, 0.018, darkWalnutMat);
    dtTop.position.set(
      (DINING_TABLE_TOP.rect.minX + DINING_TABLE_TOP.rect.maxX) / 2,
      DINING_TABLE_TOP.topY - DINING_TABLE_TOP.thickness / 2,
      (DINING_TABLE_TOP.rect.minZ + DINING_TABLE_TOP.rect.maxZ) / 2,
    );
    this.group.add(dtTop);
    // Ceramic bowl centerpiece on dining table
    const bowl = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.14, 24, 16, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55)),
      this.track(new THREE.MeshStandardMaterial({ color: '#ece7de', roughness: 0.3, side: THREE.DoubleSide })),
    );
    bowl.position.set(7.6, DINING_TABLE_TOP.topY + 0.08, 2.0);
    bowl.castShadow = true;
    this.group.add(bowl);

    // Sideboard
    const sbObs = OBSTACLES.find((o) => o.id === 'sideboard')!;
    if (sbObs.shape === 'rect') {
      const w = sbObs.rect.maxX - sbObs.rect.minX;
      const d = sbObs.rect.maxZ - sbObs.rect.minZ;
      const cx = (sbObs.rect.minX + sbObs.rect.maxX) / 2;
      const cz = (sbObs.rect.minZ + sbObs.rect.maxZ) / 2;
      const body = makeRounded(w, sbObs.height, d, 0.02, oakMat);
      body.position.set(cx, sbObs.height / 2, cz);
      this.group.add(body);
    }

    // Bedroom Bed + Nightstands + Lamps + Wardrobe
    const bedObs = OBSTACLES.find((o) => o.id === 'bed')!;
    if (bedObs.shape === 'rect') {
      const w = bedObs.rect.maxX - bedObs.rect.minX;
      const d = bedObs.rect.maxZ - bedObs.rect.minZ;
      const cx = (bedObs.rect.minX + bedObs.rect.maxX) / 2;
      const cz = (bedObs.rect.minZ + bedObs.rect.maxZ) / 2;
      const frame = makeRounded(w, 0.24, d, 0.03, oakMat);
      frame.position.set(cx, 0.14, cz);
      this.group.add(frame);
      const headboard = makeRounded(0.11, 0.96, d + 0.04, 0.03, sageFabricMat);
      headboard.position.set(bedObs.rect.minX + 0.055, 0.48, cz);
      this.group.add(headboard);
      const mattress = makeRounded(w - 0.12, 0.22, d - 0.08, 0.05, duvetMat);
      mattress.position.set(cx + 0.04, 0.36, cz);
      this.group.add(mattress);
      const blanket = makeRounded(w * 0.62, 0.23, d - 0.04, 0.06, sageFabricMat);
      blanket.position.set(bedObs.rect.maxX - w * 0.31, 0.37, cz);
      this.group.add(blanket);
      for (const pz of [cz - 0.36, cz + 0.36]) {
        const pillow = makeRounded(0.42, 0.14, 0.56, 0.055, duvetMat);
        pillow.position.set(bedObs.rect.minX + 0.36, 0.5, pz);
        pillow.rotation.z = 0.16;
        this.group.add(pillow);
      }
    }

    const lampShadeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#fff6e4',
        emissive: '#ffdfaa',
        emissiveIntensity: 0.45,
        roughness: 0.85,
      }),
    );
    for (const nsId of ['nightstand-n', 'nightstand-s']) {
      const ns = OBSTACLES.find((o) => o.id === nsId)!;
      if (ns.shape === 'rect') {
        const w = ns.rect.maxX - ns.rect.minX;
        const d = ns.rect.maxZ - ns.rect.minZ;
        const cx = (ns.rect.minX + ns.rect.maxX) / 2;
        const cz = (ns.rect.minZ + ns.rect.maxZ) / 2;
        const body = makeRounded(w, ns.height, d, 0.02, oakMat);
        body.position.set(cx, ns.height / 2, cz);
        this.group.add(body);
        const lampBase = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.06, 0.075, 0.18, 16)),
          brassMat,
        );
        lampBase.position.set(cx, ns.height + 0.09, cz);
        this.group.add(lampBase);
        const shade = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.08, 0.13, 0.16, 20)),
          lampShadeMat,
        );
        shade.position.set(cx, ns.height + 0.24, cz);
        this.group.add(shade);
      }
    }

    const wardObs = OBSTACLES.find((o) => o.id === 'wardrobe')!;
    if (wardObs.shape === 'rect') {
      const w = wardObs.rect.maxX - wardObs.rect.minX;
      const d = wardObs.rect.maxZ - wardObs.rect.minZ;
      const cx = (wardObs.rect.minX + wardObs.rect.maxX) / 2;
      const cz = (wardObs.rect.minZ + wardObs.rect.maxZ) / 2;
      const body = makeRounded(w, wardObs.height, d, 0.02, cabinetMat);
      body.position.set(cx, wardObs.height / 2, cz);
      this.group.add(body);
      for (const hx of [-0.08, 0.08]) {
        const handle = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.016, 0.28, 0.025)),
          brassMat,
        );
        handle.position.set(cx + hx, 1.0, wardObs.rect.minZ - 0.012);
        this.group.add(handle);
      }
    }

    // Hallway shoe bench
    const benchObs = OBSTACLES.find((o) => o.id === 'shoe-bench')!;
    if (benchObs.shape === 'rect') {
      const w = benchObs.rect.maxX - benchObs.rect.minX;
      const d = benchObs.rect.maxZ - benchObs.rect.minZ;
      const cx = (benchObs.rect.minX + benchObs.rect.maxX) / 2;
      const cz = (benchObs.rect.minZ + benchObs.rect.maxZ) / 2;
      const base = makeRounded(w, 0.34, d, 0.02, oakMat);
      base.position.set(cx, 0.17, cz);
      this.group.add(base);
      const cushion = makeRounded(w - 0.04, 0.09, d - 0.03, 0.03, sofaMat);
      cushion.position.set(cx, 0.39, cz);
      this.group.add(cushion);
    }

    // Kitchen L-Cabinets + Quartz Counter + Sink + Hob
    for (const kId of ['kitchen-east', 'kitchen-south']) {
      const k = OBSTACLES.find((o) => o.id === kId)!;
      if (k.shape === 'rect') {
        const minX = k.rect.minX;
        const maxX = k.rect.maxX;
        // Start east counter south of the tall fridge (which extends to z=4.97)
        const minZ = kId === 'kitchen-east' ? 4.98 : k.rect.minZ;
        const maxZ = k.rect.maxZ;
        const w = maxX - minX;
        const d = maxZ - minZ;
        const cx = (minX + maxX) / 2;
        const cz = (minZ + maxZ) / 2;

        // Recessed toe-kick
        const kick = makeRounded(w - 0.06, 0.1, d - 0.06, 0.006, charcoalMat);
        kick.position.set(cx, 0.05, cz);
        this.group.add(kick);
        // Cabinet body
        const cab = makeRounded(w, 0.76, d, 0.012, cabinetLowerMat);
        cab.position.set(cx, 0.48, cz);
        this.group.add(cab);
        // Quartz countertop overhang (south counter ends flush at east quartz edge x=8.94)
        const topW = kId === 'kitchen-south' ? w : w + 0.02;
        const topX = kId === 'kitchen-south' ? cx - 0.01 : cx;
        const top = makeRounded(topW, 0.04, d + 0.02, 0.008, quartzMat);
        top.position.set(topX, 0.88, cz);
        this.group.add(top);
      }
    }
    // Sink basin + faucet on east counter
    const sink = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.42, 0.012, 0.56)),
      brushedMetalMat,
    );
    sink.position.set(9.22, 0.902, 5.45);
    this.group.add(sink);
    const faucet = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.08, 0.014, 10, 20, Math.PI)),
      brushedMetalMat,
    );
    faucet.position.set(9.4, 0.98, 5.45);
    faucet.rotation.y = Math.PI / 2;
    this.group.add(faucet);

    // Induction cooktop on south counter
    const hob = makeRounded(0.68, 0.01, 0.44, 0.004, charcoalMat);
    hob.position.set(7.7, 0.905, 7.22);
    this.group.add(hob);
    const burnerMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#50565f', roughness: 0.4 }),
    );
    for (const [bx, bz] of [
      [-0.17, -0.09],
      [0.17, -0.09],
      [-0.17, 0.09],
      [0.17, 0.09],
    ]) {
      const ring = new THREE.Mesh(
        this.track(new THREE.RingGeometry(0.055, 0.068, 24)),
        burnerMat,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(7.7 + bx, 0.912, 7.22 + bz);
      this.group.add(ring);
    }

    // Tall brushed-steel fridge on north end of east cabinet
    const fridge = makeRounded(0.56, 1.82, 0.62, 0.025, brushedMetalMat);
    fridge.position.set(9.24, 0.91, 4.66);
    this.group.add(fridge);

    // Pet feeding bowls (3DAdapt™ obstacle in Kitchen)
    const petObs = OBSTACLES.find((o) => o.id === 'pet-bowls')!;
    if (petObs.shape === 'rect') {
      const cx = (petObs.rect.minX + petObs.rect.maxX) / 2;
      const cz = (petObs.rect.minZ + petObs.rect.maxZ) / 2;
      const mat = makeRounded(0.46, 0.008, 0.34, 0.01, this.track(new THREE.MeshStandardMaterial({ color: '#8ea39d', roughness: 0.78 })));
      mat.position.set(cx, 0.004, cz);
      this.group.add(mat);

      const bowlOuterMat = this.track(new THREE.MeshStandardMaterial({ color: '#f3f2ef', roughness: 0.28 }));
      const waterMat = this.track(new THREE.MeshPhysicalMaterial({ color: '#9fd8f0', roughness: 0.05, clearcoat: 1 }));
      const kibbleMat = this.track(new THREE.MeshStandardMaterial({ color: '#6d4b31', roughness: 0.9 }));

      for (const [ox, isWater] of [
        [-0.11, true],
        [0.11, false],
      ] as const) {
        const outer = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.082, 0.095, 0.055, 22)),
          bowlOuterMat,
        );
        outer.position.set(cx + ox, 0.032, cz);
        outer.castShadow = true;
        this.group.add(outer);
        const fill = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.072, 0.072, 0.012, 20)),
          isWater ? waterMat : kibbleMat,
        );
        fill.position.set(cx + ox, 0.052, cz);
        this.group.add(fill);
      }
    }
  }

  public updateWallFade(
    cameraPos: THREE.Vector3,
    mode: CameraViewId,
    dt: number,
  ): void {
    const fadeNorth = mode === 'orbit' && cameraPos.z < 0.75;
    const fadeWest = mode === 'orbit' && cameraPos.x < 0.75;

    const targetNorth = fadeNorth ? 0.14 : 1.0;
    const targetWest = fadeWest ? 0.14 : 1.0;
    const k = Math.min(1, dt * 8);

    this.northOpacity += (targetNorth - this.northOpacity) * k;
    this.westOpacity += (targetWest - this.westOpacity) * k;

    for (const entry of this.northFadeMats) {
      const op = entry.baseOpacity * this.northOpacity;
      entry.mat.opacity = op;
      entry.mat.depthWrite = op > 0.6;
    }
    for (const entry of this.westFadeMats) {
      const op = entry.baseOpacity * this.westOpacity;
      entry.mat.opacity = op;
      entry.mat.depthWrite = op > 0.6;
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
