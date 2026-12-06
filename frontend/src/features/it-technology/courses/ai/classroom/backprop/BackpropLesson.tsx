import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  FlaskConical,
  Gamepad2,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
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
import { BackpropStepperCard } from "./BackpropStepperCard";
import {
  ActivationDerivDualSvg,
  ActivationRaceChartSvg,
  BackpropFlowGraphSvg,
  GradientDecayBarSvg,
} from "./BackpropCanvas";
import {
  ACT_META,
  BACKPROP_QUIZ_QUESTIONS,
  DEAD_RELU_START_WEIGHTS,
  DEFAULT_BACKPROP_WEIGHTS,
  INTRO_WRONG_WEIGHTS,
  runActivationRace,
  simulateDeepGradientFlow,
  traceSingleSampleBackprop,
  type BackpropActKind,
  type BackpropEdgeId,
  type BackpropLabLog,
  type BackpropRaceDataset,
  type BackpropStepTrace,
  type EdgeBlameItem,
  type MiniNetWeights,
} from "./backpropEngine";
import { useLessonStep, usePersistedLessonState } from "../../../../classroom/useLessonSession";

interface BackpropLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ai_backprop_classroom_v1";

const CORE_QUESTION =
  "神经网络输出猜错了，误差怎么沿权重连线逐层追责？为什么 5 层网络用 Sigmoid 会出现梯度消失，而 ReLU 又可能「神经元死亡」？";

interface BackpropLabRecord extends BackpropLabLog {
  linearAccuracy?: number;
  bestLoss?: number;
}

interface PersistedBackpropState {
  introPkDone: boolean;
  manualBestLoss?: number;
  autoBpLoss?: number;
  exploreNote: string;
  vanishSaved: boolean;
  deadReluSaved: boolean;
  labLogs: BackpropLabRecord[];
  bestRaceAcc?: number;
  bestRaceSummary?: string;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedBackpropState = {
  introPkDone: false,
  exploreNote: "",
  vanishSaved: false,
  deadReluSaved: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

const ACTIVATION_FORMULA_CARDS: Record<
  BackpropActKind,
  {
    label: string;
    tex: string;
    plainExplain: string;
    legend: { tex: string; meaning: string }[];
  }
> = {
  relu: {
    label: "ReLU 激活函数与导数",
    tex: String.raw`f(z)=\max(0,z),\qquad f'(z)=\begin{cases}1, & z>0 \\ 0, & z\le 0\end{cases}`,
    plainExplain: "正半轴斜率恒为 1，梯度畅通无阻；但落到负半轴导数归零，神经元可能失活。",
    legend: [
      { tex: "z", meaning: "神经元激活前的加权和输入" },
      { tex: "f'(z)", meaning: "反向传播时乘上的局部斜率" },
    ],
  },
  leaky_relu: {
    label: "Leaky ReLU 激活函数与导数",
    tex: String.raw`f(z)=\begin{cases}z, & z>0 \\ 0.05z, & z\le 0\end{cases},\qquad f'(z)=\begin{cases}1, & z>0 \\ 0.05, & z\le 0\end{cases}`,
    plainExplain: "在负半轴留出 0.05 的微小通道，避免神经元落入负区后彻底锁死无法更新。",
    legend: [
      { tex: "0.05", meaning: "负半轴保留的泄漏斜率（防 Dead ReLU）" },
      { tex: "f'(z)", meaning: "正区为 1、负区为 0.05 的非零导数" },
    ],
  },
  sigmoid: {
    label: "Sigmoid 激活函数与导数",
    tex: String.raw`\sigma(z)=\frac{1}{1+e^{-z}},\qquad \sigma'(z)=\sigma(z)\big(1-\sigma(z)\big)\le 0.25`,
    plainExplain: "输出压在 (0,1) 内，但两端饱和区斜率趋近 0，且最大导数仅 0.25，深层连乘极易梯度消失。",
    legend: [
      { tex: String.raw`\sigma(z)`, meaning: "S 形输出概率值，范围 (0, 1)" },
      { tex: "0.25", meaning: "z=0 处达到的导数峰值上限" },
    ],
  },
  tanh: {
    label: "Tanh 激活函数与导数",
    tex: String.raw`f(z)=\tanh(z)=\frac{e^z-e^{-z}}{e^z+e^{-z}},\qquad f'(z)=1-\tanh^2(z)\le 1`,
    plainExplain: "输出以 0 为中心、原点最大导数为 1，比 Sigmoid 收敛快；但 |z| 很大时同样会饱和衰减。",
    legend: [
      { tex: String.raw`\tanh(z)`, meaning: "输出范围 (-1, 1) 的零中心双曲正切函数" },
      { tex: String.raw`1-\tanh^2(z)`, meaning: "z=0 时为 1，|z| 增大时趋近 0" },
    ],
  },
  linear: {
    label: "Linear 无非线性激活与导数",
    tex: String.raw`f(z)=z,\qquad f'(z)=1`,
    plainExplain: "导数处处为 1 不会衰减，但失去非线性折弯能力，多层叠加会退化成单条直线。",
    legend: [
      { tex: "f'(z)=1", meaning: "无衰减但也无法产生弯曲决策边界" },
    ],
  },
};

function fmtSigned(n: number): string {
  return n >= 0 ? n.toFixed(3) : `(${n.toFixed(3)})`;
}

function buildEdgeChainTex(
  edge: EdgeBlameItem,
  trace: BackpropStepTrace,
  weights: MiniNetWeights,
): string {
  const dOut = fmtSigned(trace.dOut);
  if (edge.id === "w_out1") {
    return String.raw`\frac{\partial L}{\partial w_{\text{out},1}} = \delta_{\text{out}}\cdot a_1 = ${dOut}\times ${fmtSigned(trace.ah[0])} = ${edge.grad.toFixed(4)}`;
  }
  if (edge.id === "w_out2") {
    return String.raw`\frac{\partial L}{\partial w_{\text{out},2}} = \delta_{\text{out}}\cdot a_2 = ${dOut}\times ${fmtSigned(trace.ah[1])} = ${edge.grad.toFixed(4)}`;
  }
  const isH1 = edge.id === "w11" || edge.id === "w12";
  const isX1 = edge.id === "w11" || edge.id === "w21";
  const hIdx = isH1 ? 0 : 1;
  const sub = edge.id.slice(1);
  const xLabel = isX1 ? "x_1" : "x_2";
  const xVal = isX1 ? trace.x1 : trace.x2;
  return String.raw`\frac{\partial L}{\partial w_{${sub}}} = \delta_{\text{out}}\cdot w_{\text{out},${hIdx + 1}}\cdot f'(z_${hIdx + 1})\cdot ${xLabel} = ${dOut}\times ${fmtSigned(weights.w2[hIdx])}\times ${fmtSigned(trace.daDz[hIdx])}\times ${fmtSigned(xVal)} = ${edge.grad.toFixed(4)}`;
}

const THEORY_SLIDES = [
  {
    id: "chain",
    badge: "01 · 链式法则追责",
    title: "误差从输出层倒流回来：每条边只按自己的“经手贡献”领罚单",
    desc: "反向传播沿路径把输出误差逐层回传，量化每条连线的责任大小：",
    keyTakeaway: "链上任一因子为 0（例如输入为 0 或激活导数为 0），该边梯度立刻归零。",
    tipTitle: "链式法则白话类比",
    tipBody: "就像接力赛跑慢了要复盘：最后成绩差 × 某棒交接权重 × 该棒是否被卡死 × 传入信号强弱，四项连乘就是这一棒应改的幅度。",
  },
  {
    id: "deriv",
    badge: "02 · 激活与导数开关",
    title: "非线性激活函数为何必须配一条“好求导”的斜率曲线？",
    desc: "阶跃函数几乎处处斜率为 0 无法训练；网络改用 ReLU / Tanh / Sigmoid 充当可控的梯度开关。",
    keyTakeaway: "拖右侧 z 探针看红线：Sigmoid 在饱和区导数趋近 0，ReLU 正半轴导数恒为 1。",
    tipTitle: "为什么导数决定学得动不动？",
    tipBody: "梯度下降每次改权重都要乘上 f'(z)。斜率接近 0 时，哪怕误差很大，乘出来的更新步长也几乎为 0，参数原地踏步。",
  },
  {
    id: "vanish",
    badge: "03 · 深层梯度消失",
    title: "0.25 × 0.25 × 0.25 × 0.25：Sigmoid 深层网络为何走不动？",
    desc: "Sigmoid 最大导数仅 0.25，每反传一层就被打折成 1/4 以下，5 层后浅层信号不到千分之一。",
    keyTakeaway: "改用正区导数为 1 的 ReLU 并控制初始化尺度，即可保住深层梯度回传。",
    tipTitle: "什么是「梯度消失」？",
    tipBody: "浅层权重离输出最远，误差信号要连乘很多层导数才能到达它；若每层导数都远小于 1，信号越传越小，浅层几乎完全学不到特征。",
  },
  {
    id: "dead",
    badge: "04 · Linear 退化 vs Dead ReLU",
    title: "两个极端：去激活退化成直线，偏置过负让 ReLU 彻底罢工",
    desc: "Linear 虽不衰减却不能折弯边界；ReLU 一旦落入负半区，导数归零会让神经元永久冻结。",
    keyTakeaway: "给偏置留正裕量，或换用负区保留 0.05 斜率的 Leaky ReLU，即可防止神经元死亡。",
    tipTitle: "什么是「神经元死亡（Dead ReLU）」？",
    tipBody: "当某个 ReLU 神经元的加权和 z 总是小于 0，它的输出和导数同时变成 0，之后无论怎么反向传播都分不到梯度，永远醒不过来。",
  },
] as const;

export const BackpropLesson: React.FC<BackpropLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState, resetPersistedState] = usePersistedLessonState(STORAGE_KEY, DEFAULT_STATE);

