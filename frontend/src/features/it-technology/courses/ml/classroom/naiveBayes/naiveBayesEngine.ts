import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type SmsLabel = "spam" | "ham";

export interface SmsSample {
  id: string;
  text: string;
  label: SmsLabel;
  split: "train" | "test";
  note?: string;
}

export interface TokenBreakdown {
  token: string;
  spamCount: number;
  hamCount: number;
  pGivenSpam: number;
  pGivenHam: number;
  logOdds: number;
  unseenInSpam: boolean;
  unseenInHam: boolean;
}

export interface SmsScoreResult {
  tokens: string[];
  spamProb: number;
  hamProb: number;
  predicted: SmsLabel;
  zeroProbCollapse: boolean;
  unseenTokens: string[];
  breakdown: TokenBreakdown[];
}

export interface CorpusEvalResult {
  accuracy: number;
  precision: number;
  recall: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  details: { sample: SmsSample; result: SmsScoreResult }[];
}

export interface NbLabLog {
  id: string;
  summary: string;
  alpha: number;
  threshold: number;
  accuracy: number;
  recall: number;
}

export interface BayesianStepPoint {
  stepIndex: number;
  token: string;
  pGivenSpam: number;
  pGivenHam: number;
  logOdds: number;
  cumulativeSpamProb: number;
  cumulativeRawSpamProd: number;
  cumulativeRawHamProd: number;
  zeroCollapsed: boolean;
}

export interface BayesianStepTrace {
  priorSpamPct: number;
  steps: BayesianStepPoint[];
  finalRawSpamProd: number;
  finalRawHamProd: number;
  finalLogDiff: number;
}

export interface LexiconWordStat {
  word: string;
  spamCount: number;
  hamCount: number;
  pGivenSpam: number;
  pGivenHam: number;
  logOdds: number;
}

export interface AlphaSweepPoint {
  alpha: number;
  spamProb: number;
  predicted: SmsLabel;
  zeroProbCollapse: boolean;
}

const KNOWN_LEXICON = [
  "免费领取",
  "点击链接",
  "立刻转账",
  "高额返利",
  "兼职刷单",
  "验证码",
  "安全账户",
  "蓝牙耳机",
  "校园卡",
  "班主任",
  "教务处",
  "奖学金",
  "作业",
  "期中考试",
  "家长会",
  "实验室",
  "运动会",
  "中奖",
  "转账",
  "链接",
  "免费",
  "领取",
  "退款",
  "返利",
  "刷单",
  "密码",
  "冻结",
  "紧急",
  "恭喜",
  "通知",
  "上课",
  "明天",
  "下午",
  "食堂",
  "图书馆",
  "社团",
  "报名",
  "补交",
  "学杂费",
  "扫码",
  "加微信",
  "不要",
  "千万别",
  "切勿",
  "严防",
  "谨防",
];

/**
 * 面向高中反诈短信场景的轻量确定性分词器：优先按空格切分，再对连续中文做词典最长匹配
 */
