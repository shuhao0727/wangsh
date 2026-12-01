import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";
import { buildMlpPreset, type MlpPoint } from "../mlpEngine";

export type BackpropActKind = "relu" | "sigmoid" | "tanh" | "linear" | "leaky_relu";
export type BackpropRaceDataset = "xor_hard" | "rings" | "moons";

export interface MiniNetWeights {
  w1: [[number, number], [number, number]];
  b1: [number, number];
  w2: [number, number];
  b2: number;
}

export type BackpropEdgeId = "w11" | "w12" | "w21" | "w22" | "w_out1" | "w_out2";

export interface EdgeBlameItem {
  id: BackpropEdgeId;
  label: string;
  from: string;
  to: string;
  weight: number;
  grad: number;
  absGrad: number;
  nextWeight: number;
  upstreamErr: number;
  localDeriv: number;
  upstreamInput: number;
  formulaText: string;
}

export interface BackpropStepTrace {
  x1: number;
  x2: number;
  target: number;
  act: BackpropActKind;
  lr: number;
  zh: [number, number];
  ah: [number, number];
  daDz: [number, number];
  zOut: number;
  yHat: number;
  loss: number;
  dOut: number;
  gw1: [[number, number], [number, number]];
  gb1: [number, number];
  gw2: [number, number];
  gb2: number;
  edges: EdgeBlameItem[];
  blameRank: EdgeBlameItem[];
  nextWeights: MiniNetWeights;
  nextLoss: number;
}

export interface DeepGradientFlowResult {
  depth: number;
  act: BackpropActKind;
  initScale: number;
  biasShift: number;
  /** 每层相对于输出层 (1.0) 的梯度保留幅值：索引 0 为第 1 隐藏层（最靠近输入） */
  layerMagnitudes: number[];
  survivalRatio: number;
  diagnosis: "healthy" | "vanishing" | "dead_relu" | "linear_collapse";
  diagnosisText: string;
}

export interface RaceSeriesEntry {
  act: "relu" | "tanh" | "sigmoid" | "linear";
  label: string;
  history: { epoch: number; loss: number; accuracy: number }[];
  finalAccuracy: number;
  finalLoss: number;
}

export interface ActivationRaceResult {
  datasetKey: BackpropRaceDataset;
  points: MlpPoint[];
  series: RaceSeriesEntry[];
}

export interface BackpropLabLog {
  id: string;
  timestamp: string;
  datasetLabel: string;
  summary: string;
  bestActLabel: string;
  bestAccuracy: number;
  sigmoidAccuracy: number;
}

export const DEFAULT_BACKPROP_WEIGHTS: MiniNetWeights = {
  w1: [
    [1.15, -0.85],
    [-0.75, 1.25],
  ],
  b1: [0.25, -0.15],
  w2: [1.35, -1.15],
  b2: 0.1,
};

export const INTRO_WRONG_WEIGHTS: MiniNetWeights = {
  w1: [
    [0.85, -0.65],
    [0.55, -0.8],
  ],
  b1: [0.25, 0.2],
  w2: [-0.75, -0.55],
  b2: -0.1,
};

export const DEAD_RELU_START_WEIGHTS: MiniNetWeights = {
  w1: [
    [0.85, 0.7],
    [-0.65, 0.9],
  ],
  b1: [-3.8, -4.1],
  w2: [1.1, 1.05],
  b2: 0.0,
};

export const ACT_META: Record<
  BackpropActKind,
  { name: string; shortName: string; formula: string; derivFormula: string }
> = {
  relu: {
    name: "ReLU（线性整流）",
    shortName: "ReLU",
    formula: "max(0, z)",
    derivFormula: "z > 0 时 1，否则 0",
  },
  leaky_relu: {
    name: "Leaky ReLU（带漏激活）",
    shortName: "LeakyReLU",
    formula: "z > 0 ? z : 0.05z",
    derivFormula: "z > 0 时 1，否则 0.05",
  },
  sigmoid: {
    name: "Sigmoid（S 曲线）",
    shortName: "Sigmoid",
    formula: "1 / (1 + e^-z)",
    derivFormula: "f(z) · (1 - f(z))，上限 0.25",
  },
  tanh: {
    name: "Tanh（双曲正切）",
    shortName: "Tanh",
    formula: "(e^z - e^-z) / (e^z + e^-z)",
    derivFormula: "1 - f(z)²，原点导数 1.0",
  },
  linear: {
    name: "Linear（无非线性激活）",
    shortName: "Linear",
    formula: "f(z) = z",
    derivFormula: "f'(z) = 1（恒定直线）",
  },
};

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-clampVal(z, -20, 20)));
}

