/**
 * 双模课堂分贝监测引擎：
 * 1. 浏览器 Web Audio API 真实麦克风监测
 * 2. 课堂演示/调试平滑模拟分贝滑块模式
 */

export type AudioInputMode = "mic" | "sim";
export type MicStatusState = "idle" | "requesting" | "running" | "denied" | "sim";

interface QuietAudioCallbacks {
  onFrame: (calibratedDb: number, bands: number[], rawDb: number) => void;
  onMicStatus: (state: MicStatusState, message: string) => void;
}

export class QuietAudioMonitor {
  private onFrame: QuietAudioCallbacks["onFrame"];
  private onMicStatus: QuietAudioCallbacks["onMicStatus"];

  private mode: AudioInputMode = "sim";
  private simTargetDb = 38;
  private calibrationOffset = 0;
  private latestRawDb = 38;
  private latestBands: number[] = Array.from({ length: 12 }, () => 0.08);

  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private timeData: Float32Array<ArrayBuffer> | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private webRunning = false;
  private smoothedWebDb = 36;

  constructor(callbacks: QuietAudioCallbacks) {
    this.onFrame = callbacks.onFrame;
    this.onMicStatus = callbacks.onMicStatus;
  }

  getLatestRawDb(): number {
    return this.latestRawDb;
  }

  setCalibrationOffset(offset: number): void {
    this.calibrationOffset = Number(offset) || 0;
  }

  setSimDb(db: number): void {
    this.simTargetDb = Math.max(20, Math.min(110, Number(db) || 38));
  }

  setMode(mode: AudioInputMode): void {
    this.mode = mode;
    if (mode === "mic") {
      void this.startMic();
    } else {
      this.stopMic();
      this.onMicStatus("sim", "模拟声音测试模式");
    }
  }

  async startMic(): Promise<void> {
    if (this.mode !== "mic") return;
    if (this.webRunning) {
      this.onMicStatus("running", "麦克风已连接");
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      const insecureOrigin = typeof window !== "undefined" && window.isSecureContext === false;
      this.onMicStatus(
        "denied",
        insecureOrigin
          ? "当前为非 HTTPS 局域网连接，浏览器安全策略限制调用麦克风，请使用「模拟滑块」体验或改用 HTTPS / localhost 访问。"
          : "当前浏览器不支持直接访问麦克风，已可使用「模拟滑块」体验。",
      );
      return;
    }

    try {
      this.onMicStatus("requesting", "正在请求麦克风权限…");
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
      if (this.mode !== "mic") {
        this.stopMic();
        return;
      }

      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) {
        this.onMicStatus("denied", "当前浏览器不支持音频分析上下文，请使用模拟模式。");
        return;
      }

      this.audioCtx = new AudioCtor();
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume().catch(() => {});
      }
      const source = this.audioCtx.createMediaStreamSource(this.stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.72;
      source.connect(this.analyser);

      this.timeData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
      this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.webRunning = true;
      this.onMicStatus("running", "麦克风已连接");
    } catch {
      this.onMicStatus("denied", "未获取到麦克风权限，可在地址栏允许访问，或点击「声音模拟」滑块体验。");
    }
  }

  stopMic(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.timeData = null;
    this.freqData = null;
    this.webRunning = false;
  }

  tick(nowSeconds: number): void {
    if (this.mode === "sim") {
      const wobble =
        Math.sin(nowSeconds * 3.1) * 0.75 +
        Math.sin(nowSeconds * 7.7) * 0.4 +
        Math.cos(nowSeconds * 1.6) * 0.5;
      const simDb = Math.max(20, Math.min(110, this.simTargetDb + wobble));
      const norm = Math.max(0.06, Math.min(1, (simDb - 24) / 68));
      const bands: number[] = [];
      for (let i = 0; i < 12; i += 1) {
        const shape = 1 - Math.abs(i - 5.5) / 7.2;
        const ripple = 0.65 + 0.35 * Math.sin(nowSeconds * (4.5 + i * 0.7) + i);
        bands.push(Math.max(0.05, Math.min(1, norm * shape * ripple)));
      }
      this.latestRawDb = simDb;
      this.latestBands = bands;
      this.onFrame(simDb, bands, simDb);
      return;
    }

    if (this.webRunning && this.analyser && this.timeData && this.freqData) {
      this.analyser.getFloatTimeDomainData(this.timeData);
      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i += 1) {
        const v = this.timeData[i];
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.timeData.length);
      const dbfs = 20 * Math.log10(Math.max(rms, 1e-6));
      const rawSpl = Math.max(20, Math.min(115, dbfs + 94));
      const alpha = rawSpl > this.smoothedWebDb ? 0.34 : 0.16;
      this.smoothedWebDb += alpha * (rawSpl - this.smoothedWebDb);

      this.analyser.getByteFrequencyData(this.freqData);
      const edges = [1, 2, 4, 6, 10, 15, 22, 32, 46, 68, 100, 150, 230];
      const bands: number[] = [];
      for (let b = 0; b < 12; b += 1) {
        let sum = 0;
        const s = edges[b];
        const e = Math.min(edges[b + 1], this.freqData.length);
        for (let j = s; j < e; j += 1) sum += this.freqData[j];
        const avg = e > s ? sum / (e - s) / 255 : 0.05;
        bands.push(Math.max(0.05, Math.min(1, avg * 1.45)));
      }

      this.latestRawDb = this.smoothedWebDb;
      this.latestBands = bands;
      const calibrated = Math.max(20, Math.min(115, this.smoothedWebDb + this.calibrationOffset));
      this.onFrame(calibrated, bands, this.smoothedWebDb);
    }
  }
}
