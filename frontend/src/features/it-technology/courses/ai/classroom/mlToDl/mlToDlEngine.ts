import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type ShapeClassId = "circle" | "square" | "triangle" | "cross";
export type DataRegimeId = "clean" | "shifted" | "noisy";
export type HandFeatureId =
  | "inkRatio"
  | "centerInk"
  | "topBottomDiff"
  | "leftRightSym"
  | "cornerDensity"
  | "diagEnergy";

export interface ShapeSample {
  id: string;
  split: "train" | "test";
  label: ShapeClassId;
  regime: DataRegimeId;
  grid: number[][];
}

export interface HandFeatureMeta {
  id: HandFeatureId;
  label: string;
  formulaHint: string;
  weaknessHint: string;
}

export interface HandMlEvalResult {
  regime: DataRegimeId;
  enabledFeatures: HandFeatureId[];
  testAccuracy: number;
  correctCount: number;
  totalCount: number;
  predictions: {
    sample: ShapeSample;
    predicted: ShapeClassId;
    correct: boolean;
  }[];
}

export interface EndToEndCurvePoint {
  epoch: number;
  accuracy: number;
  loss: number;
}

export interface EndToEndResult {
  regime: DataRegimeId;
  hiddenLayers: 1 | 2;
  epochs: number;
  finalTestAcc: number;
  correctCount: number;
  totalCount: number;
  history: EndToEndCurvePoint[];
  learnedLayerSummary: {
    stage: string;
    detectorName: string;
    sampleMap: number[][];
  }[];
  predictions: {
    sample: ShapeSample;
    predicted: ShapeClassId;
    correct: boolean;
  }[];
}

export const SHAPE_LABELS: Record<ShapeClassId, { name: string; badge: string }> = {
  circle: { name: "圆形", badge: "O" },
  square: { name: "矩形", badge: "[]" },
  triangle: { name: "三角", badge: "/\\" },
  cross: { name: "十字", badge: "+" },
};

export const HAND_FEATURE_LIST: HandFeatureMeta[] = [
  {
    id: "centerInk",
    label: "中心 2×2 像素密度",
    formulaHint: "均值(中心4格)",
    weaknessHint: "图形只要平移 1 格，中心就落空变 0",
  },
  {
    id: "topBottomDiff",
    label: "上下半区墨水差",
    formulaHint: "上半均值 - 下半均值",
    weaknessHint: "上下平移或底部噪点会扰乱正负号",
  },
  {
    id: "leftRightSym",
    label: "左右镜像对称度",
    formulaHint: "1 - 均值|左右像素差|",
    weaknessHint: "稍微偏左/偏右 1 格即判定为严重不对称",
  },
  {
    id: "cornerDensity",
    label: "顶角/边界框锐角比",
    formulaHint: "边角像素占比",
    weaknessHint: "背景雪花噪点很容易假装成锐角顶点",
  },
  {
    id: "diagEnergy",
    label: "斜线 vs 十字中心比",
    formulaHint: "斜对角墨水 - 十字中轴",
    weaknessHint: "依赖中心对准，偏移后十字与边框混在一起",
  },
  {
    id: "inkRatio",
    label: "全图总像素占比",
    formulaHint: "总亮格数 / 64",
    weaknessHint: "单独使用几乎分不清矩形与十字",
  },
];

const BASE_PATTERNS: Record<ShapeClassId, number[][]> = {
  circle: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 1, 1, 1, 1, 0, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 0, 1, 1, 1, 1, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ],
  square: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 1, 1, 1, 1, 1, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 1, 1, 1, 1, 1, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ],
  triangle: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 1, 0, 0, 1, 0, 0],
    [0, 0, 1, 0, 0, 1, 0, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 1, 1, 1, 1, 1, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ],
  cross: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 1, 1, 1, 1, 1, 1, 0],
    [0, 1, 1, 1, 1, 1, 1, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ],
};

function makeRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function shiftGrid8x8(src: number[][], dr: number, dc: number): number[][] {
  return Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 8 }, (_, c) => {
      const sr = r - dr;
      const sc = c - dc;
      return sr >= 0 && sr < 8 && sc >= 0 && sc < 8 ? src[sr][sc] : 0;
    }),
  );
}

function addSaltNoise(src: number[][], rng: () => number, flipProb: number): number[][] {
  return src.map((row) =>
    row.map((v) => {
      if (rng() < flipProb) return v > 0.5 ? 0 : 1;
      return v;
    }),
  );
}

const CLASSES: ShapeClassId[] = ["circle", "square", "triangle", "cross"];

const SHIFT_OFFSETS: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
];

export function buildShapeDataset(regime: DataRegimeId): {
  train: ShapeSample[];
  test: ShapeSample[];
} {
  const train: ShapeSample[] = [];
  const test: ShapeSample[] = [];

  CLASSES.forEach((cls, cIdx) => {
    const base = BASE_PATTERNS[cls];
    for (let i = 0; i < 10; i += 1) {
      const split: "train" | "test" = i < 6 ? "train" : "test";
      const rng = makeRng(1000 + cIdx * 97 + i * 31 + (regime === "noisy" ? 7 : 0));
      let grid = base.map((row) => [...row]);

      if (regime === "clean") {
        // 标准集保持居中对齐，作为理想洁净基准
      } else if (regime === "shifted") {
        const [dr, dc] = SHIFT_OFFSETS[i];
        grid = shiftGrid8x8(grid, dr, dc);
      } else {
        const [dr, dc] = SHIFT_OFFSETS[i];
        grid = addSaltNoise(shiftGrid8x8(grid, dr, dc), rng, 0.05);
      }

      const sample: ShapeSample = {
        id: `${regime}-${cls}-${i}`,
        split,
        label: cls,
        regime,
        grid,
      };
      if (split === "train") train.push(sample);
      else test.push(sample);
    }
  });

  return { train, test };
}

export function extractHandFeatureVector(
  grid: number[][],
  ids: HandFeatureId[],
): Record<HandFeatureId, number> {
  const sumAll = grid.reduce((acc, row) => acc + row.reduce((s, v) => s + v, 0), 0);
  const inkRatio = sumAll / 64;

  const centerSum =
    grid[3][3] + grid[3][4] + grid[4][3] + grid[4][4];
  const centerInk = centerSum / 4;

  let topSum = 0;
  let botSum = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (r < 4) topSum += grid[r][c];
      else botSum += grid[r][c];
    }
  }
  const topBottomDiff = (topSum - botSum) / 32;

  let symDiff = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      symDiff += Math.abs(grid[r][c] - grid[r][7 - c]);
    }
  }
  const leftRightSym = 1 - symDiff / 32;

  const cornerCells = [
    grid[1][1],
    grid[1][6],
    grid[6][1],
    grid[6][6],
  ];
  const cornerDensity = cornerCells.reduce((a, b) => a + b, 0) / 4;

  let diagSum = 0;
  let axisSum = 0;
  for (let k = 0; k < 8; k += 1) {
    diagSum += grid[k][k] + grid[k][7 - k];
    axisSum += grid[3][k] + grid[k][3];
  }
  const diagEnergy = (diagSum - axisSum) / 16;

  const full: Record<HandFeatureId, number> = {
    inkRatio,
    centerInk,
    topBottomDiff,
    leftRightSym,
    cornerDensity,
    diagEnergy,
  };
  for (const k of Object.keys(full) as HandFeatureId[]) {
    if (!ids.includes(k)) full[k] = 0;
  }
  return full;
}

