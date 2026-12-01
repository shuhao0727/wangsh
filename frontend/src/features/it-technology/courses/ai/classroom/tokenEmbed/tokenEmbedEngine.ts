import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export interface TokenPiece {
  text: string;
  tokenId: number;
  charLen: number;
}

export interface BpeMergeStep {
  stepIdx: number;
  pairText: string;
  mergedToken: string;
  tokenCountAfter: number;
}

export interface BpeRunResult {
  inputText: string;
  initialChars: number;
  maxMerges: number;
  tokens: TokenPiece[];
  history: BpeMergeStep[];
  compressionRatio: number;
}

export type WordClusterId = "royalty" | "geo" | "fruit" | "tech";

export interface WordEmbedEntry {
  word: string;
  cluster: WordClusterId;
  vec: number[]; // 6D semantic space
  mapX: number; // 0..100 for clean non-overlapping 2D chart
  mapY: number;
}

export interface AnalogyResult {
  formulaText: string;
  targetVec: number[];
  topMatches: { entry: WordEmbedEntry; similarity: number }[];
  bestWord: string;
}

export const TOKEN_PRESETS = [
  { id: "strawberry", label: "strawberry（数 r 陷阱）", text: "strawberry" },
  { id: "unhappiness", label: "unhappiness（前缀+词根+后缀）", text: "unhappiness" },
  { id: "zh_ai", label: "深度学习与大模型", text: "深度学习与大模型" },
  { id: "mixed", label: "ChatGPT 2025", text: "ChatGPT 2025" },
] as const;

// 频次优先排序的高频合并规则，覆盖教学经典词与常用中文词素
const CURATED_MERGE_RULES: [string, string][] = [
  ["s", "t"],
  ["st", "r"],
  ["a", "w"],
  ["e", "r"],
  ["r", "y"],
  ["er", "ry"],
  ["b", "erry"],
  ["u", "n"],
  ["C", "h"],
  ["Ch", "a"],
  ["Cha", "t"],
  ["h", "a"],
  ["ha", "p"],
  ["hap", "p"],
  ["n", "e"],
  ["ne", "s"],
  ["nes", "s"],
  ["i", "ness"],
  ["i", "n"],
  ["e", "s"],
  ["es", "s"],
  ["in", "ess"],
  ["G", "P"],
  ["GP", "T"],
  ["2", "0"],
  ["20", "2"],
  ["202", "5"],
  ["深", "度"],
  ["学", "习"],
  ["模", "型"],
  ["大", "模型"],
  ["人", "工"],
  ["智", "能"],
  ["改", "变"],
  ["世", "界"],
];

function computeTokenId(text: string): number {
  const known: Record<string, number> = {
    str: 1923,
    aw: 678,
    berry: 11412,
    un: 403,
    happ: 31802,
    iness: 2188,
    Chat: 16047,
    GPT: 28981,
    深度学习: 54120,
    大模型: 72104,
  };
  if (known[text] !== undefined) return known[text];
  let h = 131;
  for (let i = 0; i < text.length; i += 1) {
    h = (h * 137 + text.charCodeAt(i)) % 98000;
  }
  return 1000 + h;
}

