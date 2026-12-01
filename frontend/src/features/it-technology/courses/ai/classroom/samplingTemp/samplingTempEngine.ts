import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type SamplingPromptId = "campus_rain" | "math_exam" | "sci_story";

export type TokenCategory = "core" | "creative" | "tail";

export interface SamplingCandidateDef {
  token: string;
  logit: number;
  category: TokenCategory;
  note: string;
}

export interface SamplingPromptPreset {
  id: SamplingPromptId;
  label: string;
  shortLabel: string;
  promptText: string;
  scenarioHint: string;
  candidates: SamplingCandidateDef[];
}

export interface SamplingOptions {
  temperature: number;
  topK: number;
  topP: number;
}

export type SamplingCutReason = "kept" | "top_k" | "top_p" | "both";

export interface SamplingTokenResult {
  index: number;
  token: string;
  logit: number;
  scaledLogit: number;
  rawProb: number;
  cumProbBeforeCut: number;
  rank: number;
  kept: boolean;
  finalProb: number;
  cutReason: SamplingCutReason;
  category: TokenCategory;
  note: string;
}

export interface SamplingDistributionResult {
  prompt: SamplingPromptPreset;
  temperature: number;
  topK: number;
  topP: number;
  items: SamplingTokenResult[];
  normalizedEntropy: number;
  rawNormalizedEntropy: number;
  top1Prob: number;
  top1Token: string;
  effectiveVocabSize: number;
  tailKeptCount: number;
}

export interface SampledTokenPick {
  index: number;
  token: string;
  finalProb: number;
  category: TokenCategory;
  u: number;
}

export interface ContinuationStepResult {
  stepIndex: 1 | 2 | 3 | 4;
  contextBefore: string;
  chosen: SamplingTokenResult;
  topCandidates: SamplingTokenResult[];
  u: number;
  top1Prob: number;
  effectiveVocabSize: number;
}

export interface ContinuationResult {
  promptId: SamplingPromptId;
  promptText: string;
  seed: number;
  temperature: number;
  topK: number;
  topP: number;
  steps: ContinuationStepResult[];
  generatedTokens: string[];
  fullText: string;
  hasTailToken: boolean;
}

export const SAMPLING_PROMPTS: SamplingPromptPreset[] = [
  {
    id: "campus_rain",
    label: "校园雨天 · 放学门外",
    shortLabel: "校园雨天",
    promptText: "放学后，我推开教室门，外面突然...",
    scenarioHint: "开放式生活叙事：既要有画面感，又不能让荒诞长尾词乱入破坏常识。",
    candidates: [
      { token: "下起大雨", logit: 3.9, category: "core", note: "最贴合放学场景的高频合理词" },
      { token: "飘起细雨", logit: 3.3, category: "core", note: "柔和自然的常见环境描写" },
      { token: "刮起大风", logit: 2.8, category: "creative", note: "合理且富有天气转折感的扩展词" },
      { token: "放晴了", logit: 2.3, category: "creative", note: "带有温暖反转意境的创意表达" },
      { token: "飞过彩虹", logit: 1.7, category: "creative", note: "生动但不过分脱离现实的诗意词" },
      { token: "掉下青蛙", logit: 0.4, category: "tail", note: "离奇低概率长尾词，低温时近乎 0%" },
      { token: "变成火锅", logit: -0.4, category: "tail", note: "荒诞无厘头的噪音长尾词" },
      { token: "发出代码", logit: -1.2, category: "tail", note: "严重偏离生活常识的胡言词" },
    ],
  },
  {
    id: "math_exam",
    label: "数学客观 · 勾股斜边",
    shortLabel: "数学解题",
    promptText: "已知直角三角形两直角边为 3 和 4，斜边长是...",
    scenarioHint: "高确定性严谨解题：必须压低温度并收紧截断，死死锁定唯一正确答案「5」。",
    candidates: [
      { token: "5", logit: 4.6, category: "core", note: "勾股定理 √(3²+4²)=5 标准答案" },
      { token: "5.0", logit: 3.3, category: "core", note: "等价浮点写法，语义正确" },
      { token: "根号25", logit: 2.7, category: "creative", note: "尚未化简的中间等价表达" },
      { token: "大约5", logit: 1.9, category: "creative", note: "含糊口吻，不适合严谨证明" },
      { token: "7", logit: 1.3, category: "tail", note: "误把 3+4 直接相加的典型错解" },
      { token: "12", logit: 0.8, category: "tail", note: "误算 3×4 的干扰错误词" },
      { token: "西瓜", logit: -0.2, category: "tail", note: "彻底离题的高噪长尾胡言词" },
      { token: "宇宙飞船", logit: -0.9, category: "tail", note: "高温失控时才会混入的荒诞词" },
    ],
  },
  {
    id: "sci_story",
    label: "科幻作文 · 太空校园",
    shortLabel: "科幻故事",
    promptText: "2099 年的太空校园里，机器人班主任正在...",
    scenarioHint: "创意写作场景：保留 4~5 个灵动扩展词维持新意，同时截断底部荒诞噪音词。",
    candidates: [
      { token: "点名", logit: 3.9, category: "core", note: "稳健贴合班主任身份的常规动作" },
      { token: "分发", logit: 3.2, category: "core", note: "自然衔接分发星际实验器材" },
      { token: "调试", logit: 2.8, category: "creative", note: "极具未来科技感的灵动动词" },
      { token: "广播", logit: 2.3, category: "creative", note: "自然延展太空校园通知画面" },
      { token: "巡航", logit: 1.9, category: "creative", note: "富有太空走廊想象力的扩展词" },
      { token: "跳舞", logit: 0.5, category: "tail", note: "易让剧情跑偏的低概率长尾词" },
      { token: "炖汤", logit: -0.3, category: "tail", note: "打断科幻氛围的荒诞干扰词" },
      { token: "黑洞", logit: -1.1, category: "tail", note: "词性语法错位的噪音长尾词" },
    ],
  },
];

