import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type SvmPresetKey = "linear_gap" | "soft_outlier" | "concentric_rings";
export type SvmKernelType = "linear" | "lift_r2" | "rbf";
export type SvmMarginZone = "safe" | "margin" | "misclassified";
export type SvmScaleNormalizeMode = "none" | "minmax" | "zscore";
export type RbfGridRegime = "underfit" | "golden" | "overfit";

export interface SvmPoint {
  id: string;
  name: string;
  x: number;
  y: number;
  label: -1 | 1;
  split: "train" | "test";
  outlier?: boolean;
  note?: string;
}

export interface SvmPointDiagnostic {
  id: string;
  score: number;
  functionalMargin: number;
  slack: number;
  hingeLoss: number;
  alpha: number;
  isSv: boolean;
  zone: SvmMarginZone;
}

export interface SvmObjectiveBreakdown {
  halfWSq: number;
  sumSlack: number;
  cSumSlack: number;
  total: number;
  slackCount: number;
}

export interface SvmModelResult {
  kernel: SvmKernelType;
  C: number;
  gamma: number;
  b: number;
  w?: [number, number];
  w3?: [number, number, number];
  marginWidth: number;
  marginViolations: number;
  trainCount: number;
  svCount: number;
  svRatio: number;
  supportVectorIds: string[];
  alphas: Record<string, number>;
  objective: SvmObjectiveBreakdown;
  pointDiagnostics: Record<string, SvmPointDiagnostic>;
  trainAcc: number;
  testAcc: number;
  overfitGap: number;
  decisionScore: (x: number, y: number) => number;
  predict: (x: number, y: number) => -1 | 1;
}

export interface CSweepPoint {
  C: number;
  marginWidth: number;
  trainAcc: number;
  testAcc: number;
  svCount: number;
  violations: number;
}

export interface SvmCandidateLine {
  id: string;
  label: string;
  desc: string;
  w1: number;
  w2: number;
  b: number;
}

export interface SvmLabLog {
  id: string;
  summary: string;
  preset: SvmPresetKey;
  kernel: SvmKernelType;
  C: number;
  gamma: number;
  trainAcc: number;
  testAcc: number;
  marginWidth: number;
  svCount?: number;
  svRatio?: number;
  slackCount?: number;
}

export interface KernelTrickComparison {
  x: [number, number];
  z: [number, number];
  poly2: {
    phiX: [number, number, number];
    phiZ: [number, number, number];
    explicitDot: number;
    kernelValue: number;
    diff: number;
  };
  liftR2: {
    phiX: [number, number, number];
    phiZ: [number, number, number];
    explicitDot: number;
    kernelValue: number;
    diff: number;
  };
  rbf: {
    gamma: number;
    distSq: number;
    kernelValue: number;
  };
}

export interface RbfGridCell {
  C: number;
  gamma: number;
  trainAcc: number;
  testAcc: number;
  overfitGap: number;
  svCount: number;
  svRatio: number;
  regime: RbfGridRegime;
}

export const SVM_PRESET_META: Record<
  SvmPresetKey,
  { label: string; badge: string; desc: string }
> = {
  linear_gap: {
    label: "纯净双阵营隔离带",
    badge: "36 训 · 20 测 · 线性可分",
    desc: "只有贴在马路边线上的少数「支持向量」撑起整条隔离走廊，删掉内部任意普通点，边界纹丝不动！",
  },
  soft_outlier: {
    label: "越界噪点与软间隔（默认）",
    badge: "40 训 · 30 测 · 含越界噪点",
    desc: "红色/绿色阵营中混入越界噪点。大惩罚 C=50 会为了硬保噪点把马路挤窄拽歪；调小 C=0.2 允许少量越界，保住最宽安全带与高泛化。",
  },
  concentric_rings: {
    label: "同心圆靶场（非线性）",
    badge: "44 训 · 28 测 · 2D 直线无解",
    desc: "内圈好点被外环紧紧包围，任何 2D 直线都无从下手。只需增加 1 维特征 z = x² + y²，外环瞬间升空，一刀水平劈开！",
  },
};

