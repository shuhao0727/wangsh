import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  FlaskConical,
  Gamepad2,
  MoveRight,
  RotateCcw,
  Sparkles,
  Swords,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../../classroom/ClassroomGuidance";
import { LabLogCompareStrip, type LabCompareItem } from "../../../../classroom/LabLogCompareStrip";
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
  CnnPipelineFlowSvg,
  ConvSlidingDemoSvg,
  DigitDrawPad,
  FeatureChannelStripSvg,
  KernelCellInput,
} from "./CnnCanvas";
import {
  classifyDigitFlatBaseline,
  classifyDigitWithCnn,
  CNN_DIGIT_TEMPLATES,
  CNN_QUIZ_QUESTIONS,
  CNN_SAMPLE_IMAGES,
  compareMlpVsCnnParams,
  evaluateHorizontalKernelChallenge,
  PRESET_KERNELS,
  shiftImage2d,
  type CnnLabLog,
  type KernelPresetId,
  type SamplePatternId,
} from "./cnnEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface CnnLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ai_cnn_classroom_v1";

const CORE_QUESTION =
  "不把图像拉平，只用一块小小的 3×3 卷积核滑窗扫描，电脑怎样从像素点逐层认出边缘和手写数字？只改 3 个像素为什么就能骗过 CNN？";

interface CnnLabRecord extends CnnLabLog {
  flatConf?: number;
  inkCount?: number;
}