const FOLLOWUP_POOLS: Record<
  SamplingPromptId,
  [SamplingCandidateDef[], SamplingCandidateDef[], SamplingCandidateDef[]]
> = {
  campus_rain: [
    [
      { token: "，地面瞬间", logit: 3.8, category: "core", note: "顺畅衔接环境描写" },
      { token: "，屋檐滴下", logit: 3.2, category: "core", note: "细腻写实的细节承接" },
      { token: "，微风卷着", logit: 2.7, category: "creative", note: "富有动感的过渡词" },
      { token: "，远处的云", logit: 2.1, category: "creative", note: "拉开景别的创意连接" },
      { token: "，铃铛突然", logit: 0.6, category: "tail", note: "略微跳脱的长尾连接" },
      { token: "，桌子长出", logit: -0.5, category: "tail", note: "荒诞噪音连接" },
    ],
    [
      { token: "映出灯光", logit: 3.7, category: "core", note: "自然画面展开" },
      { token: "泛起水花", logit: 3.3, category: "core", note: "贴合雨后校园细节" },
      { token: "飘来花香", logit: 2.8, category: "creative", note: "舒缓灵动的感官延展" },
      { token: "闪过微光", logit: 2.2, category: "creative", note: "轻快明亮的修饰" },
      { token: "唱起歌剧", logit: 0.5, category: "tail", note: "偏离逻辑的低分长尾" },
      { token: "变成橡皮", logit: -0.6, category: "tail", note: "胡言乱语长尾词" },
    ],
    [
      { token: "。", logit: 3.9, category: "core", note: "标准句号稳妥收尾" },
      { token: "，同学们笑着撑开伞。", logit: 3.2, category: "core", note: "温暖收束校园故事" },
      { token: "，像一幅流动的画。", logit: 2.6, category: "creative", note: "诗意比喻收尾" },
      { token: "，大家相约去图书馆。", logit: 2.0, category: "creative", note: "生活感收束" },
      { token: "，飞向了水星冰箱。", logit: 0.3, category: "tail", note: "失控的荒诞结尾" },
      { token: "，于是全班变成云。", logit: -0.7, category: "tail", note: "完全胡说的结尾" },
    ],
  ],
  math_exam: [
    [
      { token: "，根据勾股定理", logit: 4.5, category: "core", note: "严谨列出定理依据" },
      { token: "，因为 3²+4²=25", logit: 3.4, category: "core", note: "直接展开平方验证" },
      { token: "，用尺子量大约", logit: 1.8, category: "creative", note: "不严谨的实验口吻" },
      { token: "，猜一下应该", logit: 0.9, category: "tail", note: "主观猜想干扰" },
      { token: "，顺便煮碗面", logit: -0.6, category: "tail", note: "无关噪音插入" },
    ],
    [
      { token: "可得 c = 5", logit: 4.6, category: "core", note: "明确给出解析结论" },
      { token: "开平方后为 5", logit: 3.3, category: "core", note: "补充开方运算过程" },
      { token: "大约等于 5.1", logit: 1.5, category: "creative", note: "引入近似误差" },
      { token: "所以等于 7", logit: 0.7, category: "tail", note: "错误加法结论" },
      { token: "于是变成月亮", logit: -0.8, category: "tail", note: "荒诞噪音输出" },
    ],
    [
      { token: "。", logit: 4.7, category: "core", note: "干脆收束证明" },
      { token: "（单位保持不变）。", logit: 3.1, category: "core", note: "补齐单位说明" },
      { token: "，大概吧！", logit: 1.1, category: "tail", note: "降低可信度的口语" },
      { token: "，今天吃饺子！", logit: -0.9, category: "tail", note: "严重跑题长尾" },
    ],
  ],
  sci_story: [
    [
      { token: "走廊里", logit: 3.8, category: "core", note: "稳定锁定空间方位" },
      { token: "全息讲台前", logit: 3.3, category: "creative", note: "凸显太空校园科技设定" },
      { token: "失重穹顶下", logit: 2.8, category: "creative", note: "极具画面感的科幻环境" },
      { token: "星舰甲板上", logit: 2.2, category: "creative", note: "拓展故事舞台" },
      { token: "火锅汤底里", logit: 0.4, category: "tail", note: "破坏科幻感的噪音词" },
      { token: "粉笔盒内部", logit: -0.7, category: "tail", note: "尺度荒诞的长尾词" },
    ],
    [
      { token: "核对航线作业", logit: 3.6, category: "core", note: "契合教学剧情" },
      { token: "校准重力鞋垫", logit: 3.2, category: "creative", note: "幽默又合理的科幻细节" },
      { token: "投影银河星图", logit: 2.8, category: "creative", note: "富有探索感的课堂动作" },
      { token: "整理量子笔记", logit: 2.3, category: "creative", note: "贴合高中学习语境" },
      { token: "背诵火星菜谱", logit: 0.5, category: "tail", note: "跑偏的杂音词" },
      { token: "吞下三块磁铁", logit: -0.6, category: "tail", note: "荒诞无序词" },
    ],
    [
      { token: "，迎接新一轮星际早读。", logit: 3.7, category: "core", note: "工整收尾科幻校园场景" },
      { token: "，窗外刚好掠过一颗彗星。", logit: 3.2, category: "creative", note: "极富浪漫画面感的收束" },
      { token: "，提醒大家系好磁力书包。", logit: 2.7, category: "creative", note: "灵动有趣的校园提示" },
      { token: "，忽然变成了一只电子鹅。", logit: 0.2, category: "tail", note: "胡言乱语失控结尾" },
      { token: "，随后全校开始原地冒泡。", logit: -0.7, category: "tail", note: "荒诞断裂结尾" },
    ],
  ],
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function stableSoftmax(scaledLogits: number[]): number[] {
  if (scaledLogits.length === 0) return [];
  const maxVal = Math.max(...scaledLogits);
  const exps = scaledLogits.map((v) => Math.exp(Math.max(-30, Math.min(30, v - maxVal))));
  const total = exps.reduce((acc, x) => acc + x, 0) || 1;
  return exps.map((e) => e / total);
}

function computeNormalizedEntropy(probs: number[]): number {
  const n = probs.length;
  if (n <= 1) return 0;
  let entropy = 0;
  for (const p of probs) {
    if (p > 1e-12) {
      entropy -= p * Math.log(p);
    }
  }
  const maxEntropy = Math.log(n);
  if (maxEntropy <= 0) return 0;
  return Number(clamp(entropy / maxEntropy, 0, 1).toFixed(4));
}

export function evaluateCandidatesWithSampling(
  candidates: SamplingCandidateDef[],
  options: SamplingOptions,
): {
  items: SamplingTokenResult[];
  normalizedEntropy: number;
  rawNormalizedEntropy: number;
  top1Prob: number;
  top1Token: string;
  effectiveVocabSize: number;
  tailKeptCount: number;
} {
  const safeTemp = clamp(Number(options.temperature.toFixed(2)), 0.05, 3.0);
  const safeTopK = clamp(Math.round(options.topK), 1, Math.max(1, candidates.length));
  const safeTopP = clamp(Number(options.topP.toFixed(2)), 0.1, 1.0);

  const scaledLogits = candidates.map((c) => c.logit / safeTemp);
  const rawProbs = stableSoftmax(scaledLogits);

  const sortedIndices = candidates
    .map((_, idx) => idx)
    .sort((a, b) => rawProbs[b] - rawProbs[a] || candidates[b].logit - candidates[a].logit || a - b);

  const rankByIndex = new Array<number>(candidates.length).fill(0);
  const cumBeforeByIndex = new Array<number>(candidates.length).fill(0);
  const inTopKByIndex = new Array<boolean>(candidates.length).fill(false);
  const inTopPByIndex = new Array<boolean>(candidates.length).fill(false);

  let cumSum = 0;
  const disableTopP = safeTopP >= 0.9999;

  for (let rank = 0; rank < sortedIndices.length; rank += 1) {
    const idx = sortedIndices[rank];
    rankByIndex[idx] = rank;
    cumBeforeByIndex[idx] = cumSum;
    inTopKByIndex[idx] = rank < safeTopK;
    inTopPByIndex[idx] = disableTopP || rank === 0 || cumSum < safeTopP - 1e-9;
    cumSum += rawProbs[idx];
  }

  let keptSum = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    if (inTopKByIndex[i] && inTopPByIndex[i]) {
      keptSum += rawProbs[i];
    }
  }
  const denom = keptSum > 0 ? keptSum : 1;

  const items: SamplingTokenResult[] = candidates.map((cand, idx) => {
    const inK = inTopKByIndex[idx];
    const inP = inTopPByIndex[idx];
    const kept = inK && inP;
    const cutReason: SamplingCutReason = kept
      ? "kept"
      : !inK && !inP
        ? "both"
        : !inK
          ? "top_k"
          : "top_p";
    const finalProb = kept ? rawProbs[idx] / denom : 0;

    return {
      index: idx,
      token: cand.token,
      logit: cand.logit,
      scaledLogit: Number(scaledLogits[idx].toFixed(3)),
      rawProb: rawProbs[idx],
      cumProbBeforeCut: cumBeforeByIndex[idx],
      rank: rankByIndex[idx],
      kept,
      finalProb,
      cutReason,
      category: cand.category,
      note: cand.note,
    };
  });

  const finalProbs = items.map((it) => it.finalProb);
  const rawNormalizedEntropy = computeNormalizedEntropy(rawProbs);
  const normalizedEntropy = computeNormalizedEntropy(finalProbs);

  let top1Idx = 0;
  for (let i = 1; i < items.length; i += 1) {
    if (items[i].finalProb > items[top1Idx].finalProb) {
      top1Idx = i;
    }
  }

  const effectiveVocabSize = items.filter((it) => it.kept).length;
  const tailKeptCount = items.filter((it) => it.kept && it.category === "tail").length;

  return {
    items,
    normalizedEntropy,
    rawNormalizedEntropy,
    top1Prob: items[top1Idx]?.finalProb ?? 0,
    top1Token: items[top1Idx]?.token ?? "",
    effectiveVocabSize,
    tailKeptCount,
  };
}