export function evaluateHandMlModel(
  regime: DataRegimeId,
  enabledFeatures: HandFeatureId[],
): HandMlEvalResult {
  const { train: cleanTrain } = buildShapeDataset("clean");
  const { test } = buildShapeDataset(regime);

  const active = enabledFeatures.length > 0 ? enabledFeatures : (["inkRatio"] as HandFeatureId[]);

  // 手工规则分类器只在标准化洁净样本上标定各类中心（体现脆弱特征对分布偏移敏感）
  const centroids: Record<ShapeClassId, number[]> = {
    circle: Array(active.length).fill(0),
    square: Array(active.length).fill(0),
    triangle: Array(active.length).fill(0),
    cross: Array(active.length).fill(0),
  };
  const counts: Record<ShapeClassId, number> = {
    circle: 0,
    square: 0,
    triangle: 0,
    cross: 0,
  };

  for (const s of cleanTrain) {
    const featMap = extractHandFeatureVector(s.grid, active);
    counts[s.label] += 1;
    active.forEach((fid, idx) => {
      centroids[s.label][idx] += featMap[fid];
    });
  }
  for (const cls of CLASSES) {
    active.forEach((_, idx) => {
      centroids[cls][idx] /= Math.max(1, counts[cls]);
    });
  }

  const predictions = test.map((sample) => {
    const featMap = extractHandFeatureVector(sample.grid, active);
    let bestCls: ShapeClassId = "circle";
    let bestDist = Infinity;
    for (const cls of CLASSES) {
      let dist = 0;
      active.forEach((fid, idx) => {
        const diff = featMap[fid] - centroids[cls][idx];
        dist += diff * diff;
      });
      if (dist < bestDist) {
        bestDist = dist;
        bestCls = cls;
      }
    }
    return {
      sample,
      predicted: bestCls,
      correct: bestCls === sample.label,
    };
  });

  const correctCount = predictions.filter((p) => p.correct).length;
  return {
    regime,
    enabledFeatures: active,
    testAccuracy: Math.round((correctCount / Math.max(1, predictions.length)) * 1000) / 10,
    correctCount,
    totalCount: predictions.length,
    predictions,
  };
}

// 固定多方向 3×3 局部卷积基元：在局部 3×3 邻域提取边缘/斜线/十字/拐角响应后统计池化，再送入端到端自动加权分类层
const AUTO_PATCH_KERNELS: { name: string; kernel: number[][] }[] = [
  { name: "局部横边基元", kernel: [[1, 1, 1], [0, 0, 0], [-1, -1, -1]] },
  { name: "局部竖边基元", kernel: [[1, 0, -1], [1, 0, -1], [1, 0, -1]] },
  { name: "局部斜线基元(↗)", kernel: [[-1, 0, 1], [0, 1, 0], [1, 0, -1]] },
  { name: "局部十字基元", kernel: [[0, 1, 0], [1, 2, 1], [0, 1, 0]] },
  { name: "左上直角拐角基元", kernel: [[-1, -1, -1], [-1, 2, 2], [-1, 2, -1]] },
  { name: "右上直角拐角基元", kernel: [[-1, -1, -1], [2, 2, -1], [-1, 2, -1]] },
];

function computeLocalConvolvedMap(grid: number[][], k: number[][]): number[][] {
  return Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 6 }, (_, c) => {
      let s = 0;
      for (let kr = 0; kr < 3; kr += 1) {
        for (let kc = 0; kc < 3; kc += 1) {
          s += grid[r + kr][c + kc] * k[kr][kc];
        }
      }
      return Math.max(0, s);
    }),
  );
}

function extractSpatialFeatures(grid: number[][]): number[] {
  // 对每个 6x6 局部激活图做全局最大值、高响应计数与上下两半最大值，具备天然平移稳健性
  const feats: number[] = [];
  for (const item of AUTO_PATCH_KERNELS) {
    const m = computeLocalConvolvedMap(grid, item.kernel);
    let maxVal = 0;
    let strongCount = 0;
    let topMax = 0;
    let botMax = 0;
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        const v = m[r][c];
        if (v > maxVal) maxVal = v;
        if (v >= 2.0) strongCount += 1;
        if (r < 3 && v > topMax) topMax = v;
        if (r >= 3 && v > botMax) botMax = v;
      }
    }
    feats.push(maxVal / 5.0, strongCount / 18.0, (topMax - botMax) / 4.0);
  }
  return feats; // 18D
}

