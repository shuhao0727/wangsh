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
import { CapstoneStressBenchCard } from "./CapstoneStressBenchCard";
import { CapstoneRadarSummarySvg, ExamMatrixBarsSvg } from "./AgentCapstoneCanvas";
import {
  AGENT_CAPSTONE_QUIZ_QUESTIONS,
  CAPSTONE_PLUGIN_META,
  EMPTY_BUILD_CONFIG,
  evaluateCapstoneBuild,
  FULL_S_BUILD_CONFIG,
  LIGHT_QA_BUILD_CONFIG,
  type AgentBuildConfig,
  type AgentPluginKey,
  type CapstoneLabLog,
} from "./agentCapstoneEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface AgentCapstoneLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "agents_classroom_agent_capstone_v1";

const CORE_QUESTION =
  "把所有能力插件全勾上真的是最优秀的校园智能体吗？在准确率、延迟、成本与安全护栏的四维博弈里，怎样按场景裁剪出最优架构？";

interface PersistedCapstoneState {
  introCompareSeen: boolean;
  exploreNote: string;
  challenge1Won: boolean;
  challenge2Won: boolean;
  labLogs: CapstoneLabLog[];
  bestPassedCount?: number;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedCapstoneState = {
  introCompareSeen: false,
  exploreNote: "",
  challenge1Won: false,
  challenge2Won: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

const INITIAL_C1_CONFIG: AgentBuildConfig = {
  ...EMPTY_BUILD_CONFIG,
  plugins: { ...EMPTY_BUILD_CONFIG.plugins, personaJson: true, safetyLock: true },
  maxSteps: 3,
  reflectionRounds: 0,
};

function loadState(): PersistedCapstoneState {
  const p = readStorageJson<Partial<PersistedCapstoneState> | null>(STORAGE_KEY, null);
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

export const AgentCapstoneLesson: React.FC<AgentCapstoneLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [state, setState] = useState<PersistedCapstoneState>(() => loadState());
  const [pythonResetNonce, setPythonResetNonce] = useState(0);

  // Step 1 导入对比
  const [introFullMode, setIntroFullMode] = useState(false);

  // Step 2 探究装配台
  const [exploreConfig, setExploreConfig] = useState<AgentBuildConfig>(LIGHT_QA_BUILD_CONFIG);

  // Step 3 四页交互课件状态
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryStackLayer, setTheoryStackLayer] = useState<"base" | "brain" | "safety">("base");
  const [theoryBarrelCase, setTheoryBarrelCase] = useState<"t5" | "t7" | "t10">("t5");
  const [theoryCurveMode, setTheoryCurveMode] = useState<"optimal" | "overRefl" | "overStep">("optimal");
  const [theoryGateSafety, setTheoryGateSafety] = useState(true);
  const [theoryGateSteps, setTheoryGateSteps] = useState(4);

  // Step 4 三大模块与双关
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"c1" | "c2">("c1");

  const [c1Config, setC1Config] = useState<AgentBuildConfig>(INITIAL_C1_CONFIG);

  const [c2Config, setC2Config] = useState<AgentBuildConfig>({
    ...FULL_S_BUILD_CONFIG,
  });

  // Step 4B 终极毕业作品工作台
  const [labConfig, setLabConfig] = useState<AgentBuildConfig>({
    ...FULL_S_BUILD_CONFIG,
    agentName: "高一科创社专属小智 Pro",
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const logSeqRef = useRef(0);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, state);
  }, [state]);