export function getSamplingPrompt(promptId: SamplingPromptId): SamplingPromptPreset {
  return SAMPLING_PROMPTS.find((p) => p.id === promptId) ?? SAMPLING_PROMPTS[0];
}

export function computeSamplingDistribution(
  promptId: SamplingPromptId,
  options: SamplingOptions,
): SamplingDistributionResult {
  const prompt = getSamplingPrompt(promptId);
  const safeTemp = clamp(Number(options.temperature.toFixed(2)), 0.05, 3.0);
  const safeTopK = clamp(Math.round(options.topK), 1, prompt.candidates.length);
  const safeTopP = clamp(Number(options.topP.toFixed(2)), 0.1, 1.0);
  const evaluated = evaluateCandidatesWithSampling(prompt.candidates, {
    temperature: safeTemp,
    topK: safeTopK,
    topP: safeTopP,
  });

  return {
    prompt,
    temperature: safeTemp,
    topK: safeTopK,
    topP: safeTopP,
    ...evaluated,
  };
}

/** 确定性伪随机数（Mulberry32 变体），保证同输入 + 同 seed 可复现 */
export function deterministicUnitRandom(seed: number): number {
  let t = (Math.floor(seed) + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function sampleNextToken(
  items: SamplingTokenResult[],
  seed: number,
): SampledTokenPick {
  const keptItems = items
    .filter((it) => it.kept && it.finalProb > 0)
    .sort((a, b) => a.rank - b.rank);
  const pool = keptItems.length > 0 ? keptItems : items.slice(0, 1);
  const u = deterministicUnitRandom(seed);

  let cumulative = 0;
  let picked = pool[pool.length - 1];
  for (const cand of pool) {
    cumulative += cand.finalProb;
    if (u <= cumulative) {
      picked = cand;
      break;
    }
  }

  return {
    index: picked.index,
    token: picked.token,
    finalProb: picked.finalProb,
    category: picked.category,
    u: Number(u.toFixed(4)),
  };
}

export function generateContinuation(
  promptId: SamplingPromptId,
  options: SamplingOptions,
  seed = 42,
): ContinuationResult {
  const prompt = getSamplingPrompt(promptId);
  const step1Dist = computeSamplingDistribution(promptId, options);
  const followPools = FOLLOWUP_POOLS[promptId];

  const allPools: SamplingCandidateDef[][] = [
    prompt.candidates,
    followPools[0],
    followPools[1],
    followPools[2],
  ];

  const steps: ContinuationStepResult[] = [];
  const generatedTokens: string[] = [];
  let runningText = prompt.promptText.replace(/\.\.\.$/, "");

  for (let s = 0; s < 4; s += 1) {
    const evalRes =
      s === 0
        ? {
            items: step1Dist.items,
            top1Prob: step1Dist.top1Prob,
            effectiveVocabSize: step1Dist.effectiveVocabSize,
          }
        : evaluateCandidatesWithSampling(allPools[s], options);

    const pick = sampleNextToken(evalRes.items, seed * 97 + (s + 1) * 31 + promptId.length * 7);
    const chosenItem =
      evalRes.items.find((it) => it.index === pick.index) ?? evalRes.items[0];
    const sortedTop = [...evalRes.items].sort((a, b) => a.rank - b.rank).slice(0, 3);

    steps.push({
      stepIndex: (s + 1) as 1 | 2 | 3 | 4,
      contextBefore: runningText,
      chosen: chosenItem,
      topCandidates: sortedTop,
      u: pick.u,
      top1Prob: evalRes.top1Prob,
      effectiveVocabSize: evalRes.effectiveVocabSize,
    });

    generatedTokens.push(chosenItem.token);
    runningText += chosenItem.token;
  }

  return {
    promptId,
    promptText: prompt.promptText,
    seed,
    temperature: step1Dist.temperature,
    topK: step1Dist.topK,
    topP: step1Dist.topP,
    steps,
    generatedTokens,
    fullText: runningText,
    hasTailToken: steps.some((st) => st.chosen.category === "tail"),
  };
}

export interface TempSweepPoint {
  temperature: number;
  normalizedEntropy: number;
  top1Prob: number;
}

export function buildTempEntropySweep(
  promptId: SamplingPromptId,
  topK: number,
  topP: number,
): TempSweepPoint[] {
  const points: TempSweepPoint[] = [];
  for (let i = 1; i <= 25; i += 1) {
    const t = Number((i * 0.1).toFixed(1));
    const res = computeSamplingDistribution(promptId, {
      temperature: t,
      topK,
      topP,
    });
    points.push({
      temperature: t,
      normalizedEntropy: res.normalizedEntropy,
      top1Prob: res.top1Prob,
    });
  }
  return points;
}

const RAW_SAMPLING_QUIZ: ClassroomQuizQuestion[] = [
  {
    id: "samp-q1",
    prompt: "为什么在默认采样模式下，向大模型提完全相同的问题，多次回答却往往不完全一样？",
    options: [
      { key: "A", text: "模型按下一词概率分布抽签选词；低温放大差距，高温放行冷门词" },
      { key: "B", text: "大模型每次回复都会先连网随机下载一篇全新短文再直接复制粘贴" },
      { key: "C", text: "网络内部按字母表顺序轮流输出固定词元，所以每回开头恰好不同" },
      { key: "D", text: "大模型会把全部历史对话随机删除一半词语后再重新拼成新句子" },
    ],
    answer: "A",
    explanation:
      "大模型每步只算出词表中各候选词的 logits 与概率分布，再按 Temperature 缩放并抽签选词，而不是死记硬背单一标准答案。",
  },
  {
    id: "samp-q2",
    prompt: "在控温公式 softmax(z / T) 中，把温度 T 从 1.0 调高到 2.2 时，候选词的概率分布会发生什么改变？",
    options: [
      { key: "A", text: "高低词之间的概率差距被明显拉平，冷门词的概率大幅上升" },
      { key: "B", text: "最高分词的概率迅速逼近百分之百，其余全部候选词直接归零" },
      { key: "C", text: "所有候选词得分都会乘上两倍半，让模型只敢挑最保守的词" },
      { key: "D", text: "分布熵会立刻跌到零点，不管抽签多少次都只能吐出相同词语" },
    ],
    answer: "A",
    explanation:
      "除以更大的 T 会压缩高低分差，经过指数运算后，头部高分词被削峰，尾部低分词概率上升，分布变得平缓、输出更发散甚至胡说。",
  },
  {
    id: "samp-q3",
    prompt: "在候选词截断策略中，Top-K（固定名额）与 Top-P（核采样）的核心区别是什么？",
    options: [
      { key: "A", text: "Top-K 固定留前 K 个词，Top-P 按累计概率动态决定保留个数" },
      { key: "B", text: "Top-K 专门用来过滤句末标点，而 Top-P 负责把中文翻译成英文" },
      { key: "C", text: "Top-K 会在运行时自动改写网络权重，Top-P 则只修改句子语序" },
      { key: "D", text: "Top-K 永远只允许保留第一名词语，而 Top-P 必定保留全部词表" },
    ],
    answer: "A",
    explanation:
      "Top-K 每步死板地截取排名前 K 的词；Top-P（Nucleus Sampling）则按概率从高到低累加，一旦达到阈值 P 就截断长尾。",
  },
  {
    id: "samp-q4",
    prompt: "为什么在「自动批改数学题 / 编写程序代码」等高确定性场景，工程上通常设低温度与小 Top-P？",
    options: [
      { key: "A", text: "需要高概率锁定严谨推理步骤，防止冷门词打断逻辑链" },
      { key: "B", text: "低温能够自动修正训练语料库里早已存在的数学公式错误" },
      { key: "C", text: "较小 Top-P 会迫使大模型跳过中间推导并插入更多比喻" },
      { key: "D", text: "程序语法禁止编译器识别超过三个不同类别的英文单词" },
    ],
    answer: "A",
    explanation:
      "数学求解和代码生成只有极少数词符合语法与逻辑，压低 T（如 0.1–0.3）并收紧截断可以避免小概率错误词把整段推导带偏。",
  },
  {
    id: "samp-q5",
    prompt: "若模型某一步极度确定（第 1 名概率达 92%），此时分别设 Top-K=5 与 Top-P=0.85 会出现什么现象？",
    options: [
      { key: "A", text: "Top-K 仍多留 4 个词，而 Top-P 只留第 1 个词就够了" },
      { key: "B", text: "Top-K 会因为概率过大报错退出，而 Top-P 把概率平分给五个候选词" },
      { key: "C", text: "两者都会强行压低第一名概率，并把名额全让给荒诞长尾的胡言词" },
      { key: "D", text: "两者在这个场景表现完全一致，最终都会固定保留五个候选词元" },
    ],
    answer: "A",
    explanation:
      "第 1 名 92% 已经超过 Top-P=0.85 的核阈值，Top-P 会果断只留这 1 个词实现自适应收窄；而固定 Top-K=5 依然会硬放进 4 个极低概率多余词。",
  },
];

export const SAMPLING_TEMP_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_SAMPLING_QUIZ,
  ["C", "A", "D", "B", "C"],
);
