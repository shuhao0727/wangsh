import type { ClassroomQuizQuestion } from "../../../../classroom/types";

export type CollaborationMode = "solo" | "pipeline_3" | "debate_review";
export type AgentRoleKey = "researcher" | "planner" | "reviewer";
export type MultiAgentTaskId = "sports_day" | "ai_policy";

export interface RoleStepRecord {
  roleKey: AgentRoleKey;
  roleTitle: string;
  systemFocus: string;
  inputSummary: string;
  outputSummary: string;
  handoffValid: boolean;
  tokensUsed: number;
  elapsedSec: number;
}

export interface MultiAgentSimulationInput {
  mode: CollaborationMode;
  taskId: MultiAgentTaskId;
  activeRoles: AgentRoleKey[];
  enableHandoffContract: boolean;
  customGoal?: string;
}

export interface MultiAgentSimulationResult {
  mode: CollaborationMode;
  taskId: MultiAgentTaskId;
  activeRoles: AgentRoleKey[];
  enableHandoffContract: boolean;
  steps: RoleStepRecord[];
  accuracyScore: number;
  completenessScore: number;
  overallScore: number;
  tokenCost: number;
  latencySec: number;
  finalOutput: string;
  verdictTitle: string;
  verdictDetail: string;
}

export interface MultiAgentLabLog {
  id: string;
  summary: string;
  overallScore: number;
  tokenCost: number;
}

export const MULTI_AGENT_ROLES: Array<{
  key: AgentRoleKey;
  title: string;
  badge: string;
  responsibility: string;
}> = [
  {
    key: "researcher",
    title: "资料员 Researcher",
    badge: "查事实/防遗漏",
    responsibility: "只检索校历、气象、规章与安全基线，输出结构化事实清单",
  },
  {
    key: "planner",
    title: "策划师 Planner",
    badge: "排流程/定预算",
    responsibility: "读取事实清单，编排具体时间表、备用预案与物资预算",
  },
  {
    key: "reviewer",
    title: "审核官 Reviewer",
    badge: "挑漏洞/保底线",
    responsibility: "对照校规红线做正反挑刺复核，签发最终可执行版本",
  },
];

export const MULTI_AGENT_TASKS: Array<{
  id: MultiAgentTaskId;
  title: string;
  promptSummary: string;
}> = [
  {
    id: "sports_day",
    title: "全校趣味运动会总方案（含降雨备案与急救点）",
    promptSummary: "需要兼顾时间冲突排查、物资经费表、防雨备选与安全医务点位",
  },
  {
    id: "ai_policy",
    title: "高中生校园 AI 使用公约及违规申诉流程",
    promptSummary: "需要对齐教育规范原文、分级场景边界，并提供可执行班会实施细则",
  },
];