export const SVM_CANDIDATE_LINES: SvmCandidateLine[] = [
  {
    id: "line-a",
    label: "方案 A（紧贴绿营边缘）",
    desc: "虽然训练集 100% 全对，但走廊紧贴绿阵营边线切过，测试样本稍一偏移就会越界撞线。",
    w1: 1.0,
    w2: 1.0,
    b: -0.28,
  },
  {
    id: "line-b",
    label: "方案 B（最大安全间隔中线）",
    desc: "不偏不倚居于两阵营正中，留出最宽对称安全缓冲带，面对未来新点漂移容错率最高！",
    w1: 1.0,
    w2: 1.0,
    b: 0.0,
  },
  {
    id: "line-c",
    label: "方案 C（斜倾紧贴红营）",
    desc: "虽然训练集也 100% 全对，但边界歪斜紧逼红阵营，新样本落在窄端时极易误判。",
    w1: 1.25,
    w2: 0.75,
    b: 0.24,
  },
];

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSvmDataset(preset: SvmPresetKey): SvmPoint[] {
  const rng = createMulberry32(
    preset === "linear_gap" ? 20260601 : preset === "soft_outlier" ? 20260602 : 20260603,
  );
  const pts: SvmPoint[] = [];

  if (preset === "linear_gap") {
    // 4 颗精确支持向量贴在 x + y = ±0.42 上
    const svs: [number, number, -1 | 1, string][] = [
      [0.44, -0.02, 1, "绿营支持向量#1"],
      [-0.06, 0.48, 1, "绿营支持向量#2"],
      [-0.44, 0.02, -1, "红营支持向量#1"],
      [0.06, -0.48, -1, "红营支持向量#2"],
    ];
    svs.forEach(([x, y, label, name], idx) => {
      pts.push({
        id: `lg-sv-${idx + 1}`,
        name,
        x,
        y,
        label,
        split: "train",
        note: "紧贴隔离带边线的关键支持向量",
      });
    });

    // 32 个内部普通训练点（远离间隔 |x+y| >= 0.72 且保证 3 条候选线全对）
    for (let i = 0; i < 32; i += 1) {
      const label: -1 | 1 = i % 2 === 0 ? 1 : -1;
      const diff = (rng() - 0.5) * 0.85; // x - y
      const sumMag = 0.74 + rng() * 0.58;
      const sum = label === 1 ? sumMag : -sumMag;
      const x = Number(Math.max(-0.96, Math.min(0.96, (sum + diff) / 2)).toFixed(3));
      const y = Number(Math.max(-0.96, Math.min(0.96, (sum - diff) / 2)).toFixed(3));
      pts.push({
        id: `lg-tr-${i + 1}`,
        name: `${label === 1 ? "绿营" : "红营"}内部#${i + 1}`,
        x,
        y,
        label,
        split: "train",
      });
    }

    // 20 个新测样本（含向中心轻微漂移点，令贴边方案 A/C 撞线而最大间隔方案 B 完胜）
    const lgDriftTests: [number, number, -1 | 1][] = [
      [0.26, -0.06, 1],
      [-0.08, 0.28, 1],
      [0.14, 0.08, 1],
      [-0.36, 0.04, -1],
      [0.16, -0.52, -1],
      [-0.24, -0.04, -1],
    ];
    lgDriftTests.forEach(([x, y, label], idx) => {
      pts.push({
        id: `lg-te-drift-${idx + 1}`,
        name: `漂移测试#${idx + 1}`,
        x,
        y,
        label,
        split: "test",
        note: "向走廊中心漂移的新样本",
      });
    });
    for (let i = 0; i < 14; i += 1) {
      const label: -1 | 1 = i % 2 === 0 ? 1 : -1;
      const diff = (rng() - 0.5) * 1.1;
      const sumMag = 0.34 + rng() * 0.75;
      const sum = label === 1 ? sumMag : -sumMag;
      const x = Number(Math.max(-0.95, Math.min(0.95, (sum + diff) / 2)).toFixed(3));
      const y = Number(Math.max(-0.95, Math.min(0.95, (sum - diff) / 2)).toFixed(3));
      pts.push({
        id: `lg-te-${i + 1}`,
        name: `测试点#${i + 1}`,
        x,
        y,
        label,
        split: "test",
      });
    }
    return pts;
  }

  if (preset === "soft_outlier") {
    // 核心分布：x + y >= 0.40 为 +1，x + y <= -0.40 为 -1（36 个干净训练点）
    for (let i = 0; i < 36; i += 1) {
      const label: -1 | 1 = i % 2 === 0 ? 1 : -1;
      const diff = (rng() - 0.5) * 1.05;
      const sumMag = 0.44 + rng() * 0.72;
      const sum = label === 1 ? sumMag : -sumMag;
      const x = Number(Math.max(-0.96, Math.min(0.96, (sum + diff) / 2)).toFixed(3));
      const y = Number(Math.max(-0.96, Math.min(0.96, (sum - diff) / 2)).toFixed(3));
      pts.push({
        id: `so-tr-${i + 1}`,
        name: `${label === 1 ? "绿点" : "红点"}#${i + 1}`,
        x,
        y,
        label,
        split: "train",
      });
    }

    // 4 个越界噪点：诱导大 C=50 把安全带拧歪或挤窄，同时 C=0.2 从容忽略保持宽走廊
    const outliers: [number, number, -1 | 1, string][] = [
      [-0.12, -0.34, 1, "越界噪点（误入红区的绿点）"],
      [-0.36, -0.06, 1, "越界噪点（误入红区的绿点）"],
      [0.44, -0.18, -1, "边界擦线红点"],
      [-0.58, 0.24, 1, "边界偏斜噪点"],
    ];
    outliers.forEach(([x, y, label, note], idx) => {
      pts.push({
        id: `so-out-${idx + 1}`,
        name: `越界点#${idx + 1}`,
        x,
        y,
        label,
        split: "train",
        outlier: true,
        note,
      });
    });

    // 30 个测试样本（包含 6 个靠近歪斜隔离带边缘的正常样本，揭露 C=50 过拟合失分）
    const soEdgeTests: [number, number, -1 | 1][] = [
      [-0.15, -0.25, -1],
      [-0.28, -0.1, -1],
      [-0.08, -0.32, -1],
      [-0.38, -0.02, -1],
      [0.38, -0.15, 1],
      [-0.48, 0.26, -1],
    ];
    soEdgeTests.forEach(([x, y, label], idx) => {
      pts.push({
        id: `so-te-edge-${idx + 1}`,
        name: `边界测试#${idx + 1}`,
        x,
        y,
        label,
        split: "test",
      });
    });
    for (let i = 0; i < 24; i += 1) {
      const label: -1 | 1 = i % 2 === 0 ? 1 : -1;
      const diff = (rng() - 0.5) * 1.2;
      const sumMag = 0.25 + rng() * 0.72;
      const sum = label === 1 ? sumMag : -sumMag;
      const x = Number(Math.max(-0.95, Math.min(0.95, (sum + diff) / 2)).toFixed(3));
      const y = Number(Math.max(-0.95, Math.min(0.95, (sum - diff) / 2)).toFixed(3));
      pts.push({
        id: `so-te-${i + 1}`,
        name: `新样本#${i + 1}`,
        x,
        y,
        label,
        split: "test",
      });
    }
    return pts;
  }

  // concentric_rings: 内圆 r <= 0.44 (+1), 外环 0.68 <= r <= 0.94 (-1)
  for (let i = 0; i < 44; i += 1) {
    const isInner = i < 20;
    const angle = (i / (isInner ? 20 : 24)) * Math.PI * 2 + rng() * 0.22;
    const radius = isInner ? 0.14 + rng() * 0.28 : 0.72 + rng() * 0.21;
    const x = Number((radius * Math.cos(angle)).toFixed(3));
    const y = Number((radius * Math.sin(angle)).toFixed(3));
    pts.push({
      id: `cr-tr-${i + 1}`,
      name: `${isInner ? "内圈点" : "外环点"}#${i + 1}`,
      x,
      y,
      label: isInner ? 1 : -1,
      split: "train",
    });
  }
  for (let i = 0; i < 28; i += 1) {
    const isInner = i < 14;
    const angle = (i / 14) * Math.PI * 2 + 0.19 + rng() * 0.18;
    const radius = isInner ? 0.24 + rng() * 0.21 : 0.68 + rng() * 0.24;
    const x = Number((radius * Math.cos(angle)).toFixed(3));
    const y = Number((radius * Math.sin(angle)).toFixed(3));
    pts.push({
      id: `cr-te-${i + 1}`,
      name: `测试环点#${i + 1}`,
      x,
      y,
      label: isInner ? 1 : -1,
      split: "test",
    });
  }
  return pts;
}

