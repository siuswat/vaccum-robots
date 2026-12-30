import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OccupancyGrid } from '../simulation/occupancyGrid';
import { APARTMENT_DEPTH, APARTMENT_WIDTH } from '../simulation/types';
import { ApartmentScene } from './apartmentMesh';
import { CameraRig } from './cameraRig';
import { FloorCleaningLayer } from './floorCleaningLayer';
import { PowerDockMesh } from './powerDockMesh';
import { DreameRobotMesh } from './robotMesh';

export class SceneManager {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly cameraRig: CameraRig;
  public readonly apartment: ApartmentScene;
  public readonly powerDock: PowerDockMesh;
  public readonly robot: DreameRobotMesh;
  public readonly floorCleaning: FloorCleaningLayer;

  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly backdropGeo: THREE.PlaneGeometry;
  private readonly backdropMat: THREE.MeshStandardMaterial;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, grid: OccupancyGrid) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#dfe6ee');
    this.scene.fog = new THREE.Fog('#dfe6ee', 20, 44);

    // Physically based room reflections for satin shell, metallic trim, and wet mop sheen
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.54;
    roomEnv.dispose();

    // Lighting rig: warm golden daylight key through North/West windows + balanced sky/floor bounce
    const hemi = new THREE.HemisphereLight('#eef5ff', '#ccbba2', 0.58);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff2da', 2.45);
    sun.position.set(-4.8, 8.8, -3.6);
    sun.target.position.set(APARTMENT_WIDTH / 2, 0, APARTMENT_DEPTH / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 28;
    sun.shadow.camera.left = -8.0;
    sun.shadow.camera.right = 8.0;
    sun.shadow.camera.top = 8.0;
    sun.shadow.camera.bottom = -8.0;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.024;
    this.scene.add(sun);
    this.scene.add(sun.target);

    const fill = new THREE.DirectionalLight('#dce8f8', 0.36);
    fill.position.set(12, 7.5, 11);
    this.scene.add(fill);

    // Soft architectural ground studio backdrop far below slab
    this.backdropGeo = new THREE.PlaneGeometry(80, 80);
    this.backdropMat = new THREE.MeshStandardMaterial({
      color: '#d8e0e8',
      roughness: 1.0,
      metalness: 0.0,
    });
    const backdrop = new THREE.Mesh(this.backdropGeo, this.backdropMat);
    backdrop.rotation.x = -Math.PI / 2;
    backdrop.position.set(APARTMENT_WIDTH / 2, -0.17, APARTMENT_DEPTH / 2);
    backdrop.receiveShadow = true;
    this.scene.add(backdrop);

    // Domain scene groups
    this.apartment = new ApartmentScene();
    this.scene.add(this.apartment.group);

    this.floorCleaning = new FloorCleaningLayer(grid);
    this.scene.add(this.floorCleaning.group);

    this.powerDock = new PowerDockMesh();
    this.scene.add(this.powerDock.group);

    this.robot = new DreameRobotMesh();
    this.scene.add(this.robot.group);

    this.cameraRig = new CameraRig(
      canvas,
      grid,
      window.innerWidth,
      window.innerHeight,
    );
  }

  public resize(): void {
    const w = this.canvas.parentElement?.clientWidth || window.innerWidth;
    const h = this.canvas.parentElement?.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.cameraRig.resize(w, h);
  }

  public render(): void {
    this.renderer.render(this.scene, this.cameraRig.camera);
  }

  public dispose(): void {
    this.cameraRig.dispose();
    this.apartment.dispose();
    this.floorCleaning.dispose();
    this.powerDock.dispose();
    this.robot.dispose();
    this.backdropGeo.dispose();
    this.backdropMat.dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