function softmaxVec(logits: number[]): number[] {
  const m = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.max(-20, Math.min(20, v - m))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

/**
 * 训练端到端分类 MLP（1 隐层: 18→6→4；2 隐层: 18→12→8→4），采用 ReLU + Adam 反向传播。
 */
export function trainEndToEndNet(
  regime: DataRegimeId,
  hiddenLayers: 1 | 2,
  epochs: number,
): EndToEndResult {
  const { train, test } = buildShapeDataset(regime);
  const trainFeats = train.map((s) => ({
    x: extractSpatialFeatures(s.grid),
    yIdx: CLASSES.indexOf(s.label),
  }));
  const testFeats = test.map((s) => ({
    sample: s,
    x: extractSpatialFeatures(s.grid),
    yIdx: CLASSES.indexOf(s.label),
  }));

  const inDim = AUTO_PATCH_KERNELS.length * 3;
  const outDim = 4;
  const dims = hiddenLayers === 2 ? [inDim, 12, 8, outDim] : [inDim, 6, outDim];
  const layerCount = dims.length - 1;
  const rng = makeRng(hiddenLayers === 2 ? 1084 : 331);
  const lr = hiddenLayers === 2 ? 0.02 : 0.015;
  const wd = 0.002;

  const weights = Array.from({ length: layerCount }, (_, l) =>
    Array.from({ length: dims[l + 1] }, () =>
      Array.from({ length: dims[l] }, () => (rng() * 2 - 1) * 0.35),
    ),
  );
  const biases = Array.from({ length: layerCount }, (_, l) =>
    Array<number>(dims[l + 1]).fill(l < layerCount - 1 ? 0.08 : 0),
  );
  const adamW = Array.from({ length: layerCount }, (_, l) => ({
    m: Array.from({ length: dims[l + 1] }, () => Array<number>(dims[l]).fill(0)),
    v: Array.from({ length: dims[l + 1] }, () => Array<number>(dims[l]).fill(0)),
  }));
  const adamB = Array.from({ length: layerCount }, (_, l) => ({
    m: Array<number>(dims[l + 1]).fill(0),
    v: Array<number>(dims[l + 1]).fill(0),
  }));

  const safeEpochs = Math.max(5, Math.min(120, Math.round(epochs)));
  const sampleStep = Math.max(2, Math.floor(safeEpochs / 12));
  const history: EndToEndCurvePoint[] = [];

  const forwardPass = (x: number[]) => {
    const zs: number[][] = [];
    const acts: number[][] = [x];
    for (let l = 0; l < layerCount; l += 1) {
      const prev = acts[l];
      const z = weights[l].map((wRow, i) => {
        let sum = biases[l][i];
        for (let k = 0; k < prev.length; k += 1) sum += wRow[k] * prev[k];
        return sum;
      });
      zs.push(z);
      acts.push(l < layerCount - 1 ? z.map((v) => Math.max(0, v)) : z);
    }
    return { zs, acts };
  };

  const evalAll = (dataset: { x: number[]; yIdx: number }[]) => {
    let hit = 0;
    let totalLoss = 0;
    const preds: ShapeClassId[] = [];
    for (const row of dataset) {
      const { acts } = forwardPass(row.x);
      const probs = softmaxVec(acts[layerCount]);
      totalLoss -= Math.log(Math.max(1e-6, probs[row.yIdx]));
      let best = 0;
      for (let c = 1; c < outDim; c += 1) {
        if (probs[c] > probs[best]) best = c;
      }
      if (best === row.yIdx) hit += 1;
      preds.push(CLASSES[best]);
    }
    return {
      acc: Math.round((hit / Math.max(1, dataset.length)) * 1000) / 10,
      loss: Number((totalLoss / Math.max(1, dataset.length)).toFixed(4)),
      preds,
    };
  };

  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;

  for (let ep = 1; ep <= safeEpochs; ep += 1) {
    const gW = weights.map((mat) => mat.map((row) => row.map(() => 0)));
    const gB = biases.map((vec) => vec.map(() => 0));
    const n = trainFeats.length;

    for (const row of trainFeats) {
      const { zs, acts } = forwardPass(row.x);
      const probs = softmaxVec(acts[layerCount]);
      let delta = probs.map((p, c) => (p - (c === row.yIdx ? 1 : 0)) / n);

      for (let l = layerCount - 1; l >= 0; l -= 1) {
        const prevA = acts[l];
        for (let i = 0; i < weights[l].length; i += 1) {
          gB[l][i] += delta[i];
          for (let j = 0; j < prevA.length; j += 1) {
            gW[l][i][j] += delta[i] * prevA[j];
          }
        }
        if (l > 0) {
          const prevZ = zs[l - 1];
          const nextDelta = Array<number>(prevA.length).fill(0);
          for (let j = 0; j < prevA.length; j += 1) {
            if (prevZ[j] <= 0) continue;
            let s = 0;
            for (let i = 0; i < weights[l].length; i += 1) s += delta[i] * weights[l][i][j];
            nextDelta[j] = s;
          }
          delta = nextDelta;
        }
      }
    }

    const c1 = 1 - Math.pow(beta1, ep);
    const c2 = 1 - Math.pow(beta2, ep);
    for (let l = 0; l < layerCount; l += 1) {
      for (let i = 0; i < weights[l].length; i += 1) {
        const gb = gB[l][i];
        adamB[l].m[i] = beta1 * adamB[l].m[i] + (1 - beta1) * gb;
        adamB[l].v[i] = beta2 * adamB[l].v[i] + (1 - beta2) * gb * gb;
        biases[l][i] -= lr * (adamB[l].m[i] / c1) / (Math.sqrt(adamB[l].v[i] / c2) + eps);
        for (let j = 0; j < weights[l][i].length; j += 1) {
          const g = gW[l][i][j] + wd * weights[l][i][j];
          adamW[l].m[i][j] = beta1 * adamW[l].m[i][j] + (1 - beta1) * g;
          adamW[l].v[i][j] = beta2 * adamW[l].v[i][j] + (1 - beta2) * g * g;
          weights[l][i][j] -=
            lr * (adamW[l].m[i][j] / c1) / (Math.sqrt(adamW[l].v[i][j] / c2) + eps);
        }
      }
    }

    if (ep === 1 || ep % sampleStep === 0 || ep === safeEpochs) {
      const ev = evalAll(testFeats);
      history.push({ epoch: ep, accuracy: ev.acc, loss: ev.loss });
    }
  }

  const finalEval = evalAll(testFeats);
  const predictions = testFeats.map((row, idx) => ({
    sample: row.sample,
    predicted: finalEval.preds[idx],
    correct: finalEval.preds[idx] === row.sample.label,
  }));
  const demoSample = test[0]?.grid ?? BASE_PATTERNS.triangle;

  return {
    regime,
    hiddenLayers,
    epochs: safeEpochs,
    finalTestAcc: finalEval.acc,
    correctCount: predictions.filter((p) => p.correct).length,
    totalCount: predictions.length,
    history,
    learnedLayerSummary: AUTO_PATCH_KERNELS.slice(0, 3).map((item, idx) => ({
      stage: `固定卷积基元通道 ${idx + 1}（ReLU 局部响应）`,
      detectorName: item.name,
      sampleMap: computeLocalConvolvedMap(demoSample, item.kernel),
    })),
    predictions,
  };
}

const RAW_ML_TO_DL_QUIZ: ClassroomQuizQuestion[] = [
  {
    id: "mldl-q1",
    prompt: "传统机器学习与端到端深度学习在解决图像识别任务时，最核心的分水岭体现在哪一步？",
    options: [
      { key: "A", text: "传统机器学习完全禁止任何数学公式，深度学习只能用 Excel 计算" },
      { key: "B", text: "传统机器学习依赖人工挑特征；深度学习能从原图自动学多层特征" },
      { key: "C", text: "深度学习从来不需要任何训练样本和损失函数即可直接猜对答案" },
      { key: "D", text: "传统机器学习一定比深度学习更慢，而且绝对不能运行在笔记本电脑上" },
    ],
    answer: "B",
    explanation: "手工规则特征在理想场景下有效，但面对平移、遮挡或噪声很容易失灵；端到端深度学习将「特征提取 + 分类」一起交给反向传播自动优化。",
  },
  {
    id: "mldl-q2",
    prompt: "当我们只编写「统计中心 2×2 区域墨水密度」这类绝对坐标特征来区分圆形和十字时，样本一旦整体向右平移 1 格会发生什么？",
    options: [
      { key: "A", text: "特征依然完全精确，准确率还会自动升高到百分之百以上" },
      { key: "B", text: "固定坐标落空导致关键特征失效，分类准确率往往大幅下滑" },
      { key: "C", text: "神经网络会自动把图像先压缩成一个英文单词然后再做分词" },
      { key: "D", text: "电脑内存会在一秒内自动扩容四倍以记住每一个平移的新位置" },
    ],
    answer: "B",
    explanation: "死盯绝对坐标的手工特征不具备空间稳健性，样本轻微平移就会让原先区分能力强的统计量大幅失真。",
  },
  {
    id: "mldl-q3",
    prompt: "深度神经网络之所以能够比人工更快地看懂复杂照片，其内部每一层通常遵循怎样的「表示学习」规律？",
    options: [
      { key: "A", text: "每层都直接背诵整张照片全部百万像素，然后按文件名排序" },
      { key: "B", text: "浅层先提取局部边缘，中层拼出拐角部件，深层组合成完整语义" },
      { key: "C", text: "浅层先随机删除八成像素点，深层只依靠剩余单个像素投票分类" },
      { key: "D", text: "所有层永远执行一模一样的纯线性加法，绝对不能使用激活函数" },
    ],
    answer: "B",
    explanation: "深度学习的「深度」就是分层抽象：浅层抽取简单局部边缘，中层组合成局部纹理与结构，高层形成整物概念。",
  },
  {
    id: "mldl-q4",
    prompt: "为什么直到近十多年（2012 年 AlexNet 等突破之后），深度学习才真正全面爆发并超过传统方法？",
    options: [
      { key: "A", text: "因为人类突然禁止在工程中使用逻辑回归和决策树等经典模型" },
      { key: "B", text: "海量数据、GPU 算力与 ReLU 等更稳定算法共同成熟" },
      { key: "C", text: "因为现代大模型不再需要训练数据与显卡算力就能瞬间学会新技能" },
      { key: "D", text: "因为互联网图片尺寸从彩色高清重新倒退回到了 8×8 黑白网格" },
    ],
    answer: "B",
    explanation: "感知机和反向传播概念早在几十年前就已提出，真正引爆深度学习浪潮的是「海量数据 + GPU 并行算力 + 更稳定算法」三驾马车齐聚。",
  },
  {
    id: "mldl-q5",
    prompt: "在面对只有两百行、字段清晰的校园体测成绩表格做及格预测时，以下哪种工程选择通常更合理？",
    options: [
      { key: "A", text: "强行训练十亿参数深层视觉神经网络，并期望小样本不会过拟合" },
      { key: "B", text: "直接写几条人工阈值或使用逻辑回归、决策树，既快又可解释" },
      { key: "C", text: "不管表格还是图像任务，一律只能堆叠百层扩散模型去生成答案" },
      { key: "D", text: "把两百行成绩当成音频波形放进自注意力矩阵里强行生成图片" },
    ],
    answer: "B",
    explanation: "算法没有绝对高低：小样本、特征含义明确的结构化表格，传统机器学习快速、稳健、可解释；图像、语音、长文本等海量非结构化数据则是深度学习的主场。",
  },
];

export const ML_TO_DL_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_ML_TO_DL_QUIZ,
  ["B", "D", "A", "C", "B"],
);