export function evalActivation(z: number, kind: BackpropActKind): number {
  if (kind === "relu") return z > 0 ? z : 0;
  if (kind === "leaky_relu") return z > 0 ? z : 0.05 * z;
  if (kind === "sigmoid") return sigmoid(z);
  if (kind === "tanh") return Math.tanh(z);
  return z;
}

export function evalActivationDeriv(z: number, kind: BackpropActKind): number {
  if (kind === "relu") return z > 0 ? 1 : 0;
  if (kind === "leaky_relu") return z > 0 ? 1 : 0.05;
  if (kind === "sigmoid") {
    const s = sigmoid(z);
    return s * (1 - s);
  }
  if (kind === "tanh") {
    const t = Math.tanh(z);
    return 1 - t * t;
  }
  return 1;
}

export function computeBceLoss(yHat: number, target: number): number {
  const p = clampVal(yHat, 1e-6, 1 - 1e-6);
  return -(target * Math.log(p) + (1 - target) * Math.log(1 - p));
}

export function forwardMiniNet(
  weights: MiniNetWeights,
  x1: number,
  x2: number,
  target: number,
  act: BackpropActKind,
): {
  zh: [number, number];
  ah: [number, number];
  zOut: number;
  yHat: number;
  loss: number;
} {
  const z0 = weights.w1[0][0] * x1 + weights.w1[0][1] * x2 + weights.b1[0];
  const z1 = weights.w1[1][0] * x1 + weights.w1[1][1] * x2 + weights.b1[1];
  const a0 = evalActivation(z0, act);
  const a1 = evalActivation(z1, act);
  const zOut = weights.w2[0] * a0 + weights.w2[1] * a1 + weights.b2;
  const yHat = sigmoid(zOut);
  return {
    zh: [z0, z1],
    ah: [a0, a1],
    zOut,
    yHat,
    loss: computeBceLoss(yHat, target),
  };
}

