import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type ScreeningPresetKey = "imbalanced" | "balanced" | "noisy";

export interface ScreeningPerson {
  id: string;
  name: string;
  riskIndex: number;
  symptomScore: number;
  actual: 0 | 1;
  split: "train" | "test";
  note?: string;
}

export type ConfusionCell = "TP" | "FP" | "FN" | "TN";

export interface LogisticModelResult {
  w: number;
  b: number;
  decisionBoundaryX: number;
  lossHistory: number[];
  predictProb: (riskIndex: number) => number;
}

export interface ConfusionEvalResult {
  threshold: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  total: number;
  positives: number;
  negatives: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  fpr: number;
  specificity: number;
  avgLogLoss: number;
  totalCost: number;
  fnCost: number;
  fpCost: number;
  itemDetails: {
    person: ScreeningPerson;
    prob: number;
    predicted: 0 | 1;
    cell: ConfusionCell;
  }[];
}

export interface ThresholdSweepPoint {
  threshold: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  fpr: number;
  tpr: number;
  totalCost: number;
}

export interface LogisticLabLog {
  id: string;
  summary: string;
  preset: ScreeningPresetKey;
  classWeightPos: number;
  threshold: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  totalCost: number;
  auc: number;
}

export interface LogisticPkRound {
  id: string;
  name: string;
  riskIndex: number;
  symptomScore: number;
  clue: string;
  actual: 0 | 1;
  detail: string;
}

export const SCREENING_PRESET_META: Record<
  ScreeningPresetKey,
  { label: string; badge: string; desc: string }
> = {
  imbalanced: {
    label: "常规校园初筛（5% 患病率）",
    badge: "95 健康 vs 5 高危",
    desc: "100 名高一新生体测初筛：95 名健康、5 名真实高危（含 2 名早期隐匿指标）。全猜健康就有 95% 准确率，却漏掉全部高危同学。",
  },
  balanced: {
    label: "复检门诊对照（40% 患病率）",
    badge: "30 健康 vs 20 高危",
    desc: "进入复检门诊的人群分布相对均衡，此时准确率与 F1 的步调明显更一致，适合对照不平衡陷阱。",
  },
  noisy: {
    label: "考前熬夜高重叠组（高噪）",
    badge: "95 健康 vs 5 高危 · 重叠加剧",
    desc: "期中考试周多名健康同学因熬夜导致指标偏高，高危与健康区间重叠变宽，精确率与召回率跷跷板冲突更尖锐。",
  },
};

export const LOGISTIC_PK_ROUNDS: LogisticPkRound[] = [
  {
    id: "pk-1",
    name: "林同学 · 高一(3)班",
    riskIndex: 28,
    symptomScore: 1,
    clue: "刚跑完 800 米体测，安静心率正常，偶有轻度疲倦。",
    actual: 0,
    detail: "综合异常指数 28 分，属于常规运动后恢复反应，复查正常。",
  },
  {
    id: "pk-2",
    name: "周同学 · 高一(7)班",
    riskIndex: 56,
    symptomScore: 3,
    clue: "指标刚过半数线，自述近两周爬三楼偶尔胸闷气短。",
    actual: 1,
    detail: "隐匿早期高危（56 分）！若阈值定得过高，极易被「看起来不高」漏诊。",
  },
  {
    id: "pk-3",
    name: "陈同学 · 高一(1)班",
    riskIndex: 74,
    symptomScore: 2,
    clue: "昨晚通宵整理社团晚会策划，早晨空腹指标偏高但无胸闷。",
    actual: 0,
    detail: "典型「熬夜假阳性」（74 分）：复查休息两天后恢复正常。",
  },
  {
    id: "pk-4",
    name: "赵同学 · 高一(5)班",
    riskIndex: 63,
    symptomScore: 4,
    clue: "多项微循环指标临界异常，午休后仍有持续头晕乏力。",
    actual: 1,
    detail: "中度临界高危（63 分）：单靠固定 0.5 阈值容易卡在边缘摇摆。",
  },
  {
    id: "pk-5",
    name: "吴同学 · 高一(9)班",
    riskIndex: 86,
    symptomScore: 5,
    clue: "连续三项基础指标超标，静息心率偏快且伴明显不适。",
    actual: 1,
    detail: "典型明确高危（86 分），逻辑回归与医生都能高置信度识别。",
  },
];

