/**
 * 登录页左侧专用 — 全出血 60fps 活态玉露林间画布渲染器
 * 融合「安静树」手绘植物水彩质感与灵动物理步态，响应鼠标、点击彩蛋与账号/密码输入状态。
 */

export type LoginWoodlandMood = "idle" | "watching" | "privacy" | "peeking";

export interface LoginCanvasState {
  mood: LoginWoodlandMood;
  pointerNx: number;
  pointerNy: number;
  pointerActive: boolean;
  reducedMotion: boolean;
}

type RGB = [number, number, number];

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
  swayFactor: number;
}

interface Leaf {
  x: number;
  y: number;
  angle: number;
  len: number;
  wid: number;
  shade: number;
  swayPhase: number;
}

interface Blossom {
  x: number;
  y: number;
  r: number;
  phase: number;
  blush: boolean;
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

const COLORS = {
  sunlit: [168, 224, 152] as RGB,
  light: [108, 188, 128] as RGB,
  mid: [54, 148, 106] as RGB,
  dark: [16, 111, 92] as RGB,
  deepShadow: [14, 82, 68] as RGB,
  ink: [22, 54, 46] as RGB,
  trunkLight: [162, 128, 96] as RGB,
  trunkMid: [118, 88, 62] as RGB,
  trunkDark: [78, 56, 40] as RGB,
};

export class LoginWoodlandRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private vw = 720;
  private vh = 900;
  private time = 0;

  private clouds: Array<{ nx: number; ny: number; s: number; spd: number }> = [];
  private pollen: Array<{ nx: number; ny: number; r: number; speedY: number; phase: number; alpha: number }> = [];
  private dandelions: Array<{ nx: number; ny: number; vx: number; phase: number }> = [];
  private grassTufts: Array<{ nx: number; ny: number; h: number; blades: number; phase: number; shade: number }> = [];
  private wildflowers: Array<{ nx: number; ny: number; kind: number; size: number; phase: number }> = [];

  private branches: Branch[] = [];
  private backLeaves: Leaf[] = [];
  private frontLeaves: Leaf[] = [];
  private blossoms: Blossom[] = [];
  private perches: Array<{ x: number; y: number; facing: number }> = [];
  private worldHollow: Pt | null = null;

  private musicNotes: Array<{ x: number; y: number; vx: number; vy: number; symbol: string; life: number }> = [];
  private clickPetals: Array<{ x: number; y: number; vx: number; vy: number; r: number; rot: number; vrot: number; col: string; life: number }> = [];
  private dustPuffs: Array<{ x: number; y: number; r: number; vx: number; vy: number; life: number }> = [];
  private ripples: Array<{ x: number; y: number; r: number; maxR: number; life: number }> = [];
  private petPopups: Array<{ x: number; y: number; vy: number; text: string; col: string; life: number }> = [];
  private petCooldown: Record<string, number> = {};

  private animals = {
    fawn: {
      nx: 0.28,
      ny: 0.785,
      dir: 1,
      minX: 0.12,
      maxX: 0.84,
      speed: 0.036,
      stride: 0,
      grazeTimer: 2.8,
      isGrazing: false,
      sleepMix: 0,
    },
    fox: {
      nx: 0.72,
      ny: 0.815,
      dir: -1,
      minX: 0.16,
      maxX: 0.86,
      speed: 0.068,
      stride: 0,
      pauseTimer: 1.0,
      shyMix: 0,
      peekPhase: 0,
    },
    bunnies: [
      { variant: "white" as const, nx: 0.22, ny: 0.855, dir: 1, minX: 0.1, maxX: 0.86, speed: 0.062, hopPhase: 0.4, pauseTimer: 0.5 },
      { variant: "fawn" as const, nx: 0.62, ny: 0.885, dir: -1, minX: 0.14, maxX: 0.88, speed: 0.056, hopPhase: 2.1, pauseTimer: 1.4 },
    ],
    hedgehog: {
      nx: 0.44,
      ny: 0.905,
      dir: 1,
      minX: 0.18,
      maxX: 0.82,
      speed: 0.032,
      legPhase: 0,
      curlMix: 0,
    },
    chicks: {
      nx: 0.78,
      ny: 0.855,
      dir: -1,
      minX: 0.2,
      maxX: 0.88,
      speed: 0.04,
      waddlePhase: 0,
      pauseTimer: 0,
    },
    hollowSquirrel: { peek: 1 },
    groundSquirrel: {
      nx: 0.52,
      ny: 0.768,
      dir: 1,
      minX: 0.34,
      maxX: 0.7,
      speed: 0.062,
      stride: 0,
      pauseTimer: 1.8,
    },
    birds: [
      { variant: "whiteeye" as const, x: -72, y: -178, tx: -72, ty: -178, perchIdx: 0, state: "perched" as "perched" | "hopping", facing: 1, wingPhase: 0, hopTimer: 4.5, singTimer: 1.8, hopBoost: 0, headTilt: 0 },
      { variant: "robin" as const, x: 76, y: -192, tx: 76, ty: -192, perchIdx: 2, state: "perched" as "perched" | "hopping", facing: -1, wingPhase: 1.2, hopTimer: 6.2, singTimer: 3.6, hopBoost: 0, headTilt: 0 },
    ],
    butterflies: [
      { color: "cream" as const, phase: 0.5, speed: 0.65, cnx: 0.36, cny: 0.44, rnx: 0.14, rny: 0.06, wingPhase: 0 },
      { color: "blue" as const, phase: 2.8, speed: 0.54, cnx: 0.68, cny: 0.48, rnx: 0.13, rny: 0.055, wingPhase: 1.4 },
      { color: "peach" as const, phase: 4.1, speed: 0.48, cnx: 0.48, cny: 0.76, rnx: 0.18, rny: 0.04, wingPhase: 2.3 },
    ],
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas2D unavailable");
    this.ctx = ctx;

    this.initProps();
    this.buildTree();
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.vw = Math.max(320, rect.width || 720);
    this.vh = Math.max(420, rect.height || 900);
    this.canvas.width = Math.round(this.vw * dpr);
    this.canvas.height = Math.round(this.vh * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  triggerDelight(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const petalPalette = ["#FFF2EB", "#FFE4C8", "#B4E3C2", "#F7E28B", "#FFD5D8", "#52A475"];

    this.ripples.push({ x, y, r: 6, maxR: 62, life: 1 });
    this.petPopups.push({
      x,
      y: y - 10,
      vy: -26,
      text: Math.random() > 0.45 ? "✦" : "♥",
      col: Math.random() > 0.45 ? "#C9A834" : "#E07A5F",
      life: 1,
    });

    for (let i = 0; i < 18; i += 1) {
      const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.45;
      const spd = 34 + Math.random() * 58;
      this.clickPetals.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 32,
        r: 3.4 + Math.random() * 2.8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 5.2,
        col: petalPalette[i % petalPalette.length],
        life: 1,
      });
    }

    // Make bunnies hop joyfully and birds sing!
    this.animals.bunnies.forEach((b) => {
      b.pauseTimer = 0;
      b.hopPhase = 0.25;
      b.dir = x / Math.max(1, this.vw) >= b.nx ? 1 : -1;
    });
    this.animals.fox.pauseTimer = 0;
    this.animals.birds.forEach((bird) => {
      bird.hopBoost = 1;
      bird.singTimer = 0;
    });
  }