export function traceSingleSampleBackprop(
  weights: MiniNetWeights,
  x1: number,
  x2: number,
  target: number,
  act: BackpropActKind,
  lr: number,
): BackpropStepTrace {
  const fwd = forwardMiniNet(weights, x1, x2, target, act);
  const d0 = evalActivationDeriv(fwd.zh[0], act);
  const d1 = evalActivationDeriv(fwd.zh[1], act);
  const daDz: [number, number] = [d0, d1];

  const dOut = fwd.yHat - target;
  const gw2: [number, number] = [dOut * fwd.ah[0], dOut * fwd.ah[1]];
  const gb2 = dOut;

  const dZh0 = dOut * weights.w2[0] * d0;
  const dZh1 = dOut * weights.w2[1] * d1;
  const gb1: [number, number] = [dZh0, dZh1];
  const gw1: [[number, number], [number, number]] = [
    [dZh0 * x1, dZh0 * x2],
    [dZh1 * x1, dZh1 * x2],
  ];

  const nextWeights: MiniNetWeights = {
    w1: [
      [weights.w1[0][0] - lr * gw1[0][0], weights.w1[0][1] - lr * gw1[0][1]],
      [weights.w1[1][0] - lr * gw1[1][0], weights.w1[1][1] - lr * gw1[1][1]],
    ],
    b1: [weights.b1[0] - lr * gb1[0], weights.b1[1] - lr * gb1[1]],
    w2: [weights.w2[0] - lr * gw2[0], weights.w2[1] - lr * gw2[1]],
    b2: weights.b2 - lr * gb2,
  };
  const nextFwd = forwardMiniNet(nextWeights, x1, x2, target, act);

  const fmt = (n: number) => (n >= 0 ? n.toFixed(3) : `(${n.toFixed(3)})`);
  const edges: EdgeBlameItem[] = [
    {
      id: "w_out1",
      label: "h1 → ŷ (w_out1)",
      from: "h1",
      to: "ŷ",
      weight: weights.w2[0],
      grad: gw2[0],
      absGrad: Math.abs(gw2[0]),
      nextWeight: nextWeights.w2[0],
      upstreamErr: dOut,
      localDeriv: 1,
      upstreamInput: fwd.ah[0],
      formulaText: `∂L/∂w_out1 = δ_out ${fmt(dOut)} × a1 ${fmt(fwd.ah[0])} = ${gw2[0].toFixed(4)}`,
    },
    {
      id: "w_out2",
      label: "h2 → ŷ (w_out2)",
      from: "h2",
      to: "ŷ",
      weight: weights.w2[1],
      grad: gw2[1],
      absGrad: Math.abs(gw2[1]),
      nextWeight: nextWeights.w2[1],
      upstreamErr: dOut,
      localDeriv: 1,
      upstreamInput: fwd.ah[1],
      formulaText: `∂L/∂w_out2 = δ_out ${fmt(dOut)} × a2 ${fmt(fwd.ah[1])} = ${gw2[1].toFixed(4)}`,
    },
    {
      id: "w11",
      label: "x1 → h1 (w11)",
      from: "x1",
      to: "h1",
      weight: weights.w1[0][0],
      grad: gw1[0][0],
      absGrad: Math.abs(gw1[0][0]),
      nextWeight: nextWeights.w1[0][0],
      upstreamErr: dOut * weights.w2[0],
      localDeriv: d0,
      upstreamInput: x1,
      formulaText: `∂L/∂w11 = δ_out ${fmt(dOut)} × w_out1 ${fmt(weights.w2[0])} × f'(z1) ${fmt(d0)} × x1 ${fmt(x1)} = ${gw1[0][0].toFixed(4)}`,
    },
    {
      id: "w12",
      label: "x2 → h1 (w12)",
      from: "x2",
      to: "h1",
      weight: weights.w1[0][1],
      grad: gw1[0][1],
      absGrad: Math.abs(gw1[0][1]),
      nextWeight: nextWeights.w1[0][1],
      upstreamErr: dOut * weights.w2[0],
      localDeriv: d0,
      upstreamInput: x2,
      formulaText: `∂L/∂w12 = δ_out ${fmt(dOut)} × w_out1 ${fmt(weights.w2[0])} × f'(z1) ${fmt(d0)} × x2 ${fmt(x2)} = ${gw1[0][1].toFixed(4)}`,
    },
    {
      id: "w21",
      label: "x1 → h2 (w21)",
      from: "x1",
      to: "h2",
      weight: weights.w1[1][0],
      grad: gw1[1][0],
      absGrad: Math.abs(gw1[1][0]),
      nextWeight: nextWeights.w1[1][0],
      upstreamErr: dOut * weights.w2[1],
      localDeriv: d1,
      upstreamInput: x1,
      formulaText: `∂L/∂w21 = δ_out ${fmt(dOut)} × w_out2 ${fmt(weights.w2[1])} × f'(z2) ${fmt(d1)} × x1 ${fmt(x1)} = ${gw1[1][0].toFixed(4)}`,
    },
    {
      id: "w22",
      label: "x2 → h2 (w22)",
      from: "x2",
      to: "h2",
      weight: weights.w1[1][1],
      grad: gw1[1][1],
      absGrad: Math.abs(gw1[1][1]),
      nextWeight: nextWeights.w1[1][1],
      upstreamErr: dOut * weights.w2[1],
      localDeriv: d1,
      upstreamInput: x2,
      formulaText: `∂L/∂w22 = δ_out ${fmt(dOut)} × w_out2 ${fmt(weights.w2[1])} × f'(z2) ${fmt(d1)} × x2 ${fmt(x2)} = ${gw1[1][1].toFixed(4)}`,
    },
  ];

  const blameRank = [...edges].sort((a, b) => b.absGrad - a.absGrad);

  return {
    x1,
    x2,
    target,
    act,
    lr,
    zh: fwd.zh,
    ah: fwd.ah,
    daDz,
    zOut: fwd.zOut,
    yHat: fwd.yHat,
    loss: fwd.loss,
    dOut,
    gw1,
    gb1,
    gw2,
    gb2,
    edges,
    blameRank,
    nextWeights,
    nextLoss: nextFwd.loss,
  };
}