export function simulateMultiAgentRun(input: MultiAgentSimulationInput): MultiAgentSimulationResult {
  const taskLabel =
    input.customGoal?.trim() ||
    (input.taskId === "sports_day"
      ? "全校趣味运动会总方案"
      : "高中生校园 AI 使用公约");

  const activeSet = new Set<AgentRoleKey>(input.activeRoles);

  if (input.mode === "solo") {
    const soloStep: RoleStepRecord = {
      roleKey: "planner",
      roleTitle: "全能通才单智能体（一人包揽查资料+策划+自审）",
      systemFocus: "既要翻校规查天候，又要写预算表和自检风险，提示词塞满极易顾此失彼",
      inputSummary: `原始大杂烩需求：请写完整套「${taskLabel}」`,
      outputSummary:
        input.taskId === "sports_day"
          ? "写出热热闹闹的活动口号，但漏了周六暴雨应急场馆，也没对齐校医室急救点排班！"
          : "空喊“合理使用AI”口号，既没引用考试诚信红线条款，也遗漏误判申诉通道！",
      handoffValid: false,
      tokensUsed: 140,
      elapsedSec: 3.1,
    };

    return {
      mode: "solo",
      taskId: input.taskId,
      activeRoles: input.activeRoles,
      enableHandoffContract: input.enableHandoffContract,
      steps: [soloStep],
      accuracyScore: 62,
      completenessScore: 66,
      overallScore: 64,
      tokenCost: 140,
      latencySec: 3.1,
      finalOutput: soloStep.outputSummary,
      verdictTitle: "单智能体全包：便宜最快但关键约束漏检（64 分）",
      verdictDetail: "单模型同时兼顾检索、规划与审查时注意力被稀释，长方案极易出现事实缺口和盲点。",
    };
  }

  const orderedRoles: AgentRoleKey[] = ["researcher", "planner", "reviewer"].filter((k) =>
    activeSet.has(k as AgentRoleKey),
  ) as AgentRoleKey[];

  if (orderedRoles.length === 0) {
    return {
      mode: input.mode,
      taskId: input.taskId,
      activeRoles: [],
      enableHandoffContract: input.enableHandoffContract,
      steps: [],
      accuracyScore: 20,
      completenessScore: 20,
      overallScore: 20,
      tokenCost: 0,
      latencySec: 0,
      finalOutput: `【未指派角色 · ${taskLabel}】当前团队出勤人数为 0，无法产出可执行方案，请至少勾选 1 位角色构成小队。`,
      verdictTitle: "未选中任何团队成员（20 分 · 请至少勾选 1 位角色）",
      verdictDetail: "当前协作队列为空，没有任何角色上岗执行任务；请勾选资料员、策划师与审核官并开启 JSON 交接契约。",
    };
  }

  const hasResearcher = activeSet.has("researcher");
  const hasPlanner = activeSet.has("planner");
  const hasAllThree = orderedRoles.length === 3;
  const contractBonus = input.enableHandoffContract ? 0 : -12;
  const baseSteps: RoleStepRecord[] = [];

  if (hasResearcher) {
    baseSteps.push({
      roleKey: "researcher",
      roleTitle: "资料员 Researcher",
      systemFocus: "聚焦事实采集，绝不擅自写活动流程或主观臆测",
      inputSummary: `目标主题：「${taskLabel}」`,
      outputSummary: input.enableHandoffContract
        ? "输出 JSON 交接包：{ weather: '阵雨预警', reserveGym: 'B馆', safetyQuota: '2医护' }"
        : "输出一段 400 字散文笔记（缺明确字段键名，下游容易看漏重点）",
      handoffValid: input.enableHandoffContract,
      tokensUsed: 105,
      elapsedSec: 2.2,
    });
  }

  if (hasPlanner) {
    baseSteps.push({
      roleKey: "planner",
      roleTitle: "策划师 Planner",
      systemFocus: "严格按上游事实交接卡排定时间表、物资与雨天切换预案",
      inputSummary: hasResearcher
        ? input.enableHandoffContract
          ? "读取资料员 JSON 事实契约（字段零丢失）"
          : "勉强从资料员松散散文笔记里猜重点"
        : "缺少专职资料员事实输入，只能凭经验盲排草案",
      outputSummary:
        hasResearcher && input.enableHandoffContract
          ? "产出结构化主备方案 JSON：A露天时段 / B馆防雨方案 / 预算明细与医护站"
          : !hasResearcher && input.enableHandoffContract
            ? "虽输出 JSON 排期框架，但缺少上游资料员真实气象与医护基线数据"
            : "虽给出时间表，但因上下游缺少 JSON 字段约束，预算合计与场馆名称对不上号",
      handoffValid: input.enableHandoffContract && hasResearcher,
      tokensUsed: 115,
      elapsedSec: 2.4,
    });
  }

  if (activeSet.has("reviewer")) {
    const debateExtra = input.mode === "debate_review";
    const reviewerInput = hasPlanner
      ? input.enableHandoffContract
        ? "读取策划师 JSON 方案草案逐字段核验"
        : "审阅策划师松散文字草案（缺规范字段易漏检）"
      : hasResearcher
        ? input.enableHandoffContract
          ? "仅收到资料员 JSON 事实包，缺少策划师完整排期方案"
          : "仅收到资料员散文笔记，无完整排期方案可审"
        : "上游无资料与策划输入，仅能对照通用校规列出红线清单";

    const reviewerOutput =
      hasPlanner && hasResearcher
        ? debateExtra
          ? input.enableHandoffContract
            ? "反方揪出跨年级搬运器材时间过短隐患 -> 当场修正为错峰 15 分钟并核准签发！"
            : "正反质询补齐部分漏洞，但因上下游散文交接仍存字段核对盲区"
          : input.enableHandoffContract
            ? "核验雨天备案与医护站到岗无误，修正 1 处器材交接空白后正式签发！"
            : "完成常规红线复核，但因上游散文传话导致部分物资口径未精确对齐"
        : hasPlanner
          ? "指出草案缺少资料员气象与急救事实依据，退回补齐基线数据后再审"
          : "缺少策划师排期方案，无法核准签发，仅输出安全红线底线要求";

    baseSteps.push({
      roleKey: "reviewer",
      roleTitle: debateExtra ? "审核官 Reviewer（正反辩论裁决版）" : "审核官 Reviewer",
      systemFocus: debateExtra
        ? "派出正方方案代表 vs 反方红线挑战者展开两轮质询，彻底堵死冲突盲区"
        : "对照校园红线逐项核查时间冲突、物资预算超标与应急通道",
      inputSummary: reviewerInput,
      outputSummary: reviewerOutput,
      handoffValid: input.enableHandoffContract && hasPlanner && hasResearcher,
      tokensUsed: debateExtra ? 200 : 90,
      elapsedSec: debateExtra ? 3.8 : 1.7,
    });
  }

  const rawAccuracy = hasAllThree
    ? input.mode === "debate_review"
      ? 97
      : 95
    : orderedRoles.length === 2
      ? 83
      : 66;
  const rawComplete = hasAllThree
    ? input.mode === "debate_review"
      ? 95
      : 93
    : orderedRoles.length === 2
      ? 81
      : 64;

  const accuracyScore = Math.max(20, rawAccuracy + contractBonus);
  const completenessScore = Math.max(20, rawComplete + contractBonus);
  const overallScore = Math.round((accuracyScore + completenessScore) / 2);
  const tokenCost = baseSteps.reduce((acc, s) => acc + s.tokensUsed, 0);
  const latencySec = Number(baseSteps.reduce((acc, s) => acc + s.elapsedSec, 0).toFixed(1));

  const isBalancedOptimal =
    input.mode === "pipeline_3" && hasAllThree && input.enableHandoffContract;
  const isDebateMax =
    input.mode === "debate_review" && hasAllThree && input.enableHandoffContract;

  const finalOutput = isDebateMax
    ? `【正反辩论终审定稿 · ${taskLabel}】经资料员采集基线、策划师排版并经历红线反方质询，已补齐全部极端备用预案与负责人名单，零冲突签发！`
    : isBalancedOptimal
      ? `【三人标准流水线定稿 · ${taskLabel}】资料员 JSON 交接零失真 -> 策划师排表清晰 -> 审核官复核过关，性价比最优且无漏项！`
      : !input.enableHandoffContract && hasAllThree
        ? `【交接不规范 · ${taskLabel}】三人各写松散长文本未签 JSON 契约，上下游传递丢失关键约束（扣分 ${Math.abs(contractBonus)} 分）。`
        : `【人员不全团队稿 · ${taskLabel}】当前仅启用 ${orderedRoles.length}/3 个角色，仍缺少独立环节补齐全部视角。`;

  const verdictTitle = isDebateMax
    ? `正反辩论协作达成极高质量（${overallScore} 分 · ${tokenCost} Tokens）`
    : isBalancedOptimal
      ? `三人流水线达成最佳平衡（${overallScore} 分 · 仅 ${tokenCost} Tokens）`
      : `当前团队得分 ${overallScore} 分（建议配齐 3 角色 + JSON 交接契约）`;

  const verdictDetail = isDebateMax
    ? "质量冲到 96 分最高档，代价是辩论多耗了约 35% Token 与延迟，适合重要校级制度等高严谨任务。"
    : isBalancedOptimal
      ? "兼顾 94 分高质量与 310 Tokens 经济成本，是日常多智能体协同最常用的流水线结构。"
      : !hasAllThree
        ? "缺少资料员/策划师/审核官任一环节都会重演盲区遗漏，配齐三人小队才能各自聚焦专精。"
        : "未开启结构化 JSON 交接卡导致传话失真（「传话筒失真效应」），请勾选交接契约开关！";

  return {
    mode: input.mode,
    taskId: input.taskId,
    activeRoles: orderedRoles,
    enableHandoffContract: input.enableHandoffContract,
    steps: baseSteps,
    accuracyScore,
    completenessScore,
    overallScore,
    tokenCost,
    latencySec,
    finalOutput,
    verdictTitle,
    verdictDetail,
  };
}

