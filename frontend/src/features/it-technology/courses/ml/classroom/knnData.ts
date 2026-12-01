import { DIMENSIONS, LABELS, type FrozenData, type KnnLabel } from "@/services/knn";
import type {
  KnnExperimentConfig,
  KnnStudentSample,
  MysteryStudent,
  QuizQuestion,
} from "./types";

export const LABEL_META: Record<
  KnnLabel,
  {
    color: string;
    softBg: string;
    borderColor: string;
    shortName: string;
    shape: "circle" | "square" | "triangle" | "diamond";
  }
> = {
  球类对抗: {
    color: "#086F60",
    softBg: "rgba(8, 111, 96, 0.13)",
    borderColor: "rgba(8, 111, 96, 0.35)",
    shortName: "球类",
    shape: "circle",
  },
  力量类: {
    color: "#4F46E5",
    softBg: "rgba(79, 70, 229, 0.12)",
    borderColor: "rgba(79, 70, 229, 0.32)",
    shortName: "力量",
    shape: "square",
  },
  耐力类: {
    color: "#D97706",
    softBg: "rgba(217, 119, 6, 0.13)",
    borderColor: "rgba(217, 119, 6, 0.35)",
    shortName: "耐力",
    shape: "triangle",
  },
  技巧类: {
    color: "#7C3AED",
    softBg: "rgba(124, 58, 237, 0.12)",
    borderColor: "rgba(124, 58, 237, 0.32)",
    shortName: "技巧",
    shape: "diamond",
  },
};

export const DIMENSION_META = DIMENSIONS.map(([name, examples], index) => ({
  index,
  name,
  examples,
  unit: "天/周",
}));

/**
 * 内置高一(3)班 32 名同学运动习惯样本（字段完全对齐 /games/knn 过去 7 天参与天数 0~7）
 * 故意包含 3 条贴近真实机房问卷的异常/乱填干扰样本（isOutlier: true），用于探索数据清洗与 K=1 过拟合现象。
 */