export function simulateDeepGradientFlow(
  depth: number,
  act: BackpropActKind,
  initScale: number,
  biasShift: number,
): DeepGradientFlowResult {
  const safeDepth = Math.max(2, Math.min(6, Math.round(depth)));
  const mags: number[] = Array(safeDepth).fill(1);
  let cur = 1.0;
  mags[safeDepth - 1] = cur;

  for (let layer = safeDepth - 1; layer >= 1; layer -= 1) {
    const zActive = biasShift + initScale * (layer % 2 === 0 ? 0.55 : 0.35);
    const zAlt = biasShift - initScale * 0.1;
    const dMean =
      0.5 *
      (Math.abs(evalActivationDeriv(zActive, act)) +
        Math.abs(evalActivationDeriv(zAlt, act)));
    cur = Math.min(4.0, cur * Math.max(0, initScale) * dMean);
    mags[layer - 1] = Number(cur.toFixed(6));
  }

  const survivalRatio = mags[0];
  let diagnosis: DeepGradientFlowResult["diagnosis"] = "healthy";
  let diagnosisText = `浅层梯度保留率 ${(survivalRatio * 100).toFixed(1)}%，前后层都能正常学习更新。`;

  if (act === "linear") {
    diagnosis = "linear_collapse";
    diagnosisText = "无激活 Linear 虽然梯度能传回浅层，但多层仍等效为一条直线，无法折弯边界。";
  } else if (survivalRatio < 0.0001 && act === "relu") {
    diagnosis = "dead_relu";
    diagnosisText = "检测到 ReLU 全部陷入负半区 (f'(z)=0)，浅层梯度彻底归零（Dead ReLU）！";
  } else if (act === "leaky_relu" && biasShift < -0.5 && survivalRatio > 0) {
    diagnosis = "healthy";
    diagnosisText = `Leaky ReLU 在负半区保留 ${(survivalRatio * 100).toFixed(1)}% 非零微弱斜率，已成功传回梯度并可逐步复活神经元。`;
  } else if (survivalRatio < 0.05) {
    diagnosis = "vanishing";
    diagnosisText = `深层梯度严重消失：第 1 层仅剩输出层的 ${(survivalRatio * 100).toFixed(3)}%，几乎停止更新。`;
  }

  return {
    depth: safeDepth,
    act,
    initScale,
    biasShift,
    layerMagnitudes: mags,
    survivalRatio,
    diagnosis,
    diagnosisText,
  };
}

function makeRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function runActivationRace(
  datasetKey: BackpropRaceDataset,
  config: { hiddenSize: number; lr: number; epochs: number; initScale: number },
): ActivationRaceResult {
  const pts = buildMlpPreset(
    datasetKey === "xor_hard" ? "xor" : datasetKey === "rings" ? "circles" : "moons",
  );
  const hidden = Math.max(2, Math.min(8, Math.round(config.hiddenSize)));
  const candidates: ("relu" | "tanh" | "sigmoid" | "linear")[] = [
    "relu",
    "tanh",
    "sigmoid",
    "linear",
  ];
  const labelMap: Record<(typeof candidates)[number], string> = {
    relu: "ReLU",
    tanh: "Tanh",
    sigmoid: "Sigmoid",
    linear: "无激活 Linear",
  };

  const series: RaceSeriesEntry[] = candidates.map((act) => {
    const rand = makeRng(404 + hidden * 19);
    const scale = config.initScale * Math.sqrt(2 / (2 + hidden));
    const w1: [number, number][] = Array.from({ length: hidden }, () => [
      (rand() * 2 - 1) * scale,
      (rand() * 2 - 1) * scale,
    ]);
    const b1: number[] = Array.from({ length: hidden }, () =>
      act === "relu" ? 0.15 + (rand() - 0.5) * 0.2 : (rand() * 2 - 1) * 0.25,
    );
    const w2: number[] = Array.from({ length: hidden }, () => (rand() * 2 - 1) * scale);
    let b2 = 0;

    const evalPass = () => {
      let ok = 0;
      let lossSum = 0;
      for (const p of pts) {
        let outPre = b2;
        for (let h = 0; h < hidden; h += 1) {
          const z = w1[h][0] * p.x1 + w1[h][1] * p.x2 + b1[h];
          outPre += w2[h] * evalActivation(z, act);
        }
        const yHat = sigmoid(outPre);
        lossSum += computeBceLoss(yHat, p.label);
        if ((yHat >= 0.5 ? 1 : 0) === p.label) ok += 1;
      }
      return {
        accuracy: pts.length > 0 ? (ok / pts.length) * 100 : 0,
        loss: pts.length > 0 ? lossSum / pts.length : 0,
      };
    };

    const history: { epoch: number; loss: number; accuracy: number }[] = [];
    const totalEpochs = Math.max(20, Math.min(400, config.epochs));
    const sampleStep = Math.max(1, Math.floor(totalEpochs / 12));
    const initEv = evalPass();
    history.push({ epoch: 0, ...initEv });

    const n = Math.max(1, pts.length);
    const actLr = act === "sigmoid" ? config.lr * 0.9 : config.lr;

    for (let ep = 1; ep <= totalEpochs; ep += 1) {
      const gw1: [number, number][] = Array.from({ length: hidden }, () => [0, 0]);
      const gb1: number[] = Array(hidden).fill(0);
      const gw2: number[] = Array(hidden).fill(0);
      let gb2 = 0;

      for (const p of pts) {
        const zs: number[] = [];
        const as: number[] = [];
        let outPre = b2;
        for (let h = 0; h < hidden; h += 1) {
          const z = w1[h][0] * p.x1 + w1[h][1] * p.x2 + b1[h];
          const a = evalActivation(z, act);
          zs.push(z);
          as.push(a);
          outPre += w2[h] * a;
        }
        const dOut = sigmoid(outPre) - p.label;
        gb2 += dOut;
        for (let h = 0; h < hidden; h += 1) {
          gw2[h] += dOut * as[h];
          const dh = dOut * w2[h] * evalActivationDeriv(zs[h], act);
          gw1[h][0] += dh * p.x1;
          gw1[h][1] += dh * p.x2;
          gb1[h] += dh;
        }
      }

      const step = actLr / n;
      b2 -= step * gb2;
      for (let h = 0; h < hidden; h += 1) {
        w2[h] -= step * gw2[h];
        w1[h][0] -= step * gw1[h][0];
        w1[h][1] -= step * gw1[h][1];
        b1[h] -= step * gb1[h];
      }

      if (ep % sampleStep === 0 || ep === totalEpochs) {
        const ev = evalPass();
        history.push({ epoch: ep, ...ev });
      }
    }

    const fin = history[history.length - 1];
    return {
      act,
      label: labelMap[act],
      history,
      finalAccuracy: fin.accuracy,
      finalLoss: fin.loss,
    };
  });

  return { datasetKey, points: pts, series };
}

