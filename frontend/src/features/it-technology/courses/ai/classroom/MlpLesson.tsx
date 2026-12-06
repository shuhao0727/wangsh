import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  Eraser,
  FlaskConical,
  Gamepad2,
  Paintbrush,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  Trash2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../classroom/ClassroomGuidance";
import {
  LabLogCompareStrip,
  type LabCompareItem,
} from "../../../classroom/LabLogCompareStrip";
import { LessonHeaderBar } from "../../../classroom/LessonHeaderBar";
import { MathFormula, MathFormulaCard } from "../../../classroom/MathFormula";
import {
  PythonArenaShell,
  type PythonChallengeLevel,
  type PythonSandboxTemplate,
} from "../../../classroom/PythonArenaShell";
import { ReportStepShell } from "../../../classroom/ReportStepShell";
import type {
  ClassroomReportDraft,
  LessonCompletionEvidence,
  LessonStepKey,
  ReportMetricCard,
} from "../../../classroom/types";
import { buildAiLessonWorksheet } from "./aiWorksheets";
import { MlpCanvas, MlpNetworkDiagram } from "./MlpCanvas";
import {
  buildMlpPreset,
  createMlpModel,
  evaluateLinearRule,
  evaluateMlp,
  forwardMlp,
  MLP_QUIZ_QUESTIONS,
  trainMlpSteps,
  type ActivationKind,
  type DatasetPresetKey,
  type MlpLabLogEntry,
  type MlpModel,
  type MlpPoint,
  type MlpTrainPoint,
} from "./mlpEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface MlpLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "dl_classroom_mlp_xor_v1";

const CORE_QUESTION =
  "单条直线无论怎么旋转平移都切不开异或棋盘——加入隐藏层后，如果把非线性激活函数删掉，网络还能折弯决策边界吗？";

interface PersistedMlpState {
  introPkDone: boolean;
  introXorBestAcc: number;
  exploreGuess: string;
  xorBroken: boolean;
  actBombTested: boolean;
  sandboxVisited: boolean;
  labLogs: MlpLabLogEntry[];
  bestLabAcc?: number;
  bestLabSummary?: string;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedMlpState = {
  introPkDone: false,
  introXorBestAcc: 0,
  exploreGuess: "",
  xorBroken: false,
  actBombTested: false,
  sandboxVisited: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedMlpState {
  const p = readStorageJson<Partial<PersistedMlpState> | null>(STORAGE_KEY, null);
  if (p && typeof p === "object") {
    return {
      ...DEFAULT_STATE,
      ...p,
      labLogs: Array.isArray(p.labLogs) ? p.labLogs : [],
      passedPythonLevels: Array.isArray(p.passedPythonLevels) ? p.passedPythonLevels : [],
      reportDraft: { ...DEFAULT_STATE.reportDraft, ...(p.reportDraft ?? {}) },
      quizAnswers: p.quizAnswers ?? {},
    };
  }
  return DEFAULT_STATE;
}

const LossCurveSvg: React.FC<{ history: MlpTrainPoint[] }> = ({ history }) => {
  const W = 420;
  const H = 160;
  const PAD_T = 18;
  const PAD_R = 20;
  const PAD_B = 28;
  const PAD_L = 44;
  const PW = W - PAD_L - PAD_R;
  const PH = H - PAD_T - PAD_B;

  if (history.length < 2) {
    return (
      <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-xs text-[var(--ws-color-text-tertiary)]">
        点击「训练 +50 轮」或「一键收敛」，实时观察损失 Loss 下降与准确率飙升曲线
      </div>
    );
  }

  const maxEpoch = Math.max(1, history[history.length - 1].epoch);
  const maxLoss = Math.max(0.8, ...history.map((h) => h.loss));
  const xOf = (ep: number) => PAD_L + (ep / maxEpoch) * PW;
  const yLoss = (l: number) => PAD_T + PH - (Math.min(maxLoss, l) / maxLoss) * PH;
  const yAcc = (a: number) => PAD_T + PH - (Math.max(0, Math.min(100, a)) / 100) * PH;

  const lossPts = history.map((h) => `${xOf(h.epoch)},${yLoss(h.loss)}`).join(" ");
  const accPts = history.map((h) => `${xOf(h.epoch)},${yAcc(h.accuracy)}`).join(" ");

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">训练演化曲线</span>
        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1 text-[#086F60]">
            <span className="h-0.5 w-3.5 bg-[#086F60]" />
            准确率 %
          </span>
          <span className="inline-flex items-center gap-1 text-red-600">
            <span className="h-0.5 w-3.5 bg-red-600" />
            交叉熵 Loss
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
      >
        <rect x={PAD_L} y={PAD_T} width={PW} height={PH} fill="#FFFFFF" stroke="#E5ECEB" />
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={PAD_L} y1={yAcc(v)} x2={PAD_L + PW} y2={yAcc(v)} stroke="#EEF3F2" />
            <text
              x={PAD_L - 8}
              y={yAcc(v) + 4}
              textAnchor="end"
              fontSize={12}
              fill="#64748B"
              className="font-mono"
            >
              {v}%
            </text>
          </g>
        ))}
        <polyline fill="none" stroke="#086F60" strokeWidth={2.2} points={accPts} />
        <polyline
          fill="none"
          stroke="#DC2626"
          strokeWidth={2}
          strokeDasharray="4 3"
          points={lossPts}
        />
        <text
          x={PAD_L + PW}
          y={H - 8}
          textAnchor="end"
          fontSize={12}
          fill="#64748B"
          className="font-mono"
        >
          Epoch {maxEpoch}
        </text>
      </svg>
    </div>
  );
};

