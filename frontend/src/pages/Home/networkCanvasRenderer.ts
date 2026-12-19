import { readCssColor } from "@/lib/cssTokens";
import { labels, layerNames, strongestConnections, widths } from "./digitModel";

export const STAGE_W = 1120;
export const STAGE_H = 400;

export const GRID_COLS = 5;
export const GRID_ROWS = 7;
export const GRID_ORIGIN_X = 32;
export const GRID_ORIGIN_Y = 104;
export const GRID_CELL_PITCH = 32;
export const GRID_TILE_SIZE = 25;
export const GRID_W = GRID_COLS * GRID_CELL_PITCH;
export const GRID_H = GRID_ROWS * GRID_CELL_PITCH;

const STAGE_MID_Y = GRID_ORIGIN_Y + GRID_H / 2; // 216
const HEADER_TITLE_Y = 26;
const HEADER_SUB_Y = 46;
const HEADER_BAR_Y = 58;
const GRID_CAPTION_Y = GRID_ORIGIN_Y + GRID_H + 26;

const LAYER_X = [
  GRID_ORIGIN_X + GRID_W / 2, // 112
  382,
  572,
  752,
  894, // output arrival node
];

const HEADER_X = [112, 382, 572, 752, 982];
const LAYER_SUBS = ["5 × 7 像素", "10 神经元", "8 神经元", "6 神经元", "3 候选数字"];

const OUTPUT_DIGIT_X = 922;
const OUTPUT_BAR_X = 952;
const OUTPUT_BAR_LEN = 90;
const OUTPUT_PCT_X = 1068;

export interface Point {
  x: number;
  y: number;
}

export interface SynapseEdge {
  bridge: number;
  source: number;
  target: number;
  strength: number;
}

export interface HoverTarget {
  layer: number; // 1..4 (hidden or output)
  index: number;
}

interface Ripple {
  x: number;
  y: number;
  rgb: [number, number, number];
  age: number;
  duration: number;
  maxRadius: number;
}

interface Comet {
  bridge: number;
  source: number;
  target: number;
  strength: number;
  progress: number;
  speed: number;
  tailLen: number;
}

export interface NetworkPalette {
  ink: [number, number, number];
  softInk: [number, number, number];
  muted: [number, number, number];
  surface: [number, number, number];
  layerRgb: [number, number, number][];
  goldRgb: [number, number, number];
  fontSans: string;
  fontMono: string;
}

export interface RenderInput {
  activations: number[][];
  scores: number[];
  prediction: number | null;
  layer: number;
  running: boolean;
  reduced: boolean;
  hoveredPixel: number | null;
  hoveredNode: HoverTarget | null;
}

export interface NetworkAnimState {
  elapsed: number;
  lastLayer: number;
  lastPixelsKey: string;
  waveX: number;
  pixelSpring: number[];
  nodeEnergy: number[][];
  nodeBounce: number[][];
  outputFill: number[];
  outputWinGlow: number[];
  comets: Comet[];
  ripples: Ripple[];
  spawnCarry: number[];
  edges: SynapseEdge[][];
}

function parseColorToRgb(raw: string, fallback: [number, number, number]): [number, number, number] {
  const value = raw.trim();
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    if (hex.length >= 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
  }
  const m = value.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return fallback;
}

