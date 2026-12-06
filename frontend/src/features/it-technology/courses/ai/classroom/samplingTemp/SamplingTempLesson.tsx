import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  Dices,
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
import { SamplingDiceRollerCard } from "./SamplingDiceRollerCard";
import {
  GreedyVsSampleTreeSvg,
  LogitProbBarSvg,
  NucleusCompareSvg,
  TempEntropyCurveSvg,
} from "./SamplingTempCanvas";
import {
  computeSamplingDistribution,
  generateContinuation,
  SAMPLING_PROMPTS,
  SAMPLING_TEMP_QUIZ_QUESTIONS,
  type SamplingPromptId,
} from "./samplingTempEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface SamplingTempLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed?: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface SamplingLabLog {
  id: string;
  timestamp: string;
  summary: string;
  entropy: number;
  top1Prob: number;
  effectiveVocabSize: number;
}

interface PersistedSamplingState {
  introTriedTemps: number[];
  challenge1Won: boolean;
  challenge2Won: boolean;
  exploreNote: string;
  labLogs: SamplingLabLog[];
  passedPythonLevels: number[];
  quizAnswers: Record<string, string>;
  reportDraft: ClassroomReportDraft;
}

const STORAGE_KEY = "wangsh_ai_sampling_temp_classroom_v1";

const CORE_QUESTION =
  "大模型明明只是在预测下一个词的概率分布，为什么调温度 T 和 Top-K/Top-P 会让它在「死板复读」与「胡言乱语」之间剧烈切换？";