  private initProps(): void {
    const rand = mulberry32(5102);
    this.clouds = [
      { nx: 0.14, ny: 0.16, s: 1.0, spd: 0.006 },
      { nx: 0.68, ny: 0.12, s: 0.85, spd: 0.0046 },
      { nx: 0.88, ny: 0.24, s: 0.65, spd: 0.0068 },
    ];
    this.pollen = Array.from({ length: 30 }, () => ({
      nx: rand(),
      ny: 0.1 + rand() * 0.78,
      r: 1.4 + rand() * 2.1,
      speedY: 0.007 + rand() * 0.012,
      phase: rand() * Math.PI * 2,
      alpha: 0.25 + rand() * 0.5,
    }));
    this.dandelions = Array.from({ length: 8 }, () => ({
      nx: rand(),
      ny: 0.42 + rand() * 0.44,
      vx: 0.018 + rand() * 0.015,
      phase: rand() * Math.PI * 2,
    }));
    this.grassTufts = Array.from({ length: 48 }, () => ({
      nx: 0.03 + rand() * 0.94,
      ny: 0.74 + rand() * 0.24,
      h: 8 + rand() * 11,
      blades: 3 + Math.floor(rand() * 3),
      phase: rand() * Math.PI * 2,
      shade: rand(),
    }));
    this.wildflowers = Array.from({ length: 34 }, () => ({
      nx: 0.04 + rand() * 0.92,
      ny: 0.75 + rand() * 0.22,
      kind: Math.floor(rand() * 4),
      size: 3.1 + rand() * 2.4,
      phase: rand() * Math.PI * 2,
    }));
  }

