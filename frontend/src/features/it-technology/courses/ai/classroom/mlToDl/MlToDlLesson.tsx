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
import { MlToDlPerturbBenchCard } from "./MlToDlPerturbBenchCard";
import {
  MlVsDlCurveSvg,
  ParadigmPipelineSvg,
  ShapeSampleGridSvg,
} from "./MlToDlCanvas";
import {
  buildShapeDataset,
  evaluateHandMlModel,
  HAND_FEATURE_LIST,
  ML_TO_DL_QUIZ_QUESTIONS,
  trainEndToEndNet,
  type DataRegimeId,
  type HandFeatureId,
} from "./mlToDlEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface MlToDlLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed?: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface MlToDlLabLog {
  id: string;
  timestamp: string;
  regimeLabel: string;
  summary: string;
  handAcc: number;
  dlAcc: number;
}

interface PersistedMlToDlState {
  introShiftedTested: boolean;
  introDlTested: boolean;
  cleanChallengeWon: boolean;
  shiftBreakthroughWon: boolean;
  exploreNote: string;
  labLogs: MlToDlLabLog[];
  passedPythonLevels: number[];
  quizAnswers: Record<string, string>;
  reportDraft: ClassroomReportDraft;
}

const STORAGE_KEY = "wangsh_ai_ml_to_dl_classroom_v1";

