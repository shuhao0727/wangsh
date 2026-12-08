/**
 * 林间轻柔自然音效引擎（纯 Web Audio API 合成，零外部音频资源）
 * 借鉴安静树五声音阶风铃、轻脆鸟鸣与温和木鱼提示音，适配课堂大屏与正向反馈场景。
 */
export class WoodlandSoundFX {
  private enabled: boolean;
  private ctx: AudioContext | null = null;

  constructor(initialEnabled = true) {
    this.enabled = initialEnabled;
  }

  setEnabled(val: boolean): void {
    this.enabled = Boolean(val);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureCtx(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        this.ctx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    gainPeak = 0.042,
    type: OscillatorType = "sine",
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.024);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  /** 五声音阶庆祝风铃（C5-E5-G5-C6）— 点名抽中 / 树冠繁茂 / 定时完成 */
  playBloomChime(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => this.playTone(f, idx * 0.1, 0.88, 0.036, "sine"));
  }

  /** 轻柔阶段里程碑提示音 */
  playMilestone(): void {
    this.playTone(587.33, 0, 0.52, 0.028, "sine");
    this.playTone(880.0, 0.1, 0.65, 0.024, "sine");
  }

  /** 轻脆林间鸟鸣 — 轻点小树或小动物彩蛋 */
  playBirdChirp(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(2650, t0);
    osc.frequency.exponentialRampToValueAtTime(3550, t0 + 0.065);
    osc.frequency.exponentialRampToValueAtTime(2900, t0 + 0.13);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.022, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.16);
  }

  /** 极轻柔木质节拍（点名滚动可选） */
  playSoftTick(): void {
    this.playTone(720, 0, 0.055, 0.012, "triangle");
  }

  /** 扭蛋旋钮启动三连音（轻快机械音阶） */
  playGachaSpin(): void {
    this.playTone(440, 0, 0.12, 0.03, "triangle");
    this.playTone(554, 0.18, 0.12, 0.03, "triangle");
    this.playTone(659, 0.36, 0.14, 0.03, "triangle");
  }

  /** 温和木鱼双敲 — 进入高分贝警戒提醒 */
  playDangerWarn(): void {
    this.playTone(392.0, 0, 0.28, 0.032, "triangle");
    this.playTone(329.63, 0.13, 0.34, 0.026, "triangle");
  }

  /** 轻缓下落和弦 — 噪音超时枯萎 */
  playWither(): void {
    this.playTone(440.0, 0, 0.68, 0.032, "sine");
    this.playTone(349.23, 0.18, 0.82, 0.03, "sine");
    this.playTone(293.66, 0.38, 1.05, 0.028, "sine");
  }

  dispose(): void {
    if (this.ctx && typeof this.ctx.close === "function") {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