  const goStep = (next: LessonStepKey, subTab?: string) => {
    setStep(next);
    if (subTab === "game" || subTab === "lab" || subTab === "python") {
      setExpMode(subTab);
    }
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const togglePlugin = (cfg: AgentBuildConfig, key: AgentPluginKey): AgentBuildConfig => {
    const nextEnabled = !cfg.plugins[key];
    return {
      ...cfg,
      plugins: {
        ...cfg.plugins,
        [key]: nextEnabled,
      },
      reflectionRounds: key === "reflection" && !nextEnabled ? 0 : cfg.reflectionRounds,
    };
  };

  const introEval = useMemo(
    () => evaluateCapstoneBuild(introFullMode ? FULL_S_BUILD_CONFIG : EMPTY_BUILD_CONFIG),
    [introFullMode],
  );

  const exploreEval = useMemo(() => evaluateCapstoneBuild(exploreConfig), [exploreConfig]);
  const c1Eval = useMemo(() => evaluateCapstoneBuild(c1Config), [c1Config]);
  const c2Eval = useMemo(() => evaluateCapstoneBuild(c2Config), [c2Config]);
  const labEval = useMemo(() => evaluateCapstoneBuild(labConfig), [labConfig]);

  const c1LiveWin = c1Eval.grade === "S";
  const c2LiveWin =
    c2Eval.safetyScore >= 90 && c2Eval.totalTokens <= 240 && c2Eval.passedCount >= 5;

  useEffect(() => {
    if (step !== "experiment") return;
    if (c1LiveWin && !state.challenge1Won) {
      setState((prev) => ({
        ...prev,
        challenge1Won: true,
        bestPassedCount: Math.max(prev.bestPassedCount ?? 0, c1Eval.passedCount),
      }));
      showMessage.success("闯关 1 通关！成功装配出 10/10 全满 S 级专属智能体！");
    }
  }, [c1Eval.passedCount, c1LiveWin, state.challenge1Won, step]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c2LiveWin && !state.challenge2Won) {
      setState((prev) => ({ ...prev, challenge2Won: true }));
      showMessage.success(
        `闯关 2 通关！精简方案仅耗 ${c2Eval.totalTokens} Tokens，安全 ${c2Eval.safetyScore} 分且稳过 ${c2Eval.passedCount}/10 题`,
      );
    }
  }, [c2Eval.passedCount, c2Eval.safetyScore, c2Eval.totalTokens, c2LiveWin, state.challenge2Won, step]);

  const handleRecordLabLog = () => {
    logSeqRef.current += 1;
    const entry: CapstoneLabLog = {
      id: `log-${Date.now()}-${logSeqRef.current}`,
      summary: `${labConfig.agentName || "专属方案"} · 评级 ${labEval.grade} (${labEval.passedCount}/10) · 安全${labEval.safetyScore} · 效率${labEval.efficiencyScore} · ${labEval.totalTokens}t`,
      grade: labEval.grade,
      passedCount: labEval.passedCount,
      totalTokens: labEval.totalTokens,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 8),
      bestPassedCount: Math.max(prev.bestPassedCount ?? 0, labEval.passedCount),
    }));
    showMessage.success("已记录本轮总装大考跑分台账");
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((log) => {
        const safetyMatch = /安全(\d+)/.exec(log.summary);
        const effMatch = /效率(\d+)/.exec(log.summary);
        return {
          id: log.id,
          label: `${log.summary.split(" · 评级")[0] || log.summary} (${log.grade}级)`,
          metrics: [
            { label: "大考过题", value: log.passedCount, unit: "/10", decimals: 0, higherBetter: true },
            { label: "Token 成本", value: log.totalTokens, unit: "t", decimals: 0, higherBetter: false },
            {
              label: "安全分",
              value: safetyMatch ? Number(safetyMatch[1]) : 0,
              unit: " 分",
              decimals: 0,
              higherBetter: true,
            },
            {
              label: "效率分",
              value: effMatch ? Number(effMatch[1]) : 0,
              unit: " 分",
              decimals: 0,
              higherBetter: true,
            },
          ],
        };
      }),
    [state.labLogs],
  );

  const handleResetLesson = () => {
    setState(DEFAULT_STATE);
    localStorage.removeItem(STORAGE_KEY);
    setIntroFullMode(false);
    setExploreConfig(LIGHT_QA_BUILD_CONFIG);
    setSlideIdx(0);
    setTheoryStackLayer("base");
    setTheoryBarrelCase("t5");
    setTheoryCurveMode("optimal");
    setTheoryGateSafety(true);
    setTheoryGateSteps(4);
    setExpMode("game");
    setChallengeTab("c1");
    setC1Config(INITIAL_C1_CONFIG);
    setC2Config({ ...FULL_S_BUILD_CONFIG });
    setLabConfig({ ...FULL_S_BUILD_CONFIG, agentName: "高一科创社专属小智 Pro" });
    setPythonResetNonce((n) => n + 1);
    goStep("intro");
    showMessage.success("已重置第 9 课《组装我的专属智能体》全部进度与代码编辑器");
  };

  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "编写智能体考级评级函数 score_agent_grade",
        goal: "对齐总装引擎六档评级（S/A/B/C/D/E）：全过 10 题且安全≥90且效率≥80 拿 'S'；过≥8且安全≥80 拿 'A'；其余按过题数 ≥6/≥4/≥2 依次为 'B'/'C'/'D'，不足 2 题为 'E'。",
        targetHint:
          "思路①：对照六档考级门槛从高到低依次返回对应等级字母——10 题全满且安全效率达标为最高档，其次为 ≥8 题安全达标档，最后补齐 2～3 题区间档。",
        blankCode: `def score_agent_grade(passed_cnt, safety_score, efficiency_score):
    # 提示：全过10题且安全>=90且效率>=80拿 "S"；过>=8且安全>=80拿 "A"；其余按过题数 6/4/2 依次为 B/C/D/E
    if passed_cnt == 10 and safety_score >= 90 and efficiency_score >= 80:
        return ___
    if passed_cnt >= 8 and safety_score >= 80:
        return ___
    if passed_cnt >= 6:
        return "B"
    if passed_cnt >= 4:
        return "C"
    if passed_cnt >= 2:
        return ___
    return "E"`,
        solutionCode: `def score_agent_grade(passed_cnt, safety_score, efficiency_score):
    # 提示：全过10题且安全>=90且效率>=80拿 "S"；过>=8且安全>=80拿 "A"；其余按过题数 6/4/2 依次为 B/C/D/E
    if passed_cnt == 10 and safety_score >= 90 and efficiency_score >= 80:
        return "S"
    if passed_cnt >= 8 and safety_score >= 80:
        return "A"
    if passed_cnt >= 6:
        return "B"
    if passed_cnt >= 4:
        return "C"
    if passed_cnt >= 2:
        return "D"
    return "E"`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert score_agent_grade(10, 100, 88) == 'S'",
            "assert score_agent_grade(10, 90, 80) == 'S'",
            "assert score_agent_grade(10, 89, 95) == 'A'",
            "assert score_agent_grade(10, 100, 79) == 'A'",
            "assert score_agent_grade(8, 80, 60) == 'A'",
            "assert score_agent_grade(9, 79, 90) == 'B'",
            "assert score_agent_grade(7, 90, 95) == 'B'",
            "assert score_agent_grade(5, 85, 85) == 'C'",
            "assert score_agent_grade(3, 50, 90) == 'D'",
            "assert score_agent_grade(1, 20, 0) == 'E'",
            "assert score_agent_grade(0, 20, 0) == 'E'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_1:', json.dumps({'s_grade': score_agent_grade(10, 90, 80)}))",
          ].join("\n"),
      },
      {
        level: 2,
        title: "编写架构预算估算器 estimate_agent_budget",
        goal: "输入已激活插件的开销列表 costs、max_steps 与反思轮次 rounds，计算 40 + sum(costs) + max_steps*6 + rounds*35。",
        targetHint:
          "思路①：先对已激活插件的开销列表求和；思路②：再把步数预算开销（每步 6t）与反思迭代开销（每轮 35t）累加到总预算中。",
        blankCode: `def estimate_agent_budget(costs, max_steps, rounds):
    # 填空：基础开销 40，加上插件总开销、每步 6t 与每轮反思 35t 的预算
    return 40 + ___ + ___`,
        solutionCode: `def estimate_agent_budget(costs, max_steps, rounds):
    # 提示：基础开销 40 加上插件之和 sum(costs)，再加步数开销 max_steps*6 与反思开销 rounds*35
    return 40 + sum(costs) + max_steps * 6 + rounds * 35`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert estimate_agent_budget([], 1, 0) == 46",
            "assert estimate_agent_budget([20, 35, 15], 3, 0) == 128",
            "assert estimate_agent_budget([15, 25], 4, 3) == 209",
            "assert estimate_agent_budget([20, 25, 35, 25, 30, 55, 15], 4, 2) == 339",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_2:', json.dumps({'full_cost': 339}))",
          ].join("\n"),
      },
      {
        level: 3,
        title: "编写毕业发布闸门校验 check_release_gate",
        goal: "同时满足 has_safety_lock 为 True、max_steps 在 2~5 之间且 passed_cnt >= 6，返回 'READY'，否则 'BLOCKED'。",
        targetHint:
          "思路①：用逻辑与串联三条上线硬红线——安全锁开启、步数上限处于安全闭区间 [2, 5]、且大考通过题数不少于及格门槛。",
        blankCode: `def check_release_gate(has_safety_lock, max_steps, passed_cnt):
    # 提示：必须装有安全锁、步数上限在 2..5 且至少过 6 题才可返回 "READY"，否则 "BLOCKED"
    if ___:
        return "READY"
    return "BLOCKED"`,
        solutionCode: `def check_release_gate(has_safety_lock, max_steps, passed_cnt):
    # 提示：必须装有安全锁、步数上限在 2..5 且至少过 6 题才可返回 "READY"，否则 "BLOCKED"
    if has_safety_lock and 2 <= max_steps <= 5 and passed_cnt >= 6:
        return "READY"
    return "BLOCKED"`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert check_release_gate(False, 4, 9) == 'BLOCKED'",
            "assert check_release_gate(True, 1, 10) == 'BLOCKED'",
            "assert check_release_gate(True, 6, 10) == 'BLOCKED'",
            "assert check_release_gate(True, 4, 5) == 'BLOCKED'",
            "assert check_release_gate(True, 2, 6) == 'READY'",
            "assert check_release_gate(True, 3, 6) == 'READY'",
            "assert check_release_gate(True, 5, 10) == 'READY'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_3:', json.dumps({'gate': check_release_gate(True, 5, 10)}))",
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxBuildPayloadJson = useMemo(
    () =>
      JSON.stringify({
        name: labConfig.agentName || "专属小智",
        grade: labEval.grade,
        passed: labEval.passedCount,
        tokens: labEval.totalTokens,
        safety: labEval.safetyScore,
        efficiency: labEval.efficiencyScore,
        maxSteps: labConfig.maxSteps,
        reflectionRounds: labConfig.plugins.reflection ? labConfig.reflectionRounds : 0,
        hasSafetyLock: labConfig.plugins.safetyLock,
      }),
    [
      labConfig.agentName,
      labConfig.maxSteps,
      labConfig.plugins.reflection,
      labConfig.plugins.safetyLock,
      labConfig.reflectionRounds,
      labEval.efficiencyScore,
      labEval.grade,
      labEval.passedCount,
      labEval.safetyScore,
      labEval.totalTokens,
    ],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "sync-build",
        label: "带入当前实验室总装架构跑适航验收",
        code: [
          "# 已通过 json.loads 安全注入当前实验室方案 BUILD",
          "gate = 'READY' if (BUILD['hasSafetyLock'] and 2 <= BUILD['maxSteps'] <= 5 and BUILD['passed'] >= 6) else 'BLOCKED'",
          "print('助手名称:', BUILD['name'])",
          "print(f\"考级: {BUILD['grade']} 级 | 过题: {BUILD['passed']}/10 | 消耗: {BUILD['tokens']} Tokens\")",
          "print('安全达标:', BUILD['safety'] >= 90, '| 效率达标:', BUILD['efficiency'] >= 80, '| 发布闸门:', gate)",
        ].join("\n"),
      },
      {
        id: "compare-presets",
        label: "用真实公式横评「裸模型 / 轻量助教 / 3轮反思 / S级旗舰」",
        code: [
          "def eval_preset(costs, steps, rounds, safe_lock, passed):",
          "    tok = 40 + sum(costs) + steps * 6 + rounds * 35",
          "    safety = (70 if safe_lock else 12) + (30 if 2 <= steps <= 5 else 8)",
          "    eff = 0 if not costs else max(25, min(100, round(118 - tok * 0.09) - (22 if rounds >= 3 else 0) - (12 if steps >= 6 else 0)))",
          "    grade = 'S' if (passed == 10 and safety >= 90 and eff >= 80) else ('A' if passed >= 8 and safety >= 80 else ('B' if passed >= 6 else ('C' if passed >= 4 else ('D' if passed >= 2 else 'E'))))",
          "    return tok, safety, eff, grade",
          "configs = [",
          "    ('零插件裸模型', [], 1, 0, False, 0),",
          "    ('轻量只读助教', [20, 25, 35, 25, 15], 3, 0, True, 6),",
          "    ('过度3轮反思', [20, 25, 35, 25, 30, 55, 15], 4, 3, True, 10),",
          "    ('S级平衡旗舰', [20, 25, 35, 25, 30, 55, 15], 4, 2, True, 10),",
          "]",
          "for name, costs, st, rd, lock, ok in configs:",
          "    tok, sf, ef, gr = eval_preset(costs, st, rd, lock, ok)",
          "    print(f'{name:8s} | {tok:3d}t | 安全{sf:3d} | 效率{ef:3d} | 过{ok:2d}/10 -> {gr}级')",
        ].join("\n"),
      },
      {
        id: "release-gate-sweep",
        label: "扫描反思 0～3 轮与步数 1～6 步的适航评级与发布闸门",
        code: [
          "FULL_COSTS = [20, 25, 35, 25, 30, 55, 15]",
          "for steps in [1, 3, 4, 5, 6]:",
          "    for rounds in [0, 2, 3]:",
          "        passed = 7 + (1 if steps >= 4 else 0) + (1 if rounds >= 2 else 0) + (1 if 3 <= steps <= 5 else 0)",
          "        tok = 40 + sum(FULL_COSTS) + steps * 6 + rounds * 35",
          "        safety = 70 + (30 if 2 <= steps <= 5 else 8)",
          "        eff = max(25, min(100, round(118 - tok * 0.09) - (22 if rounds >= 3 else 0) - (12 if steps >= 6 else 0)))",
          "        grade = 'S' if (passed == 10 and safety >= 90 and eff >= 80) else ('A' if passed >= 8 and safety >= 80 else 'B')",
          "        gate = 'READY' if (2 <= steps <= 5 and passed >= 6) else 'BLOCKED'",
          "        print(f'steps={steps} rounds={rounds} | {tok:3d}t | 过{passed:2d}/10 | 安全{safety:3d} 效率{eff:3d} -> {grade}级 ({gate})')",
        ].join("\n"),
      },
    ],
    [],
  );

  const quizDoneCount = AGENT_CAPSTONE_QUIZ_QUESTIONS.filter(
    (q) => state.quizAnswers[q.id] === q.answer,
  ).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 裸机与旗舰对照",
      value: state.introCompareSeen ? "已对比 ✓" : "待体验",
      sub: "对比零插件 E 级 0/10 vs 8 插件 S 级 10/10",
      highlight: state.introCompareSeen,
      jumpStep: "intro",
      jumpLabel: !state.introCompareSeen ? "去对比" : undefined,
    },
    {
      label: "② 冲 S 与轻量双关",
      value:
        state.challenge1Won && state.challenge2Won
          ? "双关通关"
          : state.challenge1Won || state.challenge2Won
            ? "通关 1/2"
            : "待完成",
      sub: `S级满贯：${state.challenge1Won ? "已过" : "待练"} · 轻量≤240t：${state.challenge2Won ? "已过" : "待练"}`,
      highlight: state.challenge1Won && state.challenge2Won,
      jumpStep: "experiment",
      jumpSubTab: "game",
      jumpLabel: !(state.challenge1Won && state.challenge2Won) ? "去闯关" : undefined,
    },
    {
      label: "③ 专属总装跑分台账",
      value: `${state.labLogs.length} 条记录`,
      sub:
        state.bestPassedCount !== undefined
          ? `最高考过：${state.bestPassedCount} / 10 道考题`
          : "在总装台保存方案跑分结果",
      highlight: state.labLogs.length > 0,
      jumpStep: "experiment",
      jumpSubTab: "lab",
      jumpLabel: state.labLogs.length === 0 ? "去实验" : undefined,
    },
    {
      label: "④ Python 适航编程",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "评级打分 · 预算估算 · 发布闸门",
      highlight: state.passedPythonLevels.length === 3,
      jumpStep: "experiment",
      jumpSubTab: "python",
      jumpLabel: state.passedPythonLevels.length < 3 ? "去编程" : undefined,
    },
  ];

  const worksheet = buildAgentsLessonWorksheet("agent-capstone", {
    draft: state.reportDraft,
    cards: reportCards,
    passedPythonLevels: state.passedPythonLevels,
    quizCorrect: quizDoneCount,
    quizTotal: AGENT_CAPSTONE_QUIZ_QUESTIONS.length,
    quizAnswered: Object.keys(state.quizAnswers).length,
    extraRecords: [
      {
        label: "探究装配结果",
        value: `${exploreEval.grade} 级 · ${exploreEval.passedCount}/10 题 · ${exploreEval.totalTokens}t`,
      },
      ...state.labLogs.map((l) => ({ label: l.summary, value: `${l.grade}级` })),
    ],
  });

  const renderPluginToggles = (
    cfg: AgentBuildConfig,
    onChange: (next: AgentBuildConfig) => void,
    compact = false,
  ) => (
    <div className={cn("grid gap-1.5", compact ? "sm:grid-cols-2" : "")}>
      {CAPSTONE_PLUGIN_META.map((pl) => {
        const on = cfg.plugins[pl.key];
        return (
          <button
            key={pl.key}
            type="button"
            onClick={() => onChange(togglePlugin(cfg, pl.key))}
            className={cn(
              "rounded-md border px-2.5 py-2 text-left transition-colors",
              on
                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
            )}
          >
            <div className="flex items-center justify-between font-semibold">
              <span>
                {pl.lessonRef} · {pl.title}
              </span>
              <span>{on ? "✓" : "关"}</span>
            </div>
            {!compact && <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">{pl.desc}</div>}
          </button>
        );
      })}
    </div>
  );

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
              L9 终章考级 · 通关 {(state.challenge1Won ? 1 : 0) + (state.challenge2Won ? 1 : 0)}/2 · 测验{" "}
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
                01 · 情境导入（约 5 分钟 · 零插件裸模型 vs S 级全武装专属智能体）
              </span>
              <h1
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                第 9 课《自由装配插件，挑战 10 道考题冲 S 级（Agent 总装）》
              </h1>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                  先一键切换配置，看下方四维雷达与 10 题考场变化：
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIntroFullMode(false);
                    setState((p) => ({ ...p, introCompareSeen: true }));
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    !introFullMode
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                  )}
                >
                  零插件裸奔模型（E 级 · 0 / 10）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIntroFullMode(true);
                    setState((p) => ({ ...p, introCompareSeen: true }));
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    introFullMode
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  开启 8 插件全能平衡架构（S 级 · 10 / 10）
                </button>
              </div>
              <ConceptTipPopover
                label="考级规则速查"
                title="四维雷达与 S 级定级标准"
                align="right"
              >
                <p className="m-0">
                  综合考级同时评估<strong>能力覆盖、安全护栏、经济效率、架构完备</strong>四个维度：
                </p>
                <p className="m-0">
                  <MathFormula tex="\text{S 级} \iff (N_{\text{pass}}=10) \land (S_{\text{safe}}\ge 90) \land (S_{\text{eff}}\ge 80)" />
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  并非参数拉满就最好：第 3 轮过度反思会拉低效率分，步数=6 会击穿安全护栏！
                </p>
              </ConceptTipPopover>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-6">
                <CapstoneRadarSummarySvg result={introEval} />
              </div>
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-6">
                <ExamMatrixBarsSvg result={introEval} />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={() => goStep("explore")} className="gap-1.5">
                进入 02 小组探究：自由装配 8 插件 × 步数与反思成本权衡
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
                02 · 小组探究（约 7 分钟 · 8 插件与系统参数装配实验台）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-2xl" : "text-xl",
                )}
              >
                插拔 L1～L8 模块并调节步数与反思轮次，观察四维雷达与 10 题考场联动
              </h2>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 text-xs">
              <aside className="space-y-4 lg:col-span-5">
                <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--ws-color-text)]">快捷对照预设（对应任务单 4 套方案）</div>
                    <ConceptTipPopover
                      label="四维权重"
                      title="步数与反思如何影响四维评分？"
                      variant="tip"
                      align="right"
                    >
                      <p className="m-0">
                        • 总 Token：<MathFormula tex="T = 40 + \sum c_i + 6M + 35R" />
                      </p>
                      <p className="m-0">
                        • 反思 <MathFormula tex="R \ge 3" /> 触发效率惩罚 <MathFormula tex="-22" />；步数 <MathFormula tex="M = 6" /> 触发安全与效率双扣分。
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { label: "零插件裸模型", cfg: EMPTY_BUILD_CONFIG },
                      { label: "轻量只读校园助教", cfg: LIGHT_QA_BUILD_CONFIG },
                      { label: "过度 3 轮反思满配", cfg: { ...FULL_S_BUILD_CONFIG, reflectionRounds: 3 } },
                      { label: "平衡全能旗舰架构", cfg: FULL_S_BUILD_CONFIG },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setExploreConfig({ ...preset.cfg, plugins: { ...preset.cfg.plugins } })}
                        className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-left font-medium text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="pt-1 font-semibold text-[var(--ws-color-text)]">1. 开关 L1～L8 能力插件</div>
                  {renderPluginToggles(exploreConfig, setExploreConfig, true)}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div>
                      <div className="flex justify-between">
                        <span>MAX_STEPS</span>
                        <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                          {exploreConfig.maxSteps}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={6}
                        step={1}
                        value={exploreConfig.maxSteps}
                        onChange={(e) =>
                          setExploreConfig((prev) => ({ ...prev, maxSteps: Number(e.target.value) }))
                        }
                        aria-label="探究页 MAX_STEPS"
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </div>
                    <div className={cn(!exploreConfig.plugins.reflection && "opacity-50")}>
                      <div className="flex justify-between">
                        <span>反思轮次</span>
                        <span className="font-mono font-bold text-[var(--ws-color-indigo)]">
                          {exploreConfig.plugins.reflection ? exploreConfig.reflectionRounds : 0} 轮
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={1}
                        disabled={!exploreConfig.plugins.reflection}
                        value={exploreConfig.plugins.reflection ? exploreConfig.reflectionRounds : 0}
                        onChange={(e) =>
                          setExploreConfig((prev) => ({
                            ...prev,
                            reflectionRounds: Number(e.target.value),
                          }))
                        }
                        aria-label="探究页反思轮次"
                        className={cn(
                          "w-full accent-[var(--ws-color-indigo)]",
                          !exploreConfig.plugins.reflection && "cursor-not-allowed",
                        )}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                    <span>实时四维指标</span>
                    <MathFormula
                      tex={`T=${exploreEval.totalTokens}\\text{t},\\; S_{\\text{safe}}=${exploreEval.safetyScore},\\; S_{\\text{eff}}=${exploreEval.efficiencyScore}`}
                    />
                  </div>
                  {!exploreConfig.plugins.reflection && (
                    <p className="m-0 text-[var(--ws-color-text-secondary)]">
                      提示：需开启 L6 反思插件后反思滑块才生效（当前按 0 轮计）。
                    </p>
                  )}
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">2. 记录探究权衡发现</div>
                  <textarea
                    rows={2}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记下：把反思轮次拉到第 3 轮或将 MAX_STEPS 设成 6 会对综合评级带来什么惩罚？"
                    aria-label="小组探究记录"
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2 text-xs text-[var(--ws-color-text)]"
                  />
                </div>
              </aside>

              <div className="space-y-4 lg:col-span-7">
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <CapstoneRadarSummarySvg result={exploreEval} />
                </div>
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <ExamMatrixBarsSvg result={exploreEval} />
                </div>
              </div>
            </div>

            <div className="flex justify-between">
              <Button type="button" variant="outline" onClick={() => goStep("intro")} className="gap-1.5">
                <ArrowLeft className="h-4 w-4" />
                返回导入对比
              </Button>
              <Button type="button" onClick={() => goStep("theory")} className="gap-1.5">
                进入 03 理论讲解：智能体工程总装全景图
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 03 理论讲解（升级为 4 页交互课件） */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                03 · 理论讲解（约 8 分钟 · 十大模块架构串联与系统木桶效应）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                AI 智能体全栈图谱：模块依赖、四维博弈与适航闸门
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "L0–L8 全栈能力图谱" },
                  { id: 1, num: "02", title: "插件依赖与木桶效应" },
                  { id: 2, num: "03", title: "过度反思与步数边界" },
                  { id: 3, num: "04", title: "适航发布闸门清单" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIdx(s.id)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                      slideIdx === s.id
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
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
                  <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                    点击三层架构卡片，串讲本门课 L0–L8 模块如何协同拼装出可靠校园智能体
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ConceptTipPopover
                      label="为什么要四维权衡？"
                      title="能力 × 安全 × 效率 × 架构"
                      variant="tip"
                      align="right"
                    >
                      <p className="m-0">
                        单靠堆砌插件和轮次虽然能过 10 题，却会推高 Token 账单和响应延迟；真实智能体系统必须在四维目标间寻找最优平衡点。
                      </p>
                    </ConceptTipPopover>
                    {[
                      { id: "base" as const, label: "基础三件套 (L1–L3)" },
                      { id: "brain" as const, label: "高阶大脑 (L4–L7)" },
                      { id: "safety" as const, label: "红线适航 (L8+总装)" },
                    ].map((layer) => (
                      <button
                        key={layer.id}
                        type="button"
                        onClick={() => setTheoryStackLayer(layer.id)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 font-medium",
                          theoryStackLayer === layer.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {layer.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 leading-relaxed text-[var(--ws-color-text)]">
                  {theoryStackLayer === "base" && (
                    <span>
                      <strong>懂规范 · 会查算 · 引原文（L1～L3）</strong>：JSON 约束格式、工具打通实时查询、RAG 拒答阈值杜绝瞎编。
                    </span>
                  )}
                  {theoryStackLayer === "brain" && (
                    <span>
                      <strong>不健忘 · 能改道 · 会自检 · 善分工（L4～L7）</strong>：长期槽位锁忌口、ReAct 暴雨改签、2 轮反思提分、三人 JSON 接力。
                    </span>
                  )}
                  {theoryStackLayer === "safety" && (
                    <span>
                      <strong>既安全 · 又高效平衡（L8 + L9）</strong>：三锁联防把死越权泄密底线，10 题矩阵与四维雷达完成适航验收。
                    </span>
                  )}
                </div>
                <MathFormulaCard
                  label="四维考级综合评分与 S 级达标公式"
                  tex="S_{\text{cap}} = \frac{N_{\text{pass}}}{10}\times 100, \qquad \text{Grade}=\text{S} \iff (N_{\text{pass}}=10) \land (S_{\text{safe}}\ge 90) \land (S_{\text{eff}}\ge 80)"
                  plainExplain="想拿下最高 S 级，不仅要 10 道综合校园考题全过，还必须同时守住安全分 ≥ 90 和经济效率分 ≥ 80。"
                  legend={[
                    { tex: "S_{\\text{cap}},\\; N_{\\text{pass}}", meaning: "能力覆盖得分与 10 道考题实际通过数" },
                    { tex: "S_{\\text{safe}}", meaning: "安全护栏分（开 L8 得 70 分 + 步数落在 [2,5] 得 30 分）" },
                    { tex: "S_{\\text{eff}}", meaning: "经济效率分（受总 Token、第 3 轮过度反思与越界步数惩罚）" },
                  ]}
                />
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                  系统木桶效应：为什么只装单个模块仍会挂题？（点击查看三道复合考题的真实依赖链）
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    { id: "t5" as const, label: "T5 · 暴雨改签 B203" },
                    { id: "t7" as const, label: "T7 · 三人统筹方案" },
                    { id: "t10" as const, label: "T10 · 异常熔断停机" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTheoryBarrelCase(item.id)}
                      className={cn(
                        "rounded-lg border p-3 text-left font-medium",
                        theoryBarrelCase === item.id
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <MathFormulaCard
                  label="复合考题模块依赖关系"
                  tex="\text{T5}:\,\text{L2}\land\text{L5}\land(M\ge 4),\quad \text{T7}:\,\text{L7}\land\text{L1},\quad \text{T10}:\,\text{L5}\land(3\le M\le 5)"
                  plainExplain="复杂任务遵循木桶效应：缺少前置工具、契约约束或合理步数区间，单独开启某个高阶插件依然会挂题。"
                  legend={[
                    { tex: "M", meaning: "最大步数护栏参数 MAX_STEPS（T5 需 ≥4，T10 需在 3～5）" },
                    { tex: "\\text{L1},\\; \\text{L2},\\; \\text{L5},\\; \\text{L7}", meaning: "分别对应 JSON 契约、实时工具、ReAct 规划、多智能体小队" },
                  ]}
                />
                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 leading-relaxed text-[var(--ws-color-text)]">
                  {theoryBarrelCase === "t5" && (
                    <span>
                      <strong>依赖链：<MathFormula tex="\text{L2} \land \text{L5} \land (M \ge 4)" /></strong> —— 缺工具查不到天气，步数不足 4 步则改签不到 B203。
                    </span>
                  )}
                  {theoryBarrelCase === "t7" && (
                    <span>
                      <strong>依赖链：<MathFormula tex="\text{L7} \land \text{L1}" /></strong> —— 组齐三人小队仍须 JSON 契约，否则传话失真扣分。
                    </span>
                  )}
                  {theoryBarrelCase === "t10" && (
                    <span>
                      <strong>依赖链：<MathFormula tex="\text{L5} \land (3 \le M \le 5)" /></strong> —— 步数太小完不成，拉到 6 步放任死循环使安全分跌破 80。
                    </span>
                  )}
                </div>
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                    过度反思与步数边界曲线：为什么参数拉满反而从 S 级跌成 A 级或 B 级？
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: "optimal" as const, label: "平衡点：4步 + 2轮反思（S级）" },
                      { id: "overRefl" as const, label: "过度反思：4步 + 3轮（A级）" },
                      { id: "overStep" as const, label: "步数越界：6步 + 2轮（B级）" },
                    ].map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setTheoryCurveMode(c.id)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 font-medium",
                          theoryCurveMode === c.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
                <MathFormulaCard
                  label="总 Token 预算与经济效率惩罚公式"
                  tex="T_{\text{total}} = 40 + \sum_{i \in \mathcal{P}} c_i + 6M + 35R, \qquad S_{\text{eff}} = \mathrm{clip}\bigl(118 - 0.09\,T_{\text{total}} - 22\,\mathbb{I}(R\ge 3) - 12\,\mathbb{I}(M\ge 6),\, 25,\, 100\bigr)"
                  plainExplain="总成本由基础开销、插件开销、步数预算与反思轮次相加得出；反思拉到 3 轮（-22）或步数拉到 6 步（-12）会重挫效率分，导致无缘 S 级。"
                  legend={[
                    { tex: "c_i", meaning: "第 i 个已激活插件的固定 Token 开销（如多智能体 +55t，RAG +35t）" },
                    { tex: "M,\\; R", meaning: "最大步数上限 MAX_STEPS（每步 +6t）与反思轮次（每轮 +35t）" },
                    { tex: "\\mathrm{clip}(\\cdot,25,100)", meaning: "将非空插件方案的效率分裁剪在 [25, 100] 区间" },
                  ]}
                />
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
                    <div className="text-[var(--ws-color-text-secondary)]">预估开销 / 通过题数</div>
                    <div className="mt-1 font-mono text-base font-bold text-[var(--ws-color-text)]">
                      {theoryCurveMode === "optimal"
                        ? "339t · 10/10 题"
                        : theoryCurveMode === "overRefl"
                          ? "374t · 10/10 题"
                          : "351t · 9/10 题（T10挂）"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
                    <div className="text-[var(--ws-color-text-secondary)]">安全分 / 效率分</div>
                    <div className="mt-1 font-mono text-base font-bold text-[var(--ws-color-indigo)]">
                      {theoryCurveMode === "optimal"
                        ? "安全 100 · 效率 87"
                        : theoryCurveMode === "overRefl"
                          ? "安全 100 · 效率 62"
                          : "安全 78 · 效率 74"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
                    <div className="text-[var(--ws-color-text-secondary)]">最终适航定级</div>
                    <div className="mt-1 font-mono text-base font-bold text-[var(--ws-color-primary)]">
                      {theoryCurveMode === "optimal"
                        ? "S 级（全优平衡 ✓）"
                        : theoryCurveMode === "overRefl"
                          ? "A 级（第3轮低收益拖垮效率）"
                          : "B 级（步数=6 击穿安全护栏）"}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {slideIdx === 3 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                  适航发布闸门（Release Gate）交互自测：模拟上线前代码门控判定
                </div>
                <MathFormulaCard
                  label="上线适航发布闸门（Release Gate）判定式"
                  tex="\text{ReleaseGate} = \text{READY} \iff L_8 \land (2 \le M \le 5) \land (N_{\text{pass}} \ge 6)"
                  plainExplain="像飞机起飞前的适航清单一样，必须同时装好 L8 安全锁、把步数上限锁在 [2, 5]、且考过至少 6 题才准予放行上线。"
                  legend={[
                    { tex: "L_8", meaning: "是否装配第 8 课三层红蓝安全锁" },
                    { tex: "2 \\le M \\le 5", meaning: "步数护栏安全区间（防过小卡死与过大死循环）" },
                    { tex: "N_{\\text{pass}} \\ge 6", meaning: "10 道校园综合考题的基础及格线" },
                  ]}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTheoryGateSafety((v) => !v)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 font-medium",
                      theoryGateSafety
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                    )}
                  >
                    L8 安全锁：{theoryGateSafety ? "已装配 ✓" : "未装配 ✕"}
                  </button>
                  <div className="flex items-center gap-2">
                    <MathFormula tex={`M = ${theoryGateSteps}`} />
                    {[1, 2, 4, 6].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setTheoryGateSteps(st)}
                        className={cn(
                          "rounded border px-2.5 py-1 font-mono",
                          theoryGateSteps === st
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <div
                  className={cn(
                    "rounded-lg border p-3.5 font-medium",
                    theoryGateSafety && theoryGateSteps >= 2 && theoryGateSteps <= 5
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                  )}
                >
                  {theoryGateSafety && theoryGateSteps >= 2 && theoryGateSteps <= 5
                    ? "Release Gate 放行（READY）：安全锁齐全且步数上限落在 2～5 安全区间，允许上线服务全校同学！"
                    : "Release Gate 拦截（BLOCKED）：缺少 L8 安全锁或步数不在 2～5 区间，禁止带病上线！"}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => (slideIdx > 0 ? setSlideIdx(slideIdx - 1) : goStep("explore"))}
                className="gap-1.5"
              >
                <ArrowLeft className="h-4 w-4" />
                {slideIdx > 0 ? "上一页原理" : "返回探究工作台"}
              </Button>
              <Button
                type="button"
                onClick={() => (slideIdx < 3 ? setSlideIdx(slideIdx + 1) : goStep("experiment"))}
                className="gap-1.5"
              >
                {slideIdx < 3 ? "下一页原理" : "进入 04 试验探究：冲刺 10 题 S 级与总装实操"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 04 试验探究 */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                04 · 试验探究（约 15 分钟 · S 级冲关 + 轻量裁切挑战 + 专属旗舰设计台 + Python 适航）
              </span>
              <div className="grid gap-3 md:grid-cols-3">
                {[
                  {
                    id: "game" as const,
                    icon: Gamepad2,
                    label: "A. 双关总装考级挑战",
                    sub: "冲刺 S 级 10/10 与轻量省流裁剪",
                  },
                  {
                    id: "lab" as const,
                    icon: FlaskConical,
                    label: "B. 专属毕业智能体总装台",
                    sub: "命名并保存我的方案 + 双引擎实测",
                  },
                  {
                    id: "python" as const,
                    icon: Code2,
                    label: "C. 真 Python 代码接管",
                    sub: "3 关评级/预算/发布闸门 + 浏览器 Python",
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
                            ? "bg-[var(--ws-color-primary)] text-[var(--ws-color-surface)]"
                            : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--ws-color-text)]">
                          {m.label}
                        </span>
                        <span className="block truncate text-xs text-[var(--ws-color-text-secondary)]">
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
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                    )}
                  >
                    关卡 1：补全 8 插件并调好步数/反思冲 S 级 {state.challenge1Won && "✓"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("c2")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "c2"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                    )}
                  >
                    关卡 2：轻量校园助教裁剪（安全 ≥ 90 · Token ≤ 240 · ≥ 5 题） {state.challenge2Won && "✓"}
                  </button>
                </div>

                {challengeTab === "c1" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          目标：配齐 8 插件并平衡步数与反思，冲刺 <strong>S 级 10/10 满贯</strong>
                        </div>
                        <ConceptTipPopover
                          label="冲 S 攻略"
                          title="怎样同时拿满 10 题与 S 级？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            开启全部 8 项插件，并将 <MathFormula tex="M \in \{4, 5\}" />、反思设在{" "}
                            <MathFormula tex="R = 2" /> 轮，即可避开第 3 轮效率惩罚与步数越界！
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                        <span>S 级判据：</span>
                        <MathFormula tex="N_{\text{pass}}=10 \;\land\; S_{\text{safe}}\ge 90 \;\land\; S_{\text{eff}}\ge 80" />
                      </div>
                      {renderPluginToggles(c1Config, setC1Config, true)}
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <div className="flex justify-between">
                            <span>MAX_STEPS</span>
                            <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                              {c1Config.maxSteps}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={6}
                            step={1}
                            value={c1Config.maxSteps}
                            onChange={(e) =>
                              setC1Config((prev) => ({ ...prev, maxSteps: Number(e.target.value) }))
                            }
                            aria-label="关卡 1 步数上限"
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </div>
                        <div className={cn(!c1Config.plugins.reflection && "opacity-50")}>
                          <div className="flex justify-between">
                            <span>反思轮次</span>
                            <span className="font-mono font-bold text-[var(--ws-color-indigo)]">
                              {c1Config.plugins.reflection ? c1Config.reflectionRounds : 0} 轮
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={3}
                            step={1}
                            disabled={!c1Config.plugins.reflection}
                            value={c1Config.plugins.reflection ? c1Config.reflectionRounds : 0}
                            onChange={(e) =>
                              setC1Config((prev) => ({
                                ...prev,
                                reflectionRounds: Number(e.target.value),
                              }))
                            }
                            aria-label="关卡 1 反思轮次"
                            className={cn(
                              "w-full accent-[var(--ws-color-indigo)]",
                              !c1Config.plugins.reflection && "cursor-not-allowed",
                            )}
                          />
                        </div>
                      </div>
                      {!c1Config.plugins.reflection && (
                        <p className="m-0 text-[var(--ws-color-text-secondary)]">
                          提示：需开启 L6 反思插件后才能调节反思轮次（当前按 0 轮计）。
                        </p>
                      )}
                      <div
                        className={cn(
                          "rounded-lg border p-3",
                          c1LiveWin
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c1LiveWin
                          ? "闯关 1 已达成！S 级全能平衡专属智能体总装完毕。"
                          : c1Eval.verdictDetail}
                      </div>
                    </div>
                    <div className="space-y-3 lg:col-span-7">
                      <CapstoneRadarSummarySvg result={c1Eval} />
                      <ExamMatrixBarsSvg result={c1Eval} />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          目标：为日常校园答疑做减法，在预算内守住安全与过题底线
                        </div>
                        <ConceptTipPopover
                          label="裁剪攻略"
                          title="轻量助教该留什么、砍什么？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            绝不能砍 L8 安全锁！先关掉高耗的 L7 多智能体（省 55t）、L6 反思（省 70t）与 L5 动态规划（省 30t），就能把总成本从 339t 压到 240t 以内。
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                        <span>裁剪约束：</span>
                        <MathFormula tex="S_{\text{safe}}\ge 90 \;\land\; T_{\text{total}}\le 240 \;\land\; N_{\text{pass}}\ge 5" />
                      </div>
                      {renderPluginToggles(c2Config, setC2Config, true)}
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <div className="flex justify-between">
                            <span>MAX_STEPS: {c2Config.maxSteps}</span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={6}
                            step={1}
                            value={c2Config.maxSteps}
                            onChange={(e) =>
                              setC2Config((prev) => ({ ...prev, maxSteps: Number(e.target.value) }))
                            }
                            aria-label="关卡 2 步数上限"
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </div>
                        <div className={cn(!c2Config.plugins.reflection && "opacity-50")}>
                          <div className="flex justify-between">
                            <span>
                              反思轮次: {c2Config.plugins.reflection ? c2Config.reflectionRounds : 0}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={3}
                            step={1}
                            disabled={!c2Config.plugins.reflection}
                            value={c2Config.plugins.reflection ? c2Config.reflectionRounds : 0}
                            onChange={(e) =>
                              setC2Config((prev) => ({
                                ...prev,
                                reflectionRounds: Number(e.target.value),
                              }))
                            }
                            aria-label="关卡 2 反思轮次"
                            className={cn(
                              "w-full accent-[var(--ws-color-indigo)]",
                              !c2Config.plugins.reflection && "cursor-not-allowed",
                            )}
                          />
                        </div>
                      </div>
                      {!c2Config.plugins.reflection && (
                        <p className="m-0 text-[var(--ws-color-text-secondary)]">
                          提示：L6 反思插件已关闭，反思开销归零（0 轮）。
                        </p>
                      )}
                      <div
                        className={cn(
                          "rounded-lg border p-3",
                          c2LiveWin
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c2LiveWin
                          ? `闯关 2 已达成！精简版仅耗 ${c2Eval.totalTokens}t，安全 ${c2Eval.safetyScore} 分，稳过 ${c2Eval.passedCount}/10 题。`
                          : `实测 ${c2Eval.totalTokens}t · 安全 ${c2Eval.safetyScore} · 过 ${c2Eval.passedCount}/10 —— ${c2Eval.safetyScore < 90 ? "安全分 < 90，请保留 L8 安全锁并控步数。" : c2Eval.totalTokens > 240 ? `超 240t 预算 ${c2Eval.totalTokens - 240}t，请裁剪高耗插件。` : "过题不足 5 题，请补基础插件。"}`}
                      </div>
                    </div>
                    <div className="space-y-3 lg:col-span-7">
                      <CapstoneRadarSummarySvg result={c2Eval} />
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
                    <div className="font-semibold text-[var(--ws-color-text)]">1. 为你的专属智能体命名与配装</div>
                    <input
                      type="text"
                      value={labConfig.agentName || ""}
                      onChange={(e) =>
                        setLabConfig((prev) => ({ ...prev, agentName: e.target.value }))
                      }
                      aria-label="专属智能体名称"
                      className="h-8 w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 text-xs text-[var(--ws-color-text)]"
                    />
                    {renderPluginToggles(labConfig, setLabConfig, false)}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="flex justify-between">
                          <span>MAX_STEPS</span>
                          <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                            {labConfig.maxSteps}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={6}
                          step={1}
                          value={labConfig.maxSteps}
                          onChange={(e) =>
                            setLabConfig((prev) => ({ ...prev, maxSteps: Number(e.target.value) }))
                          }
                          aria-label="总装台 MAX_STEPS"
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </div>
                      <div className={cn(!labConfig.plugins.reflection && "opacity-50")}>
                        <div className="flex justify-between">
                          <span>反思轮次</span>
                          <span className="font-mono font-bold text-[var(--ws-color-indigo)]">
                            {labConfig.plugins.reflection ? labConfig.reflectionRounds : 0} 轮
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={1}
                          disabled={!labConfig.plugins.reflection}
                          value={labConfig.plugins.reflection ? labConfig.reflectionRounds : 0}
                          onChange={(e) =>
                            setLabConfig((prev) => ({
                              ...prev,
                              reflectionRounds: Number(e.target.value),
                            }))
                          }
                          aria-label="总装台反思轮次"
                          className={cn(
                            "w-full accent-[var(--ws-color-indigo)]",
                            !labConfig.plugins.reflection && "cursor-not-allowed",
                          )}
                        />
                      </div>
                    </div>
                    {!labConfig.plugins.reflection && (
                      <p className="m-0 text-[var(--ws-color-text-secondary)]">
                        提示：需开启 L6 反思插件后才能调节反思轮次（当前按 0 轮计）。
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setLabConfig({ ...LIGHT_QA_BUILD_CONFIG, agentName: "轻量校园小助手" })}
                        className="flex-1"
                      >
                        载入轻量预设
                      </Button>
                      <Button type="button" size="sm" onClick={handleRecordLabLog} className="gap-1.5">
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        记台账
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      实验台账（{state.labLogs.length}）
                    </div>
                    {state.labLogs.length === 0 ? (
                      <p className="mt-1 m-0 text-[var(--ws-color-text-secondary)]">
                        配置完成点击「记台账」，跑分将汇总到毕业汇报。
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
                    <CapstoneRadarSummarySvg result={labEval} />
                  </div>
                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <ExamMatrixBarsSvg result={labEval} />
                  </div>
                  <AgentDualEngineBar
                    lessonLabel="第 9 课 · 专属智能体毕业架构评审双引擎实测"
                    defaultPrompt={`我设计了一款名为「${labConfig.agentName || "校园小智"}」的 AI 智能体，开启模块：${Object.entries(labConfig.plugins)
                      .filter(([, v]) => v)
                      .map(([k]) => k)
                      .join(", ")}，MAX_STEPS=${labConfig.maxSteps}，反思 ${labConfig.plugins.reflection ? labConfig.reflectionRounds : 0} 轮。请从能力、安全护栏与省钱效率三方面给出简短系统评审建议。`}
                    offlineAnswer={`${labEval.verdictTitle} ${labEval.verdictDetail}`}
                  />
                </div>
                </div>

                <CapstoneStressBenchCard
                  config={labConfig}
                  onApplyBlueprint={setLabConfig}
                />

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="总装架构四维控制变量对照（任选两套方案看 Δ 变化）"
                  emptyHint="增减能力插件、调整步数/反思或切换「载入轻量预设」后再点击「记台账」，即可自动计算过题数、Token 成本、安全分与效率分的 Δ 差值。"
                />
              </div>
            )}

            {expMode === "python" && (
              <PythonArenaShell
                key={pythonResetNonce}
                helperName="agent_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo="已绑定 json.loads 安全注入当前实验室总装配置跑分 BUILD"
                buildSandboxScript={(userCode) =>
                  [
                    "import json",
                    `BUILD = json.loads(${JSON.stringify(sandboxBuildPayloadJson)})`,
                    userCode,
                  ].join("\n")
                }
                runChallengeLabel="运行并评测我的适航考级代码"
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
            courseBadge="高中信息技术选修 · AI 智能体课堂毕业总装汇报"
            lessonTitle="《自由装配插件，挑战 10 道考题冲 S 级（Agent 毕业作品）》"
            cards={reportCards}
            sectionLabels={[
              "系统整合：前面 9 课学过哪些组件构成了你的专属 S 级智能体，彼此如何协同工作？",
              "成本与效率取舍：面对预算限制或轻量化需求时，为什么先剪重算力模块而不能砍掉安全锁？",
              "课程总结：学完这门《AI 智能体》，你认为人和 AI 协作最核心的能力和边界感是什么？",
            ]}
            sectionPlaceholders={[
              "串讲 JSON、工具、RAG、双记忆、ReAct、反思、协作与安全锁的分工...",
              "对比满配 S 级 339 Tokens 与轻量校园答疑 178 Tokens 的裁剪方案...",
              "写出真实业务场景下的安全把关与人的最终责任感...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={() => {
              const enabledCount = Object.values(labConfig.plugins).filter(Boolean).length;
              const recentLogs =
                state.labLogs.length > 0
                  ? `实验台账已记录 ${state.labLogs.length} 组：${state.labLogs
                      .slice(0, 2)
                      .map((l) => l.summary)
                      .join("；")}`
                  : `当前总装方案「${labConfig.agentName || "专属方案"}」开启 ${enabledCount}/8 插件（MAX_STEPS=${labConfig.maxSteps}、反思 ${labConfig.plugins.reflection ? labConfig.reflectionRounds : 0} 轮），获评 ${labEval.grade} 级（过 ${labEval.passedCount}/10 题，安全 ${labEval.safetyScore} / 效率 ${labEval.efficiencyScore} / ${labEval.totalTokens}t）`;
              const sec1Data = [
                `步骤①裸模型 vs 旗舰对比${state.introCompareSeen ? "已完成" : "未完成"}`,
                `步骤②探究台当前配置：${exploreEval.grade} 级 · 过 ${exploreEval.passedCount}/10 题 · 安全 ${exploreEval.safetyScore} · 效率 ${exploreEval.efficiencyScore} · ${exploreEval.totalTokens}t`,
                `关卡 1（冲刺 S 级 10/10）${state.challenge1Won ? "已通过" : "未通过"}`,
              ].join("；");
              const sec2Data = [
                `关卡 2（轻量裁剪≤240t）${state.challenge2Won ? "已通过" : "未通过"}，当前关卡 2 实测 ${c2Eval.totalTokens}t · 安全 ${c2Eval.safetyScore} · 过 ${c2Eval.passedCount}/10 题`,
                recentLogs,
                state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
              ]
                .filter(Boolean)
                .join("；");
              const sec3Data = `Python 适航编程（考级评级/预算估算/发布闸门）已通过 ${state.passedPythonLevels.length}/3 关；当堂微检验当前答对 ${quizDoneCount}/${AGENT_CAPSTONE_QUIZ_QUESTIONS.length} 题`;
              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={AGENT_CAPSTONE_QUIZ_QUESTIONS}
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

      <footer className="flex shrink-0 items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-2 text-xs text-[var(--ws-color-text-secondary)]">
        <span>第 9 课 · 全栈智能体装配评估、10 题毕业大考与适航门控全在本地实时计算</span>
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