export const BUILTIN_CLASS_SAMPLES: KnnStudentSample[] = [
  // ── 球类对抗 (8人，含 1 条异常乱填) ──
  { id: "S01", name: "01号", label: "球类对抗", features: [6, 3, 2, 1, 6, 4] },
  { id: "S02", name: "02号", label: "球类对抗", features: [7, 4, 2, 2, 6, 5] },
  { id: "S03", name: "03号", label: "球类对抗", features: [5, 2, 3, 1, 5, 4] },
  { id: "S04", name: "04号", label: "球类对抗", features: [6, 3, 1, 2, 7, 3] },
  { id: "S05", name: "05号", label: "球类对抗", features: [5, 3, 2, 2, 5, 5] },
  { id: "S06", name: "06号", label: "球类对抗", features: [7, 2, 3, 1, 6, 4] },
  { id: "S07", name: "07号", label: "球类对抗", features: [4, 3, 2, 2, 5, 4] },
  {
    id: "S08",
    name: "08号",
    label: "球类对抗",
    features: [1, 2, 6, 1, 1, 6],
    isOutlier: true,
    note: "问卷疑似勾选错误：耐力 6 天、球类仅 1 天，却选了球类对抗",
  },

  // ── 力量类 (8人，含 1 条异常乱填) ──
  { id: "S09", name: "09号", label: "力量类", features: [2, 6, 2, 1, 2, 3] },
  { id: "S10", name: "10号", label: "力量类", features: [1, 7, 3, 2, 1, 4] },
  { id: "S11", name: "11号", label: "力量类", features: [3, 6, 2, 1, 2, 3] },
  { id: "S12", name: "12号", label: "力量类", features: [2, 5, 3, 2, 3, 4] },
  { id: "S13", name: "13号", label: "力量类", features: [1, 6, 2, 2, 2, 2] },
  { id: "S14", name: "14号", label: "力量类", features: [3, 7, 1, 1, 2, 3] },
  { id: "S15", name: "15号", label: "力量类", features: [2, 5, 2, 1, 1, 3] },
  {
    id: "S16",
    name: "16号",
    label: "力量类",
    features: [6, 1, 2, 1, 6, 4],
    isOutlier: true,
    note: "异常样本：几乎每天打球(6天)却很少练力量(1天)，标签标成力量类",
  },

  // ── 耐力类 (8人，含 1 条全满乱填) ──
  { id: "S17", name: "17号", label: "耐力类", features: [1, 2, 6, 2, 2, 6] },
  { id: "S18", name: "18号", label: "耐力类", features: [2, 1, 7, 1, 1, 7] },
  { id: "S19", name: "19号", label: "耐力类", features: [1, 3, 6, 2, 2, 5] },
  { id: "S20", name: "20号", label: "耐力类", features: [2, 2, 5, 1, 3, 6] },
  { id: "S21", name: "21号", label: "耐力类", features: [0, 2, 7, 2, 1, 6] },
  { id: "S22", name: "22号", label: "耐力类", features: [2, 3, 6, 1, 2, 5] },
  { id: "S23", name: "23号", label: "耐力类", features: [1, 1, 5, 2, 2, 7] },
  {
    id: "S24",
    name: "24号",
    label: "耐力类",
    features: [7, 7, 7, 7, 7, 7],
    isOutlier: true,
    note: "疑似随手全选 7 天的极端异常卷",
  },

  // ── 技巧类 (8人) ──
  { id: "S25", name: "25号", label: "技巧类", features: [1, 2, 2, 6, 2, 4] },
  { id: "S26", name: "26号", label: "技巧类", features: [2, 1, 2, 7, 3, 5] },
  { id: "S27", name: "27号", label: "技巧类", features: [1, 1, 3, 6, 2, 4] },
  { id: "S28", name: "28号", label: "技巧类", features: [0, 2, 2, 5, 1, 3] },
  { id: "S29", name: "29号", label: "技巧类", features: [2, 2, 1, 6, 3, 4] },
  { id: "S30", name: "30号", label: "技巧类", features: [1, 1, 2, 7, 2, 5] },
  { id: "S31", name: "31号", label: "技巧类", features: [2, 2, 3, 5, 2, 4] },
  { id: "S32", name: "32号", label: "技巧类", features: [1, 2, 1, 6, 3, 3] },
];

export const MYSTERY_STUDENTS: MysteryStudent[] = [
  {
    id: "mystery-a",
    code: "A",
    name: "转学生 · 小陈",
    profile: "午休常约人打半场篮球，周末也跟朋友约羽毛球，平时偶尔慢跑。",
    trueLabel: "球类对抗",
    features: [6, 3, 3, 1, 6, 4],
    hint: "球类对抗与团队配合天数都很高，周围一圈全是球类达人。",
  },
  {
    id: "mystery-b",
    code: "B",
    name: "转学生 · 小林",
    profile: "每天放学操场慢跑加日常步行，很少打对抗球类或练专项技巧。",
    trueLabel: "耐力类",
    features: [1, 2, 7, 2, 2, 6],
    hint: "耐力和日常活动都在 6 天以上，和耐力类同学高度重合。",
  },
  {
    id: "mystery-c",
    code: "C",
    name: "转学生 · 小周",
    profile: "每周在家坚持做俯卧撑和深蹲 6 天，偶尔陪朋友打球和慢跑。",
    trueLabel: "力量类",
    features: [3, 6, 3, 1, 2, 3],
    hint: "只看「球类×耐力」时他夹在中间容易跟其他类混淆，但一旦看「力量」维度就一目了然！",
  },
];