export const MlpLesson: React.FC<MlpLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const logSeqRef = useRef(0);
  const [state, setState] = useState<PersistedMlpState>(() => loadState());

  // 全局动态数据集（全课共用，支持画点/翻转/切换模板）
  const [presetKey, setPresetKey] = useState<DatasetPresetKey | "custom">("xor");
  const [points, setPoints] = useState<MlpPoint[]>(() => buildMlpPreset("xor"));

  // Step 1：60 秒「一刀切」PK 赛状态
  const [pkStage, setPkStage] = useState<0 | 1>(0); // 0=斜线果园, 1=异或棋盘
  const [pkAngle, setPkAngle] = useState<number>(35);
  const [pkBias, setPkBias] = useState<number>(0);

  // Step 2：动态数据画板 & 单神经元解剖台
  const [brushClass, setBrushClass] = useState<0 | 1>(1);
  const [w1Single, setW1Single] = useState<number>(1.2);
  const [w2Single, setW2Single] = useState<number>(-1.0);
  const [bSingle, setBSingle] = useState<number>(0);

  // Step 3：4 页动态理论图解
  const [slideIdx, setSlideIdx] = useState(0);
  const [demoX1, setDemoX1] = useState(0.8);
  const [demoX2, setDemoX2] = useState(-0.6);
  const [demoAct, setDemoAct] = useState<ActivationKind>("tanh");

  // Step 4：三合一动态试验平台
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<"xor" | "bomb" | "sandbox">("xor");
  const [sandboxPoints, setSandboxPoints] = useState<MlpPoint[]>(() => buildMlpPreset("circles"));
  const [sandboxBrush, setSandboxBrush] = useState<0 | 1>(1);

  // Step 4 真实训练实验室状态
  const [hiddenSize, setHiddenSize] = useState<number>(4);
  const [activation, setActivation] = useState<ActivationKind>("tanh");
  const [lr, setLr] = useState<number>(0.45);
  const [model, setModel] = useState<MlpModel>(() => createMlpModel(4, "tanh", 42));
  const [history, setHistory] = useState<MlpTrainPoint[]>([]);
  const [probe, setProbe] = useState<{ x1: number; x2: number }>({ x1: -0.6, x2: 0.6 });
  const [logNote, setLogNote] = useState("");
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, state);
  }, [state]);

  const goStep = (next: LessonStepKey, subTab?: string) => {
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpMode(subTab);
    }
    setStep(next);
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const applyDatasetPreset = (k: DatasetPresetKey) => {
    setPresetKey(k);
    const nextPts = buildMlpPreset(k);
    setPoints(nextPts);
    const fresh = createMlpModel(hiddenSize, activation, 42);
    setModel(fresh);
    setHistory([]);
  };

  // Step 1 PK 计算
  const pkPoints = useMemo(
    () => buildMlpPreset(pkStage === 0 ? "diagonal" : "xor"),
    [pkStage],
  );
  const pkW1 = Math.cos((pkAngle * Math.PI) / 180);
  const pkW2 = Math.sin((pkAngle * Math.PI) / 180);
  const pkEval = useMemo(
    () => evaluateLinearRule(pkPoints, pkW1, pkW2, pkBias),
    [pkPoints, pkW1, pkW2, pkBias],
  );

  // Step 2 单神经元评估
  const singleEval = useMemo(
    () => evaluateLinearRule(points, w1Single, w2Single, bSingle),
    [points, w1Single, w2Single, bSingle],
  );

  // Step 4 实验室评估
  const labEval = useMemo(() => evaluateMlp(model, points), [model, points]);
  const probeTrace = useMemo(() => forwardMlp(model, probe.x1, probe.x2), [model, probe]);

  const handleRebuildModel = (nextH: number, nextAct: ActivationKind) => {
    setHiddenSize(nextH);
    setActivation(nextAct);
    const fresh = createMlpModel(nextH, nextAct, 42);
    setModel(fresh);
    setHistory([]);
  };

  const handleTrain = (steps: number) => {
    if (points.length < 2) {
      showMessage.warning(
        `当前画布仅有 ${points.length} 个样本，无法形成有效分类边界——请先切换预置图形或在画布补画正负两类点。`,
      );
      return;
    }
    const res = trainMlpSteps(model, points, steps, lr);
    setModel(res.model);
    setHistory((prev) => [...prev, ...res.history].slice(-60));
    const ev = evaluateMlp(res.model, points);
    if (presetKey === "xor" && ev.accuracy >= 95 && res.model.hiddenSize >= 2) {
      setState((prev) => (prev.xorBroken ? prev : { ...prev, xorBroken: true }));
    }
    if (res.model.activation === "linear") {
      setState((prev) => (prev.actBombTested ? prev : { ...prev, actBombTested: true }));
    }
  };

  const handleSaveLabLog = () => {
    const actLabel =
      activation === "linear"
        ? "无激活(Linear)"
        : activation === "relu"
          ? "ReLU"
          : activation === "sigmoid"
            ? "Sigmoid"
            : "Tanh";
    const summary = logNote.trim()
      ? `[${logNote.trim()}] H=${hiddenSize} · ${actLabel} · LR=${lr} · ${model.epoch}轮`
      : `H=${hiddenSize} · ${actLabel} · LR=${lr} · ${model.epoch}轮`;
    logSeqRef.current += 1;
    const entry: MlpLabLogEntry = {
      id: `MLP-LOG-${Date.now()}-${logSeqRef.current}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary,
      accuracy: labEval.accuracy,
      loss: labEval.loss,
      epoch: model.epoch,
      hiddenSize,
      activation,
      lr,
    };
    setState((prev) => {
      const nextLogs = [entry, ...prev.labLogs].slice(0, 16);
      const isBest = entry.accuracy >= (prev.bestLabAcc ?? 0);
      return {
        ...prev,
        labLogs: nextLogs,
        bestLabAcc: isBest ? entry.accuracy : prev.bestLabAcc,
        bestLabSummary: isBest ? entry.summary : prev.bestLabSummary,
      };
    });
    setLogNote("");
    showMessage.success(`已记录神经网络实验：${labEval.accuracy.toFixed(1)}%`);
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => ({
        id: l.id,
        label: l.summary,
        metrics: [
          { label: "测试准确率", value: l.accuracy, unit: "%", decimals: 1, higherBetter: true },
          { label: "交叉熵 Loss", value: l.loss, decimals: 3, higherBetter: false },
          { label: "隐藏宽度 H", value: l.hiddenSize, decimals: 0 },
          { label: "训练轮数", value: l.epoch, unit: "轮", decimals: 0 },
        ],
      })),
    [state.labLogs],
  );

  // Step 4 关卡 1/2 快速破局
  const [gameModel, setGameModel] = useState<MlpModel>(() => createMlpModel(1, "tanh", 7));
  const xorBenchmarkPoints = useMemo(() => buildMlpPreset("xor"), []);
  const gameEval = useMemo(() => evaluateMlp(gameModel, xorBenchmarkPoints), [gameModel, xorBenchmarkPoints]);

  const runGameTrain = (h: number, act: ActivationKind, steps = 350) => {
    const fresh = createMlpModel(h, act, 7);
    const trained = trainMlpSteps(fresh, xorBenchmarkPoints, steps, 0.55).model;
    setGameModel(trained);
    const ev = evaluateMlp(trained, xorBenchmarkPoints);
    if (h >= 2 && act !== "linear" && ev.accuracy >= 95) {
      setState((prev) => ({ ...prev, xorBroken: true }));
    }
    if (act === "linear") {
      setState((prev) => ({ ...prev, actBombTested: true }));
    }
  };

  const handleResetLesson = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(DEFAULT_STATE);
    setPresetKey("xor");
    setPoints(buildMlpPreset("xor"));
    setPkStage(0);
    setPkAngle(35);
    setPkBias(0);
    setBrushClass(1);
    setW1Single(1.2);
    setW2Single(-1.0);
    setBSingle(0);
    setSlideIdx(0);
    setDemoX1(0.8);
    setDemoX2(-0.6);
    setDemoAct("tanh");
    setExpMode("game");
    setGameLevel("xor");
    setSandboxPoints(buildMlpPreset("circles"));
    setSandboxBrush(1);
    setHiddenSize(4);
    setActivation("tanh");
    setLr(0.45);
    setModel(createMlpModel(4, "tanh", 42));
    setHistory([]);
    setProbe({ x1: -0.6, x2: 0.6 });
    setLogNote("");
    setGameModel(createMlpModel(1, "tanh", 7));
    setResetKey((k) => k + 1);
    showMessage.info("已清空第 1 课本地记录与实验状态");
  };

  // Python 3 关 + 自由场定义（全部采用数组换行拼接，绝无转义语法错！）
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "手写单个感知机神经元",
        goal: "补全加权求和公式 z = w1*x1 + w2*x2 + b，让单神经元 4/4 通过逻辑与（AND）真值表！",
        targetHint:
          "思路①：将两个输入分别乘以各自权重后相加，再加上偏置 b，即得到神经元的线性加权总分 z。",
        blankCode: [
          "# 【挑战 1】亲手写出单个神经元的数学公式（加权求和 + 阶跃激活）",
          "def perceptron(x1, x2, w1, w2, b):",
          "    # 填空①：计算线性加权和 z",
          "    z = ___",
          "    return 1 if z >= 0 else 0",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 1 · 参考答案】单个感知机神经元",
          "def perceptron(x1, x2, w1, w2, b):",
          "    z = w1 * x1 + w2 * x2 + b",
          "    return 1 if z >= 0 else 0",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "cases = [(0,0,0), (0,1,0), (1,0,0), (1,1,1)]",
            "hit = 0",
            "for x1, x2, y in cases:",
            "    p = perceptron(x1, x2, 1.0, 1.0, -1.5)",
            '    print(f"AND({x1}, {x2}) -> 预测={p}, 真实={y}")',
            "    if p == y: hit += 1",
            'print(f"单神经元逻辑与准确率：{hit}/4 ({hit*25}%)")',
            "if hit == 4:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "2 层网络前向传播破解异或",
        goal: "补全 Sigmoid 激活函数与输出层加权求和，用 2 个隐藏神经元 100% 破解异或（XOR）！",
        targetHint:
          "思路①：Sigmoid 的分母由 1 加上自然常数 e 的 (-z) 次幂构成（可调用 math.exp）；思路②：异或要求「满足 OR (h1≈1) 且不满足 AND (h2≈0)」，给 h1 赋正权重、给 h2 赋等大负权重，再减去半格偏置即可。",
        blankCode: [
          "# 【挑战 2】2 层神经网络前向推理破解异或（OR 与 NAND 组合）",
          "import math",
          "",
          "def sigmoid(z):",
          "    # 填空①：写出 Sigmoid 非线性激活函数",
          "    return ___",
          "",
          "def mlp_xor(x1, x2):",
          "    # 隐藏神经元 1（近似 OR 门）与 隐藏神经元 2（近似 AND 门）",
          "    h1 = sigmoid(10 * x1 + 10 * x2 - 5)",
          "    h2 = sigmoid(10 * x1 + 10 * x2 - 15)",
          "    # 填空②：用正权重的 h1、负权重的 h2 与合适偏置组合“满足 OR 且排除 AND”的得分再过 sigmoid",
          "    out = sigmoid(___)",
          "    return 1 if out >= 0.5 else 0",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 2 · 参考答案】2 层前向传播破解异或",
          "import math",
          "",
          "def sigmoid(z):",
          "    return 1.0 / (1.0 + math.exp(-z))",
          "",
          "def mlp_xor(x1, x2):",
          "    h1 = sigmoid(10 * x1 + 10 * x2 - 5)",
          "    h2 = sigmoid(10 * x1 + 10 * x2 - 15)",
          "    out = sigmoid(h1 * 10 - h2 * 10 - 5)",
          "    return 1 if out >= 0.5 else 0",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "xor_cases = [(0,0,0), (0,1,1), (1,0,1), (1,1,0)]",
            "hit = 0",
            "for x1, x2, y in xor_cases:",
            "    p = mlp_xor(x1, x2)",
            '    print(f"XOR({x1}, {x2}) -> 预测={p}, 真实={y}")',
            "    if p == y: hit += 1",
            'print(f"多层网络异或准确率：{hit}/4 ({hit*25}%)")',
            "if hit == 4:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "手写反向传播权重更新公式",
        goal: "补全梯度下降更新步 w -= lr * grad，让网络从随机权重出发在 400 轮内把异或 Loss 压低到 0.1 以下！",
        targetHint:
          "思路①：梯度指向误差上升方向，因此参数更新应从原权重 w 中减去「学习率 × 梯度」这一步长。",
        blankCode: [
          "# 【挑战 3】手写梯度下降参数更新函数，驱动反向传播自动学会异或！",
          "def sgd_update(w, grad, lr=0.8):",
          "    # 填空①：沿负梯度方向更新权重",
          "    return ___",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 3 · 参考答案】梯度下降权重更新",
          "def sgd_update(w, grad, lr=0.8):",
          "    return w - lr * grad",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            "import math",
            userCode,
            "tanh = math.tanh",
            "sig = lambda z: 1.0 / (1.0 + math.exp(-max(-20, min(20, z))))",
            "data = [(-1,-1,0), (-1,1,1), (1,-1,1), (1,1,0)]",
            "w1 = [[1.2, 1.1], [-1.1, 1.3], [0.8, -1.2]]",
            "b1 = [-0.5, 0.4, 0.3]",
            "w2 = [1.0, -1.1, 0.9]",
            "b2 = 0.0",
            "for ep in range(1, 301):",
            "    loss, gb2 = 0.0, 0.0",
            "    gw1 = [[0.0, 0.0] for _ in range(3)]",
            "    gb1, gw2 = [0.0] * 3, [0.0] * 3",
            "    for x1, x2, y in data:",
            "        hs = [tanh(w1[h][0]*x1 + w1[h][1]*x2 + b1[h]) for h in range(3)]",
            "        out = sig(sum(w2[h]*hs[h] for h in range(3)) + b2)",
            "        err = out - y",
            "        loss += err * err",
            "        gb2 += err / 4",
            "        for h in range(3):",
            "            d_h = err * w2[h] * (1 - hs[h] * hs[h]) / 4",
            "            gw2[h] += err * hs[h] / 4",
            "            gw1[h][0] += d_h * x1",
            "            gw1[h][1] += d_h * x2",
            "            gb1[h] += d_h",
            "    b2 = sgd_update(b2, gb2, 0.8)",
            "    for h in range(3):",
            "        w2[h] = sgd_update(w2[h], gw2[h], 0.8)",
            "        w1[h][0] = sgd_update(w1[h][0], gw1[h][0], 0.8)",
            "        w1[h][1] = sgd_update(w1[h][1], gw1[h][1], 0.8)",
            "        b1[h] = sgd_update(b1[h], gb1[h], 0.8)",
            "    if ep in (1, 60, 150, 300):",
            '        print(f"Epoch {ep:3d} | MSE Loss = {loss/4:.4f}")',
            "if loss / 4 < 0.05:",
            '    print("反向传播成功收敛！所有异或样本预测 100% 正确！")',
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const pythonSandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "inspect_pts",
        label: "统计当前画布点集 & 测试单神经元上限",
        code: [
          "# 自由试验场：已自动注入当前画布样本 POINTS = [(x1, x2, label), ...]",
          'print("当前画布样本总数:", len(POINTS))',
          "if len(POINTS) == 0:",
          '    print("画布暂无样本点，请先在步骤②添加一个正类或负类点。")',
          "else:",
          "    pos = sum(1 for _, _, y in POINTS if y == 1)",
          '    print(f"正类(1): {pos} 个 | 负类(0): {len(POINTS) - pos} 个")',
          "",
          "    # 扫描 360 度直线，找单神经元在当前图形上的最高准确率上限",
          "    import math",
          "    best_acc, best_deg = 0.0, 0",
          "    for deg in range(0, 360, 10):",
          "        rad = math.radians(deg)",
          "        w1, w2 = math.cos(rad), math.sin(rad)",
          "        hit = sum(",
          "            1 for x1, x2, y in POINTS",
          "            if (1 if w1 * x1 + w2 * x2 >= 0 else 0) == y",
          "        )",
          "        acc = hit / len(POINTS) * 100",
          "        if acc > best_acc:",
          "            best_acc, best_deg = acc, deg",
          "    print()",
          '    print(f"单条直线最高准确率：{best_acc:.1f}% (角度 {best_deg}°)")',
          "",
        ].join("\n"),
      },
      {
        id: "train_live",
        label: "用纯 Python 训练 4 神经元 MLP 拟合当前画布",
        code: [
          "# 自由试验场：在当前画布数据 POINTS 上真跑 200 轮反向传播",
          "import math",
          "tanh = math.tanh",
          "sig = lambda z: 1.0 / (1.0 + math.exp(-max(-15, min(15, z))))",
          "",
          "H, LR, n = 4, 0.8, len(POINTS)",
          "if n < 2:",
          '    print("画布样本不足 2 个，请先切换到预置图形或手动点画样本。")',
          "else:",
          "    w1 = [[1.2, 1.1], [-1.1, 1.3], [0.8, -1.2], [-1.0, -0.9]]",
          "    b1 = [-0.5, 0.4, 0.3, -0.3]",
          "    w2 = [1.0, -1.1, 0.9, -0.8]",
          "    b2 = 0.0",
          "",
          "    for ep in range(1, 251):",
          "        hit, gb2 = 0, 0.0",
          "        gw1 = [[0.0, 0.0] for _ in range(H)]",
          "        gb1, gw2 = [0.0] * H, [0.0] * H",
          "        for x1, x2, y in POINTS:",
          "            hs = [tanh(w1[h][0]*x1 + w1[h][1]*x2 + b1[h]) for h in range(H)]",
          "            p = sig(sum(w2[h]*hs[h] for h in range(H)) + b2)",
          "            if (1 if p >= 0.5 else 0) == y: hit += 1",
          "            d_out = (p - y) / n",
          "            gb2 += d_out",
          "            for h in range(H):",
          "                d_h = d_out * w2[h] * (1 - hs[h] * hs[h])",
          "                gw2[h] += d_out * hs[h]",
          "                gw1[h][0] += d_h * x1",
          "                gw1[h][1] += d_h * x2",
          "                gb1[h] += d_h",
          "        b2 -= LR * gb2",
          "        for h in range(H):",
          "            w2[h] -= LR * gw2[h]",
          "            w1[h][0] -= LR * gw1[h][0]",
          "            w1[h][1] -= LR * gw1[h][1]",
          "            b1[h] -= LR * gb1[h]",
          "        if ep in (1, 60, 150, 250):",
          '            print(f"Epoch {ep:3d} -> 准确率 {hit/len(POINTS)*100:.1f}%")',
          "",
        ].join("\n"),
      },
      {
        id: "act_compare",
        label: "对比 Linear vs ReLU vs Tanh 激活曲线数值",
        code: [
          "# 对比 3 种常见激活函数在不同输入 z 下的输出差异",
          "import math",
          "xs = [-2.0, -1.0, -0.5, 0.0, 0.5, 1.0, 2.0]",
          'print("    z |  Linear |    ReLU |    Tanh")',
          'print("-" * 35)',
          "for z in xs:",
          "    lin = z",
          "    relu = max(0.0, z)",
          "    th = math.tanh(z)",
          '    print(f"{z:5.1f} | {lin:7.3f} | {relu:7.3f} | {th:7.3f}")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  // 汇总 Step 5 指标卡
  const reportCards: ReportMetricCard[] = [
    {
      label: "① 一刀切直线 PK",
      value: state.introPkDone ? `异或最高 ${state.introXorBestAcc.toFixed(0)}%` : "未打热身赛",
      sub: "亲身体验单神经元线性天花板",
      jumpLabel: !state.introPkDone ? "去试一刀切 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 神经网络破局战",
      value:
        [
          state.xorBroken ? "破异或✓" : "",
          state.actBombTested ? "验激活✓" : "",
          state.sandboxVisited ? "造图形✓" : "",
        ]
          .filter(Boolean)
          .join(" ") || "待挑战",
      sub: "隐藏层 + 非线性激活双验证",
      highlight: state.xorBroken,
      jumpLabel: !state.xorBroken ? "去破局 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 训练场最高准确率",
      value: state.bestLabAcc !== undefined ? `${state.bestLabAcc.toFixed(1)}%` : "未记台账",
      sub: state.bestLabSummary || `已保存 ${state.labLogs.length} 条训练对比`,
      highlight: state.bestLabAcc !== undefined,
      jumpLabel: state.bestLabAcc === undefined ? "去训练 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "浏览器 Python 手写感知机与反向传播",
      jumpLabel: state.passedPythonLevels.length < 3 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  // 理论页演示数值
  const demoZ = 1.5 * demoX1 - 1.2 * demoX2 + 0.2;
  const demoOut =
    demoAct === "tanh"
      ? Math.tanh(demoZ)
      : demoAct === "relu"
        ? Math.max(0, demoZ)
        : demoAct === "sigmoid"
          ? 1 / (1 + Math.exp(-demoZ))
          : demoZ;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildAiLessonWorksheet("mlp-xor", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: MLP_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
        })}
        rightSlot={
          <div className="hidden items-center gap-1.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-1 text-xs lg:inline-flex">
            <span className="text-[var(--ws-color-text-tertiary)]">图形</span>
            <select
              value={presetKey}
              onChange={(e) => {
                const val = e.target.value as DatasetPresetKey | "custom";
                if (val === "custom") return;
                applyDatasetPreset(val);
              }}
              aria-label="切换神经网络图形数据集"
              className="bg-transparent text-xs font-medium text-[var(--ws-color-text)] focus:outline-none"
            >
              <option value="xor">异或棋盘 (XOR)</option>
              <option value="circles">同心圆</option>
              <option value="moons">双月交错</option>
              <option value="diagonal">线性斜分</option>
              <option value="empty">空白画布</option>
              {presetKey === "custom" && <option value="custom">自定义图形</option>}
            </select>
            <span className="rounded bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
              {points.length}点
            </span>
          </div>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-7 sm:px-10">
        {/* ═══════════════════════════════════════════════
            01 · 情景引入：60 秒「一刀切」直线挑战
           ═══════════════════════════════════════════════ */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 一刀切极限挑战）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                只给 1 条直线，能切开斜线果园和异或棋盘吗？
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                依次挑战两关，旋转角度与平移偏置，实测单条直线在不同分布上的准确率上限。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              <div className="space-y-4 lg:col-span-5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPkStage(0);
                      setPkAngle(35);
                      setPkBias(0);
                    }}
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-left text-xs transition-colors",
                      pkStage === 0
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    <div className="font-mono font-semibold">第 1 关 · 热身</div>
                    <div className="mt-0.5 font-semibold text-[var(--ws-color-text)]">斜线果园（线性可分）</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const initAngle = 45;
                      const initBias = 0;
                      const initEval = evaluateLinearRule(
                        buildMlpPreset("xor"),
                        Math.cos((initAngle * Math.PI) / 180),
                        Math.sin((initAngle * Math.PI) / 180),
                        initBias,
                      );
                      setPkStage(1);
                      setPkAngle(initAngle);
                      setPkBias(initBias);
                      setState((prev) => ({
                        ...prev,
                        introPkDone: true,
                        introXorBestAcc: Math.max(prev.introXorBestAcc, initEval.accuracy),
                      }));
                    }}
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-left text-xs transition-colors",
                      pkStage === 1
                        ? "border-red-400 bg-red-50/70 text-red-700"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    <div className="font-mono font-semibold">第 2 关 · 终极谜题</div>
                    <div className="mt-0.5 font-semibold text-[var(--ws-color-text)]">异或棋盘（XOR）</div>
                  </button>
                </div>

                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[var(--ws-color-text-secondary)]">当前这一刀的分类准确率</span>
                    <div className="flex items-center gap-2">
                      <ConceptTipPopover label="看不懂直线方程？" title="单神经元直线决策边界" align="right">
                        <p className="m-0">
                          一条分界直线由 <MathFormula tex={String.raw`w_1 x_1 + w_2 x_2 + b = 0`} /> 决定，其中{" "}
                          <MathFormula tex={String.raw`(w_1, w_2)=(\cos\theta,\sin\theta)`} /> 控制旋转角度，<MathFormula tex="b" /> 控制平移距离。
                        </p>
                        <p className="m-0 text-[var(--ws-color-text-secondary)]">
                          异或棋盘里正类在对角线两端、负类在另一条对角线，单条直线最多切对 3 簇（75%）。
                        </p>
                      </ConceptTipPopover>
                      <span
                        className={cn(
                          "font-mono text-3xl font-bold tabular-nums",
                          pkEval.accuracy >= 95
                            ? "text-[var(--ws-color-success)]"
                            : pkEval.accuracy <= 60
                              ? "text-red-600"
                              : "text-amber-600",
                        )}
                      >
                        {pkEval.accuracy.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div className="rounded-md bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-center">
                    <MathFormula
                      tex={String.raw`${pkW1.toFixed(2)}\,x_1 + (${pkW2.toFixed(2)})\,x_2 + (${pkBias.toFixed(2)}) = 0`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span>旋转直线角度</span>
                      <span className="font-mono font-bold tabular-nums">{pkAngle}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={pkAngle}
                      aria-label="旋转直线角度"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPkAngle(val);
                        if (pkStage === 1) {
                          const ev = evaluateLinearRule(
                            pkPoints,
                            Math.cos((val * Math.PI) / 180),
                            Math.sin((val * Math.PI) / 180),
                            pkBias,
                          );
                          setState((prev) => ({
                            ...prev,
                            introPkDone: true,
                            introXorBestAcc: Math.max(prev.introXorBestAcc, ev.accuracy),
                          }));
                        }
                      }}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span>平移直线偏置 b</span>
                      <span className="font-mono font-bold tabular-nums">{pkBias.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={pkBias}
                      aria-label="平移直线偏置 b"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPkBias(val);
                        if (pkStage === 1) {
                          const ev = evaluateLinearRule(pkPoints, pkW1, pkW2, val);
                          setState((prev) => ({
                            ...prev,
                            introPkDone: true,
                            introXorBestAcc: Math.max(prev.introXorBestAcc, ev.accuracy),
                          }));
                        }
                      }}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </div>

                  <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 leading-relaxed text-[var(--ws-color-text-secondary)]">
                    {pkStage === 0
                      ? pkEval.accuracy >= 95
                        ? `达标（${pkEval.accuracy.toFixed(0)}%）！切到「第 2 关 · 异或棋盘」，测测一条直线还能否通关。`
                        : `当前命中 ${pkEval.accuracy.toFixed(0)}%（错判 ${pkEval.misIds.length} 点），拖滑块让红叉消失。`
                      : `当前命中 ${pkEval.accuracy.toFixed(0)}%（最高 ${state.introXorBestAcc.toFixed(0)}%）。无论怎么转直线，为何总有一簇对角点被切错？`}
                  </p>
                </div>

                <Button type="button" onClick={() => goStep("explore")} className="h-10 w-full gap-1.5 text-xs font-semibold">
                  <span>带着疑问进入 ② 小组探究</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="lg:col-span-7">
                <MlpCanvas
                  points={pkPoints}
                  linearLine={{ w1: pkW1, w2: pkW2, b: pkBias }}
                  misIds={pkEval.misIds}
                  hintText={pkStage === 0 ? "拖动左侧角度与偏置，尝试拿 100%" : "红叉 ✕ = 被切错的点（单条直线永远切不开对角异或）"}
                  projectorMode={projectorMode}
                />
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════
            02 · 小组探究：动态点阵画板 + 单神经元参数解剖
           ═══════════════════════════════════════════════ */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                02 · 小组探究（约 8 分钟 · 单神经元解剖台）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                画点并调节 w₁ / w₂ / b，实测单个神经元的几何能力
              </h2>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ws-color-text)]">1. 动态编辑样本点（共 {points.length} 个）</span>
                    <button
                      type="button"
                      onClick={() => applyDatasetPreset("xor")}
                      className="inline-flex items-center gap-1 text-[var(--ws-color-primary)] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      重置异或
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { k: "xor", label: "异或棋盘" },
                        { k: "diagonal", label: "斜线分群" },
                        { k: "circles", label: "同心圆" },
                        { k: "moons", label: "双月" },
                        { k: "empty", label: "清空画布" },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.k}
                        type="button"
                        onClick={() => applyDatasetPreset(p.k)}
                        className={cn(
                          "rounded-md border px-2.5 py-1 font-medium",
                          presetKey === p.k
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[var(--ws-color-text-secondary)]">点击画布添加：</span>
                    <button
                      type="button"
                      onClick={() => setBrushClass(1)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 font-semibold",
                        brushClass === 1
                          ? "border-[#086F60] bg-[#086F60] text-white"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      ● 正类 (1)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrushClass(0)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 font-semibold",
                        brushClass === 0
                          ? "border-[#D97706] bg-[#D97706] text-white"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      ■ 负类 (0)
                    </button>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ws-color-text)]">2. 单神经元参数实时调优</span>
                    <div className="flex items-center gap-2">
                      <ConceptTipPopover label="参数含义" title="w₁、w₂、b 几何作用" variant="tip" align="right">
                        <p className="m-0">
                          <strong>权重</strong> <MathFormula tex="w_1, w_2" /> 决定分界线的倾斜方向和正负侧朝向。
                        </p>
                        <p className="m-0">
                          <strong>偏置</strong> <MathFormula tex="b" /> 控制直线沿法线方向平移，不改变倾角。
                        </p>
                      </ConceptTipPopover>
                      <span className="font-mono text-sm font-bold tabular-nums text-[var(--ws-color-primary)]">
                        命中 {singleEval.accuracy.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div className="rounded-md bg-[var(--ws-color-surface-2)] px-3 py-2 text-center text-xs text-[var(--ws-color-text)]">
                    <MathFormula
                      tex={String.raw`z = (${w1Single.toFixed(1)})\,x_1 + (${w2Single.toFixed(1)})\,x_2 + (${bSingle.toFixed(1)}),\quad \hat{y} = \begin{cases}1, & z\ge 0\\ 0, & z<0\end{cases}`}
                    />
                  </div>
                  {[
                    { label: "权重 w₁（控制 x₁ 方向倾角）", val: w1Single, set: setW1Single },
                    { label: "权重 w₂（控制 x₂ 方向倾角）", val: w2Single, set: setW2Single },
                    { label: "偏置 b（控制直线平移）", val: bSingle, set: setBSingle },
                  ].map((item) => (
                    <div key={item.label} className="space-y-1">
                      <div className="flex justify-between text-[var(--ws-color-text-secondary)]">
                        <span>{item.label}</span>
                        <span className="font-mono font-bold tabular-nums text-[var(--ws-color-text)]">
                          {item.val.toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-3}
                        max={3}
                        step={0.1}
                        value={item.val}
                        aria-label={item.label}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                  <div className="font-semibold text-[var(--ws-color-text)]">
                    3. 写下你们小组的猜想（将自动同步到汇报页）
                  </div>
                  <input
                    type="text"
                    value={state.exploreGuess}
                    aria-label="小组猜想"
                    onChange={(e) => setState((prev) => ({ ...prev, exploreGuess: e.target.value }))}
                    placeholder="例如：如果我们同时画 2~3 条直线再组合起来，就能围住中间区域！"
                    className="h-9 w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 text-xs"
                  />
                  <Button type="button" onClick={() => goStep("theory")} className="h-9 w-full gap-1.5 text-xs font-semibold">
                    <span>带着猜想进入 ③ 理论讲解</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <MlpCanvas
                  points={points}
                  linearLine={{ w1: w1Single, w2: w2Single, b: bSingle }}
                  misIds={singleEval.misIds}
                  onCanvasClickAdd={(x1, x2) => {
                    setPresetKey("custom");
                    setPoints((prev) => [
                      ...prev,
                      { id: `U-${Date.now()}`, x1, x2, label: brushClass },
                    ]);
                  }}
                  onClickPoint={(pt) => {
                    setPresetKey("custom");
                    setPoints((prev) =>
                      prev.map((p) => (p.id === pt.id ? { ...p, label: p.label === 1 ? 0 : 1 } : p)),
                    );
                  }}
                  hintText="点空白处新增点 · 点已有圆点翻转红绿类别"
                  projectorMode={projectorMode}
                />
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════
            03 · 理论讲解：4 页可交互动态图解
           ═══════════════════════════════════════════════ */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  03 · 理论讲解（约 8 分钟 · 可交互原理图解）
                </span>
                <ConceptTipPopover label="术语速查" title="感知机与多层网络核心词" align="right">
                  <p className="m-0">
                    <strong>感知机（Perceptron）</strong>：单个线性打分神经元，只能画出 1 条直线边界。
                  </p>
                  <p className="m-0">
                    <strong>隐藏层（Hidden Layer）</strong>：夹在输入与输出之间的神经元层，负责把原空间折弯重排。
                  </p>
                  <p className="m-0">
                    <strong>非线性激活</strong>：让每层输出弯折的关键开关，没有它多层就会退化成单层直线。
                  </p>
                </ConceptTipPopover>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "单神经元计算" },
                  { id: 1, num: "02", title: "非线性激活作用" },
                  { id: 2, num: "03", title: "隐藏层折弯空间" },
                  { id: 3, num: "04", title: "迈向训练实验室" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIdx(s.id)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                      slideIdx === s.id
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    <span className="font-mono font-bold">{s.num}</span>
                    <span>{s.title}</span>
                  </button>
                ))}
              </div>
            </header>

            {slideIdx === 0 && (
              <section className="grid gap-6 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 lg:col-span-7">
                  <h3 className="m-0 text-xl font-semibold text-[var(--ws-color-text)]">
                    01 · 神经元其实就是一个「带开关的加权打分器」
                  </h3>
                  <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                    给输入加权求和得总分 <MathFormula tex="z" />，再经激活函数决定输出强弱。拖右侧滑块实时算一算！
                  </p>
                  <MathFormulaCard
                    label="单神经元前向计算公式"
                    tex={String.raw`z = w_1 x_1 + w_2 x_2 + b,\qquad \hat{y} = f(z)`}
                    plainExplain="先对各路输入加权打分并加上偏置门槛，再用激活函数决定神经元是否点亮。"
                    legend={[
                      { tex: "x_1, x_2", meaning: "输入的二维特征坐标" },
                      { tex: "w_1, w_2", meaning: "对应输入的权重（决定分界线倾角）" },
                      { tex: "b", meaning: "偏置项（控制门槛高低与直线平移）" },
                      { tex: "f(z)", meaning: "激活函数（Tanh / ReLU / Sigmoid / Linear）" },
                    ]}
                  />
                  <div className="grid gap-3 sm:grid-cols-3 font-mono tabular-nums text-xs">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3.5">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">1. 加权求和 z</div>
                      <div className="mt-1 text-lg font-bold text-[var(--ws-color-text)]">
                        {demoZ.toFixed(2)}
                      </div>
                      <div className="mt-1 font-sans text-xs text-[var(--ws-color-text-tertiary)]">
                        <MathFormula
                          tex={String.raw`1.5(${demoX1.toFixed(1)}) - 1.2(${demoX2.toFixed(1)}) + 0.2`}
                        />
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3.5">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">2. 激活函数 ({demoAct})</div>
                      <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                        {demoOut.toFixed(3)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-3.5">
                      <div className="font-sans text-[var(--ws-color-primary)]">3. 神经元状态</div>
                      <div className="mt-1 font-sans text-lg font-bold text-[var(--ws-color-primary)]">
                        {demoAct === "sigmoid"
                          ? demoOut > 0.5
                            ? "激活点亮"
                            : "抑制静默"
                          : demoOut > 0
                            ? "激活点亮"
                            : "抑制静默"}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                  <div className="font-semibold text-[var(--ws-color-text)]">实时调节输入与激活函数</div>
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span>输入 x₁</span>
                      <span className="font-mono font-bold tabular-nums">{demoX1.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.1}
                      value={demoX1}
                      aria-label="输入 x1"
                      onChange={(e) => setDemoX1(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span>输入 x₂</span>
                      <span className="font-mono font-bold tabular-nums">{demoX2.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.1}
                      value={demoX2}
                      aria-label="输入 x2"
                      onChange={(e) => setDemoX2(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    {(["tanh", "relu", "sigmoid", "linear"] as ActivationKind[]).map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setDemoAct(a)}
                        className={cn(
                          "rounded-md border py-1.5 font-mono font-medium",
                          demoAct === a
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {slideIdx === 1 && (
              <section className="space-y-4 text-xs">
                <div className="grid gap-4 md:grid-cols-3">
                  {[
                    {
                      name: "Linear（无非线性激活）",
                      tag: "会退化！",
                      tex: String.raw`f(z) = z`,
                      desc: "叠 100 层仍是 1 条直线，永远切不开异或与同心圆。",
                    },
                    {
                      name: "ReLU（折线激活 · 现代主力）",
                      tag: "最常用",
                      tex: String.raw`f(z) = \max(0,\, z)`,
                      desc: "负归零、正放行，像给平面折出折痕，多层可拼任意曲线。",
                    },
                    {
                      name: "Tanh / Sigmoid（平滑 S 曲线）",
                      tag: "平滑折弯",
                      tex: String.raw`\tanh(z),\quad \sigma(z)=\frac{1}{1+e^{-z}}`,
                      desc: "把实数平滑压到 (-1, 1) 或 (0, 1)，适合 2D 弯曲边界可视化。",
                    },
                  ].map((c) => (
                    <div
                      key={c.name}
                      className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--ws-color-text)]">{c.name}</span>
                        <span className="rounded bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-semibold text-[var(--ws-color-primary)]">
                          {c.tag}
                        </span>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2">
                        <MathFormula tex={c.tex} display />
                      </div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">{c.desc}</p>
                    </div>
                  ))}
                </div>
                <MathFormulaCard
                  label="为什么删掉非线性激活，多层网络会立刻退化？"
                  tex={String.raw`W_2(W_1 x + b_1) + b_2 = (W_2 W_1)\,x + (W_2 b_1 + b_2) = W_{\text{等效}} x + b_{\text{等效}}`}
                  plainExplain="两次线性变换嵌套起来依然只是一次线性变换，所以没有非线性激活函数时，再多隐藏层也只能画 1 条直线。"
                  legend={[
                    { tex: "W_1, W_2", meaning: "隐藏层与输出层的权重矩阵" },
                    { tex: String.raw`W_{\text{等效}}`, meaning: "合并后等价的单个线性权重矩阵" },
                  ]}
                />
              </section>
            )}

            {slideIdx === 2 && (
              <section className="grid gap-6 lg:grid-cols-12 lg:items-center">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 lg:col-span-6">
                  <h3 className="m-0 text-xl font-semibold text-[var(--ws-color-text)]">
                    03 · 3 个隐藏神经元联手，把平面「折弯」切开异或
                  </h3>
                  <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                    每个隐藏神经元各画 1 道分界折痕，输出层再把它们的响应加权汇总，把异或对角两簇点干净切开。
                  </p>
                  <MathFormulaCard
                    label="隐藏层 + 输出层前向映射"
                    tex={String.raw`h_j = f\!\left(\sum_{i=1}^{2} w^{(1)}_{ji} x_i + b^{(1)}_j\right),\qquad \hat{y} = \sigma\!\left(\sum_{j=1}^{H} w^{(2)}_j h_j + b^{(2)}\right)`}
                    plainExplain="隐藏层把二维平面 (x₁, x₂) 扭曲映射到 H 维特征空间，让原本线性不可分的对角点变得一刀可切。"
                    legend={[
                      { tex: "H", meaning: "隐藏层神经元数量（折痕条数）" },
                      { tex: "h_j", meaning: "第 j 个隐藏神经元的非线性输出" },
                      { tex: String.raw`\sigma(\cdot)`, meaning: "将输出层得分压到 (0, 1) 的分类概率" },
                    ]}
                  />
                </div>
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-6">
                  <MlpNetworkDiagram model={model} probe={probe} />
                </div>
              </section>
            )}

            {slideIdx === 3 && (
              <section className="space-y-4 text-xs">
                <div className="grid gap-4 sm:grid-cols-3">
                  {[
                    {
                      no: "玩法 A",
                      title: "破局异或 & 激活函数拆弹",
                      desc: "对比不同隐藏宽度，再抽掉非线性激活看边界是否退回直线。",
                    },
                    {
                      no: "玩法 B",
                      title: "真实反向传播训练实验室",
                      desc: "调隐藏宽度 H、激活函数与学习率，记台账对比 Δ 指标。",
                    },
                    {
                      no: "玩法 C",
                      title: "真 Python 手写 MLP 与反向传播",
                      desc: "浏览器 Python 实现感知机、2 层异或前向推理与梯度下降更新。",
                    },
                  ].map((item) => (
                    <div
                      key={item.no}
                      className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5"
                    >
                      <span className="font-mono font-semibold text-[var(--ws-color-primary)]">{item.no}</span>
                      <h4 className="mt-1 m-0 text-base font-semibold text-[var(--ws-color-text)]">{item.title}</h4>
                      <p className="mt-1.5 m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">{item.desc}</p>
                    </div>
                  ))}
                </div>
                <MathFormulaCard
                  label="即将实测的反向传播权重更新律"
                  tex={String.raw`w \leftarrow w - \eta\,\frac{\partial L}{\partial w}`}
                  plainExplain="训练场每跑一轮，都会沿着让交叉熵损失 L 变小的方向，按学习率 η 自动微调所有权重。"
                  legend={[
                    { tex: String.raw`\eta`, meaning: "学习率 Learning Rate（步长大小）" },
                    { tex: String.raw`\frac{\partial L}{\partial w}`, meaning: "损失对权重的梯度（误差上升方向）" },
                  ]}
                />
              </section>
            )}

            <footer className="flex items-center justify-between border-t border-[var(--ws-color-border-secondary)] pt-4">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                className="h-9 gap-1.5 px-3.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>上一页</span>
              </Button>
              {slideIdx < 3 ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setSlideIdx((i) => Math.min(3, i + 1))}
                  className="h-9 gap-1.5 px-4 text-xs"
                >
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

        {/* ═══════════════════════════════════════════════
            04 · 试验探究：攻防破局 + 真实反向传播训练场 + Python 代码接管
           ═══════════════════════════════════════════════ */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 pb-10">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                    04 · 试验探究（约 12 分钟 · 神经网络动态训练平台）
                  </span>
                  <h2 className={cn("mt-0.5 m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                    对照隐藏宽度与激活函数对决策边界的影响，再手写 MLP 核心代码
                  </h2>
                </div>
                <Button type="button" size="sm" onClick={() => goStep("report")} className="h-9 gap-1.5 px-4 text-xs font-semibold">
                  <span>汇总成果进 ⑤ 小组汇报</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="grid gap-2.5 md:grid-cols-3">
                {[
                  {
                    key: "game" as const,
                    icon: Gamepad2,
                    label: "破局挑战 & 自由画图形",
                    sub: "召唤隐藏层破异或 · 激活函数拆弹 · 手绘送训练场",
                  },
                  {
                    key: "lab" as const,
                    icon: FlaskConical,
                    label: "真实反向传播训练实验室",
                    sub: "实时决策热力图 · 权重拓扑跳动 · Loss 曲线与台账",
                  },
                  {
                    key: "python" as const,
                    icon: Code2,
                    label: `真 Python 代码接管（${state.passedPythonLevels.length}/3 关 + 自由场）`,
                    sub: "浏览器 Python 手写感知机、异或与 SGD 更新",
                  },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = expMode === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setExpMode(m.key)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                        active
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white shadow-sm"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                          active
                            ? "bg-[color-mix(in_srgb,var(--ws-color-surface)_15%,transparent)] text-white"
                            : "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{m.label}</span>
                        <span className={cn("block truncate text-xs", active ? "text-white/80" : "text-[var(--ws-color-text-tertiary)]")}>
                          {m.sub}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </header>

            {/* ── 舞台 A：破局挑战 & 自由画图形 ── */}
            {expMode === "game" && (
              <div className="space-y-4">
                <div className="grid gap-2.5 md:grid-cols-3">
                  {[
                    {
                      k: "xor" as const,
                      icon: Swords,
                      badge: "关卡 1",
                      title: "召唤隐藏层破异或",
                      done: state.xorBroken,
                      desc: "对比 H=1 卡死 vs H=3 折弯空间冲上 100%",
                    },
                    {
                      k: "bomb" as const,
                      icon: Zap,
                      badge: "关卡 2",
                      title: "激活函数拆弹",
                      done: state.actBombTested && state.xorBroken,
                      desc: "关掉非线性激活看 4 神经元退化成直线，再救回",
                    },
                    {
                      k: "sandbox" as const,
                      icon: Paintbrush,
                      badge: "关卡 3",
                      title: "自由造图形 & 送训练场",
                      done: state.sandboxVisited,
                      desc: "手绘自定义点集，一键送入真实 MLP 实验室",
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = gameLevel === item.k;
                    return (
                      <button
                        key={item.k}
                        type="button"
                        onClick={() => {
                          setGameLevel(item.k);
                          if (item.k === "sandbox" && !state.sandboxVisited) {
                            setState((prev) => ({ ...prev, sandboxVisited: true }));
                          }
                        }}
                        className={cn(
                          "flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                          active
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
                        )}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-primary)]">
                            <Icon className="h-3.5 w-3.5" />
                            <span className="font-mono">{item.badge}</span>
                            <span className="text-[var(--ws-color-text)]">· {item.title}</span>
                          </span>
                          {item.done && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--ws-color-success)]">
                              <CheckCircle2 className="h-3 w-3" />
                              已通关
                            </span>
                          )}
                        </div>
                        <p className="mt-1 m-0 w-full truncate text-xs text-[var(--ws-color-text-secondary)]">
                          {item.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {gameLevel !== "sandbox" ? (
                  <div className="grid gap-6 lg:grid-cols-12">
                    <div className="space-y-4 lg:col-span-5">
                      {gameLevel === "xor" ? (
                        <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--ws-color-text)]">
                              依次点击对比隐藏宽度 H 的折弯能力：
                            </span>
                            <ConceptTipPopover label="折痕原理" title="隐藏神经元数量 H 的作用" variant="tip" align="right">
                              <p className="m-0">
                                每个隐藏神经元提供 1 道分界折痕。<MathFormula tex="H=1" /> 仍只能切一刀；<MathFormula tex="H\ge 2" /> 才能围出异或对角区域。
                              </p>
                            </ConceptTipPopover>
                          </div>
                          <div className="grid gap-2">
                            <Button type="button" variant="outline" onClick={() => runGameTrain(1, "tanh", 300)} className="justify-between text-xs">
                              <span>1 个隐藏神经元（观察单折痕边界）</span>
                              <span className="font-mono">H=1</span>
                            </Button>
                            <Button type="button" variant="outline" onClick={() => runGameTrain(2, "tanh", 350)} className="justify-between text-xs">
                              <span>2 个隐藏神经元（观察双折痕组合）</span>
                              <span className="font-mono">H=2</span>
                            </Button>
                            <Button type="button" variant="outline" onClick={() => runGameTrain(3, "tanh", 380)} className="justify-between text-xs">
                              <span>3 个隐藏神经元（观察三折痕组合）</span>
                              <span className="font-mono">H=3</span>
                            </Button>
                            <Button type="button" onClick={() => runGameTrain(4, "tanh", 400)} className="justify-between text-xs font-semibold">
                              <span>4 个隐藏神经元（观察四折痕组合）</span>
                              <span className="font-mono">H=4</span>
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--ws-color-text)]">
                              保持 H=4 不变，抽掉激活观察退化：
                            </span>
                            <ConceptTipPopover label="拆弹原理" title="为什么 H=4 无激活仍是直线？" variant="tip" align="right">
                              <p className="m-0">
                                去掉激活后满足 <MathFormula tex={String.raw`W_2(W_1 x+b_1)+b_2 = W'x+b'`} />，4 个隐藏神经元坍缩成 1 条直线。
                              </p>
                              <p className="m-0 text-[var(--ws-color-text-secondary)]">
                                装回 Tanh、ReLU 或 Sigmoid 后，折痕重新生效，即可切开异或！
                              </p>
                            </ConceptTipPopover>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <Button type="button" variant="outline" onClick={() => runGameTrain(4, "linear", 300)} className="border-red-300 text-red-700 hover:bg-red-50 text-xs">
                              抽掉激活 (Linear)
                            </Button>
                            <Button type="button" onClick={() => runGameTrain(4, "tanh", 400)} className="text-xs">
                              装回 Tanh 拆弹
                            </Button>
                            <Button type="button" variant="outline" onClick={() => runGameTrain(4, "relu", 450)} className="text-xs">
                              改用 ReLU 拆弹
                            </Button>
                            <Button type="button" variant="outline" onClick={() => runGameTrain(4, "sigmoid", 550)} className="text-xs">
                              改用 Sigmoid 拆弹
                            </Button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                        <div className="flex items-baseline justify-between">
                          <span className="text-[var(--ws-color-text-secondary)]">
                            当前配置（H={gameModel.hiddenSize} · {gameModel.activation} · {gameModel.epoch} 轮）
                          </span>
                          <span
                            className={cn(
                              "font-mono text-3xl font-bold tabular-nums",
                              gameEval.accuracy >= 95 ? "text-[var(--ws-color-success)]" : "text-red-600",
                            )}
                          >
                            {gameEval.accuracy.toFixed(0)}%
                          </span>
                        </div>
                        <p className="m-0 text-[var(--ws-color-text-secondary)]">
                          {gameModel.activation === "linear"
                            ? `Linear 无激活（H=${gameModel.hiddenSize}）仅命中 ${gameEval.accuracy.toFixed(0)}%（错判 ${gameEval.misIds.length} 点），边界退化成了 1 条直线！`
                            : gameEval.accuracy >= 95
                              ? `破局达标（${gameEval.accuracy.toFixed(0)}%，H=${gameModel.hiddenSize} · ${gameModel.activation}）！隐藏层 + 非线性激活成功折弯平面。`
                              : `当前命中 ${gameEval.accuracy.toFixed(0)}%（错判 ${gameEval.misIds.length} 点）。换更大的 H 或非线性激活试试看。`}
                        </p>
                      </div>

                      <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                        <MlpNetworkDiagram model={gameModel} />
                      </div>
                    </div>

                    <div className="lg:col-span-7">
                      <MlpCanvas
                        points={xorBenchmarkPoints}
                        model={gameModel}
                        misIds={gameEval.misIds}
                        hintText={`实时决策热力图（错判 ${gameEval.misIds.length} 点）`}
                        projectorMode={projectorMode}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-6 lg:grid-cols-12">
                    <div className="space-y-4 lg:col-span-5">
                      <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          手绘自定义点集（当前 {sandboxPoints.length} 个点）
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { k: "circles", label: "同心圆" },
                              { k: "moons", label: "双月" },
                              { k: "xor", label: "异或棋盘" },
                              { k: "empty", label: "白板清空" },
                            ] as const
                          ).map((p) => (
                            <button
                              key={p.k}
                              type="button"
                              onClick={() => setSandboxPoints(buildMlpPreset(p.k))}
                              className="rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 py-1 text-xs hover:border-[var(--ws-color-primary)]"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSandboxBrush(1)}
                            className={cn(
                              "flex-1 rounded-md border py-1.5 font-semibold",
                              sandboxBrush === 1 ? "border-[#086F60] bg-[#086F60] text-white" : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            ● 画绿点 (1)
                          </button>
                          <button
                            type="button"
                            onClick={() => setSandboxBrush(0)}
                            className={cn(
                              "flex-1 rounded-md border py-1.5 font-semibold",
                              sandboxBrush === 0 ? "border-[#D97706] bg-[#D97706] text-white" : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            ■ 画橙点 (0)
                          </button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setSandboxPoints([])}
                            className="h-8 gap-1 text-xs"
                          >
                            <Eraser className="h-3.5 w-3.5" />
                            清空
                          </Button>
                        </div>

                        <Button
                          type="button"
                          onClick={() => {
                            if (sandboxPoints.length < 4) {
                              showMessage.warning(
                                `当前仅有 ${sandboxPoints.length} 个点，样本过少难以检验弯曲决策边界——请至少补画至 4 个正负样本点再送入训练场。`,
                              );
                              return;
                            }
                            setPresetKey("custom");
                            setPoints(sandboxPoints);
                            setModel(createMlpModel(hiddenSize, activation, 42));
                            setHistory([]);
                            setState((prev) => ({ ...prev, sandboxVisited: true }));
                            setExpMode("lab");
                            showMessage.success(`已将你的自创图形（${sandboxPoints.length} 点）送入真实训练实验室！`);
                          }}
                          className="h-9 w-full gap-1.5 text-xs font-semibold"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>把我的自创图形送入真实训练实验室 & Python</span>
                        </Button>
                      </div>
                    </div>

                    <div className="lg:col-span-7">
                      <MlpCanvas
                        points={sandboxPoints}
                        onCanvasClickAdd={(x1, x2) =>
                          setSandboxPoints((prev) => [
                            ...prev,
                            { id: `SB-${Date.now()}-${prev.length}`, x1, x2, label: sandboxBrush },
                          ])
                        }
                        onClickPoint={(pt) =>
                          setSandboxPoints((prev) => prev.filter((p) => p.id !== pt.id))
                        }
                        hintText="点空白加点 · 点已有圆点删除"
                        projectorMode={projectorMode}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── 舞台 B：真实反向传播训练实验室 ── */}
            {expMode === "lab" && (
              <div className="space-y-4">
                <div className="grid gap-6 lg:grid-cols-12">
                  <aside className="space-y-4 lg:col-span-4">
                    {/* 指标与训练按钮 */}
                    <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <div className="flex items-baseline justify-between">
                        <div>
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                            当前准确率 · Epoch {model.epoch}
                          </div>
                          <div className="mt-0.5 font-mono text-3xl font-bold tabular-nums text-[var(--ws-color-primary)]">
                            {labEval.accuracy.toFixed(1)}%
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                          <div>Loss {labEval.loss.toFixed(3)}</div>
                          <div className="text-red-600">错判 {labEval.misIds.length} 点</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <Button type="button" size="sm" variant="outline" onClick={() => handleTrain(25)} className="h-8 text-xs">
                          +25 轮
                        </Button>
                        <Button type="button" size="sm" onClick={() => handleTrain(120)} className="h-8 gap-1 text-xs">
                          <Play className="h-3 w-3" />
                          +120 轮
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => handleRebuildModel(hiddenSize, activation)} className="h-8 gap-1 text-xs">
                          <RotateCcw className="h-3 w-3" />
                          重置
                        </Button>
                      </div>

                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={logNote}
                          aria-label="实验备注"
                          onChange={(e) => setLogNote(e.target.value)}
                          placeholder="实验备注（如：H=4 Tanh）"
                          className="h-8 flex-1 rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 text-xs"
                        />
                        <Button type="button" size="sm" variant="outline" onClick={handleSaveLabLog} className="h-8 gap-1 px-2.5 text-xs">
                          <BookmarkPlus className="h-3.5 w-3.5" />
                          记台账
                        </Button>
                      </div>
                    </div>

                    {/* 超参数面板 */}
                    <div className="space-y-3.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-2.5 py-1.5">
                        <span className="text-[var(--ws-color-text-secondary)]">
                          更新律 <MathFormula tex={String.raw`w \leftarrow w - \eta\nabla_w L`} />
                        </span>
                        <ConceptTipPopover label="调参指南" title="隐藏宽度 H 与学习率怎么调？" variant="tip" align="right">
                          <p className="m-0">
                            <strong>隐藏宽度 H</strong>：越大可弯折越复杂（同心圆/双月建议 H≥4）。
                          </p>
                          <p className="m-0">
                            <strong>学习率</strong> <MathFormula tex="\eta" />：太小收敛慢，太大容易在最优解附近震荡。
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="font-semibold text-[var(--ws-color-text)]">隐藏层神经元数 H</span>
                          <span className="font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                            H = {hiddenSize}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={8}
                          step={1}
                          value={hiddenSize}
                          aria-label="隐藏层神经元数 H"
                          onChange={(e) => handleRebuildModel(Number(e.target.value), activation)}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </div>

                      <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
                        <div className="font-semibold text-[var(--ws-color-text)]">隐藏层激活函数</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              { k: "tanh", l: "Tanh（平滑）" },
                              { k: "relu", l: "ReLU（折线）" },
                              { k: "sigmoid", l: "Sigmoid" },
                              { k: "linear", l: "无激活 Linear" },
                            ] as const
                          ).map((a) => (
                            <button
                              key={a.k}
                              type="button"
                              onClick={() => handleRebuildModel(hiddenSize, a.k)}
                              className={cn(
                                "rounded-md border px-2 py-1.5 font-medium",
                                activation === a.k
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                              )}
                            >
                              {a.l}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1 border-t border-[var(--ws-color-border-secondary)] pt-3">
                        <div className="flex justify-between">
                          <span className="font-semibold text-[var(--ws-color-text)]">学习率 Learning Rate</span>
                          <span className="font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                            {lr.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={1.2}
                          step={0.05}
                          value={lr}
                          aria-label="学习率 Learning Rate"
                          onChange={(e) => setLr(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </div>

                      {state.labLogs.length > 0 && (
                        <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
                          <div className="font-semibold text-[var(--ws-color-text)]">
                            实验台账（{state.labLogs.length}）
                          </div>
                          <div className="max-h-36 space-y-1.5 overflow-y-auto">
                            {state.labLogs.map((l) => (
                              <div
                                key={l.id}
                                className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs"
                              >
                                <span className="truncate text-[var(--ws-color-text-secondary)]">{l.summary}</span>
                                <span className="flex shrink-0 items-center gap-1.5 font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                                  {l.accuracy.toFixed(0)}%
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setState((prev) => ({
                                        ...prev,
                                        labLogs: prev.labLogs.filter((x) => x.id !== l.id),
                                      }))
                                    }
                                    className="text-[var(--ws-color-text-tertiary)] hover:text-red-600"
                                    aria-label="删除记录"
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
                  </aside>

                  <div className="space-y-4 lg:col-span-8">
                    <div className="grid gap-4 xl:grid-cols-12">
                      <div className="xl:col-span-7">
                        <MlpCanvas
                          points={points}
                          model={model}
                          probePoint={probe}
                          onChangeProbe={(x1, x2) => setProbe({ x1, x2 })}
                          misIds={labEval.misIds}
                          hintText={`点击测探针 (${probe.x1}, ${probe.x2}) → P(绿)=${(probeTrace.prob * 100).toFixed(0)}%`}
                          projectorMode={projectorMode}
                        />
                      </div>
                      <div className="space-y-4 xl:col-span-5">
                        <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
                          <MlpNetworkDiagram model={model} probe={probe} />
                        </div>
                        <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
                          <LossCurveSvg history={history} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="MLP 控制变量对照（任选两组训练记录看 Δ 差值）"
                  emptyHint="改变隐藏宽度 H、激活函数或学习率中的 1 项并再点「记台账」，即可自动计算两组实验的 Δ 指标变化。"
                />
              </div>
            )}

            {/* ── 舞台 C：真 Python 代码接管 + 自由试验场 ── */}
            {expMode === "python" && (
              <PythonArenaShell
                key={resetKey}
                helperName="dl_lab"
                levels={pythonLevels}
                sandboxTemplates={pythonSandboxTemplates}
                sandboxHeaderInfo={
                  <>
                    自由编写任意 Python 神经网络代码：已自动注入当前动态画布点集{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                      POINTS ({points.length}点)
                    </code>
                  </>
                }
                buildSandboxScript={(userCode) => {
                  const pyPts = points.map((p) => [p.x1, p.x2, p.label]);
                  return [
                    "import json",
                    `POINTS = json.loads(${JSON.stringify(JSON.stringify(pyPts))})`,
                    userCode,
                  ].join("\n");
                }}
                runChallengeLabel="运行并评测我的神经网络代码"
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

        {/* ═══════════════════════════════════════════════
            05 · 小组汇报（复用跨课程通用 ReportStepShell）
           ═══════════════════════════════════════════════ */}
        {step === "report" && (
          <ReportStepShell
            courseBadge="高中信息技术选修 · 深度学习与大模型课堂小组汇报"
            lessonTitle="《感知机 → 多层网络（MLP）：折弯空间破异或》"
            cards={reportCards}
            sectionLabels={[
              "一刀切直线挑战与单神经元发现",
              "隐藏层、激活函数与反向传播实验规律",
              "从 3 个神经元到现代大模型的启发",
            ]}
            sectionPlaceholders={[
              "简述为什么 1 条直线切不开异或棋盘...",
              "记录隐藏神经元数 H、激活函数与学习率对收敛的影响...",
              "说说非线性激活与多层结构在图像识别、大模型中的作用...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={() => {
              const sec1Data = [
                state.introPkDone
                  ? `步骤①异或棋盘单条直线最高准确率 ${state.introXorBestAcc.toFixed(0)}%`
                  : "步骤①异或棋盘一刀切尚未记录",
                `步骤②当前画布（${points.length} 点）单神经元 (w₁=${w1Single.toFixed(1)}, w₂=${w2Single.toFixed(1)}, b=${bSingle.toFixed(1)}) 命中 ${singleEval.accuracy.toFixed(0)}%（错判 ${singleEval.misIds.length} 点）`,
                state.exploreGuess.trim() ? `小组猜想：「${state.exploreGuess.trim()}」` : "",
              ]
                .filter(Boolean)
                .join("；");

              const labData =
                state.labLogs.length > 0
                  ? `训练实验室已保存 ${state.labLogs.length} 组台账（最高 ${state.bestLabAcc?.toFixed(1)}%，${state.bestLabSummary}；最近记录：${state.labLogs
                      .slice(0, 2)
                      .map(
                        (l) =>
                          `${l.summary} → 准确率 ${l.accuracy.toFixed(1)}%、Loss ${l.loss.toFixed(3)}`,
                      )
                      .join("；")}）`
                  : `尚未保存训练台账（当前配置 H=${hiddenSize} · ${activation} · LR=${lr.toFixed(2)} · ${model.epoch}轮：准确率 ${labEval.accuracy.toFixed(1)}%、Loss ${labEval.loss.toFixed(3)}）`;

              const sec2Data = [
                `破异或挑战 ${state.xorBroken ? "已通过" : "未通过"}`,
                `激活拆弹（Linear 退化对照）${state.actBombTested ? "已实测" : "未实测"}`,
                labData,
                `Python 关卡已通过 ${state.passedPythonLevels.length}/3 关${state.passedPythonLevels.length > 0 ? `（第 ${state.passedPythonLevels.join("、")} 关）` : ""}`,
              ].join("；");

              const sec3Data = `异或单条直线最高 ${state.introPkDone ? `${state.introXorBestAcc.toFixed(0)}%` : "未测"}，多层网络台账共 ${state.labLogs.length} 组${state.bestLabAcc !== undefined ? `（最高 ${state.bestLabAcc.toFixed(1)}%）` : ""}，Python 通关 ${state.passedPythonLevels.length}/3 关。`;

              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={MLP_QUIZ_QUESTIONS}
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
          <span>第 1 课 · 感知机与多层网络实时训练及决策热力图全在本地计算</span>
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