const SURNAME_POOL = [
  "张",
  "王",
  "李",
  "赵",
  "陈",
  "刘",
  "杨",
  "黄",
  "周",
  "吴",
  "徐",
  "孙",
  "胡",
  "朱",
  "高",
  "林",
  "何",
  "郭",
  "马",
  "罗",
];

function deterministicName(idx: number): string {
  const s = SURNAME_POOL[idx % SURNAME_POOL.length];
  const cls = (idx % 10) + 1;
  return `${s}同学(${cls}班)`;
}

export function buildScreeningDataset(preset: ScreeningPresetKey): ScreeningPerson[] {
  if (preset === "balanced") {
    const list: ScreeningPerson[] = [];
    // 30 名健康（10..60 分，少量边界熬夜者 54..66）
    const healthyScores = [
      10, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31, 33, 35, 37, 39, 41, 43, 45, 47, 49, 51, 53,
      54, 56, 58, 60, 62, 64, 67, 70,
    ];
    healthyScores.forEach((score, i) => {
      list.push({
        id: `bal-h-${i + 1}`,
        name: deterministicName(i),
        riskIndex: score,
        symptomScore: score >= 58 ? 2 : 1,
        actual: 0,
        split: i % 5 === 4 ? "test" : "train",
        note: score >= 62 ? "作息波动导致的临界健康样本" : undefined,
      });
    });
    // 20 名高危（54..94 分）
    const posScores = [
      54, 57, 60, 63, 65, 67, 69, 71, 73, 75, 77, 79, 81, 83, 85, 87, 89, 91, 93, 95,
    ];
    posScores.forEach((score, i) => {
      list.push({
        id: `bal-p-${i + 1}`,
        name: `复诊高危#${i + 1}`,
        riskIndex: score,
        symptomScore: score >= 75 ? 5 : 3,
        actual: 1,
        split: i % 5 === 4 ? "test" : "train",
        note: score <= 63 ? "早期隐匿型高危" : "典型复查高危",
      });
    });
    return list;
  }

  // 95 名常规健康 + 5 名高危（imbalanced 与 noisy 共享 5% 患病率结构）
  const list: ScreeningPerson[] = [];
  // 87 名稳健健康（8..50 均匀覆盖）
  for (let i = 0; i < 87; i += 1) {
    const score = 8 + Math.round((i / 86) * 43); // 8..51
    list.push({
      id: `${preset}-h-${i + 1}`,
      name: deterministicName(i),
      riskIndex: score,
      symptomScore: score >= 40 ? 2 : 1,
      actual: 0,
      split: i % 4 === 3 ? "test" : "train",
    });
  }

  // 8 名边界偏高健康同学：imbalanced 集中在 55..75；noisy 往 56..79 推进制造更激烈误报冲突
  const boundaryHealthy =
    preset === "noisy"
      ? [
          { score: 56, note: "考前连续熬夜复习" },
          { score: 59, note: "早操后未休息测心率" },
          { score: 62, note: "轻度感冒发烧期" },
          { score: 65, note: "熬夜赶实验报告" },
          { score: 68, note: "考前焦虑睡不好" },
          { score: 71, note: "咖啡提神后体测" },
          { score: 74, note: "熬夜刷题指标虚高" },
          { score: 78, note: "剧烈跑跳后立刻检测" },
        ]
      : [
          { score: 54, note: "早饭过甜波动" },
          { score: 57, note: "昨晚睡得偏晚" },
          { score: 59, note: "刚走楼梯上楼" },
          { score: 61, note: "考前略紧张" },
          { score: 64, note: "社团排练略疲劳" },
          { score: 67, note: "体测冲刺后复测" },
          { score: 71, note: "熬夜整理笔记" },
          { score: 75, note: "考前连熬两夜复习" },
        ];

  boundaryHealthy.forEach((item, idx) => {
    list.push({
      id: `${preset}-bh-${idx + 1}`,
      name: deterministicName(87 + idx),
      riskIndex: item.score,
      symptomScore: item.score >= 66 ? 3 : 2,
      actual: 0,
      split: idx % 2 === 1 ? "test" : "train",
      note: item.note,
    });
  });

  // 5 名真实高危（包含 2 名隐匿边界 + 1 名中危 + 2 名显性高危）
  const positives = [
    { id: "p1", name: "周同学(7班·高危)", score: 55, sym: 3, note: "早期隐匿型高危，指标刚过 55" },
    { id: "p2", name: "赵同学(5班·高危)", score: 62, sym: 4, note: "临界高危，默认 0.5 极易漏诊" },
    { id: "p3", name: "孙同学(2班·高危)", score: 69, sym: 4, note: "中度异常高危" },
    { id: "p4", name: "郑同学(4班·高危)", score: 81, sym: 5, note: "明确多项指标超标" },
    { id: "p5", name: "吴同学(9班·高危)", score: 89, sym: 5, note: "典型显著高危" },
  ];

  positives.forEach((p, idx) => {
    list.push({
      id: `${preset}-${p.id}`,
      name: p.name,
      riskIndex: p.score,
      symptomScore: p.sym,
      actual: 1,
      split: idx === 1 || idx === 3 ? "test" : "train",
      note: p.note,
    });
  });

  return list;
}

