import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  Code2,
  FlaskConical,
  Gamepad2,
  Lightbulb,
  RotateCcw,
  Sparkles,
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
import { AgentDualEngineBar } from "../AgentDualEngineBar";
import { buildAgentsLessonWorksheet } from "../agentsWorksheets";
import { ReflectionLoopSvg, ReflectionScoreCurveSvg } from "./ReflectionCanvas";
import {
  REFLECTION_QUIZ_QUESTIONS,
  RUBRIC_ITEMS,
  simulateReflectionLoop,
  type ReflectionLabLog,
  type ReflectionTaskId,
  type RubricItemKey,
} from "./reflectionEngine";
import { useLessonStep, usePersistedLessonState } from "../../../../classroom/useLessonSession";

interface ReflectionLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "agents_classroom_reflection_v1";

const CORE_QUESTION =
  "同样一份草稿，让大模型对照质检清单挑刺重写 2 轮就能从 58 分升到 92 分——自我反思（Reflection）为什么有效，又该在第几轮早停才最划算？";

interface PersistedReflectionState {
  introCompareSeen: boolean;
  exploreNote: string;
  challenge1Won: boolean;
  challenge2Won: boolean;
  labLogs: ReflectionLabLog[];
  bestScoreSeen?: number;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedReflectionState = {
  introCompareSeen: false,
  exploreNote: "",
  challenge1Won: false,
  challenge2Won: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

const THEORY_DIFF_ROUNDS = [
  {
    round: 0,
    label: "R0 初稿 · 58 分",
    diff: "空泛口号：缺校园案例、缺三段结构、无行动公约。",
  },
  {
    round: 1,
    label: "R1 一轮修订 · 80 分 (+22)",
    diff: "+ 补「图书馆 RAG 问答」实例与两段对比；仍缺可执行公约。",
  },
  {
    round: 2,
    label: "R2 二轮精修 · 92 分 (+12)",
    diff: "+ 按「效率—核验—倡议」重构并补齐公约，结构与约束全达标。",
  },
  {
    round: 3,
    label: "R3 三轮过润 · 93 分 (+1)",
    diff: "~ 仅替换近义词，多耗 75 Tokens 却只换 +1 分（边际递减）。",
  },
];

export const ReflectionLesson: React.FC<ReflectionLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [projectorMode, setProjectorMode] = useState(false);
  const [state, setState] = usePersistedLessonState(STORAGE_KEY, DEFAULT_STATE);
  const [pythonResetNonce, setPythonResetNonce] = useState(0);

  // Step 1 导入对比：0 轮直出 vs 2 轮反思
  const [introRounds, setIntroRounds] = useState<number>(0);

  // Step 2 探究工作台
  const [exploreTaskId, setExploreTaskId] = useState<ReflectionTaskId>("essay");
  const [exploreRounds, setExploreRounds] = useState<number>(2);
  const [exploreRubrics, setExploreRubrics] = useState<RubricItemKey[]>([
    "facts",
    "structure",
    "constraints",
    "tone",
  ]);
  const [exploreStopThreshold, setExploreStopThreshold] = useState<number>(90);

  // Step 3 4页交互课件状态
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryCriticMode, setTheoryCriticMode] = useState<"self_bias" | "rubric_critic">("rubric_critic");
  const [theoryDiffRound, setTheoryDiffRound] = useState(2);
  const [theoryFeedbackMode, setTheoryFeedbackMode] = useState<"soft" | "assert">("assert");
  const [theoryEarlyPreset, setTheoryEarlyPreset] = useState<78 | 90 | 98>(90);

  // Step 4 三大模块与闯关参数
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"c1" | "c2">("c1");

  const [c1Rounds, setC1Rounds] = useState<number>(0);
  const [c1Rubrics, setC1Rubrics] = useState<RubricItemKey[]>(["tone"]);

  const [c2StopThreshold, setC2StopThreshold] = useState<number>(98);

  // Step 4B 实验室
  const [labTaskId, setLabTaskId] = useState<ReflectionTaskId>("code");
  const [labTopic, setLabTopic] = useState("面向高一同学的校园安全 AI 倡议");
  const [labRounds, setLabRounds] = useState<number>(2);
  const [labRubrics, setLabRubrics] = useState<RubricItemKey[]>([
    "facts",
    "structure",
    "constraints",
    "tone",
  ]);
  const [labStopThreshold, setLabStopThreshold] = useState<number>(90);

  const scrollRef = useRef<HTMLDivElement>(null);
  const logSeqRef = useRef(0);

