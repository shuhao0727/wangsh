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
import { DiffusionCinemaCard } from "./DiffusionCinemaCard";
import {
  DenoiseFilmstripSvg,
  NoiseScheduleSvg,
  RgbPixelGridSvg,
} from "./DiffusionCanvas";
import {
  applyForwardNoise,
  buildDiffusionSandboxScript,
  computeAlphaBar,
  DIFFUSION_PROMPTS,
  DIFFUSION_QUIZ_QUESTIONS,
  getPromptTemplateGrid,
  makeSeededNoiseGrid,
  simulateReverseDiffusion,
  type DiffusionPromptId,
  type DiffusionSchedule,
} from "./diffusionEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface DiffusionLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed?: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface DiffusionLabLog {
  id: string;
  timestamp: string;
  summary: string;
  psnr: number;
  promptMatchPct: number;
  steps?: number;
  cfg?: number;
}

interface PersistedDiffusionState {
  introCompareDone: boolean;
  sharpChallengeWon: boolean;
  cfgFixWon: boolean;
  exploreNote: string;
  labLogs: DiffusionLabLog[];
  passedPythonLevels: number[];
  quizAnswers: Record<string, string>;
  reportDraft: ClassroomReportDraft;
}

const STORAGE_KEY = "wangsh_ai_diffusion_classroom_v1";

const CORE_QUESTION =
  "文生图模型不是一笔一笔画出来的，而是从一团纯雪花噪点逐步去噪「雕」出来的——步数太少和 CFG 引导太强分别会让画面出什么问题？";

const DEFAULT_STATE: PersistedDiffusionState = {
  introCompareDone: false,
  sharpChallengeWon: false,
  cfgFixWon: false,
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

function loadState(): PersistedDiffusionState {
  const parsed = readStorageJson<Partial<PersistedDiffusionState> | null>(STORAGE_KEY, null);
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
    badge: "原理 1 · 破坏再重建（前向制造教材）",
    title: "不会画画怎么办？先把真画逐级加噪成雪花，再学「往回撤一步」",
    desc: "前向扩散按调度系数把原图与随机噪声混合，低成本造出带标准答案的去噪练习题。",
    keyTakeaway: "模型不必一次背出整幅画，只需学会预测当前画面混入了哪一份噪声。",
    formulaLabel: "DDPM 前向加噪与训练目标",
    formulaTex: String.raw`x_t = \sqrt{\bar{\alpha}_t}\,x_0 + \sqrt{1-\bar{\alpha}_t}\,\varepsilon,\qquad \mathcal{L}=\mathbb{E}\!\left[\|\varepsilon - \varepsilon_\theta(x_t, t)\|^2\right]`,
    formulaExplain: "训练时把原图按比例加噪得到 x_t，让网络猜出混进去的噪声 ε，再最小化预测噪声与真实噪声的均方误差。",
    formulaLegend: [
      { tex: "x_0, x_t", meaning: "干净原图与第 t 步含噪图像" },
      { tex: String.raw`\sqrt{\bar{\alpha}_t}`, meaning: "第 t 步保留的原图信号权重" },
      { tex: String.raw`\varepsilon,\;\varepsilon_\theta`, meaning: "真实注入噪声与神经网络预测的噪声" },
    ],
    tipTitle: "为什么不让 AI 直接一步画完？",
    tipBody: "从满屏随机雪花一步猜出高清风景太难，画面容易糊成一团平均色；拆成「每次只猜并减掉一小层噪声」，每一步任务都简单稳定得多。",
  },
  {
    badge: "原理 2 · 多步逆向迭代雕刻",
    title: "3 步仓促去噪残留麻点，16 步渐进雕刻出清晰轮廓",
    desc: "反向推理从 Seed 决定的纯雪花出发：先定构图色块，再描边界轮廓，最后精修细节。",
    keyTakeaway: "每步只修正少量误差才稳健；步数过少会留下明显雪花麻点。",
    formulaLabel: "反向单步去噪还原公式",
    formulaTex: String.raw`\hat{x}_0 = \frac{x_t - \sqrt{1-\bar{\alpha}_t}\,\varepsilon_\theta(x_t,t)}{\sqrt{\bar{\alpha}_t}},\qquad x_T \to x_{T-1} \to \cdots \to x_0`,
    formulaExplain: "把含噪图减去预测出的噪声分量，再除以原图权重就能估算干净画面；连续迭代 T 步即可渐进清晰。",
    formulaLegend: [
      { tex: String.raw`\hat{x}_0`, meaning: "当前步反推出的干净图近似" },
      { tex: "T", meaning: "反向去噪总步数（如 3 步 vs 16 步）" },
    ],
    tipTitle: "点击右侧胶片看三阶段雕刻",
    tipBody: "前 1/3 步确定天空/主体的大色块布局，中间 1/3 步拉清边缘轮廓，最后 1/3 步擦掉残余噪点并微调质感。",
  },
  {
    badge: "原理 3 · CFG 提示词引导的双刃剑",
    title: "无条件预测 + 引导倍数 × 条件差值：适度贴题，过高过曝",
    desc: "同时算「有提示词」与「无提示词」两次预测，把差值放大 CFG 倍；过高会把色彩推爆。",
    keyTakeaway: "CFG 需在「紧扣文字」与「色彩自然」间平衡，常用 6–9 区间。",
    formulaLabel: "CFG 提示词引导公式",
    formulaTex: String.raw`\varepsilon_{\text{cfg}} = \varepsilon_\theta(x_t,\varnothing) + s\cdot\Big(\varepsilon_\theta(x_t,c) - \varepsilon_\theta(x_t,\varnothing)\Big)`,
    formulaExplain: "用「有文字 − 无文字」的方向作为语义推力，乘上倍数 s 加回基础预测；s 太大时像素冲出 [0,1] 边界造成硬边色斑。",
    formulaLegend: [
      { tex: String.raw`\varepsilon_\theta(x_t,\varnothing)`, meaning: "空提示词下的无条件噪声预测" },
      { tex: String.raw`\varepsilon_\theta(x_t,c)`, meaning: "给定文字提示词 c 时的有条件预测" },
      { tex: "s", meaning: "CFG 引导强度（推荐 6–9，≥13 易过曝）" },
    ],
    tipTitle: "为什么 CFG=16 会出现刺眼色斑？",
    tipBody: "差值向量被放大 16 倍后，原本温和的蓝天和雪峰像素会被强行推到 0 或 255 极限截断，丢失中间过渡层次，呈现高对比色块失真。",
  },
  {
    badge: "原理 4 · Seed 复现与潜空间加速",
    title: "Seed 决定随机起点，潜空间（Latent Space）大幅压缩显存算力",
    desc: "现代扩散模型先将大图压入低维潜空间做多步去噪，最后再解码回高清像素图。",
    keyTakeaway: "固定 Prompt + Steps + CFG + Seed 可精确复现，换 Seed 得构图变体。",
    formulaLabel: "潜空间压缩与画质指标 PSNR",
    formulaTex: String.raw`z = \mathcal{E}(x)\in\mathbb{R}^{128\times 128\times 4},\qquad \text{PSNR}=10\log_{10}\!\left(\frac{1}{\text{MSE}}\right)`,
    formulaExplain: "把 1024×1024 原图压缩约 48 倍到潜空间去噪，大幅省显存；画质用峰值信噪比 PSNR 衡量（越大越接近清晰原图）。",
    formulaLegend: [
      { tex: String.raw`\mathcal{E}(x)`, meaning: "将像素图像压缩为潜变量 z 的编码器" },
      { tex: String.raw`\text{MSE}`, meaning: "生成图与参考图之间的像素均方误差" },
      { tex: String.raw`\text{PSNR}`, meaning: "画质清晰度指标（单位 dB，≥ 22 dB 清晰达标）" },
    ],
    tipTitle: "科研与校园创作为什么要记录 Seed？",
    tipBody: "Seed 是随机数发生器的种子，决定了第 0 步那团雪花的每个像素值。记录完整参数与 Seed，别人就能复现同一张作品，也便于规范标注 AIGC 来源。",
  },
] as const;

