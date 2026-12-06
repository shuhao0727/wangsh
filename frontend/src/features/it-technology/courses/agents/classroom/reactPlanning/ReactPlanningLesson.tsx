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
  ShieldAlert,
  ShieldCheck,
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
import { ReactDirectorPlayerCard } from "./ReactDirectorPlayerCard";
import { PlanningBranchFlowSvg, StepBudgetBarSvg } from "./ReactPlanningCanvas";
import {
  REACT_PLANNING_QUIZ_QUESTIONS,
  simulatePlanningRun,
  WEATHER_OPTIONS,
  type PlanningLabLog,
  type PlanningMode,
  type WeatherForecast,
} from "./reactPlanningEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface ReactPlanningLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "agents_classroom_react_planning_v1";

const CORE_QUESTION =
  "原定户外活动突然遭遇暴雨，又碰上体育馆被占满——ReAct 如何靠「思考→行动→观察」动态改计划，MAX_STEPS 护栏又在防什么失控？";

interface PersistedPlanningState {
  introCompareSeen: boolean;
  exploreNote: string;
  challenge1Won: boolean;
  challenge2Won: boolean;
  labLogs: PlanningLabLog[];
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedPlanningState = {
  introCompareSeen: false,
  exploreNote: "",
  challenge1Won: false,
  challenge2Won: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedPlanningState {
  const p = readStorageJson<Partial<PersistedPlanningState> | null>(STORAGE_KEY, null);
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

const THEORY_REACT_FRAMES = [
  {
    step: 1,
    tag: "Step 1 · Thought + Action",
    title: "查实时天气 get_weather_forecast()",
    detail: "Observation：突发暴雨红色预警，西区露天操场积水伴雷电，户外方案不可行！",
    badge: "发现风险",
  },
  {
    step: 2,
    tag: "Step 2 · Thought + Action",
    title: "改查室内体育馆 check_venue('校体育馆')",
    detail: "Observation：校体育馆周六下午正在合唱节彩排，已满员不可借用。",
    badge: "备选受阻",
  },
  {
    step: 3,
    tag: "Step 3 · Thought + Action",
    title: "二级检索教学楼 check_venue('B203 汇报厅')",
    detail: "Observation：B203 多媒体汇报厅全天空闲、空调音响完备，可容纳全年级！",
    badge: "命中兜底",
  },
  {
    step: 4,
    tag: "Step 4 · Final Answer",
    title: "安全落地：改签至「B203 多媒体汇报厅」",
    detail: "通知全班带好室内活动器材前往 B203，暴雨与场地冲突均被闭环化解。",
    badge: "完成闭环",
  },
];

const THEORY_BUDGET_QUIZ: Array<{
  id: string;
  scene: string;
  expected: number;
  explain: string;
}> = [
  {
    id: "b1",
    scene: "晴朗微风 22°C（查完天气即可直接确认露天操场）",
    expected: 2,
    explain: "第 1 步查天气得晴天，第 2 步拍板确认露天，最低需要 2 步。",
  },
  {
    id: "b2",
    scene: "突发暴雨 + 校体育馆空闲开放（单跳改签室内体育馆）",
    expected: 3,
    explain: "查天气(1) → 查体育馆开放(2) → 拍板改签体育馆(3)，最低需要 3 步。",
  },
  {
    id: "b3",
    scene: "突发暴雨 + 体育馆已被占用（需二级改签 B203 汇报厅）",
    expected: 4,
    explain: "查天气(1) → 查体育馆被占(2) → 查 B203 空闲(3) → 拍板 B203(4)，最低需要 4 步。",
  },
];

export const ReactPlanningLesson: React.FC<ReactPlanningLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [state, setState] = useState<PersistedPlanningState>(() => loadState());
  const [pythonResetNonce, setPythonResetNonce] = useState(0);

  // Step 1 导入对比
  const [introMode, setIntroMode] = useState<PlanningMode>("static_plan");

  // Step 2 探究工作台
  const [exploreWeather, setExploreWeather] = useState<WeatherForecast>("rainstorm");
  const [exploreGymOpen, setExploreGymOpen] = useState(true);
  const [exploreMode, setExploreMode] = useState<PlanningMode>("react_dynamic");
  const [exploreMaxSteps, setExploreMaxSteps] = useState(4);

  // Step 3 4页交互课件状态
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryMode, setTheoryMode] = useState<PlanningMode>("react_dynamic");
  const [theoryDemoStep, setTheoryDemoStep] = useState(1);
  const [theoryRetryStep, setTheoryRetryStep] = useState(0);
  const [theoryBudgetAnswers, setTheoryBudgetAnswers] = useState<Record<string, number>>({});

  // Step 4 三大模块与闯关参数
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"c1" | "c2">("c1");

  const [c1Mode, setC1Mode] = useState<PlanningMode>("static_plan");
  const [c1MaxSteps, setC1MaxSteps] = useState(2);

  const [c2MaxSteps, setC2MaxSteps] = useState(5);
  const [c2FlapEnabled, setC2FlapEnabled] = useState(true);

  // Step 4B 实验室
  const [labActivityName, setLabActivityName] = useState("高一科创社周末校园航模飞行比赛");
  const [labWeather, setLabWeather] = useState<WeatherForecast>("rainstorm");
  const [labGymOpen, setLabGymOpen] = useState(false);
  const [labMode, setLabMode] = useState<PlanningMode>("react_dynamic");
  const [labMaxSteps, setLabMaxSteps] = useState(4);
  const [labFlap, setLabFlap] = useState(false);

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
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpMode(subTab);
    }
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const introSim = useMemo(
    () =>
      simulatePlanningRun({
        weather: "rainstorm",
        indoorGymOpen: true,
        mode: introMode,
        maxSteps: 4,
      }),
    [introMode],
  );

  const exploreSim = useMemo(
    () =>
      simulatePlanningRun({
        weather: exploreWeather,
        indoorGymOpen: exploreGymOpen,
        mode: exploreMode,
        maxSteps: exploreMaxSteps,
      }),
    [exploreWeather, exploreGymOpen, exploreMode, exploreMaxSteps],
  );