function rgba(rgb: [number, number, number], alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(4)})`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function resolveNetworkPalette(): NetworkPalette {
  const primary = parseColorToRgb(readCssColor("--ws-color-primary"), [8, 111, 96]);
  const teal = parseColorToRgb(readCssColor("--ws-tag-teal"), [13, 148, 136]);
  const sky = parseColorToRgb(readCssColor("--ws-color-info"), [2, 132, 199]);
  const indigo = parseColorToRgb(readCssColor("--ws-color-indigo"), [79, 70, 229]);
  const ink = parseColorToRgb(readCssColor("--ws-color-text"), [30, 50, 46]);
  const softInk = parseColorToRgb(readCssColor("--ws-color-text-secondary"), [78, 97, 94]);
  const muted = parseColorToRgb(readCssColor("--ws-color-text-tertiary"), [115, 134, 130]);
  const surface = parseColorToRgb(readCssColor("--ws-color-surface"), [255, 255, 255]);
  const goldRgb = parseColorToRgb(readCssColor("--ws-color-amber-warm"), [201, 168, 52]);

  const rootStyle =
    typeof window !== "undefined" ? window.getComputedStyle(document.documentElement) : null;
  const fontSans =
    rootStyle?.getPropertyValue("--ws-font-sans").trim() ||
    '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif';
  const fontMono =
    rootStyle?.getPropertyValue("--ws-font-mono").trim() ||
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  return {
    ink,
    softInk,
    muted,
    surface,
    layerRgb: [primary, teal, sky, indigo, primary],
    goldRgb,
    fontSans,
    fontMono,
  };
}

// 预计算各层节点坐标，零运行时分配
export const NODE_POSITIONS: Point[][] = (() => {
  const inputPts: Point[] = [];
  for (let i = 0; i < GRID_COLS * GRID_ROWS; i++) {
    const row = Math.floor(i / GRID_COLS);
    const col = i % GRID_COLS;
    inputPts.push({
      x: GRID_ORIGIN_X + col * GRID_CELL_PITCH + GRID_CELL_PITCH / 2,
      y: GRID_ORIGIN_Y + row * GRID_CELL_PITCH + GRID_CELL_PITCH / 2,
    });
  }

  const hiddenSpans = [
    { count: widths[1], span: 244 }, // 10 nodes
    { count: widths[2], span: 204 }, // 8 nodes
    { count: widths[3], span: 164 }, // 6 nodes
  ];

  const hiddenLayers = hiddenSpans.map((cfg, idx) => {
    const startY = STAGE_MID_Y - cfg.span / 2;
    const step = cfg.count > 1 ? cfg.span / (cfg.count - 1) : 0;
    return Array.from({ length: cfg.count }, (_, i) => ({
      x: LAYER_X[idx + 1],
      y: startY + i * step,
    }));
  });

  const outputSpan = 148;
  const outputStep = outputSpan / (labels.length - 1);
  const outputPts = labels.map((_, i) => ({
    x: LAYER_X[4],
    y: STAGE_MID_Y - outputSpan / 2 + i * outputStep,
  }));

  return [inputPts, ...hiddenLayers, outputPts];
})();

function edgeEndpoints(bridge: number, source: number, target: number): [Point, Point] {
  const src = NODE_POSITIONS[bridge][source];
  const dst = NODE_POSITIONS[bridge + 1][target];
  if (bridge === 0) {
    // 从像素右边缘自然发出，避免穿过亮格内部
    return [{ x: src.x + GRID_TILE_SIZE / 2, y: src.y }, dst];
  }
  return [src, dst];
}

function cubicPoint(p0: Point, p3: Point, t: number): Point {
  const dx = (p3.x - p0.x) * 0.48;
  const c1x = p0.x + dx;
  const c1y = p0.y;
  const c2x = p3.x - dx;
  const c2y = p3.y;
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * c1x + 3 * mt * t2 * c2x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * c1y + 3 * mt * t2 * c2y + t2 * t * p3.y,
  };
}

function buildSynapses(activations: number[][]): SynapseEdge[][] {
  return strongestConnections(activations).map((list, bridge) =>
    list.map((e) => ({
      bridge,
      source: e.source,
      target: e.target,
      strength: e.strength,
    })),
  );
}

export function createNetworkAnimState(initial: RenderInput): NetworkAnimState {
  const pixels = initial.activations[0];
  return {
    elapsed: 0,
    lastLayer: initial.layer,
    lastPixelsKey: pixels.join(""),
    waveX: HEADER_X[initial.layer],
    pixelSpring: pixels.map((v) => (v ? 1 : 0)),
    nodeEnergy: NODE_POSITIONS.map((pts, l) =>
      pts.map((_, i) => (l <= initial.layer ? initial.activations[l]?.[i] ?? 0 : 0)),
    ),
    nodeBounce: NODE_POSITIONS.map((pts) => pts.map(() => 0)),
    outputFill: initial.scores.map((s) => (initial.layer === 4 && initial.prediction !== null ? s : 0)),
    outputWinGlow: labels.map((d) => (initial.layer === 4 && initial.prediction === d ? 1 : 0)),
    comets: [],
    ripples: [],
    spawnCarry: [0, 0, 0, 0],
    edges: buildSynapses(initial.activations),
  };
}

export function hitTestNetworkNode(stageX: number, stageY: number): HoverTarget | null {
  // 检查隐藏层 1..3
  for (let l = 1; l <= 3; l++) {
    const pts = NODE_POSITIONS[l];
    for (let i = 0; i < pts.length; i++) {
      const dx = stageX - pts[i].x;
      const dy = stageY - pts[i].y;
      if (dx * dx + dy * dy <= 18 * 18) {
        return { layer: l, index: i };
      }
    }
  }
  // 检查输出层整行区域
  const outPts = NODE_POSITIONS[4];
  for (let i = 0; i < outPts.length; i++) {
    if (
      stageX >= LAYER_X[4] - 18 &&
      stageX <= OUTPUT_PCT_X + 26 &&
      Math.abs(stageY - outPts[i].y) <= 28
    ) {
      return { layer: 4, index: i };
    }
  }
  return null;
}

export function emitPixelRipple(
  state: NetworkAnimState,
  pixelIndex: number,
  palette: NetworkPalette,
) {
  const pt = NODE_POSITIONS[0][pixelIndex];
  if (!pt) return;
  state.ripples.push({
    x: pt.x,
    y: pt.y,
    rgb: palette.layerRgb[0],
    age: 0,
    duration: 0.58,
    maxRadius: 24,
  });
}

function spawnBridgeComets(
  state: NetworkAnimState,
  bridge: number,
  activations: number[][],
  count: number,
  burst: boolean,
) {
  const pool = state.edges[bridge];
  if (!pool || pool.length === 0) return;

  // 按源激活值 * 权重强度排序，只挑最清晰的主通路发彗星，避免画面杂乱
  const weighted = pool
    .map((e) => ({
      edge: e,
      score: (activations[bridge]?.[e.source] ?? 0) * e.strength,
    }))
    .filter((item) => item.score > 0.08)
    .sort((a, b) => b.score - a.score);

  if (weighted.length === 0) return;
  const topSlice = weighted.slice(0, Math.min(weighted.length, bridge === 0 ? 12 : 10));

  for (let k = 0; k < count; k++) {
    const pickIdx = burst
      ? k % topSlice.length
      : Math.floor(Math.random() * topSlice.length);
    const chosen = topSlice[pickIdx].edge;
    state.comets.push({
      bridge,
      source: chosen.source,
      target: chosen.target,
      strength: chosen.strength,
      progress: burst ? -(k * 0.055) : 0,
      speed: 0.72 + chosen.strength * 0.32 + Math.random() * 0.14,
      tailLen: 0.17 + chosen.strength * 0.07,
    });
  }
}

export function stepNetworkAnimation(
  state: NetworkAnimState,
  input: RenderInput,
  palette: NetworkPalette,
  rawDt: number,
) {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  state.elapsed += dt;

  const pixels = input.activations[0];
  const pixelsKey = pixels.join("");
  const empty = input.prediction === null;

  // 像素图案变更时更新权重连接表，并在新点亮的像素处触发轻微涟漪
  if (pixelsKey !== state.lastPixelsKey) {
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] === 1 && state.lastPixelsKey[i] === "0") {
        emitPixelRipple(state, i, palette);
      }
    }
    state.lastPixelsKey = pixelsKey;
    state.edges = buildSynapses(input.activations);
    if (!empty && !input.reduced) {
      const burstBridge = Math.min(3, Math.max(0, input.layer === 4 ? 3 : input.layer));
      spawnBridgeComets(state, burstBridge, input.activations, 5, true);
    }
  }

  // 层级推进时：发射一波丝滑齐发彗星并点亮目标层轻涟漪
  if (input.layer !== state.lastLayer) {
    const prev = state.lastLayer;
    state.lastLayer = input.layer;
    if (!empty && !input.reduced) {
      if (input.layer < 4) {
        spawnBridgeComets(state, input.layer, input.activations, 7, true);
      } else {
        // 到达输出层：向获胜数字齐发收敛光束并在获胜数字处释放轻光环
        spawnBridgeComets(state, 3, input.activations, 6, true);
        const winIdx = labels.indexOf(input.prediction!);
        if (winIdx >= 0) {
          const pt = NODE_POSITIONS[4][winIdx];
          state.ripples.push({
            x: pt.x,
            y: pt.y,
            rgb: palette.layerRgb[4],
            age: 0,
            duration: 0.85,
            maxRadius: 28,
          });
        }
      }
      // 如果刚跨入某个隐藏层，给该层前 3 个高激活节点柔和触发一次到达波纹
      if (input.layer >= 1 && input.layer <= 3 && input.layer > prev) {
        const layerActs = input.activations[input.layer] ?? [];
        const topNodes = layerActs
          .map((val, idx) => ({ val, idx }))
          .sort((a, b) => b.val - a.val)
          .slice(0, 3);
        for (const n of topNodes) {
          if (n.val < 0.35) continue;
          const pt = NODE_POSITIONS[input.layer][n.idx];
          state.nodeBounce[input.layer][n.idx] = Math.min(1, state.nodeBounce[input.layer][n.idx] + 0.65);
          state.ripples.push({
            x: pt.x,
            y: pt.y,
            rgb: palette.layerRgb[input.layer],
            age: 0,
            duration: 0.68,
            maxRadius: 20,
          });
        }
      }
    }
  }

  // 帧率无关的指数平滑系数
  const kFast = input.reduced ? 1 : 1 - Math.exp(-dt * 14);
  const kMed = input.reduced ? 1 : 1 - Math.exp(-dt * 8.5);
  const kWave = input.reduced ? 1 : 1 - Math.exp(-dt * 9.5);

  // 顶栏光标和竖向雾光平滑滑行
  state.waveX = lerp(state.waveX, HEADER_X[input.layer], kWave);

  // 像素弹性插值
  for (let i = 0; i < pixels.length; i++) {
    state.pixelSpring[i] = lerp(state.pixelSpring[i], pixels[i] ? 1 : 0, kFast);
  }

  // 隐藏层与输出层节点能量插值 + 弹性回弹衰减
  for (let l = 1; l <= 4; l++) {
    const acts = input.activations[l] ?? [];
    for (let i = 0; i < state.nodeEnergy[l].length; i++) {
      const reached = !empty && l <= input.layer;
      const target = reached ? acts[i] ?? 0 : 0;
      state.nodeEnergy[l][i] = lerp(state.nodeEnergy[l][i], target, kMed);
      state.nodeBounce[l][i] *= Math.exp(-dt * 6.2);
    }
  }

  // 输出概率条物理平滑插值
  for (let i = 0; i < labels.length; i++) {
    const settled = !empty && input.layer === 4;
    const targetFill = settled ? input.scores[i] ?? 0 : 0;
    const isWin = settled && input.prediction === labels[i];
    state.outputFill[i] = lerp(state.outputFill[i], targetFill, kMed);
    state.outputWinGlow[i] = lerp(state.outputWinGlow[i], isWin ? 1 : 0, kMed);
  }

  // 连续彗星发射（仅在动态开启且画板非空时）
  if (!empty && !input.reduced) {
    if (input.running) {
      if (input.layer < 4) {
        // 当前主传导桥连续流动
        const rate = 5.4; // 每秒发射数
        state.spawnCarry[input.layer] += dt * rate;
        while (state.spawnCarry[input.layer] >= 1) {
          state.spawnCarry[input.layer] -= 1;
          spawnBridgeComets(state, input.layer, input.activations, 1, false);
        }
        // 已传导过的前置桥保留极少量安静余流
        for (let b = 0; b < input.layer; b++) {
          state.spawnCarry[b] += dt * 0.95;
          if (state.spawnCarry[b] >= 1) {
            state.spawnCarry[b] -= 1;
            spawnBridgeComets(state, b, input.activations, 1, false);
          }
        }
      } else {
        // 输出层展示期：全链路缓慢轻盈巡航，画面呼吸而不喧闹
        for (let b = 0; b < 4; b++) {
          state.spawnCarry[b] += dt * (b === 3 ? 2.4 : 1.35);
          if (state.spawnCarry[b] >= 1) {
            state.spawnCarry[b] -= 1;
            spawnBridgeComets(state, b, input.activations, 1, false);
          }
        }
      }
    } else if (input.hoveredNode) {
      // 暂停时如果用户悬停某个节点，也能轻轻触发经过该节点的流光
      const hl = input.hoveredNode.layer;
      if (hl >= 1 && hl <= 4) {
        state.spawnCarry[hl - 1] += dt * 2.2;
        if (state.spawnCarry[hl - 1] >= 1) {
          state.spawnCarry[hl - 1] -= 1;
          const matching = state.edges[hl - 1].filter((e) => e.target === input.hoveredNode?.index);
          if (matching.length > 0) {
            const chosen = matching[Math.floor(Math.random() * matching.length)];
            state.comets.push({
              bridge: hl - 1,
              source: chosen.source,
              target: chosen.target,
              strength: chosen.strength,
              progress: 0,
              speed: 0.82,
              tailLen: 0.2,
            });
          }
        }
      }
    }

    // 推进彗星并在到达目标神经元时触发弹性脉冲与轻涟漪
    for (let i = state.comets.length - 1; i >= 0; i--) {
      const c = state.comets[i];
      const prevP = c.progress;
      c.progress += dt * c.speed;

      if (prevP < 1 && c.progress >= 1) {
        const dstLayer = c.bridge + 1;
        state.nodeBounce[dstLayer][c.target] = Math.min(
          1,
          state.nodeBounce[dstLayer][c.target] + 0.42 * c.strength,
        );
        if (c.strength > 0.72 && state.ripples.length < 18) {
          const pt = NODE_POSITIONS[dstLayer][c.target];
          state.ripples.push({
            x: pt.x,
            y: pt.y,
            rgb: palette.layerRgb[dstLayer],
            age: 0,
            duration: 0.56,
            maxRadius: 17,
          });
        }
      }

      if (c.progress - c.tailLen > 1.02) {
        state.comets.splice(i, 1);
      }
    }

    // 限制同时存在的彗星总数，永远保持克制简洁
    if (state.comets.length > 36) {
      state.comets.splice(0, state.comets.length - 36);
    }
  } else {
    state.comets.length = 0;
  }

  // 更新涟漪
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    state.ripples[i].age += dt;
    if (state.ripples[i].age >= state.ripples[i].duration) {
      state.ripples.splice(i, 1);
    }
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawBezierPath(ctx: CanvasRenderingContext2D, p0: Point, p3: Point) {
  const dx = (p3.x - p0.x) * 0.48;
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.bezierCurveTo(p0.x + dx, p0.y, p3.x - dx, p3.y, p3.x, p3.y);
}

export function renderNetworkCanvas(
  ctx: CanvasRenderingContext2D,
  state: NetworkAnimState,
  input: RenderInput,
  palette: NetworkPalette,
) {
  const empty = input.prediction === null;
  const hover = input.hoveredNode;
  const hoverPx = input.hoveredPixel;
  const hasSpotlight = hover !== null || hoverPx !== null;

  ctx.clearRect(0, 0, STAGE_W, STAGE_H);

  // 1. 极淡竖向氛围雾光（随当前层平滑滑移，无任何硬边框）
  if (!empty) {
    const beamRgb = palette.layerRgb[input.layer];
    const beamGrad = ctx.createRadialGradient(
      state.waveX,
      STAGE_MID_Y,
      10,
      state.waveX,
      STAGE_MID_Y,
      175,
    );
    beamGrad.addColorStop(0, rgba(beamRgb, 0.048));
    beamGrad.addColorStop(0.65, rgba(beamRgb, 0.016));
    beamGrad.addColorStop(1, rgba(beamRgb, 0));
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, 56, STAGE_W, STAGE_H - 56);
  }

  // 2. 顶部极简层标题 + 弹簧滑行底标
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let l = 0; l < layerNames.length; l++) {
    const active = !empty && l === input.layer;
    const passed = !empty && l < input.layer;
    const hx = HEADER_X[l];

    ctx.font = `${active ? "600" : "500"} 13px ${palette.fontSans}`;
    ctx.fillStyle = active
      ? rgba(palette.layerRgb[l], 0.96)
      : passed
        ? rgba(palette.softInk, 0.85)
        : rgba(palette.muted, 0.88);
    ctx.fillText(layerNames[l], hx, HEADER_TITLE_Y);

    ctx.font = `400 11px ${palette.fontMono}`;
    ctx.fillStyle = active ? rgba(palette.softInk, 0.78) : rgba(palette.muted, 0.62);
    ctx.fillText(LAYER_SUBS[l], hx, HEADER_SUB_Y);
  }

  // 单条平滑滑行极细胶囊指示条
  if (!empty) {
    const barW = 34;
    const barH = 2.5;
    drawRoundedRect(ctx, state.waveX - barW / 2, HEADER_BAR_Y, barW, barH, barH / 2);
    ctx.fillStyle = rgba(palette.layerRgb[input.layer], 0.88);
    ctx.fill();
  }

  // 3. 稀疏背景突触丝线（极低透明度、无杂乱线团）
  ctx.lineCap = "round";
  for (let b = 0; b < 4; b++) {
    const list = state.edges[b];
    if (!list) continue;
    const bridgeColor = palette.layerRgb[b];
    const nextColor = palette.layerRgb[b + 1];
    const isActiveBridge = !empty && b === input.layer;
    const isPassedBridge = !empty && b < input.layer;
    const isOutputSettle = !empty && input.layer === 4;

    for (let i = 0; i < list.length; i++) {
      const edge = list[i];
      const [p0, p3] = edgeEndpoints(b, edge.source, edge.target);

      const isSpotlightEdge =
        (hoverPx !== null && b === 0 && edge.source === hoverPx) ||
        (hover !== null &&
          ((b === hover.layer - 1 && edge.target === hover.index) ||
            (b === hover.layer && edge.source === hover.index)));

      const srcAct = input.activations[b]?.[edge.source] ?? 0;
      const weightFactor = Math.min(1, srcAct * edge.strength);

      let alpha = 0.042;
      let strokeW = 0.8;

      if (hasSpotlight) {
        if (isSpotlightEdge) {
          alpha = 0.36 + edge.strength * 0.42;
          strokeW = 1.25 + edge.strength * 0.85;
        } else {
          alpha = 0.024;
          strokeW = 0.7;
        }
      } else if (isActiveBridge) {
        alpha = 0.065 + weightFactor * 0.24;
        strokeW = 0.85 + weightFactor * 0.75;
      } else if (isOutputSettle) {
        // 输出层仅温柔勾勒通往高激活节点的主通路
        alpha = 0.045 + weightFactor * 0.14;
        strokeW = 0.8 + weightFactor * 0.45;
      } else if (isPassedBridge) {
        alpha = 0.045 + weightFactor * 0.095;
        strokeW = 0.8 + weightFactor * 0.3;
      }

      drawBezierPath(ctx, p0, p3);
      if (isSpotlightEdge || (isActiveBridge && weightFactor > 0.35)) {
        const grad = ctx.createLinearGradient(p0.x, p0.y, p3.x, p3.y);
        grad.addColorStop(0, rgba(bridgeColor, alpha));
        grad.addColorStop(1, rgba(nextColor, alpha * 1.05));
        ctx.strokeStyle = grad;
      } else {
        ctx.strokeStyle = rgba(
          isPassedBridge || isActiveBridge || isOutputSettle ? bridgeColor : palette.muted,
          alpha,
        );
      }
      ctx.lineWidth = strokeW;
      ctx.stroke();
    }
  }

  // 4. 60fps 彗尾流光粒子束（真实沿三次贝塞尔采样的渐隐光轨 + 柔光珠首）
  if (!empty && !input.reduced && state.comets.length > 0) {
    for (let i = 0; i < state.comets.length; i++) {
      const c = state.comets[i];
      if (c.progress <= 0) continue;

      const isDimmedByHover =
        hasSpotlight &&
        !(
          (hoverPx !== null && c.bridge === 0 && c.source === hoverPx) ||
          (hover !== null &&
            ((c.bridge === hover.layer - 1 && c.target === hover.index) ||
              (c.bridge === hover.layer && c.source === hover.index)))
        );

      const tHead = Math.min(1, easeInOutCubic(Math.min(1, c.progress)));
      const tTail = Math.max(0, easeInOutCubic(Math.max(0, c.progress - c.tailLen)));
      if (tHead <= tTail + 0.005) continue;

      const [p0, p3] = edgeEndpoints(c.bridge, c.source, c.target);
      const head = cubicPoint(p0, p3, tHead);
      const tail = cubicPoint(p0, p3, tTail);

      const startRgb = palette.layerRgb[c.bridge];
      const endRgb = palette.layerRgb[c.bridge + 1];
      const headRgb = mixRgb(startRgb, endRgb, tHead);
      const fadeOut = c.progress > 0.92 ? Math.max(0, 1 - (c.progress - 0.92) / 0.25) : 1;
      const intensity = (isDimmedByHover ? 0.16 : 1) * fadeOut;

      // 彗尾渐隐曲线
      const steps = 10;
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      for (let s = 1; s <= steps; s++) {
        const pt = cubicPoint(p0, p3, lerp(tTail, tHead, s / steps));
        ctx.lineTo(pt.x, pt.y);
      }
      const cometGrad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
      cometGrad.addColorStop(0, rgba(startRgb, 0));
      cometGrad.addColorStop(0.55, rgba(headRgb, 0.45 * intensity));
      cometGrad.addColorStop(1, rgba(headRgb, 0.92 * intensity));
      ctx.strokeStyle = cometGrad;
      ctx.lineWidth = 1.65 + c.strength * 0.95;
      ctx.lineCap = "round";
      ctx.stroke();

      // 彗首柔和光晕 + 纯白微核
      if (c.progress <= 1.01) {
        const haloR = 7.5 + c.strength * 2.5;
        const halo = ctx.createRadialGradient(head.x, head.y, 0.5, head.x, head.y, haloR);
        halo.addColorStop(0, rgba(headRgb, 0.34 * intensity));
        halo.addColorStop(1, rgba(headRgb, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(head.x, head.y, haloR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = rgba(palette.surface, 0.96 * intensity);
        ctx.beginPath();
        ctx.arc(head.x, head.y, 2.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = rgba(headRgb, 0.85 * intensity);
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
    }
  }

  // 5. 柔和扩散同心涟漪
  for (let i = 0; i < state.ripples.length; i++) {
    const rp = state.ripples[i];
    const p = rp.age / rp.duration;
    const ease = 1 - Math.pow(1 - p, 3);
    const radius = lerp(5, rp.maxRadius, ease);
    const alpha = (1 - p) * (1 - p) * 0.34;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(rp.rgb, alpha);
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  // 6. 左侧 5×7 触感像素画板（与语义按钮覆层严格对齐）
  const inputPts = NODE_POSITIONS[0];
  const litCount = input.activations[0].filter(Boolean).length;
  const inputActive = !empty && input.layer === 0;
  const breath = input.reduced ? 0 : Math.sin(state.elapsed * 2.8) * 0.5 + 0.5;

  // 画板区域纯白柔和遮罩，使左侧连接线从画板右缘清爽汇出，不在格缝间透出杂线
  drawRoundedRect(ctx, GRID_ORIGIN_X - 4, GRID_ORIGIN_Y - 4, GRID_W + 8, GRID_H + 8, 10);
  ctx.fillStyle = rgba(palette.surface, 0.96);
  ctx.fill();

  for (let i = 0; i < inputPts.length; i++) {
    const pt = inputPts[i];
    const lit = state.pixelSpring[i];
    const isHov = hoverPx === i;
    const size = lerp(GRID_TILE_SIZE - 2.4, GRID_TILE_SIZE, lit) + (isHov ? 1.2 : 0);
    const half = size / 2;
    const x = pt.x - half;
    const y = pt.y - half;

    // 亮格柔和呼吸底晕（仅当输入层激活时轻微浮现）
    if (lit > 0.25 && inputActive) {
      const glowR = size * 0.78;
      const g = ctx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, glowR);
      g.addColorStop(0, rgba(palette.layerRgb[0], (0.14 + breath * 0.06) * lit));
      g.addColorStop(1, rgba(palette.layerRgb[0], 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    drawRoundedRect(ctx, x, y, size, size, 6.5);
    if (lit > 0.02) {
      const tileGrad = ctx.createLinearGradient(x, y, x + size, y + size);
      tileGrad.addColorStop(0, rgba(mixRgb(palette.layerRgb[0], palette.layerRgb[1], 0.36), 0.1 + lit * 0.88));
      tileGrad.addColorStop(1, rgba(palette.layerRgb[0], 0.1 + lit * 0.9));
      ctx.fillStyle = tileGrad;
      ctx.fill();
    } else {
      ctx.fillStyle = isHov
        ? rgba(palette.layerRgb[0], 0.14)
        : rgba(palette.ink, 0.052);
      ctx.fill();
    }

    if (isHov) {
      drawRoundedRect(ctx, x - 1, y - 1, size + 2, size + 2, 7.5);
      ctx.strokeStyle = rgba(palette.layerRgb[0], 0.45);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  // 画板底部极简计数提示
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `400 11.5px ${palette.fontMono}`;
  ctx.fillStyle = rgba(palette.muted, 0.82);
  ctx.fillText(`点击或拖动绘制 · ${litCount}/35`, LAYER_X[0], GRID_CAPTION_Y);

  // 7. 隐藏层 1..3 玻璃珠式神经元（无拥挤数字，靠半径、柔晕与激活微环清晰表达）
  for (let l = 1; l <= 3; l++) {
    const pts = NODE_POSITIONS[l];
    const rgb = palette.layerRgb[l];
    const isCurrentLayer = !empty && input.layer === l;

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const energy = state.nodeEnergy[l][i];
      const bounce = state.nodeBounce[l][i];
      const isHov = hover?.layer === l && hover.index === i;
      const dimmed = hasSpotlight && !isHov && !(hover && Math.abs(hover.layer - l) === 1);

      const baseR = 4.5 + energy * 5.2 + bounce * 2.2 + (isHov ? 1.8 : 0);
      const alphaScale = dimmed ? 0.32 : 1;

      // 外围柔和光晕
      if (energy > 0.12 || isHov) {
        const auraR = baseR * (isCurrentLayer ? 2.55 : 2.15);
        const aura = ctx.createRadialGradient(pt.x, pt.y, baseR * 0.2, pt.x, pt.y, auraR);
        aura.addColorStop(
          0,
          rgba(rgb, (0.1 + energy * (isCurrentLayer ? 0.2 : 0.12) + (isHov ? 0.14 : 0)) * alphaScale),
        );
        aura.addColorStop(1, rgba(rgb, 0));
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 精密激活度圆弧环（类似仪表刻度，优雅展示激活强弱）
      if (energy > 0.18 || isHov) {
        const arcR = baseR + 2.8;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, arcR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.14, energy));
        ctx.strokeStyle = rgba(rgb, (0.28 + energy * 0.52) * alphaScale);
        ctx.lineWidth = isHov ? 1.65 : 1.25;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      // 神经元主体：淡雾静息珠 → 通透柔彩激活珠
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, baseR, 0, Math.PI * 2);
      if (energy > 0.06 || isHov) {
        const orb = ctx.createRadialGradient(
          pt.x - baseR * 0.3,
          pt.y - baseR * 0.3,
          baseR * 0.12,
          pt.x,
          pt.y,
          baseR,
        );
        const tintCore = mixRgb(palette.surface, rgb, 0.25 + energy * 0.52);
        const tintRim = mixRgb(palette.surface, rgb, 0.45 + energy * 0.55);
        orb.addColorStop(0, rgba(tintCore, alphaScale));
        orb.addColorStop(1, rgba(tintRim, alphaScale));
        ctx.fillStyle = orb;
        ctx.fill();

        // 中心微亮核，让高激活神经元晶莹清晰
        if (energy > 0.55) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(1.5, baseR * 0.28), 0, Math.PI * 2);
          ctx.fillStyle = rgba(palette.surface, 0.72 * energy * alphaScale);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = rgba(palette.ink, 0.065 * alphaScale);
        ctx.fill();
      }
    }
  }

  // 8. 右侧输出层：极简杂志级预测展示（0 / 1 / 8）
  const outPts = NODE_POSITIONS[4];
  const outSettled = !empty && input.layer === 4;
  const shimmerPhase = input.reduced ? 0.5 : (state.elapsed * 0.55) % 1;

  for (let i = 0; i < labels.length; i++) {
    const pt = outPts[i];
    const digit = labels[i];
    const fill = state.outputFill[i];
    const winGlow = state.outputWinGlow[i];
    const bounce = state.nodeBounce[4][i];
    const isHov = hover?.layer === 4 && hover.index === i;

    // 获胜项背后的无框柔和浅雾底块（零边框、零重影）
    if (winGlow > 0.02 || isHov) {
      drawRoundedRect(ctx, LAYER_X[4] - 18, pt.y - 25, OUTPUT_PCT_X + 38 - (LAYER_X[4] - 18), 50, 12);
      ctx.fillStyle = rgba(palette.layerRgb[4], Math.max(winGlow * 0.062, isHov ? 0.04 : 0));
      ctx.fill();
    }

    // 输出汇聚端点珠
    const dotR = 4.4 + winGlow * 3.4 + bounce * 1.8;
    if (winGlow > 0.1) {
      const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, dotR * 2.5);
      g.addColorStop(0, rgba(palette.layerRgb[4], 0.28 * winGlow));
      g.addColorStop(1, rgba(palette.layerRgb[4], 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, dotR * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
    ctx.fillStyle =
      winGlow > 0.1
        ? rgba(palette.layerRgb[4], 0.45 + winGlow * 0.55)
        : rgba(palette.ink, outSettled ? 0.16 : 0.08);
    ctx.fill();

    // 大号等宽数字
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const digitSize = Math.round(lerp(21, 25, winGlow));
    ctx.font = `${winGlow > 0.5 ? "600" : "500"} ${digitSize}px ${palette.fontMono}`;
    ctx.fillStyle =
      winGlow > 0.15
        ? rgba(palette.layerRgb[4], 0.96)
        : rgba(palette.ink, outSettled ? 0.45 : 0.62);
    ctx.fillText(String(digit), OUTPUT_DIGIT_X, pt.y + 0.5);

    // 概率轨道
    const barH = winGlow > 0.5 ? 6.5 : 5;
    const barY = pt.y - barH / 2;
    drawRoundedRect(ctx, OUTPUT_BAR_X, barY, OUTPUT_BAR_LEN, barH, barH / 2);
    ctx.fillStyle = rgba(palette.ink, 0.055);
    ctx.fill();

    if (fill > 0.008) {
      const activeLen = Math.max(barH, OUTPUT_BAR_LEN * fill);
      drawRoundedRect(ctx, OUTPUT_BAR_X, barY, activeLen, barH, barH / 2);
      if (winGlow > 0.25) {
        const bGrad = ctx.createLinearGradient(OUTPUT_BAR_X, 0, OUTPUT_BAR_X + activeLen, 0);
        bGrad.addColorStop(0, rgba(palette.layerRgb[1], 0.85));
        bGrad.addColorStop(1, rgba(palette.layerRgb[4], 0.98));
        ctx.fillStyle = bGrad;
      } else {
        ctx.fillStyle = rgba(palette.muted, 0.28);
      }
      ctx.fill();
    } else if (!empty && !outSettled) {
      // 传导途中：柔和微光扫过轨道，避免生硬“待传导”虚线
      const sweepX = OUTPUT_BAR_X + lerp(-24, OUTPUT_BAR_LEN + 24, shimmerPhase);
      ctx.save();
      drawRoundedRect(ctx, OUTPUT_BAR_X, barY, OUTPUT_BAR_LEN, barH, barH / 2);
      ctx.clip();
      const sGrad = ctx.createLinearGradient(sweepX - 24, 0, sweepX + 24, 0);
      const sRgb = palette.layerRgb[input.layer];
      sGrad.addColorStop(0, rgba(sRgb, 0));
      sGrad.addColorStop(0.5, rgba(sRgb, 0.24));
      sGrad.addColorStop(1, rgba(sRgb, 0));
      ctx.fillStyle = sGrad;
      ctx.fillRect(OUTPUT_BAR_X, barY, OUTPUT_BAR_LEN, barH);
      ctx.restore();
    }

    // 右侧百分比数值（结果收敛后优雅淡入）
    ctx.textAlign = "right";
    if (outSettled) {
      const pct = Math.round((input.scores[i] ?? 0) * 100);
      ctx.font = `${winGlow > 0.5 ? "600" : "400"} 12.5px ${palette.fontMono}`;
      ctx.fillStyle = winGlow > 0.5 ? rgba(palette.layerRgb[4], 0.95) : rgba(palette.muted, 0.65);
      ctx.fillText(`${pct}%`, OUTPUT_PCT_X + 22, pt.y + 0.5);
    } else if (!empty && i === 1) {
      ctx.font = `400 11px ${palette.fontSans}`;
      ctx.fillStyle = rgba(palette.muted, 0.55);
      ctx.fillText("传导中", OUTPUT_PCT_X + 22, pt.y + 0.5);
    }
  }

  // 9. 交互悬停浮标（仅在鼠标悬停单个节点时轻盈显现，默认零杂乱文字）
  if (hover && !empty) {
    const pt = NODE_POSITIONS[hover.layer][hover.index];
    const act =
      hover.layer === 4
        ? input.scores[hover.index] ?? 0
        : input.activations[hover.layer]?.[hover.index] ?? 0;
    const text =
      hover.layer === 4
        ? `数字 ${labels[hover.index]} · 置信度 ${Math.round(act * 100)}%`
        : `${layerNames[hover.layer]} · 节点 ${hover.index + 1} · 激活 ${Math.round(act * 100)}%`;

    ctx.font = `500 11.5px ${palette.fontSans}`;
    const textW = ctx.measureText(text).width;
    const pillW = textW + 18;
    const pillH = 24;
    const px = Math.max(12, Math.min(STAGE_W - pillW - 12, pt.x - pillW / 2));
    const py = pt.y - 40 < 66 ? pt.y + 20 : pt.y - 38;

    drawRoundedRect(ctx, px, py, pillW, pillH, 12);
    ctx.fillStyle = rgba(palette.ink, 0.88);
    ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = rgba(palette.surface, 0.96);
    ctx.fillText(text, px + pillW / 2, py + pillH / 2 + 0.5);
  }
}