export function sigmoid(z: number): number {
  if (!Number.isFinite(z)) return z > 0 ? 1 : 0;
  if (z >= 0) {
    const ez = Math.exp(-z);
    return 1 / (1 + ez);
  }
  const ez = Math.exp(z);
  return ez / (1 + ez);
}

export function predictLogisticProb(riskIndex: number, w: number, b: number): number {
  return sigmoid(w * (riskIndex / 100) + b);
}

export function binaryCrossEntropy(actual: 0 | 1, prob: number): number {
  const p = Math.max(1e-6, Math.min(1 - 1e-6, prob));
  return actual === 1 ? -Math.log(p) : -Math.log(1 - p);
}

export function fitLogisticRegression(
  points: ScreeningPerson[],
  opts?: { lr?: number; steps?: number; classWeightPos?: number; l2?: number },
): LogisticModelResult {
  const lr = opts?.lr ?? 4.0;
  const steps = Math.max(20, Math.min(2000, Math.round(opts?.steps ?? 1000)));
  const classWeightPos = Math.max(0.5, opts?.classWeightPos ?? 4.5);
  const l2 = Math.max(0, opts?.l2 ?? 0.0005);

  if (points.length === 0) {
    return {
      w: 10,
      b: -6.4,
      decisionBoundaryX: 64,
      lossHistory: [0],
      predictProb: (riskIndex: number) => predictLogisticProb(riskIndex, 10, -6.4),
    };
  }

  let w = 0;
  let b = 0;
  const lossHistory: number[] = [];

  let totalWeight = 0;
  for (const pt of points) {
    totalWeight += pt.actual === 1 ? classWeightPos : 1;
  }
  const denom = Math.max(1, totalWeight);

  for (let s = 0; s < steps; s += 1) {
    let dw = 0;
    let db = 0;
    let totalLoss = 0;

    for (const pt of points) {
      const x = pt.riskIndex / 100;
      const p = sigmoid(w * x + b);
      const weight = pt.actual === 1 ? classWeightPos : 1;
      const err = (p - pt.actual) * weight;
      dw += err * x;
      db += err;
      totalLoss += weight * binaryCrossEntropy(pt.actual, p);
    }

    dw = dw / denom + l2 * w;
    db = db / denom;

    w -= lr * dw;
    b -= lr * db;

    if (s % Math.max(1, Math.floor(steps / 30)) === 0 || s === steps - 1) {
      lossHistory.push(Number((totalLoss / denom).toFixed(4)));
    }
  }

  const boundary = Math.abs(w) > 1e-6 ? (-b / w) * 100 : 50;

  return {
    w: Number(w.toFixed(4)),
    b: Number(b.toFixed(4)),
    decisionBoundaryX: Number(Math.max(0, Math.min(120, boundary)).toFixed(1)),
    lossHistory,
    predictProb: (riskIndex: number) => predictLogisticProb(riskIndex, w, b),
  };
}