  private buildTree(): void {
    const rand = mulberry32(7331);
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

    const trunkP0 = { x: 0, y: 4 };
    const trunkP1 = { x: 14, y: -44 };
    const trunkP2 = { x: -12, y: -108 };
    const trunkP3 = { x: 2, y: -162 };

    this.branches.push({
      depth: 0, p0: trunkP0, p1: trunkP1, p2: trunkP2, p3: trunkP3,
      w0: 23, w1: 8, swayFactor: 0.12,
    });

    const primarySpecs = [
      { t: 0.6, angle: -Math.PI * 0.84, len: 118, w0: 6.4, w1: 2.2 },
      { t: 0.66, angle: -Math.PI * 0.18, len: 112, w0: 6.0, w1: 2.1 },
      { t: 0.78, angle: -Math.PI * 0.68, len: 122, w0: 5.6, w1: 2.0 },
      { t: 0.82, angle: -Math.PI * 0.32, len: 118, w0: 5.4, w1: 1.9 },
      { t: 0.92, angle: -Math.PI * 0.56, len: 110, w0: 4.8, w1: 1.7 },
      { t: 0.97, angle: -Math.PI * 0.43, len: 106, w0: 4.6, w1: 1.6 },
    ];

    primarySpecs.forEach((spec) => {
      const start = bezierPt(trunkP0, trunkP1, trunkP2, trunkP3, spec.t);
      const angle = spec.angle + (rand() - 0.5) * 0.1;
      const len = spec.len * (0.94 + rand() * 0.12);
      const sideSign = spec.angle < -Math.PI / 2 ? -1 : 1;
      const bend = sideSign * (14 + rand() * 12);

      const p0 = { x: start.x, y: start.y };
      const p3 = { x: start.x + Math.cos(angle) * len, y: start.y + Math.sin(angle) * len };
      const p1 = { x: lerp(p0.x, p3.x, 0.36) + bend * 0.35, y: lerp(p0.y, p3.y, 0.36) - 10 };
      const p2 = { x: lerp(p0.x, p3.x, 0.72) + bend * 0.2, y: lerp(p0.y, p3.y, 0.72) - 7 };

      this.branches.push({ depth: 1, p0, p1, p2, p3, w0: spec.w0, w1: spec.w1, swayFactor: 0.44 });
      const perchPt = bezierPt(p0, p1, p2, p3, 0.64);
      this.perches.push({ x: perchPt.x, y: perchPt.y - 3, facing: sideSign < 0 ? 1 : -1 });

      for (let s = 0; s < 3; s += 1) {
        const st = 0.4 + (s / 2) * 0.54;
        const sStart = bezierPt(p0, p1, p2, p3, st);
        const side = s % 2 === 0 ? -1 : 1;
        const sAngle = angle + side * (0.3 + rand() * 0.34) - 0.06;
        const sLen = 46 + rand() * 30;
        const sp0 = { x: sStart.x, y: sStart.y };
        const sp3 = { x: sp0.x + Math.cos(sAngle) * sLen, y: sp0.y + Math.sin(sAngle) * sLen };
        const sp1 = { x: lerp(sp0.x, sp3.x, 0.44) + (rand() - 0.5) * 10, y: lerp(sp0.y, sp3.y, 0.44) - 6 };
        const sp2 = { x: lerp(sp0.x, sp3.x, 0.76) + (rand() - 0.5) * 8, y: lerp(sp0.y, sp3.y, 0.76) - 4 };
        this.branches.push({ depth: 2, p0: sp0, p1: sp1, p2: sp2, p3: sp3, w0: 2.4, w1: 0.9, swayFactor: 0.74 });

        for (let b = 0; b < 5; b += 1) {
          const pt = bezierPt(sp0, sp1, sp2, sp3, 0.35 + rand() * 0.65);
          const lx = pt.x + (rand() - 0.5) * 30;
          const ly = pt.y + (rand() - 0.5) * 22;
          this.backLeaves.push({
            x: lx, y: ly, angle: pt.angle + (rand() - 0.5) * 1.8,
            len: 17 + rand() * 10, wid: 7.4 + rand() * 3.8,
            shade: clamp(0.28 - lx / 320 + (rand() - 0.5) * 0.18, 0.06, 0.52),
            swayPhase: rand() * Math.PI * 2,
          });
        }

        for (let l = 0; l < 10; l += 1) {
          const lt = 0.25 + (l / 10) * 0.75 + (rand() - 0.5) * 0.08;
          const pt = bezierPt(sp0, sp1, sp2, sp3, clamp(lt, 0.15, 1));
          const lx = pt.x + (rand() - 0.5) * 24;
          const ly = pt.y + (rand() - 0.5) * 18;
          this.frontLeaves.push({
            x: lx, y: ly, angle: pt.angle + (l % 2 === 0 ? -0.6 : 0.6) + (rand() - 0.5) * 0.6,
            len: 14 + rand() * 9, wid: 5.8 + rand() * 3.2,
            shade: clamp(0.62 - lx / 240 - (ly + 225) / 330 + (rand() - 0.5) * 0.22, 0.12, 1),
            swayPhase: rand() * Math.PI * 2,
          });
        }

        if (rand() > 0.35) {
          this.blossoms.push({
            x: sp3.x + (rand() - 0.5) * 14,
            y: sp3.y + (rand() - 0.5) * 10,
            r: 3.6 + rand() * 2.2,
            phase: rand() * Math.PI * 2,
            blush: rand() > 0.45,
          });
        }
      }
    });

    for (let m = 0; m < 44; m += 1) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand()) * 72;
      const lx = Math.cos(ang) * rad * 1.2;
      const ly = -216 + Math.sin(ang) * rad * 0.74;
      const sun = clamp(0.64 - lx / 230 - (ly + 230) / 310 + (rand() - 0.5) * 0.2, 0.14, 1);
      (m < 16 ? this.backLeaves : this.frontLeaves).push({
        x: lx, y: ly, angle: -Math.PI / 2 + (rand() - 0.5) * 2.4,
        len: 15 + rand() * 8.5, wid: 6.4 + rand() * 3.2,
        shade: m < 16 ? sun * 0.55 : sun,
        swayPhase: rand() * Math.PI * 2,
      });
    }

    this.backLeaves.sort((a, b) => a.shade - b.shade);
    this.frontLeaves.sort((a, b) => a.shade - b.shade);

    if (this.perches.length >= 3) {
      this.animals.birds[0].x = this.perches[0].x;
      this.animals.birds[0].y = this.perches[0].y;
      this.animals.birds[0].facing = this.perches[0].facing;
      this.animals.birds[1].x = this.perches[2].x;
      this.animals.birds[1].y = this.perches[2].y;
      this.animals.birds[1].facing = this.perches[2].facing;
    }
  }

  private spawnDust(x: number, y: number): void {
    if (this.dustPuffs.length > 22) return;
    this.dustPuffs.push({
      x, y, r: 2.2 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 14, vy: -10 - Math.random() * 12, life: 1,
    });
  }

  private isBlinking(seed: number): boolean {
    const cycle = (this.time + seed) % 4.4;
    return cycle > 4.22 && cycle < 4.36;
  }

  private checkPetting(dt: number, w: number, h: number, s: number, state: LoginCanvasState): void {
    for (const k of Object.keys(this.petCooldown)) {
      this.petCooldown[k] = Math.max(0, this.petCooldown[k] - dt);
    }
    if (!state.pointerActive || state.reducedMotion || state.mood === "privacy") return;
    const px = state.pointerNx * w;
    const py = state.pointerNy * h;
    const hitR = 46 * s;

    const tryPet = (key: string, ax: number, ay: number, symbol: string, col: string, onPet: () => void) => {
      if ((this.petCooldown[key] ?? 0) > 0) return;
      const dx = px - ax;
      const dy = py - ay;
      if (dx * dx + dy * dy <= hitR * hitR) {
        this.petCooldown[key] = 1.6;
        this.petPopups.push({ x: ax, y: ay - 22 * s, vy: -24, text: symbol, col, life: 1 });
        this.ripples.push({ x: ax, y: ay - 6 * s, r: 4, maxR: 34 * s, life: 0.8 });
        onPet();
      }
    };

    tryPet("fawn", this.animals.fawn.nx * w, this.animals.fawn.ny * h - 14 * s, "♥", "#D98A5C", () => {
      this.animals.fawn.isGrazing = false;
      this.animals.fawn.grazeTimer = 2.6;
    });
    tryPet("fox", this.animals.fox.nx * w, this.animals.fox.ny * h - 10 * s, "✦", "#E07A5F", () => {
      this.animals.fox.pauseTimer = 0;
    });
    this.animals.bunnies.forEach((b, idx) => {
      tryPet(`bunny-${idx}`, b.nx * w, b.ny * h - 8 * s, "♥", "#E07A5F", () => {
        b.pauseTimer = 0;
        b.hopPhase = 0.2;
      });
    });
    tryPet("hedgehog", this.animals.hedgehog.nx * w, this.animals.hedgehog.ny * h - 6 * s, "♪", "#086F60", () => {
      this.animals.hedgehog.dir = px >= this.animals.hedgehog.nx * w ? 1 : -1;
    });
  }

  private drawRipplesAndPopups(ctx: CanvasRenderingContext2D, dt: number, s: number): void {
    for (let i = this.ripples.length - 1; i >= 0; i -= 1) {
      const rp = this.ripples[i];
      if (dt > 0) {
        rp.r = lerp(rp.r, rp.maxR, clamp(dt * 4.5, 0, 1));
        rp.life -= dt * 1.35;
      }
      if (rp.life <= 0) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.strokeStyle = `rgba(255, 248, 224, ${(rp.life * 0.65).toFixed(3)})`;
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.font = `600 ${Math.round(14 * s)}px sans-serif`;
    ctx.textAlign = "center";
    for (let i = this.petPopups.length - 1; i >= 0; i -= 1) {
      const pop = this.petPopups[i];
      if (dt > 0) {
        pop.y += pop.vy * dt;
        pop.x += Math.sin(this.time * 5 + i) * 7 * dt;
        pop.life -= dt * 0.85;
      }
      if (pop.life <= 0) {
        this.petPopups.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = clamp(pop.life, 0, 1);
      ctx.fillStyle = pop.col;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
    ctx.restore();
  }

  render(dtRaw: number, state: LoginCanvasState): void {
    const dt = state.reducedMotion ? 0 : dtRaw;
    this.time += dt;
    const ctx = this.ctx;
    const w = this.vw;
    const h = this.vh;
    const { mood } = state;
    const isPrivacy = mood === "privacy";
    const isWatching = mood === "watching";
    const isPeeking = mood === "peeking";

    ctx.clearRect(0, 0, w, h);

    // Responsive botanical scale tuned for the half-screen vertical/square login canvas
    const s = clamp(Math.min(w / 620, h / 660), 0.72, 1.24);
    const originX = w * 0.5;
    const originY = h * 0.735;

    // 1. Morning sunlit beams & drifting clouds
    this.drawSunBeams(ctx, w, h, isPrivacy);
    this.drawClouds(ctx, dt, w, h);

    // 2. Canopy soft warm glow
    const haloGrad = ctx.createRadialGradient(originX, originY - 195 * s, 16 * s, originX, originY - 195 * s, 200 * s);
    haloGrad.addColorStop(0, "rgba(255, 253, 240, 0.56)");
    haloGrad.addColorStop(1, "rgba(255, 253, 240, 0)");
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(originX, originY - 195 * s, 200 * s, 0, Math.PI * 2);
    ctx.fill();

    // 3. Rolling sunlit meadow + rustic wooden fence + footpath + swaying grass + wildflowers
    this.drawMeadow(ctx, w, h, originX, originY, s, state);

    // 4. Tree root shade, boulder, ferns, mushrooms
    this.drawTreeBaseProps(ctx, originX, originY, s);

    // 5. Living Botanical Tree (swaying gently in the morning breeze)
    const breeze = state.reducedMotion ? 0 : Math.sin(this.time * 1.15) * 3.8;
    this.drawLeafLayer(ctx, this.backLeaves, originX, originY, s, breeze, true);
    this.drawBranches(ctx, originX, originY, s, breeze);
    this.drawLeafLayer(ctx, this.frontLeaves, originX, originY, s, breeze, false);
    this.drawBlossoms(ctx, originX, originY, s, breeze);

    // 6. All Living Woodland Animals (reacting to cursor, username focus & password privacy!)
    this.drawHollowSquirrel(ctx, dt, s, isPrivacy);
    this.drawFawn(ctx, dt, w, h, s, isPrivacy, isWatching, isPeeking);
    this.drawGroundSquirrel(ctx, dt, w, h, s, isPrivacy);
    this.drawFox(ctx, dt, w, h, s, isPrivacy, isWatching, isPeeking);
    this.drawChicks(ctx, dt, w, h, s, isPrivacy);
    this.drawBunnies(ctx, dt, w, h, s, isPrivacy, isWatching);
    this.drawHedgehog(ctx, dt, w, h, s, isPrivacy);
    this.drawBranchBirds(ctx, dt, originX, originY, s, breeze, isPrivacy);
    this.drawButterflies(ctx, dt, w, h, s, state);

    // 7. Ambient dust puffs, floating musical notes, click petals, petting popups, sunlit pollen & dandelions
    this.checkPetting(dt, w, h, s, state);
    this.drawDust(ctx, dt);
    this.drawMusicNotes(ctx, dt);
    this.drawClickPetals(ctx, dt);
    this.drawRipplesAndPopups(ctx, dt, s);
    this.drawAmbientMotes(ctx, dt, w, h, s);
  }

  private drawSunBeams(ctx: CanvasRenderingContext2D, w: number, h: number, isPrivacy: boolean): void {
    const a = isPrivacy ? 0.22 : 0.34;
    const drift = Math.sin(this.time * 0.25) * 20;
    ctx.save();
    [
      { x: w * 0.02 + drift, bw: w * 0.28, alpha: a },
      { x: w * 0.28 + drift * 0.6, bw: w * 0.2, alpha: a * 0.68 },
    ].forEach((ray) => {
      const grad = ctx.createLinearGradient(ray.x, 0, ray.x + w * 0.42, h * 0.85);
      grad.addColorStop(0, `rgba(255, 251, 224, ${ray.alpha.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255, 251, 224, ${(ray.alpha * 0.3).toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 251, 224, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ray.x, 0);
      ctx.lineTo(ray.x + ray.bw, 0);
      ctx.lineTo(ray.x + ray.bw + w * 0.45, h);
      ctx.lineTo(ray.x + w * 0.35, h);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  private drawClouds(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number): void {
    ctx.save();
    this.clouds.forEach((c) => {
      c.nx += c.spd * dt;
      if (c.nx > 1.18) c.nx = -0.18;
      const cx = c.nx * w;
      const cy = c.ny * h;
      const s = c.s * clamp(w / 820, 0.7, 1.1);
      ctx.fillStyle = "rgba(255, 254, 248, 0.62)";
      ctx.beginPath();
      ctx.arc(cx, cy, 24 * s, 0, Math.PI * 2);
      ctx.arc(cx + 22 * s, cy - 7 * s, 28 * s, 0, Math.PI * 2);
      ctx.arc(cx + 48 * s, cy - 2 * s, 22 * s, 0, Math.PI * 2);
      ctx.arc(cx - 22 * s, cy + 4 * s, 18 * s, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  private drawMeadow(ctx: CanvasRenderingContext2D, w: number, h: number, ox: number, oy: number, s: number, state: LoginCanvasState): void {
    ctx.save();
    // Far hill
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.bezierCurveTo(w * 0.24, h * 0.64, w * 0.56, h * 0.7, w, h * 0.66);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    const farG = ctx.createLinearGradient(0, h * 0.64, 0, h * 0.82);
    farG.addColorStop(0, "rgba(180, 214, 188, 0.76)");
    farG.addColorStop(1, "rgba(146, 194, 144, 0.88)");
    ctx.fillStyle = farG;
    ctx.fill();

    // Rustic fence on distant right hillside
    ctx.strokeStyle = "rgba(154, 128, 98, 0.42)";
    ctx.lineWidth = 1.5 * s;
    ctx.lineCap = "round";
    const fStart = w * 0.66;
    const fEnd = w * 0.94;
    const postPts: Pt[] = [];
    for (let i = 0; i <= 5; i += 1) {
      const px = lerp(fStart, fEnd, i / 5);
      const py = h * (0.688 + Math.sin((i / 5) * Math.PI) * 0.012);
      postPts.push({ x: px, y: py });
      ctx.beginPath();
      ctx.moveTo(px, py - 10 * s);
      ctx.lineTo(px, py + 4 * s);
      ctx.stroke();
    }
    ctx.beginPath();
    postPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y - 6.5 * s) : ctx.lineTo(pt.x, pt.y - 6.5 * s)));
    postPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y - 2 * s) : ctx.lineTo(pt.x, pt.y - 2 * s)));
    ctx.stroke();

    // Mid-foreground sunlit meadow
    ctx.beginPath();
    ctx.moveTo(0, h * 0.74);
    ctx.bezierCurveTo(w * 0.28, h * 0.705, w * 0.66, h * 0.715, w, h * 0.73);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    const mg = ctx.createLinearGradient(0, h * 0.7, 0, h);
    mg.addColorStop(0, "rgba(142, 196, 124, 0.98)");
    mg.addColorStop(0.5, "rgba(108, 168, 102, 0.99)");
    mg.addColorStop(1, "rgba(78, 140, 86, 1)");
    ctx.fillStyle = mg;
    ctx.fill();

    // Sunlit center pool
    const pool = ctx.createRadialGradient(w * 0.46, h * 0.82, 16, w * 0.48, h * 0.84, w * 0.45);
    pool.addColorStop(0, "rgba(255, 250, 212, 0.30)");
    pool.addColorStop(1, "rgba(255, 250, 212, 0)");
    ctx.fillStyle = pool;
    ctx.fillRect(0, h * 0.7, w, h * 0.3);

    // Winding warm footpath
    ctx.beginPath();
    ctx.moveTo(ox - 16 * s, oy + 12 * s);
    ctx.bezierCurveTo(ox + 18 * s, oy + 38 * s, ox - 52 * s, oy + 96 * s, ox + 36 * s, h + 10);
    ctx.lineTo(ox + 114 * s, h + 10);
    ctx.bezierCurveTo(ox + 14 * s, oy + 92 * s, ox + 58 * s, oy + 36 * s, ox + 22 * s, oy + 10 * s);
    ctx.closePath();
    const pg = ctx.createLinearGradient(ox, oy, ox + 30 * s, h);
    pg.addColorStop(0, "rgba(235, 224, 196, 0.5)");
    pg.addColorStop(1, "rgba(222, 208, 174, 0.34)");
    ctx.fillStyle = pg;
    ctx.fill();

    // Grass tufts (bend gently away when mouse glides over the meadow!)
    const breeze = Math.sin(this.time * 1.45) * 3.2;
    const ptrX = state.pointerNx * w;
    const ptrY = state.pointerNy * h;
    ctx.lineCap = "round";
    for (const g of this.grassTufts) {
      const gx = g.nx * w;
      const gy = g.ny * h;
      let cursorBend = 0;
      if (state.pointerActive && !state.reducedMotion) {
        const dx = gx - ptrX;
        const dy = gy - ptrY;
        const dist = Math.hypot(dx, dy);
        if (dist < 84 * s && dist > 1) {
          cursorBend = ((1 - dist / (84 * s)) * 13 * s) * (dx >= 0 ? 1 : -1);
        }
      }
      const sw = Math.sin(this.time * 1.85 + g.phase) * 2.4 + breeze * 0.38 + cursorBend;
      ctx.strokeStyle = g.shade > 0.5 ? "rgba(62, 122, 74, 0.45)" : "rgba(24, 96, 74, 0.42)";
      ctx.lineWidth = 1.2 * s;
      for (let b = 0; b < g.blades; b += 1) {
        const spread = (b - (g.blades - 1) * 0.5) * 4.2 * s;
        const bh = g.h * s * (0.75 + (b % 2) * 0.25);
        ctx.beginPath();
        ctx.moveTo(gx + spread * 0.35, gy);
        ctx.quadraticCurveTo(gx + spread + sw * 0.5, gy - bh * 0.55, gx + spread * 1.35 + sw, gy - bh);
        ctx.stroke();
      }
    }

    // Wildflowers
    for (const f of this.wildflowers) {
      const fx = f.nx * w;
      const fy = f.ny * h;
      const sw = Math.sin(this.time * 1.7 + f.phase) * 1.8;
      const r = f.size * s;
      ctx.strokeStyle = "rgba(24, 96, 74, 0.5)";
      ctx.lineWidth = 1.0 * s;
      ctx.beginPath();
      ctx.moveTo(fx, fy + r * 1.7);
      ctx.quadraticCurveTo(fx + sw * 0.4, fy + r * 0.8, fx + sw, fy);
      ctx.stroke();
      const tx = fx + sw;
      if (f.kind === 0) {
        ctx.fillStyle = "rgba(255, 253, 246, 0.94)";
        for (let p = 0; p < 5; p += 1) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(tx + Math.cos(a) * r * 0.6, fy + Math.sin(a) * r * 0.6, r * 0.52, r * 0.32, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(242, 202, 78, 0.95)";
        ctx.beginPath();
        ctx.arc(tx, fy, r * 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === 1) {
        ctx.fillStyle = "rgba(248, 220, 96, 0.9)";
        ctx.beginPath();
        ctx.arc(tx, fy, r * 0.62, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === 2) {
        ctx.fillStyle = "rgba(246, 188, 198, 0.88)";
        ctx.beginPath();
        ctx.arc(tx, fy, r * 0.58, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(174, 204, 236, 0.86)";
        ctx.beginPath();
        ctx.arc(tx, fy, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawTreeBaseProps(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): void {
    ctx.save();
    ctx.translate(ox, oy);
    const shade = ctx.createRadialGradient(12 * s, 10 * s, 10 * s, 14 * s, 12 * s, 114 * s);
    shade.addColorStop(0, "rgba(24, 76, 54, 0.2)");
    shade.addColorStop(1, "rgba(24, 76, 54, 0)");
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.ellipse(12 * s, 12 * s, 112 * s, 24 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mossy boulder
    const stone = ctx.createLinearGradient(24 * s, -15 * s, 72 * s, 12 * s);
    stone.addColorStop(0, "#d2dbd0");
    stone.addColorStop(0.55, "#9eab9c");
    stone.addColorStop(1, "#738274");
    ctx.beginPath();
    ctx.moveTo(22 * s, 10 * s);
    ctx.bezierCurveTo(26 * s, -8 * s, 44 * s, -16 * s, 58 * s, -10 * s);
    ctx.bezierCurveTo(70 * s, -5 * s, 76 * s, 2 * s, 78 * s, 11 * s);
    ctx.closePath();
    ctx.fillStyle = stone;
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 68, 58, 0.4)";
    ctx.lineWidth = 0.9 * s;
    ctx.stroke();

    // Tiny mushrooms
    [[20, 11, 5], [29, 13, 3.6], [-26, 13, 4]].forEach(([mx, my, ms]) => {
      ctx.save();
      ctx.translate(mx * s, my * s);
      const sz = ms * s;
      ctx.fillStyle = "#f4ebd6";
      ctx.fillRect(-sz * 0.24, -sz * 0.9, sz * 0.48, sz);
      ctx.fillStyle = "#d47c54";
      ctx.beginPath();
      ctx.ellipse(0, -sz * 0.9, sz * 0.82, sz * 0.5, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }

  private drawBranches(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number, breeze: number): void {
    ctx.save();
    ctx.translate(ox, oy);

    [
      { cx: -12, cy: 3, ex: -30, ey: 10, w: 5.0 },
      { cx: -4, cy: 5, ex: -15, ey: 14, w: 4.0 },
      { cx: 7, cy: 4, ex: 22, ey: 12, w: 4.4 },
      { cx: 14, cy: 1, ex: 30, ey: 6, w: 3.2 },
    ].forEach((rt) => {
      ctx.strokeStyle = rgba(COLORS.trunkMid, 0.96);
      ctx.lineWidth = rt.w * s;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, -4 * s);
      ctx.quadraticCurveTo(rt.cx * s, rt.cy * s, rt.ex * s, rt.ey * s);
      ctx.stroke();
    });

    for (const b of this.branches) {
      const steps = b.depth === 0 ? 20 : 10;
      const pts: Array<{ x: number; y: number; w: number }> = [];
      for (let k = 0; k <= steps; k += 1) {
        const t = k / steps;
        const u = 1 - t;
        const x0 = u * u * u * b.p0.x + 3 * u * u * t * b.p1.x + 3 * u * t * t * b.p2.x + t * t * t * b.p3.x;
        const y0 = u * u * u * b.p0.y + 3 * u * u * t * b.p1.y + 3 * u * t * t * b.p2.y + t * t * t * b.p3.y;
        const hf = clamp(-y0 / 260, 0, 1.2);
        const dx = breeze * hf * (0.55 + b.swayFactor * 0.5) * s;
        pts.push({ x: x0 * s + dx, y: y0 * s, w: lerp(b.w0, b.w1, t) * s });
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

      const bark = ctx.createLinearGradient(pts[0].x - 14 * s, pts[0].y, pts[0].x + 14 * s, pts[0].y);
      bark.addColorStop(0, rgba(COLORS.trunkLight, 0.99));
      bark.addColorStop(0.55, rgba(COLORS.trunkMid, 0.99));
      bark.addColorStop(1, rgba(COLORS.trunkDark, 0.99));
      ctx.fillStyle = bark;
      ctx.fill();

      if (b.depth === 0 && pts.length > 10) {
        const hPt = pts[Math.floor(pts.length * 0.45)];
        this.worldHollow = { x: ox + hPt.x, y: oy + hPt.y };
        ctx.fillStyle = rgba(COLORS.trunkLight, 0.9);
        ctx.beginPath();
        ctx.ellipse(hPt.x, hPt.y, 6.2 * s, 8.2 * s, 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#332319";
        ctx.beginPath();
        ctx.ellipse(hPt.x, hPt.y, 4.8 * s, 6.8 * s, 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawLeafLayer(ctx: CanvasRenderingContext2D, list: Leaf[], ox: number, oy: number, s: number, breeze: number, isBack: boolean): void {
    ctx.save();
    ctx.translate(ox, oy);
    const alpha = isBack ? 0.78 : 0.94;
    for (const leaf of list) {
      const hf = clamp(-leaf.y / 250, 0.15, 1.2);
      const flutter = Math.sin(this.time * 2.1 + leaf.swayPhase) * 0.08;
      const lx = leaf.x * s + breeze * hf * 1.05 * s;
      const ly = leaf.y * s;
      const len = leaf.len * s;
      const wid = leaf.wid * s;

      const baseCol = isBack
        ? lerpColor(COLORS.deepShadow, COLORS.dark, leaf.shade)
        : leaf.shade > 0.56
          ? lerpColor(COLORS.mid, COLORS.light, (leaf.shade - 0.56) / 0.44)
          : lerpColor(COLORS.dark, COLORS.mid, leaf.shade / 0.56);
      const tipCol = isBack
        ? lerpColor(COLORS.dark, COLORS.mid, leaf.shade)
        : leaf.shade > 0.52
          ? lerpColor(COLORS.light, COLORS.sunlit, (leaf.shade - 0.52) / 0.48)
          : lerpColor(COLORS.mid, COLORS.light, leaf.shade / 0.52);

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(leaf.angle + flutter);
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
        ctx.strokeStyle = rgba(COLORS.ink, 0.42 * alpha);
        ctx.lineWidth = 0.7 * s;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawBlossoms(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number, breeze: number): void {
    ctx.save();
    ctx.translate(ox, oy);
    for (const bl of this.blossoms) {
      const hf = clamp(-bl.y / 250, 0.3, 1.2);
      const bx = bl.x * s + breeze * hf * s;
      const by = bl.y * s;
      const r = bl.r * s;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.sin(this.time * 1.3 + bl.phase) * 0.14);
      const petalCol = bl.blush ? "255, 238, 240" : "255, 252, 244";
      for (let k = 0; k < 5; k += 1) {
        const ang = (k / 5) * Math.PI * 2;
        ctx.fillStyle = `rgba(${petalCol}, 0.92)`;
        ctx.beginPath();
        ctx.ellipse(Math.cos(ang) * r * 0.7, Math.sin(ang) * r * 0.7, r * 0.62, r * 0.42, ang, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(238, 194, 78, 0.95)";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawHollowSquirrel(ctx: CanvasRenderingContext2D, dt: number, s: number, isPrivacy: boolean): void {
    const sq = this.animals.hollowSquirrel;
    if (dt > 0) sq.peek = lerp(sq.peek, isPrivacy ? 0 : 1, clamp(dt * 5.2, 0, 1));
    if (sq.peek <= 0.04 || !this.worldHollow) return;

    const bob = Math.sin(this.time * 2.6) * 0.9 * s;
    ctx.save();
    ctx.globalAlpha = sq.peek;
    ctx.translate(this.worldHollow.x, this.worldHollow.y + 1 * s);
    ctx.fillStyle = "#b96e3c";
    ctx.beginPath();
    ctx.arc(0, bob, 4.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-2.8 * s, -4.4 * s + bob, 1.5 * s, 2.6 * s, -0.2, 0, Math.PI * 2);
    ctx.ellipse(2.8 * s, -4.4 * s + bob, 1.5 * s, 2.6 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#241812";
    ctx.beginPath();
    ctx.arc(-1.6 * s, -0.4 * s + bob, 1.0 * s, 0, Math.PI * 2);
    ctx.arc(1.6 * s, -0.4 * s + bob, 1.0 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d89b6b";
    ctx.beginPath();
    ctx.arc(-2.5 * s, 3.6 * s, 1.4 * s, 0, Math.PI * 2);
    ctx.arc(2.5 * s, 3.6 * s, 1.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawFawn(
    ctx: CanvasRenderingContext2D,
    dt: number,
    w: number,
    h: number,
    s: number,
    isPrivacy: boolean,
    isWatching: boolean,
    isPeeking: boolean,
  ): void {
    const f = this.animals.fawn;
    if (dt > 0) {
      f.sleepMix = lerp(f.sleepMix, isPrivacy ? 1 : 0, clamp(dt * 4.5, 0, 1));
      if (isPrivacy || isPeeking) {
        f.dir = -1; // Politely faces away from the right-hand password form!
        f.isGrazing = isPrivacy;
      } else if (isWatching) {
        f.dir = 1; // Curiously turns toward the username input!
        f.isGrazing = false;
      } else {
        f.grazeTimer -= dt;
        if (f.grazeTimer <= 0) {
          f.isGrazing = !f.isGrazing;
          f.grazeTimer = f.isGrazing ? 2.8 + Math.random() * 2.4 : 4.2 + Math.random() * 3.6;
        }
        if (!f.isGrazing) {
          f.nx += f.dir * f.speed * dt;
          f.stride += dt * 6.8;
          if (f.nx > f.maxX) f.dir = -1;
          if (f.nx < f.minX) f.dir = 1;
        }
      }
    }

    const x = f.nx * w;
    const y = f.ny * h;
    const walking = !f.isGrazing && !isWatching && !isPrivacy && !isPeeking;
    const walkSwing = walking ? Math.sin(f.stride) * 0.44 : 0;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(f.dir * 1.15, 1.15);

    ctx.fillStyle = "rgba(32, 64, 42, 0.2)";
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
    ctx.strokeStyle = "rgba(84, 52, 28, 0.48)";
    ctx.lineWidth = 0.9 * s;
    ctx.beginPath();
    ctx.ellipse(1 * s, -15 * s, 15.5 * s, 8.2 * s, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f5ead6";
    ctx.beginPath();
    ctx.ellipse(1 * s, -10.5 * s, 11 * s, 3.6 * s, 0, 0, Math.PI);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 248, 234, 0.9)";
    [[-5, -18], [-1, -19.5], [4, -18.2], [-3, -15.5], [2, -15.8], [7, -16.5]].forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.arc(dx * s, dy * s, 1.35 * s, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.save();
    ctx.translate(12 * s, -18 * s);
    const neckAngle = f.isGrazing ? 0.92 : isWatching ? -0.14 : Math.sin(this.time * 1.8) * 0.05;
    ctx.rotate(neckAngle);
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

    const earTwitch = Math.sin(this.time * 3.2) * 0.08;
    ctx.fillStyle = "#c48652";
    ctx.beginPath();
    ctx.ellipse(4 * s, -20.5 * s, 2.2 * s, 5.2 * s, -0.35 + earTwitch, 0, Math.PI * 2);
    ctx.ellipse(6.5 * s, -20.2 * s, 2.0 * s, 4.6 * s, 0.15 - earTwitch, 0, Math.PI * 2);
    ctx.fill();

    if (isPrivacy) {
      ctx.strokeStyle = "#251912";
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath();
      ctx.arc(9.8 * s, -16.2 * s, 1.4 * s, 0.15, Math.PI - 0.15);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#251912";
      ctx.beginPath();
      ctx.arc(9.8 * s, -16.2 * s, 1.25 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#251912";
    ctx.beginPath();
    ctx.arc(14.5 * s, -14.8 * s, 1.15 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  private drawFox(
    ctx: CanvasRenderingContext2D,
    dt: number,
    w: number,
    h: number,
    s: number,
    isPrivacy: boolean,
    isWatching: boolean,
    isPeeking: boolean,
  ): void {
    const fx = this.animals.fox;
    if (dt > 0) {
      fx.shyMix = lerp(fx.shyMix, isPrivacy ? 1 : 0, clamp(dt * 5.0, 0, 1));
      fx.peekPhase += dt * 1.4;
      if (isPrivacy) {
        fx.dir = -1; // Turns away politely & wraps bushy tail!
      } else if (isPeeking) {
        // Occasionally turns toward form briefly, then shyly turns back!
        fx.dir = Math.sin(fx.peekPhase) > 0.65 ? 1 : -1;
      } else if (isWatching) {
        fx.dir = 1; // Watches user typing username curiously
      } else {
        if (fx.pauseTimer > 0) {
          fx.pauseTimer -= dt;
        } else {
          fx.nx += fx.dir * fx.speed * dt;
          fx.stride += dt * 10.5;
          if (Math.random() < dt * 0.3) fx.pauseTimer = 1.4 + Math.random() * 2.2;
          if (fx.nx > fx.maxX) fx.dir = -1;
          if (fx.nx < fx.minX) fx.dir = 1;
        }
      }
    }

    const x = fx.nx * w;
    const y = fx.ny * h;
    const running = !isPrivacy && !isWatching && !isPeeking && fx.pauseTimer <= 0;
    const swing = running ? Math.sin(fx.stride) * 0.58 : 0;
    const boundY = running ? Math.abs(Math.sin(fx.stride)) * 4.8 * s : 0;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(fx.dir * 1.16, 1.16);

    ctx.fillStyle = "rgba(32, 64, 42, 0.2)";
    ctx.beginPath();
    ctx.ellipse(0, 2 * s, 16 * s, 3.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Big flowing white-tipped fluffy tail (curls forward nicely when shy!)
    ctx.save();
    ctx.translate(-12 * s, -10 * s - boundY);
    const tailAng = isPrivacy ? 0.35 : Math.sin(this.time * (running ? 11 : 3.5)) * 0.18 - 0.12;
    ctx.rotate(tailAng);
    ctx.fillStyle = "#d96e34";
    ctx.beginPath();
    ctx.ellipse(-9 * s, 0, 12 * s, 4.8 * s, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff9f0";
    ctx.beginPath();
    ctx.ellipse(-18 * s, -1.6 * s, 4.6 * s, 3.2 * s, -0.2, 0, Math.PI * 2);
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

    if (isPrivacy) {
      // Cute dark paw raised over eye
      ctx.fillStyle = "#3c2a22";
      ctx.beginPath();
      ctx.ellipse(hx + 2.6 * s, hy - 0.6 * s, 3.0 * s, 2.0 * s, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "#231812";
      ctx.beginPath();
      ctx.arc(hx + 2.4 * s, hy - 0.8 * s, 1.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#231812";
    ctx.beginPath();
    ctx.arc(hx + 8.4 * s, hy + 0.8 * s, 1.1 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBunnies(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isPrivacy: boolean, isWatching: boolean): void {
    this.animals.bunnies.forEach((b, bIdx) => {
      if (dt > 0) {
        if (isPrivacy) {
          b.dir = -1;
          b.hopPhase = lerp(b.hopPhase, Math.round(b.hopPhase / Math.PI) * Math.PI, clamp(dt * 8, 0, 1));
        } else if (isWatching) {
          b.dir = 1;
          b.hopPhase = lerp(b.hopPhase, Math.round(b.hopPhase / Math.PI) * Math.PI, clamp(dt * 8, 0, 1));
        } else if (b.pauseTimer > 0) {
          b.pauseTimer -= dt;
          b.hopPhase = lerp(b.hopPhase, Math.round(b.hopPhase / Math.PI) * Math.PI, clamp(dt * 8, 0, 1));
        } else {
          const prevSin = Math.sin(b.hopPhase);
          b.hopPhase += dt * 7.8;
          b.nx += b.dir * b.speed * dt;
          if (prevSin > 0 && Math.sin(b.hopPhase) <= 0) {
            this.spawnDust(b.nx * w, b.ny * h);
            if (Math.random() < 0.35) b.pauseTimer = 1.2 + Math.random() * 2.2;
          }
          if (b.nx > b.maxX) b.dir = -1;
          if (b.nx < b.minX) b.dir = 1;
        }
      }

      const x = b.nx * w;
      const y = b.ny * h;
      const hopping = !isPrivacy && !isWatching && b.pauseTimer <= 0;
      const jumpY = hopping ? Math.abs(Math.sin(b.hopPhase)) * 12 * s : 0;
      const bodyCol = b.variant === "white" ? "#faf6ec" : "#dfc19c";

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(b.dir * 1.12, 1.12);

      const shScale = clamp(1 - jumpY / (28 * s), 0.55, 1);
      ctx.fillStyle = "rgba(32, 64, 42, 0.19)";
      ctx.beginPath();
      ctx.ellipse(0, 2 * s, 11 * s * shScale, 3.0 * s * shScale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, -jumpY);
      // Squash-and-stretch on hop takeoff & landing
      if (hopping) {
        const hopSin = Math.sin(b.hopPhase);
        const stretchY = 1 + (hopSin > 0 ? hopSin * 0.11 : -0.07);
        const squashX = 1 / Math.sqrt(stretchY);
        ctx.scale(squashX, stretchY);
      }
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

      const hx = 6.8 * s;
      const hy = -9.8 * s - (isWatching ? 1.8 * s : 0);
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(hx, hy, 5.8 * s, 5.0 * s, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const earBase = isWatching ? -0.14 : -0.54;
      [{ ang: earBase - 0.18, dx: -1.6 * s }, { ang: earBase + 0.14, dx: 0.6 * s }].forEach((er) => {
        ctx.save();
        ctx.translate(hx + er.dx, hy - 3.8 * s);
        ctx.rotate(er.ang + Math.sin(this.time * 2.5) * 0.05);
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

      if (isPrivacy || this.isBlinking(bIdx * 2.1 + 0.7)) {
        ctx.strokeStyle = "#332820";
        ctx.lineWidth = 1.1 * s;
        ctx.beginPath();
        ctx.arc(hx + 2.2 * s, hy - 0.6 * s, 1.2 * s, 0.15, Math.PI - 0.15);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#332820";
        ctx.beginPath();
        ctx.arc(hx + 2.2 * s, hy - 0.6 * s, 1.2 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(hx + 2.6 * s, hy - 1.0 * s, 0.4 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#df9a9a";
      ctx.beginPath();
      ctx.arc(hx + 5.6 * s, hy + 0.5 * s, 0.95 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private drawHedgehog(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isPrivacy: boolean): void {
    const hg = this.animals.hedgehog;
    if (dt > 0) {
      hg.curlMix = lerp(hg.curlMix, isPrivacy ? 1 : 0, clamp(dt * 5.8, 0, 1));
      if (!isPrivacy) {
        hg.nx += hg.dir * hg.speed * dt;
        hg.legPhase += dt * 11;
        if (hg.nx > hg.maxX) hg.dir = -1;
        if (hg.nx < hg.minX) hg.dir = 1;
      }
    }

    const x = hg.nx * w;
    const y = hg.ny * h;
    const waddle = !isPrivacy ? Math.sin(hg.legPhase) * 0.06 : 0;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(hg.dir * 1.18, 1.18);
    ctx.rotate(waddle);

    ctx.fillStyle = "rgba(32, 64, 42, 0.2)";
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
    ctx.ellipse(-1.2 * s, -4.8 * s, (8.6 - hg.curlMix * 0.8) * s, (6.2 + hg.curlMix * 1.9) * s, 0, Math.PI, Math.PI * 2);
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
  }

  private drawChicks(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isPrivacy: boolean): void {
    const ch = this.animals.chicks;
    if (dt > 0 && !isPrivacy) {
      if (ch.pauseTimer > 0) {
        ch.pauseTimer -= dt;
      } else {
        ch.nx += ch.dir * ch.speed * dt;
        ch.waddlePhase += dt * 11;
        if (Math.random() < dt * 0.24) ch.pauseTimer = 1.2 + Math.random() * 1.6;
        if (ch.nx > ch.maxX) ch.dir = -1;
        if (ch.nx < ch.minX) ch.dir = 1;
      }
    }

    for (let i = 0; i < 3; i += 1) {
      const cx = ch.nx * w - ch.dir * i * 16 * s;
      const cy = ch.ny * h + (i === 1 ? 2.5 * s : i === 2 ? -1.5 * s : 0);
      const waddle = !isPrivacy && ch.pauseTimer <= 0 ? Math.abs(Math.sin(ch.waddlePhase - i * 0.9)) * 2.4 * s : 0;
      ctx.save();
      ctx.translate(cx, cy - waddle);
      ctx.scale(ch.dir * 1.08, 1.08);
      ctx.fillStyle = "rgba(32, 64, 42, 0.16)";
      ctx.beginPath();
      ctx.ellipse(0, 2 * s + waddle, 5 * s, 1.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      const r = (i === 0 ? 5.2 : 4.5) * s;
      ctx.fillStyle = "#fae078";
      ctx.strokeStyle = "rgba(166, 128, 36, 0.48)";
      ctx.lineWidth = 0.75 * s;
      ctx.beginPath();
      ctx.arc(0, -r * 0.9, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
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

  private drawGroundSquirrel(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, isPrivacy: boolean): void {
    const gs = this.animals.groundSquirrel;
    if (dt > 0 && !isPrivacy) {
      if (gs.pauseTimer > 0) {
        gs.pauseTimer -= dt;
      } else {
        gs.nx += gs.dir * gs.speed * dt;
        gs.stride += dt * 11;
        if (Math.random() < dt * 0.42) gs.pauseTimer = 1.6 + Math.random() * 2.2;
        if (gs.nx > gs.maxX) gs.dir = -1;
        if (gs.nx < gs.minX) gs.dir = 1;
      }
    }

    const x = gs.nx * w;
    const y = gs.ny * h;
    const running = !isPrivacy && gs.pauseTimer <= 0;
    const hop = running ? Math.abs(Math.sin(gs.stride)) * 4.5 * s : 0;

    ctx.save();
    ctx.translate(x, y - hop);
    ctx.scale(-gs.dir * 1.1, 1.1);

    ctx.save();
    ctx.translate(5 * s, -2 * s);
    ctx.rotate(Math.sin(this.time * 4.2) * 0.16);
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
    ctx.fillStyle = "#8b5e34";
    ctx.beginPath();
    ctx.ellipse(-6.8 * s, -6.2 * s, 2.1 * s, 2.4 * s, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBranchBirds(ctx: CanvasRenderingContext2D, dt: number, ox: number, oy: number, s: number, breeze: number, isPrivacy: boolean): void {
    if (this.perches.length === 0) return;
    this.animals.birds.forEach((bird, idx) => {
      bird.hopBoost = Math.max(0, bird.hopBoost - dt * 3);
      if (dt > 0) {
        if (bird.state === "hopping") {
          bird.wingPhase += dt * 20;
          const dx = bird.tx - bird.x;
          const dy = bird.ty - bird.y;
          const dist = Math.hypot(dx, dy);
          bird.facing = dx >= 0 ? 1 : -1;
          if (dist < 4) {
            bird.x = bird.tx;
            bird.y = bird.ty;
            bird.state = "perched";
            bird.hopTimer = 4.8 + Math.random() * 4.5;
          } else {
            bird.x += (dx / dist) * Math.min(dist, 130 * dt);
            bird.y += (dy / dist) * Math.min(dist, 130 * dt);
          }
        } else {
          const p = this.perches[bird.perchIdx % this.perches.length];
          const hf = clamp(-p.y / 260, 0.2, 1.2);
          bird.x = p.x + breeze * hf * 0.9;
          bird.y = p.y;
          bird.headTilt = Math.sin(this.time * 2.1 + idx * 2) * 0.16;
          bird.hopTimer -= dt;
          if (bird.hopTimer <= 0 && this.perches.length > 1) {
            const nextIdx = (bird.perchIdx + 1 + Math.floor(Math.random() * (this.perches.length - 1))) % this.perches.length;
            bird.perchIdx = nextIdx;
            bird.tx = this.perches[nextIdx].x;
            bird.ty = this.perches[nextIdx].y;
            bird.state = "hopping";
          }
          bird.singTimer -= dt;
          if (bird.singTimer <= 0 && !isPrivacy) {
            bird.singTimer = 4.2 + Math.random() * 4.8;
            this.musicNotes.push({
              x: ox + bird.x * s + bird.facing * 10 * s,
              y: oy + (bird.y - 12) * s,
              vy: -22 - Math.random() * 8,
              vx: bird.facing * (7 + Math.random() * 7),
              symbol: Math.random() > 0.45 ? "♪" : "♫",
              life: 1,
            });
          }
        }
      }

      const wx = ox + bird.x * s;
      const wy = oy + bird.y * s - Math.sin(bird.hopBoost * Math.PI) * 8 * s;
      const isWhiteEye = bird.variant === "whiteeye";
      const backCol = isWhiteEye ? "#52a475" : "#6c8aa6";
      const bellyCol = isWhiteEye ? "#fbf4da" : "#f2b890";
      const wingCol = isWhiteEye ? "#086f60" : "#4a6884";
      const isFlying = bird.state === "hopping";

      ctx.save();
      ctx.translate(wx, wy);
      ctx.scale(bird.facing * 1.1, 1.1);
      if (!isFlying) {
        ctx.strokeStyle = "#6c5742";
        ctx.lineWidth = 1.0 * s;
        ctx.beginPath();
        ctx.moveTo(-1.5 * s, 1 * s);
        ctx.lineTo(-2.2 * s, 5 * s);
        ctx.moveTo(2 * s, 1 * s);
        ctx.lineTo(1.8 * s, 5 * s);
        ctx.stroke();
      }
      ctx.fillStyle = wingCol;
      ctx.beginPath();
      ctx.moveTo(-7 * s, -2 * s);
      ctx.lineTo(-15 * s, -4.5 * s);
      ctx.lineTo(-13.5 * s, -1 * s);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = bellyCol;
      ctx.strokeStyle = "rgba(54, 62, 50, 0.45)";
      ctx.lineWidth = 0.85 * s;
      ctx.beginPath();
      ctx.ellipse(0, -3.6 * s, 8.6 * s, 6.0 * s, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = backCol;
      ctx.beginPath();
      ctx.ellipse(-0.8 * s, -5.6 * s, 7.8 * s, 4.1 * s, -0.22, Math.PI, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(-1 * s, -4.6 * s);
      ctx.rotate(isFlying ? Math.sin(bird.wingPhase) * 0.9 - 0.3 : 0.14);
      ctx.fillStyle = wingCol;
      ctx.beginPath();
      ctx.ellipse(isFlying ? -2 * s : -1.5 * s, isFlying ? -4.2 * s : 0.5 * s, isFlying ? 8.2 * s : 6 * s, isFlying ? 3 * s : 2.7 * s, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(6.2 * s, -8.2 * s);
      ctx.rotate(bird.headTilt);
      ctx.fillStyle = backCol;
      ctx.beginPath();
      ctx.arc(0, 0, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (isWhiteEye) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(1.8 * s, -0.6 * s, 1.7 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#1f2620";
      ctx.beginPath();
      ctx.arc(1.9 * s, -0.6 * s, 1.0 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d49a48";
      ctx.beginPath();
      ctx.moveTo(4.2 * s, -0.8 * s);
      ctx.lineTo(8.0 * s, 0.3 * s);
      ctx.lineTo(4.1 * s, 1.2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.restore();
    });
  }

  private drawButterflies(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number, state: LoginCanvasState): void {
    const paletteMap = {
      blue: { main: "#8cc6e6", edge: "#4f8bb0" },
      cream: { main: "#f6e49e", edge: "#c9a648" },
      peach: { main: "#f4c4ba", edge: "#c98476" },
    };
    this.animals.butterflies.forEach((bf, idx) => {
      if (dt > 0) {
        bf.phase += dt * bf.speed;
        bf.wingPhase += dt * 12;
      }
      // Butterflies softly drift & dance around active cursor
      const followGain = idx === 0 ? 0.22 : idx === 1 ? 0.12 : 0.08;
      const biasX = state.pointerActive ? (state.pointerNx - bf.cnx) * followGain : 0;
      const biasY = state.pointerActive ? (state.pointerNy - bf.cny) * followGain : 0;
      const bx = (bf.cnx + biasX + Math.sin(bf.phase) * bf.rnx) * w;
      const by = (bf.cny + biasY + Math.sin(bf.phase * 2) * bf.rny) * h;
      const dir = Math.cos(bf.phase) >= 0 ? 1 : -1;
      const flap = Math.abs(Math.cos(bf.wingPhase));
      const pal = paletteMap[bf.color];

      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.translate(bx, by);
      ctx.rotate(dir * 0.24 + Math.sin(bf.phase * 2) * 0.18);
      const wScale = 0.24 + 0.76 * flap;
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

  private drawDust(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.dustPuffs.length - 1; i >= 0; i -= 1) {
      const d = this.dustPuffs[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.r += dt * 4.2;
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

  private drawMusicNotes(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save();
    ctx.font = '14px "PingFang SC", "Microsoft YaHei", serif';
    for (let i = this.musicNotes.length - 1; i >= 0; i -= 1) {
      const n = this.musicNotes[i];
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      n.life -= dt * 0.48;
      if (n.life <= 0) {
        this.musicNotes.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `rgba(8, 111, 96, ${(n.life * 0.85).toFixed(3)})`;
      ctx.fillText(n.symbol, n.x, n.y);
    }
    ctx.restore();
  }

  private drawClickPetals(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.clickPetals.length - 1; i >= 0; i -= 1) {
      const p = this.clickPetals[i];
      p.vy += 32 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.life -= dt * 0.82;
      if (p.life <= 0) {
        this.clickPetals.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.74, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawAmbientMotes(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number, s: number): void {
    for (const p of this.pollen) {
      p.ny -= p.speedY * dt;
      if (p.ny < 0.08) {
        p.ny = 0.84;
        p.nx = Math.random();
      }
      const px = p.nx * w + Math.sin(this.time * 0.85 + p.phase) * 14 * s;
      const py = p.ny * h;
      const twinkle = 0.5 + 0.5 * Math.sin(this.time * 2.2 + p.phase);
      ctx.fillStyle = `rgba(236, 200, 88, ${(p.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, p.r * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = "rgba(255, 254, 248, 0.72)";
    ctx.lineWidth = 0.85;
    for (const d of this.dandelions) {
      d.nx += d.vx * dt;
      if (d.nx > 1.06) {
        d.nx = -0.05;
        d.ny = 0.44 + Math.random() * 0.36;
      }
      const dx = d.nx * w;
      const dy = d.ny * h + Math.sin(this.time * 1.6 + d.phase) * 10 * s;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx - 2 * s, dy + 6 * s);
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 254, 248, 0.84)";
      ctx.beginPath();
      ctx.arc(dx, dy, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
