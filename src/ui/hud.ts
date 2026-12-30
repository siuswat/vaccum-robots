import { CameraViewId, SimSnapshot, SpeedMultiplier } from '../simulation/types';

export interface HudCallbacks {
  onStart: () => void;
  onPause: () => void;
  onHome: () => void;
  onResetMess: () => void;
  onCycleSpeed: () => void;
  onToggleLidarRays: () => void;
  onToggleSound: () => void;
  onSelectView: (view: CameraViewId) => void;
}

function formatStateLabel(snapshot: SimSnapshot): string {
  switch (snapshot.state) {
    case 'DOCKED_IDLE':
      return 'Docked · Ready';
    case 'UNDOCKING':
      return 'Undocking…';
    case 'CLEANING': {
      const sub =
        snapshot.cleaningSubPhase === 'PERIMETER'
          ? 'Edges'
          : snapshot.cleaningSubPhase === 'STRIPES'
            ? 'Stripes'
            : 'Transit';
      return `Cleaning · ${snapshot.currentRoomLabel} (${sub})`;
    }
    case 'PAUSED':
      return `Paused · ${snapshot.currentRoomLabel}`;
    case 'RETURNING_HOME':
      return 'Returning to Base';
    case 'DOCKING':
      return 'Docking onto PowerDock';
    case 'DOCK_MAINTENANCE':
      if (snapshot.dockPhase === 'AUTO_EMPTY') return 'Dock · Auto-Emptying';
      if (snapshot.dockPhase === 'MOP_WASH') return 'Dock · 80°C Mop Wash';
      if (snapshot.dockPhase === 'HOT_AIR_DRY') return 'Dock · Hot-Air Drying';
      return 'Dock Maintenance';
  }
}

export class HudController {
  private readonly statusDot = document.getElementById('status-dot')!;
  private readonly statusText = document.getElementById('status-text')!;
  private readonly cleanProgress = document.getElementById('clean-progress')!;
  private readonly progressFill = document.getElementById('progress-fill')!;
  private readonly featureBadges = document.getElementById('feature-badges')!;
  private readonly announcer = document.getElementById('status-announcer')!;

  private readonly btnStart = document.getElementById('btn-start') as HTMLButtonElement;
  private readonly btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
  private readonly btnHome = document.getElementById('btn-home') as HTMLButtonElement;
  private readonly btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
  private readonly btnSpeed = document.getElementById('btn-speed') as HTMLButtonElement;
  private readonly btnLidar = document.getElementById('btn-lidar') as HTMLButtonElement;
  private readonly btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
  private readonly btnMinimapToggle = document.getElementById('btn-minimap-toggle') as HTMLButtonElement;
  private readonly minimapBody = document.getElementById('minimap-body')!;
  private readonly viewButtons: HTMLButtonElement[];

  private lastBadgeKey = '';
  private lastAnnouncedState = '';
  private isMinimapOpen = true;

  constructor(callbacks: HudCallbacks) {
    this.viewButtons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.view-btn'),
    );

    this.btnStart.addEventListener('click', () => {
      if (this.btnStart.getAttribute('aria-disabled') === 'true') return;
      callbacks.onStart();
    });
    this.btnPause.addEventListener('click', () => {
      if (this.btnPause.getAttribute('aria-disabled') === 'true') return;
      callbacks.onPause();
    });
    this.btnHome.addEventListener('click', () => {
      if (this.btnHome.getAttribute('aria-disabled') === 'true') return;
      callbacks.onHome();
    });
    this.btnReset.addEventListener('click', () => callbacks.onResetMess());
    this.btnSpeed.addEventListener('click', () => callbacks.onCycleSpeed());
    this.btnLidar.addEventListener('click', () => callbacks.onToggleLidarRays());
    this.btnSound.addEventListener('click', () => callbacks.onToggleSound());

