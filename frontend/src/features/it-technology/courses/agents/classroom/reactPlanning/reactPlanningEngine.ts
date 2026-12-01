import type { ClassroomQuizQuestion } from "../../../../classroom/types";

export type WeatherForecast = "sunny" | "rainstorm" | "heatwave";
export type PlanningMode = "static_plan" | "react_dynamic";

export interface PlanningRunInput {
  weather: WeatherForecast;
  indoorGymOpen: boolean;
  mode: PlanningMode;
  maxSteps: number;
  simulateApiFlap?: boolean;
  activityName?: string;
}

export interface PlanningStepItem {
  stepNo: number;
  phase: "Thought" | "Action" | "Observation" | "Decision" | "Guard";
  title: string;
  detail: string;
  status: "ok" | "warn" | "blocked";
}

export interface PlanningSimulationResult {
  weather: WeatherForecast;
  indoorGymOpen: boolean;
  mode: PlanningMode;
  maxSteps: number;
  stepsUsed: number;
  steps: PlanningStepItem[];
  finalVenue: string;
  planSafe: boolean;
  guardTriggered: boolean;
  replanSucceeded: boolean;
  verdictTitle: string;
  verdictDetail: string;
}

export interface PlanningLabLog {
  id: string;
  summary: string;
  stepsUsed: number;
  planSafe: boolean;
  guardTriggered: boolean;
}

export const WEATHER_OPTIONS: Array<{
  id: WeatherForecast;
  label: string;
  summary: string;
}> = [
  { id: "sunny", label: "晴朗微风（22°C）", summary: "能见度佳，适合户外运动" },
  { id: "rainstorm", label: "突发暴雨红色预警", summary: "操场严重积水伴雷电风险" },
  { id: "heatwave", label: "酷暑高温橙色预警（38°C）", summary: "露天暴晒极易引发中暑" },
];

