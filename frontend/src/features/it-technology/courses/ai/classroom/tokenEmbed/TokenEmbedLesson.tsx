import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Code2,
  FlaskConical,
  Gamepad2,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../../classroom/ClassroomGuidance";
import {
  LabLogCompareStrip,
  type LabCompareItem,
} from "../../../../classroom/LabLogCompareStrip";
import { LessonHeaderBar } from "../../../../classroom/LessonHeaderBar";
import { MathFormula, MathFormulaCard } from "../../../../classroom/MathFormula";
import {
  PythonArenaShell,
  type PythonChallengeLevel,
  type PythonSandboxTemplate,
} from "../../../../classroom/PythonArenaShell";
import { ReportStepShell } from "../../../../classroom/ReportStepShell";
import type {
  ClassroomReportDraft,
  LessonCompletionEvidence,
  LessonStepKey,
  ReportMetricCard,
} from "../../../../classroom/types";
import { buildAiLessonWorksheet } from "../aiWorksheets";
import {
  CosineAngleSvg,
  SemanticStarMapSvg,
  TokenPillStrip,
} from "./TokenEmbedCanvas";
import {
  buildTokenEmbedSandboxScript,
  cosineSimilarity,
  findNearestWords,
  runMiniBpe,
  solveWordAnalogy,
  TOKEN_EMBED_QUIZ_QUESTIONS,
  TOKEN_PRESETS,
  WORD_EMBEDDINGS,
} from "./tokenEmbedEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface TokenEmbedLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed?: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface TokenLabLog {
  id: string;
  timestamp: string;
  summary: string;
  bestWord: string;
  similarity: number;
  pairCosine?: number;
  top2Gap?: number;
}

interface PersistedTokenState {
  introTrapRevealed: boolean;
  bpeChallengeWon: boolean;
  analogyRoyaltyWon: boolean;
  analogyGeoWon: boolean;
  exploreNote: string;
  labLogs: TokenLabLog[];
  passedPythonLevels: number[];
  quizAnswers: Record<string, string>;
  reportDraft: ClassroomReportDraft;
}

const STORAGE_KEY = "wangsh_ai_token_embed_classroom_v1";

const CORE_QUESTION =
  "连「strawberry 里有几个 r」都能数错的大模型，是怎么把句子拆成 Token 并在高维词向量空间里做语义推理的？";

const DEFAULT_STATE: PersistedTokenState = {
  introTrapRevealed: false,
  bpeChallengeWon: false,
  analogyRoyaltyWon: false,
  analogyGeoWon: false,
  exploreNote: "",
  labLogs: [],
  passedPythonLevels: [],
  quizAnswers: {},
  reportDraft: {
    groupName: "",
    members: "",
    section1: "",
    section2: "",
    section3: "",
  },
};

function loadState(): PersistedTokenState {
  const parsed = readStorageJson<Partial<PersistedTokenState> | null>(STORAGE_KEY, null);
  if (!parsed || typeof parsed !== "object") return DEFAULT_STATE;
  return {
    ...DEFAULT_STATE,
    ...parsed,
    labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
    passedPythonLevels: Array.isArray(parsed.passedPythonLevels) ? parsed.passedPythonLevels : [],
    quizAnswers: parsed.quizAnswers ?? {},
    reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
  };
}

const THEORY_SLIDES = [
  {
    badge: "原理 1 · 为什么不切单个字母，也不收全部整词？",
    title: "子词（Subword / Token）站在「逐字符太长」与「整词表太胖」的平衡点",
    desc: "逐字母会让序列拉长 4～5 倍拖慢算力；整词词表则过胖，遇到新词仍会变成 <UNK>。",
    keyTakeaway: "常用词整体编码，生僻词拆成已知前后缀（如 un + happ + iness），兼顾长度与覆盖率。",
    formulaLabel: "分词压缩比（Token Compression Ratio）",
    formulaTex: String.raw`r = \frac{L_{\text{char}}}{L_{\text{token}}}`,
    formulaExplain: "把一段文本从字符序列压缩成 Token 序列后，序列缩短的倍数；压缩比越高，模型一次能读进的上下文越长。",
    formulaLegend: [
      { tex: String.raw`L_{\text{char}}`, meaning: "原始字符长度（例如 strawberry 为 10）" },
      { tex: String.raw`L_{\text{token}}`, meaning: "BPE 切分后的 Token 数量（例如 str/aw/berry 为 3）" },
      { tex: String.raw`r`, meaning: "压缩倍数（数值越大越省算力，但也越容易遮挡单字母细节）" },
    ],
  },
  {
    badge: "原理 2 · BPE（字节对编码）怎么自动造词表",
    title: "哪对相邻片段最常共现，就把哪对反复合并成新词条",
    desc: "BPE 从单字符出发扫描语料，每轮挑选共现频次最高的相邻片段对合并，直至词表达到目标规模。",
    keyTakeaway: "语料分布与字符密度不同，表达同一含义时中英文消耗的 Token 数存在差异。",
    formulaLabel: "BPE 贪心合并准则",
    formulaTex: String.raw`(u^*, v^*) = \arg\max_{(u,\,v)} \operatorname{count}(u, v)`,
    formulaExplain: "每一轮在当前序列里数一遍所有相邻两块的出现次数，挑出最高频的那一对融合成一个新子词。",
    formulaLegend: [
      { tex: String.raw`(u, v)`, meaning: "序列中紧挨着出现的任意一对片段" },
      { tex: String.raw`\operatorname{count}(u, v)`, meaning: "这对相邻片段在语料里的共现次数" },
      { tex: String.raw`(u^*, v^*)`, meaning: "本轮胜出、将被合并成新 Token 的最高频相邻对" },
    ],
  },
  {
    badge: "原理 3 · 从离散编码到连续「词向量 Embedding」",
    title: "离散 ID 彼此孤立无法比远近；词向量用高维坐标刻画语义",
    desc: "整数编号本身没有远近之分；查表映射到稠密词向量后，近义词在空间中自然聚成一簇。",
    keyTakeaway: "词向量（Embedding）是把离散文字符号送入神经网络可微计算的入口。",
    formulaLabel: "离散 ID → 高维词向量映射",
    formulaTex: String.raw`\mathbf{e}_w = \mathbf{E}[\operatorname{id}(w)] \in \mathbb{R}^d`,
    formulaExplain: "每个 Token ID 就像字典页码，模型按页码在词向量表里取出一串实数坐标，从此词语可以参与加减与微积分。",
    formulaLegend: [
      { tex: String.raw`\operatorname{id}(w)`, meaning: "词语或子词 w 对应的整数 Token 编号" },
      { tex: String.raw`\mathbf{E}`, meaning: "可训练的词向量查表矩阵（Embedding Table）" },
      { tex: String.raw`\mathbb{R}^d`, meaning: "d 维连续实数空间（本课为 6D，大模型常达数千维）" },
    ],
  },
  {
    badge: "原理 4 · 语义空间的「加减几何魔法」",
    title: "国王 − 男人 + 女人 ≈ 女王：空间方向编码着隐含语义关系",
    desc: "模型从上下文学到性别、国家—首都等位移方向，做向量加减平移并用余弦夹角即可检索类比词。",
    keyTakeaway: "余弦相似度衡量两向量的夹角：0° 为 +1.00（最接近），90° 为 0（无关联）。",
    formulaLabel: "余弦相似度与词向量类比算术",
    formulaTex: String.raw`\cos(\mathbf{a}, \mathbf{b}) = \frac{\mathbf{a} \cdot \mathbf{b}}{\|\mathbf{a}\|_2\,\|\mathbf{b}\|_2}, \quad \mathbf{v}_{\text{目标}} = \mathbf{v}(\text{国王}) - \mathbf{v}(\text{男人}) + \mathbf{v}(\text{女人})`,
    formulaExplain: "先用向量加减算出目标落点，再与词表里所有词算余弦夹角，夹角最小（cos 最接近 1）的词就是类比答案。",
    formulaLegend: [
      { tex: String.raw`\mathbf{a}\cdot\mathbf{b}`, meaning: "两向量逐维相乘再求和（点积）" },
      { tex: String.raw`\|\mathbf{a}\|_2`, meaning: "向量的 L2 长度（模长），消除词频幅度干扰" },
      { tex: String.raw`\mathbf{v}_{\text{目标}}`, meaning: "经语义平移后得到的目标查询向量" },
    ],
  },
] as const;