export function runMiniBpe(text: string, maxMerges: number): BpeRunResult {
  const safeText = text.trim().length > 0 ? text : "strawberry";
  const chars = Array.from(safeText);
  let seq = [...chars];
  const history: BpeMergeStep[] = [];
  let mergesUsed = 0;
  const limit = Math.max(0, Math.min(40, Math.round(maxMerges)));

  const mergeInSeq = (a: string, b: string) => {
    const out: string[] = [];
    let mergedAny = false;
    for (let i = 0; i < seq.length; i += 1) {
      if (i < seq.length - 1 && seq[i] === a && seq[i + 1] === b) {
        out.push(a + b);
        i += 1;
        mergedAny = true;
      } else {
        out.push(seq[i]);
      }
    }
    seq = out;
    return mergedAny;
  };

  for (const [a, b] of CURATED_MERGE_RULES) {
    if (mergesUsed >= limit) break;
    if (mergeInSeq(a, b)) {
      mergesUsed += 1;
      history.push({
        stepIdx: mergesUsed,
        pairText: `${a} + ${b}`,
        mergedToken: a + b,
        tokenCountAfter: seq.length,
      });
    }
  }

  // 自定义生僻输入若仍有高频相邻字节对，可继续基于统计计数合并
  while (mergesUsed < limit && seq.length > 2) {
    const pairCounts = new Map<string, { a: string; b: string; count: number }>();
    for (let i = 0; i < seq.length - 1; i += 1) {
      if (seq[i] === " " || seq[i + 1] === " ") continue;
      const key = `${seq[i]}\u0000${seq[i + 1]}`;
      const existing = pairCounts.get(key);
      if (existing) existing.count += 1;
      else pairCounts.set(key, { a: seq[i], b: seq[i + 1], count: 1 });
    }
    let best: { a: string; b: string; count: number } | null = null;
    for (const item of pairCounts.values()) {
      if (!best || item.count > best.count) best = item;
    }
    if (!best || best.count < 2) break;
    mergeInSeq(best.a, best.b);
    mergesUsed += 1;
    history.push({
      stepIdx: mergesUsed,
      pairText: `${best.a} + ${best.b}`,
      mergedToken: best.a + best.b,
      tokenCountAfter: seq.length,
    });
  }

  const tokens: TokenPiece[] = seq.map((tok) => ({
    text: tok,
    tokenId: computeTokenId(tok),
    charLen: Array.from(tok).length,
  }));

  return {
    inputText: safeText,
    initialChars: chars.length,
    maxMerges: limit,
    tokens,
    history,
    compressionRatio: Number((chars.length / Math.max(1, tokens.length)).toFixed(2)),
  };
}

// 6D 词向量正交簇基：[人类/王室簇基, 地理/国家簇基, 水果饮食簇基, 科技AI簇基, 级别/国别轴, 性别/首都偏移轴]
export const WORD_EMBEDDINGS: WordEmbedEntry[] = [
  // 王室与性别（正交人类基 + 等级 + 性别对称偏移，确保同簇高相似且平行四边形精确成立）
  { word: "国王", cluster: "royalty", vec: [1.4, 0.0, 0.0, 0.0, 0.45, -0.35], mapX: 16, mapY: 18 },
  { word: "女王", cluster: "royalty", vec: [1.4, 0.0, 0.0, 0.0, 0.45, 0.35], mapX: 34, mapY: 18 },
  { word: "男人", cluster: "royalty", vec: [1.4, 0.0, 0.0, 0.0, -0.45, -0.35], mapX: 16, mapY: 42 },
  { word: "女人", cluster: "royalty", vec: [1.4, 0.0, 0.0, 0.0, -0.45, 0.35], mapX: 34, mapY: 42 },
  { word: "王子", cluster: "royalty", vec: [1.4, 0.0, 0.0, 0.0, 0.05, -0.35], mapX: 22, mapY: 30 },
  { word: "公主", cluster: "royalty", vec: [1.4, 0.0, 0.0, 0.0, 0.05, 0.35], mapX: 40, mapY: 30 },

  // 国家与首都（正交地理基 + 地域国别轴 + 首都偏移轴）
  { word: "中国", cluster: "geo", vec: [0.0, 1.4, 0.0, 0.0, 0.6, -0.2], mapX: 58, mapY: 35 },
  { word: "北京", cluster: "geo", vec: [0.0, 1.4, 0.0, 0.0, 0.6, 0.2], mapX: 58, mapY: 21 },
  { word: "日本", cluster: "geo", vec: [0.0, 1.4, 0.0, 0.0, 0.05, -0.2], mapX: 74, mapY: 35 },
  { word: "东京", cluster: "geo", vec: [0.0, 1.4, 0.0, 0.0, 0.05, 0.2], mapX: 74, mapY: 21 },
  { word: "法国", cluster: "geo", vec: [0.0, 1.4, 0.0, 0.0, -0.6, -0.2], mapX: 90, mapY: 35 },
  { word: "巴黎", cluster: "geo", vec: [0.0, 1.4, 0.0, 0.0, -0.6, 0.2], mapX: 90, mapY: 21 },

  // 水果与饮食簇（正交水果基）
  { word: "苹果", cluster: "fruit", vec: [0.0, 0.0, 1.4, 0.0, -0.2, 0.0], mapX: 14, mapY: 78 },
  { word: "草莓", cluster: "fruit", vec: [0.0, 0.0, 1.4, 0.0, 0.0, 0.1], mapX: 24, mapY: 88 },
  { word: "香蕉", cluster: "fruit", vec: [0.0, 0.0, 1.4, 0.0, 0.12, 0.08], mapX: 30, mapY: 76 },

  // 科技与 AI 簇（正交科技基）
  { word: "词向量", cluster: "tech", vec: [0.0, 0.0, 0.0, 1.4, -0.08, 0.1], mapX: 66, mapY: 78 },
  { word: "神经网络", cluster: "tech", vec: [0.0, 0.0, 0.0, 1.4, 0.0, 0.0], mapX: 74, mapY: 88 },
  { word: "算法", cluster: "tech", vec: [0.0, 0.0, 0.0, 1.4, 0.15, -0.1], mapX: 82, mapY: 76 },
];

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom <= 1e-8 ? 0 : dot / denom;
}