function evalKernel(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  kernel: SvmKernelType,
  gamma: number,
): number {
  if (kernel === "linear") {
    return ax * bx + ay * by;
  }
  if (kernel === "lift_r2") {
    const ar2 = ax * ax + ay * ay;
    const br2 = bx * bx + by * by;
    // 适度缩放 z = 2 * (x^2 + y^2) 让 3D 分离间距更大、数值收敛更快
    return ax * bx + ay * by + 4.0 * ar2 * br2;
  }
  const dx = ax - bx;
  const dy = ay - by;
  return Math.exp(-gamma * (dx * dx + dy * dy));
}

export function trainSvm(
  points: SvmPoint[],
  opts?: { kernel?: SvmKernelType; C?: number; gamma?: number },
): SvmModelResult {
  const trainPts = points.filter((p) => p.split === "train");
  const pool = trainPts.length > 0 ? trainPts : points;
  const kernel: SvmKernelType = opts?.kernel ?? "linear";
  const C = Math.max(0.02, Math.min(200, opts?.C ?? 1.0));
  const gamma = Math.max(0.1, Math.min(60, opts?.gamma ?? 2.5));
  const n = pool.length;

  if (n === 0) {
    return {
      kernel,
      C,
      gamma,
      b: 0,
      w: [1, 1],
      marginWidth: 1.414,
      marginViolations: 0,
      trainCount: 0,
      svCount: 0,
      svRatio: 0,
      supportVectorIds: [],
      alphas: {},
      objective: {
        halfWSq: 0,
        sumSlack: 0,
        cSumSlack: 0,
        total: 0,
        slackCount: 0,
      },
      pointDiagnostics: {},
      trainAcc: 0,
      testAcc: 0,
      overfitGap: 0,
      decisionScore: (x, y) => x + y,
      predict: (x, y) => (x + y >= 0 ? 1 : -1),
    };
  }

  // 预计算核矩阵 K[i][j]
  const K: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) =>
      evalKernel(pool[i].x, pool[i].y, pool[j].x, pool[j].y, kernel, gamma),
    ),
  );
  const Y = pool.map((p) => p.label);
  const alpha = new Array<number>(n).fill(0);
  let b = 0;

  const scoreIdx = (idx: number) => {
    let s = b;
    for (let j = 0; j < n; j += 1) {
      if (alpha[j] > 0) {
        s += alpha[j] * Y[j] * K[j][idx];
      }
    }
    return s;
  };

  // Dual SMO 求解（确定性双指针启发 + 最优步长选择）
  const tol = 1e-4;
  const eps = 1e-5;
  const maxPasses = 45;
  let passes = 0;
  let iter = 0;
  const maxIter = 8000;

  while (passes < maxPasses && iter < maxIter) {
    let numChanged = 0;
    for (let i = 0; i < n; i += 1) {
      iter += 1;
      const Ei = scoreIdx(i) - Y[i];
      const r = Y[i] * Ei;
      if ((r < -tol && alpha[i] < C) || (r > tol && alpha[i] > 0)) {
        // 先选使 |Ei - Ej| 最大的 j，若无法更新再确定性轮询其他下标
        let bestJ = -1;
        let maxDiff = -1;
        for (let k = 0; k < n; k += 1) {
          if (k === i) continue;
          const Ek = scoreIdx(k) - Y[k];
          const diff = Math.abs(Ei - Ek);
          if (diff > maxDiff) {
            maxDiff = diff;
            bestJ = k;
          }
        }

        const candidates = [bestJ];
        for (let offset = 1; offset < n; offset += 1) {
          const k = (i + offset) % n;
          if (k !== bestJ) candidates.push(k);
        }

        let updated = false;
        for (const j of candidates) {
          if (j < 0 || j === i) continue;
          const Ej = scoreIdx(j) - Y[j];
          const aiOld = alpha[i];
          const ajOld = alpha[j];

          const L =
            Y[i] !== Y[j] ? Math.max(0, ajOld - aiOld) : Math.max(0, aiOld + ajOld - C);
          const H =
            Y[i] !== Y[j] ? Math.min(C, C + ajOld - aiOld) : Math.min(C, aiOld + ajOld);
          if (H - L < 1e-8) continue;

          const eta = 2 * K[i][j] - K[i][i] - K[j][j];
          if (eta >= -1e-9) continue;

          let ajNew = ajOld - (Y[j] * (Ei - Ej)) / eta;
          if (ajNew > H) ajNew = H;
          else if (ajNew < L) ajNew = L;

          if (Math.abs(ajNew - ajOld) < eps) continue;

          const aiNew = aiOld + Y[i] * Y[j] * (ajOld - ajNew);
          const b1 =
            b -
            Ei -
            Y[i] * (aiNew - aiOld) * K[i][i] -
            Y[j] * (ajNew - ajOld) * K[i][j];
          const b2 =
            b -
            Ej -
            Y[i] * (aiNew - aiOld) * K[i][j] -
            Y[j] * (ajNew - ajOld) * K[j][j];

          if (aiNew > 0 && aiNew < C) b = b1;
          else if (ajNew > 0 && ajNew < C) b = b2;
          else b = (b1 + b2) / 2;

          alpha[i] = aiNew;
          alpha[j] = ajNew;
          numChanged += 1;
          updated = true;
          break;
        }
        void updated;
      }
    }
    if (numChanged === 0) passes += 1;
    else passes = 0;
  }

  // 对自由支持向量取精确均值偏置 b，提升边缘稳健性
  const freeBs: number[] = [];
  for (let i = 0; i < n; i += 1) {
    if (alpha[i] > 1e-4 && alpha[i] < C - 1e-4) {
      let sumNoB = 0;
      for (let j = 0; j < n; j += 1) {
        if (alpha[j] > 0) sumNoB += alpha[j] * Y[j] * K[j][i];
      }
      freeBs.push(Y[i] - sumNoB);
    }
  }
  if (freeBs.length > 0) {
    b = freeBs.reduce((acc, v) => acc + v, 0) / freeBs.length;
  }

  let w: [number, number] | undefined;
  let w3: [number, number, number] | undefined;
  let marginWidth = 0;
  let halfWSq = 0;

  if (kernel === "linear") {
    let w1 = 0;
    let w2 = 0;
    for (let i = 0; i < n; i += 1) {
      w1 += alpha[i] * Y[i] * pool[i].x;
      w2 += alpha[i] * Y[i] * pool[i].y;
    }
    w = [w1, w2];
    const normSq = w1 * w1 + w2 * w2;
    halfWSq = 0.5 * normSq;
    const norm = Math.sqrt(normSq);
    marginWidth = norm > 1e-3 ? Number((2 / norm).toFixed(3)) : 0;
  } else if (kernel === "lift_r2") {
    let w1 = 0;
    let w2 = 0;
    let wz = 0;
    for (let i = 0; i < n; i += 1) {
      const r2 = 2.0 * (pool[i].x * pool[i].x + pool[i].y * pool[i].y);
      w1 += alpha[i] * Y[i] * pool[i].x;
      w2 += alpha[i] * Y[i] * pool[i].y;
      wz += alpha[i] * Y[i] * r2;
    }
    w3 = [w1, w2, wz];
    const norm3Sq = w1 * w1 + w2 * w2 + wz * wz;
    halfWSq = 0.5 * norm3Sq;
    const norm3 = Math.sqrt(norm3Sq);
    marginWidth = norm3 > 1e-3 ? Number((2 / norm3).toFixed(3)) : 0;
  } else {
    // RBF 核无显式有限维 w，用函数范数 sqrt(alpha^T Q alpha) 计算特征空间间隔 2/||w||_H
    let normSq = 0;
    for (let i = 0; i < n; i += 1) {
      if (alpha[i] <= 1e-6) continue;
      for (let j = 0; j < n; j += 1) {
        if (alpha[j] <= 1e-6) continue;
        normSq += alpha[i] * alpha[j] * Y[i] * Y[j] * K[i][j];
      }
    }
    halfWSq = 0.5 * Math.max(0, normSq);
    const normH = Math.sqrt(Math.max(0, normSq));
    marginWidth = normH > 1e-3 ? Number((2 / normH).toFixed(3)) : 0;
  }

  const supportVectorIds: string[] = [];
  const alphasMap: Record<string, number> = {};
  for (let i = 0; i < n; i += 1) {
    alphasMap[pool[i].id] = Number(alpha[i].toFixed(4));
    if (alpha[i] > 1e-3) {
      supportVectorIds.push(pool[i].id);
    }
  }

  const decisionScore = (x: number, y: number): number => {
    if (kernel === "linear" && w) {
      return w[0] * x + w[1] * y + b;
    }
    let s = b;
    for (let i = 0; i < n; i += 1) {
      if (alpha[i] > 1e-6) {
        s += alpha[i] * Y[i] * evalKernel(pool[i].x, pool[i].y, x, y, kernel, gamma);
      }
    }
    return s;
  };

  const predict = (x: number, y: number): -1 | 1 => (decisionScore(x, y) >= 0 ? 1 : -1);

  let trainHits = 0;
  let marginViolations = 0;
  let sumSlack = 0;
  let slackCount = 0;
  const pointDiagnostics: Record<string, SvmPointDiagnostic> = {};

  for (const pt of pool) {
    const score = decisionScore(pt.x, pt.y);
    const functionalMargin = pt.label * score;
    const slack = Math.max(0, 1 - functionalMargin);
    if ((score >= 0 ? 1 : -1) === pt.label) trainHits += 1;
    if (functionalMargin < 1 - 1e-3) marginViolations += 1;
    sumSlack += slack;
    if (slack > 0.02) slackCount += 1;
    const zone: SvmMarginZone =
      functionalMargin >= 1 - 1e-3
        ? "safe"
        : functionalMargin >= 0
          ? "margin"
          : "misclassified";
    pointDiagnostics[pt.id] = {
      id: pt.id,
      score: Number(score.toFixed(4)),
      functionalMargin: Number(functionalMargin.toFixed(4)),
      slack: Number(slack.toFixed(4)),
      hingeLoss: Number(slack.toFixed(4)),
      alpha: alphasMap[pt.id] ?? 0,
      isSv: (alphasMap[pt.id] ?? 0) > 1e-3,
      zone,
    };
  }

  const testPts = points.filter((p) => p.split === "test");
  let testHits = 0;
  for (const pt of testPts) {
    if (predict(pt.x, pt.y) === pt.label) testHits += 1;
  }

  const trainAcc = Number(((trainHits / Math.max(1, pool.length)) * 100).toFixed(1));
  const testAcc =
    testPts.length > 0 ? Number(((testHits / testPts.length) * 100).toFixed(1)) : trainAcc;
  const overfitGap = Number((trainAcc - testAcc).toFixed(1));
  const cSumSlack = C * sumSlack;
  const svRatio = Number((supportVectorIds.length / Math.max(1, pool.length)).toFixed(3));

  return {
    kernel,
    C,
    gamma,
    b: Number(b.toFixed(4)),
    w,
    w3,
    marginWidth,
    marginViolations,
    trainCount: pool.length,
    svCount: supportVectorIds.length,
    svRatio,
    supportVectorIds,
    alphas: alphasMap,
    objective: {
      halfWSq: Number(halfWSq.toFixed(3)),
      sumSlack: Number(sumSlack.toFixed(3)),
      cSumSlack: Number(cSumSlack.toFixed(3)),
      total: Number((halfWSq + cSumSlack).toFixed(3)),
      slackCount,
    },
    pointDiagnostics,
    trainAcc,
    testAcc,
    overfitGap,
    decisionScore,
    predict,
  };
}

