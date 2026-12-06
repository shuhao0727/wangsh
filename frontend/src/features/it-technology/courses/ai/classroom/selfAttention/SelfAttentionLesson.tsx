import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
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
import { CustomAttentionBenchCard } from "./CustomAttentionBenchCard";
import {
  AttentionArcDiagramSvg,
  AttentionHeatmapSvg,
  ScalingEntropySvg,
} from "./SelfAttentionCanvas";
import {
  ATTENTION_PRESETS,
  buildSelfAttentionSandboxScript,
  computeSelfAttention,
  SELF_ATTN_QUIZ_QUESTIONS,
  type AttentionHeadKind,
  type AttentionPresetId,
} from "./selfAttentionEngine";
import { useLessonStep, usePersistedLessonState } from "../../../../classroom/useLessonSession";

interface SelfAttentionLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed?: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface AttnLabLog {
  id: string;
  timestamp: string;
  summary: string;
  entropy: number;
  topWeightPct?: number;
  focusEntropy?: number;
  dimSize?: number;
}

interface PersistedAttnState {
  introAppleFlipped: boolean;
  pronounHeavyDone: boolean;
  pronounSmallDone: boolean;
  scaleRescueWon: boolean;
  exploreNote: string;
  labLogs: AttnLabLog[];
  passedPythonLevels: number[];
  quizAnswers: Record<string, string>;
  reportDraft: ClassroomReportDraft;
}

const STORAGE_KEY = "wangsh_ai_self_attn_classroom_v1";

const CORE_QUESTION =
  "「苹果很好吃」和「苹果发新手机」里同一个词含义完全不同——自注意力机制怎样用 Q/K/V 权重消歧，为什么必须除以 √d_k 和加因果遮罩？";