interface PersistedCnnState {
  introPkDone: boolean;
  introPkScore: number;
  exploreNote: string;
  kernelChallengeWon: boolean;
  advAttackWon: boolean;
  labLogs: CnnLabRecord[];
  bestLabConf?: number;
  bestLabSummary?: string;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedCnnState = {
  introPkDone: false,
  introPkScore: 0,
  exploreNote: "",
  kernelChallengeWon: false,
  advAttackWon: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedCnnState {
  const p = readStorageJson<Partial<PersistedCnnState> | null>(STORAGE_KEY, null);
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

const INTRO_ROUNDS: {
  id: string;
  pattern: SamplePatternId;
  answerKernel: KernelPresetId;
  hint: string;
}[] = [
  {
    id: "r1",
    pattern: "house",
    answerKernel: "horizontal",
    hint: "特征图主要在「上亮下暗」的水平边缘亮起（屋檐、窗台与底梁），纯竖直侧墙几乎归零。",
  },
  {
    id: "r2",
    pattern: "cross",
    answerKernel: "vertical",
    hint: "十字路口同时有横街和竖街，特征图却只沿竖直边界亮起（左 +1 右 -1 配 ReLU 专抓「左亮右暗」竖边），横街归零。",
  },
  {
    id: "r3",
    pattern: "stairs",
    answerKernel: "outline",
    hint: "只有台阶拐角和边线亮起，大片纯色块在中心与四周相减后归零。",
  },
];

const THEORY_SLIDES = [
  {
    id: "share",
    badge: "01 · 权值共享省参数",
    title: "为什么电脑看 1000×1000 照片不能直接用全连接硬连，而要靠 3×3 小窗滑动？",
    desc: "全连接给每个像素单独配权重会参数爆炸；卷积让同一组 3×3 权重滑遍全图，复用同一类边缘规律。",
    keyTakeaway: "局部感受野 + 权值共享：同一组 9 个权重滑遍全图，参数量压缩数十倍。",
    formulaLabel: "卷积输出尺寸与参数量公式",
    formulaTex: String.raw`O = \left\lfloor\frac{W - K + 2P}{S}\right\rfloor + 1,\qquad \text{Params}_{\text{conv}} = C_{\text{out}}(K^2 C_{\text{in}} + 1)`,
    formulaExplain: "输出边长由输入边长 W、核大小 K、补零 P 和步幅 S 共同决定；每个 3×3 核不管图多大都只占 9 个权重 + 1 个偏置。",
    formulaLegend: [
      { tex: "W, K", meaning: "输入图像边长与卷积核边长（本课 W=12, K=3）" },
      { tex: "P, S", meaning: "边界补零 Padding 与滑动步幅 Stride" },
      { tex: String.raw`C_{\text{out}}`, meaning: "卷积核（输出通道）个数" },
    ],
    tipTitle: "什么是「局部感受野」与「权值共享」？",
    tipBody: "每个神经元只看局部 3×3 小块像素叫「局部感受野」；整张图从左上滑到右下共用同一套 9 个权重叫「权值共享」，因此一只猫出现在左上角还是右下角都能被同一个核认出来。",
  },
  {
    id: "relu",
    badge: "02 · 卷积 + ReLU 非线性滤镜",
    title: "卷积核作为局部模式探测器：匹配度越高得分越高，ReLU 将负响应清零",
    desc: "不同卷积核分工探测横边、竖边或斜线；做完 9 项乘加后经 ReLU 清零负响应，只留清晰边缘。",
    keyTakeaway: "叠加多组不同方向的卷积核，即可同步提取多通道边缘特征图。",
    formulaLabel: "二维卷积点积 + ReLU 激活公式",
    formulaTex: String.raw`Y[r,c] = \operatorname{ReLU}\!\left(\sum_{u=0}^{K-1}\sum_{v=0}^{K-1} I[r\cdot S + u,\, c\cdot S + v]\cdot K[u,v]\right)`,
    formulaExplain: "窗口与卷积核对应格子相乘求和，越匹配正分越高；ReLU 把反向边缘的负分直接清零，画面更干净。",
    formulaLegend: [
      { tex: "I", meaning: "输入图像（含补零后的像素网格）" },
      { tex: "K", meaning: "3×3 卷积核权重矩阵" },
      { tex: String.raw`\operatorname{ReLU}(z)=\max(0,z)`, meaning: "保留正响应边缘、抑制负响应" },
    ],
    tipTitle: "为什么需要多通道（多个卷积核）？",
    tipBody: "单个横边核只对横线敏感，看不见竖线；同时并排运行横边、竖边、正斜、反斜 4 个核，就能给同一张图拍出 4 张不同角度的「特征透视图」。",
  },
  {
    id: "pool",
    badge: "03 · 最大池化抗平移",
    title: "手写数字向右挪 1 格，平铺像素直接错位，2×2 最大池化如何扛住小偏移？",
    desc: "2×2 最大池化每块只取最强边缘响应并把边长减半，既降算力，又缓冲像素微移带来的坐标错位。",
    keyTakeaway: "池化保留局部最强特征摘要，使轻量 CNN 在轻微平移后仍比平铺像素模型更稳健。",
    formulaLabel: "2×2 最大池化（MaxPool）公式",
    formulaTex: String.raw`P[r,c] = \max_{0\le u,v<2} Y[2r+u,\, 2c+v],\qquad O_{\text{pool}} = \left\lfloor\frac{O}{2}\right\rfloor`,
    formulaExplain: "把 2×2 区域压成 1 格并取最大值：只要边缘还在这个小格子里，不管偏左还是偏右 1 格，池化输出都保持一致。",
    formulaLegend: [
      { tex: "Y", meaning: "卷积并经 ReLU 激活后的特征图" },
      { tex: String.raw`O_{\text{pool}}`, meaning: "池化后特征图边长（10×10 压缩为 5×5）" },
    ],
    tipTitle: "最大池化为什么比平铺像素更抗平移？",
    tipBody: "平铺像素逐格死对坐标，数字右移 1 格几乎全部错位；而 2×2 MaxPool 只关心「这小块里有没有强边缘」，小幅度移动后最大值往往依然落回同一格。",
  },
  {
    id: "adv",
    badge: "04 · 层层抽象与对抗脆性",
    title: "底层抓线条 → 中层拼拐角部件 → 顶层认数字；但仅改 3 像素仍可能欺骗 AI",
    desc: "多层卷积把局部边缘拼成高级形状；但关键开口或拐角像素被微调时，通道打分仍可能骤变导致误判。",
    keyTakeaway: "视觉模型部署前，除常规准确率外，还须检验平移鲁棒性与对抗样本风险。",
    formulaLabel: "极微像素扰动对抗模型",
    formulaTex: String.raw`x_{\text{adv}} = x + \delta,\qquad \|\delta\|_0 \le 3\;\text{且}\;\arg\max f(x_{\text{adv}}) \ne y`,
    formulaExplain: "在原图上只反转不超过 3 个关键边缘像素，人眼几乎看不出变化，却可能让 CNN 的最高置信度类别翻转。",
    formulaLegend: [
      { tex: String.raw`\delta`, meaning: "施加在原图上的稀疏像素扰动" },
      { tex: String.raw`\|\delta\|_0 \le 3`, meaning: "被改动的像素总格数不超过 3 格" },
      { tex: String.raw`\arg\max f(\cdot)`, meaning: "模型预测得分最高的数字类别" },
    ],
    tipTitle: "对抗样本给现实安全带来什么警示？",
    tipBody: "自动驾驶路标贴上几块特定色块、门禁镜头遭遇局部遮挡，都可能触发类似「3 像素翻盘」的误判，因此高安全场景需结合对抗训练与多传感器冗余校验。",
  },
] as const;

export const CnnLesson: React.FC<CnnLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PersistedCnnState>(() => loadState());

  // Step 1 滤镜盲猜 PK
  const [introIdx, setIntroIdx] = useState(0);
  const [introAnswers, setIntroAnswers] = useState<Record<string, KernelPresetId>>({});
  const [introWinPos, setIntroWinPos] = useState({ r: 3, c: 3 });

  // Step 2 小组探究（12x12 滑动窗口卷积工作台）
  const [sampleId, setSampleId] = useState<SamplePatternId>("house");
  const [kernelPreset, setKernelPreset] = useState<KernelPresetId | null>("horizontal");
  const [kernelMatrix, setKernelMatrix] = useState<number[][]>(() =>
    PRESET_KERNELS[0].kernel.map((row) => [...row]),
  );
  const [stride, setStride] = useState<1 | 2>(1);
  const [padding, setPadding] = useState<0 | 1>(0);
  const [useRelu, setUseRelu] = useState(true);
  const [showPooled, setShowPooled] = useState(false);
  const [winPos, setWinPos] = useState({ r: 3, c: 3 });

  // Step 3 理论页
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryFilters, setTheoryFilters] = useState(4);

  // Step 4 试验探究
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"kernel" | "adv">("kernel");

  // 关卡 1：手造横边检测核
  const [customKernel, setCustomKernel] = useState<number[][]>([
    [0, 0, 0],
    [0, 1, 0],
    [0, 0, 0],
  ]);

  // 关卡 2：3 像素对抗攻击
  const [advDigit, setAdvDigit] = useState<number>(3);
  const [advGrid, setAdvGrid] = useState<number[][]>(() =>
    CNN_DIGIT_TEMPLATES[3].map((row) => [...row]),
  );

  // 舞台 B：12×12 手写数字实时 CNN 实验室
  const [labDigitRef, setLabDigitRef] = useState<number | null>(8);
  const [labGrid, setLabGrid] = useState<number[][]>(() =>
    CNN_DIGIT_TEMPLATES[8].map((row) => [...row]),
  );
  const [resetKey, setResetKey] = useState(0);

  const handleResetLesson = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(DEFAULT_STATE);
    setIntroIdx(0);
    setIntroAnswers({});
    setIntroWinPos({ r: 3, c: 3 });
    setSampleId("house");
    setKernelPreset("horizontal");
    setKernelMatrix(PRESET_KERNELS[0].kernel.map((row) => [...row]));
    setStride(1);
    setPadding(0);
    setUseRelu(true);
    setShowPooled(false);
    setWinPos({ r: 3, c: 3 });
    setSlideIdx(0);
    setTheoryFilters(4);
    setExpTab("game");
    setChallengeTab("kernel");
    setCustomKernel([
      [0, 0, 0],
      [0, 1, 0],
      [0, 0, 0],
    ]);
    setAdvDigit(3);
    setAdvGrid(CNN_DIGIT_TEMPLATES[3].map((row) => [...row]));
    setLabDigitRef(8);
    setLabGrid(CNN_DIGIT_TEMPLATES[8].map((row) => [...row]));
    setResetKey((k) => k + 1);
    showMessage.info("已清空第 3 课本地记录与实验状态");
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

  // Step 1 逻辑
  const curIntroRound = INTRO_ROUNDS[introIdx] ?? INTRO_ROUNDS[0];
  const curIntroKernel =
    PRESET_KERNELS.find((k) => k.id === curIntroRound.answerKernel) ?? PRESET_KERNELS[0];
  const introRoundChosen = introAnswers[curIntroRound.id];

  const handleChooseIntroKernel = (choice: KernelPresetId) => {
    const next = { ...introAnswers, [curIntroRound.id]: choice };
    setIntroAnswers(next);
    const score = INTRO_ROUNDS.filter((r) => next[r.id] === r.answerKernel).length;
    const allDone = Object.keys(next).length >= INTRO_ROUNDS.length;
    setState((prev) => ({
      ...prev,
      introPkDone: allDone ? true : prev.introPkDone,
      introPkScore: allDone ? Math.max(prev.introPkScore, score) : score,
    }));
  };

  // Step 4 关卡 1 & 2 实时评估
  const kernelChallengeEval = useMemo(
    () => evaluateHorizontalKernelChallenge(customKernel),
    [customKernel],
  );
  useEffect(() => {
    if (kernelChallengeEval.passed) {
      setState((prev) => (prev.kernelChallengeWon ? prev : { ...prev, kernelChallengeWon: true }));
    }
  }, [kernelChallengeEval.passed]);

  const advBasePred = useMemo(
    () => classifyDigitWithCnn(CNN_DIGIT_TEMPLATES[advDigit]),
    [advDigit],
  );
  const advCurPred = useMemo(() => classifyDigitWithCnn(advGrid), [advGrid]);
  const advChangedKeys = useMemo(() => {
    const keys: string[] = [];
    const base = CNN_DIGIT_TEMPLATES[advDigit];
    for (let r = 0; r < base.length; r += 1) {
      for (let c = 0; c < base[r].length; c += 1) {
        if (base[r][c] !== advGrid[r][c]) keys.push(`${r}-${c}`);
      }
    }
    return keys;
  }, [advDigit, advGrid]);

  const advConfDrop = advBasePred.confidence - advCurPred.probs[advDigit];
  const advSucceeded =
    advChangedKeys.length > 0 &&
    advChangedKeys.length <= 3 &&
    (advCurPred.predictedDigit !== advDigit || advConfDrop >= 0.12);

  useEffect(() => {
    if (advSucceeded) {
      setState((prev) => (prev.advAttackWon ? prev : { ...prev, advAttackWon: true }));
    }
  }, [advSucceeded]);

  // 舞台 B 实时双模型对比
  const labIsBlank = useMemo(
    () => labGrid.every((row) => row.every((v) => v <= 0.05)),
    [labGrid],
  );
  const labCnnPred = useMemo(() => classifyDigitWithCnn(labGrid), [labGrid]);
  const labFlatPred = useMemo(() => classifyDigitFlatBaseline(labGrid), [labGrid]);

  const handleSaveLabLog = () => {
    if (labIsBlank) {
      showMessage.warning("画布为空，请先涂画数字或载入 0–9 模板再保存台账");
      return;
    }
    const refText = labDigitRef !== null ? `目标数字 ${labDigitRef}` : "自由手写";
    const inkCount = labGrid.reduce(
      (acc, row) => acc + row.filter((v) => v > 0.5).length,
      0,
    );
    const entry: CnnLabRecord = {
      id: `CNN-LOG-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary: `${refText} · CNN→${labCnnPred.predictedDigit} vs 平铺→${labFlatPred.predictedDigit}`,
      cnnPred: labCnnPred.predictedDigit,
      cnnConf: Math.round(labCnnPred.confidence * 100),
      flatPred: labFlatPred.predictedDigit,
      flatConf: Math.round(labFlatPred.confidence * 100),
      inkCount,
    };
    setState((prev) => {
      const nextLogs = [entry, ...prev.labLogs].slice(0, 12);
      const isNewBest = entry.cnnConf >= (prev.bestLabConf ?? 0);
      return {
        ...prev,
        labLogs: nextLogs,
        bestLabConf: isNewBest ? entry.cnnConf : prev.bestLabConf,
        bestLabSummary: isNewBest ? entry.summary : prev.bestLabSummary,
      };
    });
    showMessage.success(`已保存识别对照：轻量 CNN 判为 ${labCnnPred.predictedDigit} (${entry.cnnConf}%)`);
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => {
        const flatConf = l.flatConf ?? 0;
        return {
          id: l.id,
          label: l.summary,
          metrics: [
            { label: "CNN 置信度", value: l.cnnConf, unit: "%", decimals: 0, higherBetter: true },
            { label: "平铺置信度", value: flatConf, unit: "%", decimals: 0, higherBetter: true },
            { label: "CNN 领先差", value: l.cnnConf - flatConf, unit: "%", decimals: 0, higherBetter: true },
            { label: "笔画像素", value: l.inkCount ?? 0, unit: "格", decimals: 0 },
          ],
        };
      }),
    [state.labLogs],
  );

  // Python 3 关 + 自由试验场
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "手写 3×3 卷积单窗点积 conv_patch",
        goal: "补全 3×3 窗口累加公式，计算给定图像块与卷积核的点积总和。",
        targetHint: "思路启发：窗口左上角位于 (top_r, left_c)，偏移量是 (kr, kc)。先算出图像中对应像素的行列坐标，再与卷积核同位置权重相乘后累加。",
        blankCode: [
          "# 【挑战 1】实现 3×3 卷积窗口在指定左上角位置 (top_r, left_c) 的乘加求和",
          "def conv_patch(img, kernel, top_r, left_c):",
          "    total = 0.0",
          "    for kr in range(3):",
          "        for kc in range(3):",
          "            # 填空①：累加对应图像格与卷积核权重乘积",
          "            total += ___",
          "    return total",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 1 · 参考答案】3×3 卷积单窗点积",
          "def conv_patch(img, kernel, top_r, left_c):",
          "    total = 0.0",
          "    for kr in range(3):",
          "        for kc in range(3):",
          "            total += img[top_r + kr][left_c + kc] * kernel[kr][kc]",
          "    return total",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "img = [[1,1,1,1],[1,1,1,1],[0,0,0,0],[0,0,0,0]]",
            "hk = [[1,1,1],[0,0,0],[-1,-1,-1]]",
            "v0 = conv_patch(img, hk, 0, 0)",
            "v1 = conv_patch(img, hk, 1, 0)",
            'print(f"横边窗 (0,0)={v0}, 横边窗 (1,0)={v1}")',
            "if abs(v0 - 3.0) < 1e-6 and abs(v1 - 3.0) < 1e-6:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "手写 2×2 最大池化 max_pool2d",
        goal: "把 4×4 特征图按 2×2 步长下采样，每块只保留最大显著响应值。",
        targetHint: "思路启发：以 (r, c) 为左上角的 2×2 子块共有 4 个相邻坐标（行取 r 或 r+1，列取 c 或 c+1），用内置 max 取出其中的最大值。",
        blankCode: [
          "# 【挑战 2】实现 2×2 最大池化，压缩维度同时保留最强局部边缘信号",
          "def max_pool2d(fmap):",
          "    rows, cols = len(fmap), len(fmap[0])",
          "    pooled = []",
          "    for r in range(0, rows - 1, 2):",
          "        row_vals = []",
          "        for c in range(0, cols - 1, 2):",
          "            # 填空①：取出 2×2 区域四个值中的最大值",
          "            m = ___",
          "            row_vals.append(m)",
          "        pooled.append(row_vals)",
          "    return pooled",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 2 · 参考答案】2×2 最大池化",
          "def max_pool2d(fmap):",
          "    rows, cols = len(fmap), len(fmap[0])",
          "    pooled = []",
          "    for r in range(0, rows - 1, 2):",
          "        row_vals = []",
          "        for c in range(0, cols - 1, 2):",
          "            m = max(fmap[r][c], fmap[r][c+1], fmap[r+1][c], fmap[r+1][c+1])",
          "            row_vals.append(m)",
          "        pooled.append(row_vals)",
          "    return pooled",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "fm = [[0, 1.5, 0.2, 0.4], [2.4, 0.8, 0.1, 1.1], [0.5, 0.2, 3.0, 0.7], [0.9, 1.2, 1.0, 2.2]]",
            "out = max_pool2d(fm)",
            'print("2×2 池化结果:", out)',
            "if out == [[2.4, 1.1], [1.2, 3.0]]:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "用横竖边卷积特征区分数字 1 与 0",
        goal: "根据横边卷积能量 horiz_energy 与竖边卷积能量 vert_energy 的比例区分极简手写数字 1 与 0。",
        targetHint: "思路启发：用条件表达式比较横边与竖边能量之比——数字 1 的横边能量远低于竖边（低于约 45%），横竖边能量接近时则是闭合的数字 0。",
        blankCode: [
          "# 【挑战 3】数字 1 几乎全是竖线，数字 0 上下封口横竖边都强；利用卷积能量比分类",
          "def classify_one_vs_zero(horiz_energy, vert_energy):",
          "    # 填空①：当横边能量明显低于竖边能量（如低于 45%）时返回 1，否则返回 0",
          "    return ___",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 3 · 参考答案】用横竖特征区分数字 1 与 0",
          "def classify_one_vs_zero(horiz_energy, vert_energy):",
          "    return 1 if horiz_energy < vert_energy * 0.45 else 0",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "digit0 = [",
            "    [0,1,1,1,1,0],",
            "    [1,0,0,0,0,1],",
            "    [1,0,0,0,0,1],",
            "    [1,0,0,0,0,1],",
            "    [1,0,0,0,0,1],",
            "    [0,1,1,1,1,0],",
            "]",
            "digit1 = [",
            "    [0,0,1,0,0,0],",
            "    [0,0,1,0,0,0],",
            "    [0,0,1,0,0,0],",
            "    [0,0,1,0,0,0],",
            "    [0,0,1,0,0,0],",
            "    [0,0,1,0,0,0],",
            "]",
            "hk = [[1,1,1],[0,0,0],[-1,-1,-1]]",
            "vk = [[1,0,-1],[1,0,-1],[1,0,-1]]",
            "def energy(img, k):",
            "    s = 0.0",
            "    for r in range(len(img)-2):",
            "        for c in range(len(img[0])-2):",
            "            v = sum(img[r+kr][c+kc]*k[kr][kc] for kr in range(3) for kc in range(3))",
            "            if v > 0: s += v",
            "    return s",
            "p0 = classify_one_vs_zero(energy(digit0, hk), energy(digit0, vk))",
            "p1 = classify_one_vs_zero(energy(digit1, hk), energy(digit1, vk))",
            'print(f"数字0 横/竖能量=({energy(digit0,hk):.1f}, {energy(digit0,vk):.1f}) -> 预测={p0}")',
            'print(f"数字1 横/竖能量=({energy(digit1,hk):.1f}, {energy(digit1,vk):.1f}) -> 预测={p1}")',
            "if p0 == 0 and p1 == 1:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "conv_scan",
        label: "对当前画布执行 ACTIVE_KERNEL 扫描并定位最强响应点",
        code: [
          "# 已注入步骤②工作台的 12×12 图矩阵 CANVAS_12X12 与卷积核 ACTIVE_KERNEL",
          "best_val, best_pos = -999.0, (0, 0)",
          "pos_sum = 0.0",
          "for r in range(len(CANVAS_12X12) - 2):",
          "    for c in range(len(CANVAS_12X12[0]) - 2):",
          "        v = sum(CANVAS_12X12[r+kr][c+kc] * ACTIVE_KERNEL[kr][kc] for kr in range(3) for kc in range(3))",
          "        if v > 0: pos_sum += v",
          "        if v > best_val: best_val, best_pos = v, (r, c)",
          'print(f"正响应总能量 = {pos_sum:.2f}")',
          'print(f"最强卷积激活窗口位置 = {best_pos}, 响应分 = {best_val:.2f}")',
          "",
        ].join("\n"),
      },
      {
        id: "compare_kernels",
        label: "用 3 套经典卷积核同时体检当前手写图",
        code: [
          "kernels = {",
          "    '横边核': [[1,1,1],[0,0,0],[-1,-1,-1]],",
          "    '竖边核': [[1,0,-1],[1,0,-1],[1,0,-1]],",
          "    '轮廓核': [[-1,-1,-1],[-1,8,-1],[-1,-1,-1]],",
          "}",
          "for name, k in kernels.items():",
          "    relu_sum = 0.0",
          "    for r in range(len(CANVAS_12X12) - 2):",
          "        for c in range(len(CANVAS_12X12[0]) - 2):",
          "            v = sum(CANVAS_12X12[r+kr][c+kc] * k[kr][kc] for kr in range(3) for kc in range(3))",
          "            if v > 0: relu_sum += v",
          '    print(f"{name:6s} -> ReLU 正特征总能量: {relu_sum:6.2f}")',
          "",
        ].join("\n"),
      },
      {
        id: "param_bill",
        label: "计算 28×28 与 224×224 真照片上 MLP vs CNN 参数量差距",
        code: [
          "for side in (12, 28, 224):",
          "    mlp_params = side * side * 128 + 128",
          "    cnn_params = 16 * (3 * 3 + 1)",
          '    print(f"{side:3d}×{side:3d} 图像 | 全连接第一层={mlp_params:>9,d} 参数 | 16核3×3卷积={cnn_params:>4d} 参数 (压缩 {mlp_params/cnn_params:.0f} 倍)")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 神秘滤镜盲猜 PK",
      value: state.introPkDone ? `答对 ${state.introPkScore} / 3 轮` : "未打热身赛",
      sub: "看特征图高亮反推卷积核方向",
      highlight: state.introPkDone,
      jumpLabel: !state.introPkDone ? "去猜滤镜 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 滤镜 & 对抗双关",
      value: `${state.kernelChallengeWon ? "造核✓" : "造核○"} · ${state.advAttackWon ? "3像素破防✓" : "破防○"}`,
      sub: "自造横边检测核 + 3 像素扰动攻击",
      highlight: state.kernelChallengeWon && state.advAttackWon,
      jumpLabel: !state.kernelChallengeWon || !state.advAttackWon ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 手写识别实测",
      value:
        state.bestLabConf !== undefined
          ? `CNN ${state.bestLabConf}%`
          : labIsBlank
            ? "画布为空"
            : `当前 CNN→${labCnnPred.predictedDigit} (${Math.round(labCnnPred.confidence * 100)}%)`,
      sub: state.bestLabSummary || `已保存 ${state.labLogs.length} 条平铺 vs CNN 对比`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去写数字 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "手写 3×3 卷积、2×2 池化与数字判别",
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
        worksheet={buildAiLessonWorksheet("cnn-vision", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: CNN_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 3 课 · 卷积神经网络 CNN
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 神秘滤镜侦探赛）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                左边是原图，右边是 AI「看一眼」后提取的特征图——猜出背后用了哪种 3×3 滤镜？
              </h2>
            </header>

            <div className="flex flex-wrap gap-2">
              {INTRO_ROUNDS.map((r, i) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setIntroIdx(i)}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium",
                    introIdx === i
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                  )}
                >
                  第 {i + 1} 关 · {CNN_SAMPLE_IMAGES[r.pattern].label.split("（")[0]}
                  {introAnswers[r.id] ? (introAnswers[r.id] === r.answerKernel ? " ✓" : " ✕") : ""}
                </button>
              ))}
            </div>

            <ConvSlidingDemoSvg
              image={CNN_SAMPLE_IMAGES[curIntroRound.pattern].grid}
              kernel={curIntroKernel.kernel}
              stride={1}
              zeroPad={0}
              useRelu
              showPooled={false}
              hideKernel={!introRoundChosen}
              windowPos={introWinPos}
              onSelectWindow={(r, c) => setIntroWinPos({ r, c })}
            />

            <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--ws-color-text)]">
                  右侧高亮特征图由哪种 3×3 滤镜核提取？
                </span>
                <ConceptTipPopover label="看图破案技巧" title="怎么从特征图反推卷积核？" variant="tip" align="right">
                  <p className="m-0">
                    只看右侧<strong>绿色亮起的位置</strong>：亮横线是横边核、亮竖线是竖边核、只亮外轮廓和拐角则是轮廓核。
                  </p>
                  <p className="m-0 text-[var(--ws-color-text-secondary)]">
                    选中答案后，中间神秘 3×3 权重矩阵和 9 项乘加公式会立刻揭晓！
                  </p>
                </ConceptTipPopover>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {(["horizontal", "vertical", "outline"] as const).map((kid) => {
                  const kp = PRESET_KERNELS.find((k) => k.id === kid)!;
                  const chosen = introRoundChosen === kid;
                  const right = introRoundChosen && kid === curIntroRound.answerKernel;
                  return (
                    <button
                      key={kid}
                      type="button"
                      onClick={() => handleChooseIntroKernel(kid)}
                      className={cn(
                        "rounded-lg border p-3 text-left transition-colors",
                        right
                          ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                          : chosen
                            ? "border-red-400 bg-red-50"
                            : "border-[var(--ws-color-border-secondary)] hover:border-[var(--ws-color-primary)]",
                      )}
                    >
                      <div className="font-semibold text-[var(--ws-color-text)]">{kp.name}</div>
                      <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">{kp.desc}</div>
                    </button>
                  );
                })}
              </div>
              {introRoundChosen && (
                <p className="m-0 rounded bg-[var(--ws-color-surface-2)] px-3 py-2 text-[var(--ws-color-text-secondary)]">
                  {curIntroRound.hint}
                </p>
              )}
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={() => goStep("explore")} className="h-9 gap-1.5 px-5 text-xs font-semibold">
                <span>进入 ② 小组探究</span>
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
                  02 · 小组探究（约 8 分钟）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  移动 3×3 滑窗并改权重，观察特征图如何重绘
                </h2>
              </div>
              <Button type="button" size="sm" onClick={() => goStep("theory")} className="h-9 gap-1.5 px-4 text-xs font-semibold">
                <span>带着发现进 ③ 理论讲解</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2">
                <span className="font-semibold text-[var(--ws-color-text)]">卷积滑窗与超参控制台</span>
                <ConceptTipPopover label="Padding / Stride 是什么？" title="卷积超参速查" align="right">
                  <p className="m-0">
                    <strong>Padding（补零）</strong>：在图像四周补 1 圈 0，让 3×3 滑窗能覆盖边角，输出尺寸保持 12×12。
                  </p>
                  <p className="m-0">
                    <strong>Stride（步幅）</strong>：滑窗每次移动的格数；改为 2 后跳跃扫描，输出边长缩减一半。
                  </p>
                </ConceptTipPopover>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--ws-color-text-tertiary)]">示例图：</span>
                  {(["house", "cross", "stairs"] as const).map((sid) => (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => setSampleId(sid)}
                      className={cn(
                        "rounded border px-2.5 py-1 font-medium",
                        sampleId === sid
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      {CNN_SAMPLE_IMAGES[sid].label.split("（")[0]}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[var(--ws-color-text-tertiary)]">预设核：</span>
                  {PRESET_KERNELS.map((kp) => (
                    <button
                      key={kp.id}
                      type="button"
                      onClick={() => {
                        setKernelPreset(kp.id);
                        setKernelMatrix(kp.kernel.map((row) => [...row]));
                      }}
                      className={cn(
                        "rounded border px-2.5 py-1 font-medium",
                        kernelPreset === kp.id
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      {kp.name}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setUseRelu((v) => !v)}
                    className={cn(
                      "rounded border px-2.5 py-1 font-mono font-medium",
                      useRelu
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)]",
                    )}
                  >
                    ReLU: {useRelu ? "开" : "关"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPooled((v) => !v)}
                    className={cn(
                      "rounded border px-2.5 py-1 font-mono font-medium",
                      showPooled
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)]",
                    )}
                  >
                    2×2 最大池化: {showPooled ? "开" : "关"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPadding((p) => (p === 0 ? 1 : 0))}
                    className="rounded border border-[var(--ws-color-border-secondary)] px-2.5 py-1 font-mono"
                  >
                    Padding={padding}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStride((s) => (s === 1 ? 2 : 1))}
                    className="rounded border border-[var(--ws-color-border-secondary)] px-2.5 py-1 font-mono"
                  >
                    Stride={stride}
                  </button>
                </div>
              </div>
            </div>

            <ConvSlidingDemoSvg
              image={CNN_SAMPLE_IMAGES[sampleId].grid}
              kernel={kernelMatrix}
              onChangeKernelCell={(kr, kc, val) => {
                setKernelPreset(null);
                setKernelMatrix((prev) =>
                  prev.map((row, ri) => (ri === kr ? row.map((v, ci) => (ci === kc ? val : v)) : row)),
                );
              }}
              stride={stride}
              zeroPad={padding}
              useRelu={useRelu}
              showPooled={showPooled}
              windowPos={winPos}
              onSelectWindow={(r, c) => setWinPos({ r, c })}
            />

            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs space-y-1.5">
              <div className="font-semibold text-[var(--ws-color-text)]">小组观察笔记</div>
              <textarea
                rows={2}
                value={state.exploreNote}
                onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                placeholder="记录横边核/竖边核分别让小屋哪个部分亮起，以及开启 ReLU 与 2×2 池化后的输出尺寸变化..."
                className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5 text-xs"
              />
            </div>
          </div>
        )}

        {/* ================= ③ 理论讲解 ================= */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                03 · 理论讲解（约 8 分钟 · 4 页核心视觉原理）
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

            <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <p className="m-0 flex-1 text-sm leading-relaxed text-[var(--ws-color-text)]">{slide.desc}</p>
                <ConceptTipPopover label="术语速查" title={slide.tipTitle} align="right">
                  <p className="m-0">{slide.tipBody}</p>
                </ConceptTipPopover>
              </div>
              <MathFormulaCard
                label={slide.formulaLabel}
                tex={slide.formulaTex}
                plainExplain={slide.formulaExplain}
                legend={[...slide.formulaLegend]}
              />
              <div className="rounded-lg border-l-4 border-[var(--ws-color-primary)] bg-[var(--ws-color-surface-2)] p-3.5 text-xs leading-relaxed text-[var(--ws-color-text)]">
                {slide.keyTakeaway}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span>调节卷积核个数对照全连接参数量：</span>
                {[1, 4, 8, 16].map((cnt) => {
                  const cmp = compareMlpVsCnnParams(12, 1, cnt, 3, 10);
                  return (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setTheoryFilters(cnt)}
                      className={cn(
                        "rounded border px-2.5 py-1 font-mono",
                        theoryFilters === cnt
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      {cnt} 核 ({cmp.totalCnnParams}参)
                    </button>
                  );
                })}
              </div>

              <CnnPipelineFlowSvg numFilters={theoryFilters} kernelSize={3} />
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
                  <span>进入 ④ 试验探究与手写 CNN 实验室</span>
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
                    04 · 试验探究（约 12 分钟）
                  </span>
                  <h2 className={cn("mt-0.5 m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                    自造边缘核、挑战 3 像素对抗，并实测手写数字 CNN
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
                    { id: "game", icon: Gamepad2, title: "A. 滤镜工坊与 3 像素对抗", sub: "自制横边检测核 + 对抗攻击" },
                    { id: "lab", icon: FlaskConical, title: "B. 手写数字 CNN 实时实验室", sub: "12×12 手写 0–9 + 平移鲁棒实测" },
                    { id: "python", icon: Code2, title: "C. 真 Python 代码接管", sub: "3 关手写卷积/池化 + 浏览器实测" },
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

            {/* 舞台 A：滤镜工坊与 3 像素对抗 */}
            {expTab === "game" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setChallengeTab("kernel")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium",
                        challengeTab === "kernel"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>关卡 1：自造专属横边检测核 {state.kernelChallengeWon && "✓"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChallengeTab("adv")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium",
                        challengeTab === "adv"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      <Swords className="h-3.5 w-3.5" />
                      <span>关卡 2：3 像素对抗迷惑视觉 AI {state.advAttackWon && "✓"}</span>
                    </button>
                  </div>
                  <ConceptTipPopover label="闯关思路" title="造核与 3 像素对抗技巧" variant="tip" align="right">
                    <p className="m-0">
                      <strong>关卡 1（造横边核）</strong>：让第一行权重为正、第三行权重为负、每行左右对称，这样遇到横边得高正分，纯色和竖线正负抵消归零。
                    </p>
                    <p className="m-0">
                      <strong>关卡 2（3 像素对抗）</strong>：专挑数字的「封口或拐角」边缘（如数字 8 右上缺口），只改 2–3 格就能翻盘！
                    </p>
                  </ConceptTipPopover>
                </div>

                {challengeTab === "kernel" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-3 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        设计 3×3 权重矩阵：让横线测试图强响应、纯竖线图近零响应
                      </h3>
                      <div className="grid max-w-xs grid-cols-3 gap-2">
                        {customKernel.map((row, kr) =>
                          row.map((val, kc) => (
                            <KernelCellInput
                              key={`${kr}-${kc}`}
                              step={1}
                              min={-5}
                              max={5}
                              value={val}
                              onCommit={(nextVal) => {
                                setCustomKernel((prev) =>
                                  prev.map((r, ri) =>
                                    ri === kr ? r.map((v, ci) => (ci === kc ? nextVal : v)) : r,
                                  ),
                                );
                              }}
                              className="h-10 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-center font-mono text-sm font-bold"
                              ariaLabel={`自造核格子 ${kr},${kc}`}
                            />
                          )),
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setCustomKernel([
                            [0, 0, 0],
                            [0, 1, 0],
                            [0, 0, 0],
                          ])
                        }
                        className="h-8 text-xs"
                      >
                        重置 3×3 权重
                      </Button>
                    </div>

                    <div className="space-y-3 text-xs lg:col-span-7">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-[var(--ws-color-text-tertiary)]">横线测试图平均响应</div>
                          <div className="mt-1 font-mono text-xl font-bold text-[var(--ws-color-primary)]">
                            {kernelChallengeEval.horizScore.toFixed(2)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-[var(--ws-color-text-tertiary)]">竖线对照图平均响应</div>
                          <div className="mt-1 font-mono text-xl font-bold text-[var(--ws-color-text)]">
                            {kernelChallengeEval.vertScore.toFixed(2)}
                          </div>
                        </div>
                      </div>
                      <div
                        className={cn(
                          "rounded-md p-3 font-medium leading-relaxed",
                          kernelChallengeEval.passed
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {kernelChallengeEval.passed ? (
                          <>
                            横线平均响应 {kernelChallengeEval.horizScore.toFixed(2)} 显著高于竖线 {kernelChallengeEval.vertScore.toFixed(2)}。
                            <div className="mt-1 inline-flex items-center gap-1 font-bold">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>卷积核设计通关！</span>
                            </div>
                          </>
                        ) : kernelChallengeEval.horizScore < 0.45 ? (
                          `当前横线响应仅 ${kernelChallengeEval.horizScore.toFixed(2)}：当窗口滑过「上亮下暗」的水平边缘时，上下两行权重符号怎样搭配才能算出更大的正点积，同时在纯色区互相抵消？`
                        ) : (
                          `当前横线响应 ${kernelChallengeEval.horizScore.toFixed(2)}、竖线响应 ${kernelChallengeEval.vertScore.toFixed(2)}，区分度仍不足：为什么竖线也产生了正响应？怎样安排同一行内的左右权重才能抵消左右差异？`
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-3 text-xs lg:col-span-5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--ws-color-text)]">选择数字靶机：</span>
                        {[3, 5, 8, 9].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              setAdvDigit(d);
                              setAdvGrid(CNN_DIGIT_TEMPLATES[d].map((r) => [...r]));
                            }}
                            className={cn(
                              "rounded border px-2.5 py-1 font-mono font-bold",
                              advDigit === d
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                      <DigitDrawPad
                        grid={advGrid}
                        onChangeGrid={setAdvGrid}
                        adversarialMode
                        advChangedKeys={advChangedKeys}
                        onResetAdv={() => setAdvGrid(CNN_DIGIT_TEMPLATES[advDigit].map((r) => [...r]))}
                      />
                    </div>
                    <div className="space-y-3 text-xs lg:col-span-7">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：仅反转最多 3 个边缘像素点，让 CNN 对当前数字 {advDigit} 的置信度跌落 ≥ 12% 或直接误判成别的数字！
                      </h3>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-[var(--ws-color-text-tertiary)]">改前原数字 {advDigit} 信心</div>
                          <div className="mt-1 font-mono text-xl font-bold text-[var(--ws-color-primary)]">
                            {(advBasePred.confidence * 100).toFixed(1)}%
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-[var(--ws-color-text-tertiary)]">微扰后预测</div>
                          <div
                            className={cn(
                              "mt-1 font-mono text-xl font-bold",
                              advCurPred.predictedDigit !== advDigit
                                ? "text-[var(--ws-color-error)]"
                                : "text-[var(--ws-color-text)]",
                            )}
                          >
                            判成 {advCurPred.predictedDigit} ({(advCurPred.confidence * 100).toFixed(1)}%)
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                            原数字 {advDigit} 置信度：{(advCurPred.probs[advDigit] * 100).toFixed(1)}%（
                            {advConfDrop >= 0
                              ? `下降 ${(advConfDrop * 100).toFixed(1)}%`
                              : `上升 ${(-advConfDrop * 100).toFixed(1)}%`}
                            ）
                          </div>
                        </div>
                      </div>
                      <div
                        className={cn(
                          "rounded-md p-3 font-medium leading-relaxed",
                          advSucceeded
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {advSucceeded
                          ? `成功！仅修改 ${advChangedKeys.length} 像素就动摇了 CNN 分类器（原类别置信度下降 ${(advConfDrop * 100).toFixed(1)}%）。`
                          : advChangedKeys.length === 0
                            ? `当前已改 0/3 像素：CNN 靠局部横竖边缘与封口结构识别数字 ${advDigit}，改哪几处边缘像素最容易改变特征通道打分？`
                            : advChangedKeys.length > 3
                              ? `当前改动了 ${advChangedKeys.length} 像素（超出 3 格上限）：还原影响较小的点，试着把扰动集中在最敏感的边界拐角。`
                              : `已改 ${advChangedKeys.length}/3 像素，原类置信度变化 ${advConfDrop >= 0 ? `-${(advConfDrop * 100).toFixed(1)}%` : `+${(-advConfDrop * 100).toFixed(1)}%`}（目标 ≥ 12% 或误判）：哪些改动几乎没影响边缘特征？换一处开口或拐角试试。`}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 舞台 B：12×12 手写数字 CNN 实时实验室 */}
            {expTab === "lab" && (
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ws-color-text)]">手写 0–9 画板或点击载入模板</span>
                    <button
                      type="button"
                      onClick={() => {
                        setLabDigitRef(null);
                        setLabGrid(Array.from({ length: 12 }, () => Array(12).fill(0)));
                      }}
                      className="inline-flex items-center gap-1 text-[var(--ws-color-text-tertiary)] hover:text-red-600"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>清空画板</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5">
                    {Array.from({ length: 10 }, (_, d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setLabDigitRef(d);
                          setLabGrid(CNN_DIGIT_TEMPLATES[d].map((r) => [...r]));
                        }}
                        className={cn(
                          "rounded border py-1 font-mono font-bold",
                          labDigitRef === d
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {d}
                      </button>
                    ))}
                  </div>

                  <DigitDrawPad
                    grid={labGrid}
                    onChangeGrid={(next) => {
                      setLabGrid(next);
                    }}
                  />

                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLabGrid((g) => shiftImage2d(g, 1, 0))}
                      className="h-8 gap-1 px-2.5 text-xs"
                    >
                      <MoveRight className="h-3.5 w-3.5" />
                      <span>右移 1 格检验抗平移</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLabGrid((g) => shiftImage2d(g, 0, 1))}
                      className="h-8 px-2.5 text-xs"
                    >
                      下移 1 格
                    </Button>
                    <Button type="button" size="sm" onClick={handleSaveLabLog} className="h-8 gap-1 px-3 text-xs">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>记台账</span>
                    </Button>
                  </div>
                </div>

                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-7">
                  {labIsBlank ? (
                    <div className="rounded-lg border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-6 text-center text-[var(--ws-color-text-secondary)]">
                      画布为空，请在左侧涂画数字或点击上方 0–9 载入模板，CNN 将实时抽取四通道边缘特征并判别。
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-3.5">
                          <div className="font-semibold text-[var(--ws-color-primary)]">轻量 4 通道 CNN 识别结果</div>
                          <div className="mt-1 font-mono text-2xl font-bold text-[var(--ws-color-text)]">
                            数字 {labCnnPred.predictedDigit}{" "}
                            <span className="text-sm font-semibold text-[var(--ws-color-primary)]">
                              ({(labCnnPred.confidence * 100).toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
                          <div className="font-semibold text-[var(--ws-color-text-secondary)]">无池化平铺像素基线对比</div>
                          <div className="mt-1 font-mono text-2xl font-bold text-[var(--ws-color-text)]">
                            数字 {labFlatPred.predictedDigit}{" "}
                            <span className="text-sm font-normal text-[var(--ws-color-text-tertiary)]">
                              ({(labFlatPred.confidence * 100).toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="font-semibold text-[var(--ws-color-text)]">Top-3 类别概率分布</div>
                        <div className="space-y-1.5">
                          {labCnnPred.top3.map((item) => (
                            <div key={item.digit} className="flex items-center gap-2 font-mono">
                              <span className="w-10 font-bold">数字 {item.digit}</span>
                              <div className="h-3 flex-1 overflow-hidden rounded bg-[var(--ws-color-surface-2)]">
                                <div
                                  className="h-full bg-[var(--ws-color-primary)]"
                                  style={{ width: `${Math.round(item.prob * 100)}%` }}
                                />
                              </div>
                              <span className="w-12 text-right">{(item.prob * 100).toFixed(1)}%</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">实时提取的 4 通道边缘特征图 + 池化摘要</div>
                        <div className="flex items-center gap-2">
                          <MathFormula
                            tex={String.raw`12^2 \xrightarrow{3\times 3} 10^2 \xrightarrow{\text{Pool}} 5^2`}
                            className="text-xs text-[var(--ws-color-text-secondary)]"
                          />
                          <ConceptTipPopover label="抗平移原理" title="为何右移 1 格 CNN 依然稳健？" variant="tip" align="right">
                            <p className="m-0">
                              点击左侧「右移 1 格」对比两个模型：平铺像素基线按固定格子比对，移 1 格就会大幅掉分；
                            </p>
                            <p className="m-0 text-[var(--ws-color-text-secondary)]">
                              CNN 先经 4 通道卷积提取局部边缘，再经 <MathFormula tex={String.raw`2\times 2`} /> 最大池化汇总，小位移后最强响应仍留在原池化格。
                            </p>
                          </ConceptTipPopover>
                        </div>
                      </div>
                        <FeatureChannelStripSvg
                          channelNames={labCnnPred.channelNames}
                          channels={labCnnPred.channels}
                          pooledChannels={labCnnPred.pooledChannels}
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs lg:col-span-12">
                  <LabLogCompareStrip
                    items={labCompareItems}
                    title="手写识别控制变量对照（选任意两组看 Δ 变化）"
                    emptyHint="点击「右移 1 格」或换写数字再记 1 组台账，即可自动计算 CNN 与平铺基线的 Δ 差值。"
                  />
                  {state.labLogs.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-2.5">
                      <div className="font-semibold text-[var(--ws-color-text)]">实验台账（{state.labLogs.length}）</div>
                      <div className="max-h-32 space-y-1 overflow-y-auto">
                        {state.labLogs.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1"
                          >
                            <span className="truncate text-[var(--ws-color-text-secondary)]">{l.summary}</span>
                            <span className="flex shrink-0 items-center gap-1.5 font-mono font-bold text-[var(--ws-color-primary)]">
                              {l.cnnConf}%
                              <button
                                type="button"
                                aria-label="删除识别台账"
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
                </div>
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
                    已自动注入当前画布图{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">CANVAS_12X12</code> 与当前卷积核{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">ACTIVE_KERNEL</code>
                  </>
                }
                buildSandboxScript={(userCode) =>
                  [
                    "import json",
                    `CANVAS_12X12 = json.loads(${JSON.stringify(JSON.stringify(labGrid))})`,
                    `ACTIVE_KERNEL = json.loads(${JSON.stringify(JSON.stringify(kernelMatrix))})`,
                    userCode,
                  ].join("\n")
                }
                runChallengeLabel="运行并评测我的卷积代码"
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
            lessonTitle="《卷积神经网络（CNN）：让电脑长出眼睛》"
            cards={reportCards}
            sectionLabels={[
              "滤镜与参数发现：3×3 卷积核如何提取边缘并避免全连接参数爆炸？",
              "池化平移与对抗实验：MaxPool 如何抗平移，3 像素扰动又暴露了什么脆弱性？",
              "计算机视觉与 AI 安全落地思考",
            ]}
            sectionPlaceholders={[
              "说明 3×3 滑窗和权值共享怎么同时提取边缘和大幅节省参数...",
              "记录右移 1 格后 CNN vs 平铺基线的预测差异，以及 3 像素对抗结果...",
              "谈谈人脸识别门禁或自动驾驶标志识别可以怎样防范对抗扰动...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={() => {
              const pkData = state.introPkDone
                ? `神秘滤镜盲猜 PK 答对 ${state.introPkScore}/3 轮`
                : "神秘滤镜盲猜 PK 暂未完成";
              const exploreData = state.exploreNote.trim()
                ? `滑窗探究笔记：「${state.exploreNote.trim()}」`
                : `滑窗当前参数：Stride=${stride}、Padding=${padding}、ReLU=${useRelu ? "开" : "关"}、池化=${showPooled ? "开" : "关"}`;
              const expData = [
                `造核关：${state.kernelChallengeWon ? "已通关" : "未通关"}（当前横线 ${kernelChallengeEval.horizScore.toFixed(2)} vs 竖线 ${kernelChallengeEval.vertScore.toFixed(2)}）`,
                `3 像素对抗关：${state.advAttackWon ? "已通关" : "未通关"}（当前改 ${advChangedKeys.length} 格，原类置信度变化 ${advConfDrop >= 0 ? `-${(advConfDrop * 100).toFixed(1)}%` : `+${(-advConfDrop * 100).toFixed(1)}%`}）`,
                state.labLogs.length > 0
                  ? `手写实验台账共 ${state.labLogs.length} 组，最新：${state.labLogs[0].summary}（CNN ${state.labLogs[0].cnnConf}%）`
                  : `手写实验台当前：${labIsBlank ? "画布为空" : `CNN→${labCnnPred.predictedDigit}(${Math.round(labCnnPred.confidence * 100)}%) vs 平铺→${labFlatPred.predictedDigit}(${Math.round(labFlatPred.confidence * 100)}%)`}`,
                `Python 挑战：通过 ${state.passedPythonLevels.length}/3 关`,
              ].join("；");
              return {
                ...state.reportDraft,
                section1: `【实测数据】${pkData}；${exploreData}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出 3×3 卷积核提取边缘与节省参数的规律）`,
                section2: `【实测数据】${expData}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出池化抗平移表现与 3 像素扰动暴露的脆弱性）`,
                section3:
                  state.reportDraft.section3.trim() ||
                  "【实测数据】对照上述平移与 3 像素对抗实测记录。\n【我们的结论】：（请结合门禁识别或自动驾驶场景，用 1～2 句话写出你们的安全防护建议）",
              };
            }}
            quizQuestions={CNN_QUIZ_QUESTIONS}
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
          <span>第 3 课 · 卷积滑窗点积与轻量 CNN 手写识别全在本地实时运行</span>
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