export const EXPLORE_HINT_CARDS = [
  {
    id: "hint-features",
    tag: "线索一 · 选对特征",
    title: "为什么换一组坐标轴，人群立刻分开了？",
    preview: "点开思考：所有 6 项运动数据都一样重要吗？",
    body: "试试在左侧分布图里，把坐标轴从「球类对抗 × 日常活动」换成「球类对抗 × 耐力」或「力量 × 技巧」。你会发现：选对区分度高的特征，同类同学会自然抱团；选错特征，大家就混成一锅粥。",
  },
  {
    id: "hint-neighbors",
    tag: "线索二 · 参考几人",
    title: "只问最近的 1 个人，和问最近的 5 个人有什么区别？",
    preview: "点开思考：万一离你最近的那个人正好填错问卷了呢？",
    body: "仔细翻一翻「班级样本速查表」里的 08号、16号、24号同学！如果新同学恰好站在一位填错标签的异常同学旁边，只听 1 个人的意见就会被带偏；但参考 3~5 位邻居多数表决，结果会稳健得多。",
  },
  {
    id: "hint-scale",
    tag: "线索三 · 单位陷阱",
    title: "如果「耐力」改用跑步米数（0~14000米）记录会怎样？",
    preview: "点开思考：米数差 2000 和天数差 5，算距离时谁说了算？",
    body: "假设两位同学球类天数差 5 天，耐力跑量只差 500 米。直接算距离时，500² = 250000 远远碾压 5² = 25，球类特征几乎被吞没！这就是后续要解决的「特征归一化」问题。",
  },
];

export const EXPLORE_RULE_OPTIONS = [
  "找画布上离新同学最近的几位同学，按多数人所属类别投票",
  "直接找数值最高的那一项运动作为类别",
  "在图上凭肉眼画几条直线把不同人群隔开",
  "先挑出最能拉开差距的 2~3 个特征，再比较相似度",
];

export const EXPLORE_QUESTION_OPTIONS = [
  "应该参考最近的几个人（K 选多少）最合适？平票怎么办？",
  "只看 2 个特征分不开（比如小周），怎么同时用全部 6 个特征算「近不近」？",
  "如果不同特征的单位差距很大（比如「米」和「天」），直接算距离是不是不公平？",
  "班级数据里混进了乱填的异常样本，怎么避免算法被带偏？",
];

export const DEFAULT_EXPERIMENT_CONFIG: KnnExperimentConfig = {
  k: 5,
  xIndex: 0, // 球类对抗
  yIndex: 2, // 耐力
  featureScope: "2d",
  metric: "euclidean",
  scaleTrap: false,
  normalize: false,
  excludeOutliers: false,
};

export const KNN_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: "q-scale",
    stem: "某同学用 KNN 预测运动习惯，特征包括「每周打球天数（0~7天）」和「每周跑步总米数（0~14000米）」。未做预处理直接计算欧氏距离，最可能发生什么问题？",
    options: [
      { key: "A", text: "两个特征的权重会自动统一调整，因此最终预测结果会更加精确" },
      { key: "B", text: "跑步总米数数值远大于打球天数，距离几乎完全由米数主导" },
      { key: "C", text: "邻居数 K 会自动回退为 1，导致模型无法开展多数投票" },
      { key: "D", text: "欧氏距离公式会直接报错，无法对不同单位的数据开方求和" },
    ],
    answer: "B",
    explanation: "不同量纲直接算距离会产生「大数吃小数」现象，必须先做特征归一化（如统一缩放到 0~1），让每个特征公平参与距离计算。",
  },
  {
    id: "q-k-value",
    stem: "在班级真实问卷中混入了少量随手乱填的异常样本。如果把 KNN 的参数设为 K=1，对新同学进行分类时最容易出现什么风险？",
    options: [
      { key: "A", text: "模型过于简单（欠拟合），倾向于把所有同学都预测成人数最多的一类" },
      { key: "B", text: "单个距离的计算量暴增，浏览器运行时容易出现明显卡顿甚至超时" },
      { key: "C", text: "容易被单个异常噪点带偏，导致决策边界锯齿化（过拟合）" },
      { key: "D", text: "一定会出现平票僵局，使算法无法输出最终的预测类别结果" },
    ],
    answer: "C",
    explanation: "K=1 时预测结果完全取决于最近的那 1 个样本，只要附近有 1 个异常噪点就会立刻翻车；适度增大 K（且常取奇数避免二分类平票）能显著提升抗噪能力。",
  },
  {
    id: "q-lazy-learning",
    stem: "KNN 与逻辑回归、决策树相比，最特殊的「训练」方式是什么？",
    options: [
      { key: "A", text: "没有显式训练阶段，只是存下样本，预测时才计算距离" },
      { key: "B", text: "必须先构建一个深层神经网络，再用网络输出两点间的距离" },
      { key: "C", text: "训练阶段会把同类全部样本压缩成一个均值向量后再丢弃原数据" },
      { key: "D", text: "算法机制上只能处理二分类问题，遇到多分类任务时无法直接投票" },
    ],
    answer: "A",
    explanation: "KNN 是惰性学习（lazy learning）：训练阶段几乎只是保存样本，真正计算发生在预测时；因此预测成本随样本量增长，但新样本加入很方便。",
  },
  {
    id: "q-manhattan",
    stem: "如果两个同学在「球类天数」和「力量天数」上的差值分别是 3 和 4，曼哈顿距离是多少？",
    options: [
      { key: "A", text: "1" },
      { key: "B", text: "5" },
      { key: "C", text: "7" },
      { key: "D", text: "12" },
    ],
    answer: "C",
    explanation: "曼哈顿距离是各维绝对差之和：|3| + |4| = 7；欧氏距离才是 √(3²+4²)=5。",
  },
  {
    id: "q-noise-feature",
    stem: "在 KNN 的距离计算里加入一列「完全随机、与运动类型无关」的特征，最可能发生什么？",
    options: [
      { key: "A", text: "模型准确率一定会提高，因为训练特征维度越多包含的信息就越丰富" },
      { key: "B", text: "KNN 会自动识别并过滤掉无关特征列，使其不参与后续的距离运算" },
      { key: "C", text: "模型参数 K 会被无关特征强制放大，从而把所有人归入同一类别" },
      { key: "D", text: "距离被随机噪声稀释，邻居不再代表真实相似度，准确率易下降" },
    ],
    answer: "D",
    explanation: "KNN 没有特征选择能力；无关特征会参与距离计算，稀释真正有判别力的维度。特征工程和特征筛选对 KNN 尤其重要。",
  },
];