const DEFAULT_STATE: PersistedSamplingState = {
  introTriedTemps: [0.8],
  challenge1Won: false,
  challenge2Won: false,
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

function loadState(): PersistedSamplingState {
  const parsed = readStorageJson<Partial<PersistedSamplingState> | null>(STORAGE_KEY, null);
  if (!parsed || typeof parsed !== "object") return DEFAULT_STATE;
  return {
    ...DEFAULT_STATE,
    ...parsed,
    introTriedTemps: Array.isArray(parsed.introTriedTemps)
      ? parsed.introTriedTemps
      : DEFAULT_STATE.introTriedTemps,
    labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
    passedPythonLevels: Array.isArray(parsed.passedPythonLevels)
      ? parsed.passedPythonLevels
      : [],
    quizAnswers: parsed.quizAnswers ?? {},
    reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
  };
}

const INTRO_TEMP_PRESETS = [
  {
    temp: 0.1,
    badge: "T = 0.1 · 极低温",
    title: "死板复读机",
    desc: "几乎锁死最高分词，多次抽签结果一致。",
  },
  {
    temp: 0.8,
    badge: "T = 0.8 · 黄金平衡",
    title: "灵动自然派",
    desc: "兼顾主干常识与表达变化，续写自然。",
  },
  {
    temp: 2.2,
    badge: "T = 2.2 · 超高温",
    title: "放飞胡说态",
    desc: "压平分差，低分荒诞词混入抽奖池。",
  },
] as const;

const THEORY_SLIDES = [
  {
    badge: "原理 1 · 自回归下一词接龙",
    title: "每步循环「算分 → 抽签 → 拼回上文」",
    desc: "模型给候选词打出原始分 logit，归一化成概率后抽签选 1 词，拼回末尾继续预测。",
    keyTakeaway: "同题多次回答不同，源于概率抽签的可控随机性，而非模型忘记答案。",
    formulaLabel: "自回归条件概率链式法则",
    formulaTex: String.raw`P(w_1, w_2, \dots, w_t) = \prod_{k=1}^{t} P(w_k \mid w_{<k})`,
    formulaExplain: "整段回复的概率等于每一步在已有上文条件下选出下一个词的概率连乘，因此每一步采样都会影响后续走向。",
    formulaLegend: [
      { tex: String.raw`w_k`, meaning: "第 k 步生成出的词元（Token）" },
      { tex: String.raw`w_{<k}`, meaning: "第 k 步之前已有的全部上下文词元" },
      { tex: String.raw`P(w_k \mid w_{<k})`, meaning: "给定上文后，当前步抽中词 w_k 的条件概率" },
    ],
  },
  {
    badge: "原理 2 · 控温公式 softmax(z / T)",
    title: "指数放大前先除以温度 T：低温拉差距，高温抹差距",
    desc: "T < 1 会放大分差形成赢家通吃；T > 1 会压扁分布，让长尾冷门词概率抬头。",
    keyTakeaway: "仅调高或调低 T 不会把长尾概率清零，高温下低分词仍可能中签。",
    formulaLabel: "温度缩放 Softmax 概率分布",
    formulaTex: String.raw`P_T(w_i) = \frac{\exp(z_i / T)}{\sum_{j=1}^{V} \exp(z_j / T)}`,
    formulaExplain: "先把每个候选词的原始得分 z_i 除以温度 T 再做指数归一化：T 越小，最高分越一家独大；T 越大，所有词越趋近均分。",
    formulaLegend: [
      { tex: String.raw`z_i`, meaning: "模型为第 i 个候选词打出的原始得分（Logit）" },
      { tex: String.raw`T > 0`, meaning: "温度参数（T→0 近似贪心，T>1 分布变平）" },
      { tex: String.raw`V`, meaning: "候选词表大小（本课演示池为 8 个词）" },
    ],
  },
  {
    badge: "原理 3 · Top-K 固定名额 vs Top-P 核采样",
    title: "先控温，再用 Top-K / Top-P 物理剪掉荒诞长尾",
    desc: "Top-K 固定保留前 K 名；Top-P 按概率累加达阈值 p 即截断，并把留下来的词重归一化。",
    keyTakeaway: "工程常用 Top-P = 0.90 作为安全网：既保表达丰富，又彻底清零荒诞尾部。",
    formulaLabel: "Top-P 核采样截断与重归一化",
    formulaTex: String.raw`V^{(p)} = \min\Bigl\{V' \subseteq V : \sum_{w \in V'} P_T(w) \ge p\Bigr\},\quad \tilde{P}(w_i) = \frac{P_T(w_i)}{\sum_{w \in V^{(p)}} P_T(w)}`,
    formulaExplain: "把候选词按概率从大到小排队累加，刚凑够目标概率 p 就画线截断，线外全部归零，线内按比例放大回总和 100%。",
    formulaLegend: [
      { tex: String.raw`V^{(p)}`, meaning: "满足累计概率不低于 p 的最小核心候选词集合" },
      { tex: String.raw`p \in (0, 1]`, meaning: "核采样阈值（例如 0.85 或 0.90）" },
      { tex: String.raw`\tilde{P}(w_i)`, meaning: "截断并重新归一化后的最终抽签概率" },
    ],
  },
  {
    badge: "原理 4 · 工程分场景选温规范",
    title: "按任务定温：写代码用低温保稳，创作调中温保灵动",
    desc: "解题与代码追求确定性，需低 T 严截断；写作与脑暴需适中分布熵，避免模板复读。",
    keyTakeaway: "真实应用常按场景分接口配参，用分布熵 H 监控输出是死板还是失控。",
    formulaLabel: "归一化信息熵（分布随机度指标）",
    formulaTex: String.raw`H_{\text{norm}} = -\frac{1}{\ln V}\sum_{i=1}^{V} \tilde{P}(w_i)\ln \tilde{P}(w_i) \in [0, 1]`,
    formulaExplain: "归一化熵把分布的不确定性压缩到 0 到 1：接近 0 表示几乎确定只选 1 个词，接近 1 表示每个候选词机会差不多。",
    formulaLegend: [
      { tex: String.raw`\tilde{P}(w_i)`, meaning: "经过控温与截断后的第 i 词最终概率" },
      { tex: String.raw`\ln V`, meaning: "均匀分布的最大熵，用于把指标归一到 [0, 1]" },
      { tex: String.raw`H_{\text{norm}}`, meaning: "越低越稳健，越高越随机发散" },
    ],
  },
] as const;

const ENGINEERING_SCENARIOS = [
  {
    scene: "数学证明 / 代码生成",
    params: "T = 0.1–0.2 · K = 2 · P = 0.85",
    goal: "锁定唯一正解与严格语法",
  },
  {
    scene: "校园问答 / 翻译",
    params: "T = 0.5–0.7 · K = 4 · P = 0.90",
    goal: "事实准确且句式自然",
  },
  {
    scene: "科幻小说 / 创意命名",
    params: "T = 0.8–1.1 · K = 5 · P = 0.92",
    goal: "激发联想并挡住噪音词",
  },
  {
    scene: "反面案例（失控发散）",
    params: "T ≥ 1.8 · K = 8 · P = 1.00",
    goal: "长尾噪音大涨，语意崩坏",
  },
] as const;

function formatCutReasonText(reason: string): string {
  if (reason === "kept") return "保留在候选池";
  if (reason === "top_k") return "超出 Top-K 名额截断";
  if (reason === "top_p") return "超出 Top-P 累计核阈值截断";
  return "同时被 Top-K 与 Top-P 截断";
}

export const SamplingTempLesson: React.FC<SamplingTempLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PersistedSamplingState>(() => loadState());

  // Step 1 情景引入
  const [introPromptId, setIntroPromptId] = useState<SamplingPromptId>("campus_rain");
  const [introTemp, setIntroTemp] = useState<number>(0.8);
  const [introSeed, setIntroSeed] = useState<number>(11);

  // Step 2 小组探究
  const [expPromptId, setExpPromptId] = useState<SamplingPromptId>("campus_rain");
  const [expTemp, setExpTemp] = useState<number>(0.8);
  const [expTopK, setExpTopK] = useState<number>(8);
  const [expTopP, setExpTopP] = useState<number>(1.0);
  const [expSelectedTokenIdx, setExpSelectedTokenIdx] = useState<number>(0);

  // Step 3 理论讲解
  const [slideIdx, setSlideIdx] = useState<number>(0);
  const [theoryTopK, setTheoryTopK] = useState<number>(4);
  const [theoryTopP, setTheoryTopP] = useState<number>(0.85);

  // Step 4 试验探究
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"math" | "scifi">("math");

  // 关卡 1：math_exam 从 T=2.2 救回稳健输出
  const [c1Temp, setC1Temp] = useState<number>(2.2);
  const [c1TopK, setC1TopK] = useState<number>(8);
  const [c1TopP, setC1TopP] = useState<number>(1.0);

  // 关卡 2：sci_story 灵动但防胡说分布
  const [c2Temp, setC2Temp] = useState<number>(1.8);
  const [c2TopK, setC2TopK] = useState<number>(8);
  const [c2TopP, setC2TopP] = useState<number>(1.0);
  const [c2Seed, setC2Seed] = useState<number>(23);

  // 全景实验室
  const [labPromptId, setLabPromptId] = useState<SamplingPromptId>("campus_rain");
  const [labTemp, setLabTemp] = useState<number>(0.8);
  const [labTopK, setLabTopK] = useState<number>(5);
  const [labTopP, setLabTopP] = useState<number>(0.9);
  const [labSeed, setLabSeed] = useState<number>(42);
  const [pythonResetNonce, setPythonResetNonce] = useState<number>(0);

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

  // Step 1 计算
  const introDist = useMemo(
    () =>
      computeSamplingDistribution(introPromptId, {
        temperature: introTemp,
        topK: 8,
        topP: 1.0,
      }),
    [introPromptId, introTemp],
  );
  const introCont = useMemo(
    () =>
      generateContinuation(
        introPromptId,
        { temperature: introTemp, topK: 8, topP: 1.0 },
        introSeed,
      ),
    [introPromptId, introTemp, introSeed],
  );

  // Step 2 计算
  const exploreDist = useMemo(
    () =>
      computeSamplingDistribution(expPromptId, {
        temperature: expTemp,
        topK: expTopK,
        topP: expTopP,
      }),
    [expPromptId, expTemp, expTopK, expTopP],
  );
  const exploreSelectedItem =
    exploreDist.items.find((it) => it.index === expSelectedTokenIdx) ?? exploreDist.items[0];

  // Step 4 关卡计算
  const c1Dist = useMemo(
    () =>
      computeSamplingDistribution("math_exam", {
        temperature: c1Temp,
        topK: c1TopK,
        topP: c1TopP,
      }),
    [c1Temp, c1TopK, c1TopP],
  );
  const c1Cont = useMemo(
    () =>
      generateContinuation(
        "math_exam",
        { temperature: c1Temp, topK: c1TopK, topP: c1TopP },
        17,
      ),
    [c1Temp, c1TopK, c1TopP],
  );
  const c1PassingNow =
    c1Temp <= 0.8 && c1Dist.top1Prob >= 0.85 && c1Dist.effectiveVocabSize <= 3;

  const c2Dist = useMemo(
    () =>
      computeSamplingDistribution("sci_story", {
        temperature: c2Temp,
        topK: c2TopK,
        topP: c2TopP,
      }),
    [c2Temp, c2TopK, c2TopP],
  );
  const c2Cont = useMemo(
    () =>
      generateContinuation(
        "sci_story",
        { temperature: c2Temp, topK: c2TopK, topP: c2TopP },
        c2Seed,
      ),
    [c2Temp, c2TopK, c2TopP, c2Seed],
  );
  const c2PassingNow =
    c2Dist.top1Prob >= 0.35 && c2Dist.top1Prob <= 0.72 && c2Dist.tailKeptCount === 0;

  useEffect(() => {
    if (c1PassingNow) {
      setState((prev) => (prev.challenge1Won ? prev : { ...prev, challenge1Won: true }));
    }
  }, [c1PassingNow]);

  useEffect(() => {
    if (c2PassingNow) {
      setState((prev) => (prev.challenge2Won ? prev : { ...prev, challenge2Won: true }));
    }
  }, [c2PassingNow]);

  // Step 4 实验室
  const labDist = useMemo(
    () =>
      computeSamplingDistribution(labPromptId, {
        temperature: labTemp,
        topK: labTopK,
        topP: labTopP,
      }),
    [labPromptId, labTemp, labTopK, labTopP],
  );
  const labCont = useMemo(
    () =>
      generateContinuation(
        labPromptId,
        { temperature: labTemp, topK: labTopK, topP: labTopP },
        labSeed,
      ),
    [labPromptId, labTemp, labTopK, labTopP, labSeed],
  );

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => ({
        id: l.id,
        label: l.summary,
        metrics: [
          {
            label: "Top-1 概率",
            value: Number((l.top1Prob * 100).toFixed(1)),
            unit: "%",
            decimals: 1,
          },
          {
            label: "归一化熵 H",
            value: Number(l.entropy.toFixed(2)),
            decimals: 2,
          },
          {
            label: "有效词表",
            value: l.effectiveVocabSize,
            unit: " 词",
            decimals: 0,
          },
        ],
      })),
    [state.labLogs],
  );

  const handleSaveLabLog = () => {
    const entry: SamplingLabLog = {
      id: `SAMP-LOG-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary: `${labDist.prompt.shortLabel} · T=${labTemp.toFixed(1)} · K=${labTopK} · P=${labTopP.toFixed(2)}`,
      entropy: labDist.normalizedEntropy,
      top1Prob: labDist.top1Prob,
      effectiveVocabSize: labDist.effectiveVocabSize,
    };
    setState((prev) => ({ ...prev, labLogs: [entry, ...prev.labLogs].slice(0, 12) }));
    showMessage.success(
      `已保存配置到台账：Top-1 ${(entry.top1Prob * 100).toFixed(1)}%，熵 ${entry.entropy.toFixed(2)}`,
    );
  };

  // Python 3 关 + 3 套沙箱
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "实现带温度缩放的 softmax_with_temp",
        goal: "先将每个 logit 除以温度 temp 并减去最大值防溢出，再指数归一化为总和 1.0 的概率列表。",
        targetHint:
          "思路：① 用列表推导式把 logits 中每个原始分除以温度系数；② 为防指数溢出，先减去缩放后的最大值 m，再逐项调用 math.exp 求自然指数。",
        blankCode: [
          "# 【挑战 1】实现带温度系数 temp 缩放的 Softmax 概率分布",
          "import math",
          "",
          "def softmax_with_temp(logits, temp):",
          "    # 填空①：先把每个原始得分除以温度 temp",
          "    scaled = ___",
          "    m = max(scaled)",
          "    # 填空②：对减去最大值 m 后的分数逐个求 exp",
          "    exps = ___",
          "    total = sum(exps)",
          "    return [e / total for e in exps]",
          "",
        ].join("\n"),
        solutionCode: [
          "import math",
          "",
          "def softmax_with_temp(logits, temp):",
          "    scaled = [z / temp for z in logits]",
          "    m = max(scaled)",
          "    exps = [math.exp(v - m) for v in scaled]",
          "    total = sum(exps)",
          "    return [e / total for e in exps]",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "p_cold = softmax_with_temp([4.0, 2.0, 0.0], 0.2)",
            "p_hot = softmax_with_temp([4.0, 2.0, 0.0], 2.0)",
            "assert abs(sum(p_cold) - 1.0) < 1e-6 and abs(sum(p_hot) - 1.0) < 1e-6",
            "assert p_cold[0] > 0.99 and p_hot[0] < 0.70 and p_hot[2] > p_cold[2]",
            'print("T=0.2 低温分布:", [round(x, 4) for x in p_cold])',
            'print("T=2.0 高温分布:", [round(x, 4) for x in p_hot])',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "实现 Top-K 截断与重归一化 apply_top_k",
        goal: "只保留概率最高的前 k 个候选词，其余位置清零后重新归一化使总和仍等于 1.0。",
        targetHint:
          "思路：① order 已按概率降序排列下标，截取前 k 个下标并转为集合便于判断；② 将过滤后保留的概率求和作为重归一化分母。",
        blankCode: [
          "# 【挑战 2】保留概率最高的前 k 个词元并重归一化",
          "def apply_top_k(probs, k):",
          "    order = sorted(range(len(probs)), key=lambda i: probs[i], reverse=True)",
          "    # 填空①：截取前 k 个排名的下标集合",
          "    kept = ___",
          "    filtered = [probs[i] if i in kept else 0.0 for i in range(len(probs))]",
          "    # 填空②：对留下的概率做重归一化（总和回到 1.0）",
          "    total = ___",
          "    return [p / total for p in filtered]",
          "",
        ].join("\n"),
        solutionCode: [
          "def apply_top_k(probs, k):",
          "    order = sorted(range(len(probs)), key=lambda i: probs[i], reverse=True)",
          "    kept = set(order[:k])",
          "    filtered = [probs[i] if i in kept else 0.0 for i in range(len(probs))]",
          "    total = sum(filtered)",
          "    return [p / total for p in filtered]",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "res = apply_top_k([0.5, 0.3, 0.15, 0.05], 2)",
            "assert abs(sum(res) - 1.0) < 1e-6",
            "assert abs(res[0] - 0.625) < 1e-6 and abs(res[1] - 0.375) < 1e-6",
            "assert res[2] == 0.0 and res[3] == 0.0",
            'print("Top-2 截断结果:", [round(x, 4) for x in res])',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "实现核采样截断 apply_top_p",
        goal: "按概率从高到低累加，首次达到或超过阈值 top_p 时停止纳新（至少保留第 1 名），其余清零并重归一化。",
        targetHint:
          "思路：① 核采样至少保留概率第 1 名，或当已累计概率仍低于阈值 top_p（可留极小浮点容差）时继续纳入；② 每纳入一个词元，把它的概率累加到累计变量。",
        blankCode: [
          "# 【挑战 3】实现核采样（Nucleus Sampling）截断与重归一化",
          "def apply_top_p(probs, top_p):",
          "    order = sorted(range(len(probs)), key=lambda i: probs[i], reverse=True)",
          "    kept = set()",
          "    cum = 0.0",
          "    for rank, idx in enumerate(order):",
          "        # 填空①：第 1 名必留，或累计概率未达 top_p 时继续纳入候选核",
          "        if ___:",
          "            kept.add(idx)",
          "            # 填空②：把当前词的概率累加到 cum",
          "            ___",
          "        else:",
          "            break",
          "    filtered = [probs[i] if i in kept else 0.0 for i in range(len(probs))]",
          "    total = sum(filtered)",
          "    return [p / total for p in filtered]",
          "",
        ].join("\n"),
        solutionCode: [
          "def apply_top_p(probs, top_p):",
          "    order = sorted(range(len(probs)), key=lambda i: probs[i], reverse=True)",
          "    kept = set()",
          "    cum = 0.0",
          "    for rank, idx in enumerate(order):",
          "        if rank == 0 or cum < top_p - 1e-9:",
          "            kept.add(idx)",
          "            cum += probs[idx]",
          "        else:",
          "            break",
          "    filtered = [probs[i] if i in kept else 0.0 for i in range(len(probs))]",
          "    total = sum(filtered)",
          "    return [p / total for p in filtered]",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "r1 = apply_top_p([0.60, 0.25, 0.10, 0.05], 0.80)",
            "assert abs(sum(r1) - 1.0) < 1e-6",
            "assert abs(r1[0] - 0.60 / 0.85) < 1e-6 and abs(r1[1] - 0.25 / 0.85) < 1e-6",
            "assert r1[2] == 0.0 and r1[3] == 0.0",
            "r2 = apply_top_p([0.92, 0.05, 0.03], 0.85)",
            "assert abs(r2[0] - 1.0) < 1e-6 and r2[1] == 0.0 and r2[2] == 0.0",
            'print("核采样 P=0.80:", [round(x, 4) for x in r1])',
            'print("独大分布 P=0.85:", [round(x, 4) for x in r2])',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "inspect_sampling_state",
        label: "打印当前实验台 SAMPLING_STATE 的概率与截断明细",
        code: [
          "# 已同步注入当前实验台配置 SAMPLING_STATE",
          'print(f"开头语境: {SAMPLING_STATE[\'promptText\']}")',
          'print(f"参数: T={SAMPLING_STATE[\'temperature\']}, Top-K={SAMPLING_STATE[\'topK\']}, Top-P={SAMPLING_STATE[\'topP\']}")',
          'print(f"归一化熵 = {SAMPLING_STATE[\'normalizedEntropy\']:.3f}")',
          "for tok, z, p, keep in zip(",
          "    SAMPLING_STATE['tokens'],",
          "    SAMPLING_STATE['logits'],",
          "    SAMPLING_STATE['probs'],",
          "    SAMPLING_STATE['kept'],",
          "):",
          '    flag = "保留" if keep else "截断"',
          '    print(f"  {tok:6s} | logit={z:5.2f} | 终概率={p*100:5.1f}% | {flag}")',
          "",
        ].join("\n"),
      },
      {
        id: "sweep_temp_entropy",
        label: "对比当前 LOGITS 在 T=0.1 / 0.8 / 2.2 三档下的熵变",
        code: [
          "import math",
          "logits = SAMPLING_STATE['logits']",
          "tokens = SAMPLING_STATE['tokens']",
          "def run_softmax(zs, temp):",
          "    s = [z / temp for z in zs]",
          "    m = max(s)",
          "    e = [math.exp(v - m) for v in s]",
          "    tot = sum(e)",
          "    return [v / tot for v in e]",
          "for temp in (0.1, 0.8, 2.2):",
          "    probs = run_softmax(logits, temp)",
          "    ent = -sum(p * math.log(p) for p in probs if p > 1e-12) / math.log(len(probs))",
          '    print(f"T={temp:.1f} -> Top1({tokens[0]})={probs[0]*100:5.1f}% | 末位({tokens[-1]})={probs[-1]*100:4.1f}% | 熵={ent:.3f}")',
          "",
        ].join("\n"),
      },
      {
        id: "simulate_5_draws",
        label: "用当前配置连续抽签 5 次观察分布稳定性",
        code: [
          "import random",
          "random.seed(2026)",
          "tokens = SAMPLING_STATE['tokens']",
          "probs = SAMPLING_STATE['probs']",
          "counts = {tok: 0 for tok in tokens}",
          "for _ in range(5):",
          "    pick = random.choices(tokens, weights=probs, k=1)[0]",
          "    counts[pick] += 1",
          "    print('抽中:', pick)",
          'print("5 次抽签命中统计:", {k: v for k, v in counts.items() if v > 0})',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const introComparedCount = state.introTriedTemps.length;
  const bothChallengesWon = state.challenge1Won && state.challenge2Won;

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 三档温度对比",
      value: introComparedCount >= 3 ? "三档全对比 ✓" : `已试 ${introComparedCount}/3 档`,
      sub: "T=0.1 死板 / T=0.8 灵动 / T=2.2 胡说",
      highlight: introComparedCount >= 3,
      jumpLabel: introComparedCount < 3 ? "去试温度 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 稳健与创作双关",
      value: `${state.challenge1Won ? "数学✓" : "数学○"} · ${state.challenge2Won ? "科幻✓" : "科幻○"}`,
      sub: "数学保稳 + 太空校园灵动截断",
      highlight: bothChallengesWon,
      jumpLabel: !bothChallengesWon ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 采样参数台账",
      value: state.labLogs.length > 0 ? `熵 ${state.labLogs[0].entropy.toFixed(2)}` : "未记台账",
      sub: `已保存 ${state.labLogs.length} 组 T/K/P 对比记录`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去试验 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "控温 Softmax / Top-K / Top-P 核采样",
      highlight: state.passedPythonLevels.length >= 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const handleGenerateAutoDraft = (): ClassroomReportDraft => {
    const triedTempsText =
      state.introTriedTemps.length > 0
        ? state.introTriedTemps
            .slice()
            .sort((a, b) => a - b)
            .map((t) => `T=${t.toFixed(1)}`)
            .join("、")
        : "尚未切换对比";

    const section1 = [
      `【实测数据】情景体验已测试温度：${triedTempsText}（${introComparedCount}/3 档）；当前「${introDist.prompt.shortLabel}」在 T=${introTemp.toFixed(1)} 下 Top-1 占比 ${(introDist.top1Prob * 100).toFixed(1)}%、归一化熵=${introDist.normalizedEntropy.toFixed(2)}。`,
      "【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）",
    ].join("\n");

    const expRecords: string[] = [
      `双关挑战：数学保稳 ${state.challenge1Won ? "已通关" : "未通关"}（当前 T=${c1Temp.toFixed(1)}、Top-1=${(c1Dist.top1Prob * 100).toFixed(1)}%、有效词表=${c1Dist.effectiveVocabSize}），科幻创作 ${state.challenge2Won ? "已通关" : "未通关"}（当前 Top-1=${(c2Dist.top1Prob * 100).toFixed(1)}%、尾部残留=${c2Dist.tailKeptCount}）`,
    ];
    if (state.labLogs.length > 0) {
      const latest = state.labLogs[0];
      const oldest = state.labLogs[state.labLogs.length - 1];
      expRecords.push(
        state.labLogs.length >= 2
          ? `实验台账共 ${state.labLogs.length} 组（首组「${oldest.summary}」Top-1=${(oldest.top1Prob * 100).toFixed(1)}%/熵=${oldest.entropy.toFixed(2)}；最新「${latest.summary}」Top-1=${(latest.top1Prob * 100).toFixed(1)}%/熵=${latest.entropy.toFixed(2)}）`
          : `实验台账已记录 1 组（${latest.summary}，Top-1=${(latest.top1Prob * 100).toFixed(1)}%、熵=${latest.entropy.toFixed(2)}、有效词表=${latest.effectiveVocabSize}）`,
      );
    } else {
      expRecords.push(
        `实验室当前配置「${labDist.prompt.shortLabel}」T=${labTemp.toFixed(1)}/K=${labTopK}/P=${labTopP.toFixed(2)}，Top-1=${(labDist.top1Prob * 100).toFixed(1)}%、熵=${labDist.normalizedEntropy.toFixed(2)}、有效词表=${labDist.effectiveVocabSize}`,
      );
    }
    if (state.passedPythonLevels.length > 0) {
      expRecords.push(`Python 已通关第 ${state.passedPythonLevels.join("、")} 关`);
    }
    if (state.exploreNote.trim()) {
      expRecords.push(`小组探究笔记：「${state.exploreNote.trim()}」`);
    }

    const section2 = [
      `【实测数据】${expRecords.join("；")}。`,
      "【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）",
    ].join("\n");

    const section3 = [
      `【实测数据】数学题实测参数 T=${c1Temp.toFixed(1)}/K=${c1TopK}/P=${c1TopP.toFixed(2)}，科幻题实测参数 T=${c2Temp.toFixed(1)}/K=${c2TopK}/P=${c2TopP.toFixed(2)}，实验室已保存 ${state.labLogs.length} 组对照方案。`,
      "【我们的结论】：（请结合上述数据，用 1～2 句话写出代码/问答/创作场景的参数建议与依据）",
    ].join("\n");

    return {
      groupName: state.reportDraft.groupName || "温度采样探究组",
      members: state.reportDraft.members,
      section1,
      section2,
      section3,
    };
  };

  const handleResetLesson = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState({
      ...DEFAULT_STATE,
      introTriedTemps: [...DEFAULT_STATE.introTriedTemps],
      labLogs: [],
      passedPythonLevels: [],
      quizAnswers: {},
      reportDraft: { ...DEFAULT_STATE.reportDraft },
    });
    setIntroPromptId("campus_rain");
    setIntroTemp(0.8);
    setIntroSeed(11);
    setExpPromptId("campus_rain");
    setExpTemp(0.8);
    setExpTopK(8);
    setExpTopP(1.0);
    setExpSelectedTokenIdx(0);
    setSlideIdx(0);
    setTheoryTopK(4);
    setTheoryTopP(0.85);
    setC1Temp(2.2);
    setC1TopK(8);
    setC1TopP(1.0);
    setC2Temp(1.8);
    setC2TopK(8);
    setC2TopP(1.0);
    setC2Seed(23);
    setLabPromptId("campus_rain");
    setLabTemp(0.8);
    setLabTopK(5);
    setLabTopP(0.9);
    setLabSeed(42);
    setPythonResetNonce((n) => n + 1);
    showMessage.info("已清空第 7 课本地记录");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildAiLessonWorksheet("sampling-temp", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: SAMPLING_TEMP_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
          extraRecords: [
            { label: "三档温度对比", value: `${introComparedCount}/3 档` },
            {
              label: "数学保稳与科幻创作双关",
              value: `${state.challenge1Won ? "数学✓" : "数学○"} · ${state.challenge2Won ? "科幻✓" : "科幻○"}`,
            },
            ...state.labLogs.map((l) => ({
              label: `台账 ${l.timestamp} (${l.summary})`,
              value: `Top-1 ${(l.top1Prob * 100).toFixed(1)}% / 有效词表 ${l.effectiveVocabSize} / 熵 ${l.entropy.toFixed(2)}`,
            })),
          ],
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 7 课 · 文字接龙 &amp; 温度采样
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  01 · 情景引入（约 4 分钟 · T=0.1 死板复读 vs T=2.2 放飞胡说）
                </span>
                <ConceptTipPopover label="为什么叫「温度」？" title="采样温度 T 的物理比喻" variant="help">
                  <p className="m-0">
                    借用热力学中的玻尔兹曼分布：<strong>低温</strong>分子安静排列，模型只挑最稳的头号词；<strong>高温</strong>热运动剧烈，冷门词也有机会跳进输出。
                  </p>
                </ConceptTipPopover>
              </div>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                为什么有时像死板复读机，有时却一本正经胡说？
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                切换三档温度并连点「再抽签接龙一次」，对比候选概率柱与续写波动。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <div className="space-y-1.5">
                  <div className="font-semibold text-[var(--ws-color-text)]">选择体验句子开头</div>
                  <div className="flex flex-wrap gap-1.5">
                    {SAMPLING_PROMPTS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setIntroPromptId(p.id)}
                        className={cn(
                          "rounded-md border px-2.5 py-1.5 font-medium transition-colors",
                          introPromptId === p.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {p.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-[var(--ws-color-text)]">一键切换三档采样温度</div>
                  {INTRO_TEMP_PRESETS.map((preset) => {
                    const active = Math.abs(introTemp - preset.temp) < 0.05;
                    return (
                      <button
                        key={preset.temp}
                        type="button"
                        onClick={() => {
                          setIntroTemp(preset.temp);
                          setState((prev) => ({
                            ...prev,
                            introTriedTemps: prev.introTriedTemps.includes(preset.temp)
                              ? prev.introTriedTemps
                              : [...prev.introTriedTemps, preset.temp],
                          }));
                        }}
                        className={cn(
                          "w-full rounded-lg border p-3 text-left transition-colors",
                          active
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
                        )}
                      >
                        <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                          <span>
                            {preset.badge} · {preset.title}
                          </span>
                          {state.introTriedTemps.includes(preset.temp) && (
                            <span className="font-mono text-xs text-[var(--ws-color-success)]">
                              已体验 ✓
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[var(--ws-color-text-secondary)]">{preset.desc}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ws-color-text)]">
                      当前 4 步接龙成品（Seed #{introSeed}）
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setIntroSeed((s) => s + 1)}
                      className="h-7 gap-1 px-2.5 text-xs"
                    >
                      <Dices className="h-3.5 w-3.5" />
                      <span>再抽签接龙一次</span>
                    </Button>
                  </div>
                  <p className="m-0 rounded-md bg-[var(--ws-color-surface)] p-2.5 text-sm leading-relaxed text-[var(--ws-color-text)]">
                    <span className="text-[var(--ws-color-text-secondary)]">
                      {introDist.prompt.promptText.replace(/\.\.\.$/, "")}
                    </span>
                    {introCont.steps.map((st) => (
                      <span
                        key={st.stepIndex}
                        className={cn(
                          "mx-0.5 inline rounded px-1 font-semibold",
                          st.chosen.category === "tail"
                            ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                            : "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
                        )}
                      >
                        {st.chosen.token}
                      </span>
                    ))}
                  </p>
                  <div className="text-[var(--ws-color-text-tertiary)]">
                    {introTemp <= 0.2
                      ? `Top-1 ${(introDist.top1Prob * 100).toFixed(1)}% · 熵 ${introDist.normalizedEntropy.toFixed(2)}：连点抽签看结果是否锁定？`
                      : introTemp >= 1.8
                        ? `Top-1 ${(introDist.top1Prob * 100).toFixed(1)}% · 熵 ${introDist.normalizedEntropy.toFixed(2)}：留意红色长尾词中签。`
                        : `Top-1 ${(introDist.top1Prob * 100).toFixed(1)}% · 熵 ${introDist.normalizedEntropy.toFixed(2)}：连点抽签看换词幅度。`}
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => goStep("explore")}
                  className="h-10 w-full gap-1.5 text-xs font-semibold"
                >
                  <span>带着疑问进入 ② 小组探究（Temperature × Top-K × Top-P）</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-4 lg:col-span-7">
                <LogitProbBarSvg result={introDist} />
                <GreedyVsSampleTreeSvg continuation={introCont} />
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
                    02 · 小组探究（约 8 分钟 · Temperature × Top-K × Top-P 概率重排透视台）
                  </span>
                  <ConceptTipPopover label="三道阀门怎么分工？" title="Temperature / Top-K / Top-P 速查" variant="tip">
                    <ul className="m-0 list-disc space-y-1 pl-4">
                      <li><strong>Temperature (<MathFormula tex={String.raw`T`} />)</strong>：重塑整条概率分布的陡峭程度，但不会清零尾部。</li>
                      <li><strong>Top-K</strong>：硬性只留概率前 <MathFormula tex={String.raw`K`} /> 名，名额固定。</li>
                      <li><strong>Top-P（核采样）</strong>：按累计概率达到 <MathFormula tex={String.raw`p`} /> 自动划线，名额随把握动态伸缩。</li>
                    </ul>
                  </ConceptTipPopover>
                </div>
                <h2
                  className={cn(
                    "m-0 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-3xl" : "text-2xl",
                  )}
                >
                  同时拖动温度与双截断阀门，观察概率分布与熵值变化
                </h2>
              </div>
              <Button
                type="button"
                onClick={() => goStep("theory")}
                className="h-9 gap-1.5 text-xs font-semibold"
              >
                <span>总结规律进 ③ 理论讲解</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <div className="space-y-1.5">
                  <div className="font-semibold text-[var(--ws-color-text)]">切换测试开头</div>
                  <div className="flex flex-wrap gap-1.5">
                    {SAMPLING_PROMPTS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setExpPromptId(p.id);
                          setExpSelectedTokenIdx(0);
                        }}
                        className={cn(
                          "rounded-md border px-2.5 py-1.5 font-medium",
                          expPromptId === p.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                        )}
                      >
                        {p.shortLabel}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-md bg-[var(--ws-color-surface-2)] px-3 py-2 text-[var(--ws-color-text-secondary)]">
                    <strong className="text-[var(--ws-color-text)]">当前提示：</strong>
                    {exploreDist.prompt.promptText}
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                      <span>Temperature (温度 T)</span>
                      <span className="font-mono text-[var(--ws-color-primary)]">
                        {expTemp.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="探究温度滑块"
                      min={0.1}
                      max={2.5}
                      step={0.1}
                      value={expTemp}
                      onChange={(e) => setExpTemp(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                      <span>Top-K (固定保留词数上限)</span>
                      <span className="font-mono text-[var(--ws-color-indigo)]">K = {expTopK}</span>
                    </div>
                    <input
                      type="range"
                      aria-label="探究Top-K滑块"
                      min={1}
                      max={8}
                      step={1}
                      value={expTopK}
                      onChange={(e) => setExpTopK(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-indigo)]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                      <span>Top-P (核采样累计概率阈值)</span>
                      <span className="font-mono text-[var(--ws-color-primary)]">
                        P = {expTopP.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="探究Top-P滑块"
                      min={0.5}
                      max={1.0}
                      step={0.05}
                      value={expTopP}
                      onChange={(e) => setExpTopP(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5">
                    <div className="text-[var(--ws-color-text-tertiary)]">Top-1 概率</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[var(--ws-color-primary)]">
                      {(exploreDist.top1Prob * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5">
                    <div className="text-[var(--ws-color-text-tertiary)]">有效词表</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[var(--ws-color-indigo)]">
                      {exploreDist.effectiveVocabSize} / 8
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5">
                    <div className="text-[var(--ws-color-text-tertiary)]">归一化熵</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[var(--ws-color-text)]">
                      {exploreDist.normalizedEntropy.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-[var(--ws-color-text-secondary)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--ws-color-text)]">
                    <span>点击右侧柱状图解剖：「{exploreSelectedItem.token}」</span>
                    <MathFormula
                      tex={String.raw`\frac{z_i}{T} = \frac{${exploreSelectedItem.logit.toFixed(1)}}{${expTemp.toFixed(1)}} = ${exploreSelectedItem.scaledLogit.toFixed(2)}`}
                      className="text-xs text-[var(--ws-color-primary)]"
                    />
                  </div>
                  <div className="font-mono">
                    截断前 {(exploreSelectedItem.rawProb * 100).toFixed(1)}% ·{" "}
                    {formatCutReasonText(exploreSelectedItem.cutReason)} → 终概率{" "}
                    <strong className="text-[var(--ws-color-primary)]">
                      {(exploreSelectedItem.finalProb * 100).toFixed(1)}%
                    </strong>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={state.exploreNote}
                  onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                  placeholder="猜想：T=2.2 时打开 Top-K=4 或 Top-P=0.85，荒诞词还能混进输出吗？"
                  className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-4 lg:col-span-7">
                <LogitProbBarSvg
                  result={exploreDist}
                  selectedTokenIdx={expSelectedTokenIdx}
                  onSelectToken={setExpSelectedTokenIdx}
                />
                <TempEntropyCurveSvg
                  promptId={expPromptId}
                  temperature={expTemp}
                  topK={expTopK}
                  topP={expTopP}
                  onSelectTemp={setExpTemp}
                />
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
                    03 · 理论讲解（约 8 分钟 · 四步拆解控温与截断数学机制）
                  </span>
                  <ConceptTipPopover label="术语速查" title="解码采样核心术语" variant="tip">
                    <ul className="m-0 list-disc space-y-1 pl-4">
                      <li><strong>Logit (<MathFormula tex={String.raw`z_i`} />)</strong>：模型给候选词打出的未归一化原始分数。</li>
                      <li><strong>贪心解码</strong>：相当于 <MathFormula tex={String.raw`T \to 0`} />，每次必选最高分词。</li>
                      <li><strong>Top-P 核采样</strong>：按概率从高到低凑满 <MathFormula tex={String.raw`p`} /> 截断，兼顾灵活与防胡说。</li>
                      <li><strong>分布熵 (<MathFormula tex={String.raw`H_{\text{norm}}`} />)</strong>：接近 0 表示高度确定，接近 1 表示接近随机乱猜。</li>
                    </ul>
                  </ConceptTipPopover>
                </div>
                <h2
                  className={cn(
                    "m-0 flex flex-wrap items-center gap-2 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-3xl" : "text-2xl",
                  )}
                >
                  <MathFormula tex={String.raw`P_T(w_i) = \frac{\exp(z_i / T)}{\sum_{j} \exp(z_j / T)}`} />
                  <span className="text-base font-medium text-[var(--ws-color-text-secondary)]">
                    · 再经 Top-K / Top-P 过滤重归一化
                  </span>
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

                {slideIdx === 2 && (
                  <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      交互体验：对比固定 K 与动态 P 的名额差异
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Top-K = {theoryTopK}</span>
                      <div className="flex gap-1">
                        {[2, 4, 5].map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setTheoryTopK(k)}
                            className={cn(
                              "rounded border px-2 py-0.5 font-mono",
                              theoryTopK === k
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                            )}
                          >
                            K={k}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Top-P = {theoryTopP.toFixed(2)}</span>
                      <div className="flex gap-1">
                        {[0.75, 0.85, 0.95].map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setTheoryTopP(p)}
                            className={cn(
                              "rounded border px-2 py-0.5 font-mono",
                              Math.abs(theoryTopP - p) < 0.01
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                            )}
                          >
                            P={p.toFixed(2)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {slideIdx === 3 && (
                  <div className="space-y-1.5 text-xs">
                    {ENGINEERING_SCENARIOS.map((row) => (
                      <div
                        key={row.scene}
                        className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2"
                      >
                        <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                          <span>{row.scene}</span>
                          <span className="font-mono text-[var(--ws-color-primary)]">{row.params}</span>
                        </div>
                        <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">{row.goal}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-7">
                {slideIdx === 0 && (
                  <GreedyVsSampleTreeSvg
                    continuation={generateContinuation(
                      "campus_rain",
                      { temperature: 0.8, topK: 5, topP: 0.9 },
                      11,
                    )}
                  />
                )}
                {slideIdx === 1 && (
                  <TempEntropyCurveSvg
                    promptId="campus_rain"
                    temperature={0.8}
                    topK={8}
                    topP={1.0}
                  />
                )}
                {slideIdx === 2 && <NucleusCompareSvg topK={theoryTopK} topP={theoryTopP} />}
                {slideIdx === 3 && (
                  <LogitProbBarSvg
                    result={computeSamplingDistribution("sci_story", {
                      temperature: 0.9,
                      topK: 5,
                      topP: 0.92,
                    })}
                  />
                )}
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
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setSlideIdx((i) => i + 1)}
                  className="h-9 gap-1 px-4 text-xs"
                >
                  <span>下一页</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => goStep("experiment")}
                  className="h-9 gap-1 px-4 text-xs font-semibold"
                >
                  <span>进入 ④ 试验探究与调参双挑战</span>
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
                    04 · 试验探究（约 12 分钟 · 数学保稳 + 科幻创作双挑战 + Python 真代码）
                  </span>
                  <ConceptTipPopover label="调参攻略" title="稳健与灵动双关调参思路" variant="tip">
                    <ol className="m-0 list-decimal space-y-1 pl-4">
                      <li><strong>关卡 1（数学保稳）</strong>：先降 <MathFormula tex={String.raw`T \le 0.8`} /> 拉高「5」的概率，再收紧 Top-K/Top-P 压小词表。</li>
                      <li><strong>关卡 2（科幻灵动）</strong>：先用 Top-K/Top-P 清零红色尾部词，再把 <MathFormula tex={String.raw`T`} /> 调到适中区间避免死板。</li>
                      <li><strong>B 全景台 &amp; C 代码关</strong>：保存 2 组台账对比 <MathFormula tex={String.raw`\Delta H`} />，并在浏览器完成 3 关 Python 编码。</li>
                    </ol>
                  </ConceptTipPopover>
                </div>
                <h2
                  className={cn(
                    "m-0 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-3xl" : "text-2xl",
                  )}
                >
                  数学保稳与科幻防胡说调参、控制变量实验，并用 Python 实现采样阀门
                </h2>
              </div>
              <Button
                type="button"
                onClick={() => goStep("report")}
                className="h-9 gap-1.5 text-xs font-semibold"
              >
                <span>汇总成果进 ⑤ 小组汇报</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  id: "game" as const,
                  icon: Gamepad2,
                  title: "A. 稳健与灵动双挑战",
                  sub: "数学题降温救火 + 太空故事防胡说",
                },
                {
                  id: "lab" as const,
                  icon: FlaskConical,
                  title: "B. 温度与截断全景实验室",
                  sub: "自由调 T/K/P 并记录熵值台账",
                },
                {
                  id: "python" as const,
                  icon: Code2,
                  title: "C. 真 Python 代码接管",
                  sub: "3 关控温/Top-K/Top-P + 自由试验场",
                },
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
                    <Icon
                      className={cn(
                        "h-5 w-5 shrink-0",
                        active ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text-tertiary)]",
                      )}
                    />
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
                    onClick={() => setChallengeTab("math")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "math"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 1：把数学题从 T=2.2 救回稳健输出 {state.challenge1Won ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("scifi")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "scifi"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 2：调出科幻故事灵动但防胡说分布 {state.challenge2Won ? "✓" : ""}
                  </button>
                </div>

                {challengeTab === "math" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <div className="space-y-1">
                        <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                          任务目标：修复高温失控的「勾股定理斜边」采样分布
                        </h3>
                        <p className="m-0 text-[var(--ws-color-text-secondary)]">
                          调节 <MathFormula tex={String.raw`T`} /> / Top-K / Top-P，同时达成三项稳健指标：
                        </p>
                      </div>

                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-1.5">
                        <MathFormula
                          tex={String.raw`P_T(w_i) = \frac{e^{z_i / T}}{\sum_j e^{z_j / T}} \quad (T = ${c1Temp.toFixed(1)},\; K = ${c1TopK},\; p = ${c1TopP.toFixed(2)})`}
                          display
                          className="[&_.katex]:text-xs sm:[&_.katex]:text-sm"
                        />
                      </div>

                      <div className="space-y-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="flex items-center justify-between">
                          <span>① 温度压低至 <MathFormula tex={String.raw`T \le 0.8`} /></span>
                          <span
                            className={cn(
                              "font-mono font-bold",
                              c1Temp <= 0.8
                                ? "text-[var(--ws-color-success)]"
                                : "text-[var(--ws-color-error)]",
                            )}
                          >
                            T={c1Temp.toFixed(1)} {c1Temp <= 0.8 ? "✓" : "✗"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>② 最高词「5」 <MathFormula tex={String.raw`P_{\text{top-1}} \ge 85\%`} /></span>
                          <span
                            className={cn(
                              "font-mono font-bold",
                              c1Dist.top1Prob >= 0.85
                                ? "text-[var(--ws-color-success)]"
                                : "text-[var(--ws-color-error)]",
                            )}
                          >
                            {(c1Dist.top1Prob * 100).toFixed(1)}%{" "}
                            {c1Dist.top1Prob >= 0.85 ? "✓" : "✗"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>③ 有效候选词表 <MathFormula tex={String.raw`|V_{\text{eff}}| \le 3`} /></span>
                          <span
                            className={cn(
                              "font-mono font-bold",
                              c1Dist.effectiveVocabSize <= 3
                                ? "text-[var(--ws-color-success)]"
                                : "text-[var(--ws-color-error)]",
                            )}
                          >
                            {c1Dist.effectiveVocabSize} 词{" "}
                            {c1Dist.effectiveVocabSize <= 3 ? "✓" : "✗"}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3">
                        <label className="block space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span>关卡 1 · Temperature</span>
                            <span className="font-mono text-[var(--ws-color-primary)]">
                              {c1Temp.toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡1温度滑块"
                            min={0.1}
                            max={2.5}
                            step={0.1}
                            value={c1Temp}
                            onChange={(e) => setC1Temp(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span>关卡 1 · Top-K</span>
                            <span className="font-mono text-[var(--ws-color-indigo)]">K = {c1TopK}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡1TopK滑块"
                            min={1}
                            max={8}
                            step={1}
                            value={c1TopK}
                            onChange={(e) => setC1TopK(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-indigo)]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span>关卡 1 · Top-P</span>
                            <span className="font-mono text-[var(--ws-color-primary)]">
                              P = {c1TopP.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡1TopP滑块"
                            min={0.5}
                            max={1.0}
                            step={0.05}
                            value={c1TopP}
                            onChange={(e) => setC1TopP(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setC1Temp(2.2);
                            setC1TopK(8);
                            setC1TopP(1.0);
                            setState((prev) => ({ ...prev, challenge1Won: false }));
                          }}
                          className="h-8 text-xs"
                        >
                          重置回 T=2.2 故障态
                        </Button>
                        {c1PassingNow ? (
                          <span className="inline-flex items-center gap-1 font-bold text-[var(--ws-color-success)]">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>关卡 1 已通关！</span>
                          </span>
                        ) : state.challenge1Won ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-warning)]">
                            <span>已通关过 · 当前试调参数未同时达标</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-text-tertiary)]">
                            <span>
                              {c1Temp > 0.8 && c1Dist.effectiveVocabSize <= 3
                                ? `词表已达标，但 T=${c1Temp.toFixed(1)} 仍偏高，先降温试试。`
                                : c1Dist.top1Prob < 0.85
                                  ? `「5」占 ${(c1Dist.top1Prob * 100).toFixed(1)}%（熵 ${c1Dist.normalizedEntropy.toFixed(2)}），试试降温拉大分差。`
                                  : c1Dist.effectiveVocabSize > 3
                                    ? `有效词表仍有 ${c1Dist.effectiveVocabSize} 词，收紧 Top-K 或 Top-P。`
                                    : `T=${c1Temp.toFixed(1)} 偏高，继续降温达标。`}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-[var(--ws-color-text)]">
                        <strong>实时接龙预览：</strong>
                        {c1Cont.fullText}
                      </div>
                    </div>

                    <div className="lg:col-span-7">
                      <LogitProbBarSvg result={c1Dist} />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <div className="space-y-1">
                        <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                          任务目标：为「2099 太空校园」调出灵动且零噪音分布
                        </h3>
                        <p className="m-0 text-[var(--ws-color-text-secondary)]">
                          兼顾文采与去噪，调三道阀门同时达成：
                        </p>
                      </div>

                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-1.5">
                        <MathFormula
                          tex={String.raw`\sum_{w \in V^{(p)}} P_T(w) \ge ${c2TopP.toFixed(2)},\quad H_{\text{norm}} = ${c2Dist.normalizedEntropy.toFixed(2)}`}
                          display
                          className="[&_.katex]:text-xs sm:[&_.katex]:text-sm"
                        />
                      </div>

                      <div className="space-y-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="flex items-center justify-between">
                          <span>① <MathFormula tex={String.raw`35\% \le P_{\text{top-1}} \le 72\%`} /></span>
                          <span
                            className={cn(
                              "font-mono font-bold",
                              c2Dist.top1Prob >= 0.35 && c2Dist.top1Prob <= 0.72
                                ? "text-[var(--ws-color-success)]"
                                : "text-[var(--ws-color-error)]",
                            )}
                          >
                            {(c2Dist.top1Prob * 100).toFixed(1)}%{" "}
                            {c2Dist.top1Prob >= 0.35 && c2Dist.top1Prob <= 0.72 ? "✓" : "✗"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>② 高噪长尾词零残留 <MathFormula tex={String.raw`|\text{Tail}| = 0`} /></span>
                          <span
                            className={cn(
                              "font-mono font-bold",
                              c2Dist.tailKeptCount === 0
                                ? "text-[var(--ws-color-success)]"
                                : "text-[var(--ws-color-error)]",
                            )}
                          >
                            残留 {c2Dist.tailKeptCount} 词 {c2Dist.tailKeptCount === 0 ? "✓" : "✗"}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3">
                        <label className="block space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span>关卡 2 · Temperature</span>
                            <span className="font-mono text-[var(--ws-color-primary)]">
                              {c2Temp.toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡2温度滑块"
                            min={0.1}
                            max={2.5}
                            step={0.1}
                            value={c2Temp}
                            onChange={(e) => setC2Temp(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span>关卡 2 · Top-K</span>
                            <span className="font-mono text-[var(--ws-color-indigo)]">K = {c2TopK}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡2TopK滑块"
                            min={1}
                            max={8}
                            step={1}
                            value={c2TopK}
                            onChange={(e) => setC2TopK(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-indigo)]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span>关卡 2 · Top-P</span>
                            <span className="font-mono text-[var(--ws-color-primary)]">
                              P = {c2TopP.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡2TopP滑块"
                            min={0.5}
                            max={1.0}
                            step={0.05}
                            value={c2TopP}
                            onChange={(e) => setC2TopP(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setC2Temp(1.8);
                              setC2TopK(8);
                              setC2TopP(1.0);
                              setC2Seed(23);
                              setState((prev) => ({ ...prev, challenge2Won: false }));
                            }}
                            className="h-8 text-xs"
                          >
                            重置关卡 2
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setC2Seed((s) => s + 1)}
                            className="h-8 gap-1 text-xs"
                          >
                            <Dices className="h-3.5 w-3.5" />
                            <span>试抽一次故事</span>
                          </Button>
                        </div>
                        {c2PassingNow ? (
                          <span className="inline-flex items-center gap-1 font-bold text-[var(--ws-color-success)]">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>关卡 2 已通关！</span>
                          </span>
                        ) : state.challenge2Won ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-warning)]">
                            <span>已通关过 · 当前试调参数未同时达标</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-text-tertiary)]">
                            <span>
                              {c2Dist.tailKeptCount > 0
                                ? `仍有 ${c2Dist.tailKeptCount} 个长尾词，收紧 Top-K / Top-P 截断。`
                                : c2Dist.top1Prob > 0.72
                                  ? `Top-1 达 ${(c2Dist.top1Prob * 100).toFixed(1)}% 偏死板，适当升温。`
                                  : `Top-1 仅 ${(c2Dist.top1Prob * 100).toFixed(1)}% 偏散，略降温度。`}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-[var(--ws-color-text)]">
                        <strong>故事预览：</strong>
                        {c2Cont.fullText}
                      </div>
                    </div>

                    <div className="space-y-4 lg:col-span-7">
                      <LogitProbBarSvg result={c2Dist} />
                      <GreedyVsSampleTreeSvg continuation={c2Cont} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {expTab === "lab" && (
              <div className="space-y-4">
                <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-text)]">实验开头场景</div>
                    <div className="flex flex-wrap gap-1.5">
                      {SAMPLING_PROMPTS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setLabPromptId(p.id)}
                          className={cn(
                            "rounded border px-2.5 py-1.5 font-medium",
                            labPromptId === p.id
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {p.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { label: "数学/代码稳健档", t: 0.2, k: 2, p: 0.85 },
                      { label: "日常对话平衡档", t: 0.7, k: 4, p: 0.9 },
                      { label: "科幻创意灵感档", t: 1.0, k: 5, p: 0.92 },
                      { label: "高温失控对照档", t: 2.2, k: 8, p: 1.0 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setLabTemp(preset.t);
                          setLabTopK(preset.k);
                          setLabTopP(preset.p);
                        }}
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1.5 text-left font-medium text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)]"
                      >
                        <div>{preset.label}</div>
                        <div className="font-mono text-[var(--ws-color-text-tertiary)]">
                          T={preset.t} · K={preset.k} · P={preset.p}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
                    <label className="block space-y-1">
                      <div className="flex justify-between font-semibold">
                        <span>Temperature</span>
                        <span className="font-mono text-[var(--ws-color-primary)]">
                          {labTemp.toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="实验室温度滑块"
                        min={0.1}
                        max={2.5}
                        step={0.1}
                        value={labTemp}
                        onChange={(e) => setLabTemp(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <div className="flex justify-between font-semibold">
                        <span>Top-K</span>
                        <span className="font-mono text-[var(--ws-color-indigo)]">K = {labTopK}</span>
                      </div>
                      <input
                        type="range"
                        aria-label="实验室TopK滑块"
                        min={1}
                        max={8}
                        step={1}
                        value={labTopK}
                        onChange={(e) => setLabTopK(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-indigo)]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <div className="flex justify-between font-semibold">
                        <span>Top-P</span>
                        <span className="font-mono text-[var(--ws-color-primary)]">
                          P = {labTopP.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="实验室TopP滑块"
                        min={0.5}
                        max={1.0}
                        step={0.05}
                        value={labTopP}
                        onChange={(e) => setLabTopP(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-[var(--ws-color-text-secondary)]">
                    <MathFormula
                      tex={String.raw`P_{\text{top-1}} = ${(labDist.top1Prob * 100).toFixed(1)}\%`}
                      className="font-semibold text-[var(--ws-color-primary)]"
                    />
                    <MathFormula
                      tex={String.raw`H_{\text{norm}} = ${labDist.normalizedEntropy.toFixed(2)}`}
                      className="font-semibold text-[var(--ws-color-text)]"
                    />
                    <MathFormula
                      tex={String.raw`|V_{\text{eff}}| = ${labDist.effectiveVocabSize}`}
                      className="font-semibold text-[var(--ws-color-indigo)]"
                    />
                  </div>

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveLabLog}
                      className="h-9 flex-1 gap-1.5 text-xs font-semibold"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>保存本组采样配置到台账</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLabSeed((s) => s + 1)}
                      className="h-9 gap-1 px-3 text-xs"
                    >
                      <Dices className="h-3.5 w-3.5" />
                      <span>重抽</span>
                    </Button>
                  </div>

                  <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-[var(--ws-color-text)]">
                    <strong>4 步实测生成：</strong>
                    {labCont.fullText}
                  </div>

                  {state.labLogs.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-2">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        实验台账（{state.labLogs.length}）
                      </div>
                      <div className="max-h-32 space-y-1 overflow-y-auto">
                        {state.labLogs.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5"
                          >
                            <span className="truncate text-[var(--ws-color-text-secondary)]">
                              {l.summary}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5 font-mono font-bold text-[var(--ws-color-primary)]">
                              H={l.entropy.toFixed(2)}
                              <button
                                type="button"
                                onClick={() =>
                                  setState((prev) => ({
                                    ...prev,
                                    labLogs: prev.labLogs.filter((x) => x.id !== l.id),
                                  }))
                                }
                                className="text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-error)]"
                                aria-label="删除台账记录"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-4 lg:col-span-7">
                  <LogitProbBarSvg result={labDist} />
                  <TempEntropyCurveSvg
                    promptId={labPromptId}
                    temperature={labTemp}
                    topK={labTopK}
                    topP={labTopP}
                    onSelectTemp={setLabTemp}
                  />
                  <GreedyVsSampleTreeSvg continuation={labCont} />
                </div>
              </div>

              <SamplingDiceRollerCard
                promptPrefix={labDist.prompt.promptText}
                temperature={labTemp}
                topK={labTopK}
                topP={labTopP}
                tokens={labDist.items.map((it) => ({
                  token: it.token,
                  prob: it.finalProb,
                  kept: it.kept,
                }))}
              />

              <LabLogCompareStrip
                items={labCompareItems}
                title="采样参数控制变量对照（选任意两组台账对比 Δ 变化）"
                emptyHint="每次只改 1 个参数再保存 1 组台账，即可自动对比 Δ 差值。"
              />
            </div>
            )}

            {expTab === "python" && (
              <PythonArenaShell
                key={pythonResetNonce}
                helperName="dl_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo={
                  <span>
                    已同步注入：当前实验室「{labDist.prompt.shortLabel}」（T={labTemp.toFixed(1)}, K=
                    {labTopK}, P={labTopP.toFixed(2)}）参数状态 <code>SAMPLING_STATE</code>
                  </span>
                }
                buildSandboxScript={(code) => {
                  const payload = {
                    promptId: labPromptId,
                    promptText: labDist.prompt.promptText,
                    temperature: labTemp,
                    topK: labTopK,
                    topP: labTopP,
                    normalizedEntropy: labDist.normalizedEntropy,
                    tokens: labDist.items.map((it) => it.token),
                    logits: labDist.items.map((it) => it.logit),
                    probs: labDist.items.map((it) => it.finalProb),
                    rawProbs: labDist.items.map((it) => it.rawProb),
                    kept: labDist.items.map((it) => it.kept),
                  };
                  return [
                    "import json",
                    `SAMPLING_STATE = json.loads(${JSON.stringify(JSON.stringify(payload))})`,
                    code,
                  ].join("\n");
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
            courseBadge="人工智能基础 · 深度学习与大模型 · 第 7 课"
            lessonTitle="揭秘大模型说话：为何死板或胡说（文字接龙 & 温度采样）"
            cards={reportCards}
            sectionLabels={[
              "文字接龙本质：大模型为什么不是唯一标准答案，而是每次按概率分布抽签选词？",
              "调参规律总结：Temperature、Top-K 与 Top-P 三道阀门各负责什么？",
              "工程应用规范：代码生成、校园客服与创意写作分别该如何设定采样温度？",
            ]}
            sectionPlaceholders={[
              "结合 T=0.1 与 T=2.2 的再抽签对比，说明概率采样如何产生多样性...",
              "记录实验台账中观察到的分布熵与截断效果规律...",
              "分别给出客观解题与科幻写作场景推荐的 T / Top-K / Top-P 组合...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={handleGenerateAutoDraft}
            quizQuestions={SAMPLING_TEMP_QUIZ_QUESTIONS}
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
          <span>第 7 课 · Temperature 控温与 Top-K / Top-P 截断全在浏览器实时演算</span>
        </div>
        <button
          type="button"
          onClick={handleResetLesson}
          className="inline-flex items-center gap-1 hover:text-[var(--ws-color-text)]"
        >
          <RotateCcw className="h-3 w-3" />
          <span>重置本课状态</span>
        </button>
      </footer>
    </div>
  );
};