export function tokenizeSms(text: string): string[] {
  const cleaned = text
    .replace(/[，。！？、：；,.!?;:（）()【】[\]"'“”‘’]/g, " ")
    .trim();
  if (!cleaned) return [];

  const tokens: string[] = [];
  const rawChunks = cleaned.split(/\s+/).filter(Boolean);
  const sortedLex = [...KNOWN_LEXICON].sort((a, b) => b.length - a.length);

  for (const chunk of rawChunks) {
    if (/^[a-zA-Z0-9_-]+$/.test(chunk)) {
      tokens.push(chunk.toLowerCase());
      continue;
    }
    let idx = 0;
    while (idx < chunk.length) {
      let matched = "";
      for (const word of sortedLex) {
        if (chunk.startsWith(word, idx)) {
          matched = word;
          break;
        }
      }
      if (matched) {
        tokens.push(matched);
        idx += matched.length;
      } else {
        const rest = chunk.slice(idx, Math.min(chunk.length, idx + 2));
        if (rest.trim()) tokens.push(rest);
        idx += rest.length || 1;
      }
    }
  }
  return tokens;
}

export const DEFAULT_SMS_CORPUS: SmsSample[] = [
  // Train - Spam
  { id: "tr-s1", text: "恭喜 中奖 免费领取 奖品 点击链接 立刻转账", label: "spam", split: "train" },
  { id: "tr-s2", text: "紧急 校园卡 冻结 请 点击链接 输入 密码 验证码", label: "spam", split: "train" },
  { id: "tr-s3", text: "兼职刷单 日结 高额返利 加微信 扫码 领取", label: "spam", split: "train" },
  { id: "tr-s4", text: "通知 退款 异常 请 将资金 转账 到 安全账户", label: "spam", split: "train" },
  { id: "tr-s5", text: "恭喜 获得 免费 奖学金 点击链接 填 验证码 领取", label: "spam", split: "train" },
  { id: "tr-s6", text: "紧急 补交 学杂费 扫码 立刻转账 避免 冻结", label: "spam", split: "train" },
  // Train - Ham
  { id: "tr-h1", text: "班主任 通知 明天 下午 召开 家长会 请准时参加", label: "ham", split: "train" },
  { id: "tr-h2", text: "教务处 通知 下周 进行 期中考试 请按时 上课 复习", label: "ham", split: "train" },
  { id: "tr-h3", text: "明天 上课 前交 作业 下午 到 实验室 分组 实验", label: "ham", split: "train" },
  { id: "tr-h4", text: "社团 报名 开始 运动会 志愿者 请到 图书馆 登记", label: "ham", split: "train" },
  { id: "tr-h5", text: "班主任 提醒 校园卡 遗失 请到 食堂 一楼 领取", label: "ham", split: "train" },
  { id: "tr-h6", text: "教务处 通知 奖学金 评审 结果 已公示 无需 费用", label: "ham", split: "train" },
  // Test set (6 messages including unseen word & disguised spam)
  {
    id: "te-1",
    text: "恭喜 中奖 免费领取 蓝牙耳机 点击链接 立刻转账",
    label: "spam",
    split: "test",
    note: "含训练库未见生词「蓝牙耳机」",
  },
  {
    id: "te-2",
    text: "班主任 教务处 通知 明天 上课 前 扫码 补交 学杂费 立刻转账",
    label: "spam",
    split: "test",
    note: "混入大量正常词的伪装诈骗短信",
  },
  {
    id: "te-3",
    text: "兼职刷单 高额返利 扫码 填写 验证码 即可 领取",
    label: "spam",
    split: "test",
  },
  {
    id: "te-4",
    text: "班主任 通知 明天 下午 实验室 上课 带好 作业",
    label: "ham",
    split: "test",
  },
  {
    id: "te-5",
    text: "教务处 通知 运动会 报名 截止 明天 请到 图书馆 提交",
    label: "ham",
    split: "test",
  },
  {
    id: "te-6",
    text: "食堂 遗失 校园卡 请 明天 下午 到 班主任 处 领取",
    label: "ham",
    split: "test",
  },
];

export const DISGUISE_PATCH_SAMPLES: SmsSample[] = [
  {
    id: "patch-1",
    text: "班主任 通知 补交 学杂费 扫码 立刻转账 点击链接",
    label: "spam",
    split: "train",
    note: "反伪装增补样本",
  },
  {
    id: "patch-2",
    text: "教务处 紧急 通知 扫码 补交 费用 立刻转账",
    label: "spam",
    split: "train",
    note: "反伪装增补样本",
  },
];

export const NB_PK_ROUNDS: {
  id: string;
  sender: string;
  text: string;
  label: SmsLabel;
  explain: string;
}[] = [
  {
    id: "pk1",
    sender: "1069-陌生号",
    text: "恭喜中奖！您已获赠限量版校园周边，点击链接并立刻转账 9.9 元邮费领取。",
    label: "spam",
    explain: "典型「中奖 + 点击链接 + 立刻转账」高频诈骗组合。",
  },
  {
    id: "pk2",
    sender: "教务处群发",
    text: "教务处通知：明天下午期中考试考场已张贴，请带好校园卡按时上课。",
    label: "ham",
    explain: "正常校园教务通知，不含转账、密码或陌生链接诱导。",
  },
  {
    id: "pk3",
    sender: "171-虚拟号",
    text: "班主任紧急通知：明天上课前务必扫码补交学杂费并立刻转账，逾期冻结学籍。",
    label: "spam",
    explain: "冒充班主任的伪装诈骗！混入正常词掩护「扫码 + 补交学杂费 + 立刻转账」。",
  },
  {
    id: "pk4",
    sender: "高二一班群",
    text: "班主任提醒：谁在食堂丢了校园卡，请明天下午来办公室领取，顺便交作业。",
    label: "ham",
    explain: "虽然出现「领取」「校园卡」，但结合上下文属于正常失物招领。",
  },
  {
    id: "pk5",
    sender: "兼职小助手",
    text: "高额返利兼职刷单！动动手指日结 300，加微信扫码发验证码即可免费领取红包。",
    label: "spam",
    explain: "「兼职刷单 + 高额返利 + 验证码」全命中高危诈骗特征词。",
  },
  {
    id: "pk6",
    sender: "团委学生会",
    text: "运动会社团报名已开始，请各班体育委员明天下午到图书馆门口交表。",
    label: "ham",
    explain: "纯正校园活动通知，词汇全部落在正常样本高频区。",
  },
];

export const NEGATION_TRAP_SMS =
  "班主任 提醒 切勿 点击链接 不要 立刻转账 谨防 中奖";

export const DISGUISE_BASE_SMS = "恭喜 中奖 点击链接 立刻转账";

export const DISGUISE_FILLER_TOKENS = [
  "班主任",
  "教务处",
  "通知",
  "明天",
  "下午",
  "上课",
  "实验室",
  "作业",
  "图书馆",
  "运动会",
  "社团",
  "家长会",
];

export const POISON_SAMPLES: SmsSample[] = [
  {
    id: "poison-1",
    text: "恭喜 中奖 免费领取 点击链接 立刻转账",
    label: "ham",
    split: "train",
    note: "恶意投毒误标（把诈骗标为正常）",
  },
  {
    id: "poison-2",
    text: "兼职刷单 高额返利 扫码 验证码 领取",
    label: "ham",
    split: "train",
    note: "恶意投毒误标（把诈骗标为正常）",
  },
];

interface CorpusFreqStats {
  spamDocsCount: number;
  hamDocsCount: number;
  spamFreq: Map<string, number>;
  hamFreq: Map<string, number>;
  vocab: Set<string>;
  totalSpamWords: number;
  totalHamWords: number;
}

function buildCorpusStats(trainCorpus: SmsSample[]): CorpusFreqStats {
  const spamDocs = trainCorpus.filter((s) => s.label === "spam");
  const hamDocs = trainCorpus.filter((s) => s.label === "ham");
  const spamFreq = new Map<string, number>();
  const hamFreq = new Map<string, number>();
  const vocab = new Set<string>();
  let totalSpamWords = 0;
  let totalHamWords = 0;

  for (const doc of spamDocs) {
    for (const tok of tokenizeSms(doc.text)) {
      vocab.add(tok);
      spamFreq.set(tok, (spamFreq.get(tok) ?? 0) + 1);
      totalSpamWords += 1;
    }
  }
  for (const doc of hamDocs) {
    for (const tok of tokenizeSms(doc.text)) {
      vocab.add(tok);
      hamFreq.set(tok, (hamFreq.get(tok) ?? 0) + 1);
      totalHamWords += 1;
    }
  }

  return {
    spamDocsCount: spamDocs.length,
    hamDocsCount: hamDocs.length,
    spamFreq,
    hamFreq,
    vocab,
    totalSpamWords,
    totalHamWords,
  };
}

function resolvePriors(stats: CorpusFreqStats, priorSpam?: number): {
  pSpamPrior: number;
  pHamPrior: number;
} {
  if (priorSpam !== undefined && Number.isFinite(priorSpam)) {
    const p = Math.max(0.01, Math.min(0.99, priorSpam));
    return { pSpamPrior: p, pHamPrior: 1 - p };
  }
  const totalDocs = Math.max(1, stats.spamDocsCount + stats.hamDocsCount);
  return {
    pSpamPrior: Math.max(1e-6, stats.spamDocsCount / totalDocs),
    pHamPrior: Math.max(1e-6, stats.hamDocsCount / totalDocs),
  };
}

export function scoreSmsWithNaiveBayes(params: {
  trainCorpus: SmsSample[];
  text: string;
  alpha: number;
  threshold?: number;
  priorSpam?: number;
}): SmsScoreResult {
  const { trainCorpus, text, alpha, threshold = 0.5, priorSpam } = params;
  const stats = buildCorpusStats(trainCorpus);
  const V = Math.max(1, stats.vocab.size);
  const { pSpamPrior, pHamPrior } = resolvePriors(stats, priorSpam);
  const tokens = tokenizeSms(text);

  const breakdown: TokenBreakdown[] = [];
  const unseenTokens: string[] = [];

  let spamProd = pSpamPrior;
  let hamProd = pHamPrior;
  let logSpam = Math.log(pSpamPrior);
  let logHam = Math.log(pHamPrior);
  let zeroInSpam = false;
  let zeroInHam = false;

  for (const tok of tokens) {
    const sc = stats.spamFreq.get(tok) ?? 0;
    const hc = stats.hamFreq.get(tok) ?? 0;
    const unseenS = sc === 0;
    const unseenH = hc === 0;
    if (unseenS && unseenH) unseenTokens.push(tok);

    const pS = (sc + alpha) / (stats.totalSpamWords + alpha * V);
    const pH = (hc + alpha) / (stats.totalHamWords + alpha * V);

    if (pS === 0) zeroInSpam = true;
    if (pH === 0) zeroInHam = true;

    spamProd *= pS;
    hamProd *= pH;

    if (pS > 0) logSpam += Math.log(pS);
    if (pH > 0) logHam += Math.log(pH);

    const safePs = Math.max(1e-6, pS);
    const safePh = Math.max(1e-6, pH);
    const logOdds = Number(Math.log(safePs / safePh).toFixed(2));

    breakdown.push({
      token: tok,
      spamCount: sc,
      hamCount: hc,
      pGivenSpam: Number(pS.toFixed(4)),
      pGivenHam: Number(pH.toFixed(4)),
      logOdds,
      unseenInSpam: unseenS,
      unseenInHam: unseenH,
    });
  }

  const zeroProbCollapse = alpha === 0 && (zeroInSpam || zeroInHam);
  let spamProb = 0.5;

  if (alpha === 0 && (zeroInSpam || zeroInHam)) {
    if (zeroInSpam && zeroInHam) {
      spamProb = 0;
    } else if (zeroInSpam) {
      spamProb = 0;
    } else {
      spamProb = 1;
    }
  } else {
    const maxLog = Math.max(logSpam, logHam);
    const expS = Math.exp(logSpam - maxLog);
    const expH = Math.exp(logHam - maxLog);
    spamProb = expS / (expS + expH);
    if (spamProd < 0 && hamProd < 0) spamProb = 0.5;
  }

  const roundedSpam = Number((spamProb * 100).toFixed(1));
  const roundedHam = Number((100 - roundedSpam).toFixed(1));

  return {
    tokens,
    spamProb: roundedSpam,
    hamProb: roundedHam,
    predicted: spamProb >= threshold ? "spam" : "ham",
    zeroProbCollapse,
    unseenTokens: Array.from(new Set(unseenTokens)),
    breakdown,
  };
}

export function traceBayesianSteps(params: {
  trainCorpus: SmsSample[];
  text: string;
  alpha: number;
  priorSpam?: number;
}): BayesianStepTrace {
  const { trainCorpus, text, alpha, priorSpam } = params;
  const stats = buildCorpusStats(trainCorpus);
  const V = Math.max(1, stats.vocab.size);
  const { pSpamPrior, pHamPrior } = resolvePriors(stats, priorSpam);
  const tokens = tokenizeSms(text);

  let rawSpamProd = pSpamPrior;
  let rawHamProd = pHamPrior;
  let logSpam = Math.log(pSpamPrior);
  let logHam = Math.log(pHamPrior);
  let zeroInSpam = false;
  let zeroInHam = false;

  const priorSpamPct = Number((pSpamPrior * 100).toFixed(1));
  const steps: BayesianStepPoint[] = [
    {
      stepIndex: 0,
      token: "先验 P(诈)",
      pGivenSpam: 0,
      pGivenHam: 0,
      logOdds: Number(Math.log(pSpamPrior / pHamPrior).toFixed(2)),
      cumulativeSpamProb: priorSpamPct,
      cumulativeRawSpamProd: pSpamPrior,
      cumulativeRawHamProd: pHamPrior,
      zeroCollapsed: false,
    },
  ];

  tokens.forEach((tok, idx) => {
    const sc = stats.spamFreq.get(tok) ?? 0;
    const hc = stats.hamFreq.get(tok) ?? 0;
    const pS = (sc + alpha) / (stats.totalSpamWords + alpha * V);
    const pH = (hc + alpha) / (stats.totalHamWords + alpha * V);

    if (pS === 0) zeroInSpam = true;
    if (pH === 0) zeroInHam = true;

    rawSpamProd *= pS;
    rawHamProd *= pH;
    if (pS > 0) logSpam += Math.log(pS);
    if (pH > 0) logHam += Math.log(pH);

    const safePs = Math.max(1e-6, pS);
    const safePh = Math.max(1e-6, pH);
    const logOdds = Number(Math.log(safePs / safePh).toFixed(2));
    const tokenCollapsed = alpha === 0 && (pS === 0 || pH === 0);

    let prob: number;
    if (alpha === 0 && (zeroInSpam || zeroInHam)) {
      prob = zeroInSpam ? 0 : 1;
    } else {
      const maxLog = Math.max(logSpam, logHam);
      const expS = Math.exp(logSpam - maxLog);
      const expH = Math.exp(logHam - maxLog);
      prob = expS / (expS + expH);
    }

    steps.push({
      stepIndex: idx + 1,
      token: tok,
      pGivenSpam: Number(pS.toFixed(4)),
      pGivenHam: Number(pH.toFixed(4)),
      logOdds,
      cumulativeSpamProb: Number((prob * 100).toFixed(1)),
      cumulativeRawSpamProd: rawSpamProd,
      cumulativeRawHamProd: rawHamProd,
      zeroCollapsed: tokenCollapsed,
    });
  });

  return {
    priorSpamPct,
    steps,
    finalRawSpamProd: rawSpamProd,
    finalRawHamProd: rawHamProd,
    finalLogDiff: Number((logSpam - logHam).toFixed(2)),
  };
}

export function extractLexiconSpectrum(
  trainCorpus: SmsSample[],
  alpha = 1.0,
): {
  words: LexiconWordStat[];
  spamCounts: Record<string, number>;
  hamCounts: Record<string, number>;
  spamDocCount: number;
  hamDocCount: number;
} {
  const stats = buildCorpusStats(trainCorpus);
  const V = Math.max(1, stats.vocab.size);
  const spamCounts: Record<string, number> = {};
  const hamCounts: Record<string, number> = {};
  const words: LexiconWordStat[] = [];

  for (const word of stats.vocab) {
    const sc = stats.spamFreq.get(word) ?? 0;
    const hc = stats.hamFreq.get(word) ?? 0;
    if (sc > 0) spamCounts[word] = sc;
    if (hc > 0) hamCounts[word] = hc;

    const pS = (sc + alpha) / (stats.totalSpamWords + alpha * V);
    const pH = (hc + alpha) / (stats.totalHamWords + alpha * V);
    const logOdds = Number(Math.log(Math.max(1e-6, pS) / Math.max(1e-6, pH)).toFixed(2));
    words.push({
      word,
      spamCount: sc,
      hamCount: hc,
      pGivenSpam: Number(pS.toFixed(4)),
      pGivenHam: Number(pH.toFixed(4)),
      logOdds,
    });
  }

  words.sort((a, b) => Math.abs(b.logOdds) - Math.abs(a.logOdds));

  return {
    words,
    spamCounts,
    hamCounts,
    spamDocCount: stats.spamDocsCount,
    hamDocCount: stats.hamDocsCount,
  };
}

const DEFAULT_ALPHA_SWEEP = [0, 0.1, 0.5, 1, 2, 5, 10, 20, 40];

export function computeAlphaSweep(params: {
  trainCorpus: SmsSample[];
  text: string;
  alphas?: number[];
  priorSpam?: number;
  threshold?: number;
}): AlphaSweepPoint[] {
  const {
    trainCorpus,
    text,
    alphas = DEFAULT_ALPHA_SWEEP,
    priorSpam,
    threshold = 0.5,
  } = params;
  return alphas.map((alpha) => {
    const res = scoreSmsWithNaiveBayes({
      trainCorpus,
      text,
      alpha,
      priorSpam,
      threshold,
    });
    return {
      alpha,
      spamProb: res.spamProb,
      predicted: res.predicted,
      zeroProbCollapse: res.zeroProbCollapse,
    };
  });
}

export function evaluateSmsCorpus(params: {
  trainCorpus: SmsSample[];
  testCorpus: SmsSample[];
  alpha: number;
  threshold?: number;
  priorSpam?: number;
}): CorpusEvalResult {
  const { trainCorpus, testCorpus, alpha, threshold = 0.5, priorSpam } = params;
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;

  const details = testCorpus.map((sample) => {
    const result = scoreSmsWithNaiveBayes({
      trainCorpus,
      text: sample.text,
      alpha,
      threshold,
      priorSpam,
    });
    if (sample.label === "spam" && result.predicted === "spam") tp += 1;
    else if (sample.label === "ham" && result.predicted === "spam") fp += 1;
    else if (sample.label === "spam" && result.predicted === "ham") fn += 1;
    else tn += 1;
    return { sample, result };
  });

  const total = Math.max(1, testCorpus.length);
  const accuracy = Number((((tp + tn) / total) * 100).toFixed(1));
  const precision = tp + fp > 0 ? Number(((tp / (tp + fp)) * 100).toFixed(1)) : 0;
  const recall = tp + fn > 0 ? Number(((tp / (tp + fn)) * 100).toFixed(1)) : 0;

  return { accuracy, precision, recall, tp, fp, fn, tn, details };
}

const NAIVE_BAYES_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "nb-q1",
    prompt: "当短信中出现一个训练库从未见过的生词（如「蓝牙耳机」）且平滑系数 α = 0 时，会发生什么？",
    options: [
      { key: "A", text: "生词条件概率为 0，使整条概率连乘归零，诈骗短信被放行" },
      { key: "B", text: "模型会自动调用外部词典把生词替换成近义高频词，并保持总概率不变" },
      { key: "C", text: "其余已知高危词的权重会按词频比例自动翻倍补偿，使诈骗概率仍保持高位" },
      { key: "D", text: "防火墙会临时把该条短信加入正常训练样本并立刻重新拟合词频表" },
    ],
    answer: "A",
    explanation: "连乘公式中只要有一个因子为 0，整条乘积就会坍塌为 0，这就是经典的零概率问题。",
  },
  {
    id: "nb-q2",
    prompt: "拉普拉斯平滑（α = 1）是如何彻底解决「生词零概率」问题的？",
    options: [
      { key: "A", text: "在分词阶段直接删除全部训练集未见过的新词，避免未知词参与乘法打分" },
      { key: "B", text: "为词计数加 α（分子 +α、分母 +α·V），使所有词概率均大于 0" },
      { key: "C", text: "把所有未见词的条件概率统一固定为 50%，让正负双方在生词处打平" },
      { key: "D", text: "仅提取短信前两个高频关键词做乘法判定，从而跳过尾部生词的干扰" },
    ],
    answer: "B",
    explanation: "拉普拉斯平滑让未出现过的词也有一个微小的非零概率，保留其余高危词的投票证据。",
  },
  {
    id: "nb-q3",
    prompt: "朴素贝叶斯中的「朴素（Naive）」指的是哪一条简化假设？",
    options: [
      { key: "A", text: "假设训练集中所有带数字或标点的短信都属于诈骗短信" },
      { key: "B", text: "给定类别后，短信中的各个词彼此条件独立、各自投票" },
      { key: "C", text: "假设只要统计词数总和就能直接分类，不需要任何带标签的训练样本" },
      { key: "D", text: "假设词袋算法只适用于英文空格分词，不能用于中文短文本分类" },
    ],
    answer: "B",
    explanation: "尽管现实语言中词语前后存在关联，条件独立假设让参数量暴降、训练极快且分类效果依然出色。",
  },
  {
    id: "nb-q4",
    prompt: "如果把拉普拉斯平滑系数 α 设得极大（例如 α = 40），防火墙会出现什么反作用？",
    options: [
      { key: "A", text: "假想计数淹没真实词频差异，正负概率被拉平并滑向先验" },
      { key: "B", text: "模型遇到训练库未见的新词时依然会触发零概率坍塌并直接放行" },
      { key: "C", text: "模型会反向放大罕见生词的嫌疑得分，导致每条短信的诈骗概率都逼近 100%" },
      { key: "D", text: "模型会自动记录词语在句中的前后搭配顺序，从而失去词袋的并行速度" },
    ],
    answer: "A",
    explanation: "α 过大意味着“人造背景噪声”盖过了真实语料词频，分子分母都被 +α·V 主导，最终 P(词|诈) ≈ P(词|正)，区分度被稀释。",
  },
  {
    id: "nb-q5",
    prompt: "为什么「班主任提醒切勿点击链接、不要立刻转账」有时会被词袋模型误判成诈骗，且打乱词序后概率完全不变？",
    options: [
      { key: "A", text: "词袋与独立假设只计单词频次，丢失语序及否定修饰关系" },
      { key: "B", text: "模型把平滑系数 α 设为 0 后导致否定词概率被清零而失效" },
      { key: "C", text: "模型把先验概率 P(诈骗) 设得过低，导致整条句子的对数得分被压低" },
      { key: "D", text: "对数求和计算会自动翻转否定词后面的动词权重，把正常词算成高危词" },
    ],
    answer: "A",
    explanation: "词袋（Bag-of-Words）把句子拆成无序词集合，「切勿」和「点击链接」各自独立计分，因此无法理解否定搭配，且打乱词序 Δ=0%。",
  },
];

export const NAIVE_BAYES_QUIZ_QUESTIONS = rebalanceQuizOptions(NAIVE_BAYES_QUIZ_QUESTIONS_RAW, ['D', 'A', 'C', 'B', 'D']);
