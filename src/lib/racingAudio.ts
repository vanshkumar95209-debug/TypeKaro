const MUTE_KEY = 'typekaro_racing_sfx_muted';

/**
 * Dedicated procedural racing sound engine for Turbo Circuit.
 * Engine sound ONLY plays when the user is actively typing and smoothly
 * fades to complete silence as soon as typing pauses.
 */
class RacingAudio {
  private ctx: AudioContext | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private engineRunning = false;
  private lastGear = 1;
  private fadeTimer: number | null = null;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(val: boolean): void {
    this.muted = val;
    try {
      localStorage.setItem(MUTE_KEY, String(val));
    } catch {
      // Ignore storage errors
    }
    if (val) {
      this.silenceEngine(0.03);
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer) {
        const len = Math.floor(this.ctx.sampleRate * 0.8);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private ensureEngineNodes(ctx: AudioContext): boolean {
    if (this.engineRunning && this.engineOscA && this.engineOscB && this.engineFilter && this.engineGain) {
      return true;
    }
    try {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      oscA.type = 'sawtooth';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(58, ctx.currentTime);
      oscB.frequency.setValueAtTime(116, ctx.currentTime);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, ctx.currentTime);
      filter.Q.setValueAtTime(2.6, ctx.currentTime);

      gain.gain.setValueAtTime(0.0001, ctx.currentTime);

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      oscA.start();
      oscB.start();

      this.engineOscA = oscA;
      this.engineOscB = oscB;
      this.engineFilter = filter;
      this.engineGain = gain;
      this.engineRunning = true;
      return true;
    } catch {
      this.engineRunning = false;
      return false;
    }
  }

  private silenceEngine(timeConstant = 0.09): void {
    if (this.ctx && this.engineGain) {
      try {
        this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, timeConstant);
      } catch {
        // Ignore stopped context
      }
    }
  }

  /**
   * Call strictly when the user types a character.
   * Triggers an immediate responsive throttle rev + subtle mechanical key-exhaust pulse,
   * and schedules an automatic fade to silence after ~340ms with no typing.
   */
  public triggerTypingRev(speedKmh: number, boosting: boolean, stalling: boolean): void {
    if (this.muted) {
      this.silenceEngine(0.03);
      return;
    }
    const ctx = this.getCtx();
    if (!ctx || !this.ensureEngineNodes(ctx)) return;
    if (!this.engineOscA || !this.engineOscB || !this.engineFilter || !this.engineGain) return;

    const clamped = Math.max(0, Math.min(340, speedKmh));
    const gear = Math.min(6, Math.max(1, Math.floor(clamped / 55) + 1));
    const gearFloor = (gear - 1) * 55;
    const gearFrac = Math.min(1, Math.max(0, (clamped - gearFloor) / 55));

    if (gear > this.lastGear && clamped > 58) {
      this.playShiftBlip();
    }
    this.lastGear = gear;

    const baseHz =
      58 + gear * 10 + gearFrac * 74 + (boosting ? 22 : 0) - (stalling ? 16 : 0);
    const cutoff = 300 + gearFrac * 780 + (boosting ? 360 : 0);
    const peakVol = Math.min(
      0.105,
      0.048 + (clamped / 340) * 0.042 + (boosting ? 0.015 : 0)
    );

    const now = ctx.currentTime;
    this.engineOscA.frequency.cancelScheduledValues(now);
    this.engineOscB.frequency.cancelScheduledValues(now);
    this.engineFilter.frequency.cancelScheduledValues(now);
    this.engineGain.gain.cancelScheduledValues(now);

    // Crisp punchy rev blip tied directly to the typed keystroke
    this.engineOscA.frequency.setTargetAtTime(baseHz * 1.07, now, 0.02);
    this.engineOscA.frequency.setTargetAtTime(baseHz, now + 0.09, 0.06);
    this.engineOscB.frequency.setTargetAtTime(baseHz * 2.08, now, 0.02);
    this.engineOscB.frequency.setTargetAtTime(baseHz * 1.98, now + 0.09, 0.06);
    this.engineFilter.frequency.setTargetAtTime(cutoff * 1.2, now, 0.025);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now + 0.1, 0.08);
    this.engineGain.gain.setTargetAtTime(peakVol, now, 0.018);

    // Automatically fade back to silence if the user stops typing
    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
    }
    this.fadeTimer = window.setTimeout(() => {
      this.silenceEngine(0.11);
      this.fadeTimer = null;
    }, 320);
  }

  public stopEngine(): void {
    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (!this.engineRunning) return;
    try {
      const ctx = this.ctx;
      if (ctx && this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
      }
      const oA = this.engineOscA;
      const oB = this.engineOscB;
      window.setTimeout(() => {
        try {
          oA?.stop();
          oB?.stop();
        } catch {
          // Ignore already stopped
        }
      }, 180);
    } catch {
      // Ignore cleanup issues
    }
    this.engineOscA = null;
    this.engineOscB = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.engineRunning = false;
    this.lastGear = 1;
  }

  private playShiftBlip(): void {
    const ctx = this.getCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now, 0, 0.12);
  }

  public playBoost(): void {
    const ctx = this.getCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(2800, now + 0.16);
    filter.Q.setValueAtTime(1.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now, 0, 0.26);

    const whistle = ctx.createOscillator();
    const wGain = ctx.createGain();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(780, now);
    whistle.frequency.exponentialRampToValueAtTime(1420, now + 0.12);
    wGain.gain.setValueAtTime(0.025, now);
    wGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.14);
    whistle.connect(wGain);
    wGain.connect(ctx.destination);
    whistle.start(now);
    whistle.stop(now + 0.16);
  }

  public playErrorScreech(): void {
    const ctx = this.getCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.Q.setValueAtTime(6.0, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now, 0, 0.16);
  }

  public playFinish(rank: number): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = rank === 1 ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      g.gain.setValueAtTime(0.11, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.36);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.4);
    });
  }
}

export const racingAudio = new RacingAudio();
