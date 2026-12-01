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
import { LessonHeaderBar } from "../../../../classroom/LessonHeaderBar";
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

function loadState(): PersistedAttnState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedAttnState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
      passedPythonLevels: Array.isArray(parsed.passedPythonLevels) ? parsed.passedPythonLevels : [],
      quizAnswers: parsed.quizAnswers ?? {},
      reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
    };
  } catch {
    return DEFAULT_STATE;
  }
}

const THEORY_SLIDES = [
  {
    badge: "原理 1 · Q / K / V 图书馆检索比喻",
    title: "每个词同时扮演三个角色：发问者 (Q)、标签 (K) 与内容本尊 (V)",
    desc: "去图书馆查资料：你心中的疑问是 Query；书脊上的关键词标签是 Key；匹配度最高的那几页正文精华是 Value。自注意力让句中的每个词同时去全句检索呼应词！",
    keyTakeaway: "不同于 CNN 只盯周围 3×3 小邻居，自注意力一步打通全句任意距离的两个词，无论隔了几个定语都能瞬间相连。",
  },
  {
    badge: "原理 2 · 缩放点积四步公式透明拆解",
    title: "Q·Kᵀ 打分 → ÷ √d_k 控温 → Softmax 变概率 → 加权聚合 V",
    desc: "第 1 步算两两内积匹配度；第 2 步除以 √d_k 控方差；第 3 步过 Softmax 使每一行权重总和刚好为 100%；第 4 步用这套百分比去加权汇总各词的 V。",
    keyTakeaway: "这样算完后，同一个词「苹果」在不同语境中输出的新向量就彻底分道扬镳。",
  },
  {
    badge: "原理 3 · 为什么要多此一举除以 √d_k？",
    title: "维度越高内积标准差越大——不除就会让 Softmax 崩成 99.9% 死锁！",
    desc: "在 d_k=64 时，如果不除以 √64=8，点积差异放大 8 倍，Softmax 输出直接极端化成某个词拿 99.9% 其余全零，反向传播梯度随之归零停止更新！",
    keyTakeaway: "除以 √d_k 正好把点积方差重新拉回 1.0，保住 Softmax 的柔软过渡与梯度流通。",
  },
  {
    badge: "原理 4 · 多头分工 & GPT 因果遮罩",
    title: "多头并发抓多种语言规律；上三角 -∞ 因果遮罩防止偷看下文",
    desc: "编码器（如 BERT）可双向通读整句话；而像 GPT 等「逐字接龙」模型，在位置 i 必须用 -∞ 遮罩所有未来位置 j>i，确保不能作弊偷看标准答案。",
    keyTakeaway: "N×N 矩阵虽然能够整句 GPU 并行算，但显存占用随句长平方级膨胀，也是上下文长度受限的主因。",
  },
] as const;

