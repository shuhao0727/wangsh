/**
 * 玉露林间安静树 — 纯 Canvas2D 植物绘本与 18 只小动物生态渲染引擎
 * 移植并适配自「安静树」，融合 WangSh C1 玉露清岚与晨光青瓷浅色主题。
 */

export type QuietMode = "quiet" | "warn" | "danger" | "dying" | "dead" | "paused";
export type QuietTheme = "dawn" | "sunroom";

export interface BotanicalRenderState {
  growth: number;
  mode: QuietMode;
  deathProgress: number;
  dangerProgress: number;
  db: number;
  theme: QuietTheme;
  showAnimals: boolean;
  reducedMotion?: boolean;
}

type RGB = [number, number, number];

interface PaletteSet {
  sunlit: RGB;
  light: RGB;
  mid: RGB;
  dark: RGB;
  deepShadow: RGB;
  ink: RGB;
  trunkLight: RGB;
  trunkMid: RGB;
  trunkDark: RGB;
  hillFar: RGB;
  hillMid: RGB;
  meadowTop: RGB;
  meadowMid: RGB;
  meadowBot: RGB;
}

interface Pt {
  x: number;
  y: number;
}

interface Branch {
  depth: number;
  p0: Pt;
  p1: Pt;
  p2: Pt;
  p3: Pt;
  w0: number;
  w1: number;
  birthG: number;
  fullG: number;
  swayFactor: number;
}

interface Leaf {
  id: number;
  x: number;
  y: number;
  angle: number;
  len: number;
  wid: number;
  birthG: number;
  shade: number;
  swayPhase: number;
  detachAt: number;
  isSprout?: boolean;
}

interface Blossom {
  x: number;
  y: number;
  r: number;
  birthG: number;
  phase: number;
  blush: boolean;
}

interface Berry {
  x: number;
  y: number;
  r: number;
  birthG: number;
}

interface Perch {
  x: number;
  y: number;
  facing: number;
  birthG: number;
}

interface FallingLeaf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  len: number;
  wid: number;
  swayPhase: number;
  shade: number;
  withered: boolean;
  groundY: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerpColor(c1: RGB, c2: RGB, t: number): RGB {
  const k = clamp(t, 0, 1);
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k),
  ];
}