export function fitLinearRegressionOnBinary(points: ScreeningPerson[]): {
  w: number;
  b: number;
  predict: (riskIndex: number) => number;
} {
  if (points.length === 0) {
    return { w: 0.01, b: -0.2, predict: (x) => 0.01 * x - 0.2 };
  }
  const n = points.length;
  const meanX = points.reduce((acc, p) => acc + p.riskIndex, 0) / n;
  const meanY = points.reduce((acc, p) => acc + p.actual, 0) / n;

  let num = 0;
  let den = 0;
  for (const p of points) {
    const dx = p.riskIndex - meanX;
    num += dx * (p.actual - meanY);
    den += dx * dx;
  }
  const w = den > 1e-9 ? num / den : 0;
  const b = meanY - w * meanX;
  return {
    w,
    b,
    predict: (riskIndex: number) => w * riskIndex + b,
  };
}

function roundPct(ratio: number): number {
  return Math.round(ratio * 1000) / 10;
}

export function evaluateAtThreshold(
  points: ScreeningPerson[],
  predictProb: (riskIndex: number) => number,
  threshold: number,
  costs?: { fnCost?: number; fpCost?: number },
): ConfusionEvalResult {
  const fnCost = costs?.fnCost ?? 50;
  const fpCost = costs?.fpCost ?? 3;

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  let lossSum = 0;

  const itemDetails = points.map((person) => {
    const prob = predictProb(person.riskIndex);
    lossSum += binaryCrossEntropy(person.actual, prob);
    const predicted: 0 | 1 = prob >= threshold ? 1 : 0;
    let cell: ConfusionCell;
    if (person.actual === 1 && predicted === 1) {
      tp += 1;
      cell = "TP";
    } else if (person.actual === 0 && predicted === 1) {
      fp += 1;
      cell = "FP";
    } else if (person.actual === 1 && predicted === 0) {
      fn += 1;
      cell = "FN";
    } else {
      tn += 1;
      cell = "TN";
    }
    return { person, prob, predicted, cell };
  });

  const total = points.length;
  const positives = tp + fn;
  const negatives = tn + fp;

  const accRaw = total > 0 ? (tp + tn) / total : 0;
  const precRaw = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recRaw = positives > 0 ? tp / positives : 0;
  const f1Raw = precRaw + recRaw > 0 ? (2 * precRaw * recRaw) / (precRaw + recRaw) : 0;
  const fprRaw = negatives > 0 ? fp / negatives : 0;
  const specRaw = negatives > 0 ? tn / negatives : 0;

  return {
    threshold,
    tp,
    fp,
    fn,
    tn,
    total,
    positives,
    negatives,
    accuracy: roundPct(accRaw),
    precision: roundPct(precRaw),
    recall: roundPct(recRaw),
    f1: roundPct(f1Raw),
    fpr: roundPct(fprRaw),
    specificity: roundPct(specRaw),
    avgLogLoss: total > 0 ? Number((lossSum / total).toFixed(3)) : 0,
    totalCost: fn * fnCost + fp * fpCost,
    fnCost,
    fpCost,
    itemDetails,
  };
}

