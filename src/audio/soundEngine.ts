export class SoundEngine {
  private ctx: AudioContext | null = null;
  public masterVolume = 0.7;
  public sfxVolume = 0.85;
  private carOsc: OscillatorNode | null = null;
  private carGain: GainNode | null = null;

  private ensureCtx(): AudioContext | null {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private gainLevel(scale = 1): number {
    return Math.max(0, Math.min(1, this.masterVolume * this.sfxVolume * scale));
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    vol = 0.2
  ): void {
    const g = this.gainLevel(vol);
    if (g <= 0.002) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(g, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playUiClick(): void {
    this.tone(540, 720, 0.06, 'square', 0.14);
  }

  playPlace(): void {
    this.tone(180, 120, 0.08, 'triangle', 0.25);
  }

  playBreak(isOre = false): void {
    this.tone(240, 85, 0.12, 'sawtooth', 0.22);
    if (isOre) {
      setTimeout(() => this.tone(880, 1320, 0.15, 'sine', 0.18), 45);
    }
  }

  playStep(): void {
    this.tone(95 + Math.random() * 25, 60, 0.05, 'triangle', 0.09);
  }

  playLaser(): void {
    this.tone(1250, 280, 0.14, 'sawtooth', 0.16);
  }

  playDragonRoar(): void {
    this.tone(130, 52, 0.55, 'sawtooth', 0.24);
  }

  playFireball(): void {
    this.tone(420, 110, 0.24, 'square', 0.18);
  }

  playExplosion(): void {
    this.tone(110, 32, 0.4, 'sawtooth', 0.32);
  }

  playCoin(): void {
    this.tone(987, 1318, 0.11, 'square', 0.14);
  }

  playPurchase(): void {
    this.tone(523, 659, 0.1, 'square', 0.16);
    setTimeout(() => this.tone(659, 1046, 0.18, 'square', 0.16), 90);
  }

  playHit(): void {
    this.tone(170, 58, 0.16, 'sawtooth', 0.28);
  }

  updateCarEngine(driving: boolean, speedAbs: number): void {
    const g = this.gainLevel(0.11);
    if (!driving || g <= 0.002) {
      if (this.carGain && this.ctx) {
        this.carGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      return;
    }
    const ctx = this.ensureCtx();
    if (!ctx) return;

    if (!this.carOsc || !this.carGain) {
      this.carOsc = ctx.createOscillator();
      this.carGain = ctx.createGain();
      this.carOsc.type = 'sawtooth';
      this.carOsc.frequency.value = 55;
      this.carGain.gain.value = 0;
      this.carOsc.connect(this.carGain);
      this.carGain.connect(ctx.destination);
      this.carOsc.start();
    }

    const pitch = 48 + Math.min(140, speedAbs * 5.2);
    this.carOsc.frequency.setTargetAtTime(pitch, ctx.currentTime, 0.06);
    this.carGain.gain.setTargetAtTime(g * (0.4 + Math.min(0.6, speedAbs / 24)), ctx.currentTime, 0.06);
  }
}