function rgba(c: RGB, a: number): string {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`;
}

// 调和 WangSh C1 玉露深青(#086F60)与林间嫩叶绿(#52A475)的浅色植物绘本色盘
const PALETTE: Record<"green" | "paleYellow" | "withered", PaletteSet> = {
  green: {
    sunlit: [168, 222, 146],
    light: [108, 186, 126],
    mid: [56, 146, 104],
    dark: [18, 111, 92],
    deepShadow: [16, 82, 68],
    ink: [24, 56, 48],
    trunkLight: [160, 126, 94],
    trunkMid: [118, 88, 62],
    trunkDark: [78, 56, 40],
    hillFar: [182, 214, 188],
    hillMid: [148, 194, 142],
    meadowTop: [142, 194, 122],
    meadowMid: [110, 168, 102],
    meadowBot: [80, 142, 86],
  },
  paleYellow: {
    sunlit: [254, 249, 196],
    light: [246, 238, 152],
    mid: [232, 219, 116],
    dark: [204, 190, 86],
    deepShadow: [176, 162, 72],
    ink: [116, 102, 48],
    trunkLight: [164, 136, 102],
    trunkMid: [128, 102, 74],
    trunkDark: [88, 68, 48],
    hillFar: [216, 218, 168],
    hillMid: [198, 206, 128],
    meadowTop: [194, 204, 116],
    meadowMid: [168, 180, 98],
    meadowBot: [136, 148, 82],
  },
  withered: {
    sunlit: [240, 214, 114],
    light: [224, 184, 68],
    mid: [198, 152, 46],
    dark: [162, 118, 32],
    deepShadow: [128, 92, 28],
    ink: [104, 78, 36],
    trunkLight: [148, 132, 112],
    trunkMid: [118, 104, 88],
    trunkDark: [84, 74, 64],
    hillFar: [206, 196, 162],
    hillMid: [188, 174, 122],
    meadowTop: [186, 168, 102],
    meadowMid: [158, 140, 84],
    meadowBot: [126, 110, 68],
  },
};

export class BotanicalTreeRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private width = 1280;
  private height = 760;

  private yellowMix = 0;
  private witherMix = 0;
  private energy = 0;
  private time = 0;

  private clouds: Array<{ nx: number; ny: number; s: number; spd: number }> = [];
  private pollen: Array<{ nx: number; ny: number; r: number; speedY: number; phase: number; alpha: number }> = [];
  private dandelions: Array<{ nx: number; ny: number; vx: number; phase: number }> = [];
  private fallingLeaves: FallingLeaf[] = [];
  private settledLeaves: FallingLeaf[] = [];
  private ripples: Array<{ x: number; y: number; r: number; maxR: number; alpha: number; color: RGB }> = [];
  private musicNotes: Array<{ x: number; y: number; vx: number; vy: number; symbol: string; life: number }> = [];
  private clickPetals: Array<{ x: number; y: number; vx: number; vy: number; r: number; rot: number; vrot: number; life: number }> = [];
  private dustPuffs: Array<{ x: number; y: number; r: number; vx: number; vy: number; life: number }> = [];
  private lastRippleTime = 0;
  private lastStressDropTime = 0;

  private grassTufts: Array<{ nx: number; ny: number; h: number; blades: number; phase: number; shade: number }> = [];
  private wildflowers: Array<{ nx: number; ny: number; kind: "daisy" | "buttercup" | "clover" | "bluebell"; size: number; phase: number }> = [];

  private seed = 4219;
  private branches: Branch[] = [];
  private backLeaves: Leaf[] = [];
  private frontLeaves: Leaf[] = [];
  private blossoms: Blossom[] = [];
  private berries: Berry[] = [];
  private perches: Perch[] = [];
  private nestPos: Pt = { x: 24, y: -182 };
  private worldHollow: Pt | null = null;
  private detachedIds = new Set<number>();

  private animals: ReturnType<BotanicalTreeRenderer["createAnimalsEcosystem"]>;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas2D context unavailable");
    this.ctx = ctx;

    this.initSkyAndMeadowProps();
    this.buildTreeStructure(this.seed);
    this.animals = this.createAnimalsEcosystem();
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, rect.width || 1280);
    this.height = Math.max(360, rect.height || 760);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  replant(): void {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    this.yellowMix = 0;
    this.witherMix = 0;
    this.fallingLeaves = [];
    this.settledLeaves = [];
    this.ripples = [];
    this.musicNotes = [];
    this.clickPetals = [];
    this.dustPuffs = [];
    this.detachedIds.clear();
    this.buildTreeStructure(this.seed);
    this.animals = this.createAnimalsEcosystem();
  }

  triggerDelight(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    for (let i = 0; i < 10; i += 1) {
      const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 28 + Math.random() * 40;
      this.clickPetals.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 22,
        r: 3.2 + Math.random() * 2.4,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 4,
        life: 1,
      });
    }

    if (this.animals.birds[0].state === "perched") {
      this.animals.birds[0].singTimer = 0;
      this.animals.birds[0].hopBoost = 1;
    }
    this.animals.bunnies.forEach((b) => {
      if (b.pauseTimer > 0) b.pauseTimer = 0.04;
    });
  }

  private initSkyAndMeadowProps(): void {
    const rand = mulberry32(8842);
    this.clouds = [
      { nx: 0.16, ny: 0.18, s: 1.05, spd: 0.0045 },
      { nx: 0.72, ny: 0.14, s: 0.88, spd: 0.0036 },
      { nx: 0.88, ny: 0.27, s: 0.68, spd: 0.0052 },
    ];
    this.pollen = Array.from({ length: 34 }, () => ({
      nx: rand(),
      ny: 0.14 + rand() * 0.74,
      r: 1.3 + rand() * 2.1,
      speedY: 0.006 + rand() * 0.012,
      phase: rand() * Math.PI * 2,
      alpha: 0.25 + rand() * 0.48,
    }));
    this.dandelions = Array.from({ length: 10 }, () => ({
      nx: rand(),
      ny: 0.45 + rand() * 0.42,
      vx: 0.014 + rand() * 0.014,
      phase: rand() * Math.PI * 2,
    }));
    this.grassTufts = Array.from({ length: 68 }, () => ({
      nx: 0.02 + rand() * 0.96,
      ny: 0.73 + rand() * 0.25,
      h: 8 + rand() * 11,
      blades: 3 + Math.floor(rand() * 3),
      phase: rand() * Math.PI * 2,
      shade: rand(),
    }));
    const flowerKinds = ["daisy", "buttercup", "clover", "bluebell"] as const;
    this.wildflowers = Array.from({ length: 44 }, () => ({
      nx: 0.04 + rand() * 0.92,
      ny: 0.74 + rand() * 0.22,
      kind: flowerKinds[Math.floor(rand() * flowerKinds.length)],
      size: 3.2 + rand() * 2.6,
      phase: rand() * Math.PI * 2,
    }));
  }

  private createAnimalsEcosystem() {
    return {
      bunnies: [
        { variant: "white" as const, nx: 0.34, ny: 0.8, dir: 1, minX: 0.22, maxX: 0.78, speed: 0.055, hopPhase: 0, pauseTimer: 0.8, flee: 0, homeX: 0.34 },
        { variant: "fawn" as const, nx: 0.68, ny: 0.84, dir: -1, minX: 0.26, maxX: 0.86, speed: 0.062, hopPhase: 1.5, pauseTimer: 0, flee: 0, homeX: 0.68 },
        { variant: "spotted" as const, nx: 0.44, ny: 0.87, dir: 1, minX: 0.24, maxX: 0.76, speed: 0.048, hopPhase: 2.7, pauseTimer: 1.6, flee: 0, homeX: 0.44 },
      ],
      fawn: {
        nx: 0.28, ny: 0.778, dir: 1, minX: 0.14, maxX: 0.84, speed: 0.032,
        stride: 0, grazeTimer: 2.5, isGrazing: false, flee: 0, homeX: 0.27,
      },
      fox: {
        nx: 0.76, ny: 0.785, dir: -1, minX: 0.18, maxX: 0.88, speed: 0.064,
        stride: 0, pauseTimer: 1.2, flee: 0, homeX: 0.76,
      },
      lambs: [
        { nx: 0.17, ny: 0.77, dir: 1, minX: 0.07, maxX: 0.42, speed: 0.022, stride: 0, grazeTimer: 3.0, isGrazing: false, flee: 0, homeX: 0.17 },
        { nx: 0.83, ny: 0.76, dir: -1, minX: 0.58, maxX: 0.92, speed: 0.02, stride: 1.8, grazeTimer: 1.4, isGrazing: true, flee: 0, homeX: 0.83 },
      ],
      hedgehogs: [
        { nx: 0.58, ny: 0.885, dir: -1, minX: 0.28, maxX: 0.82, speed: 0.028, legPhase: 0, curlMix: 0 },
        { nx: 0.36, ny: 0.91, dir: 1, minX: 0.25, maxX: 0.75, speed: 0.025, legPhase: 1.4, curlMix: 0 },
      ],
      chicks: {
        nx: 0.62, ny: 0.825, dir: -1, minX: 0.25, maxX: 0.85, speed: 0.036,
        waddlePhase: 0, pauseTimer: 0, flee: 0, homeX: 0.62,
      },
      hollowSquirrel: { peek: 1.0 },
      groundSquirrel: {
        nx: 0.54, ny: 0.765, dir: 1, minX: 0.36, maxX: 0.68, speed: 0.058,
        stride: 0, pauseTimer: 2.0, flee: 0, homeX: 0.54,
      },
      birds: [
        { variant: "whiteeye" as const, minGrowth: 0.08, x: -240, y: -260, tx: -58, ty: -178, perchIdx: 0, state: "flyingIn" as "away" | "flyingIn" | "perched" | "hopping" | "fleeing", facing: 1, wingPhase: 0, hopTimer: 4.0, singTimer: 2.0, hopBoost: 0, headTilt: 0 },
        { variant: "robin" as const, minGrowth: 0.38, x: 260, y: -240, tx: 64, ty: -195, perchIdx: 2, state: "away" as "away" | "flyingIn" | "perched" | "hopping" | "fleeing", facing: -1, wingPhase: 1.1, hopTimer: 5.5, singTimer: 3.4, hopBoost: 0, headTilt: 0 },
      ],
      skyBird: { nx: 0.12, ny: 0.22, dir: 1, wingPhase: 0, flee: 0 },
      butterflies: [
        { scope: "tree" as const, color: "blue" as const, phase: 0.4, speed: 0.62, cx: -76, cy: -215, rx: 62, ry: 34, cnx: 0, cny: 0, rnx: 0, rny: 0, scatter: 0, wingPhase: 0 },
        { scope: "tree" as const, color: "cream" as const, phase: 2.6, speed: 0.5, cx: 80, cy: -185, rx: 56, ry: 30, cnx: 0, cny: 0, rnx: 0, rny: 0, scatter: 0, wingPhase: 1.2 },
        { scope: "meadow" as const, color: "peach" as const, phase: 1.1, speed: 0.44, cx: 0, cy: 0, rx: 0, ry: 0, cnx: 0.32, cny: 0.76, rnx: 0.11, rny: 0.045, scatter: 0, wingPhase: 2.1 },
        { scope: "meadow" as const, color: "lavender" as const, phase: 3.9, speed: 0.48, cx: 0, cy: 0, rx: 0, ry: 0, cnx: 0.72, cny: 0.79, rnx: 0.12, rny: 0.04, scatter: 0, wingPhase: 0.7 },
      ],
    };
  }

  private buildTreeStructure(seed: number): void {
    const rand = mulberry32(seed);
    this.branches = [];
    this.backLeaves = [];
    this.frontLeaves = [];
    this.blossoms = [];
    this.berries = [];
    this.perches = [];

    let leafId = 0;
    const bezierPt = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number) => {
      const u = 1 - t;
      const tt = t * t;
      const uu = u * u;
      const x = uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x;
      const y = uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y;
      const dx = 3 * uu * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * tt * (p3.x - p2.x);
      const dy = 3 * uu * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * tt * (p3.y - p2.y);
      return { x, y, angle: Math.atan2(dy, dx) };
    };

    const lean = (rand() - 0.5) * 14;
    const trunkP0 = { x: 0, y: 4 };
    const trunkP1 = { x: 14 + lean * 0.4, y: -42 };
    const trunkP2 = { x: -13 + lean * 0.6, y: -102 };
    const trunkP3 = { x: lean * 0.3, y: -158 };

    this.branches.push({
      depth: 0,
      p0: trunkP0, p1: trunkP1, p2: trunkP2, p3: trunkP3,
      w0: 23, w1: 7.8, birthG: 0, fullG: 0.36, swayFactor: 0.12,
    });

    const sproutPt = bezierPt(trunkP0, trunkP1, trunkP2, trunkP3, 0.3);
    for (let s = 0; s < 4; s += 1) {
      const side = s % 2 === 0 ? -1 : 1;
      this.frontLeaves.push({
        id: leafId++,
        x: sproutPt.x + side * (7 + s * 2),
        y: sproutPt.y - s * 4,
        angle: -Math.PI / 2 + side * (0.65 + rand() * 0.3),
        len: 14 + rand() * 4,
        wid: 6 + rand() * 2,
        birthG: 0.01 + s * 0.015,
        shade: 0.72,
        swayPhase: rand() * Math.PI * 2,
        detachAt: 0.14 + rand() * 0.72,
        isSprout: true,
      });
    }

    const primarySpecs = [
      { t: 0.6, angle: -Math.PI * 0.84, len: 118, birth: 0.14, full: 0.54, w0: 6.6, w1: 2.3 },
      { t: 0.66, angle: -Math.PI * 0.18, len: 114, birth: 0.16, full: 0.56, w0: 6.2, w1: 2.2 },
      { t: 0.78, angle: -Math.PI * 0.68, len: 122, birth: 0.2, full: 0.64, w0: 5.8, w1: 2.1 },
      { t: 0.82, angle: -Math.PI * 0.32, len: 120, birth: 0.22, full: 0.66, w0: 5.6, w1: 2.0 },
      { t: 0.92, angle: -Math.PI * 0.57, len: 116, birth: 0.26, full: 0.72, w0: 5.0, w1: 1.8 },
      { t: 0.97, angle: -Math.PI * 0.43, len: 110, birth: 0.28, full: 0.74, w0: 4.8, w1: 1.7 },
    ];

    primarySpecs.forEach((spec, pIdx) => {
      const start = bezierPt(trunkP0, trunkP1, trunkP2, trunkP3, spec.t);
      const angle = spec.angle + (rand() - 0.5) * 0.12;
      const len = spec.len * (0.94 + rand() * 0.14);
      const sideSign = spec.angle < -Math.PI / 2 ? -1 : 1;
      const bend = sideSign * (14 + rand() * 14);

      const p0 = { x: start.x, y: start.y };
      const p3 = { x: start.x + Math.cos(angle) * len, y: start.y + Math.sin(angle) * len };
      const p1 = { x: lerp(p0.x, p3.x, 0.36) + bend * 0.35, y: lerp(p0.y, p3.y, 0.36) - 10 };
      const p2 = { x: lerp(p0.x, p3.x, 0.72) + bend * 0.2, y: lerp(p0.y, p3.y, 0.72) - 7 };

      this.branches.push({
        depth: 1, p0, p1, p2, p3,
        w0: spec.w0, w1: spec.w1, birthG: spec.birth, fullG: spec.full, swayFactor: 0.44,
      });

      const perchPt = bezierPt(p0, p1, p2, p3, 0.64);
      this.perches.push({ x: perchPt.x, y: perchPt.y - 3, facing: sideSign < 0 ? 1 : -1, birthG: spec.birth + 0.16 });

      if (pIdx === 3) {
        const nestAnchor = bezierPt(p0, p1, p2, p3, 0.42);
        this.nestPos = { x: nestAnchor.x + 2, y: nestAnchor.y - 5 };
      }

      for (let s = 0; s < 3; s += 1) {
        const st = 0.4 + (s / 2) * 0.54;
        const sStart = bezierPt(p0, p1, p2, p3, st);
        const side = s % 2 === 0 ? -1 : 1;
        const sAngle = angle + side * (0.3 + rand() * 0.36) - 0.06;
        const sLen = 48 + rand() * 34;

        const sp0 = { x: sStart.x, y: sStart.y };
        const sp3 = { x: sp0.x + Math.cos(sAngle) * sLen, y: sp0.y + Math.sin(sAngle) * sLen };
        const sp1 = { x: lerp(sp0.x, sp3.x, 0.44) + (rand() - 0.5) * 10, y: lerp(sp0.y, sp3.y, 0.44) - 6 };
        const sp2 = { x: lerp(sp0.x, sp3.x, 0.76) + (rand() - 0.5) * 8, y: lerp(sp0.y, sp3.y, 0.76) - 4 };

        const sBirth = clamp(spec.birth + 0.14 + s * 0.05, 0.22, 0.7);
        const sFull = clamp(sBirth + 0.26, 0.5, 0.94);

        this.branches.push({
          depth: 2, p0: sp0, p1: sp1, p2: sp2, p3: sp3,
          w0: 2.5, w1: 0.9, birthG: sBirth, fullG: sFull, swayFactor: 0.74,
        });

        for (let b = 0; b < 6; b += 1) {
          const pt = bezierPt(sp0, sp1, sp2, sp3, 0.35 + rand() * 0.65);
          const lx = pt.x + (rand() - 0.5) * 32;
          const ly = pt.y + (rand() - 0.5) * 24;
          this.backLeaves.push({
            id: leafId++,
            x: lx, y: ly,
            angle: pt.angle + (rand() - 0.5) * 1.9,
            len: 18 + rand() * 11, wid: 7.8 + rand() * 4.2,
            birthG: clamp(sBirth + 0.05 + rand() * 0.2, 0.16, 0.9),
            shade: clamp(0.28 - lx / 320 + (rand() - 0.5) * 0.18, 0.05, 0.52),
            swayPhase: rand() * Math.PI * 2,
            detachAt: 0.04 + rand() * 0.86,
          });
        }

        for (let l = 0; l < 11; l += 1) {
          const lt = 0.25 + (l / 11) * 0.78 + (rand() - 0.5) * 0.08;
          const pt = bezierPt(sp0, sp1, sp2, sp3, clamp(lt, 0.15, 1));
          const lx = pt.x + (rand() - 0.5) * 26;
          const ly = pt.y + (rand() - 0.5) * 20;
          const sunScore = clamp(0.62 - lx / 240 - (ly + 225) / 330 + (rand() - 0.5) * 0.22, 0.1, 1);
          this.frontLeaves.push({
            id: leafId++,
            x: lx, y: ly,
            angle: pt.angle + (l % 2 === 0 ? -0.62 : 0.62) + (rand() - 0.5) * 0.62,
            len: 14.5 + rand() * 9.5, wid: 6 + rand() * 3.4,
            birthG: clamp(sBirth + 0.04 + lt * 0.2 + rand() * 0.08, 0.16, 0.92),
            shade: sunScore,
            swayPhase: rand() * Math.PI * 2,
            detachAt: 0.05 + rand() * 0.88,
          });
        }

        if (rand() > 0.24) {
          this.blossoms.push({
            x: sp3.x + (rand() - 0.5) * 16,
            y: sp3.y + (rand() - 0.5) * 12,
            r: 3.8 + rand() * 2.4,
            birthG: 0.62 + rand() * 0.26,
            phase: rand() * Math.PI * 2,
            blush: rand() > 0.45,
          });
        }
        if (rand() > 0.62) {
          const bPt = bezierPt(sp0, sp1, sp2, sp3, 0.68);
          this.berries.push({
            x: bPt.x + (rand() - 0.5) * 12,
            y: bPt.y + 4 + rand() * 6,
            r: 2.4 + rand() * 1.1,
            birthG: 0.72 + rand() * 0.22,
          });
        }
      }
    });

    for (let m = 0; m < 46; m += 1) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand()) * 76;
      const lx = Math.cos(ang) * rad * 1.22;
      const ly = -218 + Math.sin(ang) * rad * 0.76;
      const sunScore = clamp(0.64 - lx / 230 - (ly + 230) / 310 + (rand() - 0.5) * 0.2, 0.12, 1);
      const arr = m < 18 ? this.backLeaves : this.frontLeaves;
      arr.push({
        id: leafId++,
        x: lx, y: ly,
        angle: -Math.PI / 2 + (rand() - 0.5) * 2.5,
        len: 15.5 + rand() * 9, wid: 6.5 + rand() * 3.5,
        birthG: clamp(0.24 + rand() * 0.56, 0.24, 0.88),
        shade: m < 18 ? sunScore * 0.55 : sunScore,
        swayPhase: rand() * Math.PI * 2,
        detachAt: 0.04 + rand() * 0.87,
      });
    }

    this.backLeaves.sort((a, b) => a.shade - b.shade);
    this.frontLeaves.sort((a, b) => a.shade - b.shade);
  }

  private getColors(): PaletteSet {
    const blend = (key: keyof PaletteSet): RGB => {
      const gToY = lerpColor(PALETTE.green[key], PALETTE.paleYellow[key], this.yellowMix);
      return lerpColor(gToY, PALETTE.withered[key], this.witherMix);
    };
    return {
      sunlit: blend("sunlit"),
      light: blend("light"),
      mid: blend("mid"),
      dark: blend("dark"),
      deepShadow: blend("deepShadow"),
      ink: blend("ink"),
      trunkLight: blend("trunkLight"),
      trunkMid: blend("trunkMid"),
      trunkDark: blend("trunkDark"),
      hillFar: blend("hillFar"),
      hillMid: blend("hillMid"),
      meadowTop: blend("meadowTop"),
      meadowMid: blend("meadowMid"),
      meadowBot: blend("meadowBot"),
    };
  }

  private spawnFallingLeaf(leaf: Leaf, scale: number, originX: number, originY: number, isWithered: boolean): void {
    this.fallingLeaves.push({
      x: originX + leaf.x * scale,
      y: originY + leaf.y * scale,
      vx: (Math.random() - 0.5) * 48 + (isWithered ? 12 : 0),
      vy: 14 + Math.random() * 24,
      rot: leaf.angle,
      vrot: (Math.random() - 0.5) * 4.2,
      len: leaf.len * scale,
      wid: leaf.wid * scale,
      swayPhase: Math.random() * Math.PI * 2,
      shade: leaf.shade,
      withered: isWithered,
      groundY: originY + (6 + Math.random() * 54) * scale,
    });
  }

  private spawnDust(x: number, y: number): void {
    if (this.dustPuffs.length > 24) return;
    this.dustPuffs.push({
      x,
      y,
      r: 2.2 + Math.random() * 2.5,
      vy: -10 - Math.random() * 12,
      vx: (Math.random() - 0.5) * 14,
      life: 1,
    });
  }

  render(dtRaw: number, state: BotanicalRenderState): void {
    const dt = state.reducedMotion ? 0 : dtRaw;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    this.time += dt;

    const { growth, mode, deathProgress, dangerProgress, db, theme, showAnimals } = state;

    let targetYellow = 0;
    let targetWither = 0;
    let targetEnergy = clamp((db - 30) / 60, 0, 1);

    if (mode === "warn") {
      targetYellow = 1;
    } else if (mode === "danger") {
      targetYellow = 1;
      targetWither = clamp(dangerProgress * 0.42, 0, 0.42);
    } else if (mode === "dying") {
      targetYellow = 1;
      targetWither = clamp(0.35 + deathProgress * 0.65, 0, 1);
    } else if (mode === "dead") {
      targetYellow = 1;
      targetWither = 1;
      targetEnergy = 0.05;
    }

    const blendSpeed = mode === "dying" ? 7.5 : 3.2;
    const stepMix = state.reducedMotion ? 1 : clamp(dt * blendSpeed, 0, 1);
    this.yellowMix = lerp(this.yellowMix, targetYellow, stepMix);
    this.witherMix = lerp(this.witherMix, targetWither, stepMix);
    this.energy = lerp(this.energy, targetEnergy, state.reducedMotion ? 1 : clamp(dt * 8, 0, 1));

    const scale = clamp(Math.min(w / 820, h / 560), 0.54, 1.24);
    const originX = w * 0.5;
    const originY = h * 0.725;

    if (!state.reducedMotion) {
      if ((mode === "warn" || mode === "danger") && this.time - this.lastRippleTime > (mode === "danger" ? 0.55 : 1.35)) {
        this.lastRippleTime = this.time;
        this.ripples.push({
          x: originX,
          y: originY - 155 * scale * (0.35 + growth * 0.65),
          r: 36 * scale,
          maxR: (195 + growth * 110) * scale,
          alpha: mode === "danger" ? 0.36 : 0.22,
          color: mode === "danger" ? [214, 132, 52] : [224, 206, 94],
        });
      }

      if (mode === "danger" && dangerProgress > 0.25 && this.time - this.lastStressDropTime > 0.5) {
        this.lastStressDropTime = this.time;
        const pool = this.frontLeaves.filter((l) => growth >= l.birthG && !this.detachedIds.has(l.id));
        if (pool.length > 6) {
          this.spawnFallingLeaf(pool[Math.floor(Math.random() * pool.length)], scale, originX, originY, false);
        }
      }
    }

    if (mode === "dying" || mode === "dead") {
      const dropCutoff = mode === "dead" ? 0.9 : deathProgress * 0.9;
      const allLeaves = this.frontLeaves.concat(this.backLeaves);
      for (let i = 0; i < allLeaves.length; i += 1) {
        const leaf = allLeaves[i];
        if (growth >= leaf.birthG && leaf.detachAt <= dropCutoff && !this.detachedIds.has(leaf.id)) {
          this.detachedIds.add(leaf.id);
          if (i % 2 === 0 && !state.reducedMotion) {
            this.spawnFallingLeaf(leaf, scale, originX, originY, true);
          }
        }
      }
    }

    ctx.clearRect(0, 0, w, h);
    const colors = this.getColors();

    this.drawAtmosphereLight(ctx, w, h, mode, theme);
    this.drawSkyClouds(ctx, dt, w, h);
    if (showAnimals) this.updateAndDrawSkyBird(ctx, dt, w, h, scale, mode);

    this.drawRipples(ctx, dt, originX, originY, scale, growth, mode);
    this.drawMeadowLandscape(ctx, w, h, originX, originY, scale, colors);

    const isQuiet = mode === "quiet" || mode === "paused";
    const isWarn = mode === "warn";
    const isScared = mode === "danger" || mode === "dying" || mode === "dead";
    if (showAnimals) this.updateAndDrawLambs(ctx, dt, w, h, scale, isQuiet, isWarn, isScared);

    const tremor = state.reducedMotion
      ? 0
      : mode === "danger"
        ? Math.sin(this.time * 34) * (2.6 + dangerProgress * 3.8)
        : mode === "warn"
          ? Math.sin(this.time * 13) * 1
          : 0;
    const gentleBreeze = state.reducedMotion
      ? 0
      : mode === "dead"
        ? Math.sin(this.time * 0.5) * 0.35
        : Math.sin(this.time * 1.15) * (2.6 + growth * 2.0);
    const droop = mode === "dying" ? smoothstep(0, 1, deathProgress) : mode === "dead" ? 1 : 0;

    this.drawTreeBaseProps(ctx, originX, originY, scale, colors);
    this.drawLeafLayer(ctx, this.backLeaves, originX, originY, scale, growth, colors, gentleBreeze, tremor, droop, true);
    this.drawBranchesAndRoots(ctx, originX, originY, scale, growth, colors, gentleBreeze, tremor, droop);
    if (growth >= 0.4) this.drawTwigNest(ctx, originX, originY, scale, growth, gentleBreeze, tremor, droop);
    this.drawLeafLayer(ctx, this.frontLeaves, originX, originY, scale, growth, colors, gentleBreeze, tremor, droop, false);
    if (growth >= 0.62 && this.witherMix < 0.45) {
      this.drawBlossomsAndBerries(ctx, originX, originY, scale, growth, gentleBreeze, tremor);
    }

    if (showAnimals) {
      this.updateAndDrawHollowSquirrel(ctx, dt, scale, growth, isScared);
      this.updateAndDrawFawn(ctx, dt, w, h, scale, isQuiet, isWarn, isScared);
      this.updateAndDrawGroundSquirrel(ctx, dt, w, h, scale, isQuiet, isWarn, isScared);
      this.updateAndDrawFox(ctx, dt, w, h, scale, isQuiet, isScared);
      this.updateAndDrawChicksParade(ctx, dt, w, h, scale, isQuiet, isScared);
      this.updateAndDrawBunnies(ctx, dt, w, h, scale, isQuiet, isWarn, isScared);
      this.updateAndDrawHedgehogs(ctx, dt, w, h, scale, isQuiet, isWarn, isScared);
      this.updateAndDrawBranchBirds(ctx, dt, originX, originY, scale, growth, isQuiet, isWarn, isScared, gentleBreeze, tremor, droop);
      this.updateAndDrawButterflies(ctx, dt, w, h, originX, originY, scale, isWarn, isScared);
    }

    this.drawSettledLeaves(ctx);
    this.updateAndDrawDust(ctx, dt);
    this.updateAndDrawFallingLeaves(ctx, dt);
    this.updateAndDrawMusicNotes(ctx, dt);
    this.updateAndDrawClickPetals(ctx, dt);
    this.drawAmbientMotes(ctx, dt, w, h, scale, mode);
  }

  private drawAtmosphereLight(ctx: CanvasRenderingContext2D, w: number, h: number, mode: QuietMode, theme: QuietTheme): void {
    const isSunroom = theme === "sunroom";
    const baseAlpha =
      mode === "dead" ? 0.05 : mode === "dying" ? 0.1 : mode === "danger" ? 0.14 : mode === "warn" ? 0.2 : 0.34;
    const drift = Math.sin(this.time * 0.24) * 24;
    const beamRGB = isSunroom ? "255, 234, 188" : "255, 251, 226";

    ctx.save();
    [
      { x: w * 0.04 + drift, width: w * 0.24, a: baseAlpha },
      { x: w * 0.24 + drift * 0.7, width: w * 0.18, a: baseAlpha * 0.72 },
      { x: w * 0.42 - drift * 0.5, width: w * 0.14, a: baseAlpha * 0.42 },
    ].forEach((ray) => {
      const grad = ctx.createLinearGradient(ray.x, 0, ray.x + w * 0.36, h * 0.86);
      grad.addColorStop(0, `rgba(${beamRGB}, ${ray.a.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(${beamRGB}, ${(ray.a * 0.32).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${beamRGB}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ray.x, 0);
      ctx.lineTo(ray.x + ray.width, 0);
      ctx.lineTo(ray.x + ray.width + w * 0.42, h);
      ctx.lineTo(ray.x + w * 0.34, h);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  private drawSkyClouds(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number): void {
    ctx.save();
    this.clouds.forEach((c) => {
      c.nx += c.spd * dt;
      if (c.nx > 1.15) c.nx = -0.15;
      const cx = c.nx * w;
      const cy = c.ny * h;
      const s = c.s * clamp(w / 1100, 0.65, 1.15);
      ctx.fillStyle = "rgba(255, 254, 248, 0.56)";
      ctx.beginPath();
      ctx.arc(cx, cy, 26 * s, 0, Math.PI * 2);
      ctx.arc(cx + 24 * s, cy - 8 * s, 30 * s, 0, Math.PI * 2);
      ctx.arc(cx + 52 * s, cy - 2 * s, 24 * s, 0, Math.PI * 2);
      ctx.arc(cx - 24 * s, cy + 4 * s, 20 * s, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  private drawMeadowLandscape(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    ox: number,
    oy: number,
    s: number,
    colors: PaletteSet,
  ): void {
    ctx.save();
    // Far rolling hill
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.bezierCurveTo(w * 0.22, h * 0.62, w * 0.46, h * 0.68, w * 0.68, h * 0.65);
    ctx.bezierCurveTo(w * 0.84, h * 0.63, w * 0.94, h * 0.67, w, h * 0.69);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    const farGrad = ctx.createLinearGradient(0, h * 0.62, 0, h * 0.82);
    farGrad.addColorStop(0, rgba(colors.hillFar, 0.78));
    farGrad.addColorStop(1, rgba(colors.hillMid, 0.88));
    ctx.fillStyle = farGrad;
    ctx.fill();

    // Distant wooden fence
    ctx.strokeStyle = "rgba(154, 128, 98, 0.45)";
    ctx.lineWidth = 1.6 * s;
    ctx.lineCap = "round";
    const fStart = w * 0.72;
    const fEnd = w * 0.94;
    const fPosts = 6;
    const postPts: Pt[] = [];
    for (let i = 0; i <= fPosts; i += 1) {
      const px = lerp(fStart, fEnd, i / fPosts);
      const py = h * (0.675 + Math.sin((i / fPosts) * Math.PI) * 0.015);
      postPts.push({ x: px, y: py });
      ctx.beginPath();
      ctx.moveTo(px, py - 11 * s);
      ctx.lineTo(px, py + 4 * s);
      ctx.stroke();
    }
    ctx.beginPath();
    postPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y - 7 * s) : ctx.lineTo(pt.x, pt.y - 7 * s)));
    postPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y - 2 * s) : ctx.lineTo(pt.x, pt.y - 2 * s)));
    ctx.stroke();

    // Foreground sweeping sunlit meadow
    ctx.beginPath();
    ctx.moveTo(0, h * 0.735);
    ctx.bezierCurveTo(w * 0.25, h * 0.695, w * 0.4, h * 0.69, w * 0.5, h * 0.695);
    ctx.bezierCurveTo(w * 0.64, h * 0.7, w * 0.8, h * 0.68, w, h * 0.725);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    const meadowGrad = ctx.createLinearGradient(0, h * 0.68, 0, h);
    meadowGrad.addColorStop(0, rgba(colors.meadowTop, 0.98));
    meadowGrad.addColorStop(0.45, rgba(colors.meadowMid, 0.99));
    meadowGrad.addColorStop(1, rgba(colors.meadowBot, 1));
    ctx.fillStyle = meadowGrad;
    ctx.fill();

    // Sunlit glow pool
    const sunPool = ctx.createRadialGradient(w * 0.44, h * 0.78, 20, w * 0.46, h * 0.8, w * 0.38);
    sunPool.addColorStop(0, "rgba(255, 250, 210, 0.30)");
    sunPool.addColorStop(1, "rgba(255, 250, 210, 0)");
    ctx.fillStyle = sunPool;
    ctx.fillRect(0, h * 0.66, w, h * 0.34);

    // Winding footpath
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox - 16 * s, oy + 12 * s);
    ctx.bezierCurveTo(ox + 18 * s, oy + 32 * s, ox - 55 * s, oy + 76 * s, ox + 45 * s, h + 10);
    ctx.lineTo(ox + 128 * s, h + 10);
    ctx.bezierCurveTo(ox + 16 * s, oy + 72 * s, ox + 64 * s, oy + 30 * s, ox + 22 * s, oy + 10 * s);
    ctx.closePath();
    const pathGrad = ctx.createLinearGradient(ox, oy, ox + 40 * s, h);
    pathGrad.addColorStop(0, "rgba(235, 224, 196, 0.52)");
    pathGrad.addColorStop(1, "rgba(222, 208, 174, 0.36)");
    ctx.fillStyle = pathGrad;
    ctx.fill();
    ctx.restore();

    // Grass tufts
    const breeze = Math.sin(this.time * 1.4) * 3.5;
    ctx.lineCap = "round";
    for (const g of this.grassTufts) {
      const gx = g.nx * w;
      const gy = g.ny * h;
      const sw = Math.sin(this.time * 1.8 + g.phase) * 2.4 + breeze * 0.35;
      const col = g.shade > 0.5 ? colors.meadowBot : colors.dark;
      ctx.strokeStyle = rgba(col, 0.46);
      ctx.lineWidth = 1.25 * s;
      for (let b = 0; b < g.blades; b += 1) {
        const spread = (b - (g.blades - 1) * 0.5) * 4.5 * s;
        const bh = g.h * s * (0.75 + (b % 2) * 0.25);
        ctx.beginPath();
        ctx.moveTo(gx + spread * 0.35, gy);
        ctx.quadraticCurveTo(gx + spread + sw * 0.5, gy - bh * 0.55, gx + spread * 1.35 + sw, gy - bh);
        ctx.stroke();
      }
    }

    // Wildflowers
    const flowerAlpha = clamp(1 - this.witherMix * 0.72, 0.22, 1);
    for (const f of this.wildflowers) {
      const fx = f.nx * w;
      const fy = f.ny * h;
      const sw = Math.sin(this.time * 1.7 + f.phase) * 2.0;
      const r = f.size * s;
      ctx.strokeStyle = rgba(colors.dark, 0.55 * flowerAlpha);
      ctx.lineWidth = 1.0 * s;
      ctx.beginPath();
      ctx.moveTo(fx, fy + r * 1.8);
      ctx.quadraticCurveTo(fx + sw * 0.4, fy + r * 0.8, fx + sw, fy);
      ctx.stroke();

      const tx = fx + sw;
      const ty = fy;
      if (f.kind === "daisy") {
        ctx.fillStyle = `rgba(255, 253, 246, ${(0.92 * flowerAlpha).toFixed(3)})`;
        for (let p = 0; p < 5; p += 1) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(tx + Math.cos(a) * r * 0.62, ty + Math.sin(a) * r * 0.62, r * 0.55, r * 0.34, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(242, 202, 78, ${(0.95 * flowerAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(tx, ty, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === "buttercup") {
        ctx.fillStyle = `rgba(248, 220, 96, ${(0.9 * flowerAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(tx, ty, r * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === "clover") {
        ctx.fillStyle = `rgba(246, 188, 198, ${(0.88 * flowerAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(tx, ty, r * 0.62, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(174, 204, 236, ${(0.86 * flowerAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(tx, ty, r * 0.58, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawTreeBaseProps(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number, colors: PaletteSet): void {
    ctx.save();
    ctx.translate(ox, oy);

    const shadeGrad = ctx.createRadialGradient(14 * s, 10 * s, 12 * s, 16 * s, 12 * s, 118 * s);
    shadeGrad.addColorStop(0, "rgba(24, 76, 54, 0.20)");
    shadeGrad.addColorStop(1, "rgba(24, 76, 54, 0)");
    ctx.fillStyle = shadeGrad;
    ctx.beginPath();
    ctx.ellipse(14 * s, 12 * s, 116 * s, 26 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mossy boulder
    const stoneGrad = ctx.createLinearGradient(28 * s, -16 * s, 74 * s, 12 * s);
    stoneGrad.addColorStop(0, "#d2dbd0");
    stoneGrad.addColorStop(0.55, "#9eab9c");
    stoneGrad.addColorStop(1, "#738274");
    ctx.beginPath();
    ctx.moveTo(22 * s, 10 * s);
    ctx.bezierCurveTo(26 * s, -8 * s, 44 * s, -17 * s, 60 * s, -11 * s);
    ctx.bezierCurveTo(72 * s, -6 * s, 78 * s, 2 * s, 80 * s, 11 * s);
    ctx.closePath();
    ctx.fillStyle = stoneGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 68, 58, 0.42)";
    ctx.lineWidth = 1.0 * s;
    ctx.stroke();

    this.drawTinyFern(ctx, -44 * s, 8 * s, -0.7, 19 * s, colors);
    this.drawTinyFern(ctx, -38 * s, 10 * s, -0.2, 14 * s, colors);
    this.drawTinyMushroom(ctx, 20 * s, 11 * s, 5.4 * s);
    this.drawTinyMushroom(ctx, 29 * s, 13 * s, 3.8 * s);
    this.drawTinyMushroom(ctx, -28 * s, 13 * s, 4.0 * s);
    ctx.restore();
  }

  private drawTinyFern(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, colors: PaletteSet): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = rgba(colors.dark, 0.78);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -len * 0.25, len, -len * 0.05);
    ctx.stroke();
    ctx.fillStyle = rgba(colors.mid, 0.88);
    for (let i = 1; i <= 5; i += 1) {
      const t = i / 6;
      const px = len * t;
      const py = -len * 0.18 * Math.sin(t * Math.PI);
      const r = (1 - t * 0.45) * 3.2;
      ctx.beginPath();
      ctx.ellipse(px, py - r, r * 1.1, r * 0.55, -0.5, 0, Math.PI * 2);
      ctx.ellipse(px, py + r * 0.9, r * 1.1, r * 0.55, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTinyMushroom(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#f4ebd6";
    ctx.beginPath();
    ctx.rect(-size * 0.24, -size * 0.9, size * 0.48, size * 1.0);
    ctx.fill();
    ctx.fillStyle = "#d47c54";
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.9, size * 0.82, size * 0.5, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,250,238,0.88)";
    ctx.beginPath();
    ctx.arc(-size * 0.26, -size * 1.1, size * 0.12, 0, Math.PI * 2);
    ctx.arc(size * 0.24, -size * 1.04, size * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawRipples(
    ctx: CanvasRenderingContext2D,
    dt: number,
    originX: number,
    originY: number,
    scale: number,
    growth: number,
    mode: QuietMode,
  ): void {
    const haloY = originY - (95 + growth * 130) * scale;
    const haloR = (105 + growth * 115) * scale;
    const haloGrad = ctx.createRadialGradient(originX, haloY, haloR * 0.08, originX, haloY, haloR);
    if (mode === "quiet" || mode === "paused") {
      haloGrad.addColorStop(0, "rgba(255, 253, 240, 0.52)");
      haloGrad.addColorStop(1, "rgba(255, 253, 240, 0)");
    } else if (mode === "warn") {
      haloGrad.addColorStop(0, "rgba(250, 238, 152, 0.36)");
      haloGrad.addColorStop(1, "rgba(250, 238, 152, 0)");
    } else {
      haloGrad.addColorStop(0, "rgba(235, 195, 118, 0.28)");
      haloGrad.addColorStop(1, "rgba(235, 195, 118, 0)");
    }
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(originX, haloY, haloR, 0, Math.PI * 2);
    ctx.fill();

    for (let i = this.ripples.length - 1; i >= 0; i -= 1) {
      const rp = this.ripples[i];
      rp.r += dt * 112 * scale;
      rp.alpha -= dt * 0.24;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.strokeStyle = rgba(rp.color, rp.alpha);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBranchesAndRoots(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    s: number,
    growth: number,
    colors: PaletteSet,
    breeze: number,
    tremor: number,
    droop: number,
  ): void {
    ctx.save();
    ctx.translate(ox, oy);

    const rootScale = 0.45 + 0.55 * smoothstep(0, 0.7, growth);
    [
      { cx: -12, cy: 3, ex: -32, ey: 10, w: 5.2 },
      { cx: -5, cy: 5, ex: -16, ey: 14, w: 4.2 },
      { cx: 7, cy: 4, ex: 22, ey: 12, w: 4.6 },
      { cx: 14, cy: 1, ex: 32, ey: 6, w: 3.4 },
    ].forEach((rt) => {
      ctx.strokeStyle = rgba(colors.trunkMid, 0.96);
      ctx.lineWidth = rt.w * s * rootScale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, -4 * s * rootScale);
      ctx.quadraticCurveTo(rt.cx * s * rootScale, rt.cy * s * rootScale, rt.ex * s * rootScale, rt.ey * s * rootScale);
      ctx.stroke();
    });

    for (const b of this.branches) {
      const prog = smoothstep(b.birthG, b.fullG, growth);
      if (prog <= 0.01) continue;

      const thicknessScale = b.depth === 0 ? 0.36 + 0.64 * smoothstep(0, 0.85, growth) : 0.42 + 0.58 * prog;
      const steps = b.depth === 0 ? 22 : 12;
      const maxT = b.depth === 0 ? Math.max(0.24, prog) : prog;

      const pts: Array<{ x: number; y: number; w: number }> = [];
      for (let k = 0; k <= steps; k += 1) {
        const t = (k / steps) * maxT;
        const u = 1 - t;
        const x0 = u * u * u * b.p0.x + 3 * u * u * t * b.p1.x + 3 * u * t * t * b.p2.x + t * t * t * b.p3.x;
        const y0 = u * u * u * b.p0.y + 3 * u * u * t * b.p1.y + 3 * u * t * t * b.p2.y + t * t * t * b.p3.y;
        const hf = clamp(-y0 / 260, 0, 1.2);
        const dx = (breeze * hf * (0.55 + b.swayFactor * 0.5) + tremor * hf * 0.85) * s;
        const dy = droop * hf * (b.depth === 0 ? 8 : 22) * s;
        pts.push({ x: x0 * s + dx, y: y0 * s + dy, w: lerp(b.w0, b.w1, t) * s * thicknessScale });
      }

      const leftEdge: Pt[] = [];
      const rightEdge: Pt[] = [];
      for (let k = 0; k < pts.length; k += 1) {
        const p = pts[k];
        const prev = pts[Math.max(0, k - 1)];
        const next = pts[Math.min(pts.length - 1, k + 1)];
        const ang = Math.atan2(next.y - prev.y, next.x - prev.x);
        const nx = -Math.sin(ang);
        const ny = Math.cos(ang);
        const halfW = Math.max(0.55, p.w * 0.5);
        leftEdge.push({ x: p.x + nx * halfW, y: p.y + ny * halfW });
        rightEdge.push({ x: p.x - nx * halfW, y: p.y - ny * halfW });
      }

      ctx.beginPath();
      ctx.moveTo(leftEdge[0].x, leftEdge[0].y);
      for (let k = 1; k < leftEdge.length; k += 1) ctx.lineTo(leftEdge[k].x, leftEdge[k].y);
      for (let k = rightEdge.length - 1; k >= 0; k -= 1) ctx.lineTo(rightEdge[k].x, rightEdge[k].y);
      ctx.closePath();

      const barkGrad = ctx.createLinearGradient(pts[0].x - 14 * s, pts[0].y, pts[0].x + 14 * s, pts[0].y);
      barkGrad.addColorStop(0, rgba(colors.trunkLight, 0.99));
      barkGrad.addColorStop(0.55, rgba(colors.trunkMid, 0.99));
      barkGrad.addColorStop(1, rgba(colors.trunkDark, 0.99));
      ctx.fillStyle = barkGrad;
      ctx.fill();

      if (b.depth <= 1) {
        ctx.strokeStyle = "rgba(54, 38, 26, 0.48)";
        ctx.lineWidth = (b.depth === 0 ? 1.15 : 0.8) * s;
        ctx.stroke();
      }

      if (b.depth === 0 && pts.length > 10) {
        ctx.save();
        ctx.strokeStyle = "rgba(66, 46, 30, 0.28)";
        ctx.lineWidth = 0.9 * s;
        ctx.lineCap = "round";
        for (let g = 2; g < pts.length - 3; g += 4) {
          const pA = pts[g];
          const pB = pts[g + 2];
          const off = (g % 8 === 2 ? -0.22 : 0.2) * pA.w;
          ctx.beginPath();
          ctx.moveTo(pA.x + off, pA.y);
          ctx.lineTo(pB.x + off * 0.85, pB.y);
          ctx.stroke();
        }

        if (growth >= 0.22) {
          const hProg = smoothstep(0.22, 0.45, growth);
          const hPt = pts[Math.min(pts.length - 1, Math.floor(pts.length * 0.44))];
          this.worldHollow = { x: ox + hPt.x, y: oy + hPt.y };
          const rx = 4.6 * s * hProg;
          const ry = 6.6 * s * hProg;
          ctx.fillStyle = rgba(colors.trunkLight, 0.9);
          ctx.beginPath();
          ctx.ellipse(hPt.x, hPt.y, rx + 1.4 * s, ry + 1.4 * s, 0.08, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#332319";
          ctx.beginPath();
          ctx.ellipse(hPt.x, hPt.y, rx, ry, 0.08, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawTwigNest(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    s: number,
    growth: number,
    breeze: number,
    tremor: number,
    droop: number,
  ): void {
    const p = smoothstep(0.4, 0.6, growth);
    if (p <= 0.02) return;
    const hf = clamp(-this.nestPos.y / 260, 0.2, 1.1);
    const nx = ox + this.nestPos.x * s + (breeze * hf * 0.9 + tremor * hf * 0.85) * s;
    const ny = oy + this.nestPos.y * s + droop * hf * 18 * s;

    ctx.save();
    ctx.translate(nx, ny);
    ctx.scale(p, p);
    ctx.fillStyle = "#8b6a46";
    ctx.beginPath();
    ctx.ellipse(0, 0, 15 * s, 7.5 * s, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#5c4329";
    ctx.lineWidth = 1.0 * s;
    ctx.stroke();
    ctx.fillStyle = "#62482c";
    ctx.beginPath();
    ctx.ellipse(0, 0, 13 * s, 3.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawLeafLayer(
    ctx: CanvasRenderingContext2D,
    list: Leaf[],
    ox: number,
    oy: number,
    s: number,
    growth: number,
    colors: PaletteSet,
    breeze: number,
    tremor: number,
    droop: number,
    isBack: boolean,
  ): void {
    ctx.save();
    ctx.translate(ox, oy);

    for (const leaf of list) {
      if (this.detachedIds.has(leaf.id)) continue;
      const emerge = smoothstep(leaf.birthG, leaf.birthG + 0.14, growth);
      if (emerge <= 0.01) continue;

      let alpha = emerge * (isBack ? 0.78 : 0.95);
      if (leaf.isSprout && growth > 0.36) alpha *= 1 - smoothstep(0.36, 0.68, growth) * 0.72;
      if (alpha <= 0.02) continue;

      const hf = clamp(-leaf.y / 250, 0.15, 1.2);
      const flutter = Math.sin(this.time * (2.0 + this.energy * 6.5) + leaf.swayPhase) * (0.07 + this.energy * 0.17);
      const lx = leaf.x * s + (breeze * hf * 1.08 + tremor * hf * 1.05) * s;
      const ly = leaf.y * s + droop * hf * 25 * s;

      const leafScale = (0.35 + 0.65 * emerge) * (1 - droop * 0.14);
      const len = leaf.len * s * leafScale;
      const wid = leaf.wid * s * leafScale;

      let baseCol: RGB;
      let tipCol: RGB;
      if (isBack) {
        baseCol = lerpColor(colors.deepShadow, colors.dark, leaf.shade);
        tipCol = lerpColor(colors.dark, colors.mid, leaf.shade);
      } else {
        baseCol = leaf.shade > 0.56
          ? lerpColor(colors.mid, colors.light, (leaf.shade - 0.56) / 0.44)
          : lerpColor(colors.dark, colors.mid, leaf.shade / 0.56);
        tipCol = leaf.shade > 0.52
          ? lerpColor(colors.light, colors.sunlit, (leaf.shade - 0.52) / 0.48)
          : lerpColor(colors.mid, colors.light, leaf.shade / 0.52);
      }

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(leaf.angle + flutter + droop * (leaf.x < 0 ? -0.35 : 0.35));

      const grad = ctx.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, rgba(baseCol, alpha));
      grad.addColorStop(1, rgba(tipCol, alpha));

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.28, -wid * 0.88, len * 0.72, -wid * 0.62, len, 0);
      ctx.bezierCurveTo(len * 0.72, wid * 0.62, len * 0.28, wid * 0.88, 0, 0);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      if (!isBack) {
        ctx.strokeStyle = rgba(colors.ink, 0.46 * alpha);
        ctx.lineWidth = 0.75 * s;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(len * 0.08, 0);
        ctx.lineTo(len * 0.85, 0);
        if (len > 13 * s) {
          ctx.moveTo(len * 0.34, 0);
          ctx.lineTo(len * 0.54, -wid * 0.34);
          ctx.moveTo(len * 0.34, 0);
          ctx.lineTo(len * 0.54, wid * 0.34);
        }
        ctx.strokeStyle = rgba(colors.sunlit, 0.42 * alpha);
        ctx.lineWidth = 0.55 * s;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawBlossomsAndBerries(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    s: number,
    growth: number,
    breeze: number,
    tremor: number,
  ): void {
    const healthyAlpha = clamp(1 - this.witherMix * 2.5 - this.yellowMix * 0.45, 0, 1);
    if (healthyAlpha <= 0.05) return;

    ctx.save();
    ctx.translate(ox, oy);

    for (const br of this.berries) {
      const p = smoothstep(br.birthG, br.birthG + 0.14, growth);
      if (p <= 0.02) continue;
      const hf = clamp(-br.y / 250, 0.3, 1.2);
      ctx.fillStyle = `rgba(214, 96, 82, ${(0.88 * healthyAlpha * p).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(br.x * s + (breeze * hf + tremor * hf) * s, br.y * s, br.r * s * p, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const bl of this.blossoms) {
      const p = smoothstep(bl.birthG, Math.min(1, bl.birthG + 0.14), growth);
      if (p <= 0.02) continue;
      const hf = clamp(-bl.y / 250, 0.3, 1.2);
      const bx = bl.x * s + (breeze * hf + tremor * hf) * s;
      const by = bl.y * s;
      const r = bl.r * s * p;

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.sin(this.time * 1.3 + bl.phase) * 0.14);
      const petalCol = bl.blush ? "255, 238, 240" : "255, 252, 244";
      for (let k = 0; k < 5; k += 1) {
        const ang = (k / 5) * Math.PI * 2;
        ctx.fillStyle = `rgba(${petalCol}, ${(0.92 * healthyAlpha * p).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(Math.cos(ang) * r * 0.72, Math.sin(ang) * r * 0.72, r * 0.64, r * 0.44, ang, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(238, 194, 78, ${(0.95 * healthyAlpha * p).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // 18 Living Woodland Animals
  private updateAndDrawFawn(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isQuiet: boolean, isWarn: boolean, isScared: boolean): void {
    const f = this.animals.fawn;
    if (dt > 0) {
      if (isScared) {
        f.isGrazing = false;
        f.flee = lerp(f.flee, 1, clamp(dt * 1.8, 0, 1));
        f.dir = f.nx < 0.5 ? -1 : 1;
        f.nx += f.dir * 0.24 * dt;
        f.stride += dt * 16;
      } else {
        if (f.nx < 0.05 || f.nx > 0.95) {
          f.nx = f.nx < 0.5 ? 0.08 : 0.92;
          f.dir = f.nx < 0.5 ? 1 : -1;
        }
        f.flee = lerp(f.flee, 0, clamp(dt * 2.5, 0, 1));
        if (isQuiet) {
          f.grazeTimer -= dt;
          if (f.grazeTimer <= 0) {
            f.isGrazing = !f.isGrazing;
            f.grazeTimer = f.isGrazing ? 3.2 + Math.random() * 2.5 : 4.5 + Math.random() * 4.0;
          }
          if (!f.isGrazing) {
            f.nx += f.dir * f.speed * dt;
            f.stride += dt * 6.5;
            if (f.nx > f.maxX) f.dir = -1;
            if (f.nx < f.minX) f.dir = 1;
          }
        } else if (isWarn) {
          f.isGrazing = false;
        }
      }
    }

    const alpha = clamp(1 - f.flee * 1.1, 0, 1);
    if (alpha <= 0.02) return;

    const x = f.nx * w;
    const y = f.ny * h;
    const walkSwing = isWarn || f.isGrazing ? 0 : Math.sin(f.stride) * 0.42;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(f.dir, 1);

    ctx.fillStyle = "rgba(42, 68, 42, 0.20)";
    ctx.beginPath();
    ctx.ellipse(0, 2 * s, 18 * s, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawLeg = (lx: number, ang: number, dark: boolean) => {
      ctx.save();
      ctx.translate(lx, -12 * s);
      ctx.rotate(ang);
      ctx.strokeStyle = dark ? "#9a6842" : "#bc8456";
      ctx.lineWidth = 2.6 * s;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 14 * s);
      ctx.stroke();
      ctx.fillStyle = "#4c3424";
      ctx.beginPath();
      ctx.arc(0, 14 * s, 1.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawLeg(-9 * s, -walkSwing, true);
    drawLeg(8 * s, walkSwing, true);
    drawLeg(-6 * s, walkSwing, false);
    drawLeg(11 * s, -walkSwing, false);

    ctx.fillStyle = "#f8f2e4";
    ctx.beginPath();
    ctx.ellipse(-15 * s, -16 * s, 3.8 * s, 2.2 * s, -0.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#c98e5b";
    ctx.strokeStyle = "rgba(84, 52, 28, 0.5)";
    ctx.lineWidth = 0.9 * s;
    ctx.beginPath();
    ctx.ellipse(1 * s, -15 * s, 15.5 * s, 8.2 * s, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f5ead6";
    ctx.beginPath();
    ctx.ellipse(1 * s, -10.5 * s, 11 * s, 3.6 * s, 0, 0, Math.PI);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 248, 234, 0.88)";
    [[-5, -18], [-1, -19.5], [4, -18.2], [-3, -15.5], [2, -15.8], [7, -16.5]].forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.arc(dx * s, dy * s, 1.35 * s, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.save();
    ctx.translate(12 * s, -18 * s);
    ctx.rotate(f.isGrazing ? 0.95 : isWarn ? -0.18 : 0.05);
    ctx.strokeStyle = "#c98e5b";
    ctx.lineWidth = 5.4 * s;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(5 * s, -13 * s);
    ctx.stroke();

    ctx.fillStyle = "#cf9562";
    ctx.beginPath();
    ctx.ellipse(8.5 * s, -15.5 * s, 6.2 * s, 4.4 * s, 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#c48652";
    ctx.beginPath();
    ctx.ellipse(4 * s, -20.5 * s, 2.2 * s, 5.2 * s, -0.35, 0, Math.PI * 2);
    ctx.ellipse(6.5 * s, -20.2 * s, 2.0 * s, 4.6 * s, 0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#251912";
    ctx.beginPath();
    ctx.arc(9.8 * s, -16.2 * s, 1.2 * s, 0, Math.PI * 2);
    ctx.arc(14.5 * s, -14.8 * s, 1.15 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  private updateAndDrawLambs(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isQuiet: boolean, isWarn: boolean, isScared: boolean): void {
    this.animals.lambs.forEach((lm) => {
      if (dt > 0) {
        if (isScared) {
          lm.isGrazing = false;
          lm.flee = lerp(lm.flee, 1, clamp(dt * 1.7, 0, 1));
          lm.dir = lm.nx < 0.5 ? -1 : 1;
          lm.nx += lm.dir * 0.18 * dt;
          lm.stride += dt * 13;
        } else {
          if (lm.nx < 0.03 || lm.nx > 0.97) lm.nx = lm.homeX;
          lm.flee = lerp(lm.flee, 0, clamp(dt * 2.5, 0, 1));
          if (isQuiet) {
            lm.grazeTimer -= dt;
            if (lm.grazeTimer <= 0) {
              lm.isGrazing = !lm.isGrazing;
              lm.grazeTimer = lm.isGrazing ? 3.5 + Math.random() * 3 : 4 + Math.random() * 4;
            }
            if (!lm.isGrazing) {
              lm.nx += lm.dir * lm.speed * dt;
              lm.stride += dt * 5.8;
              if (lm.nx > lm.maxX) lm.dir = -1;
              if (lm.nx < lm.minX) lm.dir = 1;
            }
          } else if (isWarn) {
            lm.isGrazing = false;
          }
        }
      }

      const alpha = clamp(1 - lm.flee * 1.1, 0, 1);
      if (alpha <= 0.02) return;

      const x = lm.nx * w;
      const y = lm.ny * h;
      const swing = isWarn || lm.isGrazing ? 0 : Math.sin(lm.stride) * 0.35;
      const bounce = isWarn || lm.isGrazing ? 0 : Math.abs(Math.sin(lm.stride)) * 1.6 * s;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.scale(lm.dir, 1);

      ctx.fillStyle = "rgba(42, 68, 42, 0.18)";
      ctx.beginPath();
      ctx.ellipse(0, 2 * s, 14 * s, 3.6 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      [[-7, swing], [-4, -swing], [4, -swing], [7, swing]].forEach(([lx, a]) => {
        ctx.save();
        ctx.translate(lx * s, -7 * s);
        ctx.rotate(a);
        ctx.strokeStyle = "#5c4b40";
        ctx.lineWidth = 2.4 * s;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 8.5 * s);
        ctx.stroke();
        ctx.restore();
      });

      ctx.fillStyle = "#fcf9f0";
      ctx.beginPath();
      ctx.arc(-7 * s, -12 * s - bounce, 7.2 * s, 0, Math.PI * 2);
      ctx.arc(0, -14.5 * s - bounce, 8.2 * s, 0, Math.PI * 2);
      ctx.arc(7 * s, -12 * s - bounce, 7.2 * s, 0, Math.PI * 2);
      ctx.arc(-2 * s, -9.5 * s - bounce, 7.2 * s, 0, Math.PI * 2);
      ctx.arc(4 * s, -9.5 * s - bounce, 6.8 * s, 0, Math.PI * 2);
      ctx.fill();

      const hy = (lm.isGrazing ? -6.5 : -13.5) * s - bounce;
      const hx = 12 * s;
      ctx.fillStyle = "#6c584c";
      ctx.beginPath();
      ctx.ellipse(hx, hy, 5.2 * s, 4.2 * s, lm.isGrazing ? 0.55 : 0.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fcf9f0";
      ctx.beginPath();
      ctx.arc(hx - 2 * s, hy - 3.6 * s, 3.2 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#5c4a3f";
      ctx.beginPath();
      ctx.ellipse(hx - 3.6 * s, hy - 1.2 * s, 3.2 * s, 1.7 * s, isWarn ? -0.5 : 0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(hx + 1.5 * s, hy - 0.8 * s, 1.15 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1d1612";
      ctx.beginPath();
      ctx.arc(hx + 1.8 * s, hy - 0.8 * s, 0.65 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private updateAndDrawFox(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isQuiet: boolean, isScared: boolean): void {
    const fx = this.animals.fox;
    if (dt > 0) {
      if (isScared) {
        fx.flee = lerp(fx.flee, 1, clamp(dt * 2, 0, 1));
        fx.dir = fx.nx < 0.5 ? -1 : 1;
        fx.nx += fx.dir * 0.28 * dt;
        fx.stride += dt * 18;
      } else {
        if (fx.nx < 0.04 || fx.nx > 0.96) fx.nx = fx.homeX;
        fx.flee = lerp(fx.flee, 0, clamp(dt * 2.6, 0, 1));
        if (isQuiet) {
          if (fx.pauseTimer > 0) {
            fx.pauseTimer -= dt;
          } else {
            fx.nx += fx.dir * fx.speed * dt;
            fx.stride += dt * 10.5;
            if (Math.random() < dt * 0.28) fx.pauseTimer = 1.6 + Math.random() * 2.4;
            if (fx.nx > fx.maxX) fx.dir = -1;
            if (fx.nx < fx.minX) fx.dir = 1;
          }
        }
      }
    }

    const alpha = clamp(1 - fx.flee * 1.1, 0, 1);
    if (alpha <= 0.02) return;

    const x = fx.nx * w;
    const y = fx.ny * h;
    const running = (isQuiet && fx.pauseTimer <= 0) || isScared;
    const swing = running ? Math.sin(fx.stride) * 0.58 : 0;
    const boundY = running ? Math.abs(Math.sin(fx.stride)) * 4.5 * s : 0;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(fx.dir, 1);

    ctx.fillStyle = "rgba(42, 68, 42, 0.20)";
    ctx.beginPath();
    ctx.ellipse(0, 2 * s, 16 * s, 3.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(-12 * s, -10 * s - boundY);
    ctx.rotate(Math.sin(this.time * (running ? 11 : 3.2)) * 0.16 - 0.12);
    ctx.fillStyle = "#d96e34";
    ctx.beginPath();
    ctx.ellipse(-9 * s, 0, 11.5 * s, 4.6 * s, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff9f0";
    ctx.beginPath();
    ctx.ellipse(-17.5 * s, -1.6 * s, 4.5 * s, 3.2 * s, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    [[-7, swing], [7, -swing], [-4, -swing], [9, swing]].forEach(([lx, a]) => {
      ctx.save();
      ctx.translate(lx * s, -8 * s - boundY);
      ctx.rotate(a);
      ctx.strokeStyle = "#3c2a22";
      ctx.lineWidth = 2.2 * s;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 9.5 * s);
      ctx.stroke();
      ctx.restore();
    });

    ctx.fillStyle = "#dd7438";
    ctx.strokeStyle = "rgba(92, 46, 20, 0.45)";
    ctx.lineWidth = 0.85 * s;
    ctx.beginPath();
    ctx.ellipse(0, -10.5 * s - boundY, 13 * s, 6.0 * s, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fff6e8";
    ctx.beginPath();
    ctx.ellipse(9.5 * s, -10.2 * s - boundY, 4.5 * s, 4.2 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();

    const hx = 12 * s;
    const hy = -15.5 * s - boundY;
    ctx.fillStyle = "#e0783c";
    ctx.beginPath();
    ctx.ellipse(hx, hy, 6.2 * s, 4.6 * s, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fff7eb";
    ctx.beginPath();
    ctx.moveTo(hx + 1 * s, hy + 1 * s);
    ctx.lineTo(hx + 8.5 * s, hy + 1.2 * s);
    ctx.lineTo(hx + 2 * s, hy + 4.0 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#d86d32";
    ctx.beginPath();
    ctx.moveTo(hx - 4 * s, hy - 3 * s);
    ctx.lineTo(hx - 5.5 * s, hy - 10 * s);
    ctx.lineTo(hx - 0.5 * s, hy - 4.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(hx - 0.5 * s, hy - 3.5 * s);
    ctx.lineTo(hx + 1.5 * s, hy - 10.2 * s);
    ctx.lineTo(hx + 3.5 * s, hy - 3.8 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#231812";
    ctx.beginPath();
    ctx.arc(hx + 2.4 * s, hy - 0.8 * s, 1.15 * s, 0, Math.PI * 2);
    ctx.arc(hx + 8.4 * s, hy + 0.8 * s, 1.1 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private updateAndDrawBunnies(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isQuiet: boolean, isWarn: boolean, isScared: boolean): void {
    this.animals.bunnies.forEach((b) => {
      if (dt > 0) {
        if (isScared) {
          b.flee = lerp(b.flee, 1, clamp(dt * 2.1, 0, 1));
          b.dir = b.nx < 0.5 ? -1 : 1;
          b.nx += b.dir * 0.25 * dt;
          b.hopPhase += dt * 15;
        } else {
          if (b.nx < 0.04 || b.nx > 0.96) b.nx = b.homeX;
          b.flee = lerp(b.flee, 0, clamp(dt * 2.5, 0, 1));
          if (isQuiet) {
            if (b.pauseTimer > 0) {
              b.pauseTimer -= dt;
              b.hopPhase = lerp(b.hopPhase, Math.round(b.hopPhase / Math.PI) * Math.PI, clamp(dt * 8, 0, 1));
            } else {
              const prevSin = Math.sin(b.hopPhase);
              b.hopPhase += dt * 7.8;
              b.nx += b.dir * b.speed * dt;
              if (prevSin > 0 && Math.sin(b.hopPhase) <= 0) {
                this.spawnDust(b.nx * w, b.ny * h);
                if (Math.random() < 0.35) b.pauseTimer = 1.4 + Math.random() * 2.6;
              }
              if (b.nx > b.maxX) b.dir = -1;
              if (b.nx < b.minX) b.dir = 1;
            }
          }
        }
      }

      const alpha = clamp(1 - b.flee * 1.1, 0, 1);
      if (alpha <= 0.02) return;

      const x = b.nx * w;
      const y = b.ny * h;
      const hopping = (isQuiet && b.pauseTimer <= 0) || isScared;
      const jumpY = hopping ? Math.abs(Math.sin(b.hopPhase)) * 11.5 * s : 0;
      const bodyCol = b.variant === "white" ? "#faf6ec" : b.variant === "fawn" ? "#dfc19c" : "#f4eee2";

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.scale(b.dir, 1);

      const shScale = clamp(1 - jumpY / (28 * s), 0.55, 1);
      ctx.fillStyle = "rgba(42, 68, 42, 0.20)";
      ctx.beginPath();
      ctx.ellipse(0, 2 * s, 11 * s * shScale, 3.0 * s * shScale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, -jumpY);
      ctx.rotate(hopping ? -Math.cos(b.hopPhase) * 0.16 : 0);

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-10 * s, -4 * s, 3.8 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = bodyCol;
      ctx.strokeStyle = "rgba(104, 88, 72, 0.45)";
      ctx.lineWidth = 0.85 * s;
      ctx.beginPath();
      ctx.ellipse(-1 * s, -4.5 * s, 9.6 * s, 6.8 * s, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (b.variant === "spotted") {
        ctx.fillStyle = "rgba(156, 122, 92, 0.55)";
        ctx.beginPath();
        ctx.ellipse(-3 * s, -6.5 * s, 4.2 * s, 2.8 * s, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }

      const hx = 6.8 * s;
      const hy = -9.8 * s - (isWarn ? 2.4 * s : 0);
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(hx, hy, 5.8 * s, 5.0 * s, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const earBase = isWarn ? -0.1 : -0.58;
      [
        { ang: earBase - 0.18, dx: -1.6 * s },
        { ang: earBase + 0.14, dx: 0.6 * s },
      ].forEach((er) => {
        ctx.save();
        ctx.translate(hx + er.dx, hy - 3.8 * s);
        ctx.rotate(er.ang);
        ctx.fillStyle = bodyCol;
        ctx.beginPath();
        ctx.ellipse(0, -5.2 * s, 2.1 * s, 5.8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(232, 174, 174, 0.68)";
        ctx.beginPath();
        ctx.ellipse(0, -5.0 * s, 1.0 * s, 3.8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      ctx.fillStyle = "#332820";
      ctx.beginPath();
      ctx.arc(hx + 2.2 * s, hy - 0.6 * s, 1.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(hx + 2.6 * s, hy - 1.0 * s, 0.4 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#df9a9a";
      ctx.beginPath();
      ctx.arc(hx + 5.6 * s, hy + 0.5 * s, 0.95 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private updateAndDrawChicksParade(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isQuiet: boolean, isScared: boolean): void {
    const ch = this.animals.chicks;
    if (dt > 0) {
      if (isScared) {
        ch.flee = lerp(ch.flee, 1, clamp(dt * 2, 0, 1));
        ch.dir = ch.nx < 0.5 ? -1 : 1;
        ch.nx += ch.dir * 0.2 * dt;
        ch.waddlePhase += dt * 18;
      } else {
        if (ch.nx < 0.04 || ch.nx > 0.96) ch.nx = ch.homeX;
        ch.flee = lerp(ch.flee, 0, clamp(dt * 2.5, 0, 1));
        if (isQuiet) {
          if (ch.pauseTimer > 0) {
            ch.pauseTimer -= dt;
          } else {
            ch.nx += ch.dir * ch.speed * dt;
            ch.waddlePhase += dt * 11;
            if (Math.random() < dt * 0.22) ch.pauseTimer = 1.2 + Math.random() * 1.8;
            if (ch.nx > ch.maxX) ch.dir = -1;
            if (ch.nx < ch.minX) ch.dir = 1;
          }
        }
      }
    }

    const alpha = clamp(1 - ch.flee * 1.1, 0, 1);
    if (alpha <= 0.02) return;

    for (let i = 0; i < 3; i += 1) {
      const offsetPx = -ch.dir * i * 16.5 * s;
      const cx = ch.nx * w + offsetPx;
      const cy = ch.ny * h + (i === 1 ? 2.5 * s : i === 2 ? -1.5 * s : 0);
      const waddle = isQuiet && ch.pauseTimer <= 0 ? Math.abs(Math.sin(ch.waddlePhase - i * 0.9)) * 2.4 * s : 0;
      const peck = isQuiet && ch.pauseTimer > 0 && Math.sin(this.time * 7 + i) > 0.3 ? 0.45 : 0;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy - waddle);
      ctx.scale(ch.dir, 1);
      ctx.rotate(peck);

      ctx.fillStyle = "rgba(42, 68, 42, 0.16)";
      ctx.beginPath();
      ctx.ellipse(0, 2 * s + waddle, 5.2 * s, 1.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#d8822e";
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath();
      ctx.moveTo(-1.2 * s, -1 * s);
      ctx.lineTo(-1.5 * s, 2 * s);
      ctx.moveTo(1.2 * s, -1 * s);
      ctx.lineTo(1.5 * s, 2 * s);
      ctx.stroke();

      const r = (i === 0 ? 5.2 : 4.5) * s;
      ctx.fillStyle = "#fae078";
      ctx.strokeStyle = "rgba(166, 128, 36, 0.48)";
      ctx.lineWidth = 0.75 * s;
      ctx.beginPath();
      ctx.arc(0, -r * 0.9, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f2cc52";
      ctx.beginPath();
      ctx.ellipse(-1.2 * s, -r * 0.85, r * 0.52, r * 0.34, -0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e07a2c";
      ctx.beginPath();
      ctx.moveTo(r * 0.85, -r * 1.05);
      ctx.lineTo(r * 1.45, -r * 0.85);
      ctx.lineTo(r * 0.85, -r * 0.65);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#241c14";
      ctx.beginPath();
      ctx.arc(r * 0.42, -r * 1.15, 0.9 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private updateAndDrawHedgehogs(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isQuiet: boolean, isWarn: boolean, isScared: boolean): void {
    this.animals.hedgehogs.forEach((hg) => {
      const shouldCurl = isWarn || isScared;
      if (dt > 0) {
        hg.curlMix = lerp(hg.curlMix, shouldCurl ? 1 : 0, clamp(dt * 5, 0, 1));
        if (isQuiet) {
          hg.nx += hg.dir * hg.speed * dt;
          hg.legPhase += dt * 11;
          if (hg.nx > hg.maxX) hg.dir = -1;
          if (hg.nx < hg.minX) hg.dir = 1;
        }
      }

      const x = hg.nx * w;
      const y = hg.ny * h;
      const waddle = isQuiet ? Math.sin(hg.legPhase) * 0.06 : 0;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(hg.dir, 1);
      ctx.rotate(waddle);

      ctx.fillStyle = "rgba(42, 68, 42, 0.20)";
      ctx.beginPath();
      ctx.ellipse(0, 2 * s, 10 * s, 2.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      if (hg.curlMix < 0.7) {
        ctx.fillStyle = "#6c5646";
        const step = Math.sin(hg.legPhase) * 1.8 * s;
        ctx.beginPath();
        ctx.arc(-4.5 * s + step, 0.5 * s, 1.5 * s, 0, Math.PI * 2);
        ctx.arc(3.5 * s - step, 0.5 * s, 1.5 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      const faceOut = 1 - hg.curlMix;
      if (faceOut > 0.08) {
        ctx.fillStyle = "#ebdcc4";
        ctx.beginPath();
        ctx.ellipse(5.5 * s * faceOut, -3.5 * s, 6.2 * s * faceOut, 4.2 * s, 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#241a14";
        ctx.beginPath();
        ctx.arc(10.8 * s * faceOut, -3.4 * s, 1.2 * s, 0, Math.PI * 2);
        ctx.arc(6.8 * s * faceOut, -4.8 * s, 1.0 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = "#7c5d45";
      ctx.strokeStyle = "#523b2a";
      ctx.lineWidth = 0.85 * s;
      ctx.beginPath();
      ctx.ellipse(-1.2 * s, -4.8 * s, (8.6 - hg.curlMix * 0.8) * s, (6.2 + hg.curlMix * 1.6) * s, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "#4e3828";
      ctx.lineWidth = 1.0 * s;
      for (let k = -4; k <= 3; k += 1) {
        const ang = Math.PI + ((k + 4.5) / 9) * Math.PI;
        const qx = -1.2 * s + Math.cos(ang) * 8.2 * s;
        const qy = -4.8 * s + Math.sin(ang) * 6.2 * s;
        ctx.beginPath();
        ctx.moveTo(qx, qy);
        ctx.lineTo(qx + Math.cos(ang) * 2.6 * s, qy + Math.sin(ang) * 2.6 * s);
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  private updateAndDrawHollowSquirrel(ctx: CanvasRenderingContext2D, dt: number, s: number, growth: number, isScared: boolean): void {
    const sq = this.animals.hollowSquirrel;
    if (dt > 0) sq.peek = lerp(sq.peek, isScared || growth < 0.24 ? 0 : 1, clamp(dt * 4.5, 0, 1));
    if (sq.peek <= 0.04 || !this.worldHollow) return;

    const bob = Math.sin(this.time * 2.5) * 0.8 * s;
    ctx.save();
    ctx.globalAlpha = sq.peek;
    ctx.translate(this.worldHollow.x, this.worldHollow.y + 1 * s);
    ctx.fillStyle = "#b96e3c";
    ctx.beginPath();
    ctx.arc(0, bob, 4.3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-2.8 * s, -4.2 * s + bob, 1.4 * s, 2.5 * s, -0.2, 0, Math.PI * 2);
    ctx.ellipse(2.8 * s, -4.2 * s + bob, 1.4 * s, 2.5 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#241812";
    ctx.beginPath();
    ctx.arc(-1.6 * s, -0.4 * s + bob, 1.0 * s, 0, Math.PI * 2);
    ctx.arc(1.6 * s, -0.4 * s + bob, 1.0 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d89b6b";
    ctx.beginPath();
    ctx.arc(-2.4 * s, 3.6 * s, 1.4 * s, 0, Math.PI * 2);
    ctx.arc(2.4 * s, 3.6 * s, 1.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private updateAndDrawGroundSquirrel(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isQuiet: boolean, isWarn: boolean, isScared: boolean): void {
    const gs = this.animals.groundSquirrel;
    if (dt > 0) {
      if (isScared) {
        gs.flee = lerp(gs.flee, 1, clamp(dt * 2.5, 0, 1));
        gs.nx += gs.dir * 0.22 * dt;
        gs.stride += dt * 16;
      } else {
        if (gs.nx < 0.08 || gs.nx > 0.92) gs.nx = gs.homeX;
        gs.flee = lerp(gs.flee, 0, clamp(dt * 2.6, 0, 1));
        if (isQuiet) {
          if (gs.pauseTimer > 0) {
            gs.pauseTimer -= dt;
          } else {
            gs.nx += gs.dir * gs.speed * dt;
            gs.stride += dt * 11;
            if (Math.random() < dt * 0.45) gs.pauseTimer = 1.8 + Math.random() * 2.6;
            if (gs.nx > gs.maxX) gs.dir = -1;
            if (gs.nx < gs.minX) gs.dir = 1;
          }
        }
      }
    }

    const alpha = clamp(1 - gs.flee * 1.1, 0, 1);
    if (alpha <= 0.03) return;

    const x = gs.nx * w;
    const y = gs.ny * h;
    const running = isQuiet && gs.pauseTimer <= 0;
    const hop = running ? Math.abs(Math.sin(gs.stride)) * 4.5 * s : 0;
    const tailWag = Math.sin(this.time * (isWarn ? 12 : 4)) * 0.16;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y - hop);
    ctx.scale(-gs.dir, 1);

    ctx.save();
    ctx.translate(5 * s, -2 * s);
    ctx.rotate(tailWag);
    ctx.fillStyle = "#c4753f";
    ctx.beginPath();
    ctx.moveTo(0, 1 * s);
    ctx.bezierCurveTo(12 * s, 1 * s, 15 * s, -10 * s, 8 * s, -16 * s);
    ctx.bezierCurveTo(2 * s, -19 * s, -2 * s, -13 * s, 2 * s, -10 * s);
    ctx.bezierCurveTo(5 * s, -8 * s, 4 * s, -3 * s, -1 * s, -2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#bc6f3b";
    ctx.beginPath();
    ctx.ellipse(0, -4 * s, 5.2 * s, 6.8 * s, 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f4e3cb";
    ctx.beginPath();
    ctx.ellipse(-2.2 * s, -3 * s, 2.5 * s, 4.4 * s, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c4753f";
    ctx.beginPath();
    ctx.ellipse(-2.2 * s, -11 * s, 4.5 * s, 3.9 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-0.2 * s, -15 * s, 1.5 * s, 2.5 * s, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#241812";
    ctx.beginPath();
    ctx.arc(-3.8 * s, -11.4 * s, 1.0 * s, 0, Math.PI * 2);
    ctx.fill();

    if (!isWarn) {
      ctx.fillStyle = "#8b5e34";
      ctx.beginPath();
      ctx.ellipse(-6.8 * s, -6.2 * s, 2.1 * s, 2.4 * s, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private updateAndDrawSkyBird(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, mode: QuietMode): void {
    const sb = this.animals.skyBird;
    const scared = mode === "danger" || mode === "dying" || mode === "dead";
    if (dt > 0) {
      sb.flee = lerp(sb.flee, scared ? 1 : 0, clamp(dt * 2, 0, 1));
      sb.wingPhase += dt * (scared ? 24 : 11);
      sb.nx += sb.dir * (scared ? 0.18 : 0.042) * dt;
      if (sb.nx > 1.08) {
        sb.nx = 1.06;
        sb.dir = -1;
      } else if (sb.nx < -0.08) {
        sb.nx = -0.06;
        sb.dir = 1;
      }
    }
    const x = sb.nx * w;
    const y = (sb.ny + Math.sin(sb.nx * Math.PI * 3) * 0.045 - sb.flee * 0.16) * h;
    ctx.save();
    ctx.globalAlpha = clamp(1 - sb.flee * 0.9, 0, 1);
    this.drawSongbird(ctx, x, y, s * 0.85, sb.dir, "robin", true, sb.wingPhase, 0, false);
    ctx.restore();
  }

  private updateAndDrawBranchBirds(
    ctx: CanvasRenderingContext2D,
    dt: number,
    ox: number,
    oy: number,
    s: number,
    growth: number,
    isQuiet: boolean,
    isWarn: boolean,
    isScared: boolean,
    breeze: number,
    tremor: number,
    droop: number,
  ): void {
    const validPerches = this.perches.filter((p) => growth >= p.birthG);
    this.animals.birds.forEach((bird, idx) => {
      bird.hopBoost = Math.max(0, bird.hopBoost - dt * 3);
      if (growth < bird.minGrowth || validPerches.length === 0) {
        bird.state = "away";
        return;
      }
      if (isScared) {
        if (bird.state !== "away") {
          bird.state = "fleeing";
          bird.tx = idx === 0 ? -360 : 380;
          bird.ty = -360;
        }
      } else if (bird.state === "away" || bird.state === "fleeing") {
        const pIdx = idx % validPerches.length;
        bird.perchIdx = pIdx;
        bird.tx = validPerches[pIdx].x;
        bird.ty = validPerches[pIdx].y;
        bird.facing = validPerches[pIdx].facing;
        bird.state = "flyingIn";
        if (Math.hypot(bird.x, bird.y) < 120) {
          bird.x = idx === 0 ? -340 : 340;
          bird.y = -300;
        }
      }

      if (dt > 0) {
        if (bird.state === "flyingIn" || bird.state === "hopping" || bird.state === "fleeing") {
          bird.wingPhase += dt * (bird.state === "fleeing" ? 28 : 19);
          const speed = bird.state === "fleeing" ? 250 : bird.state === "hopping" ? 120 : 145;
          const dx = bird.tx - bird.x;
          const dy = bird.ty - bird.y;
          const dist = Math.hypot(dx, dy);
          bird.facing = dx >= 0 ? 1 : -1;

          if (dist < 4) {
            bird.x = bird.tx;
            bird.y = bird.ty;
            bird.state = bird.state === "fleeing" ? "away" : "perched";
            bird.hopTimer = 4.5 + Math.random() * 5.0;
          } else {
            bird.x += (dx / dist) * Math.min(dist, speed * dt);
            bird.y += (dy / dist) * Math.min(dist, speed * dt);
          }
        } else if (bird.state === "perched") {
          const p = validPerches[bird.perchIdx % validPerches.length];
          const hf = clamp(-p.y / 260, 0.2, 1.2);
          bird.x = p.x + breeze * hf * 0.9 + tremor * hf * 0.85;
          bird.y = p.y + droop * hf * 18;

          if (isQuiet) {
            bird.headTilt = Math.sin(this.time * 1.9 + idx * 2) * 0.14;
            bird.hopTimer -= dt;
            if (bird.hopTimer <= 0 && validPerches.length > 1) {
              const nextIdx = (bird.perchIdx + 1 + Math.floor(Math.random() * (validPerches.length - 1))) % validPerches.length;
              bird.perchIdx = nextIdx;
              bird.tx = validPerches[nextIdx].x;
              bird.ty = validPerches[nextIdx].y;
              bird.state = "hopping";
            }
            bird.singTimer -= dt;
            if (bird.singTimer <= 0) {
              bird.singTimer = 4.8 + Math.random() * 6.0;
              this.musicNotes.push({
                x: ox + bird.x * s + bird.facing * 10 * s,
                y: oy + (bird.y - 12) * s,
                vy: -22 - Math.random() * 10,
                vx: bird.facing * (8 + Math.random() * 8),
                symbol: Math.random() > 0.45 ? "♪" : "♫",
                life: 1,
              });
            }
          } else if (isWarn) {
            bird.headTilt = Math.sin(this.time * 9 + idx) * 0.26;
          }
        }
      }

      if (bird.state === "away") return;
      const wx = ox + bird.x * s;
      const wy = oy + bird.y * s - Math.sin(bird.hopBoost * Math.PI) * 8 * s;
      this.drawSongbird(ctx, wx, wy, s, bird.facing, bird.variant, bird.state !== "perched", bird.wingPhase, bird.headTilt, isWarn);
    });
  }

  private drawSongbird(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    facing: number,
    variant: "whiteeye" | "robin",
    isFlying: boolean,
    wingPhase: number,
    headTilt: number,
    isAlert: boolean,
  ): void {
    const isWhiteEye = variant === "whiteeye";
    const backCol = isWhiteEye ? "#52a475" : "#6c8aa6";
    const bellyCol = isWhiteEye ? "#fbf4da" : "#f2b890";
    const wingCol = isWhiteEye ? "#086f60" : "#4a6884";

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);

    if (!isFlying) {
      ctx.strokeStyle = "#6c5742";
      ctx.lineWidth = 1.0 * s;
      ctx.beginPath();
      ctx.moveTo(-1.5 * s, 1 * s);
      ctx.lineTo(-2.2 * s, 5.2 * s);
      ctx.moveTo(2 * s, 1 * s);
      ctx.lineTo(1.8 * s, 5.2 * s);
      ctx.stroke();
    }

    ctx.fillStyle = wingCol;
    ctx.beginPath();
    ctx.moveTo(-7 * s, -2 * s);
    ctx.lineTo(-16 * s, -5 * s + (isAlert ? -2 * s : 0));
    ctx.lineTo(-14.5 * s, -1.2 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = bellyCol;
    ctx.strokeStyle = "rgba(54, 62, 50, 0.45)";
    ctx.lineWidth = 0.85 * s;
    ctx.beginPath();
    ctx.ellipse(0, -3.6 * s, 8.8 * s, 6.2 * s, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = backCol;
    ctx.beginPath();
    ctx.ellipse(-0.8 * s, -5.6 * s, 8.0 * s, 4.2 * s, -0.22, Math.PI, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(-1 * s, -4.6 * s);
    ctx.rotate(isFlying ? Math.sin(wingPhase) * 0.95 - 0.35 : 0.14);
    ctx.fillStyle = wingCol;
    ctx.beginPath();
    ctx.ellipse(isFlying ? -2 * s : -1.5 * s, isFlying ? -4.5 * s : 0.5 * s, isFlying ? 8.5 * s : 6.2 * s, isFlying ? 3.2 * s : 2.8 * s, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(6.2 * s, -8.2 * s - (isAlert ? 1.5 * s : 0));
    ctx.rotate(headTilt);
    ctx.fillStyle = backCol;
    ctx.beginPath();
    ctx.arc(0, 0, 4.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = bellyCol;
    ctx.beginPath();
    ctx.ellipse(1.0 * s, 1.4 * s, 3.0 * s, 2.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    if (isWhiteEye) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(1.8 * s, -0.6 * s, 1.75 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#1f2620";
    ctx.beginPath();
    ctx.arc(1.9 * s, -0.6 * s, 1.05 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d49a48";
    ctx.beginPath();
    ctx.moveTo(4.2 * s, -0.8 * s);
    ctx.lineTo(8.2 * s, 0.3 * s);
    ctx.lineTo(4.1 * s, 1.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  private updateAndDrawButterflies(
    ctx: CanvasRenderingContext2D,
    dt: number,
    w: number,
    h: number,
    ox: number,
    oy: number,
    s: number,
    isWarn: boolean,
    isScared: boolean,
  ): void {
    const paletteMap = {
      blue: { main: "#8cc6e6", edge: "#4f8bb0" },
      cream: { main: "#f6e49e", edge: "#c9a648" },
      peach: { main: "#f4c4ba", edge: "#c98476" },
      lavender: { main: "#cbbce8", edge: "#8874b5" },
    };

    this.animals.butterflies.forEach((bf, i) => {
      if (dt > 0) {
        bf.phase += dt * bf.speed * (isWarn ? 1.8 : 1.0);
        bf.wingPhase += dt * (isScared ? 24 : isWarn ? 17 : 11.5);
        bf.scatter = lerp(bf.scatter, isScared ? 1 : 0, clamp(dt * 2.4, 0, 1));
      }
      const alpha = 1 - bf.scatter;
      if (alpha <= 0.04) return;

      const bx = bf.scope === "tree"
        ? ox + (bf.cx + Math.sin(bf.phase) * bf.rx + bf.scatter * (i % 2 === 0 ? -120 : 120)) * s
        : (bf.cnx + Math.sin(bf.phase) * bf.rnx) * w + bf.scatter * (i % 2 === 0 ? -140 : 140);
      const by = bf.scope === "tree"
        ? oy + (bf.cy + Math.sin(bf.phase * 2) * bf.ry * 0.55 - bf.scatter * 150) * s
        : (bf.cny + Math.sin(bf.phase * 2) * bf.rny) * h - bf.scatter * 160;

      const dir = Math.cos(bf.phase) >= 0 ? 1 : -1;
      const flap = Math.abs(Math.cos(bf.wingPhase));
      const pal = paletteMap[bf.color];

      ctx.save();
      ctx.globalAlpha = alpha * 0.92;
      ctx.translate(bx, by);
      ctx.rotate(dir * 0.24 + Math.sin(bf.phase * 2) * 0.18);

      const wScale = 0.22 + 0.78 * flap;
      [-1, 1].forEach((side) => {
        ctx.save();
        ctx.scale(side * wScale, 1);
        ctx.fillStyle = pal.main;
        ctx.strokeStyle = pal.edge;
        ctx.lineWidth = 0.7 * s;
        ctx.beginPath();
        ctx.ellipse(5.5 * s, -2.4 * s, 6.0 * s, 4.0 * s, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(4.2 * s, 2.7 * s, 4.3 * s, 3.0 * s, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });
      ctx.fillStyle = "#4a433d";
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.1 * s, 4.0 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private updateAndDrawDust(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.dustPuffs.length - 1; i >= 0; i -= 1) {
      const d = this.dustPuffs[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.r += dt * 4.5;
      d.life -= dt * 1.9;
      if (d.life <= 0) {
        this.dustPuffs.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `rgba(248, 246, 234, ${(d.life * 0.45).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private updateAndDrawFallingLeaves(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.fallingLeaves.length - 1; i >= 0; i -= 1) {
      const fl = this.fallingLeaves[i];
      fl.swayPhase += dt * 3.6;
      fl.vx += (Math.sin(fl.swayPhase) * 28 - fl.vx * 0.65) * dt;
      fl.vy = Math.min(fl.vy + 42 * dt, 108);
      fl.x += fl.vx * dt;
      fl.y += fl.vy * dt;
      fl.rot += fl.vrot * dt;
      if (fl.y >= fl.groundY) {
        fl.y = fl.groundY;
        fl.rot = (Math.random() - 0.5) * 0.5;
        if (this.settledLeaves.length < 130) this.settledLeaves.push(fl);
        this.fallingLeaves.splice(i, 1);
        continue;
      }
      const col = fl.withered
        ? lerpColor(PALETTE.withered.dark, PALETTE.withered.light, fl.shade)
        : lerpColor(PALETTE.paleYellow.dark, PALETTE.paleYellow.light, fl.shade);
      this.drawDetachedLeaf(ctx, fl.x, fl.y, fl.len, fl.wid, fl.rot, col, PALETTE.withered.ink, 0.92);
    }
  }

  private drawSettledLeaves(ctx: CanvasRenderingContext2D): void {
    for (const sl of this.settledLeaves) {
      const col = lerpColor(PALETTE.withered.dark, PALETTE.withered.light, sl.shade);
      this.drawDetachedLeaf(ctx, sl.x, sl.y, sl.len * 0.9, sl.wid * 0.72, sl.rot, col, PALETTE.withered.ink, 0.86);
    }
  }

  private drawDetachedLeaf(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    len: number,
    wid: number,
    rot: number,
    fillCol: RGB,
    inkCol: RGB,
    alpha: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-len * 0.5, 0);
    ctx.bezierCurveTo(-len * 0.18, -wid * 0.8, len * 0.24, -wid * 0.6, len * 0.5, 0);
    ctx.bezierCurveTo(len * 0.24, wid * 0.6, -len * 0.18, wid * 0.8, -len * 0.5, 0);
    ctx.closePath();
    ctx.fillStyle = rgba(fillCol, alpha);
    ctx.fill();
    ctx.strokeStyle = rgba(inkCol, 0.42 * alpha);
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }

  private updateAndDrawMusicNotes(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save();
    ctx.font = '13px "PingFang SC", "Microsoft YaHei", serif';
    for (let i = this.musicNotes.length - 1; i >= 0; i -= 1) {
      const n = this.musicNotes[i];
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      n.life -= dt * 0.48;
      if (n.life <= 0) {
        this.musicNotes.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `rgba(8, 111, 96, ${(n.life * 0.82).toFixed(3)})`;
      ctx.fillText(n.symbol, n.x, n.y);
    }
    ctx.restore();
  }

  private updateAndDrawClickPetals(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.clickPetals.length - 1; i >= 0; i -= 1) {
      const p = this.clickPetals[i];
      p.vy += 26 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.life -= dt * 0.85;
      if (p.life <= 0) {
        this.clickPetals.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = `rgba(255, 240, 232, ${(p.life * 0.92).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawAmbientMotes(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, mode: QuietMode): void {
    const activeFactor = mode === "quiet" ? 1 : mode === "paused" ? 0.35 : mode === "warn" ? 0.25 : 0;
    if (activeFactor <= 0.02) return;

    for (const p of this.pollen) {
      p.ny -= p.speedY * dt * (0.4 + activeFactor * 0.6);
      if (p.ny < 0.08) {
        p.ny = 0.84;
        p.nx = Math.random();
      }
      const px = p.nx * w + Math.sin(this.time * 0.8 + p.phase) * 14 * s;
      const py = p.ny * h;
      const twinkle = 0.5 + 0.5 * Math.sin(this.time * 2.2 + p.phase);
      ctx.fillStyle = `rgba(236, 200, 88, ${(p.alpha * twinkle * activeFactor).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, p.r * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = `rgba(255, 254, 248, ${(0.72 * activeFactor).toFixed(3)})`;
    ctx.lineWidth = 0.8;
    for (const d of this.dandelions) {
      d.nx += d.vx * dt;
      if (d.nx > 1.06) {
        d.nx = -0.05;
        d.ny = 0.48 + Math.random() * 0.36;
      }
      const dx = d.nx * w;
      const dy = d.ny * h + Math.sin(this.time * 1.6 + d.phase) * 10 * s;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx - 2 * s, dy + 6 * s);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 254, 248, ${(0.82 * activeFactor).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(dx, dy, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
