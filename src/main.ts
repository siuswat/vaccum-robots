import './styles/main.css';
import { SceneManager } from './scene/sceneManager';
import { OccupancyGrid } from './simulation/occupancyGrid';
import { RobotController } from './simulation/robotController';
import {
  CameraViewId,
  SimSnapshot,
  SpeedMultiplier,
  SUCTION_POWER_LABELS,
  SuctionPower,
} from './simulation/types';
import { SoundEngine } from './ui/audio';
import { HudController } from './ui/hud';
import { MiniMapRenderer } from './ui/minimap';

const SPEED_CYCLE: SpeedMultiplier[] = [1, 2, 4];
const POWER_CYCLE: SuctionPower[] = ['silent', 'normal', 'high', 'max'];

const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement;
const minimapCanvas = document.getElementById(
  'minimap-canvas',
) as HTMLCanvasElement;

const grid = new OccupancyGrid();
const controller = new RobotController(grid);
const sceneManager = new SceneManager(canvas, grid);
const miniMap = new MiniMapRenderer(minimapCanvas, grid);
const sound = new SoundEngine();

let lidarRaysVisible = false;
let soundEnabled = true;

const setView = (view: CameraViewId) => {
  sceneManager.cameraRig.setView(view);
  hud.setActiveView(view);
};

const setPower = (power: SuctionPower) => {
  sound.unlock();
  controller.setSuctionPower(power);
  hud.setSuctionPower(power);
  sound.playPowerTone(power);
  hud.announce(`Suction power set to ${SUCTION_POWER_LABELS[power]}.`);
};

const hud = new HudController({
  onStart: () => {
    sound.unlock();
    if (controller.start()) {
      sound.playChime('start');
      hud.announce('Cleaning started.');
    }
  },
  onPause: () => {
    sound.unlock();
    if (controller.pause()) {
      sound.playChime('pause');
      hud.announce('Cleaning paused.');
    }
  },
  onHome: () => {
    sound.unlock();
    if (controller.goHome()) {
      sound.playChime('home');
      hud.announce('Returning to PowerDock base.');
    }
  },
  onResetMess: () => {
    sound.unlock();
    controller.resetMess();
    sceneManager.floorCleaning.resetMess();
    hud.announce('Floor mess reset.');
  },
  onCycleSpeed: () => {
    sound.unlock();
    const cur = controller.getSpeedMultiplier();
    const next = SPEED_CYCLE[(SPEED_CYCLE.indexOf(cur) + 1) % SPEED_CYCLE.length];
    controller.setSpeedMultiplier(next);
    hud.setSpeed(next);
  },
  onSelectPower: (power) => {
    setPower(power);
  },
  onToggleLidarRays: () => {
    sound.unlock();
    lidarRaysVisible = !lidarRaysVisible;
    sceneManager.robot.setLidarRaysVisible(lidarRaysVisible);
    hud.setLidarRaysVisible(lidarRaysVisible);
  },
  onToggleSound: () => {
    sound.unlock();
    soundEnabled = !soundEnabled;
    sound.setEnabled(soundEnabled);
    hud.setSoundEnabled(soundEnabled);
  },
  onSelectView: (view) => {
    sound.unlock();
    setView(view);
  },
});

// Keyboard shortcuts: Space (Start/Pause), H (Home), P (Power), 1-5 (camera views)
window.addEventListener('keydown', (e) => {
  if (
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.repeat ||
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLTextAreaElement
  ) {
    return;
  }

  const key = e.key.toLowerCase();
  if (key === '1') {
    setView('orbit');
  } else if (key === '2') {
    setView('follow');
  } else if (key === '3') {
    setView('pov');
  } else if (key === '4') {
    setView('edge');
  } else if (key === '5') {
    setView('topdown');
  } else if (key === 'p') {
    const cur = controller.getSuctionPower();
    const next = POWER_CYCLE[(POWER_CYCLE.indexOf(cur) + 1) % POWER_CYCLE.length];
    setPower(next);
  } else if (key === 'h') {
    sound.unlock();
    if (controller.goHome()) {
      sound.playChime('home');
      hud.announce('Returning to PowerDock base.');
    }
  } else if (
    e.code === 'Space' &&
    !(
      e.target instanceof HTMLButtonElement &&
      e.target.getAttribute('aria-disabled') !== 'true'
    )
  ) {
    e.preventDefault();
    sound.unlock();
    const snap = controller.getSnapshot();
    if (snap.state === 'CLEANING' || snap.state === 'UNDOCKING' || snap.state === 'RETURNING_HOME') {
      if (controller.pause()) {
        sound.playChime('pause');
        hud.announce('Cleaning paused.');
      }
    } else if (controller.start()) {
      sound.playChime('start');
      hud.announce('Cleaning started.');
    }
  }
});