export const DiffusionLesson: React.FC<DiffusionLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PersistedDiffusionState>(() => loadState());

  // Step 1
  const [introPrompt, setIntroPrompt] = useState<DiffusionPromptId>("sun_mountain");
  const [introSteps, setIntroSteps] = useState(3);
  const [introSelectedFrame, setIntroSelectedFrame] = useState<number | null>(null);

  // Step 2
  const [expPrompt, setExpPrompt] = useState<DiffusionPromptId>("cat_face");
  const [expSchedule, setExpSchedule] = useState<DiffusionSchedule>("linear");
  const [expT, setExpT] = useState(8);
  const [expSeed, setExpSeed] = useState(42);

  // Step 3
  const [slideIdx, setSlideIdx] = useState(0);
  const [theorySelectedFrame, setTheorySelectedFrame] = useState(16);

  // Step 4
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"sharp" | "cfg">("sharp");
  const [c1Steps, setC1Steps] = useState(3);
  const [c1Cfg, setC1Cfg] = useState(7.5);
  const [c2Cfg, setC2Cfg] = useState(16.0);
  const [c2Seed, setC2Seed] = useState(11);
  const [resetEpoch, setResetEpoch] = useState(0);

  // Lab
  const [labPrompt, setLabPrompt] = useState<DiffusionPromptId>("rocket");
  const [labSteps, setLabSteps] = useState(16);
  const [labCfg, setLabCfg] = useState(7.5);
  const [labSeed, setLabSeed] = useState(42);
  const [labSchedule, setLabSchedule] = useState<DiffusionSchedule>("cosine");
  const [labSelectedFrame, setLabSelectedFrame] = useState<number>(16);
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

  const introSim = useMemo(
    () =>
      simulateReverseDiffusion({
        promptId: introPrompt,
        seed: 42,
        steps: introSteps,
        cfgScale: 7.5,
        schedule: "linear",
      }),
    [introPrompt, introSteps],
  );
  const introActiveFrameIdx =
    introSelectedFrame === null
      ? introSim.frames.length - 1
      : Math.min(introSelectedFrame, introSim.frames.length - 1);
  const introShownFrame = introSim.frames[introActiveFrameIdx] ?? introSim.finalFrame;

  const theorySim = useMemo(
    () =>
      simulateReverseDiffusion({
        promptId: introPrompt,
        seed: 42,
        steps: 16,
        cfgScale: slideIdx === 2 ? 16 : 7.5,
        schedule: slideIdx === 0 ? "linear" : "cosine",
      }),
    [introPrompt, slideIdx],
  );
  const theoryActiveFrameIdx = Math.min(theorySelectedFrame, theorySim.frames.length - 1);
  const theoryShownFrame = theorySim.frames[theoryActiveFrameIdx] ?? theorySim.finalFrame;
  const theoryAltSeedSim = useMemo(
    () =>
      simulateReverseDiffusion({
        promptId: introPrompt,
        seed: 777,
        steps: 16,
        cfgScale: 7.5,
        schedule: "cosine",
      }),
    [introPrompt],
  );

  // Step 2 加噪实时公式
  const expClean = useMemo(() => getPromptTemplateGrid(expPrompt), [expPrompt]);
  const expNoise = useMemo(() => makeSeededNoiseGrid(expSeed), [expSeed]);
  const expAlphaBar = useMemo(
    () => computeAlphaBar(expT, 20, expSchedule),
    [expT, expSchedule],
  );
  const expNoisyImg = useMemo(
    () => applyForwardNoise(expClean, expNoise, expAlphaBar),
    [expClean, expNoise, expAlphaBar],
  );

  // Step 4 双关卡
  const c1Sim = useMemo(
    () =>
      simulateReverseDiffusion({
        promptId: "sailboat",
        seed: 42,
        steps: c1Steps,
        cfgScale: c1Cfg,
        schedule: "cosine",
      }),
    [c1Steps, c1Cfg],
  );
  const c2Sim = useMemo(
    () =>
      simulateReverseDiffusion({
        promptId: "sun_mountain",
        seed: c2Seed,
        steps: 16,
        cfgScale: c2Cfg,
        schedule: "cosine",
      }),
    [c2Cfg, c2Seed],
  );

  const c1PassingNow =
    c1Sim.finalFrame.psnr >= 22 &&
    !c1Sim.finalFrame.overSaturated &&
    c1Sim.finalFrame.promptMatchPct >= 80;
  const c2PassingNow =
    !c2Sim.finalFrame.overSaturated && c2Sim.finalFrame.psnr >= 22 && c2Seed !== 11;

  useEffect(() => {
    if (step !== "experiment") return;
    if (c1PassingNow) {
      setState((p) => (p.sharpChallengeWon ? p : { ...p, sharpChallengeWon: true }));
    }
  }, [step, c1PassingNow]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c2PassingNow) {
      setState((p) => (p.cfgFixWon ? p : { ...p, cfgFixWon: true }));
    }
  }, [step, c2PassingNow]);

  // Step 4 实验室
  const labSim = useMemo(
    () =>
      simulateReverseDiffusion({
        promptId: labPrompt,
        seed: labSeed,
        steps: labSteps,
        cfgScale: labCfg,
        schedule: labSchedule,
      }),
    [labPrompt, labSeed, labSteps, labCfg, labSchedule],
  );
  const labActiveFrameIdx = Math.min(labSelectedFrame, labSim.frames.length - 1);
  const labShownFrame = labSim.frames[labActiveFrameIdx] ?? labSim.finalFrame;

  const labCompareItems: LabCompareItem[] = useMemo(() => {
    const hasParams = state.labLogs.every(
      (x) => typeof x.steps === "number" && typeof x.cfg === "number",
    );
    return state.labLogs.map((l) => ({
      id: l.id,
      label: l.summary,
      metrics: hasParams
        ? [
            {
              label: "清晰度 PSNR",
              value: l.psnr,
              unit: " dB",
              decimals: 1,
              higherBetter: true,
            },
            {
              label: "提示词吻合",
              value: l.promptMatchPct,
              unit: "%",
              decimals: 0,
              higherBetter: true,
            },
            {
              label: "推理步数",
              value: l.steps ?? 0,
              unit: " 步",
              decimals: 0,
            },
            {
              label: "引导强度 CFG",
              value: l.cfg ?? 0,
              decimals: 1,
            },
          ]
        : [
            {
              label: "清晰度 PSNR",
              value: l.psnr,
              unit: " dB",
              decimals: 1,
              higherBetter: true,
            },
            {
              label: "提示词吻合",
              value: l.promptMatchPct,
              unit: "%",
              decimals: 0,
              higherBetter: true,
            },
          ],
    }));
  }, [state.labLogs]);

  const handleSaveLabLog = () => {
    const promptMeta = DIFFUSION_PROMPTS.find((p) => p.id === labPrompt);
    logSeqRef.current += 1;
    const entry: DiffusionLabLog = {
      id: `DIFF-LOG-${Date.now()}-${logSeqRef.current}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary: `${promptMeta?.label ?? labPrompt} · ${labSteps}步 · CFG=${labCfg.toFixed(1)} · Seed=${labSeed}`,
      psnr: labSim.finalFrame.psnr,
      promptMatchPct: labSim.finalFrame.promptMatchPct,
      steps: labSteps,
      cfg: labCfg,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 12),
    }));
    showMessage.success(`已记录实验：PSNR ${entry.psnr.toFixed(1)} dB · 吻合度 ${entry.promptMatchPct}%`);
  };

  // Python 3 关 + 3 套沙箱
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "手写 DDPM 前向加噪混合 add_noise",
        goal: "根据保留率 √ᾱ_t 与噪声强度 √(1-ᾱ_t)，按公式混合原图信号与随机噪声。",
        targetHint:
          "思路：将已算出的原图保留权重 sig_w 与原图信号 x0 相乘，再加上噪声权重 noise_w 与随机噪声 eps 的乘积。",
        blankCode: [
          "# 【挑战 1】实现扩散前向加噪过程：x_t = sqrt(alpha_bar)*x0 + sqrt(1-alpha_bar)*eps",
          "import math",
          "def add_noise(x0, eps, alpha_bar):",
          "    sig_w = math.sqrt(alpha_bar)",
          "    noise_w = math.sqrt(1.0 - alpha_bar)",
          "    # 填空①：线性按权重混合原图信号与噪声",
          "    x_t = ___",
          "    return x_t",
          "",
        ].join("\n"),
        solutionCode: [
          "import math",
          "def add_noise(x0, eps, alpha_bar):",
          "    sig_w = math.sqrt(alpha_bar)",
          "    noise_w = math.sqrt(1.0 - alpha_bar)",
          "    x_t = sig_w * x0 + noise_w * eps",
          "    return x_t",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "val = add_noise(0.8, 0.2, 0.36)",
            "assert abs(val - (0.6 * 0.8 + 0.8 * 0.2)) < 1e-6",
            'print(f"前向加噪融合输出 = {val:.4f}")',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "根据预测噪声还原单步画面 denoise_step",
        goal: "从含噪信号 x_t 中按比例减除模型猜出的噪声 eps_pred，估算干净画面 x0_est。",
        targetHint:
          "思路：由前向混合等式反解原图 x0——先从含噪图 x_t 中扣除噪声项（noise_w 乘以 eps_pred），再整体除以原图权重 sig_w。",
        blankCode: [
          "# 【挑战 2】反向已知预测噪声 eps_pred，由 x_t 反推出纯净图近似 x0_est",
          "import math",
          "def denoise_step(x_t, eps_pred, alpha_bar):",
          "    sig_w = max(1e-6, math.sqrt(alpha_bar))",
          "    noise_w = math.sqrt(1.0 - alpha_bar)",
          "    # 填空①：减掉噪点项再除以原图权重系数",
          "    x0_est = ___",
          "    return x0_est",
          "",
        ].join("\n"),
        solutionCode: [
          "import math",
          "def denoise_step(x_t, eps_pred, alpha_bar):",
          "    sig_w = max(1e-6, math.sqrt(alpha_bar))",
          "    noise_w = math.sqrt(1.0 - alpha_bar)",
          "    x0_est = (x_t - noise_w * eps_pred) / sig_w",
          "    return x0_est",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "rec = denoise_step(0.64, 0.2, 0.36)",
            "assert abs(rec - 0.8) < 1e-6",
            'print(f"反向还原信号 = {rec:.4f}")',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "实现 Classifier-Free Guidance 提示词加权合成",
        goal: "组合无条件预测 eps_uncond 与有条件预测 eps_cond：沿条件差值方向按 cfg_scale 倍外推。",
        targetHint:
          "思路：先算出「有条件预测减去无条件预测」的语义引导差值，再乘以引导强度 cfg_scale 并叠加回无条件预测 eps_uncond。",
        blankCode: [
          "# 【挑战 3】补全 CFG 文本引导强度合成公式",
          "def cfg_combine(eps_uncond, eps_cond, cfg_scale):",
          "    # 填空①：从无条件预测沿「条件差值」方向推进 cfg_scale 倍",
          "    guided = ___",
          "    return guided",
          "",
        ].join("\n"),
        solutionCode: [
          "def cfg_combine(eps_uncond, eps_cond, cfg_scale):",
          "    guided = eps_uncond + cfg_scale * (eps_cond - eps_uncond)",
          "    return guided",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "assert abs(cfg_combine(0.2, 0.5, 7.0) - (0.2 + 7.0 * 0.3)) < 1e-6",
            'print("CFG 引导公式校验通过！")',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "schedule_table",
        label: "打印 Linear 调度从 t=0 到 t=20 的残余原图与噪声百分比",
        code: [
          "# 已注入当前工作台配置 DIFF_STATE",
          "import math",
          'print(f"当前提示词: {DIFF_STATE[\'prompt\']} | 步数={DIFF_STATE[\'steps\']} | CFG={DIFF_STATE[\'cfg\']}")',
          'print("  t |  原图保留 √ᾱ | 注入噪声 √(1-ᾱ)")',
          "for t in (0, 5, 10, 15, 20):",
          "    ab = max(0.0, 1.0 - (t / 20.0) * 0.985)",
          '    print(f"{t:3d} | {math.sqrt(ab)*100:11.1f}%  | {math.sqrt(1-ab)*100:13.1f}%")',
          "",
        ].join("\n"),
      },
      {
        id: "cfg_clip_test",
        label: "检验 CFG 强度翻倍对像素色阶过曝（越界 0~1）的影响",
        code: [
          "base_px, prompt_px = 0.5, 0.72",
          'print("CFG 强度 | 引导后像素数值 | 是否过曝越界")',
          "for cfg in (1.0, 4.0, 7.5, 12.0, 18.0):",
          "    val = base_px + cfg * (prompt_px - base_px) * 0.3",
          '    clip_msg = "⚠ 已过曝截断" if val > 1.0 else "正常色彩范围内"',
          '    print(f"  {cfg:4.1f}   |     {val:6.3f}     | {clip_msg}")',
          "",
        ].join("\n"),
      },
      {
        id: "latent_savings",
        label: "计算 1024×1024 原图 vs 潜空间 128×128 去噪像素计算量缩减倍数",
        code: [
          "pixel_cnt = 1024 * 1024 * 3",
          "latent_cnt = 128 * 128 * 4",
          'print(f"原图每步处理元素数: {pixel_cnt:,d}")',
          'print(f"潜空间每步元素数  : {latent_cnt:,d}")',
          'print(f"压缩计算倍率      : {pixel_cnt / latent_cnt:.1f}x")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 去噪步数对比",
      value: state.introCompareDone ? "已对比 16 步" : "待拉高步数",
      sub: "对比 3 步麻点 vs 16 步清晰成图",
      highlight: state.introCompareDone,
      jumpLabel: !state.introCompareDone ? "去体验 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 画质与过曝双关",
      value: `${state.sharpChallengeWon ? "清晰✓" : "清晰○"} · ${state.cfgFixWon ? "纠偏✓" : "纠偏○"}`,
      sub: "达标 PSNR≥22dB + 修复高 CFG 过曝",
      highlight: state.sharpChallengeWon && state.cfgFixWon,
      jumpLabel: !state.sharpChallengeWon || !state.cfgFixWon ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 文生图实验台账",
      value: state.labLogs.length > 0 ? `${state.labLogs[0].psnr.toFixed(1)} dB` : "未记台账",
      sub: `已保存 ${state.labLogs.length} 组生图参数对照`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去试验 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "DDPM 加噪 / 反向去噪 / CFG 合成",
      highlight: state.passedPythonLevels.length >= 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const handleGenerateAutoDraft = (): ClassroomReportDraft => {
    const noteTrim = state.exploreNote.trim();
    const introStatus = state.introCompareDone
      ? `已完成 ≥16 步对照（当前 ${introSteps} 步 PSNR=${introSim.finalFrame.psnr.toFixed(1)} dB）`
      : `当前 ${introSteps} 步 PSNR=${introSim.finalFrame.psnr.toFixed(1)} dB（尚未拉高至 16 步对照）`;
    const forwardData = `前向加噪 t=${expT}/20（${expSchedule} 调度）时 √ᾱ_t=${Math.sqrt(expAlphaBar).toFixed(3)}、√(1-ᾱ_t)=${Math.sqrt(1 - expAlphaBar).toFixed(3)}`;

    const expRecords: string[] = [
      `清晰复原关：${state.sharpChallengeWon ? "已通关" : "未通关"}（当前 ${c1Steps} 步 / CFG=${c1Cfg.toFixed(1)} → PSNR ${c1Sim.finalFrame.psnr.toFixed(1)} dB、吻合 ${c1Sim.finalFrame.promptMatchPct}%）`,
      `CFG 过曝纠偏关：${state.cfgFixWon ? "已通关" : "未通关"}（当前 CFG=${c2Cfg.toFixed(1)} / Seed=${c2Seed} → PSNR ${c2Sim.finalFrame.psnr.toFixed(1)} dB${c2Sim.finalFrame.overSaturated ? "，仍过曝" : "，已解除过曝"}）`,
    ];
    if (state.labLogs.length >= 2) {
      const latest = state.labLogs[0];
      const oldest = state.labLogs[state.labLogs.length - 1];
      expRecords.push(
        `实验台账共 ${state.labLogs.length} 组（首组「${oldest.summary}」PSNR ${oldest.psnr.toFixed(1)} dB/吻合 ${oldest.promptMatchPct}%；最新「${latest.summary}」PSNR ${latest.psnr.toFixed(1)} dB/吻合 ${latest.promptMatchPct}%）`,
      );
    } else if (state.labLogs.length === 1) {
      const only = state.labLogs[0];
      expRecords.push(
        `实验台账已记录 1 组：${only.summary}（PSNR ${only.psnr.toFixed(1)} dB，吻合度 ${only.promptMatchPct}%）`,
      );
    } else {
      expRecords.push(
        `实验室当前配置：${labSteps} 步 / CFG=${labCfg.toFixed(1)} / Seed=${labSeed} → PSNR ${labSim.finalFrame.psnr.toFixed(1)} dB、吻合度 ${labSim.finalFrame.promptMatchPct}%`,
      );
    }
    expRecords.push(`Python 挑战：已通过 ${state.passedPythonLevels.length}/3 关`);

    const labPromptLabel = DIFFUSION_PROMPTS.find((p) => p.id === labPrompt)?.label ?? labPrompt;

    return {
      groupName: state.reportDraft.groupName || "扩散生成探究组",
      members: state.reportDraft.members,
      section1: [
        `【实测数据】${introStatus}；${forwardData}${noteTrim ? `；小组探究笔记：「${noteTrim}」` : ""}。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出前向加噪造题与逐步去噪雕刻的规律）",
      ].join("\n"),
      section2: [
        `【实测数据】${expRecords.join("；")}。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出步数太少和 CFG 引导太强分别导致的画面问题与调参规律）",
      ].join("\n"),
      section3: [
        `【实测数据】实验室当前复现参数：主题「${labPromptLabel}」、Steps=${labSteps}、CFG=${labCfg.toFixed(1)}、Seed=${labSeed}、调度=${labSchedule}，已保存 ${state.labLogs.length} 组对照台账。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出固定 Seed 复现与校园 AIGC 署名规范建议）",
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
        worksheet={buildAiLessonWorksheet("diffusion", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: DIFFUSION_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
          extraRecords: [
            ...state.labLogs.slice(0, 3).map((l) => ({
              label: `实验台账 ${l.timestamp}`,
              value: `${l.summary}（PSNR ${l.psnr.toFixed(1)} dB · 吻合 ${l.promptMatchPct}%）`,
            })),
            ...(state.exploreNote.trim()
              ? [{ label: "探究笔记", value: state.exploreNote.trim() }]
              : []),
          ],
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 4 课 · 扩散模型 Diffusion
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 从纯雪花噪点雕刻出画面）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                电视没信号的满屏雪花，怎么一步一步「画」出清晰风景？
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                先看默认 3 步去噪的残噪画面，再对比 16 步逐帧胶片，观察噪点如何一步步让位于清晰图像。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ws-color-text)]">选择想生成的画作主题</span>
                    <ConceptTipPopover label="PSNR 是什么？" title="清晰度指标与去噪步数" align="right">
                      <p className="m-0">
                        <MathFormula tex={String.raw`\text{PSNR} = 10\log_{10}\!\left(\frac{1}{\text{MSE}}\right)`} />{" "}
                        衡量画面与清晰目标的接近度（单位 dB），数值越高噪点越少，一般 ≥ 22 dB 轮廓清晰。
                      </p>
                      <p className="m-0 text-[var(--ws-color-text-secondary)]">
                        先点「3 步」看模糊麻点，再点「一键 16 步」并点击下方胶片逐帧对比！
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DIFFUSION_PROMPTS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setIntroPrompt(p.id);
                          setIntroSelectedFrame(null);
                        }}
                        className={cn(
                          "rounded-md border px-2.5 py-2 text-left font-medium",
                          introPrompt === p.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <div className="flex justify-between font-medium">
                    <span>反向去噪雕刻步数</span>
                    <span className="font-mono font-bold text-[var(--ws-color-primary)]">{introSteps} 步</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={20}
                    step={1}
                    value={introSteps}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setIntroSteps(val);
                      setIntroSelectedFrame(null);
                      if (val >= 16) setState((p) => ({ ...p, introCompareDone: true }));
                    }}
                    className="w-full accent-[var(--ws-color-primary)]"
                    aria-label="反向去噪步数"
                  />
                </label>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIntroSteps(3);
                      setIntroSelectedFrame(null);
                    }}
                    className="h-8 text-xs"
                  >
                    3 步（模糊雪花）
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setIntroSteps(16);
                      setIntroSelectedFrame(null);
                      setState((p) => ({ ...p, introCompareDone: true }));
                    }}
                    className="h-8 text-xs"
                  >
                    一键 16 步清晰还原
                  </Button>
                </div>

                <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 leading-relaxed text-[var(--ws-color-text-secondary)]">
                  <div>
                    当前清晰度 PSNR：<strong className="font-mono text-[var(--ws-color-text)]">{introSim.finalFrame.psnr.toFixed(1)} dB</strong>
                  </div>
                  <div className="mt-1">{introSim.diagnosisText}</div>
                </div>

                <Button type="button" onClick={() => goStep("explore")} className="h-10 w-full gap-1.5 text-xs font-semibold">
                  <span>带着疑问进入 ② 小组探究（解剖加噪公式）</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="grid gap-4 sm:grid-cols-2">
                  <RgbPixelGridSvg
                    grid={introSim.frames[0].image}
                    caption="第 0 步：纯随机雪花噪点起点"
                  />
                  <RgbPixelGridSvg
                    grid={introShownFrame.image}
                    caption={`预览 ${introShownFrame.tLabel}（总 ${introSteps} 步 · PSNR ${introShownFrame.psnr.toFixed(1)} dB）`}
                  />
                </div>
                <DenoiseFilmstripSvg
                  frames={introSim.frames}
                  selectedIdx={introActiveFrameIdx}
                  onSelectFrame={setIntroSelectedFrame}
                />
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
                  02 · 小组探究（约 8 分钟 · 前向加噪公式透明台）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  拖动时间步 t：看看模型是如何通过「加噪」免费造出训练题的
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("theory")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>总结规律进 ③ 理论讲解</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <div className="grid grid-cols-2 gap-1.5">
                  {DIFFUSION_PROMPTS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setExpPrompt(p.id)}
                      className={cn(
                        "rounded border px-2 py-1.5 font-medium",
                        expPrompt === p.id
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>前向破坏时间步 t</span>
                    <span className="font-mono font-bold text-[var(--ws-color-primary)]">t = {expT} / 20</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={expT}
                    onChange={(e) => setExpT(Number(e.target.value))}
                    className="w-full accent-[var(--ws-color-primary)]"
                    aria-label="前向破坏时间步 t"
                  />
                </label>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[var(--ws-color-text-secondary)]">噪声调度方式</span>
                    <ConceptTipPopover label="Linear vs Cosine 区别" title="两种噪声调度曲线" variant="tip" align="right">
                      <p className="m-0">
                        <strong>Linear</strong>：<MathFormula tex={String.raw`\bar{\alpha}_t`} /> 匀速线性下降，前期画质掉得较快。
                      </p>
                      <p className="m-0">
                        <strong>Cosine</strong>：按 <MathFormula tex={String.raw`\cos^2(\cdot)`} /> 缓坡衰减，前中期保留更多细节轮廓，常用于高质量生图。
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(["linear", "cosine"] as const).map((sch) => (
                      <button
                        key={sch}
                        type="button"
                        onClick={() => setExpSchedule(sch)}
                        className={cn(
                          "rounded border py-1.5 font-mono font-medium",
                          expSchedule === sch
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {sch} 调度
                      </button>
                    ))}
                  </div>
                </div>

                <MathFormulaCard
                  label="DDPM 前向加噪混合公式"
                  tex={String.raw`x_t = \sqrt{\bar{\alpha}_t}\,x_0 + \sqrt{1 - \bar{\alpha}_t}\,\varepsilon`}
                  plainExplain="只需一个闭式公式，就能直接算出任意第 t 步的含噪图，无需一步步循环加噪。"
                  legend={[
                    { tex: String.raw`\sqrt{\bar{\alpha}_t}`, meaning: "原图信号保留权重（t 越大越小）" },
                    { tex: String.raw`\sqrt{1-\bar{\alpha}_t}`, meaning: "高斯噪声注入权重（t 越大越大）" },
                    { tex: String.raw`\varepsilon`, meaning: "由 Seed 决定的标准随机雪花噪声" },
                  ]}
                />

                <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="inline-flex items-center gap-1 font-sans">
                      原图信号权重 <MathFormula tex={String.raw`\sqrt{\bar{\alpha}_t}`} />
                    </span>
                    <strong>{Math.sqrt(expAlphaBar).toFixed(3)}</strong>
                  </div>
                  <div className="flex items-center justify-between font-mono">
                    <span className="inline-flex items-center gap-1 font-sans">
                      高斯噪声权重 <MathFormula tex={String.raw`\sqrt{1 - \bar{\alpha}_t}`} />
                    </span>
                    <strong>{Math.sqrt(1 - expAlphaBar).toFixed(3)}</strong>
                  </div>
                  <div className="border-t border-[var(--ws-color-border-secondary)] pt-1.5 text-center">
                    <MathFormula
                      tex={String.raw`x_{${expT}} = ${Math.sqrt(expAlphaBar).toFixed(3)}\,x_0 + ${Math.sqrt(1 - expAlphaBar).toFixed(3)}\,\varepsilon`}
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setExpSeed((s) => s + 17)}
                  className="h-8 w-full text-xs"
                >
                  换一组随机雪花 Seed（当前 {expSeed}）
                </Button>

                <textarea
                  rows={2}
                  value={state.exploreNote}
                  onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                  placeholder="记下时间步 t 拖到多少后肉眼几乎再也看不出原图轮廓..."
                  className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="grid gap-3 sm:grid-cols-3">
                  <RgbPixelGridSvg grid={expClean} caption="真原图 x_0" />
                  <RgbPixelGridSvg
                    grid={applyForwardNoise(expClean, expNoise, 0)}
                    caption={`纯随机噪声 ε (Seed=${expSeed})`}
                  />
                  <RgbPixelGridSvg
                    grid={expNoisyImg}
                    caption={`混合输入 x_t (t=${expT})`}
                  />
                </div>
                <NoiseScheduleSvg schedule={expSchedule} currentT={expT} totalT={20} />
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
                  03 · 理论讲解（约 8 分钟 · 扩散生成核心四步）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  从「加噪造题」到「多步雕刻」与「CFG 引导」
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
              </div>
              <div className="space-y-4 lg:col-span-7">
                <NoiseScheduleSvg
                  schedule={slideIdx === 0 ? "linear" : "cosine"}
                  currentT={slideIdx === 0 ? 14 : slideIdx === 1 ? 6 : slideIdx === 2 ? 3 : 10}
                  totalT={20}
                />
                {slideIdx === 2 ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <RgbPixelGridSvg
                      grid={theoryAltSeedSim.finalFrame.image}
                      caption={`适中 CFG=7.5（自然清晰 · PSNR ${theoryAltSeedSim.finalFrame.psnr.toFixed(1)} dB）`}
                    />
                    <RgbPixelGridSvg
                      grid={theorySim.finalFrame.image}
                      caption={`极端 CFG=16.0（色斑过曝 · PSNR ${theorySim.finalFrame.psnr.toFixed(1)} dB）`}
                    />
                  </div>
                ) : slideIdx === 3 ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <RgbPixelGridSvg
                      grid={theorySim.finalFrame.image}
                      caption={`Seed=42 成图（PSNR ${theorySim.finalFrame.psnr.toFixed(1)} dB）`}
                    />
                    <RgbPixelGridSvg
                      grid={theoryAltSeedSim.finalFrame.image}
                      caption={`Seed=777 成图（色调/氛围变体 · PSNR ${theoryAltSeedSim.finalFrame.psnr.toFixed(1)} dB）`}
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-4 rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                      <div className="w-24 shrink-0">
                        <RgbPixelGridSvg grid={theoryShownFrame.image} compact />
                      </div>
                      <div className="space-y-1 text-xs">
                        <div className="font-mono font-semibold text-[var(--ws-color-primary)]">
                          当前胶片帧：{theoryShownFrame.tLabel} · PSNR {theoryShownFrame.psnr.toFixed(1)} dB
                        </div>
                        <div className="text-[var(--ws-color-text-secondary)]">
                          点下方胶片任意帧，观察雪花如何渐变成清晰画面。
                        </div>
                      </div>
                    </div>
                    <DenoiseFilmstripSvg
                      frames={theorySim.frames}
                      selectedIdx={theoryActiveFrameIdx}
                      onSelectFrame={setTheorySelectedFrame}
                    />
                  </div>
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
                  <span>进入 ④ 试验探究与文生图工坊</span>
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
                  04 · 试验探究（约 12 分钟 · 画质救护 + 文生图控制台 + Python 真代码）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  调准步数与 CFG 告别过曝麻点，再用 Python 实现 DDPM 核心公式
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("report")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>汇总成果进 ⑤ 小组汇报</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { id: "game" as const, icon: Gamepad2, title: "A. 清晰还原 & 去过曝双关", sub: "PSNR ≥ 22dB + 纠正 CFG=16" },
                { id: "lab" as const, icon: FlaskConical, title: "B. 文生图参数与胶片实验室", sub: "步数/CFG/Seed/调度全对照" },
                { id: "python" as const, icon: Code2, title: "C. 真 Python 代码接管", sub: "3 关加噪/去噪/CFG + 浏览器实测" },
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
                      onClick={() => setChallengeTab("sharp")}
                      className={cn(
                        "rounded-lg border px-4 py-2 text-xs font-semibold",
                        challengeTab === "sharp"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      关卡 1：3 步废片清晰复原挑战（PSNR ≥ 22dB） {state.sharpChallengeWon ? "✓" : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => setChallengeTab("cfg")}
                      className={cn(
                        "rounded-lg border px-4 py-2 text-xs font-semibold",
                        challengeTab === "cfg"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      关卡 2：抢救 CFG=16 过曝色斑并换 Seed 对比 {state.cfgFixWon ? "✓" : ""}
                    </button>
                  </div>
                  <ConceptTipPopover label="调参排雷提示" title="步数、CFG 与 Seed 规律" variant="tip" align="right">
                    <p className="m-0">
                      <strong>关卡 1</strong>：拉高步数（≥ 14）清掉残噪，同时把 CFG 保持在 6–9 之间兼顾清晰与贴题。
                    </p>
                    <p className="m-0">
                      <strong>关卡 2</strong>：把 CFG 从 16 回调至 6–9 解除色阶裁切过曝，再换一个新 Seed 观察构图氛围变化。
                    </p>
                  </ConceptTipPopover>
                </div>

                {challengeTab === "sharp" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        目标：调步数与 CFG，让「碧海帆船」达{" "}
                        <MathFormula tex={String.raw`\text{PSNR}\ge 22\,\text{dB}`} />、吻合 ≥ 80% 且不过曝
                      </h3>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>去噪推理步数</span>
                          <span className="font-mono font-bold">{c1Steps} 步</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={22}
                          step={1}
                          value={c1Steps}
                          onChange={(e) => setC1Steps(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>提示词引导强度 CFG</span>
                          <span className="font-mono font-bold">{c1Cfg.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={16}
                          step={0.5}
                          value={c1Cfg}
                          onChange={(e) => setC1Cfg(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <div
                        className={cn(
                          "rounded-md p-3 font-medium",
                          c1PassingNow
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c1Sim.diagnosisText}
                        {c1PassingNow ? (
                          <div className="mt-1 inline-flex items-center gap-1 font-bold">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>通关！画面噪点成功清零。</span>
                          </div>
                        ) : (
                          <div className="mt-1">
                            当前 {c1Steps} 步 / CFG={c1Cfg.toFixed(1)} → PSNR {c1Sim.finalFrame.psnr.toFixed(1)} dB、吻合 {c1Sim.finalFrame.promptMatchPct}%（先调高步数清噪点，再稳住 CFG）。
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      <div className="mx-auto max-w-xs">
                        <RgbPixelGridSvg
                          grid={c1Sim.finalFrame.image}
                          caption={`PSNR=${c1Sim.finalFrame.psnr.toFixed(1)} dB · 吻合度 ${c1Sim.finalFrame.promptMatchPct}%`}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        目标：回调 CFG 消除过曝，再换一个新 Seed 对比构图
                      </h3>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-center">
                        <MathFormula
                          tex={String.raw`\varepsilon_{\text{cfg}} = \varepsilon_\varnothing + ${c2Cfg.toFixed(1)}\,(\varepsilon_c - \varepsilon_\varnothing)`}
                        />
                      </div>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>提示词引导强度 CFG</span>
                          <span className="font-mono font-bold">{c2Cfg.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={18}
                          step={0.5}
                          value={c2Cfg}
                          onChange={(e) => setC2Cfg(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <div className="flex gap-2">
                        {[11, 2025, 777].map((sd) => (
                          <button
                            key={sd}
                            type="button"
                            onClick={() => setC2Seed(sd)}
                            className={cn(
                              "flex-1 rounded border py-1.5 font-mono font-medium",
                              c2Seed === sd
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            Seed={sd}
                          </button>
                        ))}
                      </div>
                      <div
                        className={cn(
                          "rounded-md p-3 font-medium",
                          c2PassingNow
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : c2Sim.finalFrame.overSaturated
                              ? "bg-red-50 text-red-700"
                              : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c2Sim.diagnosisText}
                        {c2PassingNow ? (
                          <div className="mt-1 inline-flex items-center gap-1 font-bold">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>通关！已回调 CFG 并对比新 Seed。</span>
                          </div>
                        ) : c2Sim.finalFrame.overSaturated ? (
                          <div className="mt-1">
                            当前 CFG={c2Cfg.toFixed(1)} 仍过曝，试着把引导倍数拉回 6–9 区间。
                          </div>
                        ) : c2Seed === 11 ? (
                          <div className="mt-1 text-[var(--ws-color-text-tertiary)]">
                            过曝已消除（PSNR {c2Sim.finalFrame.psnr.toFixed(1)} dB）！再点上方新 Seed 观察氛围变体。
                          </div>
                        ) : (
                          <div className="mt-1 text-[var(--ws-color-text-tertiary)]">
                            当前 PSNR {c2Sim.finalFrame.psnr.toFixed(1)} dB（目标 ≥ 22 dB），微调 CFG 至适中区间。
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      <div className="mx-auto max-w-xs">
                        <RgbPixelGridSvg
                          grid={c2Sim.finalFrame.image}
                          caption={`Seed=${c2Seed} · CFG=${c2Cfg.toFixed(1)} · PSNR=${c2Sim.finalFrame.psnr.toFixed(1)} dB`}
                        />
                      </div>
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
                    <span className="font-semibold text-[var(--ws-color-text)]">主题与采样超参</span>
                    <ConceptTipPopover label="控制变量技巧" title="如何对比扩散超参？" variant="tip" align="right">
                      <p className="m-0">
                        保持主题与 Seed 不变，每次只改 <strong>步数</strong>、<strong>CFG</strong> 或 <strong>调度</strong> 中的一项并保存台账，即可在下方对照 Δ PSNR 与 Δ 吻合度。
                      </p>
                      <p className="m-0 text-[var(--ws-color-text-secondary)]">
                        当前实时公式：<MathFormula tex={String.raw`\varepsilon_{\text{cfg}}=\varepsilon_\varnothing + ${labCfg.toFixed(1)}(\varepsilon_c-\varepsilon_\varnothing)`} />
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DIFFUSION_PROMPTS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setLabPrompt(p.id)}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          labPrompt === p.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span>步数 Steps</span>
                      <span className="font-mono font-bold">{labSteps}</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={22}
                      step={1}
                      value={labSteps}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setLabSteps(v);
                        setLabSelectedFrame(v);
                      }}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span>引导强度 CFG</span>
                      <span className="font-mono font-bold">{labCfg.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={18}
                      step={0.5}
                      value={labCfg}
                      onChange={(e) => setLabCfg(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["linear", "cosine"] as const).map((sch) => (
                      <button
                        key={sch}
                        type="button"
                        onClick={() => setLabSchedule(sch)}
                        className={cn(
                          "rounded border py-1.5 font-mono",
                          labSchedule === sch
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)]",
                        )}
                      >
                        {sch}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLabSeed((s) => s + 31)}
                      className="h-9 flex-1 text-xs"
                    >
                      换 Seed ({labSeed})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveLabLog}
                      className="h-9 flex-1 gap-1 text-xs font-semibold"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>保存实验台账</span>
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
                            <span className="flex shrink-0 items-center gap-1.5 font-mono font-bold text-[var(--ws-color-primary)]">
                              {l.psnr.toFixed(1)}dB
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

                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-xs text-[var(--ws-color-text-secondary)]">
                    <MathFormula
                      tex={String.raw`\varepsilon_{\text{cfg}} = \varepsilon_\varnothing + ${labCfg.toFixed(1)}(\varepsilon_c - \varepsilon_\varnothing)`}
                    />
                    <MathFormula
                      tex={String.raw`\text{PSNR} = ${labShownFrame.psnr.toFixed(1)}\,\text{dB}`}
                    />
                  </div>
                  <div className="mx-auto max-w-xs">
                    <RgbPixelGridSvg
                      grid={labShownFrame.image}
                      caption={`帧 ${labShownFrame.tLabel} · PSNR=${labShownFrame.psnr.toFixed(1)} dB · 吻合=${labShownFrame.promptMatchPct}%`}
                    />
                  </div>
                  <DenoiseFilmstripSvg
                    frames={labSim.frames}
                    selectedIdx={labActiveFrameIdx}
                    onSelectFrame={setLabSelectedFrame}
                  />
                </div>
              </div>

              <DiffusionCinemaCard
                totalSteps={labSteps}
                selectedFrame={labSelectedFrame}
                seed={labSeed}
                onSelectFrame={setLabSelectedFrame}
                onChangeSeed={setLabSeed}
                onApplyStyle={(st) => {
                  setLabSteps(st.steps);
                  setLabCfg(st.cfgScale);
                  setLabSchedule(st.schedule);
                  setLabSelectedFrame(st.steps);
                }}
              />

              <LabLogCompareStrip
                items={labCompareItems}
                title="文生图参数控制变量对照（任选两组实验看 Δ 差值）"
                emptyHint="只改 1 个参数（如固定 CFG 只改步数，或固定步数只改 CFG）再保存 1 组实验，即可自动计算两组实验的 Δ 指标差值。"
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
                    已同步注入工作台参数 <code>DIFF_STATE</code>（Steps={labSteps}、CFG={labCfg.toFixed(1)}、Seed={labSeed}）
                  </span>
                }
                buildSandboxScript={(code) =>
                  buildDiffusionSandboxScript(
                    {
                      prompt: DIFFUSION_PROMPTS.find((p) => p.id === labPrompt)?.label ?? labPrompt,
                      steps: labSteps,
                      cfg: labCfg,
                      seed: labSeed,
                    },
                    code,
                  )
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
            courseBadge="人工智能基础 · 深度学习与大模型 · 第 4 课"
            lessonTitle="文生图揭秘：从雪花噪点「画」出图案（扩散模型）"
            cards={reportCards}
            sectionLabels={[
              "1. 加噪与去噪规律：为什么模型训练学的是「预测噪声」而不是直接画全图？",
              "2. 步数与 CFG 调参经验：3 步 vs 16 步、高 CFG 过曝踩坑实测",
              "3. AI 绘画在校园创作中的伦理与复现规范",
            ]}
            sectionPlaceholders={[
              "结合步骤②加噪公式描述怎么低成本造教材...",
              "记录挑战关 PSNR 与修正 CFG 过曝的数值经验...",
              "说说固定 Seed 复现与标记 AIGC 出处的重要性...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={handleGenerateAutoDraft}
            quizQuestions={DIFFUSION_QUIZ_QUESTIONS}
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
          <span>第 4 课 · 浏览器实时像素扩散加噪、去噪与 Python 实验</span>
        </div>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem(STORAGE_KEY);
            setState(DEFAULT_STATE);
            setIntroPrompt("sun_mountain");
            setIntroSteps(3);
            setIntroSelectedFrame(null);
            setExpPrompt("cat_face");
            setExpSchedule("linear");
            setExpT(8);
            setExpSeed(42);
            setSlideIdx(0);
            setTheorySelectedFrame(16);
            setExpTab("game");
            setChallengeTab("sharp");
            setC1Steps(3);
            setC1Cfg(7.5);
            setC2Cfg(16.0);
            setC2Seed(11);
            setLabPrompt("rocket");
            setLabSteps(16);
            setLabCfg(7.5);
            setLabSeed(42);
            setLabSchedule("cosine");
            setLabSelectedFrame(16);
            setResetEpoch((n) => n + 1);
            showMessage.info("已清空第 4 课本地记录");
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
