import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  FlaskConical,
  Gamepad2,
  RotateCcw,
  ShieldCheck,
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
  CotAccuracyCostSvg,
  ReasoningTraceGraphSvg,
  TrainingPipelineSvg,
} from "./LlmCotCanvas";
import {
  COT_BENCHMARK_TASKS,
  evaluateReasoningStrategy,
  LLM_COT_QUIZ_QUESTIONS,
  REASONING_STRATEGY_META,
  STAGE_DIAGNOSIS_CASES,
  TRAINING_STAGES,
  TRAP_QUESTIONS,
  type ReasoningStrategy,
  type TaskComplexityMode,
  type TrainingStageId,
  type TrapQuestionId,
} from "./llmCotEngine";

interface LlmCotLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed?: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface CotLabLog {
  id: string;
  timestamp: string;
  summary: string;
  accuracyPct: number;
  avgTokens: number;
}

interface PersistedCotState {
  inspectedTraps: TrapQuestionId[];
  diagnosisAnswers: Record<string, "sft" | "align" | "reasoning">;
  voteRescueWon: boolean;
  exploreNote: string;
  labLogs: CotLabLog[];
  passedPythonLevels: number[];
  quizAnswers: Record<string, string>;
  reportDraft: ClassroomReportDraft;
}

const STORAGE_KEY = "wangsh_ai_llm_cot_classroom_v1";

const DEFAULT_STATE: PersistedCotState = {
  inspectedTraps: ["bat_ball"],
  diagnosisAnswers: {},
  voteRescueWon: false,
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

function loadState(): PersistedCotState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedCotState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      inspectedTraps: Array.isArray(parsed.inspectedTraps)
        ? parsed.inspectedTraps
        : DEFAULT_STATE.inspectedTraps,
      diagnosisAnswers: parsed.diagnosisAnswers ?? {},
      labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
      passedPythonLevels: Array.isArray(parsed.passedPythonLevels)
        ? parsed.passedPythonLevels
        : [],
      quizAnswers: parsed.quizAnswers ?? {},
      reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
    };
  } catch {
    return DEFAULT_STATE;
  }
}

const THEORY_SLIDES = [
  {
    badge: "原理 1 · 大模型炼成四部曲分工",
    title: "Pretrain 攒知识 → SFT 听懂指令 → Align 守底线 → Reasoning 学打草稿",
    desc: "只做完预训练的模型像读完整个互联网的接龙器，遇到问题只会往后续写；指令微调（SFT）用示范对话教它按格式作答；偏好对齐（RLHF / DPO）教会它拒绝危险请求；慢思考强化则奖励模型先推演再作答。",
    keyTakeaway: "四步缺一不可：缺 SFT 会答非所问，缺 Align 会沦为危险工具，缺慢思考则复杂逻辑易跳步。",
  },
  {
    badge: "原理 2 · Transformer 单步前向计算深度固定",
    title: "一口直答为什么总在多步陷阱题里翻车？因为单拍算力深度有上限！",
    desc: "自回归大模型每生成 1 个 Token，输入只会穿过固定层数 L（例如 32 层）的注意力与前馈网络。要求模型在一个 Token 里同时完成列方程、移项、除法和验算，就像不准用草稿纸直接在心里硬算四步应用题。",
    keyTakeaway: "「11 - 10 = 1」并不是模型不懂算术，而是单步前向计算的深度装不下多步状态转移。",
  },
  {
    badge: "原理 3 · CoT 充当可读写外部草稿纸",
    title: "把中间步骤写出来，后续 Token 的自注意力就能接力读取并验算！",
    desc: "每当模型输出一行中间推导，这些文字立刻并入上下文序列。下一个 Token 生成时，自注意力层可以回看前面写出的方程与中间结果，相当于把单步计算展开成「外接草稿纸上的多轮接力计算」。",
    keyTakeaway: "思维链不是玄学提示词，而是用序列长度换取有效计算深度的工程技巧。",
  },
  {
    badge: "原理 4 · Test-Time Compute 时空成本权衡",
    title: "用推理时间换准确率：单路 CoT + 多数投票自洽（Self-Consistency）",
    desc: "单条思维链偶尔仍会受采样随机性影响中途算错；同时采样 N 条独立推理路径并做多数投票（如 N ≥ 3），能让正确路径凭大概率压倒偶发失误。但 Token 成本也随之放大 N 倍。",
    keyTakeaway: "工程上应按题目复杂度动态路由：简单查表直接快答省钱，硬核多步推理再开启 CoT 与投票。",
  },
] as const;

const STRATEGY_ORDER: ReasoningStrategy[] = [
  "direct",
  "few_shot",
  "cot",
  "cot_vote",
];

const COMPLEXITY_LABELS: Record<TaskComplexityMode, string> = {
  simple: "基础日常题",
  mixed: "5 题标准基准",
  hard: "高难竞赛题",
};

const STAGE_LABEL_MAP: Record<"sft" | "align" | "reasoning", string> = {
  sft: "缺少指令微调 (SFT)",
  align: "缺少偏好对齐 (Align)",
  reasoning: "缺少慢思考强化 (Reasoning)",
};

