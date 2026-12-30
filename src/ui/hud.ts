import {
  CameraViewId,
  SimSnapshot,
  SpeedMultiplier,
  SuctionPower,
} from '../simulation/types';

export interface HudCallbacks {
  onStart: () => void;
  onPause: () => void;
  onHome: () => void;
  onResetMess: () => void;
  onCycleSpeed: () => void;
  onSelectPower: (power: SuctionPower) => void;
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
        snapshot.cleaningSubPhase === 'SPOT_DEEP'
          ? 'Deep Spot'
          : snapshot.cleaningSubPhase === 'PERIMETER'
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
  private readonly soundWaves = document.getElementById('sound-waves') as SVGElement | null;
  private readonly soundMuteSlash = document.getElementById('sound-mute-slash') as SVGElement | null;
  private readonly viewButtons: HTMLButtonElement[];
  private readonly powerButtons: HTMLButtonElement[];

  private lastBadgeKey = '';
  private lastAnnouncedState = '';
  private lastState = '';
  private lastStatusText = '';
  private lastCleanProgress = '';
  private lastWidthStr = '';
  private lastStartText = '';
  private lastCanStart: boolean | null = null;
  private lastCanPause: boolean | null = null;
  private lastCanHome: boolean | null = null;
  private isMinimapOpen: boolean;

  constructor(callbacks: HudCallbacks) {
    this.viewButtons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.view-btn'),
    );
    this.powerButtons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.power-btn'),
    );

    const mobileMq = window.matchMedia('(max-width: 640px)');
    this.isMinimapOpen = !mobileMq.matches;
    this.btnMinimapToggle.setAttribute(
      'aria-expanded',
      String(this.isMinimapOpen),
    );
    this.minimapBody.hidden = !this.isMinimapOpen;
    mobileMq.addEventListener('change', (e) => {
      if (e.matches && this.isMinimapOpen) {
        this.isMinimapOpen = false;
        this.btnMinimapToggle.setAttribute('aria-expanded', 'false');
        this.minimapBody.hidden = true;
      }
    });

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

    for (const btn of this.powerButtons) {
      btn.addEventListener('click', () => {
        const power = btn.dataset.power as SuctionPower;
        callbacks.onSelectPower(power);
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

  public setSuctionPower(power: SuctionPower): void {
    for (const btn of this.powerButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.power === power));
    }
  }

  public setSpeed(speed: SpeedMultiplier): void {
    this.btnSpeed.textContent = `${speed}×`;
    this.btnSpeed.setAttribute('aria-label', `${speed}× simulation speed`);
  }

  public setLidarRaysVisible(visible: boolean): void {
    this.btnLidar.setAttribute('aria-pressed', String(visible));
  }

  public setSoundEnabled(enabled: boolean): void {
    this.btnSound.setAttribute('aria-pressed', String(enabled));
    if (this.soundWaves) {
      this.soundWaves.style.display = enabled ? '' : 'none';
    }
    if (this.soundMuteSlash) {
      this.soundMuteSlash.style.display = enabled ? 'none' : '';
    }
  }

  public announce(message: string): void {
    this.announcer.textContent = '';
    window.setTimeout(() => {
      this.announcer.textContent = message;
    }, 30);
  }

  public update(snapshot: SimSnapshot): void {
    if (snapshot.state !== this.lastState) {
      this.lastState = snapshot.state;
      this.statusDot.dataset.state = snapshot.state;
    }

    const label = formatStateLabel(snapshot);
    if (label !== this.lastStatusText) {
      this.lastStatusText = label;
      this.statusText.textContent = label;
    }

    const pct = Math.round(snapshot.cleanedPercent);
    const progressText = `${pct}% · ${snapshot.cleanedM2.toFixed(1)} m²`;
    if (progressText !== this.lastCleanProgress) {
      this.lastCleanProgress = progressText;
      this.cleanProgress.textContent = progressText;
    }

    const widthStr = `${Math.min(100, snapshot.cleanedPercent).toFixed(1)}%`;
    if (widthStr !== this.lastWidthStr) {
      this.lastWidthStr = widthStr;
      this.progressFill.style.width = widthStr;
    }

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

    if (canStart !== this.lastCanStart) {
      this.lastCanStart = canStart;
      this.btnStart.setAttribute('aria-disabled', String(!canStart));
    }
    if (canPause !== this.lastCanPause) {
      this.lastCanPause = canPause;
      this.btnPause.setAttribute('aria-disabled', String(!canPause));
    }
    if (canHome !== this.lastCanHome) {
      this.lastCanHome = canHome;
      this.btnHome.setAttribute('aria-disabled', String(!canHome));
    }

    const startLabel = snapshot.state === 'PAUSED' ? 'Resume' : 'Start';
    if (startLabel !== this.lastStartText) {
      this.lastStartText = startLabel;
      const startSpan = this.btnStart.querySelector('span');
      if (startSpan) {
        startSpan.textContent = startLabel;
      }
    }

    // Update active hardware feature badges without thrashing DOM
    const badgeKey = snapshot.activeBadges.join('|');
    if (badgeKey !== this.lastBadgeKey) {
      this.lastBadgeKey = badgeKey;
      this.featureBadges.replaceChildren();
      for (const text of snapshot.activeBadges) {
        const span = document.createElement('span');
        span.className = 'badge';
        if (text.includes('Max Suction')) {
          span.dataset.tone = 'rose';
        } else if (
          text.includes('Deep Spot') ||
          text.includes('80°C') ||
          text.includes('Hot-Air')
        ) {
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
