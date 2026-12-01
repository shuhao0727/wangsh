import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";
import type { KnnStudentSample } from "../types";

/** 2D 平面散点结构（用于拍照视角投影与非线性反例） */
export interface Point2D {
  id: string;
  name: string;
  x: number;
  y: number;
  category?: string;
  isTest?: boolean;
  note?: string;
}

/** 2D 投影后的单点结果 */
export interface CameraProjectionPoint extends Point2D {
  projX: number;
  projY: number;
  t: number;
  perpDist: number;
}

/** 2D 相机投影结果，严格满足 projectedVar + orthoError === totalVar */
export interface CameraProjectionResult {
  thetaDeg: number;
  optimalThetaDeg: number;
  optimalRetainedPct: number;
  worstThetaDeg: number;
  worstRetainedPct: number;
  centroid: [number, number];
  totalVar: number;
  projectedVar: number;
  orthoError: number;
  totalSse: number;
  projSse: number;
  orthoSse: number;
  retainedPct: number;
  errorPct: number;
  points: CameraProjectionPoint[];
}

export interface PcaFitOptions {
  standardize?: boolean;
  featureNames?: readonly string[];
}

export interface PcaReconstructionPoint {
  k: number;
  retainedVariance: number;
  retainedRatio: number;
  retainedPct: number;
  lossVariance: number;
  lossRatio: number;
  lossPct: number;
  reconstructionMse: number;
  reconstructionSse: number;
}

export interface PcaModelResult {
  nSamples: number;
  nDims: number;
  standardized: boolean;
  featureNames: string[];
  means: number[];
  stds: number[];
  covarianceMatrix: number[][];
  correlationMatrix: number[][];
  eigenvalues: number[];
  totalVariance: number;
  explainedVarianceRatio: number[];
  cumulativeVarianceRatio: number[];
  components: number[][];
  scores: number[][];
  projected2D: [number, number][];
  reconstructionCurve: PcaReconstructionPoint[];
}

export interface PcaReconstructionResult {
  k: number;
  reconstructedZ: number[][];
  reconstructedRaw: number[][];
  mseZ: number;
  sseZ: number;
  mseRaw: number;
  retainedRatio: number;
  lossRatio: number;
  perFeatureR2: number[];
}

export interface PowerIterationStep {
  step: number;
  vector: number[];
  rayleighVariance: number;
  cosineSimilarityToPc1: number;
  explainedPct: number;
}

export interface Class6dOptions {
  scaleBomb?: boolean;
  scaleBombDim?: number;
  scaleBombFactor?: number;
  standardized?: boolean;
  excludeOutliers?: boolean;
}

export interface Class6dStudentView {
  id: string;
  name: string;
  label: KnnStudentSample["label"];
  isOutlier: boolean;
  note?: string;
  rawFeatures: number[];
  transformedFeatures: number[];
  pc1: number;
  pc2: number;
  scores: number[];
  reconstructed2DRaw: number[];
  reconstructionError2D: number;
}

export interface Class6dPcaResult {
  options: Required<Class6dOptions>;
  featureNames: string[];
  featureUnits: string[];
  model: PcaModelResult;
  students: Class6dStudentView[];
  rawFirst2FeatureNames: [string, string];
  rawFirst2RetainedPct: number;
  pc2RetainedPct: number;
  pc3RetainedPct: number;
  balancedFeatureCoverage2DPct: number;
  perFeatureR2AtK: (k: number) => number[];
  powerIterationSteps: PowerIterationStep[];
}

export type PcaLabDatasetKey = "class6d" | "class6d_bomb" | "intro2d" | "rings2d";

export interface PcaLabLog {
  id: string;
  summary: string;
  dataset: PcaLabDatasetKey;
  standardized: boolean;
  excludeOutliers: boolean;
  k: number;
  retainedPct: number;
  lossPct: number;
  mse: number;
}

export const PCA_CLASS_DIM_NAMES = [
  "球类对抗",
  "力量",
  "耐力",
  "技巧",
  "团队配合",
  "日常活动",
] as const;

export const PCA_SPORT_TOKEN_META: Record<
  KnnStudentSample["label"],
  {
    color: string;
    soft: string;
    shortName: string;
    shape: "circle" | "square" | "triangle" | "diamond";
  }
> = {
  球类对抗: {
    color: "var(--ws-color-primary)",
    soft: "var(--ws-color-primary-soft)",
    shortName: "球类",
    shape: "circle",
  },
  力量类: {
    color: "var(--ws-color-indigo)",
    soft: "var(--ws-color-indigo-soft)",
    shortName: "力量",
    shape: "square",
  },
  耐力类: {
    color: "var(--ws-color-warning)",
    soft: "var(--ws-color-warning-soft)",
    shortName: "耐力",
    shape: "triangle",
  },
  技巧类: {
    color: "var(--ws-color-violet)",
    soft: "var(--ws-color-violet-soft)",
    shortName: "技巧",
    shape: "diamond",
  },
};

