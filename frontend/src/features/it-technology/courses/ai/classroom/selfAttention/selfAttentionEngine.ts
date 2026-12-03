import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type AttentionPresetId =
  | "apple_fruit"
  | "apple_tech"
  | "pronoun_heavy"
  | "pronoun_small"
  | "bank_river";

export type AttentionHeadKind = "semantic" | "syntax";

export interface AttentionSentencePreset {
  id: AttentionPresetId;
  label: string;
  sentence: string;
  defaultQueryIdx: number;
  tokens: string[];
  /** 每个词在语义维与句法维的 Q/K baseScore 引导矩阵，保证清晰的上下文消歧行为 */
  semanticVecs: number[][]; // 4D per token
  syntaxVecs: number[][]; // 4D per token
  meaningLabel: string;
  verdictFn: (queryIdx: number, topKeyToken: string) => string;
}

export interface SelfAttentionRowDetail {
  queryIdx: number;
  queryToken: string;
  keys: {
    keyIdx: number;
    keyToken: string;
    rawScore: number;
    scaledScore: number;
    masked: boolean;
    weight: number;
  }[];
  topKeyIdx: number;
  topKeyToken: string;
  topWeight: number;
  normalizedEntropy: number; // 0 (collapsed one-hot) .. 1 (uniform)
}

export interface SelfAttentionResult {
  preset: AttentionSentencePreset;
  head: AttentionHeadKind;
  useScaling: boolean;
  causalMask: boolean;
  dimSize: 4 | 16 | 64;
  rows: SelfAttentionRowDetail[];
  matrix: number[][]; // N x N probabilities
  meanEntropy: number;
  verdictText: string;
}