export function findNearestWords(
  targetWord: string,
  topK = 3,
): { entry: WordEmbedEntry; similarity: number }[] {
  const anchor = WORD_EMBEDDINGS.find((w) => w.word === targetWord);
  if (!anchor) return [];
  return WORD_EMBEDDINGS.filter((w) => w.word !== targetWord)
    .map((entry) => ({
      entry,
      similarity: cosineSimilarity(anchor.vec, entry.vec),
    }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);
}

export function solveWordAnalogy(
  baseWord: string,
  minusWord: string,
  plusWord: string,
): AnalogyResult {
  const eBase = WORD_EMBEDDINGS.find((w) => w.word === baseWord) ?? WORD_EMBEDDINGS[0];
  const eMinus = WORD_EMBEDDINGS.find((w) => w.word === minusWord) ?? WORD_EMBEDDINGS[2];
  const ePlus = WORD_EMBEDDINGS.find((w) => w.word === plusWord) ?? WORD_EMBEDDINGS[3];

  const targetVec = eBase.vec.map((v, idx) => v - eMinus.vec[idx] + ePlus.vec[idx]);
  const blocked = new Set([eBase.word, eMinus.word, ePlus.word]);

  const ranked = WORD_EMBEDDINGS.filter((w) => !blocked.has(w.word))
    .map((entry) => ({
      entry,
      similarity: cosineSimilarity(targetVec, entry.vec),
    }))
    .sort((a, b) => b.similarity - a.similarity);

  return {
    formulaText: `${eBase.word} − ${eMinus.word} + ${ePlus.word} ≈ ${ranked[0]?.entry.word ?? "?"}`,
    targetVec,
    topMatches: ranked.slice(0, 4),
    bestWord: ranked[0]?.entry.word ?? "",
  };
}

export function buildTokenEmbedSandboxScript(
  tokens: { text: string; tokenId: number; charLen: number }[],
  embedObj: Record<string, number[]>,
  userCode: string,
): string {
  return [
    "import json",
    `CUR_TOKENS = json.loads(${JSON.stringify(JSON.stringify(tokens))})`,
    `EMBED_DICT = json.loads(${JSON.stringify(JSON.stringify(embedObj))})`,
    userCode,
  ].join("\n");
}

const RAW_TOKEN_EMBED_QUIZ: ClassroomQuizQuestion[] = [
  {
    id: "tok-q1",
    prompt: "人类能脱口而出「strawberry」里共有 3 个字母 r，为什么很多大模型反而容易数错成 2 个？",
    options: [
      { key: "A", text: "因为大模型从来不会做整数加法，只懂英文诗歌押韵统计" },
      { key: "B", text: "模型看到 str/aw/berry 编号，看不清拆散字母" },
      { key: "C", text: "因为互联网语料库故意把所有英文草莓单词的第三个字母删掉了" },
      { key: "D", text: "因为只要遇到水果名词，词向量算法就会统一把它们压成全零数字" },
    ],
    answer: "B",
    explanation: "大语言模型输入层看到的是切分后的整数 Token ID（如 str/aw/berry 三个编号），模型并不像人类那样按单个字符逐个扫过去。",
  },
  {
    id: "tok-q2",
    prompt: "字节对编码（BPE）子词分词算法是怎么决定先把哪两个片段合并成同一个常用 Token 的？",
    options: [
      { key: "A", text: "在训练语料里反复统计当前出现频率最高的一对相邻符号并优先合并" },
      { key: "B", text: "永远按字典里英文字母从 A 到 Z 的先后排列顺序强制两两平均合并" },
      { key: "C", text: "人工手挑最难拼的医学词根，其余全丢弃" },
      { key: "D", text: "每次合并都先把文本转换成长宽一致的十二乘十二网格图片再跑最大池化" },
    ],
    answer: "A",
    explanation: "BPE 从单个字符（或字节）出发，迭代寻找当前全语料中同时相邻出现最频繁的一对片段融合成新子词，兼顾词表大小与生僻词切分。",
  },
  {
    id: "tok-q3",
    prompt: "相比传统的「独热编码（One-Hot）」，现代大模型给每个 Token 配一串高维连续实数的「词向量（Embedding）」最大好处是什么？",
    options: [
      { key: "A", text: "独热编码完全占用了显卡算力，而词向量连浮点乘除法都不再需要执行" },
      { key: "B", text: "语义相似词在空间相近，还能做「国王-男人+女人」算术" },
      { key: "C", text: "独热编码只支持显示汉字，词向量只处理英文" },
      { key: "D", text: "词向量保证了任何一句话经过编码之后总长度一定会缩减成只剩一个数字" },
    ],
    answer: "B",
    explanation: "One-Hot 中任意两个不同词向量内积永远为 0（正交无距离概念）；稠密词向量把词汇语义、词性和关系映射成了连续几何方位。",
  },
  {
    id: "tok-q4",
    prompt: "在余弦相似度评估中，如果「苹果」与「草莓」的词向量夹角接近 0°，「苹果」与「神经网络」接近 90°（方向几乎垂直），两组余弦相似度分别接近多少？",
    options: [
      { key: "A", text: "两者都接近 -1.0，因为不同名字的物体向量方向一定完全相反" },
      { key: "B", text: "苹果与神经网络接近 +1.0，而苹果与草莓接近 0.0" },
      { key: "C", text: "苹果与草莓接近 +1.0（语义高度相关），与神经网络接近 0.0" },
      { key: "D", text: "两组余弦相似度都会超出 [-1, +1] 变成几万倍以上的无穷大" },
    ],
    answer: "C",
    explanation: "cos(0°) = 1 代表两向量在语义空间里朝同一方向；cos(90°) = 0 代表互不相关；夹角越小代表语义关系越紧。",
  },
  {
    id: "tok-q5",
    prompt: "为什么现代大模型词表通常控制在几万到十几万个子词 Token（而不是直接收集全世界所有几百万完整词或只用 26 个单字母）？",
    options: [
      { key: "A", text: "纯字母序过长耗时贵；全收整词词表膨胀且难认生词" },
      { key: "B", text: "因为电脑系统文本文件最多存三十二个英文词" },
      { key: "C", text: "词表刚好凑满十万个才能让文生图扩散模型彻底消除所有高斯随机噪点" },
      { key: "D", text: "所有人类自然语言加起来一共正好只有五万个词语，多一个都不存在" },
    ],
    answer: "A",
    explanation: "子词分词（BPE）站在「纯字符（序列过长、难学完整词义）」与「纯整词（词表爆炸、生僻词成 UNK）」之间的黄金平衡点。",
  },
];

export const TOKEN_EMBED_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_TOKEN_EMBED_QUIZ,
  ["B", "A", "D", "C", "A"].map((k) => {
    const shift: Record<string, string> = { B: "C", A: "A", D: "D", C: "B" };
    return shift[k] ?? "D";
  }),
);