const DEFAULT_C_SWEEP = [0.05, 0.2, 0.5, 1, 5, 20, 50];

export function computeCSweep(
  points: SvmPoint[],
  cValues: number[] = DEFAULT_C_SWEEP,
): CSweepPoint[] {
  return cValues.map((C) => {
    const model = trainSvm(points, { kernel: "linear", C });
    return {
      C,
      marginWidth: model.marginWidth,
      trainAcc: model.trainAcc,
      testAcc: model.testAcc,
      svCount: model.svCount,
      violations: model.marginViolations,
    };
  });
}

export function lineFromAngleOffset(
  angleDeg: number,
  offset: number,
): { w1: number; w2: number; b: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    w1: Number(Math.cos(rad).toFixed(4)),
    w2: Number(Math.sin(rad).toFixed(4)),
    b: Number(offset.toFixed(4)),
  };
}

export function evaluateCandidateLine(
  points: SvmPoint[],
  w1: number,
  w2: number,
  b: number,
): {
  trainAcc: number;
  testAcc: number;
  minDistance: number;
  signedMargin: number;
  corridorWidth: number;
  trainErrors: number;
  testErrors: number;
} {
  const trainPts = points.filter((p) => p.split === "train");
  const testPts = points.filter((p) => p.split === "test");
  const norm = Math.sqrt(w1 * w1 + w2 * w2) || 1;

  let trainHits = 0;
  let minDist = Number.POSITIVE_INFINITY;
  let signedMin = Number.POSITIVE_INFINITY;
  for (const pt of trainPts) {
    const s = w1 * pt.x + w2 * pt.y + b;
    if ((s >= 0 ? 1 : -1) === pt.label) trainHits += 1;
    const dist = Math.abs(s) / norm;
    if (dist < minDist) minDist = dist;
    const signed = (pt.label * s) / norm;
    if (signed < signedMin) signedMin = signed;
  }

  let testHits = 0;
  for (const pt of testPts) {
    const s = w1 * pt.x + w2 * pt.y + b;
    if ((s >= 0 ? 1 : -1) === pt.label) testHits += 1;
  }

  const safeSigned = Number.isFinite(signedMin) ? signedMin : 0;
  return {
    trainAcc: Number(((trainHits / Math.max(1, trainPts.length)) * 100).toFixed(1)),
    testAcc: Number(((testHits / Math.max(1, testPts.length)) * 100).toFixed(1)),
    minDistance: Number((Number.isFinite(minDist) ? minDist : 0).toFixed(3)),
    signedMargin: Number(safeSigned.toFixed(3)),
    corridorWidth: safeSigned > 0 ? Number((2 * safeSigned).toFixed(3)) : 0,
    trainErrors: trainPts.length - trainHits,
    testErrors: testPts.length - testHits,
  };
}

