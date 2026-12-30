import { SimSnapshot } from '../simulation/types';

/**
 * Gentle procedural Web Audio soundscape: soft low-pass filtered vacuum hum
 * (scaled subtly by Carpet Boost & speed) plus pleasant confirmation chimes.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private humOsc: OscillatorNode | null = null;
  private humFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;
  private enabled = true;
  private unlocked = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public unlock(): void {
    if (this.unlocked || typeof window === 'undefined') return;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return;

      this.ctx = new AC();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      // Soft continuous vacuum turbine hum
      this.humOsc = this.ctx.createOscillator();
      this.humOsc.type = 'sawtooth';
      this.humOsc.frequency.value = 88;

      this.humFilter = this.ctx.createBiquadFilter();
      this.humFilter.type = 'lowpass';
      this.humFilter.frequency.value = 180;
      this.humFilter.Q.value = 1.4;

      this.humGain = this.ctx.createGain();
      this.humGain.gain.value = 0;

      this.humOsc.connect(this.humFilter);
      this.humFilter.connect(this.humGain);
      this.humGain.connect(this.ctx.destination);
      this.humOsc.start();
      this.unlocked = true;
    } catch {
      // Audio unavailable or blocked by browser policy; keep simulation silent
    }
  }

  public setPageVisible(visible: boolean): void {
    if (!this.ctx) return;
    try {
      if (!visible && this.ctx.state === 'running') {
        void this.ctx.suspend();
      } else if (visible && this.enabled && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore state transition errors on restricted audio contexts
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.humGain && this.ctx) {
      this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  public playChime(kind: 'start' | 'pause' | 'home' | 'docked'): void {
    if (!this.enabled || !this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes: Record<typeof kind, number[]> = {
      start: [523.25, 659.25],
      pause: [440, 349.23],
      home: [587.33, 493.88],
      docked: [523.25, 659.25, 783.99],
    };

    notes[kind].forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.045, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.24);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.26);
    });
  }

  public update(snapshot: SimSnapshot): void {
    if (!this.unlocked || !this.ctx || !this.humGain || !this.humOsc || !this.humFilter) {
      return;
    }

    const now = this.ctx.currentTime;
    let targetGain = 0;
    let targetFreq = 88;
    let targetCutoff = 180;

    if (this.enabled) {
      if (snapshot.state === 'CLEANING') {
        targetGain = snapshot.actuators.suctionBoost ? 0.048 : 0.032;
        targetFreq = snapshot.actuators.suctionBoost ? 116 : 94;
        targetCutoff = snapshot.actuators.suctionBoost ? 290 : 210;
      } else if (snapshot.state === 'UNDOCKING' || snapshot.state === 'RETURNING_HOME' || snapshot.state === 'DOCKING') {
        targetGain = 0.02;
        targetFreq = 80;
        targetCutoff = 165;
      } else if (snapshot.state === 'DOCK_MAINTENANCE') {
        targetGain = snapshot.dockPhase === 'AUTO_EMPTY' ? 0.05 : 0.024;
        targetFreq = snapshot.dockPhase === 'AUTO_EMPTY' ? 128 : 98;
        targetCutoff = snapshot.dockPhase === 'AUTO_EMPTY' ? 320 : 200;
      }
    }

    this.humGain.gain.setTargetAtTime(targetGain, now, 0.14);
    this.humOsc.frequency.setTargetAtTime(targetFreq, now, 0.16);
    this.humFilter.frequency.setTargetAtTime(targetCutoff, now, 0.16);
  }

  public dispose(): void {
    try {
      this.humOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already-closed audio context
    }
  }
}