export const ATTENTION_PRESETS: AttentionSentencePreset[] = [
  {
    id: "apple_fruit",
    label: "苹果（水果语境）",
    sentence: "苹果 真 甜 很 好吃",
    defaultQueryIdx: 0,
    tokens: ["苹果", "真", "甜", "很", "好吃"],
    // dim0:水果/食物, dim1:科技/动作, dim2:形容感受, dim3:自身锚点
    semanticVecs: [
      [1.45, -0.3, 0.9, 0.25], // 苹果（倾向吸收甜/好吃）
      [0.3, 0.0, 0.6, 0.4], // 真
      [1.3, -0.3, 0.85, 0.2], // 甜
      [0.3, 0.0, 0.5, 0.4], // 很
      [1.8, -0.4, 1.05, 0.2], // 好吃
    ],
    syntaxVecs: [
      [1.0, 0.2, 0.0, 0.6],
      [0.3, 0.9, 0.5, 0.1],
      [0.8, 0.8, 0.3, 0.2],
      [0.2, 0.7, 0.8, 0.2],
      [0.9, 0.5, 0.6, 0.3],
    ],
    meaningLabel: "水果（可食用的甜蜜果实）",
    verdictFn: (qi, topTok) =>
      qi === 0
        ? `当前「苹果」最关注上下文里的「${topTok}」，语义瞬间消歧为：多汁的水果食品。`
        : `查询词「${["苹果", "真", "甜", "很", "好吃"][qi]}」主要对齐「${topTok}」完成语义融合。`,
  },
  {
    id: "apple_tech",
    label: "苹果（科技语境）",
    sentence: "苹果 发布 新款 智能 手机",
    defaultQueryIdx: 0,
    tokens: ["苹果", "发布", "新款", "智能", "手机"],
    semanticVecs: [
      [-0.3, 1.5, 0.8, 0.2], // 苹果（此处与发布/智能手机匹配）
      [-0.2, 1.35, 0.7, 0.2], // 发布
      [-0.2, 1.15, 0.6, 0.2], // 新款
      [-0.2, 1.25, 0.65, 0.2], // 智能
      [-0.2, 1.65, 0.9, 0.2], // 手机
    ],
    syntaxVecs: [
      [0.9, 0.2, 0.1, 0.6],
      [1.1, 0.6, 0.2, 0.2],
      [0.3, 0.5, 0.9, 0.2],
      [0.2, 0.4, 1.0, 0.2],
      [0.6, 1.1, 0.7, 0.3],
    ],
    meaningLabel: "科技公司（发布数码硬件的品牌）",
    verdictFn: (qi, topTok) =>
      qi === 0
        ? `仅因后文出现了「${topTok}」，同一个词「苹果」就被重定向消歧为：科技硬件品牌！`
        : `查询词「${["苹果", "发布", "新款", "智能", "手机"][qi]}」主要聚焦「${topTok}」。`,
  },
  {
    id: "pronoun_heavy",
    label: "指代消歧（太大）",
    sentence: "奖杯 装不进 箱子 因为 它 太 大",
    defaultQueryIdx: 4,
    tokens: ["奖杯", "装不进", "箱子", "因为", "它", "太", "大"],
    semanticVecs: [
      [1.55, -0.4, 0.7, 0.2], // 奖杯（配合大物体，Query="它"强关注奖杯）
      [0.3, 0.2, 0.6, 0.1], // 装不进
      [0.45, 0.3, 0.2, 0.1], // 箱子
      [0.2, 0.1, 0.2, 0.3], // 因为
      [1.45, -0.2, 0.75, 0.2], // 它
      [0.4, 0.1, 0.4, 0.2], // 太
      [1.1, -0.2, 0.5, 0.2], // 大
    ],
    syntaxVecs: [
      [0.9, 0.3, 0.1, 0.5],
      [0.8, 0.8, 0.2, 0.3],
      [0.4, 0.7, 0.5, 0.3],
      [0.3, 0.5, 0.6, 0.2],
      [1.0, 0.4, 0.2, 0.5],
      [0.2, 0.3, 0.8, 0.4],
      [0.7, 0.3, 0.9, 0.4],
    ],
    meaningLabel: "代词「它」指代前面的「奖杯」",
    verdictFn: (qi, topTok) =>
      qi === 4
        ? `因为句尾是「大」，「它」把最高注意力投向了「${topTok}」（指代：奖杯太大）！`
        : `「${["奖杯", "装不进", "箱子", "因为", "它", "太", "大"][qi]}」主要关注「${topTok}」。`,
  },
  {
    id: "pronoun_small",
    label: "指代消歧（太小）",
    sentence: "奖杯 装不进 箱子 因为 它 太 小",
    defaultQueryIdx: 4,
    tokens: ["奖杯", "装不进", "箱子", "因为", "它", "太", "小"],
    semanticVecs: [
      [0.35, -0.2, 0.2, 0.2], // 奖杯
      [0.3, 0.2, 0.5, 0.1], // 装不进
      [-0.4, 1.65, 0.8, 0.2], // 箱子（配合小容器，Query="它"强关注箱子）
      [0.2, 0.1, 0.2, 0.3], // 因为
      [-0.35, 1.55, 0.75, 0.2], // 它
      [0.3, 0.2, 0.4, 0.2], // 太
      [-0.25, 1.1, 0.5, 0.2], // 小
    ],
    syntaxVecs: [
      [0.5, 0.3, 0.2, 0.5],
      [0.6, 0.8, 0.2, 0.3],
      [1.0, 0.7, 0.5, 0.3],
      [0.3, 0.5, 0.6, 0.2],
      [1.0, 0.6, 0.3, 0.5],
      [0.2, 0.3, 0.8, 0.4],
      [0.7, 0.3, 0.9, 0.4],
    ],
    meaningLabel: "代词「它」指代后面的「箱子」",
    verdictFn: (qi, topTok) =>
      qi === 4
        ? `只改最后一个字成「小」，「它」就把最高注意力转向了「${topTok}」（指代：箱子太小）！`
        : `「${["奖杯", "装不进", "箱子", "因为", "它", "太", "小"][qi]}」主要关注「${topTok}」。`,
  },
  {
    id: "bank_river",
    label: "自然语境与因果遮罩",
    sentence: "小船 缓缓 停靠 在 河岸边",
    defaultQueryIdx: 2,
    tokens: ["小船", "缓缓", "停靠", "在", "河岸边"],
    semanticVecs: [
      [1.35, 0.6, 0.4, 0.2],
      [0.7, 0.8, 0.5, 0.2],
      [1.2, 0.9, 0.6, 0.2],
      [0.4, 0.5, 0.4, 0.2],
      [1.45, 0.7, 0.8, 0.2],
    ],
    syntaxVecs: [
      [1.0, 0.2, 0.2, 0.6],
      [0.6, 0.9, 0.3, 0.2],
      [1.1, 0.9, 0.6, 0.3],
      [0.2, 0.6, 0.8, 0.3],
      [0.9, 0.4, 1.0, 0.5],
    ],
    meaningLabel: "开启因果遮罩可屏蔽右侧未来词",
    verdictFn: (qi, topTok) =>
      `词元「${["小船", "缓缓", "停靠", "在", "河岸边"][qi]}」当前最大注意力指向「${topTok}」。`,
  },
];