export function transformSvmScale(
  points: SvmPoint[],
  opts: { scaleX?: number; normalize?: SvmScaleNormalizeMode },
): {
  points: SvmPoint[];
  xDomain: [number, number];
  yDomain: [number, number];
  xScaleFactor: number;
  normalized: boolean;
  stats: {
    xMean: number;
    xStd: number;
    yMean: number;
    yStd: number;
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
} {
  const scaleX = opts.scaleX ?? 1;
  const normalize = opts.normalize ?? "none";
  const scaled = points.map((p) => ({
    ...p,
    x: Number((p.x * scaleX).toFixed(4)),
    y: Number(p.y.toFixed(4)),
  }));

  const trainPool = scaled.filter((p) => p.split === "train");
  const pool = trainPool.length > 0 ? trainPool : scaled;
  const n = Math.max(1, pool.length);
  const xs = pool.map((p) => p.x);
  const ys = pool.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const xMean = xs.reduce((s, v) => s + v, 0) / n;
  const yMean = ys.reduce((s, v) => s + v, 0) / n;
  const xStd = Math.sqrt(xs.reduce((s, v) => s + (v - xMean) ** 2, 0) / n) || 1;
  const yStd = Math.sqrt(ys.reduce((s, v) => s + (v - yMean) ** 2, 0) / n) || 1;

  const stats = {
    xMean: Number(xMean.toFixed(3)),
    xStd: Number(xStd.toFixed(3)),
    yMean: Number(yMean.toFixed(3)),
    yStd: Number(yStd.toFixed(3)),
    xMin: Number(xMin.toFixed(3)),
    xMax: Number(xMax.toFixed(3)),
    yMin: Number(yMin.toFixed(3)),
    yMax: Number(yMax.toFixed(3)),
  };

  if (normalize === "none") {
    const padX = 1.15 * scaleX;
    return {
      points: scaled,
      xDomain: [-padX, padX],
      yDomain: [-1.15, 1.15],
      xScaleFactor: scaleX,
      normalized: false,
      stats,
    };
  }

  if (normalize === "minmax") {
    const xSpan = xMax - xMin || 1;
    const ySpan = yMax - yMin || 1;
    const out = scaled.map((p) => ({
      ...p,
      x: Number(((2 * (p.x - xMin)) / xSpan - 1).toFixed(4)),
      y: Number(((2 * (p.y - yMin)) / ySpan - 1).toFixed(4)),
    }));
    return {
      points: out,
      xDomain: [-1.15, 1.15],
      yDomain: [-1.15, 1.15],
      xScaleFactor: scaleX,
      normalized: true,
      stats,
    };
  }

  // zscore
  const out = scaled.map((p) => ({
    ...p,
    x: Number(((p.x - xMean) / xStd).toFixed(4)),
    y: Number(((p.y - yMean) / yStd).toFixed(4)),
  }));
  const maxAbsX = Math.max(1.15, ...out.map((p) => Math.abs(p.x) * 1.15));
  const maxAbsY = Math.max(1.15, ...out.map((p) => Math.abs(p.y) * 1.15));
  const bound = Number(Math.max(maxAbsX, maxAbsY).toFixed(2));
  return {
    points: out,
    xDomain: [-bound, bound],
    yDomain: [-bound, bound],
    xScaleFactor: scaleX,
    normalized: true,
    stats,
  };
}

export function computeKernelTrickComparison(
  x: [number, number],
  z: [number, number],
  gamma = 2.5,
): KernelTrickComparison {
  const [x1, x2] = x;
  const [z1, z2] = z;

  const sqrt2 = Math.SQRT2;
  const polyPhiX: [number, number, number] = [x1 * x1, sqrt2 * x1 * x2, x2 * x2];
  const polyPhiZ: [number, number, number] = [z1 * z1, sqrt2 * z1 * z2, z2 * z2];
  const polyDot =
    polyPhiX[0] * polyPhiZ[0] + polyPhiX[1] * polyPhiZ[1] + polyPhiX[2] * polyPhiZ[2];
  const polyKernel = (x1 * z1 + x2 * z2) ** 2;

  const liftPhiX: [number, number, number] = [x1, x2, 2 * (x1 * x1 + x2 * x2)];
  const liftPhiZ: [number, number, number] = [z1, z2, 2 * (z1 * z1 + z2 * z2)];
  const liftDot =
    liftPhiX[0] * liftPhiZ[0] + liftPhiX[1] * liftPhiZ[1] + liftPhiX[2] * liftPhiZ[2];
  const liftKernel = evalKernel(x1, x2, z1, z2, "lift_r2", gamma);

  const distSq = (x1 - z1) ** 2 + (x2 - z2) ** 2;
  const rbfVal = evalKernel(x1, x2, z1, z2, "rbf", gamma);

  return {
    x,
    z,
    poly2: {
      phiX: polyPhiX,
      phiZ: polyPhiZ,
      explicitDot: Number(polyDot.toFixed(6)),
      kernelValue: Number(polyKernel.toFixed(6)),
      diff: Number(Math.abs(polyDot - polyKernel).toFixed(8)),
    },
    liftR2: {
      phiX: liftPhiX,
      phiZ: liftPhiZ,
      explicitDot: Number(liftDot.toFixed(6)),
      kernelValue: Number(liftKernel.toFixed(6)),
      diff: Number(Math.abs(liftDot - liftKernel).toFixed(8)),
    },
    rbf: {
      gamma,
      distSq: Number(distSq.toFixed(4)),
      kernelValue: Number(rbfVal.toFixed(6)),
    },
  };
}

export const DEFAULT_RBF_GRID_C = [0.05, 0.5, 5, 50] as const;
export const DEFAULT_RBF_GRID_GAMMA = [0.2, 2.5, 25, 55] as const;

export function computeRbfGrid(
  points: SvmPoint[],
  cValues: readonly number[] = DEFAULT_RBF_GRID_C,
  gammaValues: readonly number[] = DEFAULT_RBF_GRID_GAMMA,
): RbfGridCell[] {
  const cells: RbfGridCell[] = [];
  for (const C of cValues) {
    for (const gamma of gammaValues) {
      const model = trainSvm(points, { kernel: "rbf", C, gamma });
      let regime: RbfGridRegime = "golden";
      if (model.trainAcc < 80 || model.testAcc < 75) {
        regime = "underfit";
      } else if (model.overfitGap >= 10 || gamma >= 20) {
        regime = "overfit";
      }
      cells.push({
        C,
        gamma,
        trainAcc: model.trainAcc,
        testAcc: model.testAcc,
        overfitGap: model.overfitGap,
        svCount: model.svCount,
        svRatio: model.svRatio,
        regime,
      });
    }
  }
  return cells;
}

const SVM_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "svm-q1",
    prompt: "在有无数条直线都能把训练集 100% 分开的情况下，为什么 SVM 偏偏选中「间隔最宽」的那一条？",
    options: [
      { key: "A", text: "隔离带越宽，测试样本出现轻微测量漂移时越不易越线误判" },
      { key: "B", text: "因为最宽间隔对应的决策直线在二维坐标画布上覆盖的像素面积最大" },
      { key: "C", text: "因为只有间隔最宽的直线才会把训练集的分类准确率进一步抬升到 200%" },
      { key: "D", text: "因为线性最大间隔优化器在求解时只能输出垂直于横轴的分隔线" },
    ],
    answer: "A",
    explanation: "最大间隔等价于最大化模型的抗噪容错缓冲带，从而在未见过的新样本上获得更稳健的泛化能力。",
  },
  {
    id: "svm-q2",
    prompt: "为什么把隔离带外面深处的所有「内部普通样本」删掉，SVM 算出来的边界线几乎完全不变？",
    options: [
      { key: "A", text: "因为线性 SVM 在训练时默认只会保留最后录入的两个样本坐标" },
      { key: "B", text: "边界仅由边线上的支持向量（α>0）决定，内部普通点 α=0" },
      { key: "C", text: "因为优化器会自动屏蔽所有落在第一象限且坐标值为正数的训练点" },
      { key: "D", text: "因为前端在删点交互后只刷新散点图层，并不会重新触发模型求解计算" },
    ],
    answer: "B",
    explanation: "根据 KKT 互补松弛条件，远离间隔边界的样本对应 α=0，对权重向量 w 和偏置 b 没有任何贡献。",
  },
  {
    id: "svm-q3",
    prompt: "在混有越界噪点的数据里，为什么惩罚系数 C 调得极大（如 C=50）反而可能导致新测试集准确率下跌？",
    options: [
      { key: "A", text: "C 过大时模型为强吞噪点而急剧收窄并拽歪隔离带，造成过拟合" },
      { key: "B", text: "C 过大时模型会随机抛弃 90% 的训练样本，只剩少数点参与边界计算" },
      { key: "C", text: "将惩罚系数设为 C=50 会自动把线性核函数强制切换为同心圆核" },
      { key: "D", text: "C 越大代表优化目标完全忽略所有越界误分类惩罚，不再约束分类错误" },
    ],
    answer: "A",
    explanation: "惩罚参数 C 控制对越界错分的容忍度：适度小的 C 允许个别噪点越界换取更宽更稳的隔离带（软间隔）；过大的 C 则趋近硬间隔过拟合。",
  },
  {
    id: "svm-q4",
    prompt: "面对平面上 2D 直线完全切不开的「同心圆」分布，添加哪 1 维特征能瞬间变成用水平面就能劈开的线性可分问题？",
    options: [
      { key: "A", text: "把所有样本点的横纵坐标同时乘以 2，从而整体放大两环间距" },
      { key: "B", text: "新增 z = x² + y²（到圆心距离平方），让外环腾空升起" },
      { key: "C", text: "把内圈与外环的类别标签从 +1/-1 重新编码为 0 和 1 两个整数" },
      { key: "D", text: "把线性 SVM 的惩罚系数 C 从 1 提高到 1000 并增加迭代步数" },
    ],
    answer: "B",
    explanation: "外环半径大、z=x²+y² 高，内圈半径小、z 低，三维空间中只需一个水平切割平面 z=c 即可 100% 切分。",
  },
  {
    id: "svm-q5",
    prompt: "使用 RBF（高斯）核时，如果带宽参数 γ 设得过大（例如 γ=25），决策边界会出现什么现象？",
    options: [
      { key: "A", text: "局部影响半径极窄，边界把训练点包成碎孤岛，造成过拟合" },
      { key: "B", text: "决策边界会彻底丧失曲线弯曲能力，退化成一条绝对笔直的直线" },
      { key: "C", text: "核函数相似度矩阵会全体归零，导致所有测试样本都被判成同一类" },
      { key: "D", text: "只有紧贴坐标原点的 2 个样本保留权重，支持向量总数必定归零" },
    ],
    answer: "A",
    explanation: "γ 控制高斯相似度的衰减速度：γ 越大局部影响半径越小，模型只认极近邻训练点而失去泛化能力。",
  },
];

export const SVM_QUIZ_QUESTIONS = rebalanceQuizOptions(SVM_QUIZ_QUESTIONS_RAW, ['D', 'A', 'B', 'C', 'D']);