export const TokenEmbedLesson: React.FC<TokenEmbedLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PersistedTokenState>(() => loadState());

  // Step 1
  const [introWord, setIntroWord] = useState("strawberry");

  // Step 2：BPE 工作台
  const [expText, setExpText] = useState("strawberry");
  const [expMerges, setExpMerges] = useState(0);

  // Step 3
  const [slideIdx, setSlideIdx] = useState(0);

  // Step 4
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"bpe" | "analogy">("bpe");
  const [c1Merges, setC1Merges] = useState(1);
  const [c2AnalogyMode, setC2AnalogyMode] = useState<"none" | "royalty" | "geo">("none");
  const [c2Base, setC2Base] = useState("国王");
  const [c2Minus, setC2Minus] = useState("男人");
  const [c2Plus, setC2Plus] = useState("女人");
  const [resetEpoch, setResetEpoch] = useState(0);

  // 舞台 B：星图与余弦
  const [labWordA, setLabWordA] = useState("苹果");
  const [labWordB, setLabWordB] = useState("草莓");
  const [labBase, setLabBase] = useState("北京");
  const [labMinus, setLabMinus] = useState("中国");
  const [labPlus, setLabPlus] = useState("日本");
  const logSeqRef = useRef(0);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, state);
  }, [state]);

  const goStep = (next: LessonStepKey, subTab?: string) => {
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpTab(subTab);
    }
    setStep(next);
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const introBpe = useMemo(() => runMiniBpe(introWord, 25), [introWord]);
  const exploreBpe = useMemo(() => runMiniBpe(expText, expMerges), [expText, expMerges]);

  // Step 4 双关卡
  const c1Bpe = useMemo(() => runMiniBpe("strawberry", c1Merges), [c1Merges]);
  const c1PassingNow = c1Bpe.tokens.length <= 3;
  const c2Res = useMemo(() => solveWordAnalogy(c2Base, c2Minus, c2Plus), [c2Base, c2Minus, c2Plus]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c1PassingNow) {
      setState((p) => (p.bpeChallengeWon ? p : { ...p, bpeChallengeWon: true }));
    }
  }, [step, c1PassingNow]);

  useEffect(() => {
    if (step !== "experiment" || c2AnalogyMode === "none") return;
    if (
      c2AnalogyMode === "royalty" &&
      c2Base === "国王" &&
      c2Minus === "男人" &&
      c2Plus === "女人" &&
      c2Res.bestWord === "女王"
    ) {
      setState((p) => (p.analogyRoyaltyWon ? p : { ...p, analogyRoyaltyWon: true }));
    }
    if (
      c2AnalogyMode === "geo" &&
      c2Base === "北京" &&
      c2Minus === "中国" &&
      c2Plus === "日本" &&
      c2Res.bestWord === "东京"
    ) {
      setState((p) => (p.analogyGeoWon ? p : { ...p, analogyGeoWon: true }));
    }
  }, [step, c2AnalogyMode, c2Base, c2Minus, c2Plus, c2Res.bestWord]);

  // Step 4 实验室计算
  const labCosine = useMemo(() => {
    const eA = WORD_EMBEDDINGS.find((w) => w.word === labWordA) ?? WORD_EMBEDDINGS[0];
    const eB = WORD_EMBEDDINGS.find((w) => w.word === labWordB) ?? WORD_EMBEDDINGS[1];
    return cosineSimilarity(eA.vec, eB.vec);
  }, [labWordA, labWordB]);

  const labAnalogy = useMemo(
    () => solveWordAnalogy(labBase, labMinus, labPlus),
    [labBase, labMinus, labPlus],
  );
  const labNearest = useMemo(() => findNearestWords(labWordA, 3), [labWordA]);

  const labCompareItems: LabCompareItem[] = useMemo(() => {
    const hasExtended = state.labLogs.every(
      (x) => typeof x.pairCosine === "number" && typeof x.top2Gap === "number",
    );
    return state.labLogs.map((l) => ({
      id: l.id,
      label: l.summary,
      metrics: hasExtended
        ? [
            {
              label: "类比 Top-1 相似度",
              value: l.similarity,
              decimals: 3,
              higherBetter: true,
            },
            {
              label: "词对余弦相似度",
              value: l.pairCosine ?? 0,
              decimals: 3,
            },
            {
              label: "Top1-Top2 区分度",
              value: l.top2Gap ?? 0,
              decimals: 3,
              higherBetter: true,
            },
          ]
        : [
            {
              label: "类比 Top-1 相似度",
              value: l.similarity,
              decimals: 3,
              higherBetter: true,
            },
          ],
    }));
  }, [state.labLogs]);

  const handleSaveLabLog = () => {
    logSeqRef.current += 1;
    const top1Sim = labAnalogy.topMatches[0]?.similarity ?? 0;
    const top2Sim = labAnalogy.topMatches[1]?.similarity ?? 0;
    const entry: TokenLabLog = {
      id: `TOK-LOG-${Date.now()}-${logSeqRef.current}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary: `${labBase} − ${labMinus} + ${labPlus} → ${labAnalogy.bestWord} (${labWordA}/${labWordB} cos=${labCosine.toFixed(2)})`,
      bestWord: labAnalogy.bestWord,
      similarity: top1Sim,
      pairCosine: labCosine,
      top2Gap: Math.max(0, top1Sim - top2Sim),
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 12),
    }));
    showMessage.success(`已记台账：${entry.summary}`);
  };

  // Python 3 关 + 3 套沙箱
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "统计相邻字符对频次 most_frequent_pair",
        goal: "遍历 token 序列中所有相邻二元组并统计频次，返回出现次数最多的一对。",
        targetHint:
          "思路：在循环中取当前位置与紧邻下一位的两个片段组成二元组（tuple），作为字典 counts 的键累加计数。",
        blankCode: [
          "# 【挑战 1】实现 BPE 词表构建核心步骤 1：统计出现次数最多的相邻片段对",
          "def most_frequent_pair(tokens):",
          "    counts = {}",
          "    for i in range(len(tokens) - 1):",
          "        # 填空①：构造相邻二元组 pair",
          "        pair = ___",
          "        counts[pair] = counts.get(pair, 0) + 1",
          "    return max(counts.items(), key=lambda x: x[1])[0]",
          "",
        ].join("\n"),
        solutionCode: [
          "def most_frequent_pair(tokens):",
          "    counts = {}",
          "    for i in range(len(tokens) - 1):",
          "        pair = (tokens[i], tokens[i + 1])",
          "        counts[pair] = counts.get(pair, 0) + 1",
          "    return max(counts.items(), key=lambda x: x[1])[0]",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "p = most_frequent_pair(['a', 'b', 'c', 'a', 'b'])",
            "assert p == ('a', 'b')",
            'print("最高频相邻对:", p)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "执行单轮 BPE 相邻符号合并 merge_pair",
        goal: "把序列里连续出现的指定二元组 pair[0], pair[1] 合并成一个新 token。",
        targetHint:
          "思路：命中目标相邻对时，将二元组的前后两段字符串拼接成新 Token 并追加到结果列表 merged 中，随后指针步进 2 位。",
        blankCode: [
          "# 【挑战 2】实现 BPE 单轮融合：把连续命中的二元组拼在一起并跳过下一位",
          "def merge_pair(tokens, pair):",
          "    merged = []",
          "    i = 0",
          "    while i < len(tokens):",
          "        if i < len(tokens) - 1 and tokens[i] == pair[0] and tokens[i + 1] == pair[1]:",
          "            # 填空①：追加合并后的新 Token 字符串",
          "            ___",
          "            i += 2",
          "        else:",
          "            merged.append(tokens[i])",
          "            i += 1",
          "    return merged",
          "",
        ].join("\n"),
        solutionCode: [
          "def merge_pair(tokens, pair):",
          "    merged = []",
          "    i = 0",
          "    while i < len(tokens):",
          "        if i < len(tokens) - 1 and tokens[i] == pair[0] and tokens[i + 1] == pair[1]:",
          "            merged.append(pair[0] + pair[1])",
          "            i += 2",
          "        else:",
          "            merged.append(tokens[i])",
          "            i += 1",
          "    return merged",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "res = merge_pair(['a', 'b', 'c', 'a', 'b'], ('a', 'b'))",
            "assert res == ['ab', 'c', 'ab']",
            'print("单步 BPE 合并后:", res)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "实现词向量余弦相似度 cosine_sim 计算",
        goal: "写出向量点积除以两个向量模长之积的标准余弦相似度公式。",
        targetHint:
          "思路：已分别求出点积 dot 以及两向量的 L2 模长 norm_a、norm_b，按余弦夹角公式用点积除以两模长之积即可。",
        blankCode: [
          "# 【挑战 3】计算高维词向量空间里两个词向量的余弦相似度",
          "import math",
          "def cosine_sim(a, b):",
          "    dot = sum(x * y for x, y in zip(a, b))",
          "    norm_a = math.sqrt(sum(x * x for x in a))",
          "    norm_b = math.sqrt(sum(y * y for y in b))",
          "    if norm_a == 0 or norm_b == 0:",
          "        return 0.0",
          "    # 填空①：返回归一化余弦值",
          "    return ___",
          "",
        ].join("\n"),
        solutionCode: [
          "import math",
          "def cosine_sim(a, b):",
          "    dot = sum(x * y for x, y in zip(a, b))",
          "    norm_a = math.sqrt(sum(x * x for x in a))",
          "    norm_b = math.sqrt(sum(y * y for y in b))",
          "    if norm_a == 0 or norm_b == 0:",
          "        return 0.0",
          "    return dot / (norm_a * norm_b)",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "assert abs(cosine_sim([1.0, 0.0], [1.0, 0.0]) - 1.0) < 1e-6",
            "assert abs(cosine_sim([1.0, 0.0], [0.0, 1.0])) < 1e-6",
            'print("余弦相似度公式测试通过！")',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "inspect_bpe",
        label: "拆看当前 BPE 分词文本的每枚 Token 字符串与 ID",
        code: [
          "# 已注入当前工作台分词列表 CUR_TOKENS = [{'text':..., 'tokenId':...}]",
          'print(f"Token 总数量: {len(CUR_TOKENS)}")',
          "for idx, t in enumerate(CUR_TOKENS):",
          '    print(f"  #{idx+1} | token={t[\'text\']!r:10s} | ID={t[\'tokenId\']}")',
          "",
        ].join("\n"),
      },
      {
        id: "batch_analogy",
        label: "用课堂 6D EMBED_DICT 实算两组经典词向量加减类比",
        code: [
          "import math",
          "def cos(a, b):",
          "    return sum(x*y for x,y in zip(a,b)) / (math.sqrt(sum(x*x for x in a)) * math.sqrt(sum(y*y for y in b)))",
          "def analogy(base, minus, plus):",
          "    target = [a - b + c for a, b, c in zip(EMBED_DICT[base], EMBED_DICT[minus], EMBED_DICT[plus])]",
          "    ranked = [(cos(target, v), w) for w, v in EMBED_DICT.items() if w not in (base, minus, plus)]",
          "    ranked.sort(reverse=True)",
          "    return ranked[:2]",
          'print("国王 - 男人 + 女人 Top2 ->", analogy("国王", "男人", "女人"))',
          'print("北京 - 中国 + 日本 Top2 ->", analogy("北京", "中国", "日本"))',
          "",
        ].join("\n"),
      },
      {
        id: "char_vs_subword",
        label: "对比 strawberry 逐字符序列 vs BPE 子词序列长度差异",
        code: [
          'word = "strawberry"',
          "chars = list(word)",
          'subwords = ["str", "aw", "berry"]',
          'print("纯字符切分:", len(chars), chars)',
          'print("BPE 子词  :", len(subwords), subwords)',
          'print(f"压缩率 = {len(chars)/len(subwords):.2f}x (r 被隐藏在 str 和 berry 两块内!)")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 数 r 陷阱破案",
      value: state.introTrapRevealed ? `看见 ${introBpe.tokens.length} 个子词` : "待拆解",
      sub: "见证「strawberry → str + aw + berry」",
      highlight: state.introTrapRevealed,
      jumpLabel: !state.introTrapRevealed ? "去拆词 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 分词与类比双关",
      value: `${state.bpeChallengeWon ? "压缩✓" : "压缩○"} · ${state.analogyRoyaltyWon && state.analogyGeoWon ? "双类比✓" : "类比○"}`,
      sub: "BPE ≤3 Token + 国王/北京双类比命中",
      highlight: state.bpeChallengeWon && state.analogyRoyaltyWon && state.analogyGeoWon,
      jumpLabel: !state.bpeChallengeWon || !state.analogyRoyaltyWon || !state.analogyGeoWon ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 语义算术台账",
      value: state.labLogs.length > 0 ? state.labLogs[0].bestWord : "未记台账",
      sub: `已保存 ${state.labLogs.length} 条向量实验记录`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去星图 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "高频统计 / BPE 合并 / 余弦计算",
      highlight: state.passedPythonLevels.length >= 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const analogyBothWon = state.analogyRoyaltyWon && state.analogyGeoWon;

  const handleGenerateAutoDraft = (): ClassroomReportDraft => {
    const noteTrim = state.exploreNote.trim();
    const introSummary = state.introTrapRevealed
      ? `已透视「${introWord}」（${introBpe.initialChars} 字符 → ${introBpe.tokens.length} 枚 Token：${introTokenTexts}，压缩比 ${introBpe.compressionRatio}×）`
      : `当前词「${introWord}」（共 ${Array.from(introWord).length} 字符，尚未点击透视大模型视野）`;
    const bpeSummary = `BPE 工作台「${exploreBpe.inputText}」经 ${expMerges} 轮合并：${exploreBpe.initialChars} 字符 → ${exploreBpe.tokens.length} 枚 Token（压缩比 ${exploreBpe.compressionRatio}×）`;

    const expRecords: string[] = [
      `子词压缩关：${state.bpeChallengeWon ? "已通关" : "未通关"}（当前合并 ${c1Merges} 轮 → ${c1Bpe.tokens.length} 枚 Token）`,
      `双类比关：王室类比 ${state.analogyRoyaltyWon ? "✓" : "○"} · 首都类比 ${state.analogyGeoWon ? "✓" : "○"}`,
    ];
    if (state.labLogs.length >= 2) {
      const latest = state.labLogs[0];
      const oldest = state.labLogs[state.labLogs.length - 1];
      expRecords.push(
        `语义台账共 ${state.labLogs.length} 组（首组：${oldest.summary}，Top-1 cos=${oldest.similarity.toFixed(3)}；最新：${latest.summary}，Top-1 cos=${latest.similarity.toFixed(3)}）`,
      );
    } else if (state.labLogs.length === 1) {
      const only = state.labLogs[0];
      expRecords.push(`语义台账已记录 1 组：${only.summary}（Top-1 cos=${only.similarity.toFixed(3)}）`);
    } else {
      expRecords.push(
        `星图当前实测：「${labBase} − ${labMinus} + ${labPlus}」→「${labAnalogy.bestWord}」，「${labWordA}/${labWordB}」cos=${labCosine.toFixed(3)}`,
      );
    }
    expRecords.push(`Python 挑战：已通过 ${state.passedPythonLevels.length}/3 关`);

    return {
      groupName: state.reportDraft.groupName || "词表与向量组",
      members: state.reportDraft.members,
      section1: [
        `【实测数据】${introSummary}；${bpeSummary}${noteTrim ? `；小组探究笔记：「${noteTrim}」` : ""}。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出 BPE 子词切分导致大模型容易数错字母的原因）",
      ].join("\n"),
      section2: [
        `【实测数据】${expRecords.join("；")}。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出高维词向量余弦距离与向量加减推理的规律）",
      ].join("\n"),
      section3: [
        `【实测数据】当前文本「${exploreBpe.inputText}」原长 ${exploreBpe.initialChars} 字符、压缩后 ${exploreBpe.tokens.length} 枚 Token（压缩比 ${exploreBpe.compressionRatio}×），已保存 ${state.labLogs.length} 组向量对照台账。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出词表大小与算力、未知词处理之间的权衡规律）",
      ].join("\n"),
    };
  };

  const introTokenIdsText = `[${introBpe.tokens.map((t) => t.tokenId).join(", ")}]`;
  const introTokenTexts = introBpe.tokens
    .map((t) => (t.text === " " ? "␠" : `"${t.text}"`))
    .join(" + ");

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildAiLessonWorksheet("token-embedding", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: TOKEN_EMBED_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
          extraRecords: [
            ...state.labLogs.slice(0, 3).map((l) => ({
              label: `语义台账 ${l.timestamp}`,
              value: `${l.summary}（cos=${l.similarity.toFixed(3)}）`,
            })),
            ...(state.exploreNote.trim()
              ? [{ label: "探究笔记", value: state.exploreNote.trim() }]
              : []),
          ],
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 5 课 · Token 与词向量
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 大模型数字母翻车案）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                能考过奥赛的大语言模型，为什么经常数错 strawberry 里有几个「r」？
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                先按人类视角逐个数字符，再揭晓大模型实际收到的子词 Token 编号。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-6">
                <div className="flex flex-wrap gap-1.5">
                  {TOKEN_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setIntroWord(p.text)}
                      className={cn(
                        "rounded border px-2.5 py-1.5 font-medium",
                        introWord === p.text
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2 rounded-lg bg-[var(--ws-color-surface-2)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">人类眼中（逐个字符，共 {Array.from(introWord).length} 个字符）</div>
                  <div className="flex flex-wrap gap-1 font-mono">
                    {Array.from(introWord).map((ch, idx) => (
                      <span
                        key={idx}
                        className={cn(
                          "inline-flex h-7 w-7 items-center justify-center rounded border font-bold",
                          ch.toLowerCase() === "r"
                            ? "border-amber-400 bg-amber-100 text-amber-800"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                        )}
                      >
                        {ch === " " ? "␠" : ch}
                      </span>
                    ))}
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => setState((p) => ({ ...p, introTrapRevealed: true }))}
                  className="h-9 w-full text-xs font-semibold"
                >
                  {state.introTrapRevealed
                    ? "已透视大模型视野 ✓（可切换上方词条继续对照）"
                    : "透视大模型视野（查看真实 Token 编号）"}
                </Button>
              </div>

              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-6">
                {state.introTrapRevealed ? (
                  <>
                    <div className="font-semibold text-[var(--ws-color-primary)]">
                      大模型眼中（经 BPE 切分后只剩 {introBpe.tokens.length} 枚编码 Token · 压缩 {introBpe.compressionRatio}×）
                    </div>
                    <TokenPillStrip tokens={introBpe.tokens} showIds />
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 leading-relaxed text-[var(--ws-color-text-secondary)]">
                      破案了！对于「{introWord}」，人类看到 {introBpe.initialChars} 个逐字拆开的字符，模型收到的其实只是{" "}
                      <code className="font-mono font-bold">{introTokenIdsText}</code> 这 {introBpe.tokens.length} 个整数编号（对应子词 {introTokenTexts}），内部单字符边界已被子词打包遮挡！
                    </div>
                  </>
                ) : (
                  <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-6 text-center">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      大模型真实视野已遮罩
                    </div>
                    <p className="m-0 max-w-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                      数完左侧「{introWord}」的字符后，点击「透视大模型视野」对照真实子词 Token。
                    </p>
                  </div>
                )}
                <Button type="button" onClick={() => goStep("explore")} className="h-10 w-full gap-1.5 text-xs font-semibold">
                  <span>带着疑问进入 ② 小组探究（亲手拉动 BPE 合并）</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ================= ② 小组探究 ================= */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    02 · 小组探究（约 8 分钟 · BPE 子词合并工作台）
                  </span>
                  <ConceptTipPopover label="什么是 BPE？" title="BPE（字节对编码）速查" variant="help">
                    <p className="m-0">
                      <strong>BPE（Byte Pair Encoding）</strong>从单个字符出发，反复把相邻出现次数最多的片段对合并成新子词。
                    </p>
                    <p className="m-0 text-[var(--ws-color-text-secondary)]">
                      观察技巧：先看轮数 = 0（全单字符），再慢慢往右拖，留意 <code>er</code>、<code>rr</code> 等高频对怎样先抱团。
                    </p>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  输入任意文本并拖动 BPE 合并轮数，观察字符是如何一步步抱团成 Token 的
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("theory")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>总结规律进 ③ 理论讲解</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--ws-color-text)]">输入英文/中文短句或选预置示例</span>
                  <input
                    type="text"
                    value={expText}
                    onChange={(e) => setExpText(e.target.value)}
                    className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 font-mono text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                    aria-label="BPE 待切分文本"
                  />
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {TOKEN_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setExpText(p.text)}
                      className="rounded border border-[var(--ws-color-border-secondary)] px-2 py-1 hover:border-[var(--ws-color-primary)]"
                    >
                      {p.text}
                    </button>
                  ))}
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>BPE 高频对允许合并轮数</span>
                    <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                      {expMerges} 轮 → {exploreBpe.tokens.length} 个 Token
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    step={1}
                    value={expMerges}
                    onChange={(e) => setExpMerges(Number(e.target.value))}
                    className="w-full accent-[var(--ws-color-primary)]"
                    aria-label="BPE 合并轮数"
                  />
                </label>

                <textarea
                  rows={2}
                  value={state.exploreNote}
                  onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                  placeholder="对比轮数=0 和拉满合并后的 Token 数量变化，写下你们的观察..."
                  className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--ws-color-text)]">实时分词结果</span>
                  <span className="font-mono text-[var(--ws-color-text-secondary)]">
                    原长 {exploreBpe.initialChars} 字符 → 现存 {exploreBpe.tokens.length} 枚 Token（压缩比 {exploreBpe.compressionRatio}×）
                  </span>
                </div>
                <TokenPillStrip tokens={exploreBpe.tokens} showIds />

                <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
                  <div className="font-semibold text-[var(--ws-color-text)]">合并历史轨迹（共执行 {exploreBpe.history.length} 次合并）</div>
                  {exploreBpe.history.length === 0 ? (
                    <div className="text-[var(--ws-color-text-tertiary)]">当前轮数=0，所有字符保持单独切割；向右拖动滑块查看哪些高频对先合并。</div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {exploreBpe.history.map((h) => (
                        <span
                          key={h.stepIdx}
                          className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1 font-mono"
                        >
                          #{h.stepIdx}: {h.pairText} → <strong>{h.mergedToken}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ③ 理论讲解 ================= */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    03 · 理论讲解（约 8 分钟 · 子词词表与词向量几何）
                  </span>
                  <ConceptTipPopover label="术语速查" title="Token / BPE / Embedding 速查" variant="tip">
                    <ul className="m-0 list-disc space-y-1 pl-4">
                      <li><strong>Token（子词）</strong>：模型读取文本的最小切分单位，介于字母与整词之间。</li>
                      <li><strong>&lt;UNK&gt;</strong>：词表外未知词（Unknown），子词切分可大幅减少它。</li>
                      <li><strong>Embedding（词向量）</strong>：把整数 ID 映射成连续坐标，让近义词在空间聚簇。</li>
                      <li><strong>余弦相似度</strong>：只看方向夹角，不看向量长短，范围 <MathFormula tex={String.raw`[-1, +1]`} />。</li>
                    </ul>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  如何把人类语言稳稳变成神经网络能做微积分的「语义坐标」？
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                {THEORY_SLIDES.map((s, idx) => (
                  <button
                    key={s.badge}
                    type="button"
                    onClick={() => setSlideIdx(idx)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 font-mono text-xs font-semibold",
                      slideIdx === idx
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    {idx + 1} / 4
                  </button>
                ))}
              </div>
            </header>

            <div className="grid gap-6 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5">
                <span className="inline-block rounded-full bg-[var(--ws-color-primary-soft)] px-3 py-1 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  {THEORY_SLIDES[slideIdx].badge}
                </span>
                <h3 className="m-0 text-lg font-semibold leading-snug text-[var(--ws-color-text)]">
                  {THEORY_SLIDES[slideIdx].title}
                </h3>
                <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                  {THEORY_SLIDES[slideIdx].desc}
                </p>
                <MathFormulaCard
                  label={THEORY_SLIDES[slideIdx].formulaLabel}
                  tex={THEORY_SLIDES[slideIdx].formulaTex}
                  plainExplain={THEORY_SLIDES[slideIdx].formulaExplain}
                  legend={[...THEORY_SLIDES[slideIdx].formulaLegend]}
                />
                <div className="rounded-lg border-l-4 border-[var(--ws-color-primary)] bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                  <strong>课堂要点：</strong>
                  {THEORY_SLIDES[slideIdx].keyTakeaway}
                </div>
              </div>
              <div className="space-y-3 lg:col-span-7">
                <SemanticStarMapSvg
                  selectedWord={labWordA}
                  onSelectWord={(w) => setLabWordA(w)}
                  analogyFormula={{
                    base: slideIdx === 3 ? "北京" : "国王",
                    minus: slideIdx === 3 ? "中国" : "男人",
                    plus: slideIdx === 3 ? "日本" : "女人",
                    result: solveWordAnalogy(
                      slideIdx === 3 ? "北京" : "国王",
                      slideIdx === 3 ? "中国" : "男人",
                      slideIdx === 3 ? "日本" : "女人",
                    ),
                  }}
                />
                <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                  当前点击焦点词「<strong className="text-[var(--ws-color-text)]">{labWordA}</strong>」的 6D 最近邻：{" "}
                  <span className="font-mono text-[var(--ws-color-primary)]">
                    {labNearest.map((n) => `${n.entry.word} (${n.similarity.toFixed(2)})`).join(" · ")}
                  </span>
                </div>
              </div>
            </div>

            <footer className="flex items-center justify-between">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                className="h-9 gap-1 px-3 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>上一页</span>
              </Button>
              {slideIdx < THEORY_SLIDES.length - 1 ? (
                <Button type="button" size="sm" onClick={() => setSlideIdx((i) => i + 1)} className="h-9 gap-1 px-4 text-xs">
                  <span>下一页</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button type="button" size="sm" onClick={() => goStep("experiment")} className="h-9 gap-1 px-4 text-xs font-semibold">
                  <span>进入 ④ 试验探究与词向量星图</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </footer>
          </div>
        )}

        {/* ================= ④ 试验探究 ================= */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    04 · 试验探究（约 12 分钟 · BPE 压缩 + 词向量星图 + Python 真代码）
                  </span>
                  <ConceptTipPopover label="实验操作提示" title="三舞台通关指引" variant="tip">
                    <ol className="m-0 list-decimal space-y-1 pl-4">
                      <li><strong>A 双关卡</strong>：把 <code>strawberry</code> 合并到 <MathFormula tex={String.raw`\le 3`} /> 枚 Token，并分别点亮王室与首都类比。</li>
                      <li><strong>B 星图台</strong>：点星图圆点或下拉挑词，保存 2 组台账自动对比余弦 <MathFormula tex={String.raw`\Delta`} /> 差值。</li>
                      <li><strong>C 代码关</strong>：浏览器内直接运行 Python，完成 3 道核心函数填空。</li>
                    </ol>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  完成双挑战、用算式游走语义星图，再用 Python 手写 BPE 与余弦函数
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("report")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>汇总成果进 ⑤ 小组汇报</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { id: "game" as const, icon: Gamepad2, title: "A. 子词压缩 & 双类比挑战", sub: "≤3 Token + 两组语义加减" },
                { id: "lab" as const, icon: FlaskConical, title: "B. 词向量语义星图 & 余弦台", sub: "自由选词测距 + 类比箭头" },
                { id: "python" as const, icon: Code2, title: "C. 真 Python 代码接管", sub: "3 关 BPE/余弦 + 自由试验场" },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = expTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setExpTab(tab.id)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-4 text-left transition-all",
                      active
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    <Icon className={cn("h-5 w-5 shrink-0", active ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text-tertiary)]")} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">{tab.title}</div>
                      <div className="truncate text-xs text-[var(--ws-color-text-tertiary)]">{tab.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {expTab === "game" && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setChallengeTab("bpe")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "bpe"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 1：把 strawberry 压到 ≤3 个子词 Token {state.bpeChallengeWon ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("analogy")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "analogy"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 2：完成王室与首都两组向量加减类比 {analogyBothWon ? "✓" : ""}
                  </button>
                </div>

                {challengeTab === "bpe" ? (
                  <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：推动 BPE 合并轮数，将 10 个字符的「strawberry」压缩到 ≤ 3 枚子词 Token！
                      </h3>
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)]">
                        <span>压缩比</span>
                        <MathFormula
                          tex={String.raw`r = \frac{10}{${c1Bpe.tokens.length}} = ${c1Bpe.compressionRatio}\times`}
                          className="font-semibold text-[var(--ws-color-primary)]"
                        />
                      </span>
                    </div>
                    <label className="block max-w-md space-y-1">
                      <div className="flex justify-between">
                        <span>BPE 合并次数</span>
                        <span className="font-mono font-bold">{c1Merges} 次（当前 {c1Bpe.tokens.length} 个 Token）</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={1}
                        value={c1Merges}
                        onChange={(e) => setC1Merges(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>
                    <TokenPillStrip tokens={c1Bpe.tokens} showIds />
                    <div
                      className={cn(
                        "rounded-md p-3 font-medium",
                        c1PassingNow
                          ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                          : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {c1PassingNow
                        ? "通关！已把 strawberry 精准收束为 str + aw + berry。"
                        : `当前合并 ${c1Merges} 轮后还剩 ${c1Bpe.tokens.length} 枚 Token（目标 ≤ 3）：哪些高频相邻字母对还可以继续抱团压缩？`}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：分别构造「国王 − 男人 + 女人」与「北京 − 中国 + 日本」两组语义类比并查看 Top-1 命中！
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={c2AnalogyMode === "royalty" ? "default" : "outline"}
                          onClick={() => {
                            setC2AnalogyMode("royalty");
                            setC2Base("国王");
                            setC2Minus("男人");
                            setC2Plus("女人");
                          }}
                          className="h-8 text-xs"
                        >
                          验证 1：国王 − 男人 + 女人 {state.analogyRoyaltyWon ? "✓" : ""}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={c2AnalogyMode === "geo" ? "default" : "outline"}
                          onClick={() => {
                            setC2AnalogyMode("geo");
                            setC2Base("北京");
                            setC2Minus("中国");
                            setC2Plus("日本");
                          }}
                          className="h-8 text-xs"
                        >
                          验证 2：北京 − 中国 + 日本 {state.analogyGeoWon ? "✓" : ""}
                        </Button>
                      </div>
                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2">
                        <MathFormula
                          tex={String.raw`\mathbf{v}_{\text{目标}} = \mathbf{v}(A) - \mathbf{v}(B) + \mathbf{v}(C),\quad w^* = \arg\max_w \cos(\mathbf{v}_{\text{目标}}, \mathbf{v}_w)`}
                          display
                          className="[&_.katex]:text-xs sm:[&_.katex]:text-sm"
                        />
                      </div>
                      {c2AnalogyMode === "none" ? (
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-[var(--ws-color-text-secondary)]">
                          请点击上方「验证 1」或「验证 2」按钮，触发 6D 词向量算式并在右侧星图观察平行位移箭头！
                        </div>
                      ) : (
                        <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3 font-mono">
                          <div className="font-bold text-[var(--ws-color-primary)]">{c2Res.formulaText}</div>
                          {c2Res.topMatches.slice(0, 3).map((m, i) => (
                            <div key={m.entry.word} className="flex justify-between">
                              <span>#{i + 1} {m.entry.word}</span>
                              <span>cos = {m.similarity.toFixed(3)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="lg:col-span-7">
                      <SemanticStarMapSvg
                        analogyFormula={
                          c2AnalogyMode === "none"
                            ? undefined
                            : {
                                base: c2Base,
                                minus: c2Minus,
                                plus: c2Plus,
                                result: c2Res,
                              }
                        }
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {expTab === "lab" && (
              <div className="space-y-4">
                <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ws-color-text)]">余弦距离测算器（点击星图或下拉挑词）</span>
                      <MathFormula
                        tex={String.raw`\cos(\mathbf{a},\mathbf{b}) = \frac{\mathbf{a}\cdot\mathbf{b}}{\|\mathbf{a}\|_2\|\mathbf{b}\|_2}`}
                        className="text-xs text-[var(--ws-color-primary)]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={labWordA}
                        onChange={(e) => setLabWordA(e.target.value)}
                        aria-label="选择词 A"
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1.5"
                      >
                        {WORD_EMBEDDINGS.map((w) => (
                          <option key={w.word} value={w.word}>{w.word}</option>
                        ))}
                      </select>
                      <select
                        value={labWordB}
                        onChange={(e) => setLabWordB(e.target.value)}
                        aria-label="选择词 B"
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1.5"
                      >
                        {WORD_EMBEDDINGS.map((w) => (
                          <option key={w.word} value={w.word}>{w.word}</option>
                        ))}
                      </select>
                    </div>
                    <CosineAngleSvg wordA={labWordA} wordB={labWordB} similarity={labCosine} />
                    <div className="text-[var(--ws-color-text-secondary)]">
                      与「{labWordA}」最近邻：
                      {labNearest.map((n) => `${n.entry.word}(${n.similarity.toFixed(2)})`).join(" · ")}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ws-color-text)]">自定义语义向量算式</span>
                      <MathFormula
                        tex={String.raw`\mathbf{v}(A) - \mathbf{v}(B) + \mathbf{v}(C)`}
                        className="text-xs text-[var(--ws-color-primary)]"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <select
                        value={labBase}
                        onChange={(e) => setLabBase(e.target.value)}
                        aria-label="算式基准词"
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-1.5 py-1"
                      >
                        {WORD_EMBEDDINGS.map((w) => (
                          <option key={w.word} value={w.word}>{w.word}</option>
                        ))}
                      </select>
                      <select
                        value={labMinus}
                        onChange={(e) => setLabMinus(e.target.value)}
                        aria-label="算式减去词"
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-1.5 py-1"
                      >
                        {WORD_EMBEDDINGS.map((w) => (
                          <option key={w.word} value={w.word}>{w.word}</option>
                        ))}
                      </select>
                      <select
                        value={labPlus}
                        onChange={(e) => setLabPlus(e.target.value)}
                        aria-label="算式加上词"
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-1.5 py-1"
                      >
                        {WORD_EMBEDDINGS.map((w) => (
                          <option key={w.word} value={w.word}>{w.word}</option>
                        ))}
                      </select>
                    </div>
                    <div className="rounded bg-[var(--ws-color-primary-soft)] px-3 py-2 font-mono font-bold text-[var(--ws-color-primary)]">
                      {labAnalogy.formulaText}
                    </div>
                    <Button type="button" size="sm" onClick={handleSaveLabLog} className="h-9 w-full gap-1.5 text-xs font-semibold">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>保存算式对照至实验台账</span>
                    </Button>
                  </div>

                  {state.labLogs.length > 0 && (
                    <div className="space-y-1 border-t border-[var(--ws-color-border-secondary)] pt-2">
                      <div className="font-semibold">实验台账（{state.labLogs.length}）</div>
                      <div className="max-h-28 space-y-1 overflow-y-auto">
                        {state.labLogs.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1"
                          >
                            <span className="truncate text-[var(--ws-color-text-secondary)]">{l.summary}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setState((p) => ({
                                  ...p,
                                  labLogs: p.labLogs.filter((x) => x.id !== l.id),
                                }))
                              }
                              className="text-[var(--ws-color-text-tertiary)] hover:text-red-600"
                              aria-label="删除此条台账"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <SemanticStarMapSvg
                    selectedWord={labWordA}
                    onSelectWord={(w) => setLabWordA(w)}
                    analogyFormula={{
                      base: labBase,
                      minus: labMinus,
                      plus: labPlus,
                      result: labAnalogy,
                    }}
                  />
                </div>
              </div>

              <LabLogCompareStrip
                items={labCompareItems}
                title="词向量语义对照（任选两组实验看 Δ 差值）"
                emptyHint="更换 1 组对比词或类比算式并再保存 1 组台账，即可自动对比两组实验的相似度 Δ 差值。"
              />
            </div>
            )}

            {expTab === "python" && (
              <PythonArenaShell
                key={resetEpoch}
                helperName="dl_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo={
                  <span>
                    已同步注入：当前 BPE 结果 <code>CUR_TOKENS</code> 与 6D 词向量辞典 <code>EMBED_DICT</code>
                  </span>
                }
                buildSandboxScript={(code) => {
                  const embedObj = Object.fromEntries(WORD_EMBEDDINGS.map((w) => [w.word, w.vec]));
                  return buildTokenEmbedSandboxScript(exploreBpe.tokens, embedObj, code);
                }}
                runChallengeLabel="用真实 Python 评测我的代码"
                passedLevels={state.passedPythonLevels}
                onPassLevel={(lv) =>
                  setState((prev) => ({
                    ...prev,
                    passedPythonLevels: Array.from(new Set([...prev.passedPythonLevels, lv])).sort(),
                  }))
                }
                consoleRightMeta="浏览器 Python 自动批改"
              />
            )}
          </div>
        )}

        {/* ================= ⑤ 小组汇报与微检验 ================= */}
        {step === "report" && (
          <ReportStepShell
            courseBadge="人工智能基础 · 深度学习与大模型 · 第 5 课"
            lessonTitle="为什么大模型总数错单词字母？（Token 分词 & 词向量）"
            cards={reportCards}
            sectionLabels={[
              "1. Token 视野差异：BPE 子词切分怎样解释大模型拼写和数字母错误？",
              "2. 词向量空间：余弦相似度与类比算式揭示了什么几何含义？",
              "3. 词表大小与大模型计算/费用权衡的工程思考",
            ]}
            sectionPlaceholders={[
              "解释 strawberry 变成 str+aw+berry 对模型造成了什么视觉遮挡...",
              "记录你们组在星图与算式台上实测的余弦距离和类比结果...",
              "思考过短与过长词表分别对算力和未知生僻词的影响...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={handleGenerateAutoDraft}
            quizQuestions={TOKEN_EMBED_QUIZ_QUESTIONS}
            quizAnswers={state.quizAnswers}
            onSelectQuizAnswer={(qid, optKey) =>
              setState((prev) => ({
                ...prev,
                quizAnswers: { ...prev.quizAnswers, [qid]: optKey },
              }))
            }
            lessonCompleted={Boolean(completed)}
            onMarkLessonComplete={onMarkComplete}
            onJumpStep={(target, subTab) => goStep(target, subTab)}
          />
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-2 text-xs text-[var(--ws-color-text-tertiary)]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
          <span>第 5 课 · BPE 子词切分与 6D 词向量检索全在浏览器实时计算</span>
        </div>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem(STORAGE_KEY);
            setState(DEFAULT_STATE);
            setIntroWord("strawberry");
            setExpText("strawberry");
            setExpMerges(0);
            setSlideIdx(0);
            setExpTab("game");
            setChallengeTab("bpe");
            setC1Merges(1);
            setC2AnalogyMode("none");
            setC2Base("国王");
            setC2Minus("男人");
            setC2Plus("女人");
            setLabWordA("苹果");
            setLabWordB("草莓");
            setLabBase("北京");
            setLabMinus("中国");
            setLabPlus("日本");
            setResetEpoch((n) => n + 1);
            showMessage.info("已清空第 5 课本地记录");
          }}
          className="inline-flex items-center gap-1 hover:text-[var(--ws-color-text)]"
        >
          <RotateCcw className="h-3 w-3" />
          <span>重置本课状态</span>
        </button>
      </footer>
    </div>
  );
};