function stableSoftmax(logits: number[], maskedFlags: boolean[]): number[] {
  const validLogits = logits.filter((_, i) => !maskedFlags[i]);
  if (validLogits.length === 0) return logits.map(() => 0);
  const maxVal = Math.max(...validLogits);
  const exps = logits.map((v, i) =>
    maskedFlags[i] ? 0 : Math.exp(Math.max(-30, Math.min(30, v - maxVal))),
  );
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

export function computeSelfAttention(
  presetId: AttentionPresetId,
  options: {
    head: AttentionHeadKind;
    useScaling: boolean;
    causalMask: boolean;
    dimSize: 4 | 16 | 64;
    focusQueryIdx?: number;
  },
): SelfAttentionResult {
  const preset =
    ATTENTION_PRESETS.find((p) => p.id === presetId) ?? ATTENTION_PRESETS[0];
  const vecs = options.head === "semantic" ? preset.semanticVecs : preset.syntaxVecs;
  const n = preset.tokens.length;
  const scaleStd = Math.sqrt(options.dimSize);

  const rows: SelfAttentionRowDetail[] = [];
  const matrix: number[][] = [];
  let sumNormEntropy = 0;

  for (let i = 0; i < n; i += 1) {
    const qVec = vecs[i];
    const rawScores: number[] = [];
    const scaledScores: number[] = [];
    const maskedFlags: boolean[] = [];

    for (let j = 0; j < n; j += 1) {
      const kVec = vecs[j];
      const baseDot =
        qVec[0] * kVec[0] +
        qVec[1] * kVec[1] +
        qVec[2] * kVec[2] +
        qVec[3] * kVec[3];

      // 当向量维度增大到 d_k 时，无缩放点积标准差随 sqrt(d_k) 同步膨胀
      const rawScore = baseDot * scaleStd;
      const scaled = options.useScaling ? rawScore / scaleStd : rawScore;
      const masked = options.causalMask && j > i;

      rawScores.push(Number(rawScore.toFixed(3)));
      scaledScores.push(Number(scaled.toFixed(3)));
      maskedFlags.push(masked);
    }

    const weights = stableSoftmax(scaledScores, maskedFlags);
    matrix.push(weights);

    const activeCount = maskedFlags.filter((m) => !m).length;
    let ent = 0;
    for (let j = 0; j < n; j += 1) {
      const p = weights[j];
      if (!maskedFlags[j] && p > 1e-12) {
        ent -= p * Math.log(p);
      }
    }
    const maxEnt = activeCount > 1 ? Math.log(activeCount) : 1;
    const normalizedEntropy = activeCount <= 1 ? 0 : Math.min(1, ent / maxEnt);
    sumNormEntropy += normalizedEntropy;

    let topKeyIdx = 0;
    for (let j = 1; j < n; j += 1) {
      if (weights[j] > weights[topKeyIdx]) topKeyIdx = j;
    }

    rows.push({
      queryIdx: i,
      queryToken: preset.tokens[i],
      keys: preset.tokens.map((kt, j) => ({
        keyIdx: j,
        keyToken: kt,
        rawScore: rawScores[j],
        scaledScore: scaledScores[j],
        masked: maskedFlags[j],
        weight: weights[j],
      })),
      topKeyIdx,
      topKeyToken: preset.tokens[topKeyIdx],
      topWeight: weights[topKeyIdx],
      normalizedEntropy: Number(normalizedEntropy.toFixed(3)),
    });
  }

  const focusQ = Math.max(
    0,
    Math.min(n - 1, options.focusQueryIdx ?? preset.defaultQueryIdx),
  );
  const focusRow = rows[focusQ];

  return {
    preset,
    head: options.head,
    useScaling: options.useScaling,
    causalMask: options.causalMask,
    dimSize: options.dimSize,
    rows,
    matrix,
    meanEntropy: Number((sumNormEntropy / Math.max(1, n)).toFixed(3)),
    verdictText: preset.verdictFn(focusQ, focusRow.topKeyToken),
  };
}

export function buildSelfAttentionSandboxScript(
  payload: {
    sentence: string;
    queryToken: string;
    causalMask: boolean;
    tokens: string[];
    weights: number[];
  },
  userCode: string,
): string {
  return [
    "import json",
    `ATTN_STATE = json.loads(${JSON.stringify(JSON.stringify(payload))})`,
    userCode,
  ].join("\n");
}

export interface CustomCampusSentencePreset {
  id: string;
  label: string;
  sentence: string;
  defaultQueryIdx: number;
  hint: string;
}

export const CUSTOM_CAMPUS_SENTENCES: CustomCampusSentencePreset[] = [
  {
    id: "campus_borrow_her",
    label: "借笔记本（她指代小红）",
    sentence: "小明 借了 小红 笔记本 她 很开心",
    defaultQueryIdx: 4,
    hint: "观察「她」如何越过「笔记本」把最高注意力投向「小红」",
  },
  {
    id: "campus_bag_him",
    label: "搬书包（他指代小刚）",
    sentence: "小刚 帮 小丽 搬 书包 他",
    defaultQueryIdx: 5,
    hint: "对比双向与因果遮罩下，句尾「他」对前文「小刚」的聚焦强度",
  },
  {
    id: "campus_cuckoo_bird",
    label: "杜鹃（枝头鸣叫·鸟）",
    sentence: "杜鹃 站在 枝头 轻声 歌唱",
    defaultQueryIdx: 0,
    hint: "开启因果遮罩后句首「杜鹃」看不到右边「歌唱」，语义会发生什么变化？",
  },
  {
    id: "campus_cuckoo_flower",
    label: "杜鹃（山坡盛开·花）",
    sentence: "杜鹃 开满 山坡 鲜艳 夺目",
    defaultQueryIdx: 0,
    hint: "同样是「杜鹃」，右文换成「开满/鲜艳」后注意力指向完全改变",
  },
  {
    id: "campus_monitor_praise",
    label: "班长方案（因果对比）",
    sentence: "老师 表扬 班长 方案 大家 鼓掌",
    defaultQueryIdx: 2,
    hint: "点击句中「班长」，对比能否看到右侧「方案/鼓掌」的权重差异",
  },
];

export interface CustomSentenceAttentionReport {
  valid: boolean;
  errorMessage?: string;
  tokens: string[];
  result: SelfAttentionResult | null;
  bidirectionalTopToken?: string;
  bidirectionalTopWeight?: number;
  causalTopToken?: string;
  causalTopWeight?: number;
  maskedFutureTokens: string[];
}

function hashTokenToVec(token: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const vec: number[] = [];
  for (let d = 0; d < 4; d += 1) {
    const shift = ((h >>> (d * 7)) & 0x7f) / 127;
    vec.push(Number((shift * 1.15 - 0.15).toFixed(3)));
  }
  return vec;
}

function inferCustomSemanticVec(token: string): number[] {
  const t = token.trim();
  if (/^(她|小红|小丽|小芳|小敏|女生|姐姐|妈妈|女孩)$/.test(t)) {
    return [1.65, -0.45, 0.35, 0.25];
  }
  if (/^(他|小明|小刚|小宇|男生|哥哥|爸爸|男孩)$/.test(t)) {
    return [-0.45, 1.65, 0.35, 0.25];
  }
  if (/(花|开满|山坡|鲜艳|夺目|盛开|花瓣|甜|好吃|香|果)/.test(t)) {
    return [1.55, -0.35, 0.55, 0.2];
  }
  if (/(鸟|枝头|歌唱|轻声|飞翔|鸣叫|翅膀|手机|发布|智能|电脑)/.test(t)) {
    return [-0.35, 1.55, 0.55, 0.2];
  }
  if (/(杜鹃|苹果|它|大家|同学)/.test(t)) {
    return [0.78, 0.78, 0.52, 0.45];
  }
  if (/(开心|高兴|鼓掌|表扬|赞扬|喜欢|谢谢|班长|老师)/.test(t)) {
    return [0.95, 0.45, 0.4, 1.35];
  }
  if (/(笔记本|书包|方案|作业|课本|奖杯|箱子|球拍|实验)/.test(t)) {
    return [0.35, 0.35, 1.55, 0.35];
  }
  if (/(借了|帮|搬|站在|停靠|跑|写|读)/.test(t)) {
    return [0.4, 0.65, 0.95, 0.75];
  }
  return hashTokenToVec(t);
}

function inferCustomSyntaxVec(idx: number, total: number): number[] {
  const pos = total > 1 ? idx / (total - 1) : 0;
  return [
    Number((Math.cos(pos * Math.PI) * 0.9 + 0.45).toFixed(3)),
    Number((Math.sin(pos * Math.PI) * 1.1 + 0.2).toFixed(3)),
    Number((1.0 - Math.abs(pos - 0.5) * 1.2).toFixed(3)),
    Number((0.35 + pos * 0.55).toFixed(3)),
  ];
}

function computeAttentionFromPreset(
  preset: AttentionSentencePreset,
  options: {
    head: AttentionHeadKind;
    useScaling: boolean;
    causalMask: boolean;
    dimSize: 4 | 16 | 64;
    focusQueryIdx?: number;
  },
): SelfAttentionResult {
  const vecs = options.head === "semantic" ? preset.semanticVecs : preset.syntaxVecs;
  const n = preset.tokens.length;
  const scaleStd = Math.sqrt(options.dimSize);

  const rows: SelfAttentionRowDetail[] = [];
  const matrix: number[][] = [];
  let sumNormEntropy = 0;

  for (let i = 0; i < n; i += 1) {
    const qVec = vecs[i];
    const rawScores: number[] = [];
    const scaledScores: number[] = [];
    const maskedFlags: boolean[] = [];

    for (let j = 0; j < n; j += 1) {
      const kVec = vecs[j];
      const baseDot =
        qVec[0] * kVec[0] +
        qVec[1] * kVec[1] +
        qVec[2] * kVec[2] +
        qVec[3] * kVec[3];

      const rawScore = baseDot * scaleStd;
      const scaled = options.useScaling ? rawScore / scaleStd : rawScore;
      const masked = options.causalMask && j > i;

      rawScores.push(Number(rawScore.toFixed(3)));
      scaledScores.push(Number(scaled.toFixed(3)));
      maskedFlags.push(masked);
    }

    const weights = stableSoftmax(scaledScores, maskedFlags);
    matrix.push(weights);

    const activeCount = maskedFlags.filter((m) => !m).length;
    let ent = 0;
    for (let j = 0; j < n; j += 1) {
      const p = weights[j];
      if (!maskedFlags[j] && p > 1e-12) {
        ent -= p * Math.log(p);
      }
    }
    const maxEnt = activeCount > 1 ? Math.log(activeCount) : 1;
    const normalizedEntropy = activeCount <= 1 ? 0 : Math.min(1, ent / maxEnt);
    sumNormEntropy += normalizedEntropy;

    let topKeyIdx = 0;
    for (let j = 1; j < n; j += 1) {
      if (weights[j] > weights[topKeyIdx]) topKeyIdx = j;
    }

    rows.push({
      queryIdx: i,
      queryToken: preset.tokens[i],
      keys: preset.tokens.map((kt, j) => ({
        keyIdx: j,
        keyToken: kt,
        rawScore: rawScores[j],
        scaledScore: scaledScores[j],
        masked: maskedFlags[j],
        weight: weights[j],
      })),
      topKeyIdx,
      topKeyToken: preset.tokens[topKeyIdx],
      topWeight: weights[topKeyIdx],
      normalizedEntropy: Number(normalizedEntropy.toFixed(3)),
    });
  }

  const focusQ = Math.max(
    0,
    Math.min(n - 1, options.focusQueryIdx ?? preset.defaultQueryIdx),
  );
  const focusRow = rows[focusQ];

  return {
    preset,
    head: options.head,
    useScaling: options.useScaling,
    causalMask: options.causalMask,
    dimSize: options.dimSize,
    rows,
    matrix,
    meanEntropy: Number((sumNormEntropy / Math.max(1, n)).toFixed(3)),
    verdictText: preset.verdictFn(focusQ, focusRow.topKeyToken),
  };
}

export function computeCustomSentenceAttention(
  rawInput: string,
  options: {
    head: AttentionHeadKind;
    useScaling: boolean;
    causalMask: boolean;
    dimSize: 4 | 16 | 64;
    focusQueryIdx?: number;
  },
): CustomSentenceAttentionReport {
  const tokens = rawInput
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length < 3 || tokens.length > 6) {
    return {
      valid: false,
      errorMessage: `请输入 3～6 个用空格分隔的词语（当前检测到 ${tokens.length} 个词）`,
      tokens,
      result: null,
      maskedFutureTokens: [],
    };
  }

  const focusQ = Math.max(0, Math.min(tokens.length - 1, options.focusQueryIdx ?? 0));
  const customPreset: AttentionSentencePreset = {
    id: "bank_river",
    label: "自造句子试验",
    sentence: tokens.join(" "),
    defaultQueryIdx: focusQ,
    tokens,
    semanticVecs: tokens.map((tok) => inferCustomSemanticVec(tok)),
    syntaxVecs: tokens.map((_, idx) => inferCustomSyntaxVec(idx, tokens.length)),
    meaningLabel: options.causalMask ? "单向因果遮罩（仅可见左侧上文）" : "双向全句自注意力",
    verdictFn: (qi, topTok) =>
      `自定义句中，词元「${tokens[qi]}」在${options.causalMask ? "因果遮罩" : "双向读取"}下最关注「${topTok}」。`,
  };

  const bidirectional = computeAttentionFromPreset(customPreset, {
    ...options,
    causalMask: false,
    focusQueryIdx: focusQ,
  });
  const causal = computeAttentionFromPreset(customPreset, {
    ...options,
    causalMask: true,
    focusQueryIdx: focusQ,
  });
  const result = options.causalMask ? causal : bidirectional;

  return {
    valid: true,
    tokens,
    result,
    bidirectionalTopToken: bidirectional.rows[focusQ].topKeyToken,
    bidirectionalTopWeight: bidirectional.rows[focusQ].topWeight,
    causalTopToken: causal.rows[focusQ].topKeyToken,
    causalTopWeight: causal.rows[focusQ].topWeight,
    maskedFutureTokens: tokens.slice(focusQ + 1),
  };
}