  const [step, goStep] = useLessonStep(initialStep, onChangeStepUrl, (next, subTab) => {
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpMode(subTab);
    }
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  });

  const toggleRubric = (list: RubricItemKey[], key: RubricItemKey): RubricItemKey[] =>
    list.includes(key) ? list.filter((k) => k !== key) : [...list, key];

  const introSim = useMemo(
    () =>
      simulateReflectionLoop({
        taskId: "essay",
        rounds: introRounds,
        enabledRubrics: ["facts", "structure", "constraints", "tone"],
        stopThreshold: 100,
      }),
    [introRounds],
  );

  const exploreSim = useMemo(
    () =>
      simulateReflectionLoop({
        taskId: exploreTaskId,
        rounds: exploreRounds,
        enabledRubrics: exploreRubrics,
        stopThreshold: exploreStopThreshold,
      }),
    [exploreTaskId, exploreRounds, exploreRubrics, exploreStopThreshold],
  );

  const c1Sim = useMemo(
    () =>
      simulateReflectionLoop({
        taskId: "essay",
        rounds: c1Rounds,
        enabledRubrics: c1Rubrics,
        stopThreshold: 100,
      }),
    [c1Rounds, c1Rubrics],
  );

  const c2Sim = useMemo(
    () =>
      simulateReflectionLoop({
        taskId: "essay",
        rounds: 3,
        enabledRubrics: ["facts", "structure", "constraints", "tone"],
        stopThreshold: c2StopThreshold,
      }),
    [c2StopThreshold],
  );

  const c1LiveWin = c1Sim.finalScore >= 90;
  const c2LiveWin = c2Sim.stoppedEarly && c2Sim.executedRounds === 2;

  useEffect(() => {
    if (step !== "experiment") return;
    if (c1LiveWin && !state.challenge1Won) {
      setState((prev) => ({
        ...prev,
        challenge1Won: true,
        bestScoreSeen: Math.max(prev.bestScoreSeen ?? 0, c1Sim.finalScore),
      }));
      showMessage.success("闯关 1 通关！靠明确质检清单与 2 轮反思把作品从 58 分拉升到 90+ 分");
    }
  }, [step, c1LiveWin, c1Sim.finalScore, state.challenge1Won]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c2LiveWin && !state.challenge2Won) {
      setState((prev) => ({ ...prev, challenge2Won: true }));
      showMessage.success(`闯关 2 通关！门槛 ${c2StopThreshold} 分在第 2 轮达标早停，省下冗余第 3 轮开销`);
    }
  }, [step, c2LiveWin, c2StopThreshold, state.challenge2Won]);

  const labSim = useMemo(
    () =>
      simulateReflectionLoop({
        taskId: labTaskId,
        rounds: labRounds,
        enabledRubrics: labRubrics,
        stopThreshold: labStopThreshold,
        customTopic: labTopic,
      }),
    [labTaskId, labRounds, labRubrics, labStopThreshold, labTopic],
  );

  const handleRecordLabLog = () => {
    logSeqRef.current += 1;
    const entry: ReflectionLabLog = {
      id: `log-${Date.now()}-${logSeqRef.current}`,
      summary: `${labTaskId === "code" ? "代码防呆" : "校园作文"} · 清单 ${labRubrics.length} 项 · 实跑 ${labSim.executedRounds} 轮 · ${labSim.totalTokenCost}t -> ${labSim.finalScore} 分`,
      finalScore: labSim.finalScore,
      executedRounds: labSim.executedRounds,
      stoppedEarly: labSim.stoppedEarly,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 8),
      bestScoreSeen: Math.max(prev.bestScoreSeen ?? 0, labSim.finalScore),
    }));
    showMessage.success("已记录本轮反思实验分数与消耗");
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((log) => {
        const rubricMatch = /清单\s*(\d+)\s*项/.exec(log.summary);
        const tokenMatch = /(\d+)t/.exec(log.summary);
        return {
          id: log.id,
          label: log.summary.split(" -> ")[0] || log.summary,
          metrics: [
            { label: "终稿评分", value: log.finalScore, unit: " 分", decimals: 0, higherBetter: true },
            { label: "实跑轮次", value: log.executedRounds, unit: " 轮", decimals: 0, higherBetter: false },
            { label: "清单项数", value: rubricMatch ? Number(rubricMatch[1]) : 0, unit: " 项", decimals: 0 },
            {
              label: "Token 消耗",
              value: tokenMatch ? Number(tokenMatch[1]) : 45 + log.executedRounds * 60,
              unit: "t",
              decimals: 0,
              higherBetter: false,
            },
          ],
        };
      }),
    [state.labLogs],
  );

  const handleResetLesson = () => {
    setState(DEFAULT_STATE);
    localStorage.removeItem(STORAGE_KEY);
    setIntroRounds(0);
    setExploreTaskId("essay");
    setExploreRounds(2);
    setExploreRubrics(["facts", "structure", "constraints", "tone"]);
    setExploreStopThreshold(90);
    setSlideIdx(0);
    setTheoryCriticMode("rubric_critic");
    setTheoryDiffRound(2);
    setTheoryFeedbackMode("assert");
    setTheoryEarlyPreset(90);
    setExpMode("game");
    setChallengeTab("c1");
    setC1Rounds(0);
    setC1Rubrics(["tone"]);
    setC2StopThreshold(98);
    setLabTaskId("code");
    setLabTopic("面向高一同学的校园安全 AI 倡议");
    setLabRounds(2);
    setLabRubrics(["facts", "structure", "constraints", "tone"]);
    setLabStopThreshold(90);
    setPythonResetNonce((n) => n + 1);
    goStep("intro");
    showMessage.success("已重置第 6 课《自我反思（Reflection）》全部进度与代码编辑器");
  };

  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "编写质检找茬器 critique_draft",
        goal: "遍历清单 required_points，把初稿 draft 中尚未出现的要点依次收集返回。",
        targetHint:
          "思路①：用成员判断检查清单里的当前要点 pt 是否未包含在草稿字符串 draft 中，把漏掉的要点筛进列表。",
        blankCode: `def critique_draft(draft, required_points):
    # 提示：找出 required_points 中没有出现在 draft 里的要点并按顺序返回列表
    missing = [pt for pt in required_points if ___]
    return missing`,
        solutionCode: `def critique_draft(draft, required_points):
    # 提示：找出 required_points 中没有出现在 draft 里的要点并按顺序返回列表
    missing = [pt for pt in required_points if pt not in draft]
    return missing`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "draft0 = '人工智能很有用，大家要用好它。'",
            "req0 = ['人工智能', '校园案例', '行动公约']",
            "req0_snap = list(req0)",
            "res = critique_draft(draft0, req0)",
            "assert req0 == req0_snap, '严禁原地修改输入列表 required_points'",
            "assert res == ['校园案例', '行动公约'], f'应找出缺失两项, 实际: {res}'",
            "res_full = critique_draft('含校园案例与行动公约及人工智能总结', req0)",
            "assert res_full == [], f'全部要点都命中时应返回空列表 [], 实际: {res_full}'",
            "res_other = critique_draft('实验数据完整', ['实验数据', '边界测试', '结论'])",
            "assert res_other == ['边界测试', '结论'], f'新稿件缺失检查有误, 实际: {res_other}'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_1:', json.dumps({'missing': res}, ensure_ascii=False))",
          ].join("\n"),
      },
      {
        level: 2,
        title: "编写迭代净提分计算器 reflection_score_gain",
        goal: "输入多轮反思分数列表 scores（如 [58, 80, 92]），返回总提分；不足 2 个数返回 0。",
        targetHint:
          "思路①：先检查分数列表元素个数是否不足 2 项以兜底返回 0；思路②：用负索引取最后一轮分数减去首轮初稿分数算出净增益。",
        blankCode: `def reflection_score_gain(scores):
    # 提示：少于 2 个分数返回 0；否则用最后一轮分数减去第 0 版初稿分数
    if ___:
        return 0
    return ___`,
        solutionCode: `def reflection_score_gain(scores):
    # 提示：少于 2 个分数返回 0；否则用最后一轮分数减去第 0 版初稿分数
    if len(scores) < 2:
        return 0
    return scores[-1] - scores[0]`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert reflection_score_gain([]) == 0, '空列表 [] 应安全返回 0'",
            "assert reflection_score_gain([58]) == 0, '只有一个初稿时净增量为0'",
            "g = reflection_score_gain([58, 80, 92])",
            "assert g == 34, f'58升到92应净涨34分, 实际: {g}'",
            "g_nonmono = reflection_score_gain([70, 90, 85])",
            "assert g_nonmono == 15, f'应按末轮减首轮(85-70=15)计算, 实际: {g_nonmono}'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_2:', json.dumps({'gain': g, 'nonmono': g_nonmono}, ensure_ascii=False))",
          ].join("\n"),
      },
      {
        level: 3,
        title: "编写达标早停调度器 run_reflection_loop",
        goal: "遍历各轮分数 scores（第 0 项为初稿），从第 1 轮起只要 score >= threshold 就立即早停返回。",
        targetHint:
          "思路①：同时满足「已进入至少第 1 轮反思（跳过第 0 版初稿）」与「本轮得分达到或超过门槛」；思路②：触发早停时把状态标志置为布尔真值。",
        blankCode: `def run_reflection_loop(scores, threshold):
    # 填空：从第 1 轮起判断是否达到早停门槛，并设置对应的早停布尔状态
    for idx, sc in enumerate(scores):
        if ___:
            return {"round": idx, "score": sc, "stopped_early": ___}
    return {"round": len(scores) - 1, "score": scores[-1], "stopped_early": False}`,
        solutionCode: `def run_reflection_loop(scores, threshold):
    # 提示：遇到 idx >= 1 且 sc >= threshold 即刻触发早停并标记 stopped_early 为 True
    for idx, sc in enumerate(scores):
        if idx >= 1 and sc >= threshold:
            return {"round": idx, "score": sc, "stopped_early": True}
    return {"round": len(scores) - 1, "score": scores[-1], "stopped_early": False}`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "early = run_reflection_loop([58, 80, 92, 93], 90)",
            "assert early == {'round': 2, 'score': 92, 'stopped_early': True}, f'应在第2轮92分早停, 实际: {early}'",
            "eq = run_reflection_loop([58, 90, 93], 90)",
            "assert eq == {'round': 1, 'score': 90, 'stopped_early': True}, f'sc == threshold(90) 边界也应在第1轮早停, 实际: {eq}'",
            "skip_r0 = run_reflection_loop([92, 95], 90)",
            "assert skip_r0 == {'round': 1, 'score': 95, 'stopped_early': True}, f'第0轮初稿不应触发早停，必须从 idx>=1 开始, 实际: {skip_r0}'",
            "full = run_reflection_loop([58, 80, 88], 95)",
            "assert full == {'round': 2, 'score': 88, 'stopped_early': False}, f'未达95分应跑完全程, 实际: {full}'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_3:', json.dumps({'early': early, 'eq': eq, 'full': full}, ensure_ascii=False))",
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "sync-curve",
        label: "带入当前实验室反思轮次算性价比",
        code: [
          "# 已由运行环境自动注入 STEPS 与 STOP_THRESHOLD",
          "for i, item in enumerate(STEPS):",
          "    delta = 0 if i == 0 else item['score'] - STEPS[i - 1]['score']",
          "    print(f\"第 {item['round']} 版 -> 分数 {item['score']} (+{delta}分) | 本轮耗 {item['tokens']} Tokens\")",
        ].join("\n"),
      },
      {
        id: "code-test-critic",
        label: "真实用异常边界用例充当 Critic 审代码",
        code: [
          "def buggy_avg(nums): return sum(nums) / len(nums)",
          "def fixed_avg(nums): return round(sum(nums) / len(nums), 2) if nums else 0.0",
          "for fn_name, fn in [('一遍直出 buggy_avg', buggy_avg), ('反思修正 fixed_avg', fixed_avg)]:",
          "    try:",
          "        print(fn_name, '对 [] 结果 =>', fn([]))",
          "    except Exception as exc:",
          "        print(fn_name, '被 Critic 单测抓出异常 =>', type(exc).__name__)",
        ].join("\n"),
      },
      {
        id: "early-stop-sweep",
        label: "扫描不同早停门槛 78/85/90/95 的省流对比",
        code: [
          "# 模拟完整 4 轮得分轨迹，对比不同早停门槛停在哪一轮、省多少 Token",
          "full_curve = [(0, 58, 45), (1, 80, 60), (2, 92, 65), (3, 93, 75)]",
          "max_cost = sum(t for _, _, t in full_curve)",
          "for th in [78, 85, 90, 95]:",
          "    cost, stop_r, stop_sc = 0, 0, 58",
          "    for r, sc, tk in full_curve:",
          "        cost += tk",
          "        stop_r, stop_sc = r, sc",
          "        if r >= 1 and sc >= th:",
          "            break",
          "    print(f'门槛={th}分 -> 停在 R{stop_r} ({stop_sc}分) | 总耗 {cost}t (比跑满省 {max_cost - cost}t)')",
        ].join("\n"),
      },
    ],
    [],
  );

  const quizDoneCount = REFLECTION_QUIZ_QUESTIONS.filter(
    (q) => state.quizAnswers[q.id] === q.answer,
  ).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "直出 vs 自检对比",
      value: state.introCompareSeen ? "已完成对比 ✓" : "待对比",
      sub: `探究 ${exploreRounds} 轮 · 清单 ${exploreRubrics.length} 项 -> ${exploreSim.finalScore} 分`,
      highlight: state.introCompareSeen,
      jumpStep: "intro",
      jumpLabel: !state.introCompareSeen ? "去体验" : undefined,
    },
    {
      label: "清单提分与早停双关",
      value: state.challenge1Won && state.challenge2Won ? "双关通关" : state.challenge1Won || state.challenge2Won ? "通关 1/2" : "待完成",
      sub: `提分≥90：${state.challenge1Won ? "已通关" : "待练"} · R2 早停：${state.challenge2Won ? "已通关" : "待练"}`,
      highlight: state.challenge1Won && state.challenge2Won,
      jumpStep: "experiment",
      jumpSubTab: "game",
      jumpLabel: !(state.challenge1Won && state.challenge2Won) ? "去闯关" : undefined,
    },
    {
      label: "自我反思实验台账",
      value: `${state.labLogs.length} 条记录`,
      sub:
        state.bestScoreSeen !== undefined
          ? `最高质检评分：${state.bestScoreSeen} 分`
          : "在实验室记录多轮得分曲线",
      highlight: state.labLogs.length > 0,
      jumpStep: "experiment",
      jumpSubTab: "lab",
      jumpLabel: state.labLogs.length === 0 ? "去实验" : undefined,
    },
    {
      label: "Python 自检早停编程",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "缺失找茬 · 提分计算 · 达标早停",
      highlight: state.passedPythonLevels.length === 3,
      jumpStep: "experiment",
      jumpSubTab: "python",
      jumpLabel: state.passedPythonLevels.length < 3 ? "去编程" : undefined,
    },
  ];

  const worksheet = buildAgentsLessonWorksheet("reflection", {
    draft: state.reportDraft,
    cards: reportCards,
    passedPythonLevels: state.passedPythonLevels,
    quizCorrect: quizDoneCount,
    quizTotal: REFLECTION_QUIZ_QUESTIONS.length,
    quizAnswered: Object.keys(state.quizAnswers).length,
    extraRecords: [
      {
        label: "探究得分情况",
        value: `清单 ${exploreRubrics.length} 项 · ${exploreRounds} 轮 -> ${exploreSim.finalScore} 分`,
      },
      ...state.labLogs.map((l) => ({ label: l.summary, value: `${l.finalScore} 分` })),
    ],
  });

  const latestIntroSnap = introSim.snapshots[introSim.snapshots.length - 1];

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col bg-[var(--ws-color-bg)]",
        projectorMode && "text-base",
      )}
    >
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((p) => !p)}
        coreQuestion={CORE_QUESTION}
        worksheet={worksheet}
        rightSlot={
          <span className="hidden items-center gap-1 rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-0.5 text-xs text-[var(--ws-color-text-secondary)] sm:inline-flex">
            <BookmarkCheck className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>
              L6 自我反思 · 通关 {(state.challenge1Won ? 1 : 0) + (state.challenge2Won ? 1 : 0)}/2 · 测验{" "}
              {quizDoneCount}/5
            </span>
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        {/* 01 情境导入 */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                01 · 情境导入（约 5 分钟 · 一遍直出 58 分 vs 自检重写 92 分）
              </span>
              <h1
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                第 6 课《交作业前先自检：给自己挑刺重写（Reflection）》
              </h1>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                  先切换反思轮次，看左侧文稿与右侧提分曲线变化：
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIntroRounds(0);
                    setState((p) => ({ ...p, introCompareSeen: true }));
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    introRounds === 0
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                  )}
                >
                  0 轮反思：一遍直出直接交卷（58 分）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIntroRounds(2);
                    setState((p) => ({ ...p, introCompareSeen: true }));
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    introRounds === 2
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  开启 2 轮质检清单反思精修（92 分）
                </button>
              </div>
              <ConceptTipPopover
                label="术语速查"
                title="什么是 Reflection（自我反思）？"
                align="right"
              >
                <p className="m-0">
                  <strong>Actor（写初稿）→ Critic（按 Rubric 挑刺）→ Revisor（定向重写）</strong>：把「写」与「审」拆成不同角色，按清单逐条排雷。
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  净提分：<MathFormula tex="\Delta \text{Score} = S_k - S_0" />。
                </p>
              </ConceptTipPopover>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    {latestIntroSnap.stageLabel}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-[var(--ws-color-text-secondary)]">
                      <MathFormula tex={`\\Delta S = +${introSim.scoreGain}`} />
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-mono font-bold",
                        latestIntroSnap.score >= 90
                          ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                      )}
                    >
                      质量评分：{latestIntroSnap.score} / 100
                    </span>
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] p-3.5 text-sm leading-relaxed text-[var(--ws-color-text)]">
                  {latestIntroSnap.draftText}
                </div>
                <div className="space-y-1 text-xs text-[var(--ws-color-text-secondary)]">
                  <div className="font-semibold text-[var(--ws-color-text)]">审稿人批评与动作日志：</div>
                  <ul className="m-0 list-disc space-y-1 pl-4">
                    {latestIntroSnap.critiqueNotes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-6">
                <ReflectionScoreCurveSvg
                  sim={introSim}
                  enabledRubrics={["facts", "structure", "constraints", "tone"]}
                  stopThreshold={90}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={() => goStep("explore")} className="gap-1.5">
                进入 02 小组探究：质检 Rubric 清单 × 轮次边际效应台
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 02 小组探究 */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                02 · 小组探究（约 7 分钟 · 任务切换 × 质检清单勾选 × 达标早停工作台）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-2xl" : "text-xl",
                )}
              >
                调节质检清单、反思轮次与早停门槛，观察得分拐点与边际递减
              </h2>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 text-xs">
              <aside className="space-y-4 lg:col-span-5">
                <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">1. 选择任务场景</div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: "essay" as const, label: "校园 AI 倡议演讲稿" },
                      { id: "code" as const, label: "Python 均分统计函数" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setExploreTaskId(t.id)}
                        className={cn(
                          "rounded-md border px-2.5 py-2 font-medium",
                          exploreTaskId === t.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      2. 勾选审稿人自检标准（Rubric）
                    </div>
                    <ConceptTipPopover label="权重说明" title="各项 Rubric 提分贡献" variant="tip" align="right">
                      <ul className="m-0 list-none space-y-1 p-0">
                        <li>• <strong>关键论据与边界</strong>：R1 +8 分 / R2 +4 分</li>
                        <li>• <strong>逻辑分层结构</strong>：R1 +7 分 / R2 +3 分</li>
                        <li>• <strong>字数与格式约束</strong>：R1 +5 分 / R2 +3 分</li>
                        <li>• <strong>语言润色</strong>：R1 +2 分 / R2 +2 分</li>
                      </ul>
                    </ConceptTipPopover>
                  </div>
                  <div className="space-y-1.5">
                    {RUBRIC_ITEMS.map((r) => {
                      const active = exploreRubrics.includes(r.key);
                      return (
                        <button
                          key={r.key}
                          type="button"
                          onClick={() => setExploreRubrics((prev) => toggleRubric(prev, r.key))}
                          className={cn(
                            "w-full rounded-md border px-3 py-2 text-left",
                            active
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                          )}
                        >
                          <div className="flex justify-between font-semibold">
                            <span>{r.label}</span>
                            <span>{active ? "已启用 ✓" : "未勾选"}</span>
                          </div>
                          <div className="font-normal text-[var(--ws-color-text-tertiary)]">
                            {r.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span>反思最大轮次：{exploreRounds} 轮</span>
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-[var(--ws-color-primary)]">
                      <span>早停</span>
                      <MathFormula tex={`\\theta_{\\text{stop}} = ${exploreStopThreshold}`} />
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    value={exploreRounds}
                    onChange={(e) => setExploreRounds(Number(e.target.value))}
                    aria-label="探究页反思轮次"
                    className="w-full accent-[var(--ws-color-primary)]"
                  />
                  <input
                    type="range"
                    min={75}
                    max={98}
                    step={1}
                    value={exploreStopThreshold}
                    onChange={(e) => setExploreStopThreshold(Number(e.target.value))}
                    aria-label="探究页早停门槛"
                    className="w-full accent-[var(--ws-color-indigo)]"
                  />
                  <textarea
                    rows={2}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记下：第 1～2 轮能涨几分？跑到第 3 轮还划算吗？"
                    aria-label="探究心得记录"
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] p-2 text-xs"
                  />
                </div>
              </aside>

              <div className="space-y-4 lg:col-span-7">
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <ReflectionScoreCurveSvg
                    sim={exploreSim}
                    enabledRubrics={exploreRubrics}
                    stopThreshold={exploreStopThreshold}
                  />
                </div>
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <ReflectionLoopSvg
                    executedRounds={exploreSim.executedRounds}
                    stoppedEarly={exploreSim.stoppedEarly}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-between">
              <Button type="button" variant="outline" onClick={() => goStep("intro")} className="gap-1.5">
                <ArrowLeft className="h-4 w-4" />
                返回导入对比
              </Button>
              <Button type="button" onClick={() => goStep("theory")} className="gap-1.5">
                进入 03 理论讲解：自我反思四步闭环法则
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 03 理论讲解 */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                03 · 理论讲解（约 8 分钟 · 从一遍蒙写到可控收敛的自检系统）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                Actor-Critic-Revisor 自检闭环与达标早停原理
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "写的人不兼裁判" },
                  { id: 1, num: "02", title: "逐轮 Diff 演进" },
                  { id: 2, num: "03", title: "软自检 vs 单测" },
                  { id: 3, num: "04", title: "早停门槛决策" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIdx(s.id)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                      slideIdx === s.id
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                    )}
                  >
                    <span className="font-mono font-bold">{s.num}</span>
                    <span>{s.title}</span>
                  </button>
                ))}
              </div>
            </header>

            {slideIdx === 0 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[var(--ws-color-indigo)]">1. 分工解耦 · 写的人不兼裁判</div>
                    <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      切换自检方式：为什么「自己随便看看」不如「Rubric 铁面挑刺」？
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ConceptTipPopover
                      label="为什么会自我偏袒？"
                      title="Self-Bias vs Rubric Critic"
                      variant="tip"
                      align="right"
                    >
                      <p className="m-0">
                        <strong>无清单自检</strong>：模型顺着刚写完的句子惯性打高分，只改错别字，缺案例与边界漏洞全漏掉。
                      </p>
                      <p className="m-0">
                        <strong>清单挑刺</strong>：把 Actor（写）与 Critic（审）解耦，对照 Rubric 逐条扣分，2 轮即从 58 分拉到 92 分。
                      </p>
                    </ConceptTipPopover>
                    <button
                      type="button"
                      onClick={() => setTheoryCriticMode("self_bias")}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 font-medium",
                        theoryCriticMode === "self_bias"
                          ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      无清单自我安慰（Self-Bias）
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheoryCriticMode("rubric_critic")}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 font-medium",
                        theoryCriticMode === "rubric_critic"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      按 Rubric 审稿挑刺（Critic）
                    </button>
                  </div>
                </div>
                {theoryCriticMode === "self_bias" ? (
                  <div className="rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-4 space-y-1">
                    <div className="font-semibold text-[var(--ws-color-error)]">
                      空泛自检：「整体写得很好，无需大改」（仅 +2 分）
                    </div>
                    <p className="m-0 text-[var(--ws-color-text)]">
                      缺检查维度时模型只微调词句，漏掉案例与边界硬伤。
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-4 space-y-1">
                    <div className="font-semibold text-[var(--ws-color-primary)]">
                      结构化挑刺：「缺案例 (-8) · 缺三段框架 (-7) · 缺行动公约 (-5)」
                    </div>
                    <p className="m-0 text-[var(--ws-color-text)]">
                      Actor 写作、Critic 照单挑刺、Revisor 定向修补，2 轮即可升至 92 分。
                    </p>
                  </div>
                )}
                <MathFormulaCard
                  label="反思净提分与 Rubric 累加公式"
                  tex="\Delta \text{Score} = S_k - S_0 = \sum_{r=1}^{k} \sum_{i \in \mathcal{R}} w_{i,r}"
                  plainExplain="最终净提分等于第 k 轮得分减去初稿 58 分，也就是每一轮命中质检清单维度的提分权重之和。"
                  legend={[
                    { tex: "\\Delta \\text{Score}", meaning: "反思全过程的净提分（如 92 - 58 = +34 分）" },
                    { tex: "S_0,\\; S_k", meaning: "第 0 版直出初稿分与第 k 轮精修得分" },
                    { tex: "\\mathcal{R}", meaning: "当前启用的 Rubric 质检维度集合" },
                    { tex: "w_{i,r}", meaning: "第 i 项质检标准在第 r 轮带来的提分权重" },
                  ]}
                />
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[var(--ws-color-primary)]">2. 边际收益递减观察</div>
                    <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      点击切换 58 → 80 → 92 → 93 逐轮改动 Diff
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {THEORY_DIFF_ROUNDS.map((item) => (
                      <button
                        key={item.round}
                        type="button"
                        onClick={() => setTheoryDiffRound(item.round)}
                        className={cn(
                          "rounded border px-2.5 py-1 font-mono font-semibold",
                          theoryDiffRound === item.round
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        R{item.round}
                      </button>
                    ))}
                  </div>
                </div>
                <MathFormulaCard
                  label="单轮边际提分性价比"
                  tex="\eta_r = \frac{S_r - S_{r-1}}{\text{Tokens}_r} \quad (\eta_1 \approx 0.37 > \eta_2 \approx 0.18 \gg \eta_3 \approx 0.013)"
                  plainExplain="每消耗 1 个 Token 换回的分数涨幅随轮次急剧下降：前 2 轮最值钱，第 3 轮几乎白烧费用。"
                  legend={[
                    { tex: "\\eta_r", meaning: "第 r 轮反思的单位 Token 提分效率" },
                    { tex: "S_r - S_{r-1}", meaning: "本轮相对上一轮的分数净增（R1:+22, R2:+12, R3:+1）" },
                    { tex: "\\text{Tokens}_r", meaning: "本轮反思消耗的 Token 开销（R1:60, R2:65, R3:75）" },
                  ]}
                />
                <div className="grid gap-3 md:grid-cols-2">
                  {THEORY_DIFF_ROUNDS.map((item) => (
                    <div
                      key={item.round}
                      className={cn(
                        "rounded-lg border p-3.5 space-y-1",
                        theoryDiffRound === item.round
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      <div className="font-mono font-semibold text-[var(--ws-color-text)]">{item.label}</div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">{item.diff}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[var(--ws-color-primary)]">3. 清单锚定与可验证反馈</div>
                    <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      文字靠 Rubric，写代码更要靠真实{" "}
                      <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">assert</code>{" "}
                      单测当 Critic
                    </h3>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setTheoryFeedbackMode("soft")}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 font-medium",
                        theoryFeedbackMode === "soft"
                          ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      主观肉眼软自检
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheoryFeedbackMode("assert")}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 font-medium",
                        theoryFeedbackMode === "assert"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      <code className="font-mono">assert</code> 单元测试硬反馈
                    </button>
                  </div>
                </div>
                {theoryFeedbackMode === "soft" ? (
                  <div className="rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-error)]">
                      肉眼盲区：看似公式正确，遇空列表直接线上崩溃
                    </div>
                    <pre className="m-0 whitespace-pre-wrap font-mono text-[var(--ws-color-text)]">
                      {`def avg(scores): return sum(scores) / len(scores)\n# Critic 只看字面觉得“公式很简洁”，放行后遇到 scores=[] 立刻触发 ZeroDivisionError！`}
                    </pre>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-primary)]">
                      真实执行报错回传给 Revisor：指哪改哪，零幻觉修补边界
                    </div>
                    <pre className="m-0 whitespace-pre-wrap font-mono text-[var(--ws-color-text)]">
                      {`assert avg([]) == 0.0  --> 抛出 ZeroDivisionError!\n-> Revisor 收到真实堆栈后立刻补上：if not scores: return 0.0`}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {slideIdx === 3 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[var(--ws-color-text)]">4. 及时收敛 · 达标早停决策器</div>
                    <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      在「78 / 90 / 98」三档门槛中点击比较早停轮次与 Token 成本
                    </h3>
                  </div>
                  <div className="flex gap-2">
                    {([78, 90, 98] as const).map((th) => (
                      <button
                        key={th}
                        type="button"
                        onClick={() => setTheoryEarlyPreset(th)}
                        className={cn(
                          "rounded-lg border px-3 py-1.5 font-mono font-semibold",
                          theoryEarlyPreset === th
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        门槛 {th} 分
                      </button>
                    ))}
                  </div>
                </div>
                <MathFormulaCard
                  label="达标早停（Early Stopping）判定式"
                  tex="\text{EarlyStop}(r) \iff (r \ge 1) \land \bigl(S_r \ge \theta_{\text{stop}}\bigr)"
                  plainExplain="跳过第 0 版初稿，从第 1 轮反思起，只要当前得分达到或超过预设门槛，立刻停机交卷省掉后续开销。"
                  legend={[
                    { tex: "r", meaning: "当前完成的反思轮次（必须 ≥ 1 才参与早停判定）" },
                    { tex: "S_r", meaning: "第 r 轮质检评分" },
                    { tex: "\\theta_{\\text{stop}}", meaning: "预设的早停分数门槛（工程黄金区间 81～92 分）" },
                  ]}
                />
                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 leading-relaxed text-[var(--ws-color-text)]">
                  {theoryEarlyPreset === 78 && (
                    <span>
                      <strong>门槛 78 分（过低）：</strong>R1 达 80 分即早停，省 140t 但丢了 R2 结构精修与行动公约。
                    </span>
                  )}
                  {theoryEarlyPreset === 90 && (
                    <span>
                      <strong>门槛 90 分（推荐拐点）：</strong>R2 达 92 分 ≥ 90 分立即早停，拿下优秀档并省下 R3 的 75 Tokens！
                    </span>
                  )}
                  {theoryEarlyPreset === 98 && (
                    <span>
                      <strong>门槛 98 分（过高）：</strong>R2 的 92 分未达线，被迫多跑 R3 耗 75 Tokens 却只涨 +1 分。
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => (slideIdx > 0 ? setSlideIdx(slideIdx - 1) : goStep("explore"))}
                className="h-9 gap-1.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {slideIdx > 0 ? "上一页原理" : "返回探究工作台"}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => (slideIdx < 3 ? setSlideIdx(slideIdx + 1) : goStep("experiment"))}
                className="h-9 gap-1.5 text-xs font-semibold"
              >
                {slideIdx < 3 ? "下一页原理" : "进入 04 试验探究：双关提分挑战与 Python 代码反思"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* 04 试验探究 */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                04 · 试验探究（约 15 分钟 · 清单提分挑战 + 反思实验室 + 真 Python 代码接管）
              </span>
              <div className="grid gap-3 md:grid-cols-3">
                {[
                  {
                    id: "game" as const,
                    icon: Gamepad2,
                    label: "A. 双关反思提分闯关",
                    sub: "初稿 58 冲上 90+ 与设门槛第 2 轮早停",
                  },
                  {
                    id: "lab" as const,
                    icon: FlaskConical,
                    label: "B. 文本/代码反思实验室",
                    sub: "自定主题与 Rubric 清单 + 双引擎",
                  },
                  {
                    id: "python" as const,
                    icon: Code2,
                    label: "C. 真 Python 代码接管",
                    sub: "3 关找茬/提分/早停 + 浏览器 Python",
                  },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = expMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setExpMode(m.id)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                        active
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-text)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                          active
                            ? "bg-[var(--ws-color-primary)] text-white"
                            : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--ws-color-text)]">
                          {m.label}
                        </span>
                        <span className="block truncate text-xs text-[var(--ws-color-text-tertiary)]">
                          {m.sub}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </header>

            {expMode === "game" && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setChallengeTab("c1")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "c1"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                    )}
                  >
                    关卡 1：配齐质检清单，从 58 分跨入 ≥ 90 分优秀档 {state.challenge1Won && "✓"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("c2")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "c2"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                    )}
                  >
                    关卡 2：调低早停门槛省掉低效第 3 轮（92 分收手） {state.challenge2Won && "✓"}
                  </button>
                </div>

                {challengeTab === "c1" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          目标：组合 Rubric 清单并调节轮次，让终稿冲破 <strong>90 分</strong>
                        </div>
                        <ConceptTipPopover
                          label="通关提示"
                          title="怎么让初稿 58 分突破 90 分？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            只勾「语言润色」2 轮最多涨 4 分；补齐「关键论据」「逻辑分层」「字数格式」三项硬指标并跑 2 轮，即可拉升到 92 分！
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                        <span>
                          目标：<MathFormula tex="S_k \ge 90" />
                        </span>
                        <span>
                          净提分：<MathFormula tex={`\\Delta S = +${c1Sim.scoreGain}`} />
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {RUBRIC_ITEMS.map((r) => {
                          const on = c1Rubrics.includes(r.key);
                          return (
                            <button
                              key={r.key}
                              type="button"
                              onClick={() => setC1Rubrics((prev) => toggleRubric(prev, r.key))}
                              className={cn(
                                "flex w-full justify-between rounded border px-3 py-1.5 font-medium",
                                on
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                              )}
                            >
                              <span>{r.label}</span>
                              <span>{on ? "已勾选 ✓" : "未勾选"}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-between pt-1">
                        <span>反思轮次</span>
                        <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                          {c1Rounds} 轮
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={1}
                        value={c1Rounds}
                        onChange={(e) => setC1Rounds(Number(e.target.value))}
                        aria-label="关卡 1 反思轮次"
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                      <div
                        className={cn(
                          "rounded-lg border p-3",
                          c1LiveWin
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c1LiveWin
                          ? `闯关 1 已达成！总分 ${c1Sim.finalScore} 分，较初稿净涨 +${c1Sim.scoreGain} 分。`
                          : `当前终稿得分：${c1Sim.finalScore} 分（${c1Rubrics.length}/${RUBRIC_ITEMS.length} 项 · ${c1Rounds} 轮），距 90 分还差 ${Math.max(0, 90 - c1Sim.finalScore)} 分。`}
                      </div>
                    </div>
                    <div className="space-y-3 lg:col-span-7">
                      <ReflectionScoreCurveSvg
                        sim={c1Sim}
                        enabledRubrics={c1Rubrics}
                        stopThreshold={90}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          目标：调节早停门槛，让模型刚好在第 2 轮（92 分）达标收手
                        </div>
                        <ConceptTipPopover
                          label="门槛提示"
                          title="早停门槛应该卡在哪两个分数之间？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            看右侧曲线：第 1 轮为 80 分，第 2 轮为 92 分。设在{" "}
                            <MathFormula tex="80 < \theta_{\text{stop}} \le 92" /> 区间，就能跨过 R1 并在 R2 准时早停。
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                        <span>早停区间：</span>
                        <MathFormula tex="S_1(80) < \theta_{\text{stop}} \le S_2(92)" />
                      </div>
                      <div className="flex justify-between">
                        <span>早停分数门槛</span>
                        <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                          {c2StopThreshold} 分
                        </span>
                      </div>
                      <input
                        type="range"
                        min={75}
                        max={98}
                        step={1}
                        value={c2StopThreshold}
                        onChange={(e) => setC2StopThreshold(Number(e.target.value))}
                        aria-label="关卡 2 早停门槛"
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                      <div
                        className={cn(
                          "rounded-lg border p-3",
                          c2LiveWin
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c2LiveWin
                          ? `闯关 2 已达成！R2 达 92 分（≥ ${c2StopThreshold}）立即早停，省下 R3 的 75 Tokens！`
                          : c2Sim.stoppedEarly && c2Sim.executedRounds === 1
                            ? `门槛 ${c2StopThreshold} 分偏低，第 1 轮（80 分）就提前停了——请把门槛调高到 80 与 92 之间。`
                            : `已跑满 ${c2Sim.executedRounds} 轮（耗 ${c2Sim.totalTokenCost}t，未早停）——调低门槛到 R1 与 R2 分数之间。`}
                      </div>
                    </div>
                    <div className="space-y-3 lg:col-span-7">
                      <ReflectionScoreCurveSvg
                        sim={c2Sim}
                        enabledRubrics={["facts", "structure", "constraints", "tone"]}
                        stopThreshold={c2StopThreshold}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {expMode === "lab" && (
              <div className="space-y-4 text-xs">
                <div className="grid gap-6 lg:grid-cols-12">
                <aside className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="font-semibold text-[var(--ws-color-text)]">1. 自定反思实验条件</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLabTaskId("essay")}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          labTaskId === "essay"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        校园演讲稿
                      </button>
                      <button
                        type="button"
                        onClick={() => setLabTaskId("code")}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          labTaskId === "code"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        Python 统计代码
                      </button>
                    </div>
                    {labTaskId === "essay" && (
                      <input
                        type="text"
                        value={labTopic}
                        onChange={(e) => setLabTopic(e.target.value)}
                        aria-label="自定义作文主题"
                        className="h-8 w-full rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 text-xs"
                      />
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {RUBRIC_ITEMS.map((r) => (
                        <button
                          key={r.key}
                          type="button"
                          onClick={() => setLabRubrics((prev) => toggleRubric(prev, r.key))}
                          className={cn(
                            "rounded border px-2 py-1 font-medium",
                            labRubrics.includes(r.key)
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                          )}
                        >
                          {r.label.slice(0, 4)}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span>轮次 {labRounds} ·</span>
                        <MathFormula tex={`\\theta_{\\text{stop}} = ${labStopThreshold}`} />
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={1}
                        value={labRounds}
                        onChange={(e) => setLabRounds(Number(e.target.value))}
                        className="w-28 accent-[var(--ws-color-primary)]"
                        aria-label="实验室反思轮次"
                      />
                    </div>
                    <input
                      type="range"
                      min={75}
                      max={98}
                      step={1}
                      value={labStopThreshold}
                      onChange={(e) => setLabStopThreshold(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-indigo)]"
                      aria-label="实验室早停门槛"
                    />
                    <Button type="button" size="sm" onClick={handleRecordLabLog} className="h-8 w-full gap-1.5 text-xs font-semibold">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      记台账（{labSim.finalScore} 分 · {labSim.executedRounds} 轮）
                    </Button>
                  </div>

                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      实验台账（{state.labLogs.length}）
                    </div>
                    {state.labLogs.length === 0 ? (
                      <p className="mt-1 m-0 text-[var(--ws-color-text-tertiary)]">
                        点击「记台账」，数据将自动写入课末汇报卡片。
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1 pl-4 text-[var(--ws-color-text-secondary)]">
                        {state.labLogs.map((log) => (
                          <li key={log.id}>{log.summary}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </aside>

                <div className="space-y-4 lg:col-span-7">
                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <ReflectionScoreCurveSvg
                      sim={labSim}
                      enabledRubrics={labRubrics}
                      stopThreshold={labStopThreshold}
                    />
                  </div>

                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="font-semibold text-[var(--ws-color-text)]">各轮演进快照：</div>
                    {labSim.snapshots.map((sn) => (
                      <div key={sn.round} className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="flex justify-between font-semibold text-[var(--ws-color-primary)]">
                          <span>{sn.stageLabel}</span>
                          <span>{sn.score} 分</span>
                        </div>
                        <pre className="mt-1 m-0 whitespace-pre-wrap font-mono text-xs text-[var(--ws-color-text-secondary)]">
                          {sn.draftText}
                        </pre>
                      </div>
                    ))}
                  </div>

                  <AgentDualEngineBar
                    lessonLabel="第 6 课 · 自我反思 Critic-Revisor 双引擎实测"
                    defaultPrompt={`请担任严谨的审稿人，针对以下初稿提出 3 条具体可修改缺陷并重写为一版 90 分以上作品：\n${labSim.snapshots[0].draftText}`}
                    offlineAnswer={labSim.snapshots[labSim.snapshots.length - 1].draftText}
                  />
                </div>
                </div>

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="反思轮次 × 清单项数 × 早停控制变量对照（任选两组看 Δ 变化）"
                  emptyHint="改变质检清单项数、最大反思轮次或早停门槛后再点击「记台账」，即可自动计算评分、轮次与 Token 消耗的 Δ 差值。"
                />
              </div>
            )}

            {expMode === "python" && (
              <PythonArenaShell
                key={pythonResetNonce}
                helperName="agent_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo={
                  <>
                    已安全注入{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                      STEPS（{labSim.snapshots.length} 条） / STOP_THRESHOLD={labStopThreshold}
                    </code>
                  </>
                }
                buildSandboxScript={(userCode) => {
                  const tracePayload = JSON.stringify(
                    labSim.snapshots.map((s) => ({
                      round: s.round,
                      score: s.score,
                      tokens: s.tokenCost,
                    })),
                  );
                  return [
                    "import json",
                    `STEPS = json.loads(${JSON.stringify(tracePayload)})`,
                    `STOP_THRESHOLD = ${labStopThreshold}`,
                    userCode,
                  ].join("\n");
                }}
                runChallengeLabel="运行并评测我的自我反思代码"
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

        {/* 05 小组汇报 */}
        {step === "report" && (
          <ReportStepShell
            courseBadge="高中信息技术选修 · AI 智能体课堂小组汇报"
            lessonTitle="《交作业前先自检：自我反思（Reflection）》"
            cards={reportCards}
            sectionLabels={[
              "核心启发：同样的大模型参数下，Reflection 是怎样把 58 分直出拉升到 92 分以上的？",
              "边际规律：第 1～2 轮与第 3 轮之后的提分变化有什么不同？该如何设置早停策略？",
              "可验证纠错：如果让 AI 写代码，用什么替代主观打分能最硬核地逼出 Bug？",
            ]}
            sectionPlaceholders={[
              "总结 Actor-Critic-Revisor 角色分离和质检 Rubric 清单的价值...",
              "对比实验曲线上 58 -> 80 -> 92 -> 93 的边际收益变化...",
              "写出自动化单元测试报错反馈给模型的原理...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={() => {
              const recentLogs =
                state.labLogs.length > 0
                  ? `实验台账已记录 ${state.labLogs.length} 组：${state.labLogs
                      .slice(0, 2)
                      .map((l) => l.summary)
                      .join("；")}`
                  : `当前实验室配置：${labTaskId === "code" ? "Python 统计代码" : "校园演讲稿"} · 清单 ${labRubrics.length} 项 · 最大 ${labRounds} 轮（早停门槛 ${labStopThreshold} 分），实跑 ${labSim.executedRounds} 轮得 ${labSim.finalScore} 分（总耗 ${labSim.totalTokenCost} Tokens）`;
              const sec1Data = [
                `步骤①直出 vs 2 轮反思对比${state.introCompareSeen ? "已完成" : "未完成"}`,
                `步骤②探究台：${exploreTaskId === "code" ? "Python 代码" : "校园演讲稿"} · 清单 ${exploreRubrics.length} 项 · ${exploreRounds} 轮，从 ${exploreSim.initialScore} 分升至 ${exploreSim.finalScore} 分（净涨 +${exploreSim.scoreGain} 分）`,
                `关卡 1（清单提分≥90）${state.challenge1Won ? "已通过" : "未通过"}`,
              ].join("；");
              const sec2Data = [
                `关卡 2（第 2 轮早停）${state.challenge2Won ? "已通过" : "未通过"}，当前关卡 2 门槛 ${c2StopThreshold} 分（实跑 ${c2Sim.executedRounds} 轮、耗 ${c2Sim.totalTokenCost} Tokens）`,
                recentLogs,
                state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
              ]
                .filter(Boolean)
                .join("；");
              const sec3Data = `Python 关卡（找茬/净提分/早停）已通过 ${state.passedPythonLevels.length}/3 关；当前实验室任务模式为「${labTaskId === "code" ? "Python 统计代码" : "校园演讲稿"}」（终稿 ${labSim.finalScore} 分）`;
              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={REFLECTION_QUIZ_QUESTIONS}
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
        <span>第 6 课 · 清单自检评分、Actor-Critic 反思迭代与达标早停全在本地实时推演</span>
        <div className="flex items-center gap-3">
          {state.exploreNote && (
            <span className="hidden items-center gap-1 text-[var(--ws-color-primary)] sm:inline-flex">
              <Lightbulb className="h-3 w-3" />
              已保存笔记
            </span>
          )}
          <button
            type="button"
            onClick={handleResetLesson}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)] hover:text-[var(--ws-color-text)]"
          >
            <RotateCcw className="h-3 w-3" />
            重置本课状态
          </button>
        </div>
      </footer>
    </div>
  );
};
