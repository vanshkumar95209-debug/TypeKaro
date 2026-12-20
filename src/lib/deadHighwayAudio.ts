import type { HighwayGunId } from '../data/deadHighwayData';

const MUTE_KEY = 'typekaro_dead_highway_sfx_muted';

/**
 * Spatial multi-layered firearm acoustics engine for Dead Highway.
 * Produces punchy, realistic gunfire with stereo panning, dual-stage powder
 * roar, supersonic crack transient, resonant mechanical bolt/pump actions,
 * spent brass casing pings, flesh impact thuds, and outdoor canyon reverb.
 */
class DeadHighwayAudio {
  private ctx: AudioContext | null = null;
  private busInput: AudioNode | null = null;
  private reverbSend: GainNode | null = null;
  private whiteNoise: AudioBuffer | null = null;
  private pinkNoise: AudioBuffer | null = null;
  private brownNoise: AudioBuffer | null = null;
  private lastShotgunRackAt = 0;
  private muted = false;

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
  }

  private createSaturationCurve(amount = 3.2): Float32Array<ArrayBuffer> {
    const samples = 512;
    const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
    }
    return curve;
  }

  private createOutdoorImpulse(ctx: AudioContext): AudioBuffer {
    const duration = 1.45;
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, 2.8) * (1 + 0.14 * Math.sin(t * 24));
        const raw = (Math.random() * 2 - 1) * env;
        const prev = i > 0 ? data[i - 1] : 0;
        const damp = 0.22 + 0.7 * t;
        data[i] = raw * (1 - damp) + prev * damp;
      }

      // Ground + guardrail + distant highway slapback echoes
      const taps = ch === 0 ? [0.028, 0.068, 0.14, 0.28] : [0.036, 0.084, 0.165, 0.32];
      taps.forEach((sec, idx) => {
        const pos = Math.floor(sec * ctx.sampleRate);
        if (pos < length) {
          data[pos] += (0.38 - idx * 0.08) * (Math.random() > 0.5 ? 1 : -1);
        }
      });
    }
    return impulse;
  }

  private initGraph(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        const ctx = new AudioCtx();
        this.ctx = ctx;

        // Analog soft saturation -> low-shelf chest warmth -> tight compressor -> output
        const shaper = ctx.createWaveShaper();
        shaper.curve = this.createSaturationCurve(2.9);
        shaper.oversample = '2x';

        const chestEq = ctx.createBiquadFilter();
        chestEq.type = 'lowshelf';
        chestEq.frequency.setValueAtTime(140, ctx.currentTime);
        chestEq.gain.setValueAtTime(4.5, ctx.currentTime);

        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-15, ctx.currentTime);
        comp.knee.setValueAtTime(8, ctx.currentTime);
        comp.ratio.setValueAtTime(7, ctx.currentTime);
        comp.attack.setValueAtTime(0.0015, ctx.currentTime);
        comp.release.setValueAtTime(0.095, ctx.currentTime);

        const master = ctx.createGain();
        master.gain.setValueAtTime(0.95, ctx.currentTime);

        shaper.connect(chestEq);
        chestEq.connect(comp);
        comp.connect(master);
        master.connect(ctx.destination);
        this.busInput = shaper;

        // Outdoor highway convolution reverb send
        const reverbSend = ctx.createGain();
        reverbSend.gain.setValueAtTime(0.38, ctx.currentTime);
        const convolver = ctx.createConvolver();
        convolver.buffer = this.createOutdoorImpulse(ctx);
        const reverbFilter = ctx.createBiquadFilter();
        reverbFilter.type = 'lowpass';
        reverbFilter.frequency.setValueAtTime(1950, ctx.currentTime);
        reverbSend.connect(convolver);
        convolver.connect(reverbFilter);
        reverbFilter.connect(comp);
        this.reverbSend = reverbSend;

        // Pre-bake 1.4s white, pink, and deep brown noise buffers
        const len = Math.floor(ctx.sampleRate * 1.4);
        const wBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const pBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const bBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const wData = wBuf.getChannelData(0);
        const pData = pBuf.getChannelData(0);
        const bData = bBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, lastBrown = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          wData[i] = white;

          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.153852;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;

          lastBrown = (lastBrown + 0.035 * white) / 1.035;
          bData[i] = Math.max(-1, Math.min(1, lastBrown * 3.4));
        }
        this.whiteNoise = wBuf;
        this.pinkNoise = pBuf;
        this.brownNoise = bBuf;
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private createPanNode(ctx: AudioContext, pan: number): AudioNode {
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-0.75, Math.min(0.75, pan)), ctx.currentTime);
      return p;
    }
    return ctx.createGain();
  }

  private playNoise(
    ctx: AudioContext,
    buffer: AudioBuffer,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    volume: number,
    pan = 0,
    reverbAmt = 0
  ): void {
    if (!this.busInput) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const offset = Math.random() * Math.max(0.05, buffer.duration - duration - 0.05);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(32, freqEnd), startTime + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.0014);
    gain.gain.exponentialRampToValueAtTime(0.0006, startTime + duration);

    const panner = this.createPanNode(ctx, pan);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.busInput);

    if (reverbAmt > 0 && this.reverbSend) {
      const send = ctx.createGain();
      send.gain.setValueAtTime(reverbAmt, startTime);
      panner.connect(send);
      send.connect(this.reverbSend);
    }

    src.start(startTime, offset, duration + 0.02);
  }

  private playSubPunch(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    pan = 0
  ): void {
    if (!this.busInput) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.0018);
    gain.gain.exponentialRampToValueAtTime(0.0006, startTime + duration);

    const panner = this.createPanNode(ctx, pan);
    osc.connect(gain);
    gain.connect(panner);
    panner.connect(this.busInput);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playBrassCasing(ctx: AudioContext, baseTime: number, pitchScale = 1, pan = 0): void {
    if (!this.busInput) return;
    const t = baseTime + 0.21 + Math.random() * 0.14;
    for (let bounce = 0; bounce < 2; bounce++) {
      const bt = t + bounce * (0.06 + Math.random() * 0.04);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime((4200 + Math.random() * 1450) * pitchScale, bt);
      const g = ctx.createGain();
      g.gain.setValueAtTime(bounce === 0 ? 0.028 : 0.011, bt);
      g.gain.exponentialRampToValueAtTime(0.0001, bt + 0.03);
      const panner = this.createPanNode(ctx, Math.min(0.6, pan + 0.25));
      osc.connect(g);
      g.connect(panner);
      panner.connect(this.busInput);
      osc.start(bt);
      osc.stop(bt + 0.036);
    }
  }

  /**
   * Realistic spatial firearm acoustics tuned distinctly per gun class.
   * `pan`: -1 (left lane) to +1 (right lane).
   */
  public playGunshot(gunId: HighwayGunId, pan = 0): void {
    const ctx = this.initGraph();
    if (!ctx || !this.whiteNoise || !this.pinkNoise || !this.brownNoise) return;
    const now = ctx.currentTime;
    const j = 0.94 + Math.random() * 0.12;

    if (gunId === 'pistol') {
      // M9 9mm: crisp supersonic whip-crack + punchy barrel roar + metal slide cycle
      this.playNoise(ctx, this.whiteNoise, now, 0.016, 'highpass', 2600 * j, 1100, 0.9, 0.68, pan, 0.25);
      this.playNoise(ctx, this.pinkNoise, now, 0.125, 'bandpass', 1550 * j, 340, 0.72, 0.78, pan, 0.4);
      this.playNoise(ctx, this.brownNoise, now, 0.16, 'lowpass', 580 * j, 120, 0.7, 0.65, pan, 0.35);
      this.playSubPunch(ctx, now, 195 * j, 42, 0.085, 0.68, pan);
      // Slide snap back
      this.playNoise(ctx, this.whiteNoise, now + 0.044, 0.022, 'bandpass', 3900 * j, 2200, 3.6, 0.18, pan);
      if (Math.random() < 0.7) this.playBrassCasing(ctx, now, 1.08, pan);
    } else if (gunId === 'smg') {
      // MP5 9mm: tight tactical bark + brisk metallic bolt clatter
      this.playNoise(ctx, this.whiteNoise, now, 0.014, 'highpass', 2900 * j, 1400, 1.0, 0.6, pan, 0.22);
      this.playNoise(ctx, this.pinkNoise, now, 0.095, 'bandpass', 2050 * j, 520, 0.85, 0.66, pan, 0.32);
      this.playNoise(ctx, this.brownNoise, now, 0.11, 'lowpass', 640 * j, 150, 0.7, 0.52, pan, 0.24);
      this.playSubPunch(ctx, now, 225 * j, 54, 0.062, 0.56, pan);
      this.playNoise(ctx, this.whiteNoise, now + 0.03, 0.018, 'bandpass', 4300 * j, 2700, 4.2, 0.17, pan);
      if (Math.random() < 0.6) this.playBrassCasing(ctx, now, 1.22, pan);
    } else if (gunId === 'shotgun') {
      // Breacher 12G: massive thunderclap boom + roaring bass wave + pump rack!
      this.playNoise(ctx, this.whiteNoise, now, 0.035, 'highpass', 1800 * j, 480, 0.65, 0.88, pan, 0.55);
      this.playNoise(ctx, this.pinkNoise, now, 0.38, 'lowpass', 1950 * j, 140, 0.58, 1.0, pan, 0.68);
      this.playNoise(ctx, this.brownNoise, now, 0.44, 'lowpass', 420 * j, 62, 0.65, 0.96, pan, 0.62);
      this.playSubPunch(ctx, now, 158 * j, 26, 0.24, 0.92, pan);

      const perfNow = performance.now();
      if (perfNow - this.lastShotgunRackAt > 360) {
        this.lastShotgunRackAt = perfNow;
        this.playNoise(ctx, this.whiteNoise, now + 0.19, 0.045, 'bandpass', 2400 * j, 1050, 3.0, 0.26, pan);
        this.playNoise(ctx, this.whiteNoise, now + 0.285, 0.052, 'bandpass', 1850 * j, 3500, 3.3, 0.28, pan);
      }
    } else if (gunId === 'rifle') {
      // M4A1 5.56: razor supersonic whip + cannon-like muzzle brake blast + buffer spring ping
      this.playNoise(ctx, this.whiteNoise, now, 0.022, 'highpass', 3100 * j, 1050, 0.82, 0.9, pan, 0.48);
      this.playNoise(ctx, this.pinkNoise, now, 0.21, 'lowpass', 2950 * j, 290, 0.62, 0.92, pan, 0.58);
      this.playNoise(ctx, this.brownNoise, now, 0.25, 'lowpass', 520 * j, 85, 0.7, 0.78, pan, 0.5);
      this.playSubPunch(ctx, now, 235 * j, 40, 0.125, 0.76, pan);
      this.playNoise(ctx, this.whiteNoise, now + 0.042, 0.025, 'bandpass', 3850 * j, 2000, 3.8, 0.22, pan);
      if (Math.random() < 0.72) this.playBrassCasing(ctx, now, 0.95, pan);
    } else {
      // Gatling Ripper 7.62 rotary cannon: brutal deep hammering blast + cascading brass
      this.playNoise(ctx, this.whiteNoise, now, 0.02, 'highpass', 2200 * j, 780, 0.75, 0.8, pan, 0.4);
      this.playNoise(ctx, this.pinkNoise, now, 0.16, 'lowpass', 1750 * j, 200, 0.68, 0.9, pan, 0.52);
      this.playNoise(ctx, this.brownNoise, now, 0.19, 'lowpass', 460 * j, 75, 0.65, 0.85, pan, 0.45);
      this.playSubPunch(ctx, now, 142 * j, 30, 0.11, 0.84, pan);
      this.playNoise(ctx, this.whiteNoise, now + 0.012, 0.022, 'bandpass', 3000 * j, 1750, 4.4, 0.24, pan);
      this.playBrassCasing(ctx, now, 0.82, pan);
    }
  }

  /**
   * Subtle wet flesh impact sound when bullets tear into zombies.
   */
  public playBulletImpact(isBig = false, pan = 0): void {
    const ctx = this.initGraph();
    if (!ctx || !this.pinkNoise) return;
    const now = ctx.currentTime + 0.028;
    this.playNoise(ctx, this.pinkNoise, now, isBig ? 0.075 : 0.055, 'lowpass', 920, 190, 1.3, isBig ? 0.28 : 0.2, pan);
  }

  public playZombieGrowl(isBig = false, pan = 0): void {
    const ctx = this.initGraph();
    if (!ctx || !this.busInput) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    const baseFreq = isBig ? 56 + Math.random() * 12 : 98 + Math.random() * 26;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.linearRampToValueAtTime(baseFreq * 0.66, now + 0.4);

    lfo.frequency.setValueAtTime(16 + Math.random() * 6, now);
    lfoGain.gain.setValueAtTime(11, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isBig ? 220 : 420, now);
    filter.Q.setValueAtTime(2.8, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isBig ? 0.16 : 0.08, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);

    const panner = this.createPanNode(ctx, pan);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.busInput);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.44);
    lfo.stop(now + 0.44);
  }

  public playZombieKill(isBig = false, pan = 0): void {
    const ctx = this.initGraph();
    if (!ctx || !this.busInput || !this.pinkNoise) return;
    const now = ctx.currentTime;

    // Wet headshot/kill crunch + heavy body thud
    this.playNoise(ctx, this.pinkNoise, now, isBig ? 0.15 : 0.1, 'lowpass', 1050, 150, 1.1, isBig ? 0.42 : 0.3, pan);
    this.playSubPunch(ctx, now + 0.14, isBig ? 90 : 120, 32, 0.14, isBig ? 0.34 : 0.18, pan);

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isBig ? 98 : 148, now);
    osc.frequency.exponentialRampToValueAtTime(isBig ? 30 : 48, now + 0.3);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.3);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);

    const panner = this.createPanNode(ctx, pan);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.busInput);
    osc.start(now);
    osc.stop(now + 0.34);

    // Extra gleaming double chime on Big Brute kill!
    const coin = ctx.createOscillator();
    const coinGain = ctx.createGain();
    coin.type = 'sine';
    coin.frequency.setValueAtTime(isBig ? 1046 : 1240, now + 0.05);
    coin.frequency.setValueAtTime(isBig ? 1318 : 1660, now + 0.1);
    if (isBig) coin.frequency.setValueAtTime(1760, now + 0.16);
    coinGain.gain.setValueAtTime(isBig ? 0.08 : 0.05, now + 0.05);
    coinGain.gain.exponentialRampToValueAtTime(0.0005, now + (isBig ? 0.3 : 0.22));
    coin.connect(coinGain);
    coinGain.connect(this.busInput);
    coin.start(now + 0.05);
    coin.stop(now + (isBig ? 0.32 : 0.24));
  }

  public playBombExplosion(): void {
    const ctx = this.initGraph();
    if (!ctx || !this.pinkNoise || !this.whiteNoise || !this.brownNoise) return;
    const now = ctx.currentTime;

    this.playNoise(ctx, this.whiteNoise, now, 0.07, 'highpass', 1400, 280, 0.6, 0.95, 0, 0.7);
    this.playNoise(ctx, this.pinkNoise, now, 1.0, 'lowpass', 1150, 56, 0.55, 1.0, 0, 0.95);
    this.playNoise(ctx, this.brownNoise, now, 1.15, 'lowpass', 380, 42, 0.6, 1.0, 0, 0.9);
    this.playSubPunch(ctx, now, 122, 20, 0.78, 1.0, 0);
    this.playNoise(ctx, this.whiteNoise, now + 0.18, 0.6, 'bandpass', 1650, 420, 1.4, 0.3, 0, 0.5);
  }

  public playMedkitHeal(): void {
    const ctx = this.initGraph();
    if (!ctx || !this.busInput) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      gain.gain.setValueAtTime(0.11, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.06 + 0.22);
      osc.connect(gain);
      gain.connect(this.busInput!);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.25);
    });
  }

  public playTruckHit(): void {
    const ctx = this.initGraph();
    if (!ctx || !this.brownNoise) return;
    const now = ctx.currentTime;
    this.playNoise(ctx, this.brownNoise, now, 0.24, 'lowpass', 620, 88, 0.8, 0.82, 0, 0.3);
    this.playSubPunch(ctx, now, 128, 30, 0.26, 0.78, 0);
  }
}

export const deadHighwayAudio = new DeadHighwayAudio();