export const SelfAttentionLesson: React.FC<SelfAttentionLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PersistedAttnState>(() => loadState());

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

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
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

  const handleSaveLabLog = () => {
    const entry: AttnLabLog = {
      id: `ATTN-LOG-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary: `${labAttn.preset.label} · ${labHead === "semantic" ? "语义头" : "句法头"} · d=${labDim} · ${labScaling ? "有缩放" : "无缩放"}`,
      entropy: labAttn.meanEntropy,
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
        targetHint: "填空①：[math.exp(s - m) for s in scores]",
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
        targetHint: "填空①：sum(x*y for x,y in zip(q, k)) / math.sqrt(len(q))",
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
          "        # 填空①：计算点积并除以 math.sqrt(dk)",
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
        targetHint: "填空①：keys[:pos + 1]；填空②：sum(weights[j] * values[j][d] for j in range(len(weights)))",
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
    const bullets: string[] = [];
    if (pronounBothWon) bullets.push("验证同一代词「它」仅随句末「大/小」变化把焦点由奖杯切换至箱子");
    else if (state.pronounHeavyDone || state.pronounSmallDone) {
      bullets.push(`已完成部分指代消歧验证（${state.pronounHeavyDone ? "它太大✓" : ""}${state.pronounSmallDone ? "它太小✓" : ""}）`);
    }
    if (state.scaleRescueWon) bullets.push("在高维 d_k=64 实测开启 ÷√d_k 成功救活了原本坍塌成单峰 99% 的 Softmax");
    if (state.labLogs.length > 0) {
      bullets.push(
        `已记录 ${state.labLogs.length} 组注意力实验台账，最新：${state.labLogs[0].summary}（均值熵 ${state.labLogs[0].entropy.toFixed(2)}）`,
      );
    }
    if (state.passedPythonLevels.length > 0) bullets.push(`完成 Python 关卡 ${state.passedPythonLevels.join("、")}`);
    const sec2 =
      bullets.length > 0
        ? bullets.join("；")
        : `在「${labAttn.preset.label}」下测得当前均值分布熵为 ${labAttn.meanEntropy.toFixed(2)}`;

    const noteTrim = state.exploreNote.trim();
    const introSummary = state.introAppleFlipped
      ? "已完成「苹果」水果语境与科技语境的注意力翻转对照"
      : "待对比切换「苹果」科技语境";

    return {
      groupName: state.reportDraft.groupName || "自注意力探究组",
      members: state.reportDraft.members,
      section1: `自注意力计算每个词 Q 与全句每个词 K 的相似得分再过 Softmax 分配比重，把对应 V 加权组合进新表征（${introSummary}），从而彻底解决「苹果」「它」等多义与指代歧义。${noteTrim ? `小组探究笔记：「${noteTrim}」` : ""}`,
      section2: sec2,
      section3:
        `上三角因果遮罩（当前试验台${labCausal ? "已开启" : "当前关闭"}）保证了 GPT 等生成式大模型严格依赖上文做预测而不能偷看未来词；因为计算两两关系需要 N×N 矩阵，显存算力随句子变长呈平方增长。`,
    };
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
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
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 多义词动态消歧）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                同样叫「苹果」，大模型怎么一眼分清吃进嘴还是拿在手？
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                切换下面两句语境截然不同的话，观察词首「苹果」的自注意力连线如何受下文强烈吸引并立刻扭转语义判别！
              </p>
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
                    <div className="mt-0.5 text-[var(--ws-color-text-tertiary)]">水果语境 · 看「苹果」会盯紧哪个字？</div>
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
                    <div className="mt-0.5 text-[var(--ws-color-text-tertiary)]">科技语境 · 一键对比焦点如何漂移！</div>
                  </button>
                </div>

                <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 leading-relaxed text-[var(--ws-color-text)]">
                  <strong>实时消歧判别：</strong>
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
                <div className="text-center font-mono text-xs text-[var(--ws-color-primary)] font-semibold">
                  当前语义判断：{introAttn.preset.meaningLabel}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ② 小组探究 ================= */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  02 · 小组探究（约 8 分钟 · Q·K 匹配与因果遮罩透视台）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  点击词元与矩阵行，拆看每句的注意力比重，再试试遮住未来词！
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
                  <div className="font-semibold text-[var(--ws-color-text)]">
                    Query「{exploreQueryRow.queryToken}」逐词算分过程：
                  </div>
                  {exploreQueryRow.keys.map((k) => (
                    <div key={k.keyIdx} className="flex justify-between">
                      <span>K={k.keyToken}</span>
                      <span>
                        {k.masked
                          ? "遮罩 (-∞ → 0%)"
                          : `score=${k.scaledScore.toFixed(2)} → ${(k.weight * 100).toFixed(1)}%`}
                      </span>
                    </div>
                  ))}
                </div>

                <textarea
                  rows={2}
                  value={state.exploreNote}
                  onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                  placeholder="开启「因果遮罩」后，热力图右上半区变成什么样子？这对文本接龙有什么作用？"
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
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  03 · 理论讲解（约 8 分钟 · Transformer 自注意力四大机制）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  Attention(Q, K, V) = softmax(Q·Kᵀ / √d_k) · V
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
                <div className="rounded-lg border-l-4 border-[var(--ws-color-primary)] bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                  <strong>课堂要点：</strong>
                  {THEORY_SLIDES[slideIdx].keyTakeaway}
                </div>
              </div>
              <div className="space-y-3 lg:col-span-7">
                {slideIdx === 2 ? (
                  <>
                    <div className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">
                        点击切换对照 d_k=64 时缩放与否的分布对比：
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
                        {theoryUseScaling ? "已开启 ÷ √d_k（点击切换未缩放）" : "未缩放（点击开启 ÷ √d_k）"}
                      </button>
                    </div>
                    <ScalingEntropySvg
                      weights={
                        computeSelfAttention("apple_fruit", {
                          head: "semantic",
                          useScaling: theoryUseScaling,
                          causalMask: false,
                          dimSize: 64,
                        }).rows[0].keys.map((k) => k.weight)
                      }
                      tokens={["苹果", "真", "甜", "很", "好吃"]}
                      entropy={
                        computeSelfAttention("apple_fruit", {
                          head: "semantic",
                          useScaling: theoryUseScaling,
                          causalMask: false,
                          dimSize: 64,
                        }).rows[0].normalizedEntropy
                      }
                      dimSize={64}
                      useScaling={theoryUseScaling}
                    />
                  </>
                ) : (
                  <AttentionHeatmapSvg
                    result={computeSelfAttention(slideIdx === 1 ? "apple_tech" : "apple_fruit", {
                      head: slideIdx === 3 ? "syntax" : "semantic",
                      useScaling: true,
                      causalMask: slideIdx === 3,
                      dimSize: 16,
                    })}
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
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  04 · 试验探究（约 12 分钟 · 指代消歧 + ÷√d_k 救梯度 + Python 真代码）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  解开「它到底是谁」，救活 d_k=64 Softmax，并用 Python 手写自注意力
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("report")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>汇总成果进 ⑤ 小组汇报</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { id: "game" as const, icon: Gamepad2, title: "A. 指代消歧 & 防坍塌双关", sub: "奖杯/箱子反转 + 救活 ÷√d" },
                { id: "lab" as const, icon: FlaskConical, title: "B. 自注意力全景实验台", sub: "多句 / 多头 / 维数 / 遮罩" },
                { id: "python" as const, icon: Code2, title: "C. 真 Python 代码接管", sub: "3 关 Softmax/权重/遮罩 + 沙箱" },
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
                        任务目标：分别运行下面两句仅一字之差的经典歧义句，看代词「它」的注意力归属如何精准倒转！
                      </h3>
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
                      <div className="rounded-md bg-[var(--ws-color-surface-2)] p-3 font-medium">
                        {c1Attn
                          ? c1Attn.verdictText
                          : "请分别点击上方句①与句②，触发自注意力并观察「它」的连线焦点如何反转！"}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      {c1Attn ? (
                        <AttentionArcDiagramSvg result={c1Attn} focusQueryIdx={4} onSelectQuery={() => {}} />
                      ) : (
                        <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-6 text-center text-xs text-[var(--ws-color-text-secondary)]">
                          点击左侧「① 奖杯装不进箱子，因为它太『大』」或「② ……因为太『小』」即可实时绘制注意力弧线图
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：当维度升到 d_k=64 时未缩放 Softmax 权重几乎全压在一个词上（熵趋近 0），启用 ÷√d_k 救活分布式注意力！
                      </h3>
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
                            d_k={d}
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
                          {c2Dim === 64 && !c2Scaling
                            ? "⚠ 当前 d_k=64 未缩放，分布已崩塌成单峰！点击上方按钮开启 ÷ √d_k。"
                            : "请选择 d_k=64 并开启 ÷ √d_k，观测分布熵从接近 0 恢复到健康分布。"}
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
                        d={d}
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
                consoleRightMeta="Pyodide 离线自动批改"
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
          <span>第 6 课 · Q/K/V 缩放点积矩阵与熵值全在本地实时计算</span>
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