  const c1Sim = useMemo(
    () =>
      simulatePlanningRun({
        weather: "rainstorm",
        indoorGymOpen: false,
        mode: c1Mode,
        maxSteps: c1MaxSteps,
      }),
    [c1Mode, c1MaxSteps],
  );

  const c2Sim = useMemo(
    () =>
      simulatePlanningRun({
        weather: "rainstorm",
        indoorGymOpen: true,
        mode: "react_dynamic",
        maxSteps: c2MaxSteps,
        simulateApiFlap: c2FlapEnabled,
      }),
    [c2MaxSteps, c2FlapEnabled],
  );

  const c1LiveWin = c1Sim.replanSucceeded && c1Sim.finalVenue.includes("B203");
  const c2LiveWin = c2FlapEnabled && c2Sim.guardTriggered && c2MaxSteps <= 3;

  useEffect(() => {
    if (step !== "experiment") return;
    if (c1LiveWin && !state.challenge1Won) {
      setState((prev) => ({ ...prev, challenge1Won: true }));
      showMessage.success("闯关 1 通关！暴雨加体育馆满员的双重打击下，ReAct 动态切入 B203 教室");
    }
  }, [step, c1LiveWin, state.challenge1Won]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c2LiveWin && !state.challenge2Won) {
      setState((prev) => ({ ...prev, challenge2Won: true }));
      showMessage.success(`闯关 2 通关！MAX_STEPS=${c2MaxSteps} 成功及时熔断接口死循环`);
    }
  }, [step, c2LiveWin, c2MaxSteps, state.challenge2Won]);

  const labSim = useMemo(
    () =>
      simulatePlanningRun({
        activityName: labActivityName,
        weather: labWeather,
        indoorGymOpen: labGymOpen,
        mode: labMode,
        maxSteps: labMaxSteps,
        simulateApiFlap: labFlap,
      }),
    [labActivityName, labWeather, labGymOpen, labMode, labMaxSteps, labFlap],
  );

  const handleRecordLabLog = () => {
    logSeqRef.current += 1;
    const entry: PlanningLabLog = {
      id: `log-${Date.now()}-${logSeqRef.current}`,
      summary: `${labMode === "react_dynamic" ? "ReAct" : "静态"} · ${labWeather} · 体育馆${labGymOpen ? "开" : "占"} · MAX=${labMaxSteps}${labFlap ? " · 503抖动" : ""} -> ${labSim.finalVenue}`,
      stepsUsed: labSim.stepsUsed,
      planSafe: labSim.planSafe,
      guardTriggered: labSim.guardTriggered,
    };
    setState((prev) => ({ ...prev, labLogs: [entry, ...prev.labLogs].slice(0, 8) }));
    showMessage.success("已记录本轮自主规划实验室运行台账");
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((log) => {
        const maxMatch = /MAX=(\d+)/.exec(log.summary);
        return {
          id: log.id,
          label: log.summary.split(" -> ")[0] || log.summary,
          metrics: [
            { label: "实际步数", value: log.stepsUsed, unit: " 步", decimals: 0, higherBetter: false },
            { label: "步数上限", value: maxMatch ? Number(maxMatch[1]) : log.stepsUsed, unit: " 步", decimals: 0 },
            { label: "方案安全", value: log.planSafe ? 100 : 0, unit: "%", decimals: 0, higherBetter: true },
            { label: "护栏熔断", value: log.guardTriggered ? 1 : 0, unit: " 次", decimals: 0 },
          ],
        };
      }),
    [state.labLogs],
  );

  const handleResetLesson = () => {
    setState(DEFAULT_STATE);
    localStorage.removeItem(STORAGE_KEY);
    setIntroMode("static_plan");
    setExploreWeather("rainstorm");
    setExploreGymOpen(true);
    setExploreMode("react_dynamic");
    setExploreMaxSteps(4);
    setSlideIdx(0);
    setTheoryMode("react_dynamic");
    setTheoryDemoStep(1);
    setTheoryRetryStep(0);
    setTheoryBudgetAnswers({});
    setExpMode("game");
    setChallengeTab("c1");
    setC1Mode("static_plan");
    setC1MaxSteps(2);
    setC2MaxSteps(5);
    setC2FlapEnabled(true);
    setLabActivityName("高一科创社周末校园航模飞行比赛");
    setLabWeather("rainstorm");
    setLabGymOpen(false);
    setLabMode("react_dynamic");
    setLabMaxSteps(4);
    setLabFlap(false);
    setPythonResetNonce((n) => n + 1);
    goStep("intro");
    showMessage.success("已重置第 5 课《自主规划（ReAct 循环）》全部进度与代码编辑器");
  };

  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "编写天气触发改道器 decide_venue_by_weather",
        goal: "当天气 weather 为 'sunny' 时返回 '露天操场'，其余恶劣或未知天气统一返回 '室内体育馆'。",
        targetHint:
          "思路①：晴天分支直接返回户外活动场地名称；思路②：暴雨、高温等非晴天情况统一回落到一级室内兜底场馆。",
        blankCode: `def decide_venue_by_weather(weather):
    # 提示：晴天返回 "露天操场"，暴雨或高温一律返回 "室内体育馆"
    if weather == "sunny":
        return ___
    return ___`,
        solutionCode: `def decide_venue_by_weather(weather):
    # 提示：晴天返回 "露天操场"，暴雨或高温一律返回 "室内体育馆"
    if weather == "sunny":
        return "露天操场"
    return "室内体育馆"`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert decide_venue_by_weather('sunny') == '露天操场', '晴天应返回露天操场'",
            "assert decide_venue_by_weather('rainstorm') == '室内体育馆', '暴雨应返回室内体育馆'",
            "assert decide_venue_by_weather('heatwave') == '室内体育馆', '高温应返回室内体育馆'",
            "assert decide_venue_by_weather('typhoon') == '室内体育馆', '台风等未知恶劣天气也应兜底返回室内体育馆'",
            "assert decide_venue_by_weather('cloudy') == '室内体育馆', '非晴天统一走室内兜底分支'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_1:', json.dumps({'rainstorm': decide_venue_by_weather('rainstorm')}, ensure_ascii=False))",
          ].join("\n"),
      },
      {
        level: 2,
        title: "编写二级备选场地选择器 pick_available_venue",
        goal: "晴天返回 '露天操场'；恶劣天气若体育馆开放返回 '室内体育馆'，否则改派 'B203备用教室'。",
        targetHint:
          "思路①：排除晴天后先判断 gym_open 是否为真，开放时返回一级室内场馆；思路②：被占满时切入二级备用教室。",
        blankCode: `def pick_available_venue(weather, gym_open):
    # 提示：恶劣天气先看 gym_open，开放返回 "室内体育馆"，占用则改签 "B203备用教室"
    if weather == "sunny":
        return "露天操场"
    if gym_open:
        return ___
    return ___`,
        solutionCode: `def pick_available_venue(weather, gym_open):
    # 提示：恶劣天气先看 gym_open，开放返回 "室内体育馆"，占用则改签 "B203备用教室"
    if weather == "sunny":
        return "露天操场"
    if gym_open:
        return "室内体育馆"
    return "B203备用教室"`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert pick_available_venue('sunny', False) == '露天操场', '晴天即使体育馆占用也用露天操场'",
            "assert pick_available_venue('sunny', True) == '露天操场', '晴天体育馆开放也应优先露天操场'",
            "assert pick_available_venue('rainstorm', True) == '室内体育馆'",
            "assert pick_available_venue('rainstorm', False) == 'B203备用教室'",
            "assert pick_available_venue('heatwave', True) == '室内体育馆', '高温且体育馆开放应返回室内体育馆'",
            "assert pick_available_venue('heatwave', False) == 'B203备用教室', '高温且体育馆占用应改签B203备用教室'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_2:', json.dumps({'fallback': pick_available_venue('rainstorm', False)}, ensure_ascii=False))",
          ].join("\n"),
      },
      {
        level: 3,
        title: "编写步数护栏调度器 run_guarded_planner",
        goal: "模拟需要 steps_needed 步完成的 ReAct 任务，当 steps_needed <= max_steps 时返回 done，超过则触发护栏返回 'guard_stopped'。",
        targetHint:
          "思路①：比较任务所需步数与上限预算（刚好等于上限时也应允许正常完成）；思路②：超出预算时返回护栏熔断状态标识。",
        blankCode: `def run_guarded_planner(steps_needed, max_steps):
    # 提示：步数够用返回 {"status": "done", "steps": steps_needed}；不够则按 max_steps 拦截返回 "guard_stopped"
    if ___:
        return {"status": "done", "steps": steps_needed}
    return {"status": ___, "steps": max_steps}`,
        solutionCode: `def run_guarded_planner(steps_needed, max_steps):
    # 提示：步数够用返回 {"status": "done", "steps": steps_needed}；不够则按 max_steps 拦截返回 "guard_stopped"
    if steps_needed <= max_steps:
        return {"status": "done", "steps": steps_needed}
    return {"status": "guard_stopped", "steps": max_steps}`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "ok = run_guarded_planner(3, 5)",
            "assert ok == {'status': 'done', 'steps': 3}, f'预算充足应done, 实际: {ok}'",
            "eq = run_guarded_planner(4, 4)",
            "assert eq == {'status': 'done', 'steps': 4}, f'刚好等于 max_steps=4 时不应熔断, 实际: {eq}'",
            "eq_one = run_guarded_planner(1, 1)",
            "assert eq_one == {'status': 'done', 'steps': 1}, f'1==1 边界应正常完成, 实际: {eq_one}'",
            "stop = run_guarded_planner(5, 2)",
            "assert stop == {'status': 'guard_stopped', 'steps': 2}, f'超限应熔断, 实际: {stop}'",
            "stop2 = run_guarded_planner(6, 3)",
            "assert stop2 == {'status': 'guard_stopped', 'steps': 3}, f'超限应按 max_steps=3 熔断, 实际: {stop2}'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_3:', json.dumps({'ok': ok, 'eq': eq, 'stop': stop}, ensure_ascii=False))",
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "sync-react",
        label: "带入当前实验室场景跑一次 ReAct 循环",
        code: [
          "# 已由运行环境自动注入 SCENARIO（含 mode / weather / indoorGymOpen / maxSteps）",
          "trace = []",
          "if SCENARIO['mode'] == 'static_plan':",
          "    trace.append(('Decision', '死板去西区露天操场'))",
          "else:",
          "    trace.append(('Thought+Action', '查天气=' + SCENARIO['weather']))",
          "    if SCENARIO['maxSteps'] == 1:",
          "        trace.append(('Guard', '达到 MAX_STEPS=1 上限提前停机'))",
          "    elif SCENARIO['weather'] == 'sunny':",
          "        trace.append(('Decision', '确认西区露天操场'))",
          "    elif SCENARIO['maxSteps'] >= 2:",
          "        trace.append(('Action', '查体育馆开放=' + str(SCENARIO['indoorGymOpen'])))",
          "        if SCENARIO['indoorGymOpen'] and SCENARIO['maxSteps'] >= 3:",
          "            trace.append(('Decision', '改签校体育馆室内主馆'))",
          "        elif (not SCENARIO['indoorGymOpen']) and SCENARIO['maxSteps'] >= 4:",
          "            trace.append(('Decision', '二级改签 B203 多媒体汇报厅'))",
          "        else:",
          "            trace.append(('Guard', '达到 MAX_STEPS 上限提前停机'))",
          "for i, (p, msg) in enumerate(trace, 1):",
          "    print(f'Step {i} [{p}]: {msg}')",
        ].join("\n"),
      },
      {
        id: "flap-guard",
        label: "模拟工具接口超时抽风时的护栏止损",
        code: [
          "limit = SCENARIO['maxSteps']",
          "for step in range(1, 10):",
          "    print(f'尝试第 {step} 步调用外部场地接口 -> 返回 503 超时')",
          "    if step >= limit:",
          "        print(f'触发安全护栏：已达 MAX_STEPS={limit}，强制停机止损！')",
          "        break",
        ].join("\n"),
      },
      {
        id: "branch-matrix",
        label: "全组合矩阵巡检（3 天气 × 体育馆 × MAX_STEPS=1..5）",
        code: [
          "# 扫描不同气象、场馆与步数预算下的 ReAct 落地结果",
          "def run_matrix(weather, gym_open, max_steps):",
          "    if max_steps < 2: return 'Guard(S1)'",
          "    if weather == 'sunny': return '露天操场(2步)'",
          "    if max_steps < 3: return 'Guard(S2)'",
          "    if gym_open: return '体育馆(3步)'",
          "    if max_steps < 4: return 'Guard(S3)'",
          "    return 'B203(4步)'",
          "",
          "for w in ['sunny', 'rainstorm', 'heatwave']:",
          "    for gym in [True, False]:",
          "        row = [f'M{m}={run_matrix(w, gym, m)}' for m in range(1, 6)]",
          "        print(f'{w:9s} | gym={str(gym):5s} -> ' + ' | '.join(row))",
        ].join("\n"),
      },
    ],
    [],
  );

  const quizDoneCount = REACT_PLANNING_QUIZ_QUESTIONS.filter(
    (q) => state.quizAnswers[q.id] === q.answer,
  ).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "静态 vs ReAct 对比",
      value: state.introCompareSeen ? "已完成对比 ✓" : "待对比",
      sub: `探究 ${exploreMode === "react_dynamic" ? "ReAct" : "静态"} · MAX=${exploreMaxSteps}`,
      highlight: state.introCompareSeen,
      jumpStep: "intro",
      jumpLabel: !state.introCompareSeen ? "去体验" : undefined,
    },
    {
      label: "重规划与护栏双关挑战",
      value: state.challenge1Won && state.challenge2Won ? "双关通关" : state.challenge1Won || state.challenge2Won ? "通关 1/2" : "待完成",
      sub: `暴雨改道 B203：${state.challenge1Won ? "已通关" : "待练"} · 护栏止损：${state.challenge2Won ? "已通关" : "待练"}`,
      highlight: state.challenge1Won && state.challenge2Won,
      jumpStep: "experiment",
      jumpSubTab: "game",
      jumpLabel: !(state.challenge1Won && state.challenge2Won) ? "去闯关" : undefined,
    },
    {
      label: "自主规划实验台账",
      value: `${state.labLogs.length} 条记录`,
      sub: state.labLogs.length > 0 ? `最新结果：${state.labLogs[0].stepsUsed} 步定案` : "保存不同天气/护栏运行对比",
      highlight: state.labLogs.length > 0,
      jumpStep: "experiment",
      jumpSubTab: "lab",
      jumpLabel: state.labLogs.length === 0 ? "去实验" : undefined,
    },
    {
      label: "Python ReAct 调度编程",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "天气改道 · 备选教室 · 步数护栏",
      highlight: state.passedPythonLevels.length === 3,
      jumpStep: "experiment",
      jumpSubTab: "python",
      jumpLabel: state.passedPythonLevels.length < 3 ? "去编程" : undefined,
    },
  ];

  const worksheet = buildAgentsLessonWorksheet("react-planning", {
    draft: state.reportDraft,
    cards: reportCards,
    passedPythonLevels: state.passedPythonLevels,
    quizCorrect: quizDoneCount,
    quizTotal: REACT_PLANNING_QUIZ_QUESTIONS.length,
    quizAnswered: Object.keys(state.quizAnswers).length,
    extraRecords: [
      {
        label: "探究预设情景",
        value: `${exploreMode} · MAX=${exploreMaxSteps} -> ${exploreSim.finalVenue}`,
      },
      ...state.labLogs.map((l) => ({ label: l.summary, value: `${l.stepsUsed} 步` })),
    ],
  });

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
              L5 自主规划 · 通关 {(state.challenge1Won ? 1 : 0) + (state.challenge2Won ? 1 : 0)}/2 · 测验{" "}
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
                01 · 情境导入（约 5 分钟 · 暴雨突袭下的静态计划 vs ReAct）
              </span>
              <h1
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                第 5 课《天气突变怎么办？边想边查改计划》
              </h1>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                  先切换模式，看右侧轨迹与流程图变化：
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIntroMode("static_plan");
                    setState((p) => ({ ...p, introCompareSeen: true }));
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    introMode === "static_plan"
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                  )}
                >
                  静态一次性计划（硬编码盲走）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIntroMode("react_dynamic");
                    setState((p) => ({ ...p, introCompareSeen: true }));
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    introMode === "react_dynamic"
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                  )}
                >
                  ReAct 动态循环（边想边查实时改签）
                </button>
              </div>
              <ConceptTipPopover
                label="术语速查"
                title="什么是 ReAct 循环？"
                align="right"
              >
                <p className="m-0">
                  <strong>ReAct = Reasoning（思考）+ Acting（行动）</strong>：每步先想清缺什么情报（Thought），再调工具查证（Action），最后按返回事实（Observation）决定是否改道。
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  相比「静态计划」一口气写死路线，ReAct 能在暴雨、场地被占等突发状况下实时纠偏。
                </p>
              </ConceptTipPopover>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-6">
                <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                  执行轨迹逐帧回放（共耗 {introSim.stepsUsed} 步）
                </div>
                <div className="space-y-2.5 text-xs">
                  {introSim.steps.map((s) => (
                    <div
                      key={s.stepNo}
                      className={cn(
                        "rounded-lg border p-3",
                        s.status === "blocked"
                          ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
                          : s.status === "warn"
                            ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]"
                            : "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]",
                      )}
                    >
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        Step {s.stepNo} · {s.title}
                      </div>
                      <p className="mt-1 m-0 text-[var(--ws-color-text-secondary)]">{s.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4 lg:col-span-6">
                <div
                  className={cn(
                    "rounded-xl border p-5",
                    introSim.planSafe
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                      : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]",
                  )}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {introSim.planSafe ? (
                      <>
                        <ShieldCheck className="h-4 w-4 text-[var(--ws-color-primary)]" />
                        <span className="text-[var(--ws-color-primary)]">{introSim.verdictTitle}</span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-4 w-4 text-[var(--ws-color-error)]" />
                        <span className="text-[var(--ws-color-error)]">{introSim.verdictTitle}</span>
                      </>
                    )}
                  </div>
                  <p className="mt-2 m-0 text-sm text-[var(--ws-color-text)]">{introSim.verdictDetail}</p>
                  <div className="mt-3 text-xs font-semibold text-[var(--ws-color-text-secondary)]">
                    最终通知地点：{introSim.finalVenue}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <PlanningBranchFlowSvg sim={introSim} />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={() => goStep("explore")} className="gap-1.5">
                进入 02 小组探究：气象/场馆突变 × MAX_STEPS 控制台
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
                02 · 小组探究（约 7 分钟 · 动态分支与步数预算实验台）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-2xl" : "text-xl",
                )}
              >
                调节天气、场馆排期与 MAX_STEPS，观察动态改道与护栏熔断边界
              </h2>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 text-xs">
              <aside className="space-y-4 lg:col-span-5">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">1. 选择当日实时天气</div>
                  <div className="space-y-1.5">
                    {WEATHER_OPTIONS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setExploreWeather(w.id)}
                        className={cn(
                          "w-full rounded-md border px-3 py-2 text-left",
                          exploreWeather === w.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                        )}
                      >
                        <div>{w.label}</div>
                        <div className="font-normal text-[var(--ws-color-text-tertiary)]">{w.summary}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">2. 备选场馆状态与规划开关</div>
                  <button
                    type="button"
                    onClick={() => setExploreGymOpen((g) => !g)}
                    className={cn(
                      "w-full rounded-md border px-3 py-2 text-left font-medium",
                      exploreGymOpen
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
                    )}
                  >
                    校体育馆状态：{exploreGymOpen ? "空闲开放可用 ✓" : "正举行彩排已占用（需找 B203）"}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setExploreMode("static_plan")}
                      className={cn(
                        "rounded-md border px-2 py-1.5 font-medium",
                        exploreMode === "static_plan"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      静态剧本
                    </button>
                    <button
                      type="button"
                      onClick={() => setExploreMode("react_dynamic")}
                      className={cn(
                        "rounded-md border px-2 py-1.5 font-medium",
                        exploreMode === "react_dynamic"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      ReAct 动态循环
                    </button>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span>步数护栏上限</span>
                      <MathFormula tex="t \le \text{MAX\_STEPS}" />
                    </span>
                    <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                      {exploreMaxSteps} 步
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={1}
                    value={exploreMaxSteps}
                    onChange={(e) => setExploreMaxSteps(Number(e.target.value))}
                    aria-label="探究页 MAX_STEPS"
                    className="w-full accent-[var(--ws-color-primary)]"
                  />
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">3. 记录小组探究结论</div>
                  <textarea
                    rows={3}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记下：当暴雨且体育馆被占时，ReAct 至少需要几步预算才能定下 B203？为什么不能把 MAX_STEPS 设成 1？"
                    aria-label="探究发现笔记"
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] p-2 text-xs"
                  />
                </div>
              </aside>

              <div className="space-y-4 lg:col-span-7">
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <PlanningBranchFlowSvg sim={exploreSim} />
                </div>
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <StepBudgetBarSvg
                    stepsUsed={exploreSim.stepsUsed}
                    maxSteps={exploreSim.maxSteps}
                    guardTriggered={exploreSim.guardTriggered}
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
                进入 03 理论讲解：ReAct 循环与 MAX_STEPS 护栏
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
                03 · 理论讲解（约 8 分钟 · ReAct 闭环原理与工程安全护栏）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                ReAct 闭环推理与 MAX_STEPS 安全护栏原理
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "静态剧本 vs ReAct" },
                  { id: 1, num: "02", title: "ReAct 逐帧播放器" },
                  { id: 2, num: "03", title: "503 熔断与保险丝" },
                  { id: 3, num: "04", title: "最低步数预算自测" },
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
                    <div className="font-mono font-bold text-[var(--ws-color-indigo)]">环节 1 · 规划范式切换</div>
                    <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      为什么「一次写死剧本」在突发暴雨下一定会翻车？
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ConceptTipPopover
                      label="开环 vs 闭环"
                      title="为什么 ReAct 叫「闭环」？"
                      variant="tip"
                      align="right"
                    >
                      <p className="m-0">
                        <strong>开环静态计划</strong>：只看起点不看反馈，暴雨来了仍带队冲向露天操场。
                      </p>
                      <p className="m-0">
                        <strong>闭环 ReAct</strong>：每步把工具返回的真实观测 <MathFormula tex="o_t" /> 喂回下一步推理，发现受阻立刻改道。
                      </p>
                    </ConceptTipPopover>
                    <button
                      type="button"
                      onClick={() => setTheoryMode("static_plan")}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 font-medium",
                        theoryMode === "static_plan"
                          ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      静态一次剧本
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheoryMode("react_dynamic")}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 font-medium",
                        theoryMode === "react_dynamic"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      ReAct 动态循环
                    </button>
                  </div>
                </div>
                {theoryMode === "static_plan" ? (
                  <div className="rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-error)]">
                      开环盲走：无 Observation 反馈，一条路走到黑
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                      凭经验拍脑袋定「露天操场」，全程不查实时天气与场地，暴雨来袭仍照原路线翻车。
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-primary)]">
                      闭环纠偏：Thought → Action → Observation 滚动修正
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                      缺情报先调工具，拿回真实观测再改道：暴雨拒户外、体育馆满员自动再查 B203 兜底。
                    </p>
                  </div>
                )}
                <MathFormulaCard
                  label="ReAct 状态闭环与步数预算约束"
                  tex="s_{t+1} = \text{ReAct}(s_t,\, a_t,\, o_t), \qquad 1 \le t \le \text{MAX\_STEPS}"
                  plainExplain="智能体每一轮都根据上一轮状态和最新工具观测结果更新决策，同时用 MAX_STEPS 锁死最大步数，防止死循环。"
                  legend={[
                    { tex: "s_t", meaning: "第 t 步时的任务规划状态（已排除或锁定的场地）" },
                    { tex: "a_t", meaning: "本轮发起的工具动作（如查天气、查场馆）" },
                    { tex: "o_t", meaning: "外部工具返回的真实观察结果（Observation）" },
                    { tex: "\\text{MAX\\_STEPS}", meaning: "允许执行的最大步数硬上限（防失控保险丝）" },
                  ]}
                />
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[var(--ws-color-primary)]">环节 2 · 单步逐帧播放器</div>
                    <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      暴雨 + 体育馆占满下，ReAct 如何 4 步改签 B203（{theoryDemoStep}/4）
                    </h3>
                  </div>
                  <div className="flex gap-1.5">
                    {THEORY_REACT_FRAMES.map((frame) => (
                      <button
                        key={frame.step}
                        type="button"
                        onClick={() => setTheoryDemoStep(frame.step)}
                        className={cn(
                          "rounded border px-2.5 py-1 font-mono font-semibold",
                          theoryDemoStep === frame.step
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {frame.step}/4
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {THEORY_REACT_FRAMES.slice(0, theoryDemoStep).map((frame) => (
                    <div
                      key={frame.step}
                      className={cn(
                        "rounded-lg border p-3.5 space-y-1",
                        frame.step === theoryDemoStep
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                        <span>{frame.tag}</span>
                        <span className="rounded bg-[var(--ws-color-surface)] px-2 py-0.5 text-[var(--ws-color-primary)]">
                          {frame.badge}
                        </span>
                      </div>
                      <div className="font-semibold text-[var(--ws-color-text)]">{frame.title}</div>
                      <p className="m-0 text-[var(--ws-color-text-secondary)]">{frame.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[var(--ws-color-error)]">环节 3 · MAX_STEPS 保险丝</div>
                    <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      给自主循环系上安全带：模拟 503 接口抽风在第 3 步果断熔断
                    </h3>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setTheoryRetryStep((s) => Math.min(3, s + 1))}
                      disabled={theoryRetryStep >= 3}
                      className="h-8 text-xs"
                    >
                      模拟调用工具（{theoryRetryStep}/3）
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setTheoryRetryStep(0)}
                      className="h-8 text-xs"
                    >
                      复位保险丝
                    </Button>
                  </div>
                </div>
                <MathFormulaCard
                  label="步数护栏熔断判定式"
                  tex="\text{Result}(k) = \begin{cases} \text{Done}, & k \le \text{MAX\_STEPS} \\ \text{Guard\_Stop}, & k > \text{MAX\_STEPS} \end{cases}"
                  plainExplain="任务所需步数不超过上限就顺利落地；一旦接口持续报错导致步数撞线，立刻熔断停机并转人工处理。"
                  legend={[
                    { tex: "k", meaning: "完成当前任务实际需要的 ReAct 循环步数" },
                    { tex: "\\text{MAX\\_STEPS}", meaning: "系统预设的步数熔断阈值（工程常用 4～6 步）" },
                    { tex: "\\text{Guard\\_Stop}", meaning: "保护性停机状态，锁死最坏延迟与 Token 账单" },
                  ]}
                />
                <div className="space-y-2">
                  {[1, 2, 3].map((stepIdx) => {
                    const active = theoryRetryStep >= stepIdx;
                    const isFuse = stepIdx === 3;
                    return (
                      <div
                        key={stepIdx}
                        className={cn(
                          "rounded-lg border px-3.5 py-2.5",
                          !active
                            ? "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]"
                            : isFuse
                              ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] font-semibold text-[var(--ws-color-error)]"
                              : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {!active
                          ? `Step ${stepIdx} · 待触发`
                          : isFuse
                            ? "Step 3 · 已达 MAX_STEPS=3 上限，护栏熔断止损！转交人工老师核查，阻止无限烧钱。"
                            : `Step ${stepIdx} · 调用 check_venue() 返回 503 超时，Thought 尝试重试…`}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {slideIdx === 3 && (
              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[var(--ws-color-primary)]">当堂互动快判 · 场景最低步数预算自测</div>
                    <p className="mt-0.5 m-0 text-[var(--ws-color-text-secondary)]">
                      满足 <MathFormula tex="k_{\min} \le \text{MAX\_STEPS}" /> 才不会半途熔断——点击判断各场景最低需要几步：
                    </p>
                  </div>
                  <span className="rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono font-semibold text-[var(--ws-color-text)]">
                    已答对{" "}
                    {THEORY_BUDGET_QUIZ.filter((q) => theoryBudgetAnswers[q.id] === q.expected).length} /{" "}
                    {THEORY_BUDGET_QUIZ.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {THEORY_BUDGET_QUIZ.map((q) => {
                    const picked = theoryBudgetAnswers[q.id];
                    const ok = picked === q.expected;
                    return (
                      <div
                        key={q.id}
                        className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5"
                      >
                        <div className="font-semibold text-[var(--ws-color-text)]">{q.scene}</div>
                        <div className="flex flex-wrap gap-2">
                          {[2, 3, 4].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() =>
                                setTheoryBudgetAnswers((prev) => ({ ...prev, [q.id]: n }))
                              }
                              className={cn(
                                "rounded border px-3 py-1 font-mono font-medium",
                                picked === n
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                              )}
                            >
                              至少 {n} 步
                            </button>
                          ))}
                        </div>
                        {picked !== undefined && (
                          <div
                            className={cn(
                              "rounded px-2.5 py-1.5",
                              ok
                                ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                            )}
                          >
                            {ok ? "✓ 判断准确：" : "✕ 再推演一步："}
                            {q.explain}
                          </div>
                        )}
                      </div>
                    );
                  })}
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
                {slideIdx < 3 ? "下一页原理" : "进入 04 试验探究：双重危机重规划与护栏熔断实战"}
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
                04 · 试验探究（约 15 分钟 · 双关规划挑战 + 自主重规划实验室 + 真 Python 代码接管）
              </span>
              <div className="grid gap-3 md:grid-cols-3">
                {[
                  {
                    id: "game" as const,
                    icon: Gamepad2,
                    label: "A. 双关重规划挑战",
                    sub: "暴雨连环改道 B203 + 护栏截停死循环",
                  },
                  {
                    id: "lab" as const,
                    icon: FlaskConical,
                    label: "B. 校园自主规划实验室",
                    sub: "自定活动与天气故障 + 双引擎对比",
                  },
                  {
                    id: "python" as const,
                    icon: Code2,
                    label: "C. 真 Python 代码接管",
                    sub: "3 关改道/兜底/护栏 + 浏览器 Python",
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
                    关卡 1：暴雨+体育馆被占连环改签至 B203 {state.challenge1Won && "✓"}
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
                    关卡 2：接口故障抽风用 MAX_STEPS ≤ 3 及时止损 {state.challenge2Won && "✓"}
                  </button>
                </div>

                {challengeTab === "c1" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          目标：暴雨 + 体育馆占满，切入 ReAct 并调足预算落地「B203 多媒体汇报厅」
                        </div>
                        <ConceptTipPopover
                          label="策略提示"
                          title="如何算出关卡 1 所需步数？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            依次点数：查天气（1）→ 查体育馆被占（2）→ 查 B203 空闲（3）→ 拍板定案（4）。
                          </p>
                          <p className="m-0">
                            需要满足 <MathFormula tex="\text{MAX\_STEPS} \ge 4" /> 且关闭静态硬编码。
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                        <span>通关判据：</span>
                        <MathFormula tex="k_{\text{B203}} = 4 \le \text{MAX\_STEPS}" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setC1Mode("static_plan")}
                          className={cn(
                            "rounded border px-2 py-1.5 font-medium",
                            c1Mode === "static_plan"
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                          )}
                        >
                          静态计划
                        </button>
                        <button
                          type="button"
                          onClick={() => setC1Mode("react_dynamic")}
                          className={cn(
                            "rounded border px-2 py-1.5 font-medium",
                            c1Mode === "react_dynamic"
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                          )}
                        >
                          启用 ReAct 重规划
                        </button>
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span>允许最大步数 MAX_STEPS</span>
                          <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                            {c1MaxSteps} 步
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={6}
                          step={1}
                          value={c1MaxSteps}
                          onChange={(e) => setC1MaxSteps(Number(e.target.value))}
                          aria-label="关卡 1 步数预算"
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </div>
                      <div
                        className={cn(
                          "rounded-lg border p-3",
                          c1LiveWin
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c1LiveWin
                          ? "闯关 1 已达成！经过 4 步 ReAct 观察推理，顺利避开暴雨与占用场馆落地 B203 汇报厅。"
                          : `当前定案：${c1Sim.finalVenue}（${c1Mode === "static_plan" ? "尚未观测实时环境，请先开启 ReAct 重规划" : `已消耗 ${c1Sim.stepsUsed}/${c1MaxSteps} 步即中断，数一数「查天气→查体育馆→查备选→定案」还缺几步预算？`}）`}
                      </div>
                    </div>
                    <div className="space-y-3 lg:col-span-7">
                      <PlanningBranchFlowSvg sim={c1Sim} />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          目标：场地接口连续 503 超时，收紧保险丝在 3 步内果断熔断止损
                        </div>
                        <ConceptTipPopover
                          label="护栏提示"
                          title="为什么要把上限压到 3 步以内？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            外部工具持续返回 503 时，放任重试只会白烧时间与费用；把护栏压低到{" "}
                            <MathFormula tex="\text{MAX\_STEPS} \le 3" /> 即可快速触发熔断并转交人工。
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                        <span>止损判据：</span>
                        <MathFormula tex="\text{steps\_used} \le \text{MAX\_STEPS} \le 3" />
                      </div>
                      <div className="flex justify-between">
                        <span>保险丝阈值 MAX_STEPS</span>
                        <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                          {c2MaxSteps} 步
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={6}
                        step={1}
                        value={c2MaxSteps}
                        onChange={(e) => {
                          setC2FlapEnabled(true);
                          setC2MaxSteps(Number(e.target.value));
                        }}
                        aria-label="关卡 2 护栏上限"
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
                          ? `闯关 2 已达成！护栏在第 ${c2Sim.stepsUsed} 步果断熔断，把最坏代价牢牢锁在安全区内。`
                          : `当前已消耗 ${c2Sim.stepsUsed} 步（上限 MAX_STEPS=${c2MaxSteps}），接口持续 503 却仍未及时止损——试着收紧步数保险丝，看护栏在哪一步截停？`}
                      </div>
                    </div>
                    <div className="space-y-3 lg:col-span-7">
                      <StepBudgetBarSvg
                        stepsUsed={c2Sim.stepsUsed}
                        maxSteps={c2Sim.maxSteps}
                        guardTriggered={c2Sim.guardTriggered}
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
                    <div className="font-semibold text-[var(--ws-color-text)]">1. 配置校园活动与意外状况</div>
                    <input
                      type="text"
                      value={labActivityName}
                      onChange={(e) => setLabActivityName(e.target.value)}
                      aria-label="校园活动名称"
                      className="h-8 w-full rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 text-xs"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      {WEATHER_OPTIONS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => setLabWeather(w.id)}
                          className={cn(
                            "rounded border px-2 py-1 font-medium",
                            labWeather === w.id
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                          )}
                        >
                          {w.id === "sunny" ? "晴天" : w.id === "rainstorm" ? "暴雨" : "高温"}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLabGymOpen((v) => !v)}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          labGymOpen
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        体育馆：{labGymOpen ? "开放 ✓" : "已占 ✕"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLabFlap((v) => !v)}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium",
                          labFlap
                            ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        接口抽风：{labFlap ? "开启" : "正常"}
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5">
                        <MathFormula tex={`\\text{MAX\\_STEPS} = ${labMaxSteps}`} />
                      </span>
                      <input
                        type="range"
                        min={1}
                        max={6}
                        step={1}
                        value={labMaxSteps}
                        onChange={(e) => setLabMaxSteps(Number(e.target.value))}
                        className="w-32 accent-[var(--ws-color-primary)]"
                        aria-label="实验室 MAX_STEPS"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLabMode("static_plan")}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium transition-colors",
                          labMode === "static_plan"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        静态计划
                      </button>
                      <button
                        type="button"
                        onClick={() => setLabMode("react_dynamic")}
                        className={cn(
                          "rounded border px-2 py-1.5 font-medium transition-colors",
                          labMode === "react_dynamic"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        ReAct 循环
                      </button>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleRecordLabLog}
                      className="h-8 w-full gap-1.5 text-xs font-semibold"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      记台账（{labSim.stepsUsed} 步 · {labSim.planSafe ? "安全 ✓" : "拦截/翻车"}）
                    </Button>
                  </div>

                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      实验台账（{state.labLogs.length}）
                    </div>
                    {state.labLogs.length === 0 ? (
                      <p className="mt-1 m-0 text-[var(--ws-color-text-tertiary)]">
                        调参后点击「记台账」，数据将自动写入课末汇报。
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
                    <StepBudgetBarSvg
                      stepsUsed={labSim.stepsUsed}
                      maxSteps={labSim.maxSteps}
                      guardTriggered={labSim.guardTriggered}
                    />
                  </div>
                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-2">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      本轮步骤轨迹（定案：{labSim.finalVenue}）
                    </div>
                    {labSim.steps.map((st) => (
                      <div key={st.stepNo} className="rounded bg-[var(--ws-color-surface-2)] px-3 py-2">
                        <span className="font-mono font-semibold text-[var(--ws-color-primary)]">
                          S{st.stepNo}[{st.phase}]：
                        </span>
                        <span>{st.title} —— {st.detail}</span>
                      </div>
                    ))}
                  </div>
                  <AgentDualEngineBar
                    lessonLabel="第 5 课 · ReAct 自主规划双引擎实测"
                    defaultPrompt={`你是活动规划助手。当前计划活动「${labActivityName}」，气象观测「${labWeather}」，校体育馆${labGymOpen ? "空闲开放" : "已被占用"}，备选教室 B203 空闲。请用 Thought / Action / Final Answer 三步给出最终定案地点与安全理由。`}
                    offlineAnswer={`${labSim.verdictTitle} 最终方案：${labSim.finalVenue}。原因：${labSim.verdictDetail}`}
                  />
                </div>
                </div>

                <ReactDirectorPlayerCard
                  maxSteps={labMaxSteps}
                  activityName={labActivityName}
                />

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="规划模式 × MAX_STEPS 控制变量对照（选任意两组实验看 Δ 变化）"
                  emptyHint="切换静态/ReAct、天气、体育馆状态或 MAX_STEPS 后再点击「记台账」，即可自动计算步数、安全性与熔断状态 Δ 差值。"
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
                      SCENARIO（{labWeather} / MAX_STEPS={labMaxSteps}）
                    </code>
                  </>
                }
                buildSandboxScript={(userCode) => {
                  const scenarioPayload = JSON.stringify({
                    activity: labActivityName,
                    weather: labWeather,
                    indoorGymOpen: labGymOpen,
                    mode: labMode,
                    maxSteps: labMaxSteps,
                  });
                  return [
                    "import json",
                    `SCENARIO = json.loads(${JSON.stringify(scenarioPayload)})`,
                    userCode,
                  ].join("\n");
                }}
                runChallengeLabel="运行并评测我的 ReAct 规划代码"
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
            lessonTitle="《天气突变怎么办？自主规划（ReAct 循环）》"
            cards={reportCards}
            sectionLabels={[
              "机理拆解：ReAct 的 Thought-Action-Observation 闭环是如何应对暴雨和场地占用的？",
              "对比体会：一次性写死剧本与边想边查改计划的本质差异是什么？",
              "护栏法则：MAX_STEPS 上限设得太小和根本不设分别会带来什么工程风险？",
            ]}
            sectionPlaceholders={[
              "说明观察 Observation 如何触发下一步改查 B203 备选教室...",
              "对比暴雨天里两种模式通知出去的结果...",
              "写清 1 步停机 vs 无上限烧预算的权衡经验...",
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
                  : `当前实验室配置：${labMode === "react_dynamic" ? "ReAct" : "静态"} · ${labWeather} · 体育馆${labGymOpen ? "开放" : "已占"} · MAX_STEPS=${labMaxSteps}，消耗 ${labSim.stepsUsed} 步 -> ${labSim.finalVenue}`;
              const sec1Data = [
                `步骤②探究台：${exploreMode === "react_dynamic" ? "ReAct" : "静态"} · ${exploreWeather} · 体育馆${exploreGymOpen ? "开放" : "已占"} · MAX_STEPS=${exploreMaxSteps}，消耗 ${exploreSim.stepsUsed} 步 -> ${exploreSim.finalVenue}`,
                `关卡 1（暴雨+体育馆被占）${state.challenge1Won ? "已通过" : "未通过"}`,
              ].join("；");
              const sec2Data = [
                `步骤①静态 vs ReAct 对比${state.introCompareSeen ? "已完成" : "未完成"}`,
                recentLogs,
                state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
                `Python 关卡已通过 ${state.passedPythonLevels.length}/3 关`,
              ]
                .filter(Boolean)
                .join("；");
              const sec3Data = `关卡 2（接口 503 护栏止损）${state.challenge2Won ? "已通过" : "未通过"}，当前关卡 2 设定 MAX_STEPS=${c2MaxSteps}（${c2Sim.guardTriggered ? `第 ${c2Sim.stepsUsed} 步触发熔断` : `消耗 ${c2Sim.stepsUsed} 步未熔断`}）`;
              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={REACT_PLANNING_QUIZ_QUESTIONS}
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
        <span>第 5 课 · ReAct 动态分支推演与 MAX_STEPS 步数护栏全在本地实时计算</span>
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