const DEFAULT_STATE: PersistedMlToDlState = {
  introShiftedTested: false,
  introDlTested: false,
  cleanChallengeWon: false,
  shiftBreakthroughWon: false,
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

function loadState(): PersistedMlToDlState {
  const parsed = readStorageJson<Partial<PersistedMlToDlState> | null>(STORAGE_KEY, null);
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

const CORE_QUESTION =
  "标准图高分的人工规则，为何一平移加噪就失灵？端到端深度学习到底省掉了什么、又多学了什么？";

const HAND_FEATURE_TEX: Record<HandFeatureId, string> = {
  centerInk: String.raw`\frac{1}{4}\sum_{r,c\in\{3,4\}} I_{r,c}`,
  topBottomDiff: String.raw`\bar{I}_{\text{上}} - \bar{I}_{\text{下}}`,
  leftRightSym: String.raw`1 - \overline{|I_{r,c} - I_{r,7-c}|}`,
  cornerDensity: String.raw`\frac{N_{\text{角亮}}}{N_{\text{角}}}`,
  diagEnergy: String.raw`\bar{I}_{\text{斜}} - \bar{I}_{\text{中轴}}`,
  inkRatio: String.raw`\frac{1}{64}\sum I_{r,c}`,
};

const REGIME_LABELS: Record<DataRegimeId, string> = {
  clean: "标准居中图形",
  shifted: "整体平移 1 格",
  noisy: "平移 + 雪花噪点",
};

const THEORY_SLIDES = [
  {
    badge: "原理 1 · 两条技术路线的本质分水岭",
    title: "传统机器学习「人写特征公式」 vs 深度学习「端到端自己学特征」",
    desc: "传统 ML 先靠人写几何公式再分类；深度学习直接输入像素，由多层网络把提特征与分类一起反向优化。",
    keyTakeaway: "规则稳定时手工特征高效可控；面对平移与噪声，端到端表示学习更抗干扰。",
    formulaLabel: "特征工程 vs 端到端学习",
    formulaTex: String.raw`\text{ML: }\hat{y}=f\big(\phi_{\text{人}}(x)\big)\quad\text{vs}\quad\text{DL: }\hat{y}=f_\theta(x)`,
    formulaExplain: "传统 ML 需要人先写出固定特征函数，深度学习则直接从像素端到端学习参数 θ。",
    formulaLegend: [
      { tex: String.raw`\phi_{\text{人}}(x)`, meaning: "人工设计的固定几何特征（如中心密度、对称度）" },
      { tex: String.raw`f_\theta(x)`, meaning: "带可学参数 θ 的端到端深度网络" },
      { tex: String.raw`\hat{y}`, meaning: "最终预测的图形类别" },
    ],
    tipTitle: "为什么叫「端到端（End-to-End）」？",
    tipBody: "输入端直接给原始 8×8 像素，输出端直接给 4 分类结果，中间不再插入人工手写的「先算对称度、再算中心墨水」硬规则，所有中间权重统一按误差反向更新。",
  },
  {
    badge: "原理 2 · 固定局部卷积基元 + 端到端自动加权",
    title: "局部卷积基元扫描边缘与角点 → 多隐层端到端自动加权组合分类",
    desc: "切到「路线 B」看局部响应图：不管图形移到哪里，局部边缘都能扫到，再由双隐层自动学组合权重。",
    keyTakeaway: "局部扫描提供平移稳健线索，端到端隐层省去手工写组合规则。",
    formulaLabel: "隐层 ReLU 自动特征映射",
    formulaTex: String.raw`h = \operatorname{ReLU}(Wx + b) = \max(0,\, Wx + b)`,
    formulaExplain: "对多路局部响应做加权求和并经 ReLU 过滤，保留正向特征信号、抑制负向干扰。",
    formulaLegend: [
      { tex: "W", meaning: "反向传播自动学出的特征组合权重" },
      { tex: "b", meaning: "隐藏神经元的偏置阈值" },
      { tex: String.raw`\operatorname{ReLU}`, meaning: "正数原样通过、负数归零的非线性激活" },
    ],
    tipTitle: "局部扫描为什么不怕平移？",
    tipBody: "中心 2×2 密度只死盯正中央 4 格，图形偏 1 格就抓空；局部卷积基元像小放大镜滑过整张图，图形平移后仍能在新位置触发同样的边缘响应。",
  },
  {
    badge: "原理 3 · 深度学习为什么直到近十年才爆发",
    title: "概念早已提出，真正引爆浪潮靠的是数据、GPU 算力与算法三角共振",
    desc: "1980 年代就有反向传播，直到百万级数据、GPU 并行算力与 ReLU 齐备，深层网络才真正训得动。",
    keyTakeaway: "数据与算力不足时深层网络反易过拟合，技术爆发依赖三要素共振。",
    formulaLabel: "ReLU 导数（抗梯度消失）",
    formulaTex: String.raw`\operatorname{ReLU}'(z)=\begin{cases}1, & z>0 \\ 0, & z\le 0\end{cases}`,
    formulaExplain: "正半轴斜率恒为 1，误差信号多层回传时不会像旧激活函数那样层层衰减归零。",
    formulaLegend: [
      { tex: "z", meaning: "神经元激活前的加权和输入" },
      { tex: String.raw`\operatorname{ReLU}'(z)`, meaning: "反向传播乘上的局部导数" },
    ],
    tipTitle: "「数据 + 算力 + 算法」三角缺一不可",
    tipBody: "① 数据：ImageNet 等大规模标注集喂饱百万参数；② 算力：GPU 把矩阵乘加速数十倍；③ 算法：ReLU、残差连接等让几十层网络不再梯度消失。",
  },
  {
    badge: "原理 4 · 不盲目迷信深度学习的工程选型尺",
    title: "几百行清晰校园成绩表格选传统 ML，海量非结构化像素/文本上深度学习",
    desc: "结构化小表用树模型或逻辑回归更快且可解释；高维图像、语音、文本交给深度学习自动提特征。",
    keyTakeaway: "选型先看数据结构与样本量，不盲目用「大炮打蚊子」。",
    formulaLabel: "测试集分类准确率",
    formulaTex: String.raw`\text{Acc} = \frac{N_{\text{正确}}}{N_{\text{总样本}}} \times 100\%`,
    formulaExplain: "用未见过的测试集核验真实泛化表现，同时结合训练成本与可解释性做工程选型。",
    formulaLegend: [
      { tex: String.raw`N_{\text{正确}}`, meaning: "测试集中判对的样本数量" },
      { tex: String.raw`N_{\text{总样本}}`, meaning: "测试集总样本数（本课 16 张）" },
    ],
    tipTitle: "校园项目选型速查",
    tipBody: "几百条成绩/考勤表格 → 决策树、随机森林、逻辑回归（秒级训练、规则透明）；上万张手写照片、语音或对话文本 → 深度学习（自动发现高层模式）。",
  },
] as const;

export const MlToDlLesson: React.FC<MlToDlLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const logSeqRef = useRef(0);
  const [state, setState] = useState<PersistedMlToDlState>(() => loadState());

  // Step 1：特征工程师破防战
  const [introRegime, setIntroRegime] = useState<DataRegimeId>("clean");
  const [introMode, setIntroMode] = useState<"hand" | "dl">("hand");

  // Step 2：手工特征开关 × 3 种数据分布
  const [expRegime, setExpRegime] = useState<DataRegimeId>("clean");
  const [enabledFeats, setEnabledFeats] = useState<HandFeatureId[]>([
    "centerInk",
    "topBottomDiff",
    "cornerDensity",
    "leftRightSym",
  ]);

  // Step 3：4 页理论讲解
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryMode, setTheoryMode] = useState<"ml" | "dl">("dl");

  // Step 4：双挑战 + 实验室 + Python
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"clean" | "shift">("clean");
  const [c1Feats, setC1Feats] = useState<HandFeatureId[]>(["inkRatio"]);
  const [c2Layers, setC2Layers] = useState<1 | 2>(1);
  const [c2Epochs, setC2Epochs] = useState(12);

  // 舞台 B：ML vs DL 场景对比实验室
  const [labRegime, setLabRegime] = useState<DataRegimeId>("noisy");
  const [labLayers, setLabLayers] = useState<1 | 2>(2);
  const [labEpochs, setLabEpochs] = useState(70);
  const [resetKey, setResetKey] = useState(0);

  const handleResetLesson = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(DEFAULT_STATE);
    setIntroRegime("clean");
    setIntroMode("hand");
    setExpRegime("clean");
    setEnabledFeats(["centerInk", "topBottomDiff", "cornerDensity", "leftRightSym"]);
    setSlideIdx(0);
    setTheoryMode("dl");
    setExpTab("game");
    setChallengeTab("clean");
    setC1Feats(["inkRatio"]);
    setC2Layers(1);
    setC2Epochs(12);
    setLabRegime("noisy");
    setLabLayers(2);
    setLabEpochs(70);
    setResetKey((k) => k + 1);
    showMessage.info("已清空第 0 课本地记录与实验状态");
  };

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

  // Step 1 实时评估
  const introHandRes = useMemo(
    () => evaluateHandMlModel(introRegime, ["centerInk", "topBottomDiff", "cornerDensity", "leftRightSym"]),
    [introRegime],
  );
  const introDlRes = useMemo(
    () => trainEndToEndNet(introRegime, 2, 70),
    [introRegime],
  );

  // Step 2 手工特征评估
  const exploreHandRes = useMemo(
    () => evaluateHandMlModel(expRegime, enabledFeats),
    [expRegime, enabledFeats],
  );

  // Step 4 双挑战判定
  const c1Res = useMemo(() => evaluateHandMlModel("clean", c1Feats), [c1Feats]);
  const c2HandShifted = useMemo(
    () => evaluateHandMlModel("noisy", ["centerInk", "topBottomDiff", "cornerDensity", "leftRightSym"]),
    [],
  );
  const c2DlShifted = useMemo(
    () => trainEndToEndNet("noisy", c2Layers, c2Epochs),
    [c2Layers, c2Epochs],
  );

  const c1CurrentPass = c1Feats.length <= 3 && c1Feats.length > 0 && c1Res.testAccuracy >= 85;
  const c2CurrentPass = c2DlShifted.finalTestAcc >= c2HandShifted.testAccuracy + 20;

  useEffect(() => {
    if (c1CurrentPass) {
      setState((prev) => (prev.cleanChallengeWon ? prev : { ...prev, cleanChallengeWon: true }));
    }
  }, [c1CurrentPass]);

  useEffect(() => {
    if (c2CurrentPass) {
      setState((prev) => (prev.shiftBreakthroughWon ? prev : { ...prev, shiftBreakthroughWon: true }));
    }
  }, [c2CurrentPass]);

  // Step 4 实验室
  const labHandRes = useMemo(
    () => evaluateHandMlModel(labRegime, enabledFeats),
    [labRegime, enabledFeats],
  );
  const labDlRes = useMemo(
    () => trainEndToEndNet(labRegime, labLayers, labEpochs),
    [labRegime, labLayers, labEpochs],
  );

  const handleSaveLabLog = () => {
    logSeqRef.current += 1;
    const entry: MlToDlLabLog = {
      id: `MLDL-LOG-${Date.now()}-${logSeqRef.current}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      regimeLabel: REGIME_LABELS[labRegime],
      summary: `${REGIME_LABELS[labRegime]} · ${labLayers}隐层 · ${labEpochs}轮`,
      handAcc: labHandRes.testAccuracy,
      dlAcc: labDlRes.finalTestAcc,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 12),
    }));
    showMessage.success(`已记录对照：手工特征 ${entry.handAcc.toFixed(1)}% vs 端到端 ${entry.dlAcc.toFixed(1)}%`);
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => ({
        id: l.id,
        label: l.summary,
        metrics: [
          { label: "手工 ML 准确率", value: l.handAcc, unit: "%", decimals: 1, higherBetter: true },
          { label: "端到端 DL 准确率", value: l.dlAcc, unit: "%", decimals: 1, higherBetter: true },
          {
            label: "DL 领先幅度",
            value: l.dlAcc - l.handAcc,
            unit: "%",
            decimals: 1,
            higherBetter: true,
          },
        ],
      })),
    [state.labLogs],
  );

  // Step 4 Python 3 关 + 3 套沙箱
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "手写人工几何特征提取 extract_hand_features",
        goal: "编写传统机器学习的手工特征公式，从 8×8 网格算出总墨水量比例和上下差。",
        targetHint:
          "思路①：全图平均墨水量 = 墨水总和 ÷ 网格总像素数（注意使用浮点除法）；思路②：先求上半区与下半区墨水总和之差，再除以半图格数完成归一化。",
        blankCode: [
          "# 【挑战 1】实现传统机器学习「手工规则特征提取函数」",
          "def extract_hand_features(grid):",
          "    total = sum(sum(row) for row in grid)",
          "    top_sum = sum(sum(row) for row in grid[:4])",
          "    bot_sum = sum(sum(row) for row in grid[4:])",
          "    # 填空①：全图平均墨水量（8×8 共 64 格）",
          "    ink_ratio = ___",
          "    # 填空②：上半区与下半区墨水之差（除以 32 归一化）",
          "    top_bot_diff = ___",
          "    return [ink_ratio, top_bot_diff]",
          "",
        ].join("\n"),
        solutionCode: [
          "def extract_hand_features(grid):",
          "    total = sum(sum(row) for row in grid)",
          "    top_sum = sum(sum(row) for row in grid[:4])",
          "    bot_sum = sum(sum(row) for row in grid[4:])",
          "    ink_ratio = total / 64.0",
          "    top_bot_diff = (top_sum - bot_sum) / 32.0",
          "    return [ink_ratio, top_bot_diff]",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "tri = [[0]*8 for _ in range(8)]",
            "for r in range(4, 8):",
            "    for c in range(8): tri[r][c] = 1",
            "f = extract_hand_features(tri)",
            "assert abs(f[0] - 0.5) < 1e-6 and abs(f[1] - (-1.0)) < 1e-6",
            'print("挑战1验证成功：手工规则准确提取了特征！", f)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "实现端到端 ReLU 隐层自动表示",
        goal: "补全神经网络第一层对多路视觉信号做加权求和后再经 ReLU 激活的核心公式。",
        targetHint:
          "思路①：比较 0.0 与加权和 total，正值原样输出、负值截断为 0（可用内置最大值函数或条件表达式实现）。",
        blankCode: [
          "# 【挑战 2】实现自动特征抽取的 ReLU 隐藏神经元输出",
          "def hidden_layer_relu(inputs, weights, biases):",
          "    outputs = []",
          "    for w_row, b in zip(weights, biases):",
          "        total = sum(x * w for x, w in zip(inputs, w_row)) + b",
          "        # 填空①：对加权和施加 ReLU 非线性激活（大于0保持，否则归0）",
          "        act = ___",
          "        outputs.append(act)",
          "    return outputs",
          "",
        ].join("\n"),
        solutionCode: [
          "def hidden_layer_relu(inputs, weights, biases):",
          "    outputs = []",
          "    for w_row, b in zip(weights, biases):",
          "        total = sum(x * w for x, w in zip(inputs, w_row)) + b",
          "        act = max(0.0, total)",
          "        outputs.append(act)",
          "    return outputs",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "out = hidden_layer_relu([1.0, -0.5], [[2.0, 1.0], [-1.0, 0.5]], [-0.5, 0.0])",
            "assert out == [1.0, 0.0]",
            'print("ReLU 隐藏层自动特征：", out)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "实现 4 分类端到端最终预测输出",
        goal: "根据最后一层网络对圆形/矩形/三角/十字 4 个类别的概率分选出最大置信度类别。",
        targetHint:
          "思路①：先找到得分列表中最大的数值，再定位该最大值在列表中的下标索引（或遍历索引比较得分大小）。",
        blankCode: [
          "# 【挑战 3】完成端到端分类器从得分向量到类别编号的最终判别",
          "def predict_top_class(scores):",
          "    # 填空①：找出得分向量中最大值所在的下标索引",
          "    best_idx = ___",
          "    return best_idx",
          "",
        ].join("\n"),
        solutionCode: [
          "def predict_top_class(scores):",
          "    best_idx = scores.index(max(scores))",
          "    return best_idx",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "assert predict_top_class([0.1, 0.8, 0.05, 0.05]) == 1",
            "assert predict_top_class([0.02, 0.03, 0.91, 0.04]) == 2",
            'print("4分类端到端预测输出校验通过！")',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "compare_regimes",
        label: "打印当前工作台「手工规则 vs 端到端」准确率差值表",
        code: [
          "# 已注入当前工作台实测指标 REGIME_METRICS",
          'print(f"当前数据场景: {REGIME_METRICS[\'regimeLabel\']}")',
          'print(f"启用人工特征数: {REGIME_METRICS[\'featureCount\']} 个")',
          'print(f"传统人工 ML 测试准确率: {REGIME_METRICS[\'handAcc\']:.1f}%")',
          'print(f"端到端 DL   测试准确率: {REGIME_METRICS[\'dlAcc\']:.1f}%")',
          "gap = REGIME_METRICS['dlAcc'] - REGIME_METRICS['handAcc']",
          'print(f"端到端深度学习领先幅度: {gap:+.1f}%")',
          "",
        ].join("\n"),
      },
      {
        id: "shift_fragility",
        label: "实测手工「中心密度特征」在洁净十字平移前后的数值崩塌",
        code: [
          "# 对注入的洁净居中「十字」样本 CLEAN_CROSS 执行平移对照（中心 2×2 初始非零）",
          "def center_ink(g):",
          "    return (g[3][3] + g[3][4] + g[4][3] + g[4][4]) / 4.0",
          "shifted_1 = [[0] * 8] + [[0] + row[:-1] for row in CLEAN_CROSS[:-1]]",
          "shifted_2 = [[0] * 8] * 2 + [[0, 0] + row[:-2] for row in CLEAN_CROSS[:-2]]",
          'print(f"原始居中十字 中心2x2墨水密度 = {center_ink(CLEAN_CROSS):.3f}")',
          'print(f"右下平移 1 格后 中心2x2墨水密度 = {center_ink(shifted_1):.3f}")',
          'print(f"右下平移 2 格后 中心2x2墨水密度 = {center_ink(shifted_2):.3f}")',
          "",
        ].join("\n"),
      },
      {
        id: "edge_detector_scan",
        label: "对 SAMPLE_GRID 自动运行横/竖边缘扫描查看最高响应",
        code: [
          "h_k = [[1, 1, 1], [0, 0, 0], [-1, -1, -1]]",
          "v_k = [[1, 0, -1], [1, 0, -1], [1, 0, -1]]",
          "def max_conv(grid, k):",
          "    best = 0.0",
          "    for r in range(len(grid) - 2):",
          "        for c in range(len(grid[0]) - 2):",
          "            val = sum(grid[r+kr][c+kc]*k[kr][kc] for kr in range(3) for kc in range(3))",
          "            if val > best: best = val",
          "    return best",
          'print("平移前 3x3局部横/竖最强边缘:", max_conv(SAMPLE_GRID, h_k), max_conv(SAMPLE_GRID, v_k))',
          "shifted = [[0] + row[:-1] for row in SAMPLE_GRID]",
          'print("右移1格后 3x3局部横/竖最强边缘:", max_conv(shifted, h_k), max_conv(shifted, v_k), "(局部特征完全保留!)")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const sampleForSandbox = useMemo(
    () => buildShapeDataset(labRegime).test.find((s) => s.label === "cross")?.grid ?? [],
    [labRegime],
  );
  const cleanCrossForSandbox = useMemo(
    () => buildShapeDataset("clean").test.find((s) => s.label === "cross")?.grid ?? [],
    [],
  );

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 特征破防对照",
      value: state.introShiftedTested && state.introDlTested ? "两代对照完成" : "待对比偏移集",
      sub: "见证手工特征骤降与端到端网络逆袭",
      highlight: state.introShiftedTested && state.introDlTested,
      jumpLabel: !state.introShiftedTested || !state.introDlTested ? "去对照 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 范式破局双关",
      value: `${state.cleanChallengeWon ? "精简特征✓" : "精简特征○"} · ${state.shiftBreakthroughWon ? "平移反超✓" : "反超○"}`,
      sub: "标准集 ≤3 特征达标 + 噪声集端到端反超",
      highlight: state.cleanChallengeWon && state.shiftBreakthroughWon,
      jumpLabel: !state.cleanChallengeWon || !state.shiftBreakthroughWon ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 场景实测台账",
      value: state.labLogs.length > 0 ? `${state.labLogs[0].dlAcc.toFixed(1)}%` : "未记对照",
      sub: `已记录 ${state.labLogs.length} 组手工 vs 端到端实验`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去实测 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "手工几何特征 + ReLU 隐层 + 多类预测",
      highlight: state.passedPythonLevels.length >= 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去编程 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const handleGenerateAutoDraft = (): ClassroomReportDraft => {
    const cleanHand = evaluateHandMlModel("clean", enabledFeats);
    const noisyHand = evaluateHandMlModel("noisy", enabledFeats);
    const gapDelta = noisyHand.testAccuracy - cleanHand.testAccuracy;
    const recentLogsText =
      state.labLogs.length > 0
        ? `实验台账已记录 ${state.labLogs.length} 组，最近记录：${state.labLogs
            .slice(0, 2)
            .map(
              (l) =>
                `${l.summary}（ML ${l.handAcc.toFixed(1)}% vs DL ${l.dlAcc.toFixed(1)}%，差值 ${l.dlAcc - l.handAcc >= 0 ? "+" : ""}${(l.dlAcc - l.handAcc).toFixed(1)}%）`,
            )
            .join("；")}`
        : `实验室当前配置（${REGIME_LABELS[labRegime]} · ${labLayers}隐层 · ${labEpochs}轮）：手工 ML ${labHandRes.testAccuracy.toFixed(1)}% vs 端到端 DL ${labDlRes.finalTestAcc.toFixed(1)}%`;

    const sec1Data = [
      `步骤①偏移对照${state.introShiftedTested ? "已完成" : "未完成"}`,
      `当前启用 ${enabledFeats.length} 项手工特征：标准居中集 ${cleanHand.testAccuracy.toFixed(1)}%（${cleanHand.correctCount}/16）→ 平移加噪集 ${noisyHand.testAccuracy.toFixed(1)}%（${noisyHand.correctCount}/16），变化 ${gapDelta >= 0 ? "+" : ""}${gapDelta.toFixed(1)}%`,
      state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
    ]
      .filter(Boolean)
      .join("；");

    const sec2Data = [
      `关卡 1（≤3 手工特征标准集 ≥85%）${state.cleanChallengeWon ? "已通过" : "未通过"}`,
      `关卡 2（平移加噪集端到端反超 ≥20%）${state.shiftBreakthroughWon ? "已通过" : "未通过"}`,
      recentLogsText,
      `Python 关卡已通过 ${state.passedPythonLevels.length}/3 关${state.passedPythonLevels.length > 0 ? `（第 ${state.passedPythonLevels.join("、")} 关）` : ""}`,
    ].join("；");

    const sec3Data = `标准集手工特征 ${cleanHand.testAccuracy.toFixed(1)}%，平移加噪集手工特征 ${noisyHand.testAccuracy.toFixed(1)}% vs 端到端 ${labDlRes.finalTestAcc.toFixed(1)}%，实验台账共 ${state.labLogs.length} 组。`;

    return {
      groupName: state.reportDraft.groupName,
      members: state.reportDraft.members,
      section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section3: `【实测数据】${sec3Data}\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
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
        worksheet={buildAiLessonWorksheet("ml-to-dl", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: ML_TO_DL_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 0 课 · 机器学习 → 深度学习
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 特征工程师破防瞬间）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                标准图能拿高分的人工规则，平移加噪后为什么瞬间失灵？
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                切换 3 种测试图片分布并对比路线 A / B，观察红框误判在何时集中出现。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ws-color-text)]">第 1 步：切换测试图片分布</span>
                    <ConceptTipPopover label="看不懂路线区别？点我" title="人工特征 ML vs 端到端 DL" align="right">
                      <p className="m-0">
                        <strong>路线 A</strong>：人先写「中心亮不亮、左右对不对称」等固定公式，再分类。
                      </p>
                      <p className="m-0">
                        <strong>路线 B</strong>：直接喂 8×8 像素，由局部边缘扫描 + 双隐层自动学权重。
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["clean", "shifted", "noisy"] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setIntroRegime(r);
                          if (r !== "clean") setState((p) => ({ ...p, introShiftedTested: true }));
                        }}
                        className={cn(
                          "rounded-md border px-2 py-2 font-medium",
                          introRegime === r
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {REGIME_LABELS[r]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-[var(--ws-color-text)]">第 2 步：对比两种技术路线</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIntroMode("hand")}
                      className={cn(
                        "rounded-lg border p-3 text-left",
                        introMode === "hand"
                          ? "border-amber-500 bg-amber-50/70 text-amber-800"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      <div className="font-semibold">路线 A · 人工特征 ML</div>
                      <div className="mt-1 font-mono text-2xl font-bold">{introHandRes.testAccuracy.toFixed(1)}%</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIntroMode("dl");
                        setState((p) => ({ ...p, introDlTested: true }));
                      }}
                      className={cn(
                        "rounded-lg border p-3 text-left",
                        introMode === "dl"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      <div className="font-semibold">路线 B · 端到端深度学习</div>
                      <div className="mt-1 font-mono text-2xl font-bold">{introDlRes.finalTestAcc.toFixed(1)}%</div>
                    </button>
                  </div>
                </div>

                <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 leading-relaxed text-[var(--ws-color-text-secondary)]">
                  {introMode === "hand"
                    ? introRegime === "clean"
                      ? `标准图命中 ${introHandRes.correctCount}/16。试着点「整体平移 1 格」或「平移 + 雪花噪点」，看红框误判是否暴增。`
                      : `仅命中 ${introHandRes.correctCount}/16！对照右图红框：图形偏离中心后，固定坐标规则为何大批失灵？`
                    : `端到端命中 ${introDlRes.correctCount}/16！局部边缘扫描 + 隐层自动加权扛住了偏移与噪点。`}
                </div>

                <Button type="button" onClick={() => goStep("explore")} className="h-10 w-full gap-1.5 text-xs font-semibold">
                  <span>带着疑问进入 ② 小组探究</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    测试集真图 vs 判别结果（{introMode === "hand" ? "人工特征 ML" : "端到端深度学习"}）
                  </span>
                  <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                    命中 {introMode === "hand" ? introHandRes.correctCount : introDlRes.correctCount} / 16
                  </span>
                </div>
                <ShapeSampleGridSvg items={introMode === "hand" ? introHandRes.predictions : introDlRes.predictions} />
              </div>
            </div>
          </div>
        )}

        {/* ================= ② 小组探究 ================= */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  02 · 小组探究（约 8 分钟 · 手工特征诊断台）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  勾选 6 项人工特征，定位平移加噪后最先失效的规则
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
                  <div className="font-semibold text-[var(--ws-color-text)]">选择要检验的数据集分布</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["clean", "shifted", "noisy"] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setExpRegime(r)}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          expRegime === r
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {REGIME_LABELS[r]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ws-color-text)]">启用手工几何特征（已选 {enabledFeats.length} 个）</span>
                    <div className="flex items-center gap-2">
                      <ConceptTipPopover label="诊断技巧" title="怎么找出最先失效的特征？" variant="tip" align="right">
                        <p className="m-0">
                          先切到「整体平移 1 格」，再逐个开关下面 6 项特征，看准确率跳变最大的是哪几项。
                        </p>
                        <p className="m-0 text-[var(--ws-color-text-secondary)]">
                          凡是死盯固定坐标（如正中心 2×2 或中轴镜像）的特征，平移 1 格就会立刻失效。
                        </p>
                      </ConceptTipPopover>
                      <span className="font-mono text-base font-bold text-[var(--ws-color-primary)]">
                        {exploreHandRes.testAccuracy.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {HAND_FEATURE_LIST.map((feat) => {
                      const active = enabledFeats.includes(feat.id);
                      return (
                        <button
                          key={feat.id}
                          type="button"
                          onClick={() =>
                            setEnabledFeats((prev) =>
                              active
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== feat.id)
                                  : prev
                                : [...prev, feat.id],
                            )
                          }
                          className={cn(
                            "w-full rounded-lg border p-2.5 text-left transition-colors",
                            active
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1 font-semibold text-[var(--ws-color-text)]">
                            <span>{feat.label}</span>
                            <span className="font-mono text-[var(--ws-color-text-tertiary)]">{feat.formulaHint}</span>
                          </div>
                          <div className="mt-0.5 text-[var(--ws-color-text-tertiary)]">{feat.weaknessHint}</div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5">
                    <div className="mb-1.5 font-semibold text-[var(--ws-color-text-secondary)]">
                      已启用手工特征的数学定义
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                      {enabledFeats.map((fid) => (
                        <span key={fid} className="inline-flex items-center gap-1 text-[var(--ws-color-text)]">
                          <MathFormula tex={HAND_FEATURE_TEX[fid]} />
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="font-semibold text-[var(--ws-color-text)]">小组猜想笔记</div>
                  <textarea
                    rows={2}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记录仅开一个「总像素占比」或开启平移后出现了哪些误判..."
                    className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    测试集 16 张图形逐一诊断（红框标出被人工特征误判的样本）
                  </span>
                  <span className="font-mono font-bold">
                    {exploreHandRes.correctCount} / {exploreHandRes.totalCount} 正确
                  </span>
                </div>
                <ShapeSampleGridSvg items={exploreHandRes.predictions} maxShow={16} />
              </div>
            </div>
          </div>
        )}

        {/* ================= ③ 理论讲解 ================= */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  03 · 理论讲解（约 8 分钟 · 表示学习范式跃迁）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  从「人类手工写特征」到「网络端到端自己学特征」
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-block rounded-full bg-[var(--ws-color-primary-soft)] px-3 py-1 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    {THEORY_SLIDES[slideIdx].badge}
                  </span>
                  <ConceptTipPopover
                    label="术语速查"
                    title={THEORY_SLIDES[slideIdx].tipTitle}
                    align="right"
                  >
                    <p className="m-0">{THEORY_SLIDES[slideIdx].tipBody}</p>
                  </ConceptTipPopover>
                </div>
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
                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setTheoryMode("ml")}
                    className={cn(
                      "rounded border py-2 font-semibold",
                      theoryMode === "ml"
                        ? "border-blue-500 bg-blue-50 text-blue-700"
                        : "border-[var(--ws-color-border-secondary)]",
                    )}
                  >
                    聚焦传统机器学习路线
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheoryMode("dl")}
                    className={cn(
                      "rounded border py-2 font-semibold",
                      theoryMode === "dl"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)]",
                    )}
                  >
                    聚焦端到端深度学习路线
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <ParadigmPipelineSvg
                  focusMode={theoryMode}
                  onSelectMode={setTheoryMode}
                  learnedMaps={theoryMode === "dl" ? labDlRes.learnedLayerSummary : []}
                />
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
                  <span>进入 ④ 试验探究与 Python 编码</span>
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
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  04 · 试验探究（约 12 分钟 · 精简特征 + 平移反超 + Python）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  双关实测人工特征与端到端上限，再手写核心 Python 函数
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("report")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>汇总成果进 ⑤ 小组汇报</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { id: "game" as const, icon: Gamepad2, title: "A. 精简特征 & 平移反超双关", sub: "特征工程挑战 vs 端到端逆袭" },
                { id: "lab" as const, icon: FlaskConical, title: "B. ML vs DL 场景对比实验室", sub: "训练曲线 + 实测台账记录" },
                { id: "python" as const, icon: Code2, title: "C. 真 Python 代码接管", sub: "3 关特征/隐层/分类 + 浏览器实测" },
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setChallengeTab("clean")}
                      className={cn(
                        "rounded-lg border px-4 py-2 text-xs font-semibold",
                        challengeTab === "clean"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      关卡 1：用 ≤3 个手工特征拿下标准集（≥85%） {state.cleanChallengeWon ? "✓" : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => setChallengeTab("shift")}
                      className={cn(
                        "rounded-lg border px-4 py-2 text-xs font-semibold",
                        challengeTab === "shift"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      关卡 2：平移加噪集用端到端反超手工特征 ≥20% {state.shiftBreakthroughWon ? "✓" : ""}
                    </button>
                  </div>
                  <ConceptTipPopover label="闯关提示" title="两关的实验控制思路" variant="tip" align="right">
                    <p className="m-0">
                      <strong>关卡 1</strong>：挑区分度互补的特征（如中心密度 + 上下差 + 边角比），删掉冗余项。
                    </p>
                    <p className="m-0">
                      <strong>关卡 2</strong>：先增加隐藏层提升表达容量，再提高 Epochs 让曲线充分收敛，达成{" "}
                      <MathFormula tex={String.raw`\Delta\text{Acc} \ge 20\%`} />。
                    </p>
                  </ConceptTipPopover>
                </div>

                {challengeTab === "clean" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-3 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：仅用不超过 3 个手工特征，让标准集测试准确率 ≥ 85%
                      </h3>
                      <div className="space-y-1.5">
                        {HAND_FEATURE_LIST.map((f) => {
                          const on = c1Feats.includes(f.id);
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() =>
                                setC1Feats((prev) =>
                                  on ? prev.filter((x) => x !== f.id) : [...prev, f.id],
                                )
                              }
                              className={cn(
                                "flex w-full items-center justify-between rounded border px-3 py-2 text-left",
                                on
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)]",
                              )}
                            >
                              <span>{f.label}</span>
                              <span className="font-mono">{on ? "已选" : "未选"}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div
                        className={cn(
                          "rounded-md p-3 font-medium",
                          c1CurrentPass
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                        )}
                      >
                        已选 {c1Feats.length} 个特征 · 当前标准集准确率 {c1Res.testAccuracy.toFixed(1)}%
                        {c1CurrentPass
                          ? " · 当前配置达标通关！精简手工规则确实擅长洁净标准集。"
                          : c1Feats.length === 0
                            ? " · 请至少勾选 1 项人工特征再观察判别结果。"
                            : c1Feats.length > 3
                              ? ` · 当前已超过 3 个特征上限（已选 ${c1Feats.length} 个），对照右图看看哪项特征与其余特征作用重复可以删去？`
                              : ` · 当前仅命中 ${c1Res.correctCount}/16（未达 85%）。看右图红框是哪两类图形混淆了，哪项几何特征最能拉开它们的差异？`}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      <ShapeSampleGridSvg items={c1Res.predictions} />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：手写规则在平移+噪点集上只有 {c2HandShifted.testAccuracy.toFixed(1)}%，调好深度结构与训练轮数使其反超 ≥20%！
                      </h3>
                      <div className="grid grid-cols-2 gap-2">
                        {([1, 2] as const).map((ly) => (
                          <button
                            key={ly}
                            type="button"
                            onClick={() => setC2Layers(ly)}
                            className={cn(
                              "rounded border py-2 font-medium",
                              c2Layers === ly
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            {ly === 1 ? "1 隐藏层 (18→6→4)" : "2 隐藏层 (18→12→8→4)"}
                          </button>
                        ))}
                      </div>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>训练迭代轮数 Epochs</span>
                          <span className="font-mono font-bold">{c2Epochs} 轮</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={90}
                          step={5}
                          value={c2Epochs}
                          onChange={(e) => setC2Epochs(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <div
                        className={cn(
                          "rounded-md p-3 font-medium",
                          c2CurrentPass
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                        )}
                      >
                        端到端测试准确率：{c2DlShifted.finalTestAcc.toFixed(1)}%（领先手工基线{" "}
                        {(c2DlShifted.finalTestAcc - c2HandShifted.testAccuracy).toFixed(1)}%）
                        {c2CurrentPass ? (
                          <div className="mt-1 inline-flex items-center gap-1 font-bold">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>通关！固定局部卷积基元 + 端到端自动加权分类层完胜平移噪声集！</span>
                          </div>
                        ) : (
                          <div className="mt-1">
                            尚未领先手工基线 ≥20%（当前 {c2Layers} 隐藏层 · {c2Epochs} 轮，领先{" "}
                            {(c2DlShifted.finalTestAcc - c2HandShifted.testAccuracy).toFixed(1)}%）。观察右图曲线：曲线仍在爬升，还是浅层容量已经触顶？试着控制变量调整隐层数或轮数验证。
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      <MlVsDlCurveSvg
                        handAcc={c2HandShifted.testAccuracy}
                        dlHistory={c2DlShifted.history}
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
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ws-color-text)]">选择数据与深度网络超参</span>
                      <ConceptTipPopover label="看不懂隐层与轮数？" title="超参含义速查" align="right">
                        <p className="m-0">
                          <strong>18→12→8→4</strong> 表示输入 18 路局部边缘响应，经过 2 层隐藏表示，最后输出 4 个类别得分。
                        </p>
                        <p className="m-0">
                          <strong>Epochs（训练轮数）</strong> 越大，网络反复校正权重的次数越多；可观察右图实线何时趋平。
                        </p>
                      </ConceptTipPopover>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["clean", "shifted", "noisy"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setLabRegime(r)}
                          className={cn(
                            "rounded border py-1.5 font-medium",
                            labRegime === r
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {REGIME_LABELS[r]}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([1, 2] as const).map((ly) => (
                        <button
                          key={ly}
                          type="button"
                          onClick={() => setLabLayers(ly)}
                          className={cn(
                            "rounded border py-1.5 font-medium",
                            labLayers === ly
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {ly === 1 ? "1 隐藏层 (18→6→4)" : "2 隐藏层 (18→12→8→4)"}
                        </button>
                      ))}
                    </div>
                    <label className="block space-y-1">
                      <div className="flex justify-between">
                        <span>训练轮数 Epochs</span>
                        <span className="font-mono font-bold">{labEpochs}</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={5}
                        value={labEpochs}
                        onChange={(e) => setLabEpochs(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>
                    <Button type="button" size="sm" onClick={handleSaveLabLog} className="h-9 w-full gap-1.5 text-xs font-semibold">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>保存本组对照结果到实验台账</span>
                    </Button>

                    {state.labLogs.length > 0 && (
                      <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          实验台账（{state.labLogs.length}）
                        </div>
                        <div className="max-h-32 space-y-1 overflow-y-auto">
                          {state.labLogs.map((l) => (
                            <div
                              key={l.id}
                              className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1"
                            >
                              <span className="truncate text-[var(--ws-color-text-secondary)]">{l.summary}</span>
                              <span className="flex shrink-0 items-center gap-1.5 font-mono font-bold text-[var(--ws-color-primary)]">
                                ML {l.handAcc.toFixed(0)}% / DL {l.dlAcc.toFixed(0)}%
                                <button
                                  type="button"
                                  onClick={() =>
                                    setState((prev) => ({
                                      ...prev,
                                      labLogs: prev.labLogs.filter((x) => x.id !== l.id),
                                    }))
                                  }
                                  className="text-[var(--ws-color-text-tertiary)] hover:text-red-600"
                                  aria-label="删除此条台账"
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

                  <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">
                        端到端领先幅度{" "}
                        <MathFormula tex={String.raw`\Delta\text{Acc} = \text{Acc}_{\text{DL}} - \text{Acc}_{\text{ML}}`} />
                      </span>
                      <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                        {labDlRes.finalTestAcc - labHandRes.testAccuracy >= 0 ? "+" : ""}
                        {(labDlRes.finalTestAcc - labHandRes.testAccuracy).toFixed(1)}%
                      </span>
                    </div>
                    <MlVsDlCurveSvg
                      handAcc={labHandRes.testAccuracy}
                      dlHistory={labDlRes.history}
                    />
                    <ShapeSampleGridSvg items={labDlRes.predictions} />
                  </div>
                </div>

                <MlToDlPerturbBenchCard />

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="ML vs DL 控制变量对照（任选两组实验看 Δ 差值）"
                  emptyHint="切换 1 项数据分布、隐层数或训练轮数并再保存 1 组实验，即可直接查看两组实验的 Δ 指标差值。"
                />
              </div>
            )}

            {expTab === "python" && (
              <PythonArenaShell
                key={resetKey}
                helperName="dl_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo={
                  <span>
                    已自动注入：当前场景 <strong>{REGIME_LABELS[labRegime]}</strong> 的十字测试网格{" "}
                    <code>SAMPLE_GRID</code>、洁净对照网格 <code>CLEAN_CROSS</code> 与对照指标{" "}
                    <code>REGIME_METRICS</code>
                  </span>
                }
                buildSandboxScript={(code) =>
                  [
                    "import json",
                    `SAMPLE_GRID = json.loads(${JSON.stringify(JSON.stringify(sampleForSandbox))})`,
                    `CLEAN_CROSS = json.loads(${JSON.stringify(JSON.stringify(cleanCrossForSandbox))})`,
                    `REGIME_METRICS = json.loads(${JSON.stringify(JSON.stringify({
                      regimeLabel: REGIME_LABELS[labRegime],
                      featureCount: enabledFeats.length,
                      handAcc: labHandRes.testAccuracy,
                      dlAcc: labDlRes.finalTestAcc,
                    }))})`,
                    code,
                  ].join("\n")
                }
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
            courseBadge="人工智能基础 · 深度学习与大模型 · 第 0 课"
            lessonTitle="特征要人找，还是让机器自己找？（机器学习 → 深度学习）"
            cards={reportCards}
            sectionLabels={[
              "1. 范式痛点：手工特征在平移或噪点干扰下为什么会崩溃？",
              "2. 自动表示学习：端到端网络如何反超手工规则？",
              "3. 工程选型尺：表格任务与高维感知任务该如何选型？",
            ]}
            sectionPlaceholders={[
              "结合测试集中被标红误判的图形说明固定坐标特征的局限...",
              "写下关卡中手工上限与端到端深度网络的真实对比分...",
              "说说面对不同规模、不同数据结构时该如何选择传统 ML 或 DL...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={handleGenerateAutoDraft}
            quizQuestions={ML_TO_DL_QUIZ_QUESTIONS}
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
          <span>第 0 课 · 所有样本分布对照与浏览器 Python 实验均在本地即时运行</span>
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