  // Step 1 情景引入：手调瞎猜 vs 链式自动改权（从一个严重猜错的低置信度初值出发）
  const [introWeights, setIntroWeights] = useState<MiniNetWeights>(INTRO_WRONG_WEIGHTS);
  const [introManualWout1, setIntroManualWout1] = useState(INTRO_WRONG_WEIGHTS.w2[0]);
  const [introManualSteps, setIntroManualSteps] = useState(0);

  // Step 2 小组探究：2->2->1 计算图反向追责
  const [expX1, setExpX1] = useState(0.8);
  const [expX2, setExpX2] = useState(-0.6);
  const [expTarget, setExpTarget] = useState<0 | 1>(1);
  const [expAct, setExpAct] = useState<BackpropActKind>("relu");
  const [expLr, setExpLr] = useState(0.45);
  const [expWeights, setExpWeights] = useState<MiniNetWeights>(DEFAULT_BACKPROP_WEIGHTS);
  const [expPhase, setExpPhase] = useState<"forward" | "backward" | "update">("backward");
  const [selectedEdgeId, setSelectedEdgeId] = useState<BackpropEdgeId>("w_out1");

  // Step 3 理论讲解
  const [slideIdx, setSlideIdx] = useState(0);
  const [probeZ, setProbeZ] = useState(0.75);
  const [theoryAct, setTheoryAct] = useState<BackpropActKind>("sigmoid");

  // Step 4 试验探究（双关卡 + 四激活对照台 + Python）
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"vanish" | "dead">("vanish");
  // 关卡 1：深层梯度消失救援
  const [vanishDepth, setVanishDepth] = useState(5);
  const [vanishAct, setVanishAct] = useState<BackpropActKind>("sigmoid");
  const [vanishInitScale, setVanishInitScale] = useState(1.0);
  // 关卡 2：唤醒死亡 ReLU
  const [deadAct, setDeadAct] = useState<BackpropActKind>("relu");
  const [deadBiasShift, setDeadBiasShift] = useState(-2.6);

  // 舞台 B 四激活同屏竞速实验室
  const [raceDataset, setRaceDataset] = useState<BackpropRaceDataset>("xor_hard");
  const [raceHidden, setRaceHidden] = useState(4);
  const [raceLr, setRaceLr] = useState(0.45);
  const [raceEpochs, setRaceEpochs] = useState(200);
  const [raceInitScale, setRaceInitScale] = useState(1.2);
  const [raceMetric, setRaceMetric] = useState<"accuracy" | "loss">("accuracy");
  const [resetKey, setResetKey] = useState(0);
  const logSeqRef = useRef(0);

  const handleResetLesson = () => {
    resetPersistedState();
    setIntroWeights(INTRO_WRONG_WEIGHTS);
    setIntroManualWout1(INTRO_WRONG_WEIGHTS.w2[0]);
    setIntroManualSteps(0);
    setExpX1(0.8);
    setExpX2(-0.6);
    setExpTarget(1);
    setExpAct("relu");
    setExpLr(0.45);
    setExpWeights(DEFAULT_BACKPROP_WEIGHTS);
    setExpPhase("backward");
    setSelectedEdgeId("w_out1");
    setSlideIdx(0);
    setProbeZ(0.75);
    setTheoryAct("sigmoid");
    setExpTab("game");
    setChallengeTab("vanish");
    setVanishDepth(5);
    setVanishAct("sigmoid");
    setVanishInitScale(1.0);
    setDeadAct("relu");
    setDeadBiasShift(-2.6);
    setRaceDataset("xor_hard");
    setRaceHidden(4);
    setRaceLr(0.45);
    setRaceEpochs(200);
    setRaceInitScale(1.2);
    setRaceMetric("accuracy");
    setResetKey((k) => k + 1);
    showMessage.info("已清空第 2 课本地记录与实验状态");
  };