/** 耐力维度（index=2）在“量纲陷阱”模式下换算为周跑量（米） */
export const SCALE_TRAP_DIM_INDEX = 2;
export const SCALE_TRAP_MULTIPLIER = 2000;

function meterVariation(seed?: string, factor = SCALE_TRAP_MULTIPLIER): number {
  if (!seed) return 0;
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 37 + seed.charCodeAt(i)) % 97;
  }
  const scale = factor / SCALE_TRAP_MULTIPLIER;
  return ((h % 9) - 4) * 140 * scale;
}

export function getDisplayFeatureValue(
  rawValue: number,
  dimIndex: number,
  scaleTrap: boolean,
  sampleId?: string,
  scaleTrapFactor = SCALE_TRAP_MULTIPLIER,
  scaleTrapDim = SCALE_TRAP_DIM_INDEX,
): number {
  if (scaleTrap && dimIndex === scaleTrapDim && scaleTrapFactor > 1) {
    return Math.max(
      0,
      rawValue * scaleTrapFactor + (rawValue > 0 ? meterVariation(sampleId, scaleTrapFactor) : 0),
    );
  }
  return rawValue;
}

export function getDimensionUnit(
  dimIndex: number,
  scaleTrap: boolean,
  scaleTrapDim = SCALE_TRAP_DIM_INDEX,
): string {
  if (scaleTrap && dimIndex === scaleTrapDim) {
    return dimIndex === 2 ? "米/周" : "放大单位";
  }
  return "天/周";
}

export function getDimensionMax(
  dimIndex: number,
  scaleTrap: boolean,
  scaleTrapFactor = SCALE_TRAP_MULTIPLIER,
  scaleTrapDim = SCALE_TRAP_DIM_INDEX,
): number {
  if (scaleTrap && dimIndex === scaleTrapDim && scaleTrapFactor > 1) {
    return 7 * scaleTrapFactor;
  }
  return 7;
}

function getEffectiveScaling(config: KnnExperimentConfig): "none" | "minmax" | "zscore" {
  if (config.scaling) return config.scaling;
  return config.normalize ? "minmax" : "none";
}