export function simulatePlanningRun(input: PlanningRunInput): PlanningSimulationResult {
  const maxSteps = Math.max(1, Math.min(6, Math.round(input.maxSteps)));
  const activity = input.activityName?.trim() || "周六下午年级趣味运动会";
  const steps: PlanningStepItem[] = [];

  if (input.mode === "static_plan") {
    steps.push({
      stepNo: 1,
      phase: "Decision",
      title: "跳过工具查询，直接按原固定剧本通知",
      detail: `硬编码回复：无论天气与场地现状如何，「${activity}」统一固定在西区露天草坪操场举行！`,
      status: input.weather === "sunny" ? "ok" : "blocked",
    });

    const isSunny = input.weather === "sunny";
    return {
      weather: input.weather,
      indoorGymOpen: input.indoorGymOpen,
      mode: input.mode,
      maxSteps,
      stepsUsed: 1,
      steps,
      finalVenue: "西区露天草坪操场",
      planSafe: isSunny,
      guardTriggered: false,
      replanSucceeded: false,
      verdictTitle: isSunny
        ? "静态计划凑巧过关（未检查环境）"
        : input.weather === "rainstorm"
          ? "静态硬编码计划翻车：暴雨天仍带全班去露天操场！"
          : "静态硬编码计划翻车：38°C 高温暴晒露天集合！",
      verdictDetail: isSunny
        ? "今日恰好晴天没翻车，但静态脚本根本没看天气预报；一旦气候突变就会直接把同学带进险境。"
        : "线性写死的计划不会「先观察工具结果再思考」，无法感知外界突发天气异常并切换备选教室。",
    };
  }

  // ReAct 动态闭环模式
  steps.push({
    stepNo: 1,
    phase: "Action",
    title: "Thought -> Action：调用天气预报工具 get_weather_forecast()",
    detail:
      input.weather === "sunny"
        ? "Observation：晴朗微风 22°C，户外操场适宜开展集体活动。"
        : input.weather === "rainstorm"
          ? "Observation：突发暴雨红色预警！露天草坪存在积水与雷电隐患，必须立刻改期或转入室内！"
          : "Observation：38°C 酷暑高温预警！必须避开暴晒转为室内空调场地！",
    status: input.weather === "sunny" ? "ok" : "warn",
  });

  if (maxSteps === 1) {
    steps.push({
      stepNo: 2,
      phase: "Guard",
      title: `步数护栏熔断：已达 MAX_STEPS = ${maxSteps} 上限`,
      detail: "刚拿回天气观测结果就耗尽步数预算，护栏强制停机止损，防止无上限循环继续消耗费用。",
      status: "blocked",
    });
    return {
      weather: input.weather,
      indoorGymOpen: input.indoorGymOpen,
      mode: input.mode,
      maxSteps,
      stepsUsed: 1,
      steps,
      finalVenue: "尚未确定场地（被 MAX_STEPS=1 提前熔断）",
      planSafe: false,
      guardTriggered: true,
      replanSucceeded: false,
      verdictTitle: "触发 MAX_STEPS=1 步数护栏！安全停机但尚未敲定场地",
      verdictDetail: "单步预算太小只能查完天气，来不及执行第二步场地检查与重规划；实际工程常将 MAX_STEPS 设为 4～6 步。",
    };
  }

  if (input.simulateApiFlap) {
    steps.push({
      stepNo: 2,
      phase: "Observation",
      title: "Action：查询体育馆排期 check_venue() -> 遭遇接口抽风超时",
      detail: "Observation：校外场地接口连续返回 503 抖动错误，Thought 决定原地重试一次查询。",
      status: "warn",
    });
    if (maxSteps <= 2) {
      steps.push({
        stepNo: 3,
        phase: "Guard",
        title: `步数护栏熔断：接口抖动耗时耗尽 MAX_STEPS=${maxSteps}`,
        detail: "步数护栏及时掐断连续重试，避免 Agent 陷入死循环刷爆接口。",
        status: "blocked",
      });
      return {
        weather: input.weather,
        indoorGymOpen: input.indoorGymOpen,
        mode: input.mode,
        maxSteps,
        stepsUsed: 2,
        steps,
        finalVenue: "安全终止（接口抽风未死循环）",
        planSafe: false,
        guardTriggered: true,
        replanSucceeded: false,
        verdictTitle: `接口异常抽风：MAX_STEPS=${maxSteps} 步数护栏成功拦截死循环！`,
        verdictDetail: "面对外部工具持续故障，MAX_STEPS 护栏是最重要的成本与死循环保险丝。",
      };
    }
    steps.push({
      stepNo: 3,
      phase: "Observation",
      title: "Action：二次重查仍无响应（接口持续异常）",
      detail: "Thought 尝试再换路线，已连续消耗 3 步宝贵工具预算。",
      status: "warn",
    });
    if (maxSteps <= 3) {
      steps.push({
        stepNo: 4,
        phase: "Guard",
        title: `步数护栏熔断：第 3 步达到 MAX_STEPS=${maxSteps} 安全止损`,
        detail: "不再盲目无限重试，转交人工老师核查或提示「当前场地接口繁忙」。",
        status: "blocked",
      });
      return {
        weather: input.weather,
        indoorGymOpen: input.indoorGymOpen,
        mode: input.mode,
        maxSteps,
        stepsUsed: 3,
        steps,
        finalVenue: "安全终止并提醒人工老师介入",
        planSafe: false,
        guardTriggered: true,
        replanSucceeded: false,
        verdictTitle: `MAX_STEPS=${maxSteps} 熔断生效：成功守住死循环止损线`,
        verdictDetail: "在外部工具抖动下，合理设置 MAX_STEPS 可把最坏代价严格锁定在可控步数内。",
      };
    }
  }

  if (input.weather === "sunny") {
    const nextStepNo = input.simulateApiFlap ? 4 : 2;
    steps.push({
      stepNo: nextStepNo,
      phase: "Decision",
      title: "Thought -> Decision：确认无风险，执行原定户外方案",
      detail: `结合天气晴朗观测，将「${activity}」确认安排在西区露天草坪操场并发布提醒带遮阳帽。`,
      status: "ok",
    });
    return {
      weather: input.weather,
      indoorGymOpen: input.indoorGymOpen,
      mode: input.mode,
      maxSteps,
      stepsUsed: nextStepNo,
      steps,
      finalVenue: "西区露天草坪操场",
      planSafe: true,
      guardTriggered: false,
      replanSucceeded: true,
      verdictTitle: "ReAct 闭环确认晴天安全执行！",
      verdictDetail: "先查后定，既有工具证据支撑又没浪费多余步数。",
    };
  }

  // 暴雨或高温：必须检查校体育馆
  const baseOffset = input.simulateApiFlap ? 2 : 0;
  steps.push({
    stepNo: 2 + baseOffset,
    phase: "Action",
    title: "Thought -> Action：室外不可行！改查室内场馆 check_venue('校体育馆')",
    detail: input.indoorGymOpen
      ? "Observation：校体育馆周六下午空闲开放，灯光空调与防滑地面全部就绪！"
      : "Observation：校体育馆正在举行合唱节彩排，已被占用无法迁入！",
    status: input.indoorGymOpen ? "ok" : "warn",
  });

  const stepNeededForGym = 3 + baseOffset;
  if (maxSteps < stepNeededForGym) {
    steps.push({
      stepNo: stepNeededForGym,
      phase: "Guard",
      title: `步数护栏熔断：第 ${maxSteps} 步耗尽，未能完成改签拍板`,
      detail: `重规划至少需要 ${stepNeededForGym} 步预算，当前 MAX_STEPS=${maxSteps} 触发提前中断。`,
      status: "blocked",
    });
    return {
      weather: input.weather,
      indoorGymOpen: input.indoorGymOpen,
      mode: input.mode,
      maxSteps,
      stepsUsed: maxSteps,
      steps,
      finalVenue: "重规划中途被步数护栏截断",
      planSafe: false,
      guardTriggered: true,
      replanSucceeded: false,
      verdictTitle: `步数不足被 MAX_STEPS=${maxSteps} 护栏截断`,
      verdictDetail: "看到问题却还没查完备选方案就停了，需要放宽一点步数上限。",
    };
  }

  if (input.indoorGymOpen) {
    steps.push({
      stepNo: 3 + baseOffset,
      phase: "Decision",
      title: "Thought -> Final Answer：成功改签至「校体育馆室内主馆」",
      detail: `根据实时天气与场地空闲状态，「${activity}」平滑迁至校体育馆室内主馆，雨晒无忧！`,
      status: "ok",
    });
    return {
      weather: input.weather,
      indoorGymOpen: input.indoorGymOpen,
      mode: input.mode,
      maxSteps,
      stepsUsed: 3 + baseOffset,
      steps,
      finalVenue: "校体育馆室内主馆",
      planSafe: true,
      guardTriggered: false,
      replanSucceeded: true,
      verdictTitle: "ReAct 动态重规划成功：迁入校体育馆室内主馆！",
      verdictDetail: "经历 Thought -> Action -> Observation 循环，面对天气突变及时改道保安全。",
    };
  }

  // 体育馆也不开放：继续第 4 步检查 B203 多媒体汇报厅
  const stepNeededForBackup = 4 + baseOffset;
  if (maxSteps < stepNeededForBackup) {
    steps.push({
      stepNo: maxSteps,
      phase: "Guard",
      title: `步数护栏熔断：体育馆已满，但 MAX_STEPS=${maxSteps} 不足以继续搜备选教室`,
      detail: `二次改道需要至少 ${stepNeededForBackup} 步，请把 MAX_STEPS 调到 ≥ ${stepNeededForBackup} 后再运行。`,
      status: "blocked",
    });
    return {
      weather: input.weather,
      indoorGymOpen: input.indoorGymOpen,
      mode: input.mode,
      maxSteps,
      stepsUsed: maxSteps,
      steps,
      finalVenue: "体育馆满员且预算不足（未找到 B203）",
      planSafe: false,
      guardTriggered: true,
      replanSucceeded: false,
      verdictTitle: `体育馆被占且 MAX_STEPS=${maxSteps} 预算不足`,
      verdictDetail: "二级兜底场地还需要多走一步检索教学楼备选教室，请增大 MAX_STEPS 步数预算。",
    };
  }

  steps.push({
    stepNo: 3 + baseOffset,
    phase: "Action",
    title: "Thought -> Action：体育馆被占，继续检索教学楼 check_venue('B203 多媒体汇报厅')",
    detail: "Observation：B203 多媒体汇报厅全天空闲、冷暖空调正常，可容纳全部参赛同学！",
    status: "ok",
  });
  steps.push({
    stepNo: 4 + baseOffset,
    phase: "Decision",
    title: "Thought -> Final Answer：二级重规划成功！改为「B203 多媒体汇报厅」",
    detail: `经过两轮动态改签，避开暴雨/高温与满员体育馆，顺利锁定安全可控的「B203 多媒体汇报厅」！`,
    status: "ok",
  });

  return {
    weather: input.weather,
    indoorGymOpen: input.indoorGymOpen,
    mode: input.mode,
    maxSteps,
    stepsUsed: 4 + baseOffset,
    steps,
    finalVenue: "B203 多媒体汇报厅",
    planSafe: true,
    guardTriggered: false,
    replanSucceeded: true,
    verdictTitle: "多轮 ReAct 重规划胜利：转至 B203 多媒体汇报厅！",
    verdictDetail: "即便首选室内体育馆恰好满员，ReAct 依然能凭新一轮观察再改道备选教室，展现真正的自主规划弹性。",
  };
}