// Suspend/resume Web Audio when tab visibility changes
const onVisibilityChange = () => {
  sound.setPageVisible(document.visibilityState !== 'hidden');
};
document.addEventListener('visibilitychange', onVisibilityChange);

// Resize handler
const onResize = () => sceneManager.resize();
window.addEventListener('resize', onResize);
onResize();

// Expose read-only snapshot & view/power switchers for inspection/testing
declare global {
  interface Window {
    __DREAME_SIM__?: {
      getSnapshot: () => SimSnapshot;
      getCameraView: () => CameraViewId;
      setCameraView: (view: CameraViewId) => void;
      getSuctionPower: () => SuctionPower;
      setSuctionPower: (power: SuctionPower) => void;
    };
  }
}

window.__DREAME_SIM__ = {
  getSnapshot: () => controller.getSnapshot(),
  getCameraView: () => sceneManager.cameraRig.getView(),
  setCameraView: (view: CameraViewId) => setView(view),
  getSuctionPower: () => controller.getSuctionPower(),
  setSuctionPower: (power: SuctionPower) => setPower(power),
};

// Initial frame render
const initialSnap = controller.getSnapshot();
sceneManager.robot.update(initialSnap);
sceneManager.powerDock.update(initialSnap.dockPhase, initialSnap.dockPhaseProgress, 0.016);
hud.update(initialSnap);
miniMap.render(initialSnap);
sceneManager.render();

let lastTime = performance.now();
let minimapAccum = 0;
let rafId = 0;
let lastSideBrushPos = { x: initialSnap.pose.x, z: initialSnap.pose.z };

function tick(now: number): void {
  rafId = requestAnimationFrame(tick);

  if (document.visibilityState === 'hidden') {
    lastTime = now;
    return;
  }

  const rawDt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
  lastTime = now;

  const { cleanEvent, transitionEvent } = controller.step(rawDt);
  const snapshot = controller.getSnapshot();

  if (transitionEvent === 'docked') {
    sound.playChime('docked');
  } else if (transitionEvent === 'finished') {
    sound.playChime('home');
    hud.announce('Cleaning complete. Returning to PowerDock.');
  }

  if (cleanEvent) {
    sceneManager.floorCleaning.applyClean(cleanEvent);
    lastSideBrushPos = cleanEvent.sideBrushPos;
  } else {
    lastSideBrushPos = snapshot.pose;
  }

  sceneManager.floorCleaning.update(
    rawDt * snapshot.speedMultiplier,
    snapshot.state === 'PAUSED',
    snapshot.pose,
    lastSideBrushPos,
    snapshot.state === 'CLEANING',
  );
  sceneManager.robot.update(snapshot);
  sceneManager.powerDock.update(
    snapshot.dockPhase,
    snapshot.dockPhaseProgress,
    rawDt,
  );
  sceneManager.cameraRig.update(rawDt, snapshot);
  sceneManager.apartment.updateWallFade(
    sceneManager.cameraRig.camera.position,
    sceneManager.cameraRig.getView(),
    rawDt,
  );

  hud.update(snapshot);
  sound.update(snapshot);

  minimapAccum += rawDt;
  if (hud.isMiniMapVisible() && minimapAccum >= 0.08) {
    minimapAccum = 0;
    miniMap.render(snapshot);
  }

  sceneManager.render();
}

rafId = requestAnimationFrame(tick);

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafId);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('resize', onResize);
  sound.dispose();
  sceneManager.dispose();
});