function getActiveIndices(config: KnnExperimentConfig): number[] {
  if (config.featureScope === "custom" && config.selectedDims && config.selectedDims.length > 0) {
    return config.selectedDims;
  }
  if (config.featureScope === "6d") {
    return [0, 1, 2, 3, 4, 5];
  }
  return config.xIndex === config.yIndex ? [config.xIndex] : [config.xIndex, config.yIndex];
}

interface FeatureStats {
  min: number;
  span: number;
  mean: number;
  std: number;
}

function computeFeatureStats(
  samples: KnnStudentSample[],
  indices: number[],
  scaleTrap: boolean,
  scaleTrapFactor: number,
  scaleTrapDim: number,
): Record<number, FeatureStats> {
  const stats: Record<number, FeatureStats> = {};
  for (const idx of indices) {
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    const vals: number[] = [];
    for (const s of samples) {
      const v = getDisplayFeatureValue(s.features[idx], idx, scaleTrap, s.id, scaleTrapFactor, scaleTrapDim);
      vals.push(v);
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    const mean = vals.length > 0 ? sum / vals.length : 0;
    const variance =
      vals.length > 0
        ? vals.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / vals.length
        : 1;
    const std = Math.sqrt(variance);
    const span = max - min;
    stats[idx] = {
      min: Number.isFinite(min) ? min : 0,
      span: span > 1e-9 ? span : 1,
      mean,
      std: std > 1e-9 ? std : 1,
    };
  }
  return stats;
}

export function computeDistance(
  a: number[],
  b: number[],
  config: KnnExperimentConfig,
  stats?: Record<number, FeatureStats>,
  aId?: string,
  bId?: string,
): number {
  const indices = getActiveIndices(config);
  const factor = config.scaleTrapFactor ?? SCALE_TRAP_MULTIPLIER;
  const trapDim = config.scaleTrapDim ?? SCALE_TRAP_DIM_INDEX;
  const scaling = getEffectiveScaling(config);
  let sum = 0;
  let maxDiff = 0;

  for (const idx of indices) {
    let va = getDisplayFeatureValue(a[idx] ?? 0, idx, config.scaleTrap, aId, factor, trapDim);
    let vb = getDisplayFeatureValue(b[idx] ?? 0, idx, config.scaleTrap, bId, factor, trapDim);
    const st = stats?.[idx];
    if (st && scaling === "minmax") {
      va = (va - st.min) / st.span;
      vb = (vb - st.min) / st.span;
    } else if (st && scaling === "zscore") {
      va = (va - st.mean) / st.std;
      vb = (vb - st.mean) / st.std;
    }
    const diff = Math.abs(va - vb);
    if (config.metric === "manhattan") {
      sum += diff;
    } else if (config.metric === "chebyshev") {
      if (diff > maxDiff) maxDiff = diff;
    } else {
      sum += diff * diff;
    }
  }
  if (config.metric === "manhattan") return sum;
  if (config.metric === "chebyshev") return maxDiff;
  return Math.sqrt(sum);
}

export interface NeighborHit {
  sample: KnnStudentSample;
  distance: number;
  weight: number;
  rank: number;
}

export interface KnnPrediction {
  predictedLabel: KnnLabel;
  neighbors: NeighborHit[];
  votes: Record<KnnLabel, number>;
  weightedVotes: Record<KnnLabel, number>;
  isTie: boolean;
  maxVoteCount: number;
  radius: number;
}

export function getWorkingSamples(
  samples: KnnStudentSample[],
  excludeOutliers: boolean,
  excludedIds?: string[],
): KnnStudentSample[] {
  let result = samples;
  if (excludeOutliers) {
    result = result.filter((s) => !s.isOutlier);
  }
  if (excludedIds && excludedIds.length > 0) {
    const blocked = new Set(excludedIds);
    result = result.filter((s) => !blocked.has(s.id));
  }
  return result.length >= 2 ? result : samples;
}

export function predictKnnPoint(
  queryFeatures: number[],
  allSamples: KnnStudentSample[],
  config: KnnExperimentConfig,
  excludeSampleId?: string,
): KnnPrediction {
  const base = getWorkingSamples(allSamples, config.excludeOutliers, config.excludedIds);
  const pool = excludeSampleId ? base.filter((s) => s.id !== excludeSampleId) : base;
  const indices = getActiveIndices(config);
  const factor = config.scaleTrapFactor ?? SCALE_TRAP_MULTIPLIER;
  const scaling = getEffectiveScaling(config);
  const trapDim = config.scaleTrapDim ?? SCALE_TRAP_DIM_INDEX;
  const stats =
    scaling !== "none" ? computeFeatureStats(pool, indices, config.scaleTrap, factor, trapDim) : undefined;

  const scored = pool.map((sample) => ({
    sample,
    distance: computeDistance(queryFeatures, sample.features, config, stats, excludeSampleId, sample.id),
  }));
  scored.sort((a, b) => a.distance - b.distance);

  const safeK = Math.max(1, Math.min(config.k, scored.length));
  const voting = config.voting ?? "uniform";
  const top: NeighborHit[] = scored.slice(0, safeK).map((item, idx) => ({
    ...item,
    weight: voting === "distance" ? 1 / (item.distance + 0.05) : 1,
    rank: idx + 1,
  }));

  const votes: Record<KnnLabel, number> = {
    球类对抗: 0,
    力量类: 0,
    耐力类: 0,
    技巧类: 0,
  };
  const weightedVotes: Record<KnnLabel, number> = {
    球类对抗: 0,
    力量类: 0,
    耐力类: 0,
    技巧类: 0,
  };

  for (const hit of top) {
    votes[hit.sample.label] += 1;
    weightedVotes[hit.sample.label] += hit.weight;
  }

  let bestLabel: KnnLabel = top[0]?.sample.label ?? "球类对抗";
  let bestScore = -1;
  let tiedCount = 0;

  for (const label of LABELS) {
    const score = voting === "distance" ? weightedVotes[label] : votes[label];
    if (score > bestScore + 1e-9) {
      bestScore = score;
      bestLabel = label;
      tiedCount = 1;
    } else if (Math.abs(score - bestScore) <= 1e-9 && score > 0) {
      tiedCount += 1;
    }
  }

  if (tiedCount > 1) {
    const topLabels = new Set(
      LABELS.filter((l) => {
        const s = voting === "distance" ? weightedVotes[l] : votes[l];
        return Math.abs(s - bestScore) <= 1e-9;
      }),
    );
    const closestTied = top.find((hit) => topLabels.has(hit.sample.label));
    if (closestTied) bestLabel = closestTied.sample.label;
  }

  return {
    predictedLabel: bestLabel,
    neighbors: top,
    votes,
    weightedVotes,
    isTie: tiedCount > 1,
    maxVoteCount: votes[bestLabel],
    radius: top[top.length - 1]?.distance ?? 0,
  };
}

export interface MisclassifiedItem {
  sample: KnnStudentSample;
  predictedLabel: KnnLabel;
  neighbors: NeighborHit[];
}

export interface LoocvSummary {
  accuracy: number;
  correctCount: number;
  totalCount: number;
  perLabel: Record<KnnLabel, { correct: number; total: number }>;
  confusionMatrix: Record<KnnLabel, Record<KnnLabel, number>>;
  misclassifiedIds: string[];
  misclassifiedDetails: MisclassifiedItem[];
}

export function evaluateLoocv(
  allSamples: KnnStudentSample[],
  config: KnnExperimentConfig,
): LoocvSummary {
  const pool = getWorkingSamples(allSamples, config.excludeOutliers, config.excludedIds);
  const perLabel: Record<KnnLabel, { correct: number; total: number }> = {
    球类对抗: { correct: 0, total: 0 },
    力量类: { correct: 0, total: 0 },
    耐力类: { correct: 0, total: 0 },
    技巧类: { correct: 0, total: 0 },
  };
  const confusionMatrix: Record<KnnLabel, Record<KnnLabel, number>> = {
    球类对抗: { 球类对抗: 0, 力量类: 0, 耐力类: 0, 技巧类: 0 },
    力量类: { 球类对抗: 0, 力量类: 0, 耐力类: 0, 技巧类: 0 },
    耐力类: { 球类对抗: 0, 力量类: 0, 耐力类: 0, 技巧类: 0 },
    技巧类: { 球类对抗: 0, 力量类: 0, 耐力类: 0, 技巧类: 0 },
  };

  let correctCount = 0;
  const misclassifiedIds: string[] = [];
  const misclassifiedDetails: MisclassifiedItem[] = [];

  for (const sample of pool) {
    const pred = predictKnnPoint(sample.features, pool, config, sample.id);
    perLabel[sample.label].total += 1;
    confusionMatrix[sample.label][pred.predictedLabel] += 1;
    if (pred.predictedLabel === sample.label) {
      correctCount += 1;
      perLabel[sample.label].correct += 1;
    } else {
      misclassifiedIds.push(sample.id);
      misclassifiedDetails.push({
        sample,
        predictedLabel: pred.predictedLabel,
        neighbors: pred.neighbors,
      });
    }
  }

  return {
    accuracy: pool.length > 0 ? (correctCount / pool.length) * 100 : 0,
    correctCount,
    totalCount: pool.length,
    perLabel,
    confusionMatrix,
    misclassifiedIds,
    misclassifiedDetails,
  };
}

export interface KScanEntry {
  k: number;
  uniformAcc: number;
  distanceAcc: number;
}

/** 扫描 K=1,3,...,19 的等权与距离加权留一法准确率 */
export function scanKCurve(
  allSamples: KnnStudentSample[],
  baseConfig: KnnExperimentConfig,
): KScanEntry[] {
  const ks = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  return ks.map((k) => ({
    k,
    uniformAcc: Number(
      evaluateLoocv(allSamples, { ...baseConfig, k, voting: "uniform" }).accuracy.toFixed(1),
    ),
    distanceAcc: Number(
      evaluateLoocv(allSamples, { ...baseConfig, k, voting: "distance" }).accuracy.toFixed(1),
    ),
  }));
}

export interface BoundaryCell {
  gx: number;
  gy: number;
  xVal: number;
  yVal: number;
  label: KnnLabel;
}

/** 计算 2D 决策边界网格 */
export function computeBoundaryGrid(
  allSamples: KnnStudentSample[],
  config: KnnExperimentConfig,
  resolution = 26,
): BoundaryCell[] {
  const pool = getWorkingSamples(allSamples, config.excludeOutliers, config.excludedIds);
  if (pool.length === 0) return [];
  const config2D: KnnExperimentConfig = {
    ...config,
    featureScope: "2d",
  };
  const cells: BoundaryCell[] = [];
  for (let gy = 0; gy < resolution; gy += 1) {
    const yVal = ((gy + 0.5) / resolution) * 7;
    for (let gx = 0; gx < resolution; gx += 1) {
      const xVal = ((gx + 0.5) / resolution) * 7;
      const probe = [3, 3, 3, 3, 3, 3];
      probe[config.xIndex] = xVal;
      probe[config.yIndex] = yVal;
      const pred = predictKnnPoint(probe, pool, config2D);
      cells.push({ gx, gy, xVal, yVal, label: pred.predictedLabel });
    }
  }
  return cells;
}

/** 自由造世界沙盒预设地形 */
export type SandboxPresetKind = "empty" | "moons" | "circles" | "imbalanced" | "checker";

export function buildSandboxPreset(kind: SandboxPresetKind): KnnStudentSample[] {
  if (kind === "empty") return [];
  const make = (id: string, label: KnnLabel, x: number, y: number): KnnStudentSample => ({
    id,
    name: id,
    label,
    features: [x, 3, y, 3, 3, 3],
  });

  if (kind === "moons") {
    const pts: KnnStudentSample[] = [];
    for (let i = 0; i < 10; i += 1) {
      const t = (i / 9) * Math.PI;
      pts.push(make(`M1-${i}`, "球类对抗", Number((2.5 + Math.cos(t) * 2.0).toFixed(1)), Number((3.6 + Math.sin(t) * 2.1).toFixed(1))));
      pts.push(make(`M2-${i}`, "耐力类", Number((4.5 - Math.cos(t) * 2.0).toFixed(1)), Number((3.4 - Math.sin(t) * 2.1).toFixed(1))));
    }
    return pts;
  }

  if (kind === "circles") {
    const pts: KnnStudentSample[] = [];
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      pts.push(make(`C1-${i}`, "力量类", Number((3.5 + Math.cos(a) * 1.1).toFixed(1)), Number((3.5 + Math.sin(a) * 1.1).toFixed(1))));
    }
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2;
      pts.push(make(`C2-${i}`, "球类对抗", Number((3.5 + Math.cos(a) * 2.7).toFixed(1)), Number((3.5 + Math.sin(a) * 2.7).toFixed(1))));
    }
    return pts;
  }

  if (kind === "imbalanced") {
    const pts: KnnStudentSample[] = [];
    for (let i = 0; i < 16; i += 1) {
      const x = Number((1.0 + ((i * 1.7) % 5.2)).toFixed(1));
      const y = Number((1.0 + ((i * 2.3) % 5.2)).toFixed(1));
      if (Math.hypot(x - 3.5, y - 3.5) > 1.2) {
        pts.push(make(`B-${i}`, "球类对抗", x, y));
      }
    }
    pts.push(make("R-1", "技巧类", 3.3, 3.4));
    pts.push(make("R-2", "技巧类", 3.7, 3.6));
    pts.push(make("R-3", "技巧类", 3.5, 3.2));
    return pts;
  }

  // checker
  const pts: KnnStudentSample[] = [];
  let idx = 0;
  for (const [cx, cy, label] of [
    [1.7, 1.7, "球类对抗"],
    [5.3, 5.3, "球类对抗"],
    [1.7, 5.3, "耐力类"],
    [5.3, 1.7, "耐力类"],
  ] as [number, number, KnnLabel][]) {
    for (const [dx, dy] of [
      [-0.6, -0.5],
      [0.6, -0.4],
      [-0.4, 0.6],
      [0.5, 0.5],
      [0, 0],
    ]) {
      idx += 1;
      pts.push(make(`K-${idx}`, label, Number((cx + dx).toFixed(1)), Number((cy + dy).toFixed(1))));
    }
  }
  return pts;
}

