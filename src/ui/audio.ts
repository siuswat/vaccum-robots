import { SimSnapshot, SuctionPower } from '../simulation/types';

interface PowerAudioProfile {
  motorGain: number;
  motorFreq: number;
  motorCut: number;
  airGain: number;
  airFreq: number;
}

const POWER_AUDIO: Record<SuctionPower, PowerAudioProfile> = {
  silent: {
    motorGain: 0.032,
    motorFreq: 92,
    motorCut: 210,
    airGain: 0.014,
    airFreq: 420,
  },
  normal: {
    motorGain: 0.085,
    motorFreq: 124,
    motorCut: 380,
    airGain: 0.055,
    airFreq: 720,
  },
  high: {
    motorGain: 0.155,
    motorFreq: 162,
    motorCut: 620,
    airGain: 0.125,
    airFreq: 1150,
  },
  max: {
    motorGain: 0.24,
    motorFreq: 208,
    motorCut: 980,
    airGain: 0.22,
    airFreq: 1680,
  },
};

/**
 * Progressive 2-layer procedural Web Audio soundscape:
 * - Motor layer: sawtooth turbine + soft 2.01x harmonic triangle through lowpass
 * - Airflow rush layer: looping pink-tinted noise through bandpass
 * Both routed through a soft DynamicsCompressorNode for loud, clean headroom.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private humOsc: OscillatorNode | null = null;
  private harmonicOsc: OscillatorNode | null = null;
  private humFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;
  private airSource: AudioBufferSourceNode | null = null;
  private airFilter: BiquadFilterNode | null = null;
  private airGain: GainNode | null = null;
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

      // Master compressor to keep Max suction punchy without harsh clipping
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 12;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;
      compressor.connect(this.ctx.destination);

      // Layer 1: Motor turbine (sawtooth + 2.01x triangle harmonic)
      this.humOsc = this.ctx.createOscillator();
      this.humOsc.type = 'sawtooth';
      this.humOsc.frequency.value = 92;

      this.harmonicOsc = this.ctx.createOscillator();
      this.harmonicOsc.type = 'triangle';
      this.harmonicOsc.frequency.value = 92 * 2.01;
      const harmonicSubGain = this.ctx.createGain();
      harmonicSubGain.gain.value = 0.35;

      this.humFilter = this.ctx.createBiquadFilter();
      this.humFilter.type = 'lowpass';
      this.humFilter.frequency.value = 210;
      this.humFilter.Q.value = 1.6;

      this.humGain = this.ctx.createGain();
      this.humGain.gain.value = 0;

      this.humOsc.connect(this.humFilter);
      this.harmonicOsc.connect(harmonicSubGain);
      harmonicSubGain.connect(this.humFilter);
      this.humFilter.connect(this.humGain);
      this.humGain.connect(compressor);
      this.humOsc.start();
      this.harmonicOsc.start();

      // Layer 2: Airflow suction rush (2s looping pink-tinted noise)
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 2);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.9));
      }

      this.airSource = this.ctx.createBufferSource();
      this.airSource.buffer = buffer;
      this.airSource.loop = true;

      this.airFilter = this.ctx.createBiquadFilter();
      this.airFilter.type = 'bandpass';
      this.airFilter.frequency.value = 420;
      this.airFilter.Q.value = 0.85;

      this.airGain = this.ctx.createGain();
      this.airGain.gain.value = 0;

      this.airSource.connect(this.airFilter);
      this.airFilter.connect(this.airGain);
      this.airGain.connect(compressor);
      this.airSource.start();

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
    if (!enabled && this.ctx) {
      const now = this.ctx.currentTime;
      this.humGain?.gain.setTargetAtTime(0, now, 0.08);
      this.airGain?.gain.setTargetAtTime(0, now, 0.08);
    }
  }

  public playPowerTone(power: SuctionPower): void {
    if (!this.enabled || !this.unlocked || !this.ctx) return;
    const freqMap: Record<SuctionPower, number> = {
      silent: 392.0,
      normal: 493.88,
      high: 587.33,
      max: 739.99,
    };
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqMap[power], now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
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
      gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.24);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.26);
    });
  }

  public update(snapshot: SimSnapshot): void {
    if (
      !this.unlocked ||
      !this.ctx ||
      !this.humGain ||
      !this.humOsc ||
      !this.harmonicOsc ||
      !this.humFilter ||
      !this.airGain ||
      !this.airFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    let motorGain = 0;
    let motorFreq = 92;
    let motorCut = 210;
    let airGain = 0;
    let airFreq = 420;

    if (this.enabled) {
      if (snapshot.state === 'CLEANING') {
        const profile = POWER_AUDIO[snapshot.suctionPower];
        motorGain = profile.motorGain;
        motorFreq = profile.motorFreq;
        motorCut = profile.motorCut;
        airGain = profile.airGain;
        airFreq = profile.airFreq;

        if (snapshot.actuators.suctionBoost) {
          motorGain *= 1.18;
          airGain *= 1.18;
          motorFreq += 24;
          motorCut += 140;
          airFreq += 260;
        }
      } else if (
        snapshot.state === 'UNDOCKING' ||
        snapshot.state === 'RETURNING_HOME' ||
        snapshot.state === 'DOCKING'
      ) {
        motorGain = 0.03;
        motorFreq = 86;
        motorCut = 185;
        airGain = 0.01;
        airFreq = 360;
      } else if (snapshot.state === 'DOCK_MAINTENANCE') {
        if (snapshot.dockPhase === 'AUTO_EMPTY') {
          motorGain = 0.22;
          motorFreq = 195;
          motorCut = 920;
          airGain = 0.2;
          airFreq = 1480;
        } else {
          motorGain = 0.045;
          motorFreq = 105;
          motorCut = 260;
          airGain = 0.035;
          airFreq = 540;
        }
      }
    }

    this.humGain.gain.setTargetAtTime(motorGain, now, 0.14);
    this.humOsc.frequency.setTargetAtTime(motorFreq, now, 0.14);
    this.harmonicOsc.frequency.setTargetAtTime(motorFreq * 2.01, now, 0.14);
    this.humFilter.frequency.setTargetAtTime(motorCut, now, 0.14);
    this.airGain.gain.setTargetAtTime(airGain, now, 0.14);
    this.airFilter.frequency.setTargetAtTime(airFreq, now, 0.14);
  }

  public dispose(): void {
    try {
      this.humOsc?.stop();
      this.harmonicOsc?.stop();
      this.airSource?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already-closed audio context
    }
  }
}