export function evaluateDummyHealthy(
  points: ScreeningPerson[],
  costs?: { fnCost?: number; fpCost?: number },
): ConfusionEvalResult {
  return evaluateAtThreshold(points, () => 0, 1.01, costs);
}

export function computeThresholdSweep(
  points: ScreeningPerson[],
  predictProb: (riskIndex: number) => number,
  costs?: { fnCost?: number; fpCost?: number },
): {
  sweep: ThresholdSweepPoint[];
  rocPoints: { fpr: number; tpr: number; threshold: number }[];
  aucRoc: number;
  bestF1Point: ThresholdSweepPoint;
  lowestCostPoint: ThresholdSweepPoint;
} {
  const sweep: ThresholdSweepPoint[] = [];
  for (let tInt = 5; tInt <= 95; tInt += 5) {
    const t = Number((tInt / 100).toFixed(2));
    const ev = evaluateAtThreshold(points, predictProb, t, costs);
    sweep.push({
      threshold: t,
      accuracy: ev.accuracy,
      precision: ev.precision,
      recall: ev.recall,
      f1: ev.f1,
      fpr: ev.fpr,
      tpr: ev.recall,
      totalCost: ev.totalCost,
    });
  }

  // 精细 ROC 点（含起点 (0,0) 与终点 (1,1)），按 FPR 从小到大排序并用梯形法计算 AUC
  const rocRaw: { fpr: number; tpr: number; threshold: number }[] = [
    { fpr: 0, tpr: 0, threshold: 1.01 },
  ];
  for (let tInt = 99; tInt >= 1; tInt -= 2) {
    const t = Number((tInt / 100).toFixed(2));
    const ev = evaluateAtThreshold(points, predictProb, t, costs);
    rocRaw.push({
      fpr: Number((ev.fpr / 100).toFixed(4)),
      tpr: Number((ev.recall / 100).toFixed(4)),
      threshold: t,
    });
  }
  rocRaw.push({ fpr: 1, tpr: 1, threshold: 0 });
  rocRaw.sort((a, b) => (a.fpr !== b.fpr ? a.fpr - b.fpr : a.tpr - b.tpr));

  let auc = 0;
  for (let i = 1; i < rocRaw.length; i += 1) {
    const prev = rocRaw[i - 1];
    const curr = rocRaw[i];
    auc += (curr.fpr - prev.fpr) * ((curr.tpr + prev.tpr) / 2);
  }

  let bestF1Point = sweep[0];
  let lowestCostPoint = sweep[0];
  for (const pt of sweep) {
    if (pt.f1 > bestF1Point.f1) {
      bestF1Point = pt;
    }
    if (pt.totalCost < lowestCostPoint.totalCost) {
      lowestCostPoint = pt;
    }
  }

  return {
    sweep,
    rocPoints: rocRaw,
    aucRoc: Number(Math.max(0, Math.min(1, auc)).toFixed(3)),
    bestF1Point,
    lowestCostPoint,
  };
}