export const PCA_SCALE_BOMB_DIM = 5; // 日常活动：从「天/周」换成「分钟/周 (×60)」
export const PCA_SCALE_BOMB_FACTOR = 60;

/** 精确 Jacobi 对称矩阵特征值求解器（按特征值降序排列，符号确定性对齐） */
export function jacobiEigen(symmetricMatrix: readonly (readonly number[])[]): {
  eigenvalues: number[];
  eigenvectors: number[][];
} {
  const d = symmetricMatrix.length;
  if (d === 0) return { eigenvalues: [], eigenvectors: [] };

  const A: number[][] = symmetricMatrix.map((row) =>
    row.map((v) => (Number.isFinite(v) ? v : 0)),
  );
  const V: number[][] = Array.from({ length: d }, (_, i) =>
    Array.from({ length: d }, (__, j): number => (i === j ? 1 : 0)),
  );

  const maxIter = Math.max(80, d * d * 40);
  for (let iter = 0; iter < maxIter; iter += 1) {
    let p = 0;
    let q = 1;
    let maxOff = 0;
    for (let i = 0; i < d; i += 1) {
      for (let j = i + 1; j < d; j += 1) {
        const val = Math.abs(A[i][j]);
        if (val > maxOff) {
          maxOff = val;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-12) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t = (tau >= 0 ? 1 : -1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    A[p][p] = app - t * apq;
    A[q][q] = aqq + t * apq;
    A[p][q] = 0;
    A[q][p] = 0;

    for (let r = 0; r < d; r += 1) {
      if (r === p || r === q) continue;
      const arp = A[r][p];
      const arq = A[r][q];
      const nrp = c * arp - s * arq;
      const nrq = s * arp + c * arq;
      A[r][p] = nrp;
      A[p][r] = nrp;
      A[r][q] = nrq;
      A[q][r] = nrq;
    }

    for (let r = 0; r < d; r += 1) {
      const vrp = V[r][p];
      const vrq = V[r][q];
      V[r][p] = c * vrp - s * vrq;
      V[r][q] = s * vrp + c * vrq;
    }
  }

  const pairs = Array.from({ length: d }, (_, idx) => {
    const rawVec = V.map((row) => row[idx]);
    const norm = Math.hypot(...rawVec) || 1;
    const vec = rawVec.map((v) => v / norm);
    return {
      val: Math.max(0, A[idx][idx]),
      vec,
    };
  });

  pairs.sort((a, b) => b.val - a.val);

  // 确定性符号约定：对 PC1 若首特征载荷明显非零则使其为正（避免剔除异常点时图像左右镜像），其余按最大绝对值分量取正
  const eigenvectors = pairs.map((pair, pcIdx) => {
    const vec = [...pair.vec];
    if (pcIdx === 0 && Math.abs(vec[0] ?? 0) >= 0.15) {
      if (vec[0] < 0) return vec.map((v) => -v);
      return vec;
    }
    let maxIdx = 0;
    let maxAbs = -1;
    for (let j = 0; j < vec.length; j += 1) {
      const a = Math.abs(vec[j]);
      if (a > maxAbs + 1e-9) {
        maxAbs = a;
        maxIdx = j;
      }
    }
    if (vec[maxIdx] < 0) return vec.map((v) => -v);
    return vec;
  });

  return {
    eigenvalues: pairs.map((p) => p.val),
    eigenvectors,
  };
}

/** 对任意 N×D 矩阵拟合精确 PCA（支持中心化协方差或 Z-Score 相关矩阵） */
export function fitPca(
  matrix: readonly (readonly number[])[],
  options: PcaFitOptions = {},
): PcaModelResult {
  const n = matrix.length;
  const d = matrix[0]?.length ?? 0;
  const standardize = Boolean(options.standardize);
  const featureNames = Array.from({ length: d }, (_, j) => options.featureNames?.[j] ?? `F${j + 1}`);

  if (n === 0 || d === 0) {
    return {
      nSamples: 0,
      nDims: 0,
      standardized: standardize,
      featureNames,
      means: [],
      stds: [],
      covarianceMatrix: [],
      correlationMatrix: [],
      eigenvalues: [],
      totalVariance: 0,
      explainedVarianceRatio: [],
      cumulativeVarianceRatio: [],
      components: [],
      scores: [],
      projected2D: [],
      reconstructionCurve: [],
    };
  }

  const means = Array.from({ length: d }, (_, j) => {
    let sum = 0;
    for (let i = 0; i < n; i += 1) sum += matrix[i][j] ?? 0;
    return sum / n;
  });

  const stds = Array.from({ length: d }, (_, j) => {
    let sq = 0;
    for (let i = 0; i < n; i += 1) {
      const diff = (matrix[i][j] ?? 0) - means[j];
      sq += diff * diff;
    }
    const s = Math.sqrt(sq / n);
    return s > 1e-12 ? s : 1;
  });

  const Z = matrix.map((row) =>
    Array.from({ length: d }, (_, j) => {
      const centered = (row[j] ?? 0) - means[j];
      return standardize ? centered / stds[j] : centered;
    }),
  );

  const Zstd = matrix.map((row) =>
    Array.from({ length: d }, (_, j) => ((row[j] ?? 0) - means[j]) / stds[j]),
  );

  const covarianceMatrix = Array.from({ length: d }, () => Array<number>(d).fill(0));
  const correlationMatrix = Array.from({ length: d }, () => Array<number>(d).fill(0));

  for (let i = 0; i < n; i += 1) {
    const row = Z[i];
    const zrow = Zstd[i];
    for (let a = 0; a < d; a += 1) {
      for (let b = a; b < d; b += 1) {
        covarianceMatrix[a][b] += (row[a] * row[b]) / n;
        correlationMatrix[a][b] += (zrow[a] * zrow[b]) / n;
      }
    }
  }
  for (let a = 0; a < d; a += 1) {
    for (let b = 0; b < a; b += 1) {
      covarianceMatrix[a][b] = covarianceMatrix[b][a];
      correlationMatrix[a][b] = correlationMatrix[b][a];
    }
  }

  const { eigenvalues, eigenvectors } = jacobiEigen(covarianceMatrix);
  const totalVariance = eigenvalues.reduce((acc, v) => acc + v, 0);
  const explainedVarianceRatio = eigenvalues.map((ev) =>
    totalVariance > 1e-12 ? ev / totalVariance : 0,
  );

  const cumulativeVarianceRatio: number[] = [];
  let accRatio = 0;
  for (const r of explainedVarianceRatio) {
    accRatio += r;
    cumulativeVarianceRatio.push(Math.min(1, accRatio));
  }

  const scores = Z.map((row) =>
    eigenvectors.map((pc) => row.reduce((sum, val, j) => sum + val * pc[j], 0)),
  );

  const projected2D: [number, number][] = scores.map((s) => [s[0] ?? 0, s[1] ?? 0]);

  const reconstructionCurve: PcaReconstructionPoint[] = Array.from({ length: d }, (_, idx) => {
    const k = idx + 1;
    let retainedVariance = 0;
    for (let m = 0; m < k; m += 1) retainedVariance += eigenvalues[m];
    const lossVariance = Math.max(0, totalVariance - retainedVariance);
    const retainedRatio = totalVariance > 1e-12 ? retainedVariance / totalVariance : 1;
    const lossRatio = Math.max(0, 1 - retainedRatio);
    return {
      k,
      retainedVariance,
      retainedRatio,
      retainedPct: retainedRatio * 100,
      lossVariance,
      lossRatio,
      lossPct: lossRatio * 100,
      reconstructionMse: lossVariance,
      reconstructionSse: lossVariance * n,
    };
  });

  return {
    nSamples: n,
    nDims: d,
    standardized: standardize,
    featureNames,
    means,
    stds,
    covarianceMatrix,
    correlationMatrix,
    eigenvalues,
    totalVariance,
    explainedVarianceRatio,
    cumulativeVarianceRatio,
    components: eigenvectors,
    scores,
    projected2D,
    reconstructionCurve,
  };
}

/** 用前 k 个主成分重建数据，并计算 Z 空间与原始空间误差及逐维 R² */
export function reconstructFromPca(
  model: PcaModelResult,
  kInput: number,
): PcaReconstructionResult {
  const { nSamples: n, nDims: d, scores, components, means, stds, standardized } = model;
  const k = Math.max(1, Math.min(d, Math.round(kInput)));

  if (n === 0 || d === 0) {
    return {
      k,
      reconstructedZ: [],
      reconstructedRaw: [],
      mseZ: 0,
      sseZ: 0,
      mseRaw: 0,
      retainedRatio: 1,
      lossRatio: 0,
      perFeatureR2: [],
    };
  }

  const reconstructedZ = scores.map((row) =>
    Array.from({ length: d }, (_, j) => {
      let sum = 0;
      for (let m = 0; m < k; m += 1) {
        sum += row[m] * components[m][j];
      }
      return sum;
    }),
  );

  // 从全部成分还原完整 Z 矩阵（无损基准）
  const fullZ = scores.map((row) =>
    Array.from({ length: d }, (_, j) => {
      let sum = 0;
      for (let m = 0; m < d; m += 1) {
        sum += row[m] * components[m][j];
      }
      return sum;
    }),
  );

  const reconstructedRaw = reconstructedZ.map((row) =>
    row.map((zVal, j) => (standardized ? zVal * stds[j] + means[j] : zVal + means[j])),
  );

  let sseZ = 0;
  let sseRaw = 0;
  const perFeatureTot = Array<number>(d).fill(0);
  const perFeatureErr = Array<number>(d).fill(0);

  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < d; j += 1) {
      const diffZ = fullZ[i][j] - reconstructedZ[i][j];
      sseZ += diffZ * diffZ;
      const diffRaw = standardized ? diffZ * stds[j] : diffZ;
      sseRaw += diffRaw * diffRaw;
      perFeatureTot[j] += fullZ[i][j] * fullZ[i][j];
      perFeatureErr[j] += diffZ * diffZ;
    }
  }

  const perFeatureR2 = perFeatureTot.map((tot, j) => {
    if (tot <= 1e-12) return 100;
    return Math.max(0, Math.min(100, (1 - perFeatureErr[j] / tot) * 100));
  });

  const retainedRatio = model.cumulativeVarianceRatio[k - 1] ?? 1;
  return {
    k,
    reconstructedZ,
    reconstructedRaw,
    mseZ: sseZ / n,
    sseZ,
    mseRaw: sseRaw / n,
    retainedRatio,
    lossRatio: Math.max(0, 1 - retainedRatio),
    perFeatureR2,
  };
}

function normalizeAngle0To180(deg: number): number {
  const mod = ((deg % 180) + 180) % 180;
  return mod === 180 ? 0 : mod;
}

/** 2D 相机投影计算：返回投影方差、正交垂线误差（保证 projectedVar + orthoError === totalVar） */
export function projectAtAngle(
  points2d: readonly Point2D[],
  thetaDeg: number,
): CameraProjectionResult {
  const n = points2d.length;
  const cleanAngle = normalizeAngle0To180(thetaDeg);
  if (n === 0) {
    return {
      thetaDeg: cleanAngle,
      optimalThetaDeg: 0,
      optimalRetainedPct: 100,
      worstThetaDeg: 90,
      worstRetainedPct: 0,
      centroid: [0, 0],
      totalVar: 0,
      projectedVar: 0,
      orthoError: 0,
      totalSse: 0,
      projSse: 0,
      orthoSse: 0,
      retainedPct: 100,
      errorPct: 0,
      points: [],
    };
  }

  const mx = points2d.reduce((acc, p) => acc + p.x, 0) / n;
  const my = points2d.reduce((acc, p) => acc + p.y, 0) / n;

  const pca2 = fitPca(
    points2d.map((p) => [p.x, p.y]),
    { standardize: false, featureNames: ["x", "y"] },
  );
  const pc1 = pca2.components[0] ?? [1, 0];
  const optimalThetaDeg = normalizeAngle0To180((Math.atan2(pc1[1], pc1[0]) * 180) / Math.PI);
  const worstThetaDeg = normalizeAngle0To180(optimalThetaDeg + 90);
  const optimalRetainedPct = (pca2.explainedVarianceRatio[0] ?? 1) * 100;
  const worstRetainedPct = (pca2.explainedVarianceRatio[1] ?? 0) * 100;

  const rad = (cleanAngle * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);

  let totalSse = 0;
  let projSse = 0;
  let orthoSse = 0;

  const projectedPoints: CameraProjectionPoint[] = points2d.map((pt) => {
    const dx = pt.x - mx;
    const dy = pt.y - my;
    const t = dx * ux + dy * uy;
    const perp = -dx * uy + dy * ux;
    totalSse += dx * dx + dy * dy;
    projSse += t * t;
    orthoSse += perp * perp;
    return {
      ...pt,
      projX: mx + t * ux,
      projY: my + t * uy,
      t,
      perpDist: Math.abs(perp),
    };
  });

  const totalVar = totalSse / n;
  const projectedVar = projSse / n;
  const orthoError = orthoSse / n;
  const retainedPct = totalVar > 1e-12 ? (projectedVar / totalVar) * 100 : 100;
  const errorPct = totalVar > 1e-12 ? (orthoError / totalVar) * 100 : 0;

  return {
    thetaDeg: cleanAngle,
    optimalThetaDeg,
    optimalRetainedPct,
    worstThetaDeg,
    worstRetainedPct,
    centroid: [mx, my],
    totalVar,
    projectedVar,
    orthoError,
    totalSse,
    projSse,
    orthoSse,
    retainedPct,
    errorPct,
    points: projectedPoints,
  };
}

/** 幂迭代步进动画轨迹：从固定探测向量出发逼近 PC1 */
export function runPowerIterationTrace(
  covMatrix: readonly (readonly number[])[],
  pc1Vector: readonly number[],
  totalVariance: number,
  steps = 8,
): PowerIterationStep[] {
  const d = covMatrix.length;
  if (d === 0) return [];

  // 选择一个故意不对齐 PC1 的确定性初始探测方向
  let vec: number[] = Array.from({ length: d }, (_, j): number => (j % 2 === 0 ? 0.35 : -0.8));
  if (d === 2) vec = [0.25, -0.97];
  const initNorm = Math.hypot(...vec) || 1;
  vec = vec.map((v) => v / initNorm);

  const pcNorm = Math.hypot(...pc1Vector) || 1;
  const pcUnit = pc1Vector.map((v) => v / pcNorm);

  const evalStep = (step: number, v: number[]): PowerIterationStep => {
    const mv = covMatrix.map((row) => row.reduce((acc, a, j) => acc + a * v[j], 0));
    const rayleighVariance = v.reduce((acc, vi, i) => acc + vi * mv[i], 0);
    const dotPc1 = Math.abs(v.reduce((acc, vi, i) => acc + vi * (pcUnit[i] ?? 0), 0));
    return {
      step,
      vector: v,
      rayleighVariance,
      cosineSimilarityToPc1: Math.min(1, dotPc1),
      explainedPct: totalVariance > 1e-12 ? (rayleighVariance / totalVariance) * 100 : 0,
    };
  };

  const trace: PowerIterationStep[] = [evalStep(0, vec)];
  for (let s = 1; s <= steps; s += 1) {
    const next = covMatrix.map((row) => row.reduce((acc, a, j) => acc + a * vec[j], 0));
    const norm = Math.hypot(...next) || 1;
    vec = next.map((v) => v / norm);
    // 与 PC1 保持同一方向号便于展示对比
    const dot = vec.reduce((acc, vi, i) => acc + vi * (pcUnit[i] ?? 0), 0);
    if (dot < 0) vec = vec.map((v) => -v);
    trace.push(evalStep(s, vec));
  }
  return trace;
}

/** 情景 1 & 关卡 1 使用的 2D「学习投入 × 体能综合分」相关性挑战数据集 */
export function buildIntro2dDataset(): {
  points: Point2D[];
  xLabel: string;
  yLabel: string;
  xUnit: string;
  yUnit: string;
  optimalThetaDeg: number;
  optimalRetainedPct: number;
  worstThetaDeg: number;
  worstRetainedPct: number;
} {
  const points: Point2D[] = [
    { id: "I01", name: "01号", x: 20, y: 31, category: "起步组" },
    { id: "I02", name: "02号", x: 25, y: 24, category: "起步组" },
    { id: "I03", name: "03号", x: 29, y: 38, category: "起步组" },
    { id: "I04", name: "04号", x: 33, y: 31, category: "起步组" },
    { id: "I05", name: "05号", x: 38, y: 46, category: "起步组" },
    { id: "I06", name: "06号", x: 42, y: 39, category: "起步组" },
    { id: "I07", name: "07号", x: 47, y: 53, category: "稳步组" },
    { id: "I08", name: "08号", x: 51, y: 45, category: "稳步组" },
    { id: "I09", name: "09号", x: 55, y: 61, category: "稳步组" },
    { id: "I10", name: "10号", x: 60, y: 52, category: "稳步组" },
    { id: "I11", name: "11号", x: 64, y: 69, category: "稳步组" },
    { id: "I12", name: "12号", x: 69, y: 60, category: "稳步组" },
    { id: "I13", name: "13号", x: 73, y: 76, category: "领先组" },
    { id: "I14", name: "14号", x: 77, y: 68, category: "领先组" },
    { id: "I15", name: "15号", x: 82, y: 84, category: "领先组" },
    { id: "I16", name: "16号", x: 86, y: 76, category: "领先组" },
    { id: "I17", name: "17号", x: 90, y: 92, category: "领先组" },
    { id: "I18", name: "18号", x: 94, y: 83, category: "领先组" },
    // 两个对比测试点：沿主轴明显分处两端，但在错误垂直视角下会叠成重影
    {
      id: "T-A",
      name: "对比生 A",
      x: 34,
      y: 38,
      category: "对比生",
      isTest: true,
      note: "学习与体能都处于较低区间的测试生 A",
    },
    {
      id: "T-B",
      name: "对比生 B",
      x: 80,
      y: 78,
      category: "对比生",
      isTest: true,
      note: "学习与体能都处于领先区间的测试生 B，与 A 差距巨大",
    },
  ];

  const probe = projectAtAngle(points, 0);
  return {
    points,
    xLabel: "学习专注投入度",
    yLabel: "体能综合测试分",
    xUnit: "分",
    yUnit: "分",
    optimalThetaDeg: probe.optimalThetaDeg,
    optimalRetainedPct: probe.optimalRetainedPct,
    worstThetaDeg: probe.worstThetaDeg,
    worstRetainedPct: probe.worstRetainedPct,
  };
}

/** 非线性同心圆反例：证明线性 PCA 对弯曲/径向流形无能为力 */
export function buildConcentricRings2dDataset(): {
  points: (Point2D & { ringLabel: "内圈" | "外环" })[];
  pca: PcaModelResult;
  linearSeparationAtPc1Pct: number;
  summary: string;
} {
  const points: (Point2D & { ringLabel: "内圈" | "外环" })[] = [];
  const innerCount = 16;
  const outerCount = 24;

  for (let i = 0; i < innerCount; i += 1) {
    const a = (i / innerCount) * Math.PI * 2;
    const r = 0.3 + (i % 3) * 0.04;
    points.push({
      id: `R-IN-${i + 1}`,
      name: `内圈#${i + 1}`,
      x: Number((r * Math.cos(a)).toFixed(3)),
      y: Number((r * Math.sin(a)).toFixed(3)),
      category: "内圈",
      ringLabel: "内圈",
    });
  }
  for (let i = 0; i < outerCount; i += 1) {
    const a = (i / outerCount) * Math.PI * 2 + 0.13;
    const r = 0.88 + (i % 3) * 0.04;
    points.push({
      id: `R-OUT-${i + 1}`,
      name: `外环#${i + 1}`,
      x: Number((r * Math.cos(a)).toFixed(3)),
      y: Number((r * Math.sin(a)).toFixed(3)),
      category: "外环",
      ringLabel: "外环",
    });
  }

  const pca = fitPca(
    points.map((p) => [p.x, p.y]),
    { standardize: false, featureNames: ["X₁", "X₂"] },
  );

  // 检验沿 PC1 的 1D 阈值能达到的最佳线性二分类率（约 60% 左右，实质无法分离内圈和外环）
  const tVals = points.map((p, idx) => ({
    t: pca.projected2D[idx][0],
    cls: p.ringLabel === "内圈" ? 1 : 0,
  }));
  tVals.sort((a, b) => a.t - b.t);
  let bestAcc = 0;
  for (let i = 0; i <= tVals.length; i += 1) {
    const cut = i === 0 ? -99 : i === tVals.length ? 99 : (tVals[i - 1].t + tVals[i].t) / 2;
    const acc1 = tVals.filter((v) => (v.t <= cut ? 1 : 0) === v.cls).length / tVals.length;
    const acc2 = tVals.filter((v) => (v.t > cut ? 1 : 0) === v.cls).length / tVals.length;
    bestAcc = Math.max(bestAcc, acc1, acc2);
  }
  const linearSeparationAtPc1Pct = Number((bestAcc * 100).toFixed(1));

  return {
    points,
    pca,
    linearSeparationAtPc1Pct,
    summary: `同心圆在 PC1/PC2 上方差各占 ${(pca.explainedVarianceRatio[0] * 100).toFixed(1)}% vs ${(pca.explainedVarianceRatio[1] * 100).toFixed(1)}%，沿 PC1 做 1D 投影后内圈与外环彻底混叠（最佳线性切分仅 ${linearSeparationAtPc1Pct}%），必须借助非线性 Kernel PCA 或 RBF 升维。`,
  };
}

/** 将 BUILTIN_CLASS_SAMPLES 转换为 6 维矩阵，支持「日常活动×60分钟炸弹」与异常生过滤 */
export function transformClass6dSamples(
  samples: readonly KnnStudentSample[],
  options: Class6dOptions = {},
): {
  resolvedOptions: Required<Class6dOptions>;
  activeSamples: KnnStudentSample[];
  matrix: number[][];
  featureNames: string[];
  featureUnits: string[];
} {
  const resolvedOptions: Required<Class6dOptions> = {
    scaleBomb: Boolean(options.scaleBomb),
    scaleBombDim: options.scaleBombDim ?? PCA_SCALE_BOMB_DIM,
    scaleBombFactor: options.scaleBombFactor ?? PCA_SCALE_BOMB_FACTOR,
    standardized: options.standardized ?? true,
    excludeOutliers: Boolean(options.excludeOutliers),
  };

  const activeSamples = resolvedOptions.excludeOutliers
    ? samples.filter((s) => !s.isOutlier)
    : [...samples];

  const matrix = activeSamples.map((s) =>
    s.features.map((val, j) =>
      resolvedOptions.scaleBomb && j === resolvedOptions.scaleBombDim
        ? val * resolvedOptions.scaleBombFactor
        : val,
    ),
  );

  const featureNames = [...PCA_CLASS_DIM_NAMES];
  const featureUnits = PCA_CLASS_DIM_NAMES.map((_, j) =>
    resolvedOptions.scaleBomb && j === resolvedOptions.scaleBombDim ? "分钟/周" : "天/周",
  );

  return { resolvedOptions, activeSamples, matrix, featureNames, featureUnits };
}

/** 完整分析 6 维班级运动档案的 PCA 结构、Biplot 载荷、2D 重建误差与幂迭代轨迹 */
export function analyzeClass6dPca(
  samples: readonly KnnStudentSample[],
  options: Class6dOptions = {},
): Class6dPcaResult {
  const { resolvedOptions, activeSamples, matrix, featureNames, featureUnits } =
    transformClass6dSamples(samples, options);

  const model = fitPca(matrix, {
    standardize: resolvedOptions.standardized,
    featureNames,
  });

  const rec2 = reconstructFromPca(model, 2);

  // 计算「硬选前 2 维（球类对抗 + 力量）」在同一特征空间下的方差保留比例
  let rawFirst2RetainedPct = 0;
  if (model.nSamples > 0 && model.nDims >= 2) {
    if (resolvedOptions.standardized) {
      rawFirst2RetainedPct = (2 / model.nDims) * 100;
    } else {
      const cov = model.covarianceMatrix;
      const tot = model.totalVariance;
      const first2Var = (cov[0]?.[0] ?? 0) + (cov[1]?.[1] ?? 0);
      rawFirst2RetainedPct = tot > 1e-12 ? (first2Var / tot) * 100 : 0;
    }
  }

  const students: Class6dStudentView[] = activeSamples.map((s, idx) => {
    const transformedFeatures = matrix[idx] ?? [...s.features];
    const reconstructed2DRaw = rec2.reconstructedRaw[idx] ?? [...transformedFeatures];
    let errSq = 0;
    for (let j = 0; j < transformedFeatures.length; j += 1) {
      const dRaw = transformedFeatures[j] - reconstructed2DRaw[j];
      const dScaled = resolvedOptions.standardized ? dRaw / (model.stds[j] || 1) : dRaw;
      errSq += dScaled * dScaled;
    }
    return {
      id: s.id,
      name: s.name,
      label: s.label,
      isOutlier: Boolean(s.isOutlier),
      note: s.note,
      rawFeatures: [...s.features],
      transformedFeatures,
      pc1: model.projected2D[idx]?.[0] ?? 0,
      pc2: model.projected2D[idx]?.[1] ?? 0,
      scores: model.scores[idx] ?? [],
      reconstructed2DRaw,
      reconstructionError2D: Math.sqrt(errSq / Math.max(1, model.nDims)),
    };
  });

  const balancedFeatureCoverage2DPct =
    rec2.perFeatureR2.length > 0
      ? rec2.perFeatureR2.reduce((acc, v) => acc + v, 0) / rec2.perFeatureR2.length
      : 0;

  const perFeatureR2AtK = (k: number) => reconstructFromPca(model, k).perFeatureR2;

  const powerIterationSteps = runPowerIterationTrace(
    model.covarianceMatrix,
    model.components[0] ?? [],
    model.totalVariance,
    8,
  );

  return {
    options: resolvedOptions,
    featureNames,
    featureUnits,
    model,
    students,
    rawFirst2FeatureNames: [featureNames[0] ?? "球类对抗", featureNames[1] ?? "力量"],
    rawFirst2RetainedPct,
    pc2RetainedPct: (model.cumulativeVarianceRatio[1] ?? 0) * 100,
    pc3RetainedPct: (model.cumulativeVarianceRatio[2] ?? 0) * 100,
    balancedFeatureCoverage2DPct,
    perFeatureR2AtK,
    powerIterationSteps,
  };
}

/** 计算二维散点安全包围盒，避免散点贴边裁切 */
export function computePca2dBounds(
  points: readonly { x: number; y: number }[],
  padRatio = 0.14,
): { minX: number; maxX: number; minY: number; maxY: number } {
  if (points.length === 0) return { minX: -1, maxX: 1, minY: -1, maxY: 1 };
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanX = Math.max(0.5, maxX - minX);
  const spanY = Math.max(0.5, maxY - minY);
  return {
    minX: minX - spanX * padRatio,
    maxX: maxX + spanX * padRatio,
    minY: minY - spanY * padRatio,
    maxY: maxY + spanY * padRatio,
  };
}

const PCA_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "pca-q1",
    prompt: "为什么在 2D 投影中寻找「投影方差最大」的方向（PC1），等价于寻找「红色垂线投影误差最小」的方向？",
    options: [
      {
        key: "A",
        text: "中心化后样本到原点的总方差恒定，由勾股定理等于投影方差加垂线误差平方和",
      },
      { key: "B", text: "因为旋转投影方向时，所有样本点之间的真实欧氏距离都会按统一比例自动缩小" },
      { key: "C", text: "因为投影误差会随着方向角增大而自动清零，只保留沿主坐标轴的原始坐标值" },
      { key: "D", text: "因为 PCA 会预先剔除垂线较远的离群样本，从而把剩余点的投影残差直接归零" },
    ],
    answer: "A",
    explanation:
      "对任意旋转角 θ，样本到重心的总平方和恒等于投影轴上的方差加上垂直投影残差平方和，因此拉大影子分布必然压低信息丢失。",
  },
  {
    id: "pca-q2",
    prompt: "在 6 维班级运动数据中，如果把「日常活动」从天/周（0~7）改用分钟/周（0~420，×60）记录且不做 Z-Score 标准化，PCA 会发生什么？",
    options: [
      { key: "A", text: "PC1 会更加聚焦在「球类对抗」与「技巧」之间的正相关协同配合关系上" },
      {
        key: "B",
        text: "「日常活动」方差放大 3600 倍绑架 PC1，主成分几乎只反映这一项",
      },
      { key: "C", text: "协方差矩阵在特征分解前会自动把所有维度除以 60，保证尺度完全一致" },
      { key: "D", text: "2D 主成分星图的空间分布和全部做过 Z-Score 标准化后保持完全一致" },
    ],
    answer: "B",
    explanation:
      "PCA 直接最大化原始方差；单位放大 60 倍会让方差放大 3600 倍。启用 Z-Score 标准化（减均值除以标准差）才能消除量纲绑架。",
  },
  {
    id: "pca-q3",
    prompt: "相比于「硬选前 2 个原始特征（如只保留球类对抗和力量）」，为什么用 PCA 投影到 PC1+PC2 能在同样 2 维里保留近两倍的信息量？",
    options: [
      { key: "A", text: "因为 PCA 会在计算协方差之前偷偷复制原有样本，让训练数据总数直接翻倍" },
      {
        key: "B",
        text: "PCA 沿线性组合主轴旋转，把高相关特征合并进两条正交轴",
      },
      { key: "C", text: "因为 PCA 先用多层非线性神经网络重编码特征，再映射到二维平面展示结果" },
      { key: "D", text: "因为前两个原始特征的数值波动恰好几乎为零，舍弃后几乎不影响总方差分布" },
    ],
    answer: "B",
    explanation:
      "相关性强的特征（如 r=0.93 和 r=0.81）沿着同一主方向共变，PCA 用两条正交主轴就同时概括了多个高相关维度。",
  },
  {
    id: "pca-q4",
    prompt: "在 2D 主成分星图上叠加「6 维特征载荷箭头（Biplot）」时，如果两支箭头夹角很小且同向延伸，说明什么？",
    options: [
      { key: "A", text: "说明这两个原始特征在统计上完全相互独立，彼此的取值变化互不影响" },
      {
        key: "B",
        text: "两特征高度正相关，共同推动样本向箭头方向分布",
      },
      { key: "C", text: "说明这两个特征在箭头指向的方向上投影方差为零，对区分同学没有帮助" },
      { key: "D", text: "说明这两个特征里必然混入了大量填反或极端异常样本，需要立刻全部删除" },
    ],
    answer: "B",
    explanation:
      "在标准化 PCA 的 Biplot 中，载荷向量的方向表示原始特征对 PC1/PC2 的贡献权重，两箭头夹角余弦近似反映它们在投影平面中的相关性。",
  },
  {
    id: "pca-q5",
    prompt: "面对「内圈被外环包围」的同心圆分布，为什么传统线性 PCA 无论怎么旋转直线投影都无法把两类分开？",
    options: [
      { key: "A", text: "因为原始数据点没有在输入矩阵前先按样本编号或半径大小完成升序排列" },
      { key: "B", text: "同心圆呈径向对称的非线性结构，任何直线投影都会使内外环混叠" },
      { key: "C", text: "因为样本特征维度只有 2 维，而线性 PCA 算法本身只能处理高维数据集" },
      { key: "D", text: "因为没有在投影前先做 Z-Score 标准化，导致两个坐标轴的单位尺度失衡" },
    ],
    answer: "B",
    explanation:
      "标准 PCA 只能做线性旋转投影；对同心圆等弯曲或径向非线性流形，需要借助 Kernel PCA 或像第 6 课那样引入 x²+y² 等非线性特征映射。",
  },
];

export const PCA_QUIZ_QUESTIONS = rebalanceQuizOptions(PCA_QUIZ_QUESTIONS_RAW, ['A', 'C', 'B', 'D', 'C']);