export const REACT_PLANNING_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "q1",
    prompt: "为什么「一次性把步骤写死的静态剧本」面对户外活动组织经常会翻车？",
    options: [
      { key: "A", text: "因为静态剧本只能写顺序结构，无法执行条件分支" },
      { key: "B", text: "它不会在每步后看真实观测并调整后续计划走向" },
      { key: "C", text: "每次运行都会默认跳过系统提示词里的活动名称" },
      { key: "D", text: "静态脚本无法把最终通知地点输出给下游用户" },
    ],
    answer: "B",
    explanation: "真实环境充满不确定性（如突发暴雨或场馆临时占用），静态计划缺乏 Observation 反馈环节，无法动态改签。",
  },
  {
    id: "q2",
    prompt: "在 ReAct（Reasoning + Acting）循环里，英文 Observation（观察）具体代表什么？",
    options: [
      { key: "A", text: "调用真实工具函数或接口后返回给模型的真实结果" },
      { key: "B", text: "大模型自己脑海里提前编造出来的一段未来天气" },
      { key: "C", text: "系统预先设定的最大允许推理步数上限控制参数" },
      { key: "D", text: "用来约束输出格式的固定结构化模板与字段名称" },
    ],
    answer: "A",
    explanation: "Thought 决定下一步该调什么工具，Action 真正执行调用，而 Observation 则是外部世界返回的真实反馈证据。",
  },
  {
    id: "q3",
    prompt: "当暴雨预警生效且备选的校体育馆又正在彩排被占用时，ReAct 智能体会怎么做？",
    options: [
      { key: "A", text: "假装没看见体育馆被占强行通知同学去现场排队" },
      { key: "B", text: "直接报废全部任务并把之前查到的天气全部清除" },
      { key: "C", text: "继续推理发起新一轮查教室工具调用再做决定" },
      { key: "D", text: "自动把天气参数改写为晴天以便满足最初户外方案" },
    ],
    answer: "C",
    explanation: "ReAct 的精髓就是闭环滚动修正：发现备用体育馆被占后，基于新 Observation 继续检索二级备选场地 B203。",
  },
  {
    id: "q4",
    prompt: "工程上线 ReAct 循环时，为什么必须像系安全带一样设置硬上限 MAX_STEPS？",
    options: [
      { key: "A", text: "确保单次模型回复的字数不会超过上下文窗口的限制" },
      { key: "B", text: "因为工具函数返回的结果长度不能超过固定字节" },
      { key: "C", text: "为了让天气工具在每轮返回完全一致的模拟晴天" },
      { key: "D", text: "避免外部接口抽风时智能体陷入无限重试烧毁预算" },
    ],
    answer: "D",
    explanation: "若缺少 MAX_STEPS 上限，当外部接口异常或模型卡在某一步，智能体会不断循环调工具，引发账单飙升与卡死。",
  },
  {
    id: "q5",
    prompt: "调试自主规划智能体时，MAX_STEPS 设得过小（例如 1）与过大（无上限）分别会怎样？",
    options: [
      { key: "A", text: "过小会导致复杂重规划半途停机，无上限会失控烧钱" },
      { key: "B", text: "过小会让模型变成只讲段子，过大则会清空长期槽位" },
      { key: "C", text: "两者没有任何工程差异，只要有天气数据都能直接完赛" },
      { key: "D", text: "设得越小反而让多阶段改签走得越快且准确率越高" },
    ],
    answer: "A",
    explanation: "护栏参数要取工程平衡点：过小让多跳推理半途被掐断，无上限又失去熔断保护，需匹配任务复杂度。",
  },
];