  const [step, goStep] = useLessonStep(initialStep, onChangeStepUrl, (next, subTab) => {
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpTab(subTab);
    }
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  });

  // Step 1 计算
  const introManualWeights: MiniNetWeights = useMemo(
    () => ({
      ...INTRO_WRONG_WEIGHTS,
      w2: [introManualWout1, INTRO_WRONG_WEIGHTS.w2[1]],
    }),
    [introManualWout1],
  );
  const introManualTrace = useMemo(
    () => traceSingleSampleBackprop(introManualWeights, 0.9, -0.7, 1, "relu", 0.5),
    [introManualWeights],
  );
  const introAutoTrace = useMemo(
    () => traceSingleSampleBackprop(introWeights, 0.9, -0.7, 1, "relu", 0.5),
    [introWeights],
  );

  const handleApplyManualSlide = (val: number) => {
    setIntroManualWout1(val);
    setIntroManualSteps((c) => c + 1);
    const lossNow = traceSingleSampleBackprop(
      { ...INTRO_WRONG_WEIGHTS, w2: [val, INTRO_WRONG_WEIGHTS.w2[1]] },
      0.9,
      -0.7,
      1,
      "relu",
      0.5,
    ).loss;
    setState((prev) => ({
      ...prev,
      manualBestLoss:
        prev.manualBestLoss === undefined ? lossNow : Math.min(prev.manualBestLoss, lossNow),
    }));
  };

  const handleRunIntroBackprop = (steps = 4) => {
    let w = introWeights;
    for (let i = 0; i < steps; i += 1) {
      w = traceSingleSampleBackprop(w, 0.9, -0.7, 1, "relu", 0.6).nextWeights;
    }
    setIntroWeights(w);
    const fin = traceSingleSampleBackprop(w, 0.9, -0.7, 1, "relu", 0.6);
    setState((prev) => ({
      ...prev,
      introPkDone: true,
      autoBpLoss: fin.loss,
    }));
    showMessage.success(`链式追责更新 ${steps} 步后，Loss 降至 ${fin.loss.toFixed(4)}！`);
  };

  // Step 2 计算图追踪
  const exploreTrace = useMemo(
    () => traceSingleSampleBackprop(expWeights, expX1, expX2, expTarget, expAct, expLr),
    [expWeights, expX1, expX2, expTarget, expAct, expLr],
  );
  const selectedEdge =
    exploreTrace.edges.find((e) => e.id === selectedEdgeId) ?? exploreTrace.edges[0];

  const handleExploreStepUpdate = (rounds = 1) => {
    let w = expWeights;
    for (let i = 0; i < rounds; i += 1) {
      w = traceSingleSampleBackprop(w, expX1, expX2, expTarget, expAct, expLr).nextWeights;
    }
    setExpWeights(w);
    setExpPhase("update");
  };

  // Step 4 双关卡实时判定
  const vanishFlow = useMemo(
    () => simulateDeepGradientFlow(vanishDepth, vanishAct, vanishInitScale, 0.15),
    [vanishDepth, vanishAct, vanishInitScale],
  );
  const deadFlow = useMemo(
    () => simulateDeepGradientFlow(2, deadAct, 1.0, deadBiasShift),
    [deadAct, deadBiasShift],
  );

  const vanishCurrentPass =
    vanishDepth >= 5 && vanishFlow.survivalRatio >= 0.45 && vanishAct !== "linear";
  const deadCurrentPass = deadFlow.survivalRatio >= 0.05 && deadAct !== "linear";

  useEffect(() => {
    if (vanishCurrentPass) {
      setState((prev) => (prev.vanishSaved ? prev : { ...prev, vanishSaved: true }));
    }
  }, [vanishCurrentPass]);

  useEffect(() => {
    if (deadCurrentPass) {
      setState((prev) => (prev.deadReluSaved ? prev : { ...prev, deadReluSaved: true }));
    }
  }, [deadCurrentPass]);

  // Step 4 四激活同屏竞速
  const raceResult = useMemo(
    () =>
      runActivationRace(raceDataset, {
        hiddenSize: raceHidden,
        lr: raceLr,
        epochs: raceEpochs,
        initScale: raceInitScale,
      }),
    [raceDataset, raceHidden, raceLr, raceEpochs, raceInitScale],
  );

  const raceWinner = useMemo(() => {
    return [...raceResult.series].sort((a, b) => b.finalAccuracy - a.finalAccuracy)[0];
  }, [raceResult]);

  const labCompareItems: LabCompareItem[] = useMemo(() => {
    const hasExtended = state.labLogs.every(
      (x) => typeof x.linearAccuracy === "number" && typeof x.bestLoss === "number",
    );
    return state.labLogs.map((l) => ({
      id: l.id,
      label: `${l.bestActLabel} · ${l.summary}`,
      metrics: hasExtended
        ? [
            {
              label: "冠军准确率",
              value: l.bestAccuracy,
              unit: "%",
              decimals: 1,
              higherBetter: true,
            },
            {
              label: "Sigmoid 准确率",
              value: l.sigmoidAccuracy,
              unit: "%",
              decimals: 1,
              higherBetter: true,
            },
            {
              label: "Linear 准确率",
              value: l.linearAccuracy ?? 0,
              unit: "%",
              decimals: 1,
              higherBetter: true,
            },
            {
              label: "冠军最终 Loss",
              value: l.bestLoss ?? 0,
              decimals: 3,
              higherBetter: false,
            },
          ]
        : [
            {
              label: "冠军准确率",
              value: l.bestAccuracy,
              unit: "%",
              decimals: 1,
              higherBetter: true,
            },
            {
              label: "Sigmoid 准确率",
              value: l.sigmoidAccuracy,
              unit: "%",
              decimals: 1,
              higherBetter: true,
            },
            {
              label: "领先 Sigmoid",
              value: l.bestAccuracy - l.sigmoidAccuracy,
              unit: "%",
              decimals: 1,
            },
          ],
    }));
  }, [state.labLogs]);

  const handleSaveRaceLog = () => {
    const sig = raceResult.series.find((s) => s.act === "sigmoid");
    const lin = raceResult.series.find((s) => s.act === "linear");
    const datasetLabel =
      raceDataset === "xor_hard" ? "异或棋盘" : raceDataset === "rings" ? "同心圆" : "双月交错";
    logSeqRef.current += 1;
    const entry: BackpropLabRecord = {
      id: `BP-LOG-${Date.now()}-${logSeqRef.current}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      datasetLabel,
      summary: `${datasetLabel} · H=${raceHidden} · LR=${raceLr} · ${raceEpochs}轮`,
      bestActLabel: raceWinner.label,
      bestAccuracy: raceWinner.finalAccuracy,
      sigmoidAccuracy: sig?.finalAccuracy ?? 0,
      linearAccuracy: lin?.finalAccuracy ?? 0,
      bestLoss: raceWinner.finalLoss,
    };
    setState((prev) => {
      const nextLogs = [entry, ...prev.labLogs].slice(0, 12);
      const isNewBest = entry.bestAccuracy >= (prev.bestRaceAcc ?? 0);
      return {
        ...prev,
        labLogs: nextLogs,
        bestRaceAcc: isNewBest ? entry.bestAccuracy : prev.bestRaceAcc,
        bestRaceSummary: isNewBest
          ? `${entry.bestActLabel} (${entry.summary})`
          : prev.bestRaceSummary,
      };
    });
    showMessage.success(`已记录实验对照：冠军 ${raceWinner.label} (${raceWinner.finalAccuracy.toFixed(1)}%)`);
  };

  // Python 3 关与自由沙盒
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "手写 ReLU 与 Sigmoid 及其导数",
        goal: "同时写出 relu_and_grad(z) 与 sigmoid_and_grad(z)，在正负半区都能返回正确的激活值和导数斜率。",
        targetHint:
          "思路：① ReLU 按 z 是否大于 0 分两段：正半区原样输出且导数为 1，非正半区输出与导数均归零；② Sigmoid 的导数可直接用已求得的输出值 s 与 (1 - s) 相乘。",
        blankCode: [
          "# 【挑战 1】实现 ReLU 与 Sigmoid 的前向函数及反向导数",
          "import math",
          "",
          "def relu_and_grad(z):",
          "    # 填空①：返回二元组 (激活值, 局部导数)，z > 0 时导数为 1.0，否则为 0.0",
          "    return ___",
          "",
          "def sigmoid_and_grad(z):",
          "    s = 1.0 / (1.0 + math.exp(-max(-20, min(20, z))))",
          "    # 填空②：返回 Sigmoid 输出 s 与它的局部导数",
          "    return (s, ___)",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 1 · 参考答案】ReLU 与 Sigmoid 激活及导数",
          "import math",
          "",
          "def relu_and_grad(z):",
          "    return (z if z > 0 else 0.0, 1.0 if z > 0 else 0.0)",
          "",
          "def sigmoid_and_grad(z):",
          "    s = 1.0 / (1.0 + math.exp(-max(-20, min(20, z))))",
          "    return (s, s * (1.0 - s))",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "r_neg = relu_and_grad(-2.0)",
            "r_pos = relu_and_grad(3.0)",
            "s_zero = sigmoid_and_grad(0.0)",
            "s_sat = sigmoid_and_grad(6.0)",
            'print(f"ReLU(-2)={r_neg}, ReLU(3)={r_pos}")',
            'print(f"Sigmoid(0)=({s_zero[0]:.3f}, {s_zero[1]:.3f}), Sigmoid(6)斜率={s_sat[1]:.5f}")',
            "ok = (",
            "    r_neg == (0.0, 0.0)",
            "    and r_pos == (3.0, 1.0)",
            "    and abs(s_zero[0] - 0.5) < 1e-4",
            "    and abs(s_zero[1] - 0.25) < 1e-4",
            "    and s_sat[1] < 0.01",
            ")",
            "if ok:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "用链式法则计算隐藏层误差梯度",
        goal: "补全 hidden_weight_grad，用上游误差 × 输出边权 × 局部激活导数 × 输入特征，复现“Dead ReLU 时梯度归零”。",
        targetHint:
          "思路：沿反向传播路径，将输出层误差、下游输出权重、隐藏层局部激活导数和输入特征四个因子相乘；任一因子为 0 则该连线梯度归零。",
        blankCode: [
          "# 【挑战 2】链式法则追责公式：计算浅层某条连线 w11 应负的梯度",
          "def hidden_weight_grad(d_out, w_out, act_deriv, x_in):",
          "    # 填空①：按链式法则相乘返回 ∂L/∂w11",
          "    return ___",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 2 · 参考答案】链式法则计算隐藏权重梯度",
          "def hidden_weight_grad(d_out, w_out, act_deriv, x_in):",
          "    return d_out * w_out * act_deriv * x_in",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "g_alive = hidden_weight_grad(0.5, 0.8, 0.25, -0.4)",
            "g_dead = hidden_weight_grad(0.5, 0.8, 0.0, 1.2)",
            'print(f"正常路径梯度 = {g_alive:.4f} | 死亡ReLU梯度 = {g_dead:.4f}")',
            "if abs(g_alive - (-0.04)) < 1e-5 and g_dead == 0.0:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "写出完整 1 步反向传播权重更新",
        goal: "补全 gw2 与 gw1 的链式计算，驱动 1→1→1 ReLU 网络经 40 轮训练后准确预测目标 y=1.0！",
        targetHint:
          "思路：① 输出层权重梯度等于输出误差乘以隐藏层激活值；② 隐藏层权重梯度需经输出边权与局部激活导数逐层回传，再乘以输入特征 x。",
        blankCode: [
          "# 【挑战 3】写出输出层与隐藏层的双向梯度并用学习率更新参数",
          "import math",
          "",
          "def backprop_step(x, y, w1, b1, w2, b2, lr=0.5):",
          "    z1 = w1 * x + b1",
          "    a1 = z1 if z1 > 0 else 0.0",
          "    z2 = w2 * a1 + b2",
          "    y_hat = 1.0 / (1.0 + math.exp(-max(-20, min(20, z2))))",
          "    d_out = y_hat - y",
          "    # 填空①：输出层权重 w2 的梯度 gw2",
          "    gw2 = ___",
          "    act_d = 1.0 if z1 > 0 else 0.0",
          "    # 填空②：隐藏层权重 w1 的链式梯度 gw1",
          "    gw1 = ___",
          "    return (",
          "        w1 - lr * gw1,",
          "        b1 - lr * (d_out * w2 * act_d),",
          "        w2 - lr * gw2,",
          "        b2 - lr * d_out,",
          "    )",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 3 · 参考答案】完整 1 步反向传播参数更新",
          "import math",
          "",
          "def backprop_step(x, y, w1, b1, w2, b2, lr=0.5):",
          "    z1 = w1 * x + b1",
          "    a1 = z1 if z1 > 0 else 0.0",
          "    z2 = w2 * a1 + b2",
          "    y_hat = 1.0 / (1.0 + math.exp(-max(-20, min(20, z2))))",
          "    d_out = y_hat - y",
          "    gw2 = d_out * a1",
          "    act_d = 1.0 if z1 > 0 else 0.0",
          "    gw1 = d_out * w2 * act_d * x",
          "    return (",
          "        w1 - lr * gw1,",
          "        b1 - lr * (d_out * w2 * act_d),",
          "        w2 - lr * gw2,",
          "        b2 - lr * d_out,",
          "    )",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "import math",
            "w1, b1, w2, b2 = 0.6, 0.1, 0.8, -0.5",
            "for ep in range(1, 41):",
            "    w1, b1, w2, b2 = backprop_step(1.2, 1.0, w1, b1, w2, b2, 0.45)",
            "a1 = max(0.0, w1 * 1.2 + b1)",
            "y_hat = 1.0 / (1.0 + math.exp(-(w2 * a1 + b2)))",
            "loss = -math.log(max(1e-6, y_hat))",
            'print(f"40 轮后预测 y_hat = {y_hat:.4f}, 交叉熵 Loss = {loss:.4f}")',
            "if y_hat > 0.90 and loss < 0.12:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "blame_rank",
        label: "打印当前工作台 6 条连线追责排行榜",
        code: [
          "# 已注入当前步骤②计算图状态 NET_STATE",
          'print(f"输入=({NET_STATE[\'x1\']}, {NET_STATE[\'x2\']}), 目标={NET_STATE[\'target\']}, 激活={NET_STATE[\'act\']}")',
          'print(f"预测 y_hat = {NET_STATE[\'yHat\']:.4f}, 当前 Loss = {NET_STATE[\'loss\']:.4f}")',
          'print("\\n--- 连线误差梯度追责排行 ---")',
          "for e in sorted(NET_STATE['edges'], key=lambda item: abs(item['grad']), reverse=True):",
          "    print(f\"{e['label']:18s} | w={e['weight']:6.3f} | grad={e['grad']:7.4f} -> new_w={e['nextWeight']:6.3f}\")",
          "",
        ].join("\n"),
      },
      {
        id: "deep_decay",
        label: "模拟 6 层网络 Sigmoid vs ReLU 梯度衰减倍数",
        code: [
          "import math",
          "sig_d = 0.25  # Sigmoid 最大导数",
          "relu_d = 1.0  # ReLU 正区导数",
          'print("层深 | Sigmoid 梯度保留率 | ReLU 梯度保留率")',
          'print("-" * 46)',
          "for depth in range(1, 7):",
          "    s_ratio = sig_d ** depth",
          "    r_ratio = relu_d ** depth",
          '    print(f"{depth:3d}  | {s_ratio:16.6f}   | {r_ratio:14.4f}")',
          "",
        ].join("\n"),
      },
      {
        id: "wake_dead",
        label: "对比负偏置下 ReLU vs LeakyReLU 唤醒实验",
        code: [
          "def simulate(leaky_slope):",
          "    z = -2.5",
          "    w = 0.5",
          "    for _ in range(25):",
          "        grad_act = 1.0 if z > 0 else leaky_slope",
          "        w -= 0.4 * (-0.8) * grad_act * 1.2",
          "        z = w * 1.2 - 1.4",
          "    return w, z",
          "w_r, z_r = simulate(0.0)",
          "w_l, z_l = simulate(0.05)",
          'print(f"普通 ReLU (负斜率 0.00): 25 步后 w={w_r:.3f}, z={z_r:.3f} (彻底纹丝不动)")',
          'print(f"LeakyReLU (负斜率 0.05): 25 步后 w={w_l:.3f}, z={z_l:.3f} (成功复活跨越 z>0!)")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 盲猜 vs 链式进化",
      value: state.introPkDone
        ? `自动 Loss ${(state.autoBpLoss ?? 0).toFixed(3)}`
        : "待对比追责",
      sub:
        state.manualBestLoss !== undefined
          ? `手调最佳 ${state.manualBestLoss.toFixed(3)} vs 链式更新`
          : "对比盲目调参与反向传播效率",
      highlight: state.introPkDone,
      jumpLabel: !state.introPkDone ? "去体验 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 梯度双救护挑战",
      value: `${state.vanishSaved ? "防消失✓" : "防消失○"} · ${state.deadReluSaved ? "唤醒ReLU✓" : "唤醒○"}`,
      sub: "拯救 5 层 Sigmoid 衰减 + 唤醒死亡神经元",
      highlight: state.vanishSaved && state.deadReluSaved,
      jumpLabel: !state.vanishSaved || !state.deadReluSaved ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 四激活同屏竞速",
      value:
        state.bestRaceAcc !== undefined
          ? `${state.bestRaceAcc.toFixed(1)}%`
          : `当前冠军 ${raceWinner.finalAccuracy.toFixed(0)}%`,
      sub: state.bestRaceSummary || `已记录 ${state.labLogs.length} 条多激活竞速实验`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去竞速 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 代码接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "激活导数 + 链式追责 + 完整反向更新",
      highlight: state.passedPythonLevels.length === 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const slide = THEORY_SLIDES[slideIdx] ?? THEORY_SLIDES[0];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildAiLessonWorksheet("backprop-act", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: BACKPROP_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 2 课 · 反向传播与激活
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 误差追责挑战）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                答案猜错了，6 条神经连线谁该背锅？手调盲改 vs 反向传播自动进化
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                目标 <MathFormula tex="y=1" /> 却错判成{" "}
                <MathFormula tex={String.raw`\hat{y}=${introManualTrace.yHat.toFixed(2)}`} />（
                <MathFormula tex={String.raw`L=${introManualTrace.loss.toFixed(2)}`} />
                ）：先手拖单条权重，再对比链式法则同步追责。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-6">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                    方式 A：人类盲目手调单一权重 w_out1
                  </h3>
                  <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                    已调节 {introManualSteps} 次
                  </span>
                </div>
                <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-4 text-xs space-y-3">
                  <div className="flex justify-between font-mono">
                    <span>当前 w_out1 = {introManualWout1.toFixed(2)}</span>
                    <span className="font-bold text-amber-700">
                      预测 ŷ={introManualTrace.yHat.toFixed(3)} · Loss={introManualTrace.loss.toFixed(4)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-3}
                    max={3}
                    step={0.1}
                    value={introManualWout1}
                    onChange={(e) => handleApplyManualSlide(Number(e.target.value))}
                    className="w-full accent-[var(--ws-color-primary)]"
                    aria-label="手调输出权重"
                  />
                  <p className="m-0 text-[var(--ws-color-text-secondary)]">
                    只拧单条输出边改不了前面隐藏层权重；百万参数网络必须靠误差反传逐层追责。
                  </p>
                </div>
              </div>

              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-primary)]">
                    方式 B：链式法则反向传播（6 条边同步进化）
                  </h3>
                  <div className="flex items-center gap-2">
                    <ConceptTipPopover label="什么是链式追责？" title="为什么反向传播能同时改 6 条边？" align="right">
                      <p className="m-0">
                        链式法则按每条边对最终误差的贡献率 <MathFormula tex={String.raw`\frac{\partial L}{\partial w}`} /> 分配调整量：
                      </p>
                      <MathFormula
                        tex={String.raw`w \leftarrow w - \eta\,\frac{\partial L}{\partial w}`}
                        display
                      />
                      <p className="m-0 text-[var(--ws-color-text-secondary)]">
                        责任越大的边改得越多，6 条边一步同步朝降 Loss 方向移动。
                      </p>
                    </ConceptTipPopover>
                    <span className="whitespace-nowrap font-mono text-xs font-bold text-[var(--ws-color-primary)]">
                      ŷ={introAutoTrace.yHat.toFixed(3)} · Loss={introAutoTrace.loss.toFixed(4)}
                    </span>
                  </div>
                </div>
                <div className="space-y-2 rounded-lg bg-[var(--ws-color-surface-2)] p-4 text-xs">
                  <div className="font-semibold text-[var(--ws-color-text)]">当前责任最大 Top-3 连线：</div>
                  {introAutoTrace.blameRank.slice(0, 3).map((item) => (
                    <div key={item.id} className="flex items-center justify-between font-mono text-[var(--ws-color-text-secondary)]">
                      <span>{item.label}</span>
                      <span>梯度 {item.grad.toFixed(4)}</span>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button type="button" size="sm" onClick={() => handleRunIntroBackprop(4)} className="h-8 gap-1.5 px-3 text-xs">
                      <Play className="h-3.5 w-3.5" />
                      <span>链式自动追责更新 ×4 步</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setIntroWeights(INTRO_WRONG_WEIGHTS)}
                      className="h-8 gap-1 px-2.5 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>重置权重</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={() => goStep("explore")} className="h-9 gap-1.5 px-5 text-xs font-semibold">
                <span>带着疑问进入 ② 小组探究（解剖计算图追责）</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* ================= ② 小组探究 ================= */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  02 · 小组探究（约 8 分钟 · 双向计算图透明实验室）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  单步透视：前向算结果 → 反向按连线算梯度 → 权重进化
                </h2>
              </div>
              <Button type="button" size="sm" onClick={() => goStep("theory")} className="h-9 gap-1.5 px-4 text-xs font-semibold">
                <span>总结规律进 ③ 理论讲解</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-5 lg:grid-cols-12">
              <aside className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs lg:col-span-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--ws-color-text)]">样本与超参数控制</span>
                  <ConceptTipPopover label="实验怎么看？" title="透视计算图操作指引" variant="tip" align="right">
                    <p className="m-0">
                      ① 点击右侧任意连线，下方会即时展开该边的链式求导公式。
                    </p>
                    <p className="m-0">
                      ② 保持 <strong>ReLU</strong> 并点「载入死亡偏置反例」，观察隐藏节点 <MathFormula tex="f'=0" /> 时浅层梯度是否归零，再切 <strong>LeakyReLU</strong> 对比！
                    </p>
                  </ConceptTipPopover>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[var(--ws-color-text-secondary)]">输入 x1 ({expX1.toFixed(1)})</span>
                    <input
                      type="range"
                      min={-1.5}
                      max={1.5}
                      step={0.1}
                      value={expX1}
                      onChange={(e) => setExpX1(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--ws-color-text-secondary)]">输入 x2 ({expX2.toFixed(1)})</span>
                    <input
                      type="range"
                      min={-1.5}
                      max={1.5}
                      step={0.1}
                      value={expX2}
                      onChange={(e) => setExpX2(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--ws-color-text-secondary)]">真实标签 y：</span>
                  <div className="flex gap-1.5">
                    {([1, 0] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setExpTarget(t)}
                        className={cn(
                          "rounded border px-2.5 py-1 font-mono font-semibold",
                          expTarget === t
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        y={t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[var(--ws-color-text-secondary)]">隐藏层激活函数：</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["relu", "leaky_relu", "sigmoid", "tanh"] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setExpAct(k)}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          expAct === k
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {ACT_META[k].shortName}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[var(--ws-color-text-secondary)]">学习率 LR</span>
                    <span className="font-mono font-bold text-[var(--ws-color-primary)]">{expLr.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1.2}
                    step={0.05}
                    value={expLr}
                    onChange={(e) => setExpLr(Number(e.target.value))}
                    className="w-full accent-[var(--ws-color-primary)]"
                  />
                </label>

                <div className="flex flex-wrap gap-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
                  <Button type="button" size="sm" onClick={() => handleExploreStepUpdate(1)} className="h-8 gap-1 px-3 text-xs">
                    <Play className="h-3.5 w-3.5" />
                    <span>执行 1 步反向更新</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setExpWeights(DEAD_RELU_START_WEIGHTS)}
                    className="h-8 px-2.5 text-xs"
                  >
                    载入死亡偏置反例
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setExpWeights(DEFAULT_BACKPROP_WEIGHTS)}
                    className="h-8 px-2.5 text-xs"
                  >
                    重置正常权重
                  </Button>
                </div>

                <label className="block space-y-1">
                  <span className="font-medium text-[var(--ws-color-text)]">小组探究观察笔记</span>
                  <textarea
                    rows={2}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记录点击死亡 ReLU 后前面几条连线的梯度变成了什么..."
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2 text-xs"
                  />
                </label>
              </aside>

              <div className="space-y-4 lg:col-span-8">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "forward", label: "① 查看前向权重 w" },
                      { id: "backward", label: "② 查看反向梯度 ∂L/∂w" },
                      { id: "update", label: "③ 查看更新后权重" },
                    ] as const
                  ).map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => setExpPhase(ph.id)}
                      className={cn(
                        "rounded-md border px-3 py-1.5 text-xs font-medium",
                        expPhase === ph.id
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {ph.label}
                    </button>
                  ))}
                </div>

                <BackpropFlowGraphSvg
                  trace={exploreTrace}
                  phase={expPhase}
                  selectedEdgeId={selectedEdgeId}
                  onSelectEdge={setSelectedEdgeId}
                  projectorMode={projectorMode}
                />

                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs space-y-2">
                  <div className="font-semibold text-[var(--ws-color-primary)]">
                    当前选中连线：{selectedEdge.label}
                  </div>
                  <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-[var(--ws-color-text)]">
                    <MathFormula tex={buildEdgeChainTex(selectedEdge, exploreTrace, expWeights)} display />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[var(--ws-color-text-secondary)]">
                    <span>权重更新：</span>
                    <MathFormula
                      tex={String.raw`w_{\text{new}} = ${selectedEdge.weight.toFixed(3)} - ${expLr.toFixed(2)}\times ${fmtSigned(selectedEdge.grad)} = ${selectedEdge.nextWeight.toFixed(4)}`}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ③ 理论讲解 ================= */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                03 · 理论讲解（约 8 分钟 · 4 页互动原理拆解）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                {slide.title}
              </h2>
            </header>

            <div className="grid gap-2 sm:grid-cols-4">
              {THEORY_SLIDES.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left text-xs transition-colors",
                    slideIdx === idx
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                  )}
                >
                  {s.badge}
                </button>
              ))}
            </div>

            <div className="grid gap-6 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-block rounded-full bg-[var(--ws-color-primary-soft)] px-3 py-1 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    {slide.badge}
                  </span>
                  <ConceptTipPopover label="术语速查" title={slide.tipTitle} align="right">
                    <p className="m-0">{slide.tipBody}</p>
                  </ConceptTipPopover>
                </div>
                <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text)]">{slide.desc}</p>

                {slideIdx === 0 && (
                  <MathFormulaCard
                    label="反向传播链式法则公式"
                    tex={String.raw`\frac{\partial L}{\partial w_{11}} = (\hat{y}-y)\cdot w_{\text{out},1}\cdot f'(z_1)\cdot x_1`}
                    plainExplain="输出误差沿路径连乘下游权重、局部激活导数与输入特征；任一环为 0，整条边梯度即归零。"
                    legend={[
                      { tex: String.raw`\hat{y}-y`, meaning: "输出层误差 δ_out" },
                      { tex: String.raw`w_{\text{out},1}`, meaning: "隐藏层到输出层的连线权重" },
                      { tex: String.raw`f'(z_1)`, meaning: "隐藏层激活函数的局部导数" },
                      { tex: "x_1", meaning: "流入该连线的输入特征" },
                    ]}
                  />
                )}
                {slideIdx === 1 && (
                  <MathFormulaCard
                    label={ACTIVATION_FORMULA_CARDS[theoryAct].label}
                    tex={ACTIVATION_FORMULA_CARDS[theoryAct].tex}
                    plainExplain={ACTIVATION_FORMULA_CARDS[theoryAct].plainExplain}
                    legend={ACTIVATION_FORMULA_CARDS[theoryAct].legend}
                  />
                )}
                {slideIdx === 2 && (
                  <MathFormulaCard
                    label="深层 Sigmoid 梯度连乘衰减"
                    tex={String.raw`\left|\frac{\partial L}{\partial z_1}\right| \le \prod_{k=1}^{D}\sigma'(z_k) \le 0.25^D \xrightarrow{D=5} 0.00098`}
                    plainExplain="每反向穿过 1 层 Sigmoid，梯度最多只剩 1/4；连续 5 层后浅层梯度不到千分之一。"
                    legend={[
                      { tex: "D", meaning: "网络深度（本图展示 D=5 层）" },
                      { tex: String.raw`\sigma'(z_k)\le 0.25`, meaning: "Sigmoid 在任意点的最大斜率上限" },
                    ]}
                  />
                )}
                {slideIdx === 3 && (
                  <MathFormulaCard
                    label="Dead ReLU 冻结 vs Leaky ReLU 唤醒"
                    tex={String.raw`\text{ReLU}(z\le 0): f'(z)=0 \implies \Delta w=0 \quad\text{vs}\quad \text{Leaky}: f'(z)=0.05`}
                    plainExplain="普通 ReLU 落入负半区导数严格为 0，权重永久冻结；Leaky ReLU 保留 0.05 负斜率，让梯度继续回传。"
                    legend={[
                      { tex: String.raw`\Delta w = -\eta\frac{\partial L}{\partial w}`, meaning: "单步参数更新量" },
                      { tex: "0.05", meaning: "Leaky ReLU 负半轴保留的微小斜率" },
                    ]}
                  />
                )}

                <div className="rounded-lg border-l-4 border-[var(--ws-color-primary)] bg-[var(--ws-color-surface-2)] p-3.5 text-xs leading-relaxed text-[var(--ws-color-text)]">
                  {slide.keyTakeaway}
                </div>

                {slideIdx === 1 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(["relu", "leaky_relu", "sigmoid", "tanh", "linear"] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setTheoryAct(k)}
                        className={cn(
                          "rounded border px-2.5 py-1 text-xs font-medium",
                          theoryAct === k
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {ACT_META[k].shortName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-7">
                {slideIdx === 0 && (
                  <BackpropFlowGraphSvg
                    trace={exploreTrace}
                    phase="backward"
                    selectedEdgeId={selectedEdgeId}
                    onSelectEdge={setSelectedEdgeId}
                    projectorMode={projectorMode}
                  />
                )}
                {slideIdx === 1 && (
                  <ActivationDerivDualSvg
                    act={theoryAct}
                    probeZ={probeZ}
                    onChangeProbeZ={setProbeZ}
                  />
                )}
                {slideIdx === 2 && (
                  <GradientDecayBarSvg flow={simulateDeepGradientFlow(5, "sigmoid", 1.0, 0.15)} />
                )}
                {slideIdx === 3 && (
                  <GradientDecayBarSvg flow={simulateDeepGradientFlow(4, "relu", 1.0, -2.5)} />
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
                <Button type="button" onClick={() => goStep("experiment")} className="h-9 gap-1.5 px-5 text-xs font-semibold">
                  <span>进入 ④ 试验探究平台</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </footer>
          </div>
        )}

        {/* ================= ④ 试验探究 ================= */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 pb-10">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    04 · 试验探究（约 12 分钟 · 梯度救护 + 四激活竞速 + Python 真代码）
                  </span>
                  <h2 className={cn("mt-0.5 m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                    救活深层梯度消失、唤醒死亡 ReLU，再跑四激活同屏竞速
                  </h2>
                </div>
                <Button type="button" size="sm" onClick={() => goStep("report")} className="h-9 gap-1.5 px-4 text-xs font-semibold">
                  <span>汇总成果进 ⑤ 小组汇报</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="grid gap-2.5 md:grid-cols-3">
                {(
                  [
                    { id: "game", icon: Gamepad2, title: "A. 深层故障救援挑战", sub: "防梯度消失 & 唤醒 Dead ReLU" },
                    { id: "lab", icon: FlaskConical, title: "B. 四激活同屏竞速台", sub: "ReLU / Tanh / Sigmoid / Linear" },
                    { id: "python", icon: Code2, title: "C. 真 Python 代码接管", sub: "3 关导数/链式手写 + 浏览器实测" },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = expTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setExpTab(t.id)}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                        active
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-[var(--ws-color-primary)]" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--ws-color-text)]">{t.title}</div>
                        <div className="truncate text-xs text-[var(--ws-color-text-tertiary)]">{t.sub}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </header>

            {/* 舞台 A：双救援挑战 */}
            {expTab === "game" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setChallengeTab("vanish")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium",
                        challengeTab === "vanish"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      <Swords className="h-3.5 w-3.5" />
                      <span>关卡 1：救活 5 层梯度消失 {state.vanishSaved && "✓"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChallengeTab("dead")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium",
                        challengeTab === "dead"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>关卡 2：唤醒死亡 ReLU 神经元 {state.deadReluSaved && "✓"}</span>
                    </button>
                  </div>
                  <ConceptTipPopover label="救援提示" title="两个深层故障的排查思路" variant="tip" align="right">
                    <p className="m-0">
                      <strong>关卡 1</strong>：梯度按 <MathFormula tex={String.raw`\prod f'(z_k)`} /> 连乘衰减，选正区导数为 1 的非线性激活才能稳住 5 层。
                    </p>
                    <p className="m-0">
                      <strong>关卡 2</strong>：偏置为 −2.6 时落入 <MathFormula tex="z<0" />，换成负区有斜率的 <strong>LeakyReLU</strong> 或调高偏置即可唤醒。
                    </p>
                  </ConceptTipPopover>
                </div>

                {challengeTab === "vanish" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：在网络深度 ≥ 5 层的前提下，把最浅层梯度保留率拉升到 ≥ 45%（且不使用 Linear 无激活）
                      </h3>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>网络深度 Depth</span>
                          <span className="font-mono font-bold">{vanishDepth} 层</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={6}
                          step={1}
                          value={vanishDepth}
                          onChange={(e) => setVanishDepth(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <div className="space-y-1.5">
                        <div>切换激活函数：</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(["sigmoid", "tanh", "relu", "leaky_relu", "linear"] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => setVanishAct(k)}
                              className={cn(
                                "rounded border px-2 py-1.5 font-medium",
                                vanishAct === k
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)]",
                              )}
                            >
                              {ACT_META[k].shortName}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>权重初始化尺度</span>
                          <span className="font-mono font-bold">{vanishInitScale.toFixed(1)}×</span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={1.8}
                          step={0.1}
                          value={vanishInitScale}
                          onChange={(e) => setVanishInitScale(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <div
                        className={cn(
                          "rounded-md p-3 font-medium",
                          vanishCurrentPass
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                        )}
                      >
                        {vanishFlow.diagnosisText}
                        {vanishCurrentPass ? (
                          <div className="mt-1 inline-flex items-center gap-1 font-bold">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>已救活深层梯度回传！</span>
                          </div>
                        ) : vanishDepth < 5 ? (
                          <div className="mt-1">
                            当前仅 {vanishDepth} 层（需保持 ≥ 5 层）：加深回 5 层后，浅层梯度为何会衰减？
                          </div>
                        ) : vanishAct === "linear" ? (
                          <div className="mt-1">
                            无激活 Linear 虽无折旧，但多层叠加会退化成一条直线；哪种非线性激活既能折弯边界又能稳住导数？
                          </div>
                        ) : (
                          <div className="mt-1">
                            当前最浅层仅保留 {(vanishFlow.survivalRatio * 100).toFixed(2)}%（目标 ≥ 45%）：查查该激活函数的最大导数，5 层连乘为何缩水？
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      <GradientDecayBarSvg flow={vanishFlow} />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：初始偏置过负（-2.6）让神经元落入零梯度死区；调节激活或偏置使梯度保留率恢复至 ≥ 5%（禁用 Linear）。
                      </h3>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(["relu", "leaky_relu", "tanh"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setDeadAct(k)}
                            className={cn(
                              "rounded border px-2 py-1.5 font-medium",
                              deadAct === k
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            {ACT_META[k].shortName}
                          </button>
                        ))}
                      </div>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>神经元偏置偏移 biasShift</span>
                          <span className="font-mono font-bold">{deadBiasShift.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={-3.0}
                          max={1.0}
                          step={0.2}
                          value={deadBiasShift}
                          onChange={(e) => setDeadBiasShift(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <div
                        className={cn(
                          "rounded-md p-3 font-medium",
                          deadCurrentPass
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                        )}
                      >
                        {deadFlow.diagnosisText}
                        {deadCurrentPass ? (
                          <div className="mt-1 inline-flex items-center gap-1 font-bold">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>已成功唤醒神经元梯度回传！</span>
                          </div>
                        ) : (
                          <div className="mt-1">
                            当前梯度保留率 {(deadFlow.survivalRatio * 100).toFixed(2)}%（目标 ≥ 5%）：当神经元总输入 <MathFormula tex="z < 0" /> 时，哪种机制能避免斜率彻底归零？
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      <GradientDecayBarSvg flow={deadFlow} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 舞台 B：四激活函数同屏竞速台 */}
            {expTab === "lab" && (
              <div className="space-y-4">
                <div className="grid gap-5 lg:grid-cols-12">
                <aside className="space-y-3.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs lg:col-span-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ws-color-text)]">选择竞速战场与训练超参</span>
                    <ConceptTipPopover label="调参指南" title="初始化尺度与学习率的作用" variant="tip" align="right">
                      <p className="m-0">
                        <strong>初始化尺度</strong>：太小易让信号微弱，太大易把 Sigmoid/Tanh 推入饱和死区。
                      </p>
                      <p className="m-0">
                        <strong>控制变量法</strong>：每次只改 1 个滑块并「保存本组竞速对比」，用下方 Δ 对比条直接看差值。
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "xor_hard", label: "异或棋盘" },
                        { id: "rings", label: "同心圆" },
                        { id: "moons", label: "双月交错" },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setRaceDataset(d.id)}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          raceDataset === d.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>

                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span>隐藏宽度 H</span>
                      <span className="font-mono font-bold">{raceHidden}</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={8}
                      step={1}
                      value={raceHidden}
                      onChange={(e) => setRaceHidden(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span>学习率 LR</span>
                      <span className="font-mono font-bold">{raceLr.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={raceLr}
                      onChange={(e) => setRaceLr(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span>训练轮数 Epochs</span>
                      <span className="font-mono font-bold">{raceEpochs}</span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={320}
                      step={20}
                      value={raceEpochs}
                      onChange={(e) => setRaceEpochs(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span>初始化尺度</span>
                      <span className="font-mono font-bold">{raceInitScale.toFixed(1)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.0}
                      step={0.2}
                      value={raceInitScale}
                      onChange={(e) => setRaceInitScale(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>

                  <Button type="button" size="sm" onClick={handleSaveRaceLog} className="h-8 w-full gap-1.5 text-xs">
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>保存本组竞速对比至实验台账</span>
                  </Button>

                  {state.labLogs.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-2">
                      <div className="font-semibold text-[var(--ws-color-text)]">实验台账（{state.labLogs.length}）</div>
                      <div className="max-h-32 space-y-1 overflow-y-auto">
                        {state.labLogs.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2 py-1"
                          >
                            <span className="truncate text-[var(--ws-color-text-secondary)]">
                              {l.bestActLabel} · {l.summary}
                            </span>
                            <span className="flex shrink-0 items-center gap-1 font-mono font-bold text-[var(--ws-color-primary)]">
                              {l.bestAccuracy.toFixed(0)}%
                              <button
                                type="button"
                                aria-label="删除台账"
                                onClick={() =>
                                  setState((prev) => ({
                                    ...prev,
                                    labLogs: prev.labLogs.filter((x) => x.id !== l.id),
                                  }))
                                }
                                className="text-[var(--ws-color-text-tertiary)] hover:text-red-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </aside>

                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-8">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setRaceMetric("accuracy")}
                      className={cn(
                        "rounded border px-2.5 py-1 text-xs font-medium",
                        raceMetric === "accuracy"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      准确率曲线
                    </button>
                    <button
                      type="button"
                      onClick={() => setRaceMetric("loss")}
                      className={cn(
                        "rounded border px-2.5 py-1 text-xs font-medium",
                        raceMetric === "loss"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      损失 Loss 曲线
                    </button>
                  </div>

                  <ActivationRaceChartSvg series={raceResult.series} metric={raceMetric} />

                  <div className="grid gap-2.5 sm:grid-cols-4">
                    {raceResult.series.map((s) => (
                      <div key={s.act} className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                        <div className="font-semibold text-[var(--ws-color-text)]">{s.label}</div>
                        <div className="mt-1 font-mono text-lg font-bold text-[var(--ws-color-primary)]">
                          {s.finalAccuracy.toFixed(1)}%
                        </div>
                        <div className="font-mono text-[var(--ws-color-text-tertiary)]">
                          Loss {s.finalLoss.toFixed(3)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <BackpropStepperCard />

              <LabLogCompareStrip
                items={labCompareItems}
                title="四激活竞速控制变量对照（任选两组实验看 Δ 差值）"
                emptyHint="只改 1 项超参（如隐藏宽度、学习率、训练轮数或数据集）并再保存 1 组竞速结果，即可自动计算两组实验的 Δ 指标差值。"
              />
            </div>
            )}

            {/* 舞台 C：真 Python 代码接管 */}
            {expTab === "python" && (
              <PythonArenaShell
                key={resetKey}
                helperName="dl_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo={
                  <>
                    已自动注入当前第 ② 步反向追责算图状态{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">NET_STATE</code>
                  </>
                }
                buildSandboxScript={(userCode) =>
                  [
                    "import json",
                    `NET_STATE = json.loads(${JSON.stringify(JSON.stringify(exploreTrace))})`,
                    userCode,
                  ].join("\n")
                }
                runChallengeLabel="运行并评测反向传播代码"
                passedLevels={state.passedPythonLevels}
                onPassLevel={(lv) =>
                  setState((prev) =>
                    prev.passedPythonLevels.includes(lv)
                      ? prev
                      : { ...prev, passedPythonLevels: [...prev.passedPythonLevels, lv].sort() },
                  )
                }
                consoleRightMeta="浏览器 Python 实测"
              />
            )}
          </div>
        )}

        {/* ================= ⑤ 小组汇报 ================= */}
        {step === "report" && (
          <ReportStepShell
            courseBadge="高中信息技术选修 · 深度学习与大模型课堂小组汇报"
            lessonTitle="《反向传播 & 激活函数：答案错了谁背锅？》"
            cards={reportCards}
            sectionLabels={[
              "误差追责发现：链式法则如何把输出误差按贡献分到每条连线？",
              "激活函数与深度对照：Sigmoid 梯度消失、Linear 退化与 ReLU 死亡有何规律？",
              "从 2 层反向传播到百层深度网络的工程启示",
            ]}
            sectionPlaceholders={[
              "写下链式法则里哪几个因数共同决定了某条权重的更新幅度...",
              "总结为什么 5 层以上不能全用 Sigmoid，以及怎么避免 Dead ReLU...",
              "联系今天大模型百层结构，说说梯度顺畅回传为什么至关重要...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={() => {
              const step1Data = state.introPkDone
                ? `手调最佳 Loss=${(state.manualBestLoss ?? introManualTrace.loss).toFixed(4)} vs 链式自动更新 Loss=${(state.autoBpLoss ?? introAutoTrace.loss).toFixed(4)}`
                : `当前手调 Loss=${introManualTrace.loss.toFixed(4)}（尚未执行链式自动更新对比）`;
              const notePart = state.exploreNote.trim()
                ? `；小组探究笔记：「${state.exploreNote.trim()}」`
                : "";
              const sigSeries = raceResult.series.find((s) => s.act === "sigmoid");
              const linSeries = raceResult.series.find((s) => s.act === "linear");
              const datasetLabel =
                raceDataset === "xor_hard" ? "异或棋盘" : raceDataset === "rings" ? "同心圆" : "双月交错";
              const expRecords: string[] = [
                `5 层防消失关：${state.vanishSaved ? "已通关" : "未通关"}（当前 ${vanishDepth} 层 ${ACT_META[vanishAct].shortName} 保留率 ${(vanishFlow.survivalRatio * 100).toFixed(2)}%）`,
                `唤醒 Dead ReLU 关：${state.deadReluSaved ? "已通关" : "未通关"}（当前 ${ACT_META[deadAct].shortName} / biasShift=${deadBiasShift.toFixed(1)} 保留率 ${(deadFlow.survivalRatio * 100).toFixed(2)}%）`,
              ];
              if (state.labLogs.length >= 2) {
                const latest = state.labLogs[0];
                const oldest = state.labLogs[state.labLogs.length - 1];
                expRecords.push(
                  `竞速台账共 ${state.labLogs.length} 组（首组 ${oldest.bestActLabel} ${oldest.bestAccuracy.toFixed(1)}% / Sigmoid ${oldest.sigmoidAccuracy.toFixed(1)}%；最新 ${latest.bestActLabel} ${latest.bestAccuracy.toFixed(1)}% / Sigmoid ${latest.sigmoidAccuracy.toFixed(1)}%）`,
                );
              } else if (state.labLogs.length === 1) {
                const only = state.labLogs[0];
                expRecords.push(
                  `竞速台账已记录 1 组：${only.summary}（冠军 ${only.bestActLabel} ${only.bestAccuracy.toFixed(1)}% vs Sigmoid ${only.sigmoidAccuracy.toFixed(1)}%）`,
                );
              } else {
                expRecords.push(
                  `当前「${datasetLabel}」竞速：冠军 ${raceWinner.label} ${raceWinner.finalAccuracy.toFixed(1)}% vs Sigmoid ${(sigSeries?.finalAccuracy ?? 0).toFixed(1)}% vs Linear ${(linSeries?.finalAccuracy ?? 0).toFixed(1)}%`,
                );
              }
              expRecords.push(`Python 挑战：已通过 ${state.passedPythonLevels.length}/3 关`);
              return {
                ...state.reportDraft,
                section1: [
                  `【实测数据】${step1Data}；计算图（${ACT_META[expAct].shortName}，LR=${expLr.toFixed(2)}）选中连线 ${selectedEdge.label} 梯度=${selectedEdge.grad.toFixed(4)}${notePart}。`,
                  "【我们的结论】：（请结合上述数据，用 1～2 句话写出误差沿权重连线逐层追责的规律）",
                ].join("\n"),
                section2: [
                  `【实测数据】${expRecords.join("；")}。`,
                  "【我们的结论】：（请结合上述数据，用 1～2 句话写出 5 层 Sigmoid 梯度消失与 ReLU 死亡的成因及应对）",
                ].join("\n"),
                section3: [
                  `【实测数据】当前「${datasetLabel}」同屏竞速：${raceWinner.label} ${raceWinner.finalAccuracy.toFixed(1)}%（Loss ${raceWinner.finalLoss.toFixed(3)}）vs Sigmoid ${(sigSeries?.finalAccuracy ?? 0).toFixed(1)}% vs Linear ${(linSeries?.finalAccuracy ?? 0).toFixed(1)}%，已保存 ${state.labLogs.length} 组对照台账。`,
                  "【我们的结论】：（请结合上述数据，用 1～2 句话写出百层深度网络选择激活函数与保持梯度流通的启示）",
                ].join("\n"),
              };
            }}
            quizQuestions={BACKPROP_QUIZ_QUESTIONS}
            quizAnswers={state.quizAnswers}
            onSelectQuizAnswer={(qid, key) =>
              setState((prev) => ({
                ...prev,
                quizAnswers: { ...prev.quizAnswers, [qid]: key },
              }))
            }
            lessonCompleted={completed}
            onMarkLessonComplete={onMarkComplete}
            onJumpStep={goStep}
          />
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-2 text-xs text-[var(--ws-color-text-tertiary)]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
          <span>第 2 课 · 链式求导追责与四激活同屏竞速全在本地实时计算</span>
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