const DEFAULT_STATE: PersistedAttnState = {
  introAppleFlipped: false,
  pronounHeavyDone: false,
  pronounSmallDone: false,
  scaleRescueWon: false,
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

const THEORY_SLIDES = [
  {
    badge: "原理 1 · Q / K / V 图书馆检索比喻",
    title: "每个词同时扮演三个角色：发问者 (Q)、标签 (K) 与内容 (V)",
    desc: "如同查资料：当前词提出问题 Q，与全句各词的索引标签 K 匹配打分，再按权重提取对应内容 V。",
    keyTakeaway: "不同于 CNN 只看局部 3×3 窗口，自注意力一步直连全句任意距离的相关词。",
    formulaLabel: "线性投影生成 Q / K / V",
    formulaTex: String.raw`Q = X W_Q,\quad K = X W_K,\quad V = X W_V`,
    formulaExplain: "把同一批词向量 X 分别乘以三组可学习权重矩阵，就能让每个词同时生成「我要找什么」「我是什么标签」「我携带什么信息」。",
    formulaLegend: [
      { tex: String.raw`X`, meaning: "输入句子的词向量矩阵（每行对应一个 Token）" },
      { tex: String.raw`W_Q, W_K, W_V`, meaning: "模型训练出的三组线性投影参数矩阵" },
      { tex: String.raw`Q, K, V`, meaning: "分别代表查询（Query）、键（Key）、值（Value）" },
    ],
  },
  {
    badge: "原理 2 · 缩放点积四步公式",
    title: "内积打分 → 方差缩放 → Softmax 归一化 → 加权聚合内容",
    desc: "先算两两内积匹配度，再按维度开方缩放控制方差，经 Softmax 让每行权重和为 100%，最后加权汇聚各词的 V。",
    keyTakeaway: "经上下文加权聚合后，同一个词「苹果」在不同句子中输出的表征向量截然不同。",
    formulaLabel: "缩放点积自注意力（Scaled Dot-Product Attention）",
    formulaTex: String.raw`\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}}\right) V`,
    formulaExplain: "用 Q 与 K 的转置相乘得到两两相关度矩阵，除以根号维度稳住数值，经 Softmax 转成百分比权重，再把 V 按权重融合成新语义。",
    formulaLegend: [
      { tex: String.raw`Q K^\top`, meaning: "所有词两两之间的点积相似度打分矩阵" },
      { tex: String.raw`\sqrt{d_k}`, meaning: "Key 向量维度的平方根，用于压低高维方差" },
      { tex: String.raw`\operatorname{softmax}(\cdot)`, meaning: "把每行分数转成非负且总和为 1 的概率分布" },
    ],
  },
  {
    badge: "原理 3 · 为什么要做维度缩放？",
    title: "高维点积方差随维度线性放大——不缩放会让 Softmax 坍塌成极端单峰",
    desc: "高维下未缩放点积差距会被拉大，Softmax 几乎把 99% 权重压给单一词，反向传播梯度趋近于零。",
    keyTakeaway: "除以维度平方根可把点积方差拉回 1.0，保住分布弹性与有效梯度回传。",
    formulaLabel: "高维点积方差守恒与归一化分布熵",
    formulaTex: String.raw`\operatorname{Var}\!\left(\frac{\mathbf{q}\cdot\mathbf{k}}{\sqrt{d_k}}\right) = \frac{d_k}{d_k} = 1,\quad H_{\text{norm}} = -\frac{1}{\ln N}\sum_{j=1}^{N} w_j \ln w_j`,
    formulaExplain: "若 q、k 每维方差为 1，点积方差会膨胀成 d_k 倍；除以根号 d_k 刚好把方差归一。分布熵越接近 0，说明权重越极端集中在单个词上。",
    formulaLegend: [
      { tex: String.raw`d_k`, meaning: "每个注意力头里 Query / Key 向量的特征维度" },
      { tex: String.raw`w_j`, meaning: "当前 Query 分配给第 j 个 Key 的归一化权重" },
      { tex: String.raw`H_{\text{norm}} \in [0, 1]`, meaning: "归一化信息熵；低于 0.15 表示分布已极端坍塌" },
    ],
  },
  {
    badge: "原理 4 · 多头分工 & 因果遮罩",
    title: "多头并行捕捉语义与句法；上三角负无穷因果遮罩防止偷看下文",
    desc: "双向编码器可通读全句；GPT 等自回归模型在当前位置必须用负无穷遮蔽所有未来位置，确保只靠上文预测下词。",
    keyTakeaway: "全对全注意力矩阵支持整句并行计算，但显存随句长平方级增长，是长上下文成本的主要来源。",
    formulaLabel: "因果遮罩矩阵与平方级显存复杂度",
    formulaTex: String.raw`M_{ij} = \begin{cases} 0, & j \le i \\ -\infty, & j > i \end{cases}, \quad \text{复杂度} = \mathcal{O}(N^2)`,
    formulaExplain: "把未来位置（列号 j > 行号 i）的分数加上负无穷，经 Softmax 指数运算后权重严格变成 0%，彻底杜绝偷看答案。",
    formulaLegend: [
      { tex: String.raw`M_{ij}`, meaning: "第 i 个 Query 看第 j 个 Key 时叠加的遮罩偏置" },
      { tex: String.raw`e^{-\infty} = 0`, meaning: "负无穷经 Softmax 映射为严格零权重" },
      { tex: String.raw`\mathcal{O}(N^2)`, meaning: "句长 N 翻倍时，注意力矩阵格子数变为 4 倍" },
    ],
  },
] as const;

export const SelfAttentionLesson: React.FC<SelfAttentionLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = usePersistedLessonState(STORAGE_KEY, DEFAULT_STATE);

  // Step 1
  const [introCtx, setIntroCtx] = useState<"apple_fruit" | "apple_tech">("apple_fruit");

  // Step 2
  const [expPreset, setExpPreset] = useState<AttentionPresetId>("apple_tech");
  const [expFocusQ, setExpFocusQ] = useState(0);
  const [expCausal, setExpCausal] = useState(false);
  const [expHead, setExpHead] = useState<AttentionHeadKind>("semantic");

  // Step 3
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryFocusQ, setTheoryFocusQ] = useState(0);
  const [theoryUseScaling, setTheoryUseScaling] = useState(false);

  // Step 4
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"pronoun" | "scale">("pronoun");
  const [c1Preset, setC1Preset] = useState<"pronoun_heavy" | "pronoun_small" | null>(null);
  const [c2Dim, setC2Dim] = useState<4 | 16 | 64>(64);
  const [c2Scaling, setC2Scaling] = useState(false);
  const [resetEpoch, setResetEpoch] = useState(0);

  // 实验室
  const [labPreset, setLabPreset] = useState<AttentionPresetId>("pronoun_heavy");
  const [labHead, setLabHead] = useState<AttentionHeadKind>("semantic");
  const [labDim, setLabDim] = useState<4 | 16 | 64>(16);
  const [labScaling, setLabScaling] = useState(true);
  const [labCausal, setLabCausal] = useState(false);
  const [labFocusQ, setLabFocusQ] = useState(4);
  const logSeqRef = useRef(0);

  const [step, goStep] = useLessonStep(initialStep, onChangeStepUrl, (next, subTab) => {
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpTab(subTab);
    }
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  });

  const introAttn = useMemo(
    () =>
      computeSelfAttention(introCtx, {
        head: "semantic",
        useScaling: true,
        causalMask: false,
        dimSize: 16,
        focusQueryIdx: 0,
      }),
    [introCtx],
  );

  const exploreAttn = useMemo(
    () =>
      computeSelfAttention(expPreset, {
        head: expHead,
        useScaling: true,
        causalMask: expCausal,
        dimSize: 16,
        focusQueryIdx: expFocusQ,
      }),
    [expPreset, expHead, expCausal, expFocusQ],
  );
  const exploreQueryRow =
    exploreAttn.rows[Math.min(expFocusQ, exploreAttn.rows.length - 1)] ?? exploreAttn.rows[0];

  const theoryScaleAttn = useMemo(
    () =>
      computeSelfAttention("apple_fruit", {
        head: "semantic",
        useScaling: theoryUseScaling,
        causalMask: false,
        dimSize: 64,
      }),
    [theoryUseScaling],
  );
  const theoryHeatAttn = useMemo(
    () =>
      computeSelfAttention(slideIdx === 1 ? "apple_tech" : "apple_fruit", {
        head: slideIdx === 3 ? "syntax" : "semantic",
        useScaling: true,
        causalMask: slideIdx === 3,
        dimSize: 16,
      }),
    [slideIdx],
  );

  // Step 4 双挑战
  const c1Attn = useMemo(
    () =>
      c1Preset
        ? computeSelfAttention(c1Preset, {
            head: "semantic",
            useScaling: true,
            causalMask: false,
            dimSize: 16,
            focusQueryIdx: 4,
          })
        : null,
    [c1Preset],
  );
  const c2Attn = useMemo(
    () =>
      computeSelfAttention("apple_fruit", {
        head: "semantic",
        useScaling: c2Scaling,
        causalMask: false,
        dimSize: c2Dim,
        focusQueryIdx: 0,
      }),
    [c2Scaling, c2Dim],
  );
  const c2PassingNow = c2Dim === 64 && c2Scaling && c2Attn.rows[0].normalizedEntropy >= 0.3;

  useEffect(() => {
    if (step !== "experiment" || !c1Preset || !c1Attn) return;
    if (c1Preset === "pronoun_heavy" && c1Attn.rows[4]?.topKeyToken === "奖杯") {
      setState((p) => (p.pronounHeavyDone ? p : { ...p, pronounHeavyDone: true }));
    }
    if (c1Preset === "pronoun_small" && c1Attn.rows[4]?.topKeyToken === "箱子") {
      setState((p) => (p.pronounSmallDone ? p : { ...p, pronounSmallDone: true }));
    }
  }, [step, c1Preset, c1Attn]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c2PassingNow) {
      setState((p) => (p.scaleRescueWon ? p : { ...p, scaleRescueWon: true }));
    }
  }, [step, c2PassingNow]);

  const labAttn = useMemo(
    () =>
      computeSelfAttention(labPreset, {
        head: labHead,
        useScaling: labScaling,
        causalMask: labCausal,
        dimSize: labDim,
        focusQueryIdx: labFocusQ,
      }),
    [labPreset, labHead, labScaling, labCausal, labDim, labFocusQ],
  );

  const labCompareItems: LabCompareItem[] = useMemo(() => {
    const hasExtended = state.labLogs.every(
      (x) =>
        typeof x.topWeightPct === "number" &&
        typeof x.focusEntropy === "number" &&
        typeof x.dimSize === "number",
    );
    return state.labLogs.map((l) => ({
      id: l.id,
      label: l.summary,
      metrics: hasExtended
        ? [
            {
              label: "均值分布熵 H",
              value: l.entropy,
              decimals: 2,
            },
            {
              label: "焦点最高权重",
              value: l.topWeightPct ?? 0,
              unit: "%",
              decimals: 1,
            },
            {
              label: "焦点行熵",
              value: l.focusEntropy ?? 0,
              decimals: 2,
            },
            {
              label: "维度 d_k",
              value: l.dimSize ?? 0,
              decimals: 0,
            },
          ]
        : [
            {
              label: "均值分布熵 H",
              value: l.entropy,
              decimals: 2,
            },
          ],
    }));
  }, [state.labLogs]);

  const handleSaveLabLog = () => {
    logSeqRef.current += 1;
    const focusRow =
      labAttn.rows[Math.min(labFocusQ, labAttn.rows.length - 1)] ?? labAttn.rows[0];
    const entry: AttnLabLog = {
      id: `ATTN-LOG-${Date.now()}-${logSeqRef.current}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary: `${labAttn.preset.label} · ${labHead === "semantic" ? "语义头" : "句法头"} · d=${labDim} · ${labScaling ? "有缩放" : "无缩放"} · ${labCausal ? "因果遮罩" : "双向"}`,
      entropy: labAttn.meanEntropy,
      topWeightPct: Number((focusRow.topWeight * 100).toFixed(1)),
      focusEntropy: focusRow.normalizedEntropy,
      dimSize: labDim,
    };
    setState((p) => ({ ...p, labLogs: [entry, ...p.labLogs].slice(0, 12) }));
    showMessage.success(`已记台账：均值分布熵 = ${entry.entropy.toFixed(2)}`);
  };

  // Python 3 关 + 3 套沙箱
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "手写数值稳定 Softmax 归一化函数",
        goal: "先减去最大值防指数爆炸，再计算 exp 并归一化为和为 1.0 的概率分布。",
        targetHint:
          "思路：遍历 scores 中的每个原始分，先减去最大值 m 防止指数溢出，再逐项求自然指数组成列表。",
        blankCode: [
          "# 【挑战 1】实现数值稳定的 Softmax 概率归一化函数",
          "import math",
          "def softmax(scores):",
          "    m = max(scores)",
          "    # 填空①：构造减去最大值之后的指数列表 exps",
          "    exps = ___",
          "    total = sum(exps)",
          "    return [e / total for e in exps]",
          "",
        ].join("\n"),
        solutionCode: [
          "import math",
          "def softmax(scores):",
          "    m = max(scores)",
          "    exps = [math.exp(s - m) for s in scores]",
          "    total = sum(exps)",
          "    return [e / total for e in exps]",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "p = softmax([2.0, 2.0, 2.0])",
            "assert all(abs(x - 1/3) < 1e-6 for x in p)",
            'print("Softmax 均匀输出:", p)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "计算缩放点积注意力权重 attention_weights",
        goal: "完成 q 与多个键向量 k 的内积、除以 √d_k，并用 Softmax 输出归一化权重。",
        targetHint:
          "思路：将查询向量 q 与当前键向量 k 按维配对相乘求和得到点积，再除以维度 dk 的平方根完成缩放。",
        blankCode: [
          "# 【挑战 2】计算一条 Query 对一组 Key 的缩放点积权重分布",
          "import math",
          "def softmax(xs):",
          "    m = max(xs)",
          "    exps = [math.exp(v - m) for v in xs]",
          "    s = sum(exps)",
          "    return [e / s for e in exps]",
          "",
          "def attention_weights(q, keys):",
          "    dk = len(q)",
          "    scores = []",
          "    for k in keys:",
          "        # 填空①：计算 q 与 k 的点积，再除以 √dk 缩放",
          "        sc = ___",
          "        scores.append(sc)",
          "    return softmax(scores)",
          "",
        ].join("\n"),
        solutionCode: [
          "import math",
          "def softmax(xs):",
          "    m = max(xs)",
          "    exps = [math.exp(v - m) for v in xs]",
          "    s = sum(exps)",
          "    return [e / s for e in exps]",
          "",
          "def attention_weights(q, keys):",
          "    dk = len(q)",
          "    scores = []",
          "    for k in keys:",
          "        sc = sum(x * y for x, y in zip(q, k)) / math.sqrt(dk)",
          "        scores.append(sc)",
          "    return softmax(scores)",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "w = attention_weights([2.0, 0.0, 0.0, 0.0], [[2.0, 0.0, 0.0, 0.0], [0.0, 2.0, 0.0, 0.0]])",
            "assert w[0] > 0.85 and abs(sum(w) - 1.0) < 1e-6",
            'print("注意力权重:", w)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "实现带下三角因果遮罩的加权输出 causal_attention_step",
        goal: "只允许索引 ≤ pos 的历史词参与注意计算，并将结果权重乘回 values 向量。",
        targetHint:
          "思路：① 用列表切片仅保留下标 0 到 pos（含 pos）的键向量，屏蔽未来位置；② 对第 d 维特征，将每个可见位置 j 的权重与 values[j][d] 相乘后求和。",
        blankCode: [
          "# 【挑战 3】补全带 GPT 因果遮罩的单步注意力加权汇总输出",
          "import math",
          "def causal_attention_step(q, keys, values, pos):",
          "    # 填空①：截取含当前词及之前历史（0..pos），彻底屏蔽未来词",
          "    visible_keys = ___",
          "    dk = len(q)",
          "    scores = [sum(a*b for a,b in zip(q, k)) / math.sqrt(dk) for k in visible_keys]",
          "    m = max(scores)",
          "    exps = [math.exp(s - m) for s in scores]",
          "    weights = [e / sum(exps) for e in exps]",
          "    dim = len(values[0])",
          "    # 填空②：按 weights 对 visible values 逐维加权求和",
          "    out = [___ for d in range(dim)]",
          "    return out",
          "",
        ].join("\n"),
        solutionCode: [
          "import math",
          "def causal_attention_step(q, keys, values, pos):",
          "    visible_keys = keys[:pos + 1]",
          "    dk = len(q)",
          "    scores = [sum(a*b for a,b in zip(q, k)) / math.sqrt(dk) for k in visible_keys]",
          "    m = max(scores)",
          "    exps = [math.exp(s - m) for s in scores]",
          "    weights = [e / sum(exps) for e in exps]",
          "    dim = len(values[0])",
          "    out = [sum(weights[j] * values[j][d] for j in range(len(weights))) for d in range(dim)]",
          "    return out",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "ks = [[1.0, 0.0], [0.0, 1.0], [9.0, 9.0]]",
            "vs = [[1.0, 0.0], [0.0, 2.0], [100.0, 100.0]]",
            "o = causal_attention_step([1.0, 0.0], ks, vs, pos=1)",
            "assert o[0] > 0.5 and o[1] > 0.5 and o[0] < 2.0 and o[1] < 2.0",
            'print("带因果遮罩加权输出（未来[100,100]已被屏蔽）:", o)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "inspect_attn_row",
        label: "打印当前工作台选中 Query 对全句各词的权重明细",
        code: [
          "# 已注入当前工作台选中句子的注意力行 ATTN_STATE",
          'print(f"测试句: {ATTN_STATE[\'sentence\']}")',
          'print(f"当前 Query = {ATTN_STATE[\'queryToken\']} | 因果遮罩 = {ATTN_STATE[\'causalMask\']}")',
          "for tok, w in zip(ATTN_STATE['tokens'], ATTN_STATE['weights']):",
          '    print(f"  {tok:6s} -> {w*100:5.1f}%")',
          "",
        ].join("\n"),
      },
      {
        id: "compare_sqrt_dk",
        label: "实算 dk=64 时有/无除以 √d_k 的 Softmax 极端坍塌差距",
        code: [
          "import math",
          "def softmax(xs):",
          "    m = max(xs)",
          "    e = [math.exp(v - m) for v in xs]",
          "    s = sum(e)",
          "    return [v/s for v in e]",
          "base = [1.8, 0.5, 0.2]",
          "for dk in (4, 64):",
          "    raw = [x * math.sqrt(dk) for x in base]",
          "    unscaled = softmax(raw)",
          "    scaled = softmax([r / math.sqrt(dk) for r in raw])",
          '    print(f"dk={dk:2d} | 无缩放最高权重={max(unscaled)*100:6.2f}% | 有除以√dk={max(scaled)*100:6.2f}%")',
          "",
        ].join("\n"),
      },
      {
        id: "quadratic_memory",
        label: "测算自注意力 N×N 矩阵随上下文长度增长的平方级开销",
        code: [
          "for seq_len in (128, 1024, 8192, 32768):",
          "    pairs = seq_len * seq_len",
          '    print(f"文本长={seq_len:6d} tokens -> 注意力矩阵格子数 = {pairs:>13,d}")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const pronounBothWon = state.pronounHeavyDone && state.pronounSmallDone;

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 苹果双语境消歧",
      value: state.introAppleFlipped ? "已完成翻转对照" : "待切科技语境",
      sub: "同词根据上下文转向水果 vs 手机品牌",
      highlight: state.introAppleFlipped,
      jumpLabel: !state.introAppleFlipped ? "去消歧 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 消歧与防崩双关",
      value: `${pronounBothWon ? "指代✓" : "指代○"} · ${state.scaleRescueWon ? "÷√d✓" : "缩放○"}`,
      sub: "「它太大/小」消歧 + d_k=64 防崩",
      highlight: pronounBothWon && state.scaleRescueWon,
      jumpLabel: !pronounBothWon || !state.scaleRescueWon ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 注意力实验台账",
      value: state.labLogs.length > 0 ? `熵 ${state.labLogs[0].entropy.toFixed(2)}` : "未记台账",
      sub: `已保存 ${state.labLogs.length} 组多头/遮罩测试`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去试验 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "Softmax / 缩放点积 / 因果遮罩",
      highlight: state.passedPythonLevels.length >= 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const handleGenerateAutoDraft = (): ClassroomReportDraft => {
    const noteTrim = state.exploreNote.trim();
    const introRow0 = introAttn.rows[0];
    const introSummary = state.introAppleFlipped
      ? `已完成水果/科技双语境对照（当前「${introAttn.preset.label}」中「苹果」最强关注「${introRow0.topKeyToken}」${(introRow0.topWeight * 100).toFixed(1)}%）`
      : `当前仅查看「${introAttn.preset.label}」（「苹果」最强关注「${introRow0.topKeyToken}」${(introRow0.topWeight * 100).toFixed(1)}%，尚未切换科技语境）`;
    const exploreSummary = `探究台「${exploreAttn.preset.label}」（${expHead === "semantic" ? "语义头" : "句法头"} / 因果遮罩=${expCausal ? "开" : "关"}）Query「${exploreQueryRow.queryToken}」→ Top-1「${exploreQueryRow.topKeyToken}」${(exploreQueryRow.topWeight * 100).toFixed(1)}%`;

    const expRecords: string[] = [
      `Winograd 指代关：它太大 ${state.pronounHeavyDone ? "✓" : "○"} · 它太小 ${state.pronounSmallDone ? "✓" : "○"}`,
      `d_k=64 缩放救护关：${state.scaleRescueWon ? "已通关" : "未通关"}（当前 d_k=${c2Dim} / ÷√d_k=${c2Scaling ? "开" : "关"} → 分布熵=${c2Attn.rows[0].normalizedEntropy.toFixed(2)}、最高权重=${(c2Attn.rows[0].topWeight * 100).toFixed(1)}%）`,
    ];
    if (state.labLogs.length >= 2) {
      const latest = state.labLogs[0];
      const oldest = state.labLogs[state.labLogs.length - 1];
      expRecords.push(
        `实验台账共 ${state.labLogs.length} 组（首组「${oldest.summary}」H=${oldest.entropy.toFixed(2)}；最新「${latest.summary}」H=${latest.entropy.toFixed(2)}）`,
      );
    } else if (state.labLogs.length === 1) {
      const only = state.labLogs[0];
      expRecords.push(`实验台账已记录 1 组：${only.summary}（均值熵 H=${only.entropy.toFixed(2)}）`);
    } else {
      expRecords.push(
        `实验室当前「${labAttn.preset.label}」d_k=${labDim} / ÷√d_k=${labScaling ? "开" : "关"} / 因果遮罩=${labCausal ? "开" : "关"} → 均值熵 H=${labAttn.meanEntropy.toFixed(2)}`,
      );
    }
    expRecords.push(`Python 挑战：已通过 ${state.passedPythonLevels.length}/3 关`);

    const nTokens = labAttn.preset.tokens.length;

    return {
      groupName: state.reportDraft.groupName || "自注意力探究组",
      members: state.reportDraft.members,
      section1: [
        `【实测数据】${introSummary}；${exploreSummary}${noteTrim ? `；小组探究笔记：「${noteTrim}」` : ""}。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出 Q/K/V 权重如何随上下文完成多义词与指代消歧）",
      ].join("\n"),
      section2: [
        `【实测数据】${expRecords.join("；")}。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出高维除以 √d_k 与因果遮罩各自的作用规律）",
      ].join("\n"),
      section3: [
        `【实测数据】当前测试句「${labAttn.preset.sentence}」共 N=${nTokens} 词（注意力矩阵 N×N=${nTokens * nTokens} 格），因果遮罩=${labCausal ? "开" : "关"}，均值分布熵 H=${labAttn.meanEntropy.toFixed(2)}，已保存 ${state.labLogs.length} 组台账。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出 N×N 复杂度对长文本大模型显存与速度的影响）",
      ].join("\n"),
    };
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildAiLessonWorksheet("self-attention", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: SELF_ATTN_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
          extraRecords: [
            ...state.labLogs.slice(0, 3).map((l) => ({
              label: `注意力台账 ${l.timestamp}`,
              value: `${l.summary}（均值熵 ${l.entropy.toFixed(2)}）`,
            })),
            ...(state.exploreNote.trim()
              ? [{ label: "探究笔记", value: state.exploreNote.trim() }]
              : []),
          ],
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 6 课 · Transformer 自注意力
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 多义词动态消歧）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                同样叫「苹果」，大模型怎么一眼分清吃进嘴还是拿在手？
              </h2>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setIntroCtx("apple_fruit")}
                    className={cn(
                      "w-full rounded-lg border p-3.5 text-left",
                      introCtx === "apple_fruit"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)]",
                    )}
                  >
                    <div className="font-semibold text-[var(--ws-color-text)]">句 1：苹果 真 甜 很 好吃</div>
                    <div className="mt-0.5 text-[var(--ws-color-text-tertiary)]">水果语境</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIntroCtx("apple_tech");
                      setState((p) => ({ ...p, introAppleFlipped: true }));
                    }}
                    className={cn(
                      "w-full rounded-lg border p-3.5 text-left",
                      introCtx === "apple_tech"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)]",
                    )}
                  >
                    <div className="font-semibold text-[var(--ws-color-text)]">句 2：苹果 发布 新款 智能 手机</div>
                    <div className="mt-0.5 text-[var(--ws-color-text-tertiary)]">科技语境</div>
                  </button>
                </div>

                <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 leading-relaxed text-[var(--ws-color-text)]">
                  {introAttn.verdictText}
                </div>

                <Button type="button" onClick={() => goStep("explore")} className="h-10 w-full gap-1.5 text-xs font-semibold">
                  <span>带着疑问进入 ② 小组探究（解剖 N×N 注意力矩阵）</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <AttentionArcDiagramSvg
                  result={introAttn}
                  focusQueryIdx={0}
                  onSelectQuery={() => {}}
                />
                <div className="text-center font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  Query「苹果」最强关注：{introAttn.rows[0].topKeyToken}（{(introAttn.rows[0].topWeight * 100).toFixed(1)}%）· {introAttn.preset.meaningLabel}
                </div>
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
                    02 · 小组探究（约 8 分钟 · Q·K 匹配与因果遮罩透视台）
                  </span>
                  <ConceptTipPopover label="Q / K / V 速查" title="自注意力三角色与因果遮罩" variant="help">
                    <ul className="m-0 list-disc space-y-1 pl-4">
                      <li><strong>Q（Query）</strong>：当前正在理解的词，负责向全句发问。</li>
                      <li><strong>K（Key）</strong>：句中每个词的检索标签，与 Q 做点积打分。</li>
                      <li><strong>V（Value）</strong>：按 Softmax 权重提取并混合的真实语义内容。</li>
                      <li><strong>因果遮罩</strong>：将右侧未来词分数置为 <MathFormula tex={String.raw`-\infty`} />，使其权重归零。</li>
                    </ul>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  点击词元拆看 <MathFormula tex={String.raw`\mathbf{q}\cdot\mathbf{k}`} /> 权重，切换因果遮罩对比双向与单向读取
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("theory")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>总结规律进 ③ 理论讲解</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <div className="space-y-1.5">
                  <div className="font-semibold text-[var(--ws-color-text)]">切换测试句子</div>
                  <div className="flex flex-wrap gap-1.5">
                    {ATTENTION_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setExpPreset(p.id);
                          setExpFocusQ(p.defaultQueryIdx);
                        }}
                        className={cn(
                          "rounded border px-2.5 py-1.5 font-medium",
                          expPreset === p.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExpHead((h) => (h === "semantic" ? "syntax" : "semantic"))}
                    className="rounded border border-[var(--ws-color-border-secondary)] py-2 font-medium"
                  >
                    当前头：{expHead === "semantic" ? "语义消歧头" : "句法结构头"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpCausal((v) => !v)}
                    className={cn(
                      "rounded border py-2 font-medium",
                      expCausal
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)]",
                    )}
                  >
                    因果遮罩：{expCausal ? "开 (GPT 禁看右侧)" : "关 (双向通读)"}
                  </button>
                </div>

                <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3 font-mono">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-sans font-semibold text-[var(--ws-color-text)]">
                    <span>Query「{exploreQueryRow.queryToken}」逐词算分过程</span>
                    <MathFormula
                      tex={String.raw`s_j = \frac{\mathbf{q}\cdot\mathbf{k}_j}{\sqrt{d_k}}`}
                      className="text-xs text-[var(--ws-color-primary)]"
                    />
                  </div>
                  {exploreQueryRow.keys.map((k) => (
                    <div key={k.keyIdx} className="flex justify-between">
                      <span>K={k.keyToken}</span>
                      <span>
                        {k.masked ? (
                          <span className="inline-flex items-center gap-1 font-sans">
                            <span>遮罩</span>
                            <MathFormula tex={String.raw`(-\infty \to 0\%)`} />
                          </span>
                        ) : (
                          `score=${k.scaledScore.toFixed(2)} → ${(k.weight * 100).toFixed(1)}%`
                        )}
                      </span>
                    </div>
                  ))}
                </div>

                <textarea
                  rows={2}
                  value={state.exploreNote}
                  onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                  placeholder="对比开启因果遮罩前后热力图右上半区的变化..."
                  className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-4 lg:col-span-7">
                <AttentionArcDiagramSvg
                  result={exploreAttn}
                  focusQueryIdx={expFocusQ}
                  onSelectQuery={setExpFocusQ}
                />
                <AttentionHeatmapSvg
                  result={exploreAttn}
                  focusQueryIdx={expFocusQ}
                  onSelectQuery={setExpFocusQ}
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
                    03 · 理论讲解（约 8 分钟 · Transformer 自注意力四大机制）
                  </span>
                  <ConceptTipPopover label="术语速查" title="自注意力关键指标速查" variant="tip">
                    <ul className="m-0 list-disc space-y-1 pl-4">
                      <li><strong>缩放因子 <MathFormula tex={String.raw`\frac{1}{\sqrt{d_k}}`} /></strong>：防止高维点积过大导致 Softmax 梯度消失。</li>
                      <li><strong>归一化熵 <MathFormula tex={String.raw`H_{\text{norm}}`} /></strong>：衡量权重分散度；接近 0 表示坍塌成单峰，接近 1 表示均匀关注。</li>
                      <li><strong>多头（Multi-Head）</strong>：多个注意力头并行工作，有的盯语义消歧，有的盯主谓句法。</li>
                      <li><strong>平方级显存 <MathFormula tex={String.raw`\mathcal{O}(N^2)`} /></strong>：句长翻倍，注意力矩阵元素数翻 4 倍。</li>
                    </ul>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  <MathFormula
                    tex={String.raw`\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}}\right) V`}
                  />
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
                {slideIdx === 2 ? (
                  <>
                    <div className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-[var(--ws-color-text-secondary)]">
                        <MathFormula tex={String.raw`d_k = 64`} />
                        <span>高维缩放对照：</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setTheoryUseScaling((v) => !v)}
                        className={cn(
                          "rounded border px-2.5 py-1 font-semibold",
                          theoryUseScaling
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-red-300 bg-red-50 text-red-700",
                        )}
                      >
                        {theoryUseScaling ? "÷ √d_k：开" : "÷ √d_k：关"}
                      </button>
                    </div>
                    <ScalingEntropySvg
                      weights={theoryScaleAttn.rows[0].keys.map((k) => k.weight)}
                      tokens={["苹果", "真", "甜", "很", "好吃"]}
                      entropy={theoryScaleAttn.rows[0].normalizedEntropy}
                      dimSize={64}
                      useScaling={theoryUseScaling}
                    />
                  </>
                ) : (
                  <AttentionHeatmapSvg
                    result={theoryHeatAttn}
                    focusQueryIdx={theoryFocusQ}
                    onSelectQuery={setTheoryFocusQ}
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
                <Button type="button" size="sm" onClick={() => setSlideIdx((i) => i + 1)} className="h-9 gap-1 px-4 text-xs">
                  <span>下一页</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button type="button" size="sm" onClick={() => goStep("experiment")} className="h-9 gap-1 px-4 text-xs font-semibold">
                  <span>进入 ④ 试验探究与指代挑战</span>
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
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    <span>04 · 试验探究（约 12 分钟 · 指代消歧 +</span>
                    <MathFormula tex={String.raw`\div\sqrt{d_k}`} className="text-[var(--ws-color-primary)]" />
                    <span>救梯度 + Python 真代码）</span>
                  </span>
                  <ConceptTipPopover label="实验操作提示" title="自注意力三舞台玩法" variant="tip">
                    <ol className="m-0 list-decimal space-y-1 pl-4">
                      <li><strong>A 双关卡</strong>：分别验证「它太大 / 它太小」焦点翻转，再在 <MathFormula tex={String.raw`d_k=64`} /> 开启缩放救回分布熵。</li>
                      <li><strong>B 全景台</strong>：每次只改 1 个开关并保存台账，观察 <MathFormula tex={String.raw`\Delta H_{\text{norm}}`} /> 与自造句权重对比。</li>
                      <li><strong>C 代码关</strong>：在浏览器内直接完成 Softmax、缩放点积与因果遮罩 3 关编程。</li>
                    </ol>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  解开「它到底是谁」，救活 <MathFormula tex={String.raw`d_k = 64`} /> Softmax，并用 Python 手写自注意力
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("report")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>汇总成果进 ⑤ 小组汇报</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { id: "game" as const, icon: Gamepad2, title: "A. 指代消歧 & 防坍塌双关", sub: "奖杯/箱子反转 + 高维缩放救梯度" },
                { id: "lab" as const, icon: FlaskConical, title: "B. 自注意力全景实验台", sub: "多句 / 多头 / 维数 / 遮罩" },
                { id: "python" as const, icon: Code2, title: "C. 真 Python 代码接管", sub: "3 关 Softmax/权重/遮罩 + 自由试验场" },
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
                    onClick={() => setChallengeTab("pronoun")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "pronoun"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 1：「它太大 vs 它太小」Winograd 指代消歧 {pronounBothWon ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("scale")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "scale"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 2：救活 d_k=64 无缩放 Softmax 梯度崩塌 {state.scaleRescueWon ? "✓" : ""}
                  </button>
                </div>

                {challengeTab === "pronoun" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-3 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        对比仅一字之差的两句歧义句，验证代词「它」的关注焦点如何倒转。
                      </h3>
                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2">
                        <MathFormula
                          tex={String.raw`w_{\text{它}\to j} = \operatorname{softmax}_j\!\left(\frac{\mathbf{q}_{\text{它}}\cdot\mathbf{k}_j}{\sqrt{d_k}}\right)`}
                          display
                          className="[&_.katex]:text-xs sm:[&_.katex]:text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setC1Preset("pronoun_heavy")}
                        className={cn(
                          "w-full rounded border p-3 text-left font-medium",
                          c1Preset === "pronoun_heavy"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        ① 奖杯装不进箱子，因为它太「大」 {state.pronounHeavyDone ? "✓" : ""}
                      </button>
                      <button
                        type="button"
                        onClick={() => setC1Preset("pronoun_small")}
                        className={cn(
                          "w-full rounded border p-3 text-left font-medium",
                          c1Preset === "pronoun_small"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        ② 奖杯装不进箱子，因为它太「小」 {state.pronounSmallDone ? "✓" : ""}
                      </button>
                      {c1Attn && (
                        <div className="rounded-md bg-[var(--ws-color-surface-2)] p-3 font-medium">
                          {c1Attn.verdictText}
                        </div>
                      )}
                    </div>
                    <div className="lg:col-span-7">
                      {c1Attn ? (
                        <AttentionArcDiagramSvg result={c1Attn} focusQueryIdx={4} onSelectQuery={() => {}} />
                      ) : (
                        <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-6 text-center text-xs text-[var(--ws-color-text-secondary)]">
                          在左侧任选一句，绘制代词「它」的注意力弧线图
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：在 <MathFormula tex={String.raw`d_k = 64`} /> 下使分布熵恢复至{" "}
                        <MathFormula tex={String.raw`H_{\text{norm}} \ge 0.30`} />，解除 Softmax 单峰坍塌。
                      </h3>
                      <MathFormulaCard
                        label="高维缩放与分布熵判定"
                        tex={String.raw`\tilde{s}_{ij} = \frac{\mathbf{q}_i \cdot \mathbf{k}_j}{\sqrt{d_k}},\quad H_{\text{norm}} = -\frac{1}{\ln N}\sum_{j=1}^{N} w_j \ln w_j`}
                        plainExplain="维度扩大到 64 时，未缩放点积标准差变为 8 倍，Softmax 会把近全部权重压到单个词上；开启除以 √d_k 后熵值立即回升。"
                        legend={[
                          { tex: String.raw`\sqrt{64} = 8`, meaning: "维度 64 下的缩放除数" },
                          { tex: String.raw`H_{\text{norm}} \ge 0.30`, meaning: "本关判定分布恢复弹性的目标阈值" },
                        ]}
                      />
                      <div className="flex gap-2">
                        {([4, 16, 64] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setC2Dim(d)}
                            className={cn(
                              "flex-1 rounded border py-1.5 font-mono font-medium",
                              c2Dim === d
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            d<sub>k</sub>={d}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setC2Scaling((s) => !s)}
                        className={cn(
                          "w-full rounded-lg border py-2.5 font-semibold",
                          c2Scaling
                            ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "border-red-300 bg-red-50 text-red-700",
                        )}
                      >
                        {c2Scaling ? "已开启 ÷ √d_k 缩放 ✓" : "当前未缩放（点此开启 ÷ √d_k）"}
                      </button>
                      {c2PassingNow ? (
                        <div className="inline-flex items-center gap-1 font-bold text-[var(--ws-color-success)]">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>通关！高维 Softmax 分布重新平衡。</span>
                        </div>
                      ) : (
                        <div className="rounded-md bg-[var(--ws-color-surface-2)] p-2.5 text-[var(--ws-color-text-secondary)]">
                          {c2Dim !== 64 ? (
                            <span>
                              当前维度 <MathFormula tex={`d_k = ${c2Dim}`} />（任务需在 <MathFormula tex={String.raw`d_k = 64`} /> 验证）：维度从 {c2Dim} 升至 64 时，点积方差会放大多少倍？
                            </span>
                          ) : (
                            <span>
                              当前 <MathFormula tex={String.raw`d_k = 64`} /> 分布熵仅{" "}
                              <MathFormula tex={`H_{\\text{norm}} = ${c2Attn.rows[0].normalizedEntropy.toFixed(2)}`} />（最高权重{" "}
                              {(c2Attn.rows[0].topWeight * 100).toFixed(1)}%）：点积方差过大时，怎样缩放才能恢复分布弹性？
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="lg:col-span-7">
                      <ScalingEntropySvg
                        weights={c2Attn.rows[0].keys.map((k) => k.weight)}
                        tokens={c2Attn.preset.tokens}
                        entropy={c2Attn.rows[0].normalizedEntropy}
                        dimSize={c2Dim}
                        useScaling={c2Scaling}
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
                  <div className="flex flex-wrap gap-1.5">
                    {ATTENTION_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setLabPreset(p.id);
                          setLabFocusQ(p.defaultQueryIdx);
                        }}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          labPreset === p.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLabHead((h) => (h === "semantic" ? "syntax" : "semantic"))}
                      className="rounded border border-[var(--ws-color-border-secondary)] py-1.5 font-medium"
                    >
                      头：{labHead === "semantic" ? "语义消歧" : "句法连接"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLabCausal((v) => !v)}
                      className={cn(
                        "rounded border py-1.5 font-medium",
                        labCausal
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      因果遮罩：{labCausal ? "开" : "关"}
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    {([4, 16, 64] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setLabDim(d)}
                        className={cn(
                          "flex-1 rounded border py-1.5 font-mono",
                          labDim === d
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        d<sub>k</sub>={d}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setLabScaling((v) => !v)}
                      className={cn(
                        "flex-1 rounded border py-1.5 font-medium",
                        labScaling
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-red-300 bg-red-50 text-red-700",
                      )}
                    >
                      {labScaling ? "÷√d 开" : "÷√d 关"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-[var(--ws-color-text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <span>均值熵</span>
                      <MathFormula
                        tex={`H_{\\text{norm}} = ${labAttn.meanEntropy.toFixed(2)}`}
                        className="font-semibold text-[var(--ws-color-primary)]"
                      />
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span>矩阵格数</span>
                      <MathFormula
                        tex={`N^2 = ${labAttn.preset.tokens.length}^2 = ${labAttn.preset.tokens.length * labAttn.preset.tokens.length}`}
                        className="font-semibold text-[var(--ws-color-text)]"
                      />
                    </span>
                  </div>

                  <Button type="button" size="sm" onClick={handleSaveLabLog} className="h-9 w-full gap-1.5 text-xs font-semibold">
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>保存配置与分布熵至台账</span>
                  </Button>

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
                            <span className="flex shrink-0 items-center gap-1.5 font-mono font-bold text-[var(--ws-color-primary)]">
                              H={l.entropy.toFixed(2)}
                              <button
                                type="button"
                                onClick={() =>
                                  setState((p) => ({
                                    ...p,
                                    labLogs: p.labLogs.filter((x) => x.id !== l.id),
                                  }))
                                }
                                className="text-[var(--ws-color-text-tertiary)] hover:text-red-600"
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
                  <AttentionArcDiagramSvg
                    result={labAttn}
                    focusQueryIdx={labFocusQ}
                    onSelectQuery={setLabFocusQ}
                  />
                  <AttentionHeatmapSvg
                    result={labAttn}
                    focusQueryIdx={labFocusQ}
                    onSelectQuery={setLabFocusQ}
                  />
                </div>
              </div>

              <CustomAttentionBenchCard
                head={labHead}
                useScaling={labScaling}
                causalMask={labCausal}
                dimSize={labDim}
              />

              <LabLogCompareStrip
                items={labCompareItems}
                title="自注意力控制变量对照（任选两组实验看 Δ 差值）"
                emptyHint="只切换 1 项变量（如开关 ÷√d_k、切换 d_k 维度或开关因果遮罩）并再保存 1 组台账，即可自动对比 Δ 差值。"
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
                    已同步注入：当前句「{labAttn.preset.sentence}」Query 权重状态 <code>ATTN_STATE</code>
                  </span>
                }
                buildSandboxScript={(code) => {
                  const row = labAttn.rows[Math.min(labFocusQ, labAttn.rows.length - 1)] ?? labAttn.rows[0];
                  return buildSelfAttentionSandboxScript(
                    {
                      sentence: labAttn.preset.sentence,
                      queryToken: row.queryToken,
                      causalMask: labCausal,
                      tokens: labAttn.preset.tokens,
                      weights: row.keys.map((k) => k.weight),
                    },
                    code,
                  );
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
            courseBadge="人工智能基础 · 深度学习与大模型 · 第 6 课"
            lessonTitle="所有大模型的心脏：多义词靠谁消歧？（Transformer 自注意力）"
            cards={reportCards}
            sectionLabels={[
              "1. 动态消歧原理：自注意力怎样靠上下文扭转「苹果」「它」的词义？",
              "2. ÷√d_k 与因果遮罩：高维点积缩放在防崩塌里起到了什么作用？",
              "3. 平方级显存规律与长文本大模型挑战思考",
            ]}
            sectionPlaceholders={[
              "用 Q/K/V 图书馆检索思路描述消歧机制...",
              "对比 d_k=64 开/关 ÷√d_k 的 Softmax 变化及遮罩上三角效果...",
              "谈谈句长 N 翻倍时注意矩阵 N×N 格子数怎么膨胀...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={handleGenerateAutoDraft}
            quizQuestions={SELF_ATTN_QUIZ_QUESTIONS}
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
          <span>第 6 课 · Q/K/V 缩放点积矩阵与熵值全在浏览器实时计算</span>
        </div>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem(STORAGE_KEY);
            setState(DEFAULT_STATE);
            setIntroCtx("apple_fruit");
            setExpPreset("apple_tech");
            setExpFocusQ(0);
            setExpCausal(false);
            setExpHead("semantic");
            setSlideIdx(0);
            setTheoryFocusQ(0);
            setTheoryUseScaling(false);
            setExpTab("game");
            setChallengeTab("pronoun");
            setC1Preset(null);
            setC2Dim(64);
            setC2Scaling(false);
            setLabPreset("pronoun_heavy");
            setLabHead("semantic");
            setLabDim(16);
            setLabScaling(true);
            setLabCausal(false);
            setLabFocusQ(4);
            setResetEpoch((n) => n + 1);
            showMessage.info("已清空第 6 课本地记录");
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