const LOGISTIC_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "lq-1",
    prompt: "在 95 名健康同学和 5 名高危同学的体检初筛中，模型把 100 人全猜成「健康」，准确率显示 95%。它真正的问题是什么？",
    options: [
      { key: "A", text: "95% 的准确率还不够理想，应该通过调大权重继续刷高到 99%" },
      { key: "B", text: "召回率为 0%，5 名真正高危同学被全部漏诊" },
      { key: "C", text: "精确率过高导致推理计算复杂，让校园体检系统在终端运行变慢" },
      { key: "D", text: "因为直接套用了 Sigmoid 激活函数，导致输出概率超过了 100%" },
    ],
    answer: "B",
    explanation: "当正负样本极度不平衡（5% vs 95%）时，全猜多数类就能骗出 95% 准确率，但对找出真正高危毫无价值（Recall=0%）。",
  },
  {
    id: "lq-2",
    prompt: "为什么逻辑回归不直接拿线性回归的直线输出（wx+b）做二分类，而要套一层 Sigmoid 函数？",
    options: [
      { key: "A", text: "因为线性回归的直线方程无法求导数，训练时不能使用梯度下降更新参数" },
      { key: "B", text: "它能把实数压到 (0, 1) 表示概率，并抵抗极端离群点的拽偏" },
      { key: "C", text: "因为套上 Sigmoid 之后可以让任何数据集的分类准确率保持在 100%" },
      { key: "D", text: "因为线性回归方程在数学上只能处理负数输入，不能处理正数特征值" },
    ],
    answer: "B",
    explanation: "线性回归输出会跑到负数或大于 1，而且一个极端离群点就会大幅拽歪直线；Sigmoid 将任意实数平滑映射到 (0, 1) 概率区间。",
  },
  {
    id: "lq-3",
    prompt: "当把预警阈值从默认的 0.50 下调到 0.25 防止漏诊时，以下哪个变化最符合「精确率-召回率跷跷板」规律？",
    options: [
      { key: "A", text: "召回率通常会明显上升，但假阳性增多使精确率往往下降" },
      { key: "B", text: "精确率和召回率必定同步直线上升，双双立刻达到 100% 满分" },
      { key: "C", text: "漏诊的高危人数（FN）一定会比阈值设在 0.50 时变得更多" },
      { key: "D", text: "衡量全阈值排序能力的 ROC 面积 AUC 会随之剧烈跳变" },
    ],
    answer: "A",
    explanation: "门槛放低会宁可错查不愿漏掉，因此漏诊减少、召回率提高，但更多临界健康者被叫去复查，精确率会随之下降。AUC 衡量全阈值排序能力，不随单一阈值改变。",
  },
  {
    id: "lq-4",
    prompt: "一个模型精确率高达 100%，但召回率只有 20%。如果用 F1 分数评估它，为什么 F1 不会高达 60%？",
    options: [
      { key: "A", text: "因为 F1 分数在公式设计上只统计精确率，完全不把召回率算入结果" },
      { key: "B", text: "F1 是两者的调和平均数，会被短板指标严重拉低到约 33.3%" },
      { key: "C", text: "因为 F1 是把精确率与召回率直接相加后再乘以误报率得出的综合分" },
      { key: "D", text: "因为 F1 在任何不平衡数据集上都固定等于准确率减去当前误报率" },
    ],
    answer: "B",
    explanation: "调和平均 F1 = 2PR/(P+R) 对短板极敏感：2×1×0.2 / (1+0.2) ≈ 33.3%，防止模型靠“只挑最稳的 1 个”来刷高精确率。",
  },
  {
    id: "lq-5",
    prompt: "训练逻辑回归时为什么采用对数交叉熵（Binary Cross-Entropy）而不是简单的平方误差（MSE）？",
    options: [
      { key: "A", text: "自信却判错时交叉熵惩罚趋近无穷大，能给出更强梯度推动纠错" },
      { key: "B", text: "对数交叉熵的计算结果可以是负数，因此在反向传播时更容易直接扣分" },
      { key: "C", text: "均方误差在数学定义上只能用于无监督聚类，完全不能处理任何分类任务" },
      { key: "D", text: "使用交叉熵训练分类器时不需要人工标注真实标签 y 就能计算总损失" },
    ],
    answer: "A",
    explanation: "对数损失 -ln(p) 在 p→0 时陡峭飙升，配合 Sigmoid 构成凸优化碗，一旦自信误判会产生明确梯度推动参数修正。",
  },
];

export const LOGISTIC_QUIZ_QUESTIONS = rebalanceQuizOptions(LOGISTIC_QUIZ_QUESTIONS_RAW, ['C', 'D', 'A', 'B', 'C']);
