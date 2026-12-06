import React, { useEffect, useRef } from "react";
import { readCssColor } from "@/lib/cssTokens";
import { prefersReducedMotion } from "./soundFx";

export type MeadowMood = "idle" | "excited" | "celebrate";

interface MeadowCanvasProps {
  mood?: MeadowMood;
  /** 递增即可触发一次礼花花瓣迸散与小动物欢跳（如点名选中时） */
  celebrateSignal?: number;
  /** 用户点击草地/小动物时回调（可衔接轻鸟鸣音效） */
  onInteract?: () => void;
  className?: string;
}

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vrot: number;
  col: string;
  life: number;
}

interface Bunny {
  x: number;
  yRatio: number;
  dir: number;
  minX: number;
  maxX: number;
  speed: number;
  hop: number;
  pause: number;
  coat: string;
}

interface MeadowState {
  time: number;
  petals: Petal[];
  notes: Array<{ x: number; y: number; vy: number; life: number; text?: string; col?: string }>;
  dust: Array<{ x: number; y: number; r: number; vx: number; vy: number; life: number }>;
  ripples: Array<{ x: number; y: number; r: number; maxR: number; life: number }>;
  petCooldown: Record<string, number>;
  bunnies: Bunny[];
  fox: { x: number; dir: number; speed: number; stride: number; pause: number };
  fawn: { x: number; dir: number; speed: number; stride: number; grazing: boolean; timer: number };
  lamb: { x: number; dir: number; speed: number; stride: number; grazing: boolean; timer: number };
  chicks: { x: number; dir: number; speed: number; waddle: number };
  hedgehog: { x: number; dir: number; speed: number; leg: number };
  butterflies: Array<{ cx: number; cy: number; rx: number; ry: number; phase: number; speed: number; color: string; edge: string }>;
  flowers: Array<{ x: number; yRatio: number; size: number; phase: number; kind: number }>;
  tufts: Array<{ x: number; yRatio: number; h: number; phase: number }>;
  dandelions: Array<{ x: number; y: number; vx: number; phase: number }>;
  bird: { hop: number; singTimer: number };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function createInitialState(): MeadowState {
  const flowers = Array.from({ length: 30 }, (_, idx) => ({
    x: 0.03 + ((idx * 0.033 + (idx % 3) * 0.011) % 0.94),
    yRatio: 0.56 + ((idx * 17) % 36) / 100,
    size: 2.6 + (idx % 3) * 0.75,
    phase: idx * 0.9,
    kind: idx % 4,
  }));
  const tufts = Array.from({ length: 42 }, (_, idx) => ({
    x: 0.02 + ((idx * 0.024 + (idx % 4) * 0.008) % 0.96),
    yRatio: 0.53 + ((idx * 23) % 42) / 100,
    h: 7 + (idx % 4) * 2.4,
    phase: idx * 0.7,
  }));
  const dandelions = Array.from({ length: 8 }, (_, idx) => ({
    x: (idx * 0.13 + 0.07) % 1,
    y: 0.18 + (idx % 4) * 0.14,
    vx: 0.014 + (idx % 3) * 0.006,
    phase: idx * 1.1,
  }));

  return {
    time: 0,
    petals: [],
    notes: [],
    dust: [],
    ripples: [],
    petCooldown: {},
    bunnies: [
      { x: 0.25, yRatio: 0.78, dir: 1, minX: 0.08, maxX: 0.48, speed: 0.044, hop: 0, pause: 0.5, coat: "#FFFDF8" },
      { x: 0.72, yRatio: 0.82, dir: -1, minX: 0.52, maxX: 0.9, speed: 0.048, hop: 1.8, pause: 0, coat: "#EBD6BC" },
    ],
    fox: { x: 0.48, dir: 1, speed: 0.056, stride: 0, pause: 0.8 },
    fawn: { x: 0.18, dir: 1, speed: 0.026, stride: 0, grazing: false, timer: 2.4 },
    lamb: { x: 0.84, dir: -1, speed: 0.018, stride: 0.6, grazing: true, timer: 2.0 },
    chicks: { x: 0.79, dir: -1, speed: 0.032, waddle: 0 },
    hedgehog: { x: 0.4, dir: 1, speed: 0.022, leg: 0 },
    butterflies: [
      { cx: 0.26, cy: 0.3, rx: 0.08, ry: 0.12, phase: 0.5, speed: 0.72, color: "#F6E49E", edge: "#C9A648" },
      { cx: 0.62, cy: 0.24, rx: 0.09, ry: 0.11, phase: 2.6, speed: 0.62, color: "#8CC6E6", edge: "#4F8BB0" },
      { cx: 0.82, cy: 0.34, rx: 0.07, ry: 0.1, phase: 4.1, speed: 0.56, color: "#F4C4BA", edge: "#C98476" },
    ],
    flowers,
    tufts,
    dandelions,
    bird: { hop: 0, singTimer: 1.5 },
  };
}

/**
 * 玉露晨光林间草地交互画布（纯 Canvas2D，自适应宽屏缩放）
 * 用于随机点名等课堂大屏舞台底部，动物与景物按画布尺寸等比缩放，支持 mood 联动、点击花瓣彩蛋与 prefers-reduced-motion。
 */
export const MeadowCanvas: React.FC<MeadowCanvasProps> = ({
  mood = "idle",
  celebrateSignal = 0,
  onInteract,
  className = "",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<MeadowState>(createInitialState());
  const moodRef = useRef<MeadowMood>(mood);
  const sizeRef = useRef({ w: 1280, h: 190 });
  const pointerRef = useRef({ nx: 0.5, ny: 0.5, active: false });
  const paletteRef = useRef({
    primary: "#086F60",
    leaf: "#52A475",
    fawn: "#C98E5B",
    amber: "#C9A834",
    terracotta: "#C97230",
    dawn: "#FAF7EC",
    ink: "#142B27",
  });

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  const spawnPetals = (cx: number, cy: number, count: number) => {
    const pal = paletteRef.current;
    const cols = [pal.leaf, pal.primary, pal.amber, pal.fawn, "#F6C8B8"];
    const st = stateRef.current;
    st.ripples.push({ x: cx, y: cy, r: 6, maxR: 56, life: 1 });
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 34 + Math.random() * 64;
      st.petals.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 42,
        r: 3.4 + Math.random() * 2.6,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 4.2,
        col: cols[i % cols.length],
        life: 1,
      });
    }
    st.bunnies.forEach((b) => {
      b.pause = 0;
      b.hop = 0.25;
    });
    st.bird.hop = 1;
    st.notes.push({ x: sizeRef.current.w * 0.875, y: sizeRef.current.h * 0.34, vy: -24, life: 1 });
  };

  useEffect(() => {
    if (celebrateSignal <= 0) return;
    const { w, h } = sizeRef.current;
    spawnPetals(w * 0.5, h * 0.2, 24);
    spawnPetals(w * 0.24, h * 0.32, 12);
    spawnPetals(w * 0.76, h * 0.32, 12);
  }, [celebrateSignal]);

  useEffect(() => {
    paletteRef.current = {
      primary: readCssColor("--ws-color-primary"),
      leaf: readCssColor("--ws-color-leaf"),
      fawn: readCssColor("--ws-color-fawn"),
      amber: readCssColor("--ws-color-amber-warm"),
      terracotta: readCssColor("--ws-color-terracotta"),
      dawn: readCssColor("--ws-color-dawn"),
      ink: readCssColor("--ws-color-text"),
    };

    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      return;
    }
    if (!ctx) return;

    const reduced = prefersReducedMotion();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, rect.width || 1280);
      const h = Math.max(120, rect.height || 190);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { w, h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(resize);
      ro.observe(canvas);
    } else {
      window.addEventListener("resize", resize);
    }

    const drawBushCluster = (cx: number, cy: number, s: number, flip: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(flip, 1);
      // Warm trunk sapling + leafy silhouette framing corners
      ctx.strokeStyle = "#8C6848";
      ctx.lineWidth = 4.2 * s;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 12 * s);
      ctx.quadraticCurveTo(6 * s, -22 * s, 14 * s, -54 * s);
      ctx.stroke();

      const puffs: Array<[number, number, number, string]> = [
        [8, -56, 22, "rgba(72, 152, 102, 0.88)"],
        [24, -46, 17, "rgba(104, 182, 122, 0.9)"],
        [-6, -46, 16, "rgba(42, 122, 86, 0.86)"],
        [14, -68, 15, "rgba(136, 204, 134, 0.88)"],
      ];
      puffs.forEach(([px, py, pr, col]) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(px * s, py * s, pr * s, 0, Math.PI * 2);
        ctx.fill();
      });

      // Soft foreground bush
      ctx.fillStyle = "rgba(92, 162, 104, 0.92)";
      ctx.beginPath();
      ctx.arc(-8 * s, 6 * s, 16 * s, 0, Math.PI * 2);
      ctx.arc(8 * s, 8 * s, 18 * s, 0, Math.PI * 2);
      ctx.arc(24 * s, 10 * s, 13 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawFrame = (dt: number) => {
      const st = stateRef.current;
      const pal = paletteRef.current;
      const { w, h } = sizeRef.current;
      const s = clamp(Math.min(w / 1020, h / 140), 0.86, 1.48);
      const activeMood = moodRef.current;
      const boost = activeMood === "excited" ? 2.4 : activeMood === "celebrate" ? 1.55 : 1.0;
      const effectiveDt = reduced ? 0 : dt;
      st.time += effectiveDt;

      ctx.clearRect(0, 0, w, h);

      // 1. Far misty rolling hill
      ctx.beginPath();
      ctx.moveTo(0, h * 0.44);
      ctx.bezierCurveTo(w * 0.22, h * 0.22, w * 0.48, h * 0.44, w * 0.74, h * 0.28);
      ctx.bezierCurveTo(w * 0.88, h * 0.22, w * 0.95, h * 0.32, w, h * 0.36);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = "rgba(164, 208, 178, 0.48)";
      ctx.fill();

      // 2. Rustic wooden fence on right hillside
      ctx.save();
      ctx.strokeStyle = "rgba(154, 128, 98, 0.44)";
      ctx.lineWidth = 1.6 * s;
      ctx.lineCap = "round";
      const fenceStart = w * 0.76;
      const fenceEnd = w * 0.93;
      const posts = 5;
      for (let i = 0; i <= posts; i += 1) {
        const px = fenceStart + ((fenceEnd - fenceStart) * i) / posts;
        const py = h * (0.34 + Math.sin((i / posts) * Math.PI) * 0.03);
        ctx.beginPath();
        ctx.moveTo(px, py - 10 * s);
        ctx.lineTo(px, py + 5 * s);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(fenceStart, h * 0.3);
      ctx.lineTo(fenceEnd, h * 0.3);
      ctx.moveTo(fenceStart, h * 0.35);
      ctx.lineTo(fenceEnd, h * 0.35);
      ctx.stroke();
      ctx.restore();

      // 3. Corner botanical saplings framing left & right edges (wide screens look cohesive & storybook-like!)
      drawBushCluster(w * 0.045, h * 0.56, s * 0.92, 1);
      drawBushCluster(w * 0.955, h * 0.58, s * 0.86, -1);

      // 4. Foreground sunlit meadow
      ctx.beginPath();
      ctx.moveTo(0, h * 0.52);
      ctx.bezierCurveTo(w * 0.26, h * 0.38, w * 0.62, h * 0.52, w, h * 0.43);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, h * 0.38, 0, h);
      grad.addColorStop(0, "rgba(146, 202, 140, 0.94)");
      grad.addColorStop(0.55, "rgba(112, 174, 114, 0.97)");
      grad.addColorStop(1, "rgba(82, 146, 94, 0.99)");
      ctx.fillStyle = grad;
      ctx.fill();

      // Warm sunlit pool in meadow center
      const pool = ctx.createRadialGradient(w * 0.5, h * 0.7, 16, w * 0.5, h * 0.72, w * 0.38);
      pool.addColorStop(0, "rgba(255, 250, 214, 0.32)");
      pool.addColorStop(1, "rgba(255, 250, 214, 0)");
      ctx.fillStyle = pool;
      ctx.fillRect(0, h * 0.38, w, h * 0.62);

      // 5. Grass tufts & wildflowers (gently part around hovered cursor)
      const ptr = pointerRef.current;
      const ptrX = ptr.nx * w;
      const ptrY = ptr.ny * h;
      const isBlink = (seed: number) => {
        const c = (st.time + seed) % 4.3;
        return c > 4.14 && c < 4.28;
      };
      ctx.lineCap = "round";
      for (const tuft of st.tufts) {
        const tx = tuft.x * w;
        const ty = tuft.yRatio * h;
        let bend = 0;
        if (ptr.active && !reduced) {
          const dx = tx - ptrX;
          const dy = ty - ptrY;
          const dist = Math.hypot(dx, dy);
          if (dist < 76 * s && dist > 1) {
            bend = ((1 - dist / (76 * s)) * 12 * s) * (dx >= 0 ? 1 : -1);
          }
        }
        const sway = Math.sin(st.time * 1.9 + tuft.phase) * 2.4 * s + bend;
        ctx.strokeStyle = "rgba(32, 98, 68, 0.38)";
        ctx.lineWidth = 1.2 * s;
        for (let b = -1; b <= 1; b += 1) {
          ctx.beginPath();
          ctx.moveTo(tx + b * 1.6 * s, ty);
          ctx.quadraticCurveTo(tx + b * 3.2 * s + sway * 0.5, ty - tuft.h * s * 0.55, tx + b * 4.6 * s + sway, ty - tuft.h * s);
          ctx.stroke();
        }
      }

      for (const fl of st.flowers) {
        const fx = fl.x * w;
        const fy = fl.yRatio * h;
        const sw = Math.sin(st.time * 1.6 + fl.phase) * 1.6 * s;
        const r = fl.size * s;
        ctx.fillStyle = fl.kind === 0 ? "#FFFDF4" : fl.kind === 1 ? "#F5E284" : fl.kind === 2 ? "#F5C9C2" : "#B6D6F2";
        ctx.beginPath();
        ctx.arc(fx + sw, fy, r, 0, Math.PI * 2);
        ctx.fill();
        if (fl.kind === 0) {
          ctx.fillStyle = pal.amber;
          ctx.beginPath();
          ctx.arc(fx + sw, fy, r * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 6. Fluffy Meadow Lamb (right hill)
      const lm = st.lamb;
      if (effectiveDt > 0) {
        lm.timer -= effectiveDt;
        if (lm.timer <= 0) {
          lm.grazing = !lm.grazing && activeMood === "idle";
          lm.timer = lm.grazing ? 2.6 + Math.random() * 2.5 : 3.6 + Math.random() * 3;
        }
        if (activeMood !== "idle") lm.grazing = false;
        if (!lm.grazing) {
          lm.x += lm.dir * lm.speed * boost * effectiveDt;
          lm.stride += effectiveDt * 6 * boost;
          if (lm.x > 0.9) lm.dir = -1;
          if (lm.x < 0.68) lm.dir = 1;
        }
      }
      {
        const x = lm.x * w;
        const y = h * 0.58;
        const bounce = lm.grazing ? 0 : Math.abs(Math.sin(lm.stride)) * 1.6 * s;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(lm.dir, 1);
        ctx.fillStyle = "rgba(24, 58, 42, 0.16)";
        ctx.beginPath();
        ctx.ellipse(0, 2 * s, 12 * s, 3 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        [[-5, 0], [5, 0]].forEach(([lx]) => {
          ctx.strokeStyle = "#5c4b40";
          ctx.lineWidth = 2.1 * s;
          ctx.beginPath();
          ctx.moveTo(lx * s, -6 * s);
          ctx.lineTo(lx * s, 2 * s);
          ctx.stroke();
        });
        ctx.fillStyle = "#FCF9F0";
        ctx.beginPath();
        ctx.arc(-5 * s, -10 * s - bounce, 6.2 * s, 0, Math.PI * 2);
        ctx.arc(0, -12 * s - bounce, 7 * s, 0, Math.PI * 2);
        ctx.arc(5 * s, -10 * s - bounce, 6.2 * s, 0, Math.PI * 2);
        ctx.fill();
        const hy = (lm.grazing ? -5.5 : -11.5) * s - bounce;
        ctx.fillStyle = "#6c584c";
        ctx.beginPath();
        ctx.ellipse(10 * s, hy, 4.4 * s, 3.6 * s, lm.grazing ? 0.5 : 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(11.4 * s, hy - 0.6 * s, 1.0 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. Spotted Baby Fawn (scaled cleanly with s!)
      const fn = st.fawn;
      if (effectiveDt > 0) {
        fn.timer -= effectiveDt;
        if (fn.timer <= 0) {
          fn.grazing = !fn.grazing && activeMood === "idle";
          fn.timer = fn.grazing ? 2.6 + Math.random() * 2.2 : 3.8 + Math.random() * 3.2;
        }
        if (activeMood !== "idle") fn.grazing = false;
        if (!fn.grazing) {
          fn.x += fn.dir * fn.speed * boost * effectiveDt;
          fn.stride += effectiveDt * 6.5 * boost;
          if (fn.x > 0.36) fn.dir = -1;
          if (fn.x < 0.1) fn.dir = 1;
        }
      }
      {
        const x = fn.x * w;
        const y = h * 0.66;
        const swing = fn.grazing ? 0 : Math.sin(fn.stride) * 0.4;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(fn.dir, 1);
        ctx.fillStyle = "rgba(24, 58, 42, 0.18)";
        ctx.beginPath();
        ctx.ellipse(0, 2 * s, 16 * s, 3.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        [[-8, -swing], [7, swing], [-5, swing], [9, -swing]].forEach(([lx, a]) => {
          ctx.save();
          ctx.translate(lx * s, -12 * s);
          ctx.rotate(a);
          ctx.strokeStyle = "#A97349";
          ctx.lineWidth = 2.4 * s;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, 14 * s);
          ctx.stroke();
          ctx.restore();
        });
        ctx.fillStyle = pal.fawn;
        ctx.beginPath();
        ctx.ellipse(0, -14.5 * s, 14.5 * s, 7.6 * s, -0.04, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255, 248, 236, 0.9)";
        [[-5, -17], [0, -18.5], [5, -17]].forEach(([dx, dy]) => {
          ctx.beginPath();
          ctx.arc(dx * s, dy * s, 1.35 * s, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.save();
        ctx.translate(11 * s, -17 * s);
        ctx.rotate(fn.grazing ? 0.92 : 0.04);
        ctx.strokeStyle = pal.fawn;
        ctx.lineWidth = 5 * s;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(4.5 * s, -12 * s);
        ctx.stroke();
        ctx.fillStyle = pal.fawn;
        ctx.beginPath();
        ctx.ellipse(7.5 * s, -14.5 * s, 5.8 * s, 4.2 * s, 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(3.6 * s, -17.5 * s);
        ctx.rotate(-0.35 + Math.sin(st.time * 3.1) * 0.08);
        ctx.beginPath();
        ctx.ellipse(0, -2 * s, 2.1 * s, 4.8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (isBlink(0.6)) {
          ctx.strokeStyle = pal.ink;
          ctx.lineWidth = 1.1 * s;
          ctx.beginPath();
          ctx.moveTo(8.3 * s, -15.2 * s);
          ctx.lineTo(10.5 * s, -15.2 * s);
          ctx.stroke();
        } else {
          ctx.fillStyle = pal.ink;
          ctx.beginPath();
          ctx.arc(9.4 * s, -15.2 * s, 1.2 * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.restore();
      }

      // 8. Playful Red Fox (scaled with s!)
      const fx = st.fox;
      if (effectiveDt > 0) {
        if (fx.pause > 0 && activeMood === "idle") {
          fx.pause -= effectiveDt;
        } else {
          fx.x += fx.dir * fx.speed * boost * effectiveDt;
          fx.stride += effectiveDt * 9.5 * boost;
          if (Math.random() < effectiveDt * 0.25 && activeMood === "idle") {
            fx.pause = 1.4 + Math.random() * 1.8;
          }
          if (fx.x > 0.72) fx.dir = -1;
          if (fx.x < 0.28) fx.dir = 1;
        }
      }
      {
        const x = fx.x * w;
        const y = h * 0.72;
        const running = !(fx.pause > 0 && activeMood === "idle");
        const bounce = running ? Math.abs(Math.sin(fx.stride)) * 4.2 * s : 0;
        const legSwing = running ? Math.sin(fx.stride) * 0.55 : 0;
        ctx.save();
        ctx.translate(x, y - bounce);
        ctx.scale(fx.dir, 1);
        ctx.fillStyle = "rgba(24, 58, 42, 0.17)";
        ctx.beginPath();
        ctx.ellipse(0, 3 * s + bounce, 14 * s, 3.2 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Flowing white-tipped tail
        ctx.save();
        ctx.translate(-11 * s, -8 * s);
        ctx.rotate(Math.sin(st.time * (running ? 10 : 3.2)) * 0.16 - 0.1);
        ctx.fillStyle = pal.terracotta;
        ctx.beginPath();
        ctx.ellipse(-8.5 * s, 0, 10.5 * s, 4.2 * s, -0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFF8EE";
        ctx.beginPath();
        ctx.arc(-16.5 * s, -1.6 * s, 3.4 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        // Legs
        [[-6, legSwing], [7, -legSwing]].forEach(([lx, a]) => {
          ctx.save();
          ctx.translate(lx * s, -6 * s);
          ctx.rotate(a);
          ctx.strokeStyle = "#3c2a22";
          ctx.lineWidth = 2.1 * s;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, 8.5 * s);
          ctx.stroke();
          ctx.restore();
        });
        ctx.fillStyle = "#DF7C3D";
        ctx.beginPath();
        ctx.ellipse(0, -8.5 * s, 11.5 * s, 5.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(11 * s, -13.5 * s, 5.6 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(7.5 * s, -18 * s);
        ctx.lineTo(10 * s, -24.5 * s);
        ctx.lineTo(13.5 * s, -18 * s);
        ctx.fill();
        ctx.fillStyle = "#FFF8EE";
        ctx.beginPath();
        ctx.ellipse(12.5 * s, -11 * s, 3.8 * s, 2.2 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.ink;
        ctx.beginPath();
        ctx.arc(13 * s, -14.2 * s, 1.2 * s, 0, Math.PI * 2);
        ctx.arc(16.6 * s, -12.8 * s, 1.2 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 9. Waddling Hedgehog (foreground)
      const hg = st.hedgehog;
      if (effectiveDt > 0) {
        hg.x += hg.dir * hg.speed * boost * effectiveDt;
        hg.leg += effectiveDt * 9.5 * boost;
        if (hg.x > 0.62) hg.dir = -1;
        if (hg.x < 0.24) hg.dir = 1;
      }
      {
        const x = hg.x * w;
        const y = h * 0.87;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(hg.dir, 1);
        ctx.fillStyle = "rgba(24, 58, 42, 0.16)";
        ctx.beginPath();
        ctx.ellipse(0, 2 * s, 10 * s, 2.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#7D624C";
        ctx.beginPath();
        ctx.arc(-1 * s, -4.5 * s, 8 * s, Math.PI, 0);
        ctx.lineTo(7 * s, -1 * s);
        ctx.lineTo(-9 * s, -1 * s);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#F3E1C8";
        ctx.beginPath();
        ctx.ellipse(6.5 * s, -4 * s, 5.2 * s, 3.8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.ink;
        ctx.beginPath();
        ctx.arc(8.2 * s, -5 * s, 1.05 * s, 0, Math.PI * 2);
        ctx.arc(11.6 * s, -4 * s, 1.2 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 10. Hopping Meadow Bunnies (with dust puffs on landing!)
      st.bunnies.forEach((b) => {
        if (effectiveDt > 0) {
          if (b.pause > 0 && activeMood === "idle") {
            b.pause -= effectiveDt;
          } else {
            const prevSin = Math.sin(b.hop);
            b.x += b.dir * b.speed * boost * effectiveDt;
            b.hop += effectiveDt * 6.2 * boost;
            if (prevSin > 0 && Math.sin(b.hop) <= 0 && st.dust.length < 18) {
              st.dust.push({ x: b.x * w, y: b.yRatio * h, r: 2.2 * s, vx: -b.dir * 12, vy: -8, life: 1 });
              if (activeMood === "idle" && Math.random() < 0.3) {
                b.pause = 0.9 + Math.random() * 1.4;
              }
            }
            if (b.x > b.maxX) b.dir = -1;
            if (b.x < b.minX) b.dir = 1;
          }
        }
        const bx = b.x * w;
        const by = b.yRatio * h;
        const isHopping = !(b.pause > 0 && activeMood === "idle");
        const lift = isHopping ? Math.max(0, Math.sin(b.hop)) * 11 * s : 0;
        const stretchY = isHopping ? 1 + (Math.sin(b.hop) > 0 ? Math.sin(b.hop) * 0.12 : -0.07) : 1;
        const squashX = 1 / Math.sqrt(stretchY);
        ctx.save();
        ctx.translate(bx, by - lift);
        ctx.scale(b.dir * squashX, stretchY);
        ctx.fillStyle = "rgba(24, 58, 42, 0.16)";
        ctx.beginPath();
        ctx.ellipse(0, 3 * s + lift, 9 * s, 2.4 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.coat;
        ctx.strokeStyle = "rgba(104, 88, 72, 0.4)";
        ctx.lineWidth = 0.8 * s;
        ctx.beginPath();
        ctx.ellipse(0, -4.5 * s, 8.2 * s, 6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(7 * s, -8 * s, 4.6 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(5.2 * s, -15 * s, 1.8 * s, 5.4 * s, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(-8 * s, -3.5 * s, 2.8 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.ink;
        ctx.beginPath();
        ctx.arc(8.6 * s, -8.6 * s, 1.1 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 11. Fluffy Yellow Chick Parade
      const ck = st.chicks;
      if (effectiveDt > 0) {
        ck.x += ck.dir * ck.speed * boost * effectiveDt;
        ck.waddle += effectiveDt * 10.5 * boost;
        if (ck.x > 0.91) ck.dir = -1;
        if (ck.x < 0.62) ck.dir = 1;
      }
      for (let i = 0; i < 3; i += 1) {
        const cx = ck.x * w - ck.dir * i * 16 * s;
        const cy = h * 0.8 + Math.sin(ck.waddle + i * 0.9) * 1.8 * s;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(ck.dir, 1);
        ctx.fillStyle = "#F5D962";
        ctx.beginPath();
        ctx.arc(0, -4 * s, 4.6 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.terracotta;
        ctx.beginPath();
        ctx.moveTo(4.2 * s, -4.4 * s);
        ctx.lineTo(6.8 * s, -3.4 * s);
        ctx.lineTo(4.2 * s, -2.4 * s);
        ctx.fill();
        ctx.fillStyle = pal.ink;
        ctx.beginPath();
        ctx.arc(2.1 * s, -5 * s, 0.9 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 12. Perched Songbird on right fence post
      if (effectiveDt > 0) {
        st.bird.hop = Math.max(0, st.bird.hop - effectiveDt * 3);
        st.bird.singTimer -= effectiveDt;
        if (st.bird.singTimer <= 0) {
          st.bird.singTimer = activeMood === "celebrate" ? 0.9 : 3.4 + Math.random() * 2.8;
          st.notes.push({ x: w * 0.86, y: h * 0.24, vy: -20, life: 1 });
        }
      }
      {
        const bx = w * 0.86;
        const by = h * 0.27 - Math.sin(st.bird.hop * Math.PI) * 8 * s;
        ctx.save();
        ctx.translate(bx, by);
        ctx.fillStyle = pal.leaf;
        ctx.beginPath();
        ctx.ellipse(0, 0, 6.4 * s, 4.6 * s, -0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFF9EC";
        ctx.beginPath();
        ctx.arc(2.8 * s, -1.2 * s, 1.8 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.ink;
        ctx.beginPath();
        ctx.arc(3.2 * s, -1.3 * s, 0.95 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.amber;
        ctx.beginPath();
        ctx.moveTo(6 * s, -1.6 * s);
        ctx.lineTo(9.4 * s, -0.6 * s);
        ctx.lineTo(6 * s, 0.6 * s);
        ctx.fill();
        ctx.restore();
      }

      // Drifting dandelion seeds
      ctx.strokeStyle = "rgba(255, 254, 248, 0.72)";
      ctx.lineWidth = 0.9;
      for (const d of st.dandelions) {
        if (effectiveDt > 0) {
          d.x += d.vx * effectiveDt;
          if (d.x > 1.05) d.x = -0.04;
        }
        const dx = d.x * w;
        const dy = d.y * h + Math.sin(st.time * 1.6 + d.phase) * 8 * s;
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.lineTo(dx - 2 * s, dy + 6 * s);
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 254, 248, 0.85)";
        ctx.beginPath();
        ctx.arc(dx, dy, 2.2 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      // Interactive petting detection when cursor glides near critters
      if (effectiveDt > 0) {
        for (const k of Object.keys(st.petCooldown)) {
          st.petCooldown[k] = Math.max(0, st.petCooldown[k] - effectiveDt);
        }
        if (ptr.active) {
          const hitR = 44 * s;
          const tryPet = (key: string, ax: number, ay: number, text: string, col: string, fn: () => void) => {
            if ((st.petCooldown[key] ?? 0) > 0) return;
            if (Math.hypot(ptrX - ax, ptrY - ay) <= hitR) {
              st.petCooldown[key] = 1.5;
              st.notes.push({ x: ax, y: ay - 22 * s, vy: -24, life: 1, text, col });
              st.ripples.push({ x: ax, y: ay - 6 * s, r: 4, maxR: 32 * s, life: 0.85 });
              fn();
            }
          };
          tryPet("fawn", fn.x * w, h * 0.62, "♥", "#D98A5C", () => { fn.grazing = false; fn.timer = 2.4; });
          tryPet("fox", fx.x * w, h * 0.68, "✦", "#E07A5F", () => { fx.pause = 0; });
          st.bunnies.forEach((b, idx) => {
            tryPet(`bunny-${idx}`, b.x * w, b.yRatio * h - 6 * s, "♥", "#E07A5F", () => { b.pause = 0; b.hop = 0.25; });
          });
          tryPet("bird", w * 0.86, h * 0.27, "♪", pal.primary, () => { st.bird.hop = 1; });
        }
      }

      // Soft click/pet ripple rings
      for (let i = st.ripples.length - 1; i >= 0; i -= 1) {
        const rp = st.ripples[i];
        if (effectiveDt > 0) {
          rp.r += (rp.maxR - rp.r) * Math.min(1, effectiveDt * 5);
          rp.life -= effectiveDt * 1.35;
        }
        if (rp.life <= 0) {
          st.ripples.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.strokeStyle = `rgba(255, 250, 224, ${(rp.life * 0.62).toFixed(3)})`;
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Floating musical notes & petting hearts/sparkles
      for (let i = st.notes.length - 1; i >= 0; i -= 1) {
        const n = st.notes[i];
        if (effectiveDt > 0) {
          n.y += n.vy * effectiveDt;
          n.x += Math.sin(st.time * 4 + i) * 8 * effectiveDt;
          n.life -= effectiveDt * 0.55;
        }
        if (n.life <= 0) {
          st.notes.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = clamp(n.life, 0, 1);
        ctx.fillStyle = n.col ?? pal.primary;
        ctx.font = `600 ${Math.round(13 * s)}px sans-serif`;
        ctx.fillText(n.text ?? "♪", n.x, n.y);
        ctx.restore();
      }

      // Dust puffs
      for (let i = st.dust.length - 1; i >= 0; i -= 1) {
        const dp = st.dust[i];
        if (effectiveDt > 0) {
          dp.x += dp.vx * effectiveDt;
          dp.y += dp.vy * effectiveDt;
          dp.r += effectiveDt * 4;
          dp.life -= effectiveDt * 1.8;
        }
        if (dp.life <= 0) {
          st.dust.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(250, 248, 236, ${(dp.life * 0.45).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, dp.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dancing Watercolor Butterflies (subtly curious about hovered cursor)
      st.butterflies.forEach((bf, bIdx) => {
        const t = st.time * bf.speed + bf.phase;
        const biasX = ptr.active ? (ptr.nx - bf.cx) * (bIdx === 0 ? 0.18 : 0.08) : 0;
        const biasY = ptr.active ? (ptr.ny - bf.cy) * (bIdx === 0 ? 0.14 : 0.06) : 0;
        const x = (bf.cx + biasX + Math.cos(t) * bf.rx) * w;
        const y = (bf.cy + biasY + Math.sin(t * 2.1) * bf.ry) * h;
        const flap = 0.3 + Math.abs(Math.sin(st.time * 10.5 + bf.phase)) * 0.7;
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = bf.color;
        ctx.strokeStyle = bf.edge;
        ctx.lineWidth = 0.7 * s;
        ctx.beginPath();
        ctx.ellipse(-4.2 * s, 0, 5.2 * s, 3.4 * s * flap, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(4.2 * s, 0, 5.2 * s, 3.4 * s * flap, 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      // Celebration & Click Petals
      for (let i = st.petals.length - 1; i >= 0; i -= 1) {
        const p = st.petals[i];
        if (effectiveDt > 0) {
          p.x += p.vx * effectiveDt;
          p.y += p.vy * effectiveDt;
          p.vy += 76 * effectiveDt;
          p.rot += p.vrot * effectiveDt;
          p.life -= effectiveDt * 0.8;
        }
        if (p.life <= 0) {
          st.petals.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = clamp(p.life, 0, 1);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.col;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r, p.r * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    if (reduced) {
      drawFrame(0);
      return () => {
        if (ro) ro.disconnect();
        else window.removeEventListener("resize", resize);
      };
    }

    let rafId = 0;
    let lastTs = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      drawFrame(dt);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", resize);
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerRef.current = {
      nx: (e.clientX - rect.left) / rect.width,
      ny: (e.clientY - rect.top) / rect.height,
      active: true,
    };
  };

  const handleMouseLeave = () => {
    pointerRef.current.active = false;
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    spawnPetals(e.clientX - rect.left, e.clientY - rect.top, 16);
    onInteract?.();
  };

  return (
    <canvas
      ref={canvasRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      className={className}
      aria-hidden="true"
      title="轻滑抚摸或轻点草地与林间小伙伴可互动"
    />
  );
};