const RAW_SELF_ATTN_QUIZ: ClassroomQuizQuestion[] = [
  {
    id: "attn-q1",
    prompt: "在「苹果真甜很好吃」与「苹果发布新款智能手机」这两句话里，Transformer 的自注意力主要靠什么帮模型消歧？",
    options: [
      { key: "A", text: "永远查英汉纸质词典里排在第一个字母的唯一解释" },
      { key: "B", text: "让「苹果」计算自己与同句各词的相关权重并加权聚合语境信息" },
      { key: "C", text: "直接删除整句话里除了第一和最后一个以外的全部动词和形容词" },
      { key: "D", text: "每次先把两个汉字转换成二十乘二十的高斯噪声图再用 CNN 池化" },
    ],
    answer: "B",
    explanation: "自注意力机制用当前词的 Query 去匹配全句每个词的 Key；当「手机/发布」权重高时，「苹果」的上下文表征就自动倾向科技品牌。",
  },
  {
    id: "attn-q2",
    prompt: "在注意力公式 Attention(Q, K, V) = softmax(Q·Kᵀ / √d_k) · V 中，Q、K、V 三个向量的分工分别像去图书馆查阅资料时的什么角色？",
    options: [
      { key: "A", text: "Q 是手里要查的问题，K 是书脊标签用来匹配，V 是抽出来的书页内容" },
      { key: "B", text: "Q 代表图片像素宽度，K 代表学习率步长，V 代表隐藏神经元激活开关" },
      { key: "C", text: "Q 负责计算交叉熵，K 负责前向传播，V 负责直接保存网页本地缓存记录" },
      { key: "D", text: "Q、K、V 永远是完全一模一样的整数 ID 且绝对不能经过线性投影变换" },
    ],
    answer: "A",
    explanation: "Q(Query) 主动发起提问，与各个位置的 K(Key) 计算匹配得分并归一化为权重，最后按权重提取各位置的真正语义内容 V(Value)。",
  },
  {
    id: "attn-q3",
    prompt: "为什么在点积 Q·Kᵀ 之后非得再除以 √d_k（维度平方根），如果维度很大（如 d_k=64）却忘记除以 √d_k 会发生什么？",
    options: [
      { key: "A", text: "不除的话点积方差会变小到零，导致所有词语权重瞬间完全均等" },
      { key: "B", text: "除 √d_k 只是为了凑满六层全连接神经网络的总参数计算倍数" },
      { key: "C", text: "点积随维度放大，使 Softmax 极端锁死一词并梯度消失" },
      { key: "D", text: "不除以维度平方根会让句子里所有中文汉字倒序排列然后直接消失" },
    ],
    answer: "C",
    explanation: "高维向量点积的标准差按 √d_k 膨胀，直接输入 Softmax 会把最大值拉成接近 1.0 的「独热尖峰」，造成梯度接近于零，除以 √d_k 可稳住分布方差。",
  },
  {
    id: "attn-q4",
    prompt: "像 GPT 这类「逐字接龙写话」的自回归大模型，在注意力矩阵里开启「因果遮罩（Causal Mask）」的真正目的是什么？",
    options: [
      { key: "A", text: "上三角置 -∞ 遮住未来词，防模型训练作弊偷看" },
      { key: "B", text: "强迫模型只允许关注句子最后一个标点符号而不许看前面主语和动词" },
      { key: "C", text: "随机遮掉句中一半的常用动词当作正则化，让生成文本尽量保持幽默" },
      { key: "D", text: "把整张权重表矩阵全部清零后再让人工通过滑动条手调每一格数值" },
    ],
    answer: "A",
    explanation: "生成第 i 个词时只能依据第 0～i 个已知上文；因果遮罩把未来列（j > i）设成 -∞，经过 Softmax 变为 0 权重，彻底杜绝「偷看下文」。",
  },
  {
    id: "attn-q5",
    prompt: "多头注意力（Multi-Head Attention）让模型同时开出好几组独立的 Q/K/V 投影头，这相当于给阅读理解带来了什么能力？",
    options: [
      { key: "A", text: "让电脑一次性同时打开多张互不关联的游戏网页从而提高浏览器网速" },
      { key: "B", text: "不同注意力头可以并行各管一摊：有的盯语法搭配，有的找指代和语义背景" },
      { key: "C", text: "强制把句子按每三个字节合并成一个新单词，从而直接取代 BPE 分词步骤" },
      { key: "D", text: "多头注意力可以把大模型原本需要的几百亿训练参数全部删减成零个参数" },
    ],
    answer: "B",
    explanation: "正如 CNN 需要横边/竖边/轮廓多个通道，Transformer 用多头分别学习主谓一致、指代回溯、远距离修饰等不同子空间的语义关系。",
  },
];

export const SELF_ATTN_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_SELF_ATTN_QUIZ,
  ["B", "D", "C", "A", "B"],
);
