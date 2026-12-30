/**
 * Procedural Web Audio API synthesizer with FM synthesis (modulator -> carrier),
 * StereoPannerNode spatial panning, master dynamics compression, and zero external files.
 */
class ArcadeAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.85, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.65);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || !this.compressor || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  /**
   * Routes a sound node through a StereoPannerNode (when supported) into the master compressor.
   */
  private connectSpatial(node: AudioNode, pan = 0): void {
    const ctx = this.ctx!;
    const out = this.compressor || ctx.destination;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.92, Math.min(0.92, pan)), ctx.currentTime);
      node.connect(panner);
      panner.connect(out);
    } else {
      node.connect(out);
    }
  }

  /**
   * FM metallic thwack for paddle bounces, scaling pitch & modulation depth with velocity/power smash.
   */
  public playPaddleHit(intensity = 1, pan = 0, powerSmash = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const gain = ctx.createGain();

    const baseFreq = (powerSmash ? 340 : 210) + Math.random() * 24;
    carrier.type = 'triangle';
    carrier.frequency.setValueAtTime(baseFreq * 1.45, now);
    carrier.frequency.exponentialRampToValueAtTime(powerSmash ? 140 : 96, now + 0.12);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(baseFreq * (powerSmash ? 3.5 : 2.2), now);
    modGain.gain.setValueAtTime((powerSmash ? 420 : 180) * Math.min(1.5, intensity), now);
    modGain.gain.exponentialRampToValueAtTime(10, now + 0.09);

    gain.gain.setValueAtTime(0.18 * Math.min(1.3, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gain);
    this.connectSpatial(gain, pan);

    mod.start(now);
    carrier.start(now);
    mod.stop(now + 0.15);
    carrier.stop(now + 0.15);
  }

  /**
   * Crisp spatially panned wall rebound ping.
   */
  public playWallHit(pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const gain = ctx.createGain();

    const freq = 360 + (Math.random() - 0.5) * 44;
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, now);
    carrier.frequency.exponentialRampToValueAtTime(160, now + 0.065);

    mod.type = 'triangle';
    mod.frequency.setValueAtTime(freq * 1.6, now);
    modGain.gain.setValueAtTime(95, now);
    modGain.gain.exponentialRampToValueAtTime(4, now + 0.045);

    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gain);
    this.connectSpatial(gain, pan);

    mod.start(now);
    carrier.start(now);
    mod.stop(now + 0.075);
    carrier.stop(now + 0.075);
  }

  /**
   * Pinball-style FM harmonic chime when hitting a mid-arena gravity bumper.
   */
  public playBumperHit(pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const gain = ctx.createGain();

    const base = 520 + Math.random() * 80;
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(base, now);
    carrier.frequency.exponentialRampToValueAtTime(base * 1.4, now + 0.09);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(base * 2.5, now);
    modGain.gain.setValueAtTime(340, now);
    modGain.gain.exponentialRampToValueAtTime(8, now + 0.12);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gain);
    this.connectSpatial(gain, pan);

    mod.start(now);
    carrier.start(now);
    mod.stop(now + 0.24);
    carrier.stop(now + 0.24);
  }

  /**
   * Crystalline FM brick smash rising up a pentatonic scale with combo streaks.
   */
  public playBrickHit(combo: number, destroyed: boolean, pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pentatonic = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const freq =
      pentatonic[Math.min(pentatonic.length - 1, Math.floor(combo / 2))] *
      (0.98 + Math.random() * 0.04);

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    carrier.type = destroyed ? 'sawtooth' : 'square';
    carrier.frequency.setValueAtTime(destroyed ? freq : freq * 0.72, now);
    carrier.frequency.exponentialRampToValueAtTime(destroyed ? freq * 1.52 : freq * 0.5, now + 0.11);

    // Richer FM harmonic index on higher combos
    const fmIndex = Math.min(680, 120 + combo * 20);
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * (destroyed ? 2.0 : 1.414), now);
    modGain.gain.setValueAtTime(fmIndex, now);
    modGain.gain.exponentialRampToValueAtTime(10, now + 0.12);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(destroyed ? 3200 : 1400, now);
    filter.frequency.exponentialRampToValueAtTime(600, now + 0.16);

    gain.gain.setValueAtTime(destroyed ? 0.13 : 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (destroyed ? 0.18 : 0.1));

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(gain);
    this.connectSpatial(gain, pan);

    mod.start(now);
    carrier.start(now);
    mod.stop(now + 0.2);
    carrier.stop(now + 0.2);
  }

  /**
   * Deep FM sub-drop + resonant lowpass noise burst for nova bricks and boss explosions.
   */
  public playExplosion(heavy = false, pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = heavy ? 0.62 : 0.3;

    // FM sub rumble
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const oscGain = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(heavy ? 145 : 175, now);
    carrier.frequency.exponentialRampToValueAtTime(heavy ? 26 : 36, now + dur);

    mod.type = 'sawtooth';
    mod.frequency.setValueAtTime(heavy ? 64 : 88, now);
    mod.frequency.exponentialRampToValueAtTime(18, now + dur);
    modGain.gain.setValueAtTime(heavy ? 260 : 140, now);
    modGain.gain.exponentialRampToValueAtTime(5, now + dur);

    oscGain.gain.setValueAtTime(heavy ? 0.34 : 0.22, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(oscGain);
    this.connectSpatial(oscGain, pan);

    mod.start(now);
    carrier.start(now);
    mod.stop(now + dur + 0.03);
    carrier.stop(now + dur + 0.03);

    // Filtered noise burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(heavy ? 1200 : 1500, now);
      filter.frequency.exponentialRampToValueAtTime(160, now + dur);
      filter.Q.setValueAtTime(0.9, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(heavy ? 0.26 : 0.16, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(filter);
      filter.connect(nGain);
      this.connectSpatial(nGain, pan);
      noise.start(now);
      noise.stop(now + dur);
    }
  }

  /**
   * High-energy FM laser pulse sweep.
   */
  public playLaser(pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const gain = ctx.createGain();

    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(1180, now);
    carrier.frequency.exponentialRampToValueAtTime(190, now + 0.11);

    mod.type = 'square';
    mod.frequency.setValueAtTime(240, now);
    mod.frequency.exponentialRampToValueAtTime(55, now + 0.1);
    modGain.gain.setValueAtTime(320, now);
    modGain.gain.exponentialRampToValueAtTime(12, now + 0.1);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gain);
    this.connectSpatial(gain, pan);

    mod.start(now);
    carrier.start(now);
    mod.stop(now + 0.13);
    carrier.stop(now + 0.13);
  }

  /**
   * Whooshing FM paddle dash boost cue.
   */
  public playDash(pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const gain = ctx.createGain();

    carrier.type = 'triangle';
    carrier.frequency.setValueAtTime(280, now);
    carrier.frequency.exponentialRampToValueAtTime(620, now + 0.08);
    carrier.frequency.exponentialRampToValueAtTime(180, now + 0.16);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(110, now);
    modGain.gain.setValueAtTime(180, now);
    modGain.gain.exponentialRampToValueAtTime(10, now + 0.14);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gain);
    this.connectSpatial(gain, pan);

    mod.start(now);
    carrier.start(now);
    mod.stop(now + 0.19);
    carrier.stop(now + 0.19);
  }

  public playPowerUp(pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(n, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      this.connectSpatial(gain, pan);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  /**
   * Rising FM boss telegraph siren.
   */
  public playBossTelegraph(pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(145, now);
    carrier.frequency.exponentialRampToValueAtTime(480, now + 0.48);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(22, now);
    mod.frequency.linearRampToValueAtTime(44, now + 0.48);
    modGain.gain.setValueAtTime(65, now);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.48);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.34);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(gain);
    this.connectSpatial(gain, pan);

    mod.start(now);
    carrier.start(now);
    mod.stop(now + 0.58);
    carrier.stop(now + 0.58);
  }

  public playShieldSave(pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.18);
    gain.gain.setValueAtTime(0.19, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    this.connectSpatial(gain, pan);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playLifeLost(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.38);
    gain.gain.setValueAtTime(0.17, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(gain);
    this.connectSpatial(gain, 0);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  public playStageClear(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [392.0, 493.88, 587.33, 783.99, 987.77];
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      osc.connect(gain);
      this.connectSpatial(gain, (i - 2) * 0.25);
      osc.start(t);
      osc.stop(t + 0.42);
    });
  }

  public playAchievementUnlock(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const gain = ctx.createGain();
      const t = now + i * 0.055;

      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, t);

      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * 2.0, t);
      modGain.gain.setValueAtTime(95, t);
      modGain.gain.exponentialRampToValueAtTime(4, t + 0.32);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.46);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(gain);
      this.connectSpatial(gain, (i - 1.5) * 0.22);

      mod.start(t);
      carrier.start(t);
      mod.stop(t + 0.48);
      carrier.stop(t + 0.48);
    });
  }
  /**
   * Tiered synesthetic starburst chord bloom for 10x, 20x, and 30x combo cascades.
   */
  public playStarburst(tier: 1 | 2 | 3, pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chords: Record<1 | 2 | 3, number[]> = {
      1: [523.25, 659.25, 783.99],
      2: [523.25, 659.25, 783.99, 987.77],
      3: [261.63, 523.25, 659.25, 783.99, 1046.5, 1318.5],
    };
    const notes = chords[tier];
    notes.forEach((freq, i) => {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const gain = ctx.createGain();
      const t = now + i * (tier === 3 ? 0.04 : 0.055);
      const dur = tier === 3 ? 0.85 : tier === 2 ? 0.62 : 0.45;

      carrier.type = tier === 3 && i === 0 ? 'triangle' : 'sine';
      carrier.frequency.setValueAtTime(freq, t);
      if (tier >= 2) {
        carrier.frequency.exponentialRampToValueAtTime(freq * 1.015, t + dur);
      }

      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * (tier === 3 ? 3 : 2), t);
      modGain.gain.setValueAtTime(tier === 3 ? 130 : 80, t);
      modGain.gain.exponentialRampToValueAtTime(3, t + dur * 0.7);

      const peak = tier === 3 ? 0.11 : tier === 2 ? 0.1 : 0.095;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(gain);
      const spread = notes.length > 1 ? ((i / (notes.length - 1)) - 0.5) * 1.1 : pan;
      this.connectSpatial(gain, Math.max(-0.85, Math.min(0.85, spread + pan * 0.25)));

      mod.start(t);
      carrier.start(t);
      mod.stop(t + dur + 0.03);
      carrier.stop(t + dur + 0.03);
    });
  }

  public playVolatileChain(pan = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.14);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    this.connectSpatial(gain, pan);
    osc.start(now);
    osc.stop(now + 0.18);
  }
}

export const arcadeAudio = new ArcadeAudioEngine();