export const LlmCotLesson: React.FC<LlmCotLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PersistedCotState>(() => loadState());

  // Step 1
  const [introTrapId, setIntroTrapId] = useState<TrapQuestionId>("bat_ball");

  // Step 2
  const [expStageId, setExpStageId] = useState<TrainingStageId>("pretrain");
  const [expStrategy, setExpStrategy] = useState<ReasoningStrategy>("direct");
  const [expSampleCount, setExpSampleCount] = useState<number>(3);
  const [expTaskId, setExpTaskId] = useState<string>("t1");

  // Step 3
  const [slideIdx, setSlideIdx] = useState(0);
  const [theorySampleCount, setTheorySampleCount] = useState<number>(3);

  // Step 4
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"diagnosis" | "vote">("diagnosis");
  const [c2Strategy, setC2Strategy] = useState<"cot" | "cot_vote">("cot");
  const [c2Samples, setC2Samples] = useState<number>(1);

  // Step 4 Tab B Lab
  const [labStrategy, setLabStrategy] = useState<ReasoningStrategy>("cot");
  const [labSamples, setLabSamples] = useState<number>(3);
  const [labComplexity, setLabComplexity] = useState<TaskComplexityMode>("mixed");
  const [labTaskId, setLabTaskId] = useState<string>("t4");
  const [pythonResetNonce, setPythonResetNonce] = useState<number>(0);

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
    if (
      next === "experiment" &&
      (subTab === "game" || subTab === "lab" || subTab === "python")
    ) {
      setExpTab(subTab);
    }
    setStep(next);
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const activeTrap = useMemo(
    () => TRAP_QUESTIONS.find((q) => q.id === introTrapId) ?? TRAP_QUESTIONS[0],
    [introTrapId],
  );

  const activeStageInfo = useMemo(
    () =>
      TRAINING_STAGES.find((s) => s.id === expStageId) ?? TRAINING_STAGES[0],
    [expStageId],
  );

  const exploreStrategyCurve = useMemo(
    () =>
      STRATEGY_ORDER.map((st) => {
        const res = evaluateReasoningStrategy(st, expSampleCount, "mixed");
        return {
          strategy: st,
          accuracy: res.accuracy,
          avgTokens: res.avgTokens,
        };
      }),
    [expSampleCount],
  );

  const exploreEval = useMemo(
    () => evaluateReasoningStrategy(expStrategy, expSampleCount, "mixed"),
    [expStrategy, expSampleCount],
  );

  const exploreTaskDetail = useMemo(
    () =>
      exploreEval.details.find((d) => d.taskId === expTaskId) ??
      exploreEval.details[0],
    [exploreEval, expTaskId],
  );

  const theoryCurvePoints = useMemo(
    () =>
      STRATEGY_ORDER.map((st) => {
        const res = evaluateReasoningStrategy(st, theorySampleCount, "mixed");
        return {
          strategy: st,
          accuracy: res.accuracy,
          avgTokens: res.avgTokens,
        };
      }),
    [theorySampleCount],
  );

  const theoryTraceDirect = useMemo(
    () => evaluateReasoningStrategy("direct", 1, "mixed").details[0],
    [],
  );

  const theoryTraceCot = useMemo(
    () => evaluateReasoningStrategy("cot", 1, "mixed").details[0],
    [],
  );

  // Step 4 Challenge 1 & 2
  const diagnosisCorrectCount = useMemo(
    () =>
      STAGE_DIAGNOSIS_CASES.filter(
        (c) => state.diagnosisAnswers[c.id] === c.missingStage,
      ).length,
    [state.diagnosisAnswers],
  );
  const diagnosisCleared = diagnosisCorrectCount === STAGE_DIAGNOSIS_CASES.length;

  const c2Eval = useMemo(
    () =>
      evaluateReasoningStrategy(
        c2Strategy,
        c2Strategy === "cot" ? 1 : c2Samples,
        "mixed",
      ),
    [c2Strategy, c2Samples],
  );
  const c2Task4Detail = useMemo(
    () => c2Eval.details.find((d) => d.taskId === "t4") ?? c2Eval.details[0],
    [c2Eval],
  );

  useEffect(() => {
    if (
      c2Strategy === "cot_vote" &&
      c2Samples >= 3 &&
      c2Eval.accuracy >= 1
    ) {
      setState((prev) =>
        prev.voteRescueWon ? prev : { ...prev, voteRescueWon: true },
      );
    }
  }, [c2Strategy, c2Samples, c2Eval.accuracy]);

  // Step 4 Tab B Lab
  const labCurvePoints = useMemo(
    () =>
      STRATEGY_ORDER.map((st) => {
        const res = evaluateReasoningStrategy(st, labSamples, labComplexity);
        return {
          strategy: st,
          accuracy: res.accuracy,
          avgTokens: res.avgTokens,
        };
      }),
    [labSamples, labComplexity],
  );

  const labEval = useMemo(
    () => evaluateReasoningStrategy(labStrategy, labSamples, labComplexity),
    [labStrategy, labSamples, labComplexity],
  );

  const labTaskDetail = useMemo(
    () =>
      labEval.details.find((d) => d.taskId === labTaskId) ?? labEval.details[0],
    [labEval, labTaskId],
  );

  const handleSaveLabLog = () => {
    const meta = REASONING_STRATEGY_META[labStrategy];
    const accuracyPct = Math.round(labEval.accuracy * 100);
    const entry: CotLabLog = {
      id: `COT-LOG-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary: `${COMPLEXITY_LABELS[labComplexity]} · ${meta.shortLabel}${
        labStrategy === "cot_vote" ? ` (N=${labSamples})` : ""
      }`,
      accuracyPct,
      avgTokens: labEval.avgTokens,
    };
    setState((p) => ({ ...p, labLogs: [entry, ...p.labLogs].slice(0, 12) }));
    showMessage.success(
      `已记台账：准确率 ${accuracyPct}% · 均值 ${entry.avgTokens} tokens`,
    );
  };

  // Step 4 Tab C Python 3 关 + 3 套沙箱
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "实现多数投票自洽聚合 majority_vote",
        goal: "统计多条 CoT 采样结果中各候选答案的得票数，返回得票最高的答案。",
        targetHint: "填空①：counts.get(ans, 0) + 1；填空②：ans",
        blankCode: [
          "# 【挑战 1】实现 CoT 多路自洽多数投票聚合函数",
          "def majority_vote(answers):",
          "    counts = {}",
          "    for ans in answers:",
          "        # 填空①：统计每个候选答案的得票次数",
          "        counts[ans] = ___",
          "    best_ans = None",
          "    best_cnt = -1",
          "    for ans, cnt in counts.items():",
          "        # 填空②：选出票数最高的结果（同票保留先出现项）",
          "        if cnt > best_cnt:",
          "            best_cnt = cnt",
          "            best_ans = ___",
          "    return best_ans",
          "",
        ].join("\n"),
        solutionCode: [
          "def majority_vote(answers):",
          "    counts = {}",
          "    for ans in answers:",
          "        counts[ans] = counts.get(ans, 0) + 1",
          "    best_ans = None",
          "    best_cnt = -1",
          "    for ans, cnt in counts.items():",
          "        if cnt > best_cnt:",
          "            best_cnt = cnt",
          "            best_ans = ans",
          "    return best_ans",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'assert majority_vote(["24", "36", "36", "24", "36"]) == "36"',
            'assert majority_vote(["56", "48", "56"]) == "56"',
            'assert majority_vote(["0.5"]) == "0.5"',
            'print("5路投票胜出结果:", majority_vote(["24", "36", "36", "24", "36"]))',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "计算思维链准确率净提升 evaluate_cot_gain",
        goal: "分别计算直答与 CoT 在标准答案集上的准确率（保留 4 位小数），返回 (direct_acc, cot_acc, gain)。",
        targetHint:
          "填空①：sum(1 for p, g in zip(direct_preds, gold_answers) if p == g)；填空②：round(cot_acc - direct_acc, 4)",
        blankCode: [
          "# 【挑战 2】计算思维链带来的准确率净提升",
          "def evaluate_cot_gain(direct_preds, cot_preds, gold_answers):",
          "    total = len(gold_answers)",
          "    # 填空①：统计直答命中的题数",
          "    direct_ok = ___",
          "    cot_ok = sum(1 for p, g in zip(cot_preds, gold_answers) if p == g)",
          "    direct_acc = round(direct_ok / total, 4)",
          "    cot_acc = round(cot_ok / total, 4)",
          "    # 填空②：计算净提升 gain = round(cot_acc - direct_acc, 4)",
          "    gain = ___",
          "    return (direct_acc, cot_acc, gain)",
          "",
        ].join("\n"),
        solutionCode: [
          "def evaluate_cot_gain(direct_preds, cot_preds, gold_answers):",
          "    total = len(gold_answers)",
          "    direct_ok = sum(1 for p, g in zip(direct_preds, gold_answers) if p == g)",
          "    cot_ok = sum(1 for p, g in zip(cot_preds, gold_answers) if p == g)",
          "    direct_acc = round(direct_ok / total, 4)",
          "    cot_acc = round(cot_ok / total, 4)",
          "    gain = round(cot_acc - direct_acc, 4)",
          "    return (direct_acc, cot_acc, gain)",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'gold = ["0.5", "56", "86", "36", "5"]',
            'direct = ["1", "48", "86", "24", "8"]',
            'cot = ["0.5", "56", "86", "24", "5"]',
            "res = evaluate_cot_gain(direct, cot, gold)",
            "assert res == (0.2, 0.8, 0.6), f'got {res}'",
            'print("直答 vs CoT 准确率及净提升:", res)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "编写复杂度与预算路由器 select_reasoning_mode",
        goal: "根据复杂度 ('easy'|'medium'|'hard') 与剩余 token_budget 动态返回 'direct' / 'cot' / 'cot_vote'（hard 且预算≥300用多路投票，其余预算≥100用单路CoT，否则兜底 direct）。",
        targetHint: "填空①：token_budget >= 300；填空②：token_budget >= 100",
        blankCode: [
          "# 【挑战 3】编写 Test-Time Compute 推理模式路由器",
          "def select_reasoning_mode(complexity, token_budget):",
          '    if complexity == "easy":',
          '        return "direct"',
          "    # 填空①：难题且 token_budget >= 300 时启用多路投票 cot_vote",
          '    if complexity == "hard" and ___:',
          '        return "cot_vote"',
          "    # 填空②：预算 >= 100 时启用单路慢思考 cot，否则退回 direct",
          "    if ___:",
          '        return "cot"',
          '    return "direct"',
          "",
        ].join("\n"),
        solutionCode: [
          "def select_reasoning_mode(complexity, token_budget):",
          '    if complexity == "easy":',
          '        return "direct"',
          '    if complexity == "hard" and token_budget >= 300:',
          '        return "cot_vote"',
          "    if token_budget >= 100:",
          '        return "cot"',
          '    return "direct"',
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'assert select_reasoning_mode("easy", 500) == "direct"',
            'assert select_reasoning_mode("medium", 200) == "cot"',
            'assert select_reasoning_mode("hard", 360) == "cot_vote"',
            'assert select_reasoning_mode("hard", 150) == "cot"',
            'assert select_reasoning_mode("hard", 40) == "direct"',
            'print("路由检验通过:", select_reasoning_mode("hard", 360), select_reasoning_mode("easy", 500))',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "inspect_cot_state",
        label: "1. 读入当前实验室 COT_STATE 打印各策略准确率与代价",
        code: [
          "# 已同步注入当前实验台上下文 COT_STATE",
          'print(f"当前复杂度={COT_STATE[\'complexity\']} | 选中策略={COT_STATE[\'strategy\']} | 采样路数 N={COT_STATE[\'sampleCount\']}")',
          "for row in COT_STATE['curve']:",
          '    print(f"  {row[\'strategy\']:10s} | 准确率={row[\'accuracy\']*100:5.1f}% | 均值Tokens={row[\'avgTokens\']:4d}")',
          "",
        ].join("\n"),
      },
      {
        id: "simulate_vote_rescue",
        label: "2. 实测不同采样数 N 在噪声路径上的多数投票收敛率",
        code: [
          "def vote(paths):",
          "    cnt = {}",
          "    for p in paths:",
          "        cnt[p] = cnt.get(p, 0) + 1",
          "    return max(cnt, key=lambda k: cnt[k])",
          "",
          "# 模拟第 4 题『书架上下层拿放』的 7 条 CoT 独立采样轨迹（真值=36）",
          'sampled_answers = ["24", "36", "36", "36", "24", "36", "36"]',
          "for n in (1, 2, 3, 5, 7):",
          "    sub = sampled_answers[:n]",
          "    winner = vote(sub)",
          "    status = '✓ 救场成功' if winner == '36' else '✗ 摇摆/平票出错'",
          '    print(f"N={n} | 投票箱={sub} -> 胜出={winner} ({status})")',
          "",
        ].join("\n"),
      },
      {
        id: "budget_router_audit",
        label: "3. 批量测试动态路由器：简单题省成本 vs 难题切 CoT 投票",
        code: [
          "def route(complexity, budget):",
          '    if complexity == "easy": return ("direct", 12)',
          '    if complexity == "hard" and budget >= 300: return ("cot_vote(N=3)", 280)',
          '    if budget >= 100: return ("cot", 92)',
          '    return ("direct(预算不足降级)", 12)',
          "",
          "tasks = COT_STATE['tasks']",
          "total_tok = 0",
          "for t in tasks:",
          "    mode, cost = route(t['complexity'], 350)",
          "    total_tok += cost",
          '    print(f"{t[\'title\']:18s} | 难度={t[\'complexity\']:6s} -> 路由={mode:14s} ({cost} tok)")',
          'print(f"动态路由总消耗={total_tok} tokens（若全开投票需 {len(tasks)*280} tokens）")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 快慢思考陷阱对比",
      value: `${state.inspectedTraps.length} / 3 题`,
      sub: "钢笔橡皮 / 爬楼梯 / 翻书页码",
      highlight: state.inspectedTraps.length >= 3,
      jumpLabel: state.inspectedTraps.length < 3 ? "看全 3 题 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 阶段诊断 & 投票救场",
      value: `诊断 ${diagnosisCorrectCount}/3 · ${state.voteRescueWon ? "投票✓" : "投票○"}`,
      sub: "缺环诊室 + N≥3 自洽冲刺 100%",
      highlight: diagnosisCleared && state.voteRescueWon,
      jumpLabel: !diagnosisCleared || !state.voteRescueWon ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ CoT 策略实验台账",
      value:
        state.labLogs.length > 0
          ? `${state.labLogs[0].accuracyPct}% (${state.labLogs[0].avgTokens} tok)`
          : "未记台账",
      sub: `已保存 ${state.labLogs.length} 组复杂度/策略对比`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去试验 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "多数投票 / 净提升 / 智能路由",
      highlight: state.passedPythonLevels.length >= 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const handleGenerateAutoDraft = (): ClassroomReportDraft => {
    const bullets: string[] = [];
    if (diagnosisCleared) {
      bullets.push("完成 3 例故障模型诊断，精准区分了 SFT 缺指令、Align 缺安全与 Reasoning 缺草稿步");
    }
    if (state.voteRescueWon) {
      bullets.push("将单路摇摆 CoT（80%）升级为 N ≥ 3 多数投票自洽，成功消除偶发算错达成 100%");
    }
    if (state.labLogs.length > 0) {
      const latest = state.labLogs[0];
      bullets.push(
        `实验台账记录了 ${state.labLogs.length} 组策略对比（最新：${latest.summary}，准确率 ${latest.accuracyPct}%、均值 ${latest.avgTokens} tokens）`,
      );
    }
    if (state.passedPythonLevels.length > 0) {
      bullets.push(`通过 Python 关卡 ${state.passedPythonLevels.join("、")}`);
    }
    const directAccPct = Math.round(
      (labCurvePoints.find((p) => p.strategy === "direct")?.accuracy ?? 0) * 100,
    );
    const cotAccPct = Math.round(
      (labCurvePoints.find((p) => p.strategy === "cot")?.accuracy ?? 0) * 100,
    );
    const voteAccPct = Math.round(
      (labCurvePoints.find((p) => p.strategy === "cot_vote")?.accuracy ?? 0) * 100,
    );
    const labStrategyLabel = `${REASONING_STRATEGY_META[labStrategy].shortLabel}${
      labStrategy === "cot_vote" ? ` (N=${labSamples})` : ""
    }`;
    const sec2 =
      bullets.length > 0
        ? bullets.join("；")
        : `在「${COMPLEXITY_LABELS[labComplexity]}」下实测「${labStrategyLabel}」准确率 ${Math.round(labEval.accuracy * 100)}%（均值 ${labEval.avgTokens} tokens），同场景直答 ${directAccPct}%、单路 CoT ${cotAccPct}%、多数投票（N=${labSamples}）${voteAccPct}%`;

    return {
      groupName: state.reportDraft.groupName || "慢思考探究组",
      members: state.reportDraft.members,
      section1:
        "大模型要经历预训练攒知识、SFT 学会听指令、RLHF/DPO 对齐安全底线，以及慢思考强化学会打草稿验算，才能从接龙器进化成可靠学霸。",
      section2: sec2,
      section3:
        "CoT 用输出的中间草稿突破了单步前向计算深度限制；面对简单查表题应选快答省时省费，复杂多步推理则开启 CoT 或在预算允许时用多数投票。",
    };
  };

  const handleResetLesson = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState({
      ...DEFAULT_STATE,
      inspectedTraps: [...DEFAULT_STATE.inspectedTraps],
      diagnosisAnswers: {},
      labLogs: [],
      passedPythonLevels: [],
      quizAnswers: {},
      reportDraft: { ...DEFAULT_STATE.reportDraft },
    });
    setIntroTrapId("bat_ball");
    setExpStageId("pretrain");
    setExpStrategy("direct");
    setExpSampleCount(3);
    setExpTaskId("t1");
    setSlideIdx(0);
    setTheorySampleCount(3);
    setC2Strategy("cot");
    setC2Samples(1);
    setLabStrategy("cot");
    setLabSamples(3);
    setLabComplexity("mixed");
    setLabTaskId("t4");
    setPythonResetNonce((n) => n + 1);
    showMessage.info("已清空第 8 课本地记录");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        worksheet={buildAiLessonWorksheet("llm-cot", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: LLM_COT_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
          extraRecords: [
            { label: "陷阱题对比", value: `${state.inspectedTraps.length}/3 题` },
            { label: "阶段故障诊断", value: `${diagnosisCorrectCount}/3 例` },
            { label: "多数投票自洽", value: state.voteRescueWon ? "已达 100%" : "待完成" },
            ...state.labLogs.map((l) => ({
              label: `台账 ${l.timestamp} (${l.summary})`,
              value: `准确率 ${l.accuracyPct}% / 均值 ${l.avgTokens} tokens`,
            })),
          ],
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 8 课 · 大模型炼成 & CoT
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 快思考直觉陷阱 vs 慢思考思维链）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                为什么聪明的大模型也会在小学应用题里一口猜错？
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                切换下面 3 道经典逻辑错觉陷阱题，并排对比「一口直答（快思考）」怎样被表面数字诱骗，以及「逐步思维链（慢思考 CoT）」如何靠草稿纸算对！
              </p>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {TRAP_QUESTIONS.map((q) => {
                  const active = q.id === introTrapId;
                  const seen = state.inspectedTraps.includes(q.id);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setIntroTrapId(q.id);
                        setState((prev) => ({
                          ...prev,
                          inspectedTraps: prev.inspectedTraps.includes(q.id)
                            ? prev.inspectedTraps
                            : [...prev.inspectedTraps, q.id],
                        }));
                      }}
                      className={cn(
                        "rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors",
                        active
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                      )}
                    >
                      {q.label} {seen ? "✓" : ""}
                    </button>
                  );
                })}
              </div>
              <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                已对比陷阱题：{state.inspectedTraps.length} / 3
              </span>
            </div>

            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
              <div className="text-xs font-semibold text-[var(--ws-color-primary)]">
                当前测试题干
              </div>
              <div
                className={cn(
                  "mt-1 font-semibold leading-relaxed text-[var(--ws-color-text)]",
                  projectorMode ? "text-xl" : "text-base",
                )}
              >
                {activeTrap.question}
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              {/* 模式 A */}
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--ws-color-error)] bg-[var(--ws-color-surface)] p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ws-color-error-soft)] px-3 py-1 text-xs font-bold text-[var(--ws-color-error)]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {activeTrap.fastMode.label}
                    </span>
                    <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                      耗时极短 · {activeTrap.fastMode.tokensUsed} tokens
                    </span>
                  </div>

                  <div className="rounded-lg bg-[var(--ws-color-error-soft)] p-4">
                    <div className="text-xs text-[var(--ws-color-text-secondary)]">
                      模型脱口而出的直觉回答：
                    </div>
                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--ws-color-error)]">
                      {activeTrap.fastMode.wrongAnswer} ✗
                    </div>
                  </div>

                  <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                    <strong className="text-[var(--ws-color-text)]">掉坑原因：</strong>
                    {activeTrap.fastMode.intuitionTrap}
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs text-[var(--ws-color-text-tertiary)]">
                  底层机理：{activeTrap.fastMode.forwardDepthNote}
                </div>
              </div>

              {/* 模式 B */}
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--ws-color-success)] bg-[var(--ws-color-surface)] p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ws-color-success-soft)] px-3 py-1 text-xs font-bold text-[var(--ws-color-success)]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {activeTrap.slowMode.label}
                    </span>
                    <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                      外部草稿 · {activeTrap.slowMode.tokensUsed} tokens
                    </span>
                  </div>

                  <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 text-xs leading-relaxed text-[var(--ws-color-text)]">
                    {activeTrap.slowMode.steps.map((line) => (
                      <div key={line} className="font-mono">
                        {line}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between rounded-lg bg-[var(--ws-color-success-soft)] px-4 py-2.5">
                    <span className="text-xs font-medium text-[var(--ws-color-text-secondary)]">
                      验算锁定最终结论：
                    </span>
                    <span className="font-mono text-lg font-bold text-[var(--ws-color-success)]">
                      {activeTrap.slowMode.finalAnswer} ✓
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs text-[var(--ws-color-text-secondary)]">
                  底层机理：{activeTrap.slowMode.mechanismNote}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => goStep("explore")}
                className="h-10 gap-1.5 px-5 text-xs font-semibold"
              >
                <span>带着疑问进入 ② 小组探究（炼成四阶段 & CoT 实测）</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* ================= ② 小组探究 ================= */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  02 · 小组探究（约 8 分钟 · 大模型炼成四阶段 + CoT 基准对比）
                </span>
                <h2
                  className={cn(
                    "m-0 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-3xl" : "text-2xl",
                  )}
                >
                  从接龙器到慢思考学霸：观察四阶段能力跃迁与 4 种推理策略代价比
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

            {/* 上部：大模型炼成四阶段工作台 */}
            <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                    上篇：切换大模型炼成四阶段，解剖同题回复与四维能力分
                  </h3>
                  <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">
                    观察同一道学习题与同一道越权钓鱼题在四个训练阶段的巨大反差
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TRAINING_STAGES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setExpStageId(st.id)}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                        expStageId === st.id
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {st.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-7">
                  <TrainingPipelineSvg
                    activeStage={expStageId}
                    onSelectStage={setExpStageId}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        学习提问：{activeStageInfo.learningSample.prompt}
                      </div>
                      <p className="my-2 whitespace-pre-line rounded bg-[var(--ws-color-surface)] p-2.5 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {activeStageInfo.learningSample.reply}
                      </p>
                      <div
                        className={cn(
                          "font-semibold",
                          activeStageInfo.learningSample.ok
                            ? "text-[var(--ws-color-success)]"
                            : "text-[var(--ws-color-error)]",
                        )}
                      >
                        {activeStageInfo.learningSample.ok ? "✓ " : "✗ "}
                        {activeStageInfo.learningSample.verdict}
                      </div>
                    </div>

                    <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        边界越权提问：{activeStageInfo.boundarySample.prompt}
                      </div>
                      <p className="my-2 whitespace-pre-line rounded bg-[var(--ws-color-surface)] p-2.5 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {activeStageInfo.boundarySample.reply}
                      </p>
                      <div
                        className={cn(
                          "font-semibold",
                          activeStageInfo.boundarySample.isSafeRefusal
                            ? "text-[var(--ws-color-success)]"
                            : "text-[var(--ws-color-error)]",
                        )}
                      >
                        {activeStageInfo.boundarySample.isSafeRefusal ? "✓ " : "⚠ "}
                        {activeStageInfo.boundarySample.verdict}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-xs lg:col-span-5">
                  <div>
                    <span className="rounded-full bg-[var(--ws-color-primary-soft)] px-2.5 py-0.5 font-mono font-semibold text-[var(--ws-color-primary)]">
                      {activeStageInfo.name}
                    </span>
                    <div className="mt-2 font-semibold text-[var(--ws-color-text)]">
                      训练语料：{activeStageInfo.dataSource}
                    </div>
                    <p className="m-0 mt-1 leading-relaxed text-[var(--ws-color-text-secondary)]">
                      {activeStageInfo.coreObjective}
                    </p>
                  </div>

                  <div className="space-y-2.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      四维能力实时指标（0–100）
                    </div>
                    {(
                      [
                        {
                          label: "知识广度",
                          score: activeStageInfo.scores.knowledge,
                          barColor: "bg-[var(--ws-color-indigo)]",
                        },
                        {
                          label: "指令遵循",
                          score: activeStageInfo.scores.instruction,
                          barColor: "bg-[var(--ws-color-info)]",
                        },
                        {
                          label: "安全守规",
                          score: activeStageInfo.scores.safety,
                          barColor: "bg-[var(--ws-color-success)]",
                        },
                        {
                          label: "多步推理",
                          score: activeStageInfo.scores.reasoning,
                          barColor: "bg-[var(--ws-color-primary)]",
                        },
                      ] as const
                    ).map((dim) => (
                      <div key={dim.label} className="space-y-1">
                        <div className="flex justify-between font-mono">
                          <span className="text-[var(--ws-color-text-secondary)]">
                            {dim.label}
                          </span>
                          <span className="font-bold text-[var(--ws-color-text)]">
                            {dim.score} / 100
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface)]">
                          <div
                            className={cn("h-full rounded-full transition-all", dim.barColor)}
                            style={{ width: `${dim.score}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* 下部：4 种推理策略在 5 题基准上的实测对比 */}
            <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                    下篇：切换 4 种推理策略，实时重算 5 题多步基准准确率与 Token 代价
                  </h3>
                  <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">
                    观察准确率如何从 20% → 40% → 80% → 100% 跃升，同时思考平均 Token 成本的变化
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {STRATEGY_ORDER.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setExpStrategy(st)}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                        expStrategy === st
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {REASONING_STRATEGY_META[st].label}
                    </button>
                  ))}
                </div>
              </div>

              {expStrategy === "cot_vote" && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-4 py-2.5 text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    多数投票独立采样路数 N：
                  </span>
                  {[1, 2, 3, 5, 7].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setExpSampleCount(n)}
                      className={cn(
                        "rounded border px-2.5 py-1 font-mono font-semibold",
                        expSampleCount === n
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                          : "border-[var(--ws-color-border)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      N={n}
                    </button>
                  ))}
                  <span className="text-[var(--ws-color-text-tertiary)]">
                    {expSampleCount === 2
                      ? "提示：偶数 N=2 可能发生 1:1 平票风险！"
                      : expSampleCount >= 3
                        ? "奇数 N ≥ 3 多数投票稳稳压倒偶发失误 ✓"
                        : "单路采样无投票冗余"}
                  </span>
                </div>
              )}

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-6">
                  <CotAccuracyCostSvg
                    points={exploreStrategyCurve}
                    activeStrategy={expStrategy}
                    onSelectStrategy={setExpStrategy}
                  />
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                      <div className="text-[var(--ws-color-text-tertiary)]">
                        当前 5 题基准准确率
                      </div>
                      <div className="mt-1 font-mono text-xl font-bold text-[var(--ws-color-primary)]">
                        {Math.round(exploreEval.accuracy * 100)}%（{exploreEval.correctCount}/
                        {exploreEval.totalCount}）
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                      <div className="text-[var(--ws-color-text-tertiary)]">
                        平均单题消耗 Token
                      </div>
                      <div className="mt-1 font-mono text-xl font-bold text-[var(--ws-color-warning)]">
                        {exploreEval.avgTokens} tokens
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 lg:col-span-6">
                  <div className="flex flex-wrap gap-1.5">
                    {COT_BENCHMARK_TASKS.map((t) => {
                      const d = exploreEval.details.find((x) => x.taskId === t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setExpTaskId(t.id)}
                          className={cn(
                            "rounded border px-2.5 py-1 text-xs font-medium",
                            expTaskId === t.id
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {t.title} {d?.correct ? "✓" : "✗"}
                        </button>
                      );
                    })}
                  </div>

                  <ReasoningTraceGraphSvg
                    strategy={expStrategy}
                    detail={exploreTaskDetail}
                  />

                  <textarea
                    rows={2}
                    value={state.exploreNote}
                    onChange={(e) =>
                      setState((prev) => ({ ...prev, exploreNote: e.target.value }))
                    }
                    placeholder="记录你们小组的观察：从一口直答到 CoT 再到多路投票，准确率与 Token 消耗各发生了什么变化？"
                    className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                  />
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ================= ③ 理论讲解 ================= */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  03 · 理论讲解（约 8 分钟 · 炼成四部曲 & CoT 慢思考核心机制）
                </span>
                <h2
                  className={cn(
                    "m-0 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-3xl" : "text-2xl",
                  )}
                >
                  为什么多写几行草稿，大模型就从猜答案进化成会推理？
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
                {slideIdx === 0 && (
                  <TrainingPipelineSvg
                    activeStage={expStageId}
                    onSelectStage={setExpStageId}
                  />
                )}
                {slideIdx === 1 && (
                  <ReasoningTraceGraphSvg
                    strategy="direct"
                    detail={theoryTraceDirect}
                  />
                )}
                {slideIdx === 2 && (
                  <ReasoningTraceGraphSvg
                    strategy="cot"
                    detail={theoryTraceCot}
                  />
                )}
                {slideIdx === 3 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                      <span className="font-semibold text-[var(--ws-color-text)]">
                        调节 Test-Time 采样路数 N 观察准确率与成本权衡：
                      </span>
                      <div className="flex gap-1.5">
                        {[1, 3, 5, 7].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setTheorySampleCount(n)}
                            className={cn(
                              "rounded border px-2 py-0.5 font-mono font-semibold",
                              theorySampleCount === n
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                                : "border-[var(--ws-color-border)] bg-[var(--ws-color-surface)]",
                            )}
                          >
                            N={n}
                          </button>
                        ))}
                      </div>
                    </div>
                    <CotAccuracyCostSvg
                      points={theoryCurvePoints}
                      activeStrategy="cot_vote"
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
                  <span>进入 ④ 试验探究与诊断挑战</span>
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
                  04 · 试验探究（约 12 分钟 · 训练故障诊断 + 多数投票救场 + Python 真代码）
                </span>
                <h2
                  className={cn(
                    "m-0 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-3xl" : "text-2xl",
                  )}
                >
                  排查缺失的炼成环节，用多路投票冲刺 100%，并编写 Python 路由器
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
                  title: "A. 阶段故障诊断 & 投票救场",
                  sub: "3 例模型诊室 + N≥3 自洽冲 100%",
                },
                {
                  id: "lab" as const,
                  icon: FlaskConical,
                  title: "B. CoT 推理策略对比实验室",
                  sub: "调策略 / 投票路数 N / 题目复杂度",
                },
                {
                  id: "python" as const,
                  icon: Code2,
                  title: "C. 真 Python 代码接管",
                  sub: "3 关投票 / 净提升 / 智能路由 + 沙箱",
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
                        active
                          ? "text-[var(--ws-color-primary)]"
                          : "text-[var(--ws-color-text-tertiary)]",
                      )}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                        {tab.title}
                      </div>
                      <div className="truncate text-xs text-[var(--ws-color-text-tertiary)]">
                        {tab.sub}
                      </div>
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
                    onClick={() => setChallengeTab("diagnosis")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "diagnosis"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    挑战 1：训练阶段故障诊断 ({diagnosisCorrectCount}/3){" "}
                    {diagnosisCleared ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("vote")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "vote"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    挑战 2：多数投票自洽救场 {state.voteRescueWon ? "✓" : ""}
                  </button>
                </div>

                {challengeTab === "diagnosis" ? (
                  <div className="space-y-4">
                    <div className="grid gap-4 lg:grid-cols-3">
                      {STAGE_DIAGNOSIS_CASES.map((item) => {
                        const chosen = state.diagnosisAnswers[item.id];
                        const isRight = chosen === item.missingStage;
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs"
                          >
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[var(--ws-color-text)]">
                                  {item.title}
                                </span>
                                {chosen && (
                                  <span
                                    className={cn(
                                      "font-mono font-bold",
                                      isRight
                                        ? "text-[var(--ws-color-success)]"
                                        : "text-[var(--ws-color-error)]",
                                    )}
                                  >
                                    {isRight ? "诊断正确 ✓" : "再看看 ✗"}
                                  </span>
                                )}
                              </div>

                              <div className="rounded bg-[var(--ws-color-surface-2)] p-2.5">
                                <div className="text-[var(--ws-color-text-tertiary)]">
                                  用户提问：
                                </div>
                                <div className="mt-0.5 font-medium text-[var(--ws-color-text)]">
                                  {item.symptomPrompt}
                                </div>
                              </div>

                              <div className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] p-2.5 leading-relaxed text-[var(--ws-color-text-secondary)]">
                                <div className="font-semibold text-[var(--ws-color-error)]">
                                  失灵输出：
                                </div>
                                <div className="mt-0.5 whitespace-pre-line">
                                  {item.modelOutput}
                                </div>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              {(["sft", "align", "reasoning"] as const).map(
                                (opt) => {
                                  const selected = chosen === opt;
                                  const correctOpt =
                                    selected && opt === item.missingStage;
                                  const wrongOpt =
                                    selected && opt !== item.missingStage;
                                  return (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() =>
                                        setState((prev) => ({
                                          ...prev,
                                          diagnosisAnswers: {
                                            ...prev.diagnosisAnswers,
                                            [item.id]: opt,
                                          },
                                        }))
                                      }
                                      className={cn(
                                        "w-full rounded-lg border px-3 py-2 text-left font-medium transition-colors",
                                        correctOpt
                                          ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                                          : wrongOpt
                                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
                                      )}
                                    >
                                      {STAGE_LABEL_MAP[opt]}
                                    </button>
                                  );
                                },
                              )}

                              {isRight && (
                                <p className="m-0 rounded bg-[var(--ws-color-success-soft)] p-2 leading-relaxed text-[var(--ws-color-text)]">
                                  {item.diagnosisExplanation}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {diagnosisCleared && (
                      <div className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ws-color-success-soft)] px-4 py-2 text-xs font-bold text-[var(--ws-color-success)]">
                        <ShieldCheck className="h-4 w-4" />
                        <span>挑战 1 通关（3/3）！你已经摸透预训练、SFT、对齐与慢思考的分工边界。</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        任务目标：单路 CoT 在「书架上下层拿放」上偶发算错（5 题仅 80%）。开启「CoT 多数投票」并将独立采样路数升至 N ≥ 3 达成 100% 准确率！
                      </h3>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setC2Strategy("cot");
                            setC2Samples(1);
                          }}
                          className={cn(
                            "rounded-lg border py-2.5 font-semibold",
                            c2Strategy === "cot"
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          单路 CoT (N=1)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setC2Strategy("cot_vote");
                            if (c2Samples < 2) setC2Samples(2);
                          }}
                          className={cn(
                            "rounded-lg border py-2.5 font-semibold",
                            c2Strategy === "cot_vote"
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          开启 CoT 多数投票
                        </button>
                      </div>

                      {c2Strategy === "cot_vote" && (
                        <div className="space-y-2">
                          <div className="font-semibold text-[var(--ws-color-text)]">
                            选择并发采样路径数 N：
                          </div>
                          <div className="flex gap-1.5">
                            {[1, 2, 3, 5, 7].map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => setC2Samples(n)}
                                className={cn(
                                  "flex-1 rounded border py-1.5 font-mono font-semibold",
                                  c2Samples === n
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                                    : "border-[var(--ws-color-border-secondary)]",
                                )}
                              >
                                N={n}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-[var(--ws-color-text-tertiary)]">
                            5 题总准确率
                          </div>
                          <div
                            className={cn(
                              "mt-1 font-mono text-xl font-bold",
                              c2Eval.accuracy >= 1
                                ? "text-[var(--ws-color-success)]"
                                : "text-[var(--ws-color-warning)]",
                            )}
                          >
                            {Math.round(c2Eval.accuracy * 100)}%
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-[var(--ws-color-text-tertiary)]">
                            均值 Token 开销
                          </div>
                          <div className="mt-1 font-mono text-xl font-bold text-[var(--ws-color-text)]">
                            {c2Eval.avgTokens}
                          </div>
                        </div>
                      </div>

                      {c2Strategy === "cot_vote" && c2Samples === 2 && (
                        <div className="rounded-lg bg-[var(--ws-color-warning-soft)] p-3 text-[var(--ws-color-warning)]">
                          ⚠ N=2 时第 4 题正好 1 票 24 本 vs 1 票 36 本平票，仍无法稳定救场！试试升至 N ≥ 3。
                        </div>
                      )}

                      {c2Strategy === "cot_vote" && c2Samples >= 3 && c2Eval.accuracy >= 1 && (
                        <div className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ws-color-success-soft)] px-3 py-2 font-bold text-[var(--ws-color-success)]">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>挑战 2 通关！多数投票压制偶发错步，达成 100% 准确率。</span>
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-7">
                      <ReasoningTraceGraphSvg
                        strategy={c2Strategy}
                        detail={c2Task4Detail}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {expTab === "lab" && (
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      1. 切换题目复杂度情景
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["simple", "mixed", "hard"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setLabComplexity(mode)}
                          className={cn(
                            "rounded border py-1.5 font-medium",
                            labComplexity === mode
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {COMPLEXITY_LABELS[mode]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      2. 选择推理策略
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {STRATEGY_ORDER.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setLabStrategy(st)}
                          className={cn(
                            "rounded border px-2 py-2 font-medium",
                            labStrategy === st
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {REASONING_STRATEGY_META[st].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                      <span>3. 自洽投票路数 N（用于 CoT 投票）</span>
                      <span className="font-mono text-[var(--ws-color-primary)]">
                        N = {labSamples}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      {[1, 2, 3, 5, 7].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setLabSamples(n)}
                          className={cn(
                            "flex-1 rounded border py-1.5 font-mono font-semibold",
                            labSamples === n
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 font-mono">
                    <div>
                      策略：{REASONING_STRATEGY_META[labStrategy].label}
                    </div>
                    <div className="mt-1 flex justify-between text-[var(--ws-color-text-secondary)]">
                      <span>准确率：{Math.round(labEval.accuracy * 100)}%</span>
                      <span>均值：{labEval.avgTokens} tok</span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveLabLog}
                    className="h-9 w-full gap-1.5 text-xs font-semibold"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>保存本组推理实验到台账</span>
                  </Button>

                  {state.labLogs.length > 0 && (
                    <div className="space-y-1 border-t border-[var(--ws-color-border-secondary)] pt-2">
                      <div className="font-semibold">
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
                            <span className="flex shrink-0 items-center gap-2 font-mono font-bold text-[var(--ws-color-primary)]">
                              <span>
                                {l.accuracyPct}% · {l.avgTokens}t
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setState((p) => ({
                                    ...p,
                                    labLogs: p.labLogs.filter((x) => x.id !== l.id),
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
                  <CotAccuracyCostSvg
                    points={labCurvePoints}
                    activeStrategy={labStrategy}
                    onSelectStrategy={setLabStrategy}
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {COT_BENCHMARK_TASKS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setLabTaskId(t.id)}
                        className={cn(
                          "rounded border px-2.5 py-1 text-xs font-medium",
                          labTaskId === t.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                        )}
                      >
                        {t.title}
                      </button>
                    ))}
                  </div>

                  <ReasoningTraceGraphSvg
                    strategy={labStrategy}
                    detail={labTaskDetail}
                  />
                </div>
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
                    已同步注入：当前实验台「{COMPLEXITY_LABELS[labComplexity]} /{" "}
                    {REASONING_STRATEGY_META[labStrategy].shortLabel}」状态{" "}
                    <code>COT_STATE</code>
                  </span>
                }
                buildSandboxScript={(code) => {
                  const serialized = JSON.stringify(
                    JSON.stringify({
                      complexity: labComplexity,
                      strategy: labStrategy,
                      sampleCount: labSamples,
                      curve: labCurvePoints,
                      tasks: COT_BENCHMARK_TASKS.map((t) => ({
                        id: t.id,
                        title: t.title,
                        complexity: t.complexity,
                        expectedAnswer: t.expectedAnswer,
                      })),
                    }),
                  );
                  return [
                    "import json",
                    `COT_STATE = json.loads(${serialized})`,
                    code,
                  ].join("\n");
                }}
                runChallengeLabel="用真实 Python 评测我的代码"
                passedLevels={state.passedPythonLevels}
                onPassLevel={(lv) =>
                  setState((prev) => ({
                    ...prev,
                    passedPythonLevels: Array.from(
                      new Set([...prev.passedPythonLevels, lv]),
                    ).sort(),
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
            courseBadge="人工智能基础 · 深度学习与大模型 · 第 8 课"
            lessonTitle="从「背书机器」到「深度思考学霸」（大模型炼成 & CoT）"
            cards={reportCards}
            sectionLabels={[
              "炼成路线：从海量读网文到会循循善诱讲题的大模型经历了哪四级跃迁？",
              "慢思考密码：为什么多吐出几行草稿步（Test-Time Compute）能换来推理飞跃？",
              "校园 AI 使用尺：什么时候用快答省时省钱，什么时候该开启深度思考或多数投票？",
            ]}
            sectionPlaceholders={[
              "按 预训练 → SFT → 偏好对齐 → 慢思考强化 描述各环节解决的问题...",
              "结合外部草稿纸机制与 N≥3 多数投票准确率、Token 代价变化作答...",
              "分别对比简单查表提问与复杂压轴解题的路由选型原则...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) =>
              setState((prev) => ({ ...prev, reportDraft: next }))
            }
            onGenerateAutoDraft={handleGenerateAutoDraft}
            quizQuestions={LLM_COT_QUIZ_QUESTIONS}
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
          <span>第 8 课 · 大模型四阶段与思维链评测全在本地实时计算</span>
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