    for (const btn of this.viewButtons) {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view as CameraViewId;
        callbacks.onSelectView(view);
      });
    }

    this.btnMinimapToggle.addEventListener('click', () => {
      this.isMinimapOpen = !this.isMinimapOpen;
      this.btnMinimapToggle.setAttribute(
        'aria-expanded',
        String(this.isMinimapOpen),
      );
      this.minimapBody.hidden = !this.isMinimapOpen;
    });
  }

  public isMiniMapVisible(): boolean {
    return this.isMinimapOpen;
  }

  public setActiveView(view: CameraViewId): void {
    for (const btn of this.viewButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.view === view));
    }
  }

  public setSpeed(speed: SpeedMultiplier): void {
    this.btnSpeed.textContent = `${speed}×`;
    this.btnSpeed.setAttribute(
      'aria-label',
      `Simulation speed ${speed}x. Click to cycle speed`,
    );
  }

  public setLidarRaysVisible(visible: boolean): void {
    this.btnLidar.setAttribute('aria-pressed', String(visible));
  }

  public setSoundEnabled(enabled: boolean): void {
    this.btnSound.setAttribute('aria-pressed', String(enabled));
    this.btnSound.setAttribute(
      'aria-label',
      enabled ? 'Sound on. Click to mute' : 'Sound muted. Click to unmute',
    );
    const label = this.btnSound.querySelector('span');
    if (label) label.textContent = enabled ? 'Sound' : 'Muted';
  }

  public announce(message: string): void {
    this.announcer.textContent = '';
    window.setTimeout(() => {
      this.announcer.textContent = message;
    }, 30);
  }

  public update(snapshot: SimSnapshot): void {
    this.statusDot.dataset.state = snapshot.state;
    const label = formatStateLabel(snapshot);
    this.statusText.textContent = label;

    const pct = Math.round(snapshot.cleanedPercent);
    this.cleanProgress.textContent = `${pct}% · ${snapshot.cleanedM2.toFixed(1)} m²`;
    this.progressFill.style.width = `${Math.min(100, snapshot.cleanedPercent).toFixed(1)}%`;

    // Update Start / Pause / Home disabled states (keeping focusable with aria-disabled)
    const canStart =
      snapshot.state === 'DOCKED_IDLE' ||
      snapshot.state === 'PAUSED' ||
      snapshot.state === 'DOCK_MAINTENANCE';
    const canPause =
      snapshot.state === 'UNDOCKING' ||
      snapshot.state === 'CLEANING' ||
      snapshot.state === 'RETURNING_HOME';
    const canHome =
      snapshot.state === 'UNDOCKING' ||
      snapshot.state === 'CLEANING' ||
      snapshot.state === 'PAUSED';

    this.btnStart.setAttribute('aria-disabled', String(!canStart));
    this.btnPause.setAttribute('aria-disabled', String(!canPause));
    this.btnHome.setAttribute('aria-disabled', String(!canHome));

    const startSpan = this.btnStart.querySelector('span');
    if (startSpan) {
      startSpan.textContent = snapshot.state === 'PAUSED' ? 'Resume' : 'Start';
    }

    // Update active hardware feature badges without thrashing DOM
    const badgeKey = snapshot.activeBadges.join('|');
    if (badgeKey !== this.lastBadgeKey) {
      this.lastBadgeKey = badgeKey;
      this.featureBadges.replaceChildren();
      for (const text of snapshot.activeBadges) {
        const span = document.createElement('span');
        span.className = 'badge';
        if (text.includes('80°C') || text.includes('Hot-Air')) {
          span.dataset.tone = 'amber';
        } else if (text.includes('Carpet') || text.includes('Lift')) {
          span.dataset.tone = 'sky';
        }
        span.textContent = text;
        this.featureBadges.appendChild(span);
      }
    }

    // Polite screen-reader announcements only on major state transitions
    if (snapshot.state !== this.lastAnnouncedState) {
      this.lastAnnouncedState = snapshot.state;
      if (snapshot.state === 'DOCKED_IDLE' && snapshot.cleanedPercent > 0) {
        this.announce('Dreame L50 Ultra CE docked and ready.');
      }
    }
  }
}