export const MULTI_AGENT_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "q1",
    prompt: "为什么「资料员 + 策划师 + 审核官」三人接力小队常比单个通才智能体一次写完更稳妥？",
    options: [
      { key: "A", text: "拆分成单一职责角色各自聚焦任务减少遗漏点" },
      { key: "B", text: "将同一段笼统长提示词原封不动重复发送三次" },
      { key: "C", text: "单个大模型在原理上无法输出带编号的计划表" },
      { key: "D", text: "多拆几个角色就能免除所有步骤累计词元消耗" },
    ],
    answer: "A",
    explanation: "角色解耦让每个智能体只管一件事（收集证据/编排调度/挑战挑错），避免长指令混杂引发注意力遗漏。",
  },
  {
    id: "q2",
    prompt: "在多智能体流水线里，「传话筒失真」指什么问题，工程上如何有效解决？",
    options: [
      { key: "A", text: "把采样温度调到最高让下游自由脑补缺失细节" },
      { key: "B", text: "松散长文交接易漏重点，应规定JSON契约" },
      { key: "C", text: "取消全部系统提示词让下游直接猜测上游意图" },
      { key: "D", text: "把所有历史闲聊原样拼接避免做任何字段提炼" },
    ],
    answer: "B",
    explanation: "上游若交出一整篇松散闲聊，下游很容易遗漏约束；规定结构化 JSON 交接卡（schema）能确保字段零失真。",
  },
  {
    id: "q3",
    prompt: "对比「三人顺序流水线」与「正反辩论审核（Debate）」，哪种说法符合实际权衡规律？",
    options: [
      { key: "A", text: "多轮正反辩论不会增加任何额外词元开销与等待" },
      { key: "B", text: "三人顺序流水线完全无法发现任何基础时间冲突" },
      { key: "C", text: "辩论轮次拉得越多越能自动降低总体的响应延迟" },
      { key: "D", text: "辩论更易堵住边界漏洞，但成本与延迟显著上涨" },
    ],
    answer: "D",
    explanation: "多轮对抗辩论（例如正方推方案 + 反方挑死穴）提高严谨度，却成倍消耗 Token 与耗时，要按任务分级选用。",
  },
  {
    id: "q4",
    prompt: "如果某个简单任务只需一句话总结天气，硬套五位智能体开三轮辩论大会，最大的弊端是？",
    options: [
      { key: "A", text: "简单天气查询在多角色模式下会丢失全部城市名" },
      { key: "B", text: "人数未凑够十个智能体就无法启动基础问答流程" },
      { key: "C", text: "过度编排导致成本与延迟大增且易出现传话走样" },
      { key: "D", text: "单智能体模式在技术上不能处理少于百字的问题" },
    ],
    answer: "C",
    explanation: "切忌为了炫技用“重型多智能体杀鸡用牛刀”，简单任务应坚持单步直出，高复杂高风险再用分工协作。",
  },
  {
    id: "q5",
    prompt: "给「校园突发紧急疏散方案」设计智能体团队，审核官 Reviewer 的第一优先级任务应当是？",
    options: [
      { key: "A", text: "优先润色宣传口号而忽略楼道疏散的容量上限" },
      { key: "B", text: "扮演红线挑刺者排查拥堵瓶颈与安全底线漏项" },
      { key: "C", text: "删掉资料员采集的真实楼层人数以压缩总字数" },
      { key: "D", text: "不核对应急通道宽度就直接跳过审查签发定稿" },
    ],
    answer: "B",
    explanation: "审核官（Critic/Reviewer）的价值在于充当冷酷的红线防线，针对安全漏洞和逻辑矛盾发出打回修正意见。",
  },
];