/** 将 /games/knn 的冻结批次数据转为课堂样本 */
export function fromFrozenBatch(frozen: FrozenData): KnnStudentSample[] {
  return frozen.students
    .filter((s) => Array.isArray(s.features) && s.features.length >= 6 && LABELS.includes(s.label))
    .map((s, idx) => ({
      id: s.id || `B${idx + 1}`,
      name: s.id || `样本${idx + 1}`,
      label: s.label,
      features: [
        Number(s.features[0]) || 0,
        Number(s.features[1]) || 0,
        Number(s.features[2]) || 0,
        Number(s.features[3]) || 0,
        Number(s.features[4]) || 0,
        Number(s.features[5]) || 0,
      ],
    }));
}

/** 解析从 /games/knn 导出的 CSV（或任意含 6 特征 + label 列的 CSV） */
export function parseKnnCsv(csvText: string): KnnStudentSample[] {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const rows: KnnStudentSample[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const labelCol = cols.find((c) => (LABELS as readonly string[]).includes(c)) as KnnLabel | undefined;
    const nums = cols
      .filter((c) => c !== labelCol && /^-?\d+(\.\d+)?$/.test(c))
      .map((c) => Number(c));
    if (!labelCol || nums.length < 6) continue;
    const featureCandidates = nums.filter((n) => n >= 0 && n <= 7);
    const six = featureCandidates.length >= 6 ? featureCandidates.slice(-6) : nums.slice(-6);
    if (six.length < 6) continue;
    const idCol = cols[0] || `CSV-${i}`;
    rows.push({
      id: idCol,
      name: idCol,
      label: labelCol,
      features: [six[0], six[1], six[2], six[3], six[4], six[5]],
    });
  }
  return rows;
}