const RAW_BACKPROP_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "bp-q1",
    prompt: "在反向传播算法中，计算靠前隐藏层权重梯度 ∂L/∂w11 时，最核心依赖哪一条微积分规则把输出误差传回去？",
    options: [
      { key: "A", text: "利用贝叶斯公式统计训练集词频与类别先验" },
      { key: "B", text: "利用导数链式法则，把上游误差、局部导数与输入逐层相乘" },
      { key: "C", text: "按照样本欧氏距离最近邻直接复制最近标签当作本层更新权重" },
      { key: "D", text: "用随机贪心探索机制每轮盲抽一位邻近连线权重并替代原参数" },
    ],
    answer: "B",
    explanation: "链式法则把复合函数每一步的局部灵敏度（上游误差 × 激活导数 × 该连线输入）串接起来，精准量化每条边应负的误差责任。",
  },
  {
    id: "bp-q2",
    prompt: "为什么在 5 层以上的深层神经网络中如果全用 Sigmoid 激活函数，靠近输入的前面几层很容易出现“梯度消失”？",
    options: [
      { key: "A", text: "因为 Sigmoid 正向输出常超过一百以上，引发浮点数上溢" },
      { key: "B", text: "因为 Sigmoid 会在每轮反向传播时自动清空全部负号标签并冻结对应权重" },
      { key: "C", text: "Sigmoid 导数最大值仅 0.25，多层连乘后会指数级衰减趋近于零" },
      { key: "D", text: "因为 Sigmoid 没有可调学习率超参，浅层初始权重生成后便永远不能更改" },
    ],
    answer: "C",
    explanation: "Sigmoid 导数 f(z)(1-f(z)) 最大在 z=0 处仅为 0.25，左右饱和区接近 0；连乘 4 次最多只剩 0.25^4 ≈ 0.0039。",
  },
  {
    id: "bp-q3",
    prompt: "相比 Sigmoid，ReLU（max(0, z)）为什么能在深层网络中大幅加速训练？它又存在哪一个典型风险？",
    options: [
      { key: "A", text: "正半区导数恒 1 可稳健回传误差；落入负区导数归 0 引发死亡" },
      { key: "B", text: "正负两侧导数都永远恒等于 1 不会衰减；缺点是会把所有多层网络压成直线" },
      { key: "C", text: "它会在前向传播时自动删掉噪声样本；缺点是每轮训练都需要重跑十折交叉验证" },
      { key: "D", text: "正半区会强制截断输出概率，只适用于图像而不能算表格" },
    ],
    answer: "A",
    explanation: "ReLU 在 z > 0 处导数为 1，避免了 0.25 连乘衰减；但如果某神经元对所有样本都落入 z <= 0，其梯度长期为 0 变成 Dead ReLU。",
  },
  {
    id: "bp-q4",
    prompt: "当发现某个神经元陷入 Dead ReLU（所有训练样本输出始终是 0、权重彻底不更新）时，以下哪种工程措施最可能“唤醒”它？",
    options: [
      { key: "A", text: "把学习率突然调大十倍，或把初始偏置设为更小负数" },
      { key: "B", text: "将所有隐藏层统一改为无激活函数，只靠多层矩阵线性叠加直接求解边界" },
      { key: "C", text: "改用 Leaky ReLU 保留负区斜率，或把偏置调回正区" },
      { key: "D", text: "把总训练轮数骤减到仅一轮，并在验证与测试集里直接删除难分边界样本" },
    ],
    answer: "C",
    explanation: "Leaky ReLU 在 z <= 0 处保留 0.05 等非零小斜率，配合适当初始化偏置和合适学习率，都能让死掉的神经元恢复梯度回传。",
  },
  {
    id: "bp-q5",
    prompt: "在误差梯度追踪中，如果隐藏节点 h2 的局部激活导数为 0.8，下游误差信号 δ_out × w_out2 = 0.5，输入 x1 = -0.4，那么 ∂L/∂w21 是多少？",
    options: [
      { key: "A", text: "+0.16（按 w21 -= lr * grad 更新会把 w21 向下调小）" },
      { key: "B", text: "-0.16（按 w21 -= lr * grad 更新会让 w21 增大）" },
      { key: "C", text: "0.00（因为输入 x1 取值小于零，该权重收到的梯度必然直接归零）" },
      { key: "D", text: "+0.90（数值上等于下游误差信号、局部导数与输入三者相加之和）" },
    ],
    answer: "B",
    explanation: "按链式法则相乘：∂L/∂w21 = 0.5 × 0.8 × (-0.4) = -0.16；沿负梯度更新 w21 - lr * (-0.16) 会使 w21 数值变大。",
  },
];

export const BACKPROP_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_BACKPROP_QUIZ_QUESTIONS,
  ["C", "A", "D", "B", "C"],
);
