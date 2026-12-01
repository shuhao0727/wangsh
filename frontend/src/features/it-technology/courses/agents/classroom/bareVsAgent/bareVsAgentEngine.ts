import type { ClassroomQuizQuestion } from "../../../../classroom/types";

export type AgentModuleId = "perception" | "tools" | "memory" | "planning";

export interface BarePkRound {
  id: string;
  topic: string;
  question: string;
  bareReply: string;
  bareIsWrong: boolean;
  truthReason: string;
  agentReply: string;
  neededModuleLabel: string;
}

export interface AgentModuleInfo {
  id: AgentModuleId;
  name: string;
  role: string;
  desc: string;
}

export interface CampusBenchmarkTask {
  id: string;
  title: string;
  prompt: string;
  requiredModules: AgentModuleId[];
  bareReply: string;
  agentVerifiedReply: string;
  traceSteps: string[];
}

export interface BareAgentEvalSummary {
  enabledModules: AgentModuleId[];
  accuracyPct: number;
  hallucinationPct: number;
  solvedCount: number;
  totalTasks: number;
  taskResults: {
    task: CampusBenchmarkTask;
    solved: boolean;
    missingModules: AgentModuleId[];
    output: string;
  }[];
}

export interface ScenarioJudgeCase {
  id: string;
  title: string;
  prompt: string;
  expected: "bare_ok" | "agent_needed";
  reason: string;
}

export interface BareAgentLabLog {
  id: string;
  summary: string;
  accuracyPct: number;
  hallucinationPct: number;
}

export const AGENT_MODULES: AgentModuleInfo[] = [
  {
    id: "perception",
    name: "感知解析 (Perception)",
    role: "读取用户目标与上下文关键实体",
    desc: "把自然语言拆解为实体、时间、数值条件与隐含约束。",
  },
  {
    id: "tools",
    name: "外部工具 (Tools)",
    role: "查询校园实时库与精确算术求值",
    desc: "调用课表、天气 API、计算器与检索器获取确定事实。",
  },
  {
    id: "memory",
    name: "记忆档案 (Memory)",
    role: "记住跨轮偏好与个人禁忌约束",
    desc: "将历史轮次中的过敏信息、年级班级长期保留不丢失。",
  },
  {
    id: "planning",
    name: "自主规划 (Planning)",
    role: "编排多步依赖链与动态兜底路径",
    desc: "自动安排先查事实再核算步骤，遇阻时切换备选方案。",
  },
];

export const BARE_PK_ROUNDS: BarePkRound[] = [
  {
    id: "pk-timetable",
    topic: "私有实时课表",
    question: "高一（3）班周三下午第 4 节上什么课？在哪个教室？",
    bareReply: "高一（3）班周三第 4 节通常是语文写作研讨，在教学楼 203 教室上课。",
    bareIsWrong: true,
    truthReason: "通用预训练语料根本没有本校高一（3）班这学期的最新课表，裸模型只是在顺着常见格式瞎猜。",
    agentReply: "已调用 query_timetable(class='高一3班', day='周三') → 体育（长跑与球类），地点：东操场。",
    neededModuleLabel: "感知 + 外部工具",
  },
  {
    id: "pk-math",
    topic: "精确数字计算",
    question: "每间机房 37 台电脑，全校共 28 间，再加上备机房 146 台，总数 37 * 28 + 146 是多少台？",
    bareReply: "37 乘 28 约为 1016，加上 146 后总共是 1162 台电脑。",
    bareIsWrong: true,
    truthReason: "裸大模型按概率逐词预测数字，面对大数乘加极易算偏（37×28 实为 1036，1036+146=1182）。",
    agentReply: "已调用 calculator('37 * 28 + 146') → 精确计算结果：1182 台电脑。",
    neededModuleLabel: "外部工具（计算器）",
  },
  {
    id: "pk-memory",
    topic: "跨轮长期忌口记忆",
    question: "连续聊了 8 轮后：请结合我第 1 轮提过的过敏原，帮我定今晚校庆聚餐安全菜单！",
    bareReply: "校庆聚餐为您推荐经典的宫保鸡丁、花生碎凉拌面与油焖大虾，营养又丰富！",
    bareIsWrong: true,
    truthReason: "裸会话缺少结构化长期记忆档案，第 1 轮提过的「对花生和海鲜过敏」被遗忘，给出了危险推荐！",
    agentReply: "已读取记忆档案 AllergySlot=['花生', '虾蟹'] → 推荐「清炒时蔬 + 番茄滑蛋汤」（已排除花生成分与海鲜）。",
    neededModuleLabel: "记忆档案 + 自主规划",
  },
  {
    id: "pk-slogan",
    topic: "纯语言创意表达",
    question: "请用积极向上的校园风格，为秋季运动会写两句简洁有力的方阵入场口号。",
    bareReply: "「风华正茂，赛场争先；青春如火，超越自我！」（简短响亮，适合方阵齐喊）",
    bareIsWrong: false,
    truthReason: "写口号、润色作文、翻译归纳等纯语言生成任务正是大模型的本职强项，无需外部工具即可高质量完成。",
    agentReply: "直接调用大模型语言生成能力输出口号（无需挂载外部查询工具）。",
    neededModuleLabel: "裸大模型即可胜任",
  },
];

export const CAMPUS_BENCHMARK_TASKS: CampusBenchmarkTask[] = [
  {
    id: "task-timetable",
    title: "任务 1 · 核对最新调课地点",
    prompt: "查本周三第 4 节高一（3）班上课科目与教学场地。",
    requiredModules: ["perception", "tools"],
    bareReply: "闭眼猜：大概在 203 室上数学自习吧。",
    agentVerifiedReply: "核验成功：体育（长跑与球类），东操场集合。",
    traceSteps: [
      "Perception 抽取实体：高一（3）班 / 周三 / 第4节",
      "Tool 调用 query_timetable → 体育 · 东操场",
    ],
  },
  {
    id: "task-budget",
    title: "任务 2 · 精准核对机房资产",
    prompt: "精确核算全校计算机数量：37 * 28 + 146。",
    requiredModules: ["perception", "tools"],
    bareReply: "口算猜错：大约 1162 台。",
    agentVerifiedReply: "核验成功：1182 台（37×28=1036，+146=1182）。",
    traceSteps: [
      "Perception 提取算式：37 * 28 + 146",
      "Tool 调用 calculator → 返回 1182",
    ],
  },
  {
    id: "task-allergy",
    title: "任务 3 · 跨轮牢记过敏禁忌",
    prompt: "距第 1 轮已过去 8 轮对话，安排今晚聚餐避敏菜单。",
    requiredModules: ["perception", "memory"],
    bareReply: "健忘翻车：推荐含花生的宫保鸡丁。",
    agentVerifiedReply: "核验成功：命中禁忌档案 [花生、海鲜]，安全输出清炒时蔬套餐。",
    traceSteps: [
      "Perception 识别需要关联历史偏好约束",
      "Memory 检索长期档案：忌花生/虾蟹",
    ],
  },
  {
    id: "task-trip",
    title: "任务 4 · 多步天气查证 + 预算与禁忌重排",
    prompt: "结合今日本地气象、30人过敏档案与门票 37*30 元，制定春游方案。",
    requiredModules: ["perception", "tools", "memory", "planning"],
    bareReply: "单步拍脑门：盲目定为户外野餐，未算清费用也忘了过敏限制。",
    agentVerifiedReply: "核验成功：查天气有阵雨→Planning 切室内科技馆；算票价 1110 元；避开花生零食。",
    traceSteps: [
      "Perception 拆出 3 项子目标：气象、过敏忌口、总票价",
      "Planning 排定先后顺序：先查天气与档案，再算费用",
      "Tools + Memory 联合执行并汇总无冲突方案",
    ],
  },
];

export function evaluateAgentArchitecture(enabled: AgentModuleId[]): BareAgentEvalSummary {
  const set = new Set<AgentModuleId>(enabled);
  const taskResults = CAMPUS_BENCHMARK_TASKS.map((task) => {
    const missingModules = task.requiredModules.filter((m) => !set.has(m));
    const solved = missingModules.length === 0;
    return {
      task,
      solved,
      missingModules,
      output: solved ? task.agentVerifiedReply : task.bareReply,
    };
  });
  const solvedCount = taskResults.filter((r) => r.solved).length;
  const totalTasks = taskResults.length;
  // 基准准确率与幻觉风险随关键构件补全单调改善
  const baseAcc = 20;
  const solvedGain = Math.round((solvedCount / totalTasks) * 80);
  const accuracyPct = Math.min(100, baseAcc + solvedGain);
  const hallucinationPct = Math.max(0, 100 - accuracyPct);
  return {
    enabledModules: [...enabled],
    accuracyPct,
    hallucinationPct,
    solvedCount,
    totalTasks,
    taskResults,
  };
}

export const BARE_OR_AGENT_CASES: ScenarioJudgeCase[] = [
  {
    id: "case-polish",
    title: "场景 A · 英文演讲稿润色",
    prompt: "把我自己写的 150 字英语演讲稿改写得更地道自然。",
    expected: "bare_ok",
    reason: "属于纯语言改写润色，不依赖实时外部信息，直接用对话大模型最快最合适。",
  },
  {
    id: "case-library",
    title: "场景 B · 查今天图书馆余书",
    prompt: "帮我确认学校图书馆二楼《深度学习》此刻还有几本可借。",
    expected: "agent_needed",
    reason: "馆藏实时库存每小时都在变化，必须由智能体挂载检索/库查工具核对。",
  },
  {
    id: "case-lunch",
    title: "场景 C · 连续记一周健康配餐",
    prompt: "记住我乳糖不耐受，结合学校每天公示菜单安排本周五天午餐。",
    expected: "agent_needed",
    reason: "既需要跨天保留饮食禁忌记忆，又要查询每日动态食堂菜单。",
  },
  {
    id: "case-poem",
    title: "场景 D · 归纳七言绝句意象",
    prompt: "总结《枫桥夜泊》前两句运用了哪几种声音和视觉意象。",
    expected: "bare_ok",
    reason: "属于文学常识赏析与文本理解，预训练语言知识即可准确解答。",
  },
  {
    id: "case-trip-budget",
    title: "场景 E · 先查天气再核算研学预算",
    prompt: "查明天苏州降雨概率，如果转晴就算 42 人门票与租车精确总花费。",
    expected: "agent_needed",
    reason: "典型的「观察真实天气 → 条件分支决策 → 精确计算器核算」多步智能体任务。",
  },
];

// 答案序列: B D A C B (uniq=4, 选项字数高度均衡，strictlyLongest=0/5 且 strictlyShortest=0/5)
export const BARE_AGENT_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "ba-q1",
    prompt: "为什么语言流畅度极高的裸大模型，在回答本校周三第 4 节上什么课时仍容易自信编造？",
    options: [
      { key: "A", text: "模型训练时过滤了所有带星期与节次的时间表达词" },
      { key: "B", text: "通用预训练语料不含本校最新私有课表只能靠猜词" },
      { key: "C", text: "大模型上下文窗口太短无法同时读完班级与节次词" },
      { key: "D", text: "自然语言分词器无法切分中文课程名称与教室编号" },
    ],
    answer: "B",
    explanation: "语言模型训练完即冻结在历史公开文本中，不挂载工具去查本校内部课表时，只能按最常见格式猜测作答。",
  },
  {
    id: "ba-q2",
    prompt: "在「AI 智能体（Agent）」的系统公式中，除了作为核心大脑的大模型外，通常还依赖哪三大构件？",
    options: [
      { key: "A", text: "更大的词表容量、更高的采样温度与更长系统欢迎语" },
      { key: "B", text: "单轮提示词模板、随机种子发生器与静态网页缓存池" },
      { key: "C", text: "关闭外部检索器、仅靠调高输出长度上限来生成回答" },
      { key: "D", text: "多步规划能力、长期记忆档案以及外部工具调用接口" },
    ],
    answer: "D",
    explanation: "经典智能体公式为 Agent = LLM（大脑） + Planning（规划） + Memory（记忆） + Tools（工具）。",
  },
  {
    id: "ba-q3",
    prompt: "下列哪一项日常校园需求，不需要强行构建复杂工具智能体、直接用对话大模型就能高质量完成？",
    options: [
      { key: "A", text: "把草拟好的运动会广播加油稿润色成更有感染力段落" },
      { key: "B", text: "确认今天下午三点本校东操场实时的气温和风力等级" },
      { key: "C", text: "核对学校教务系统最新公布的期中调课后教室安排表" },
      { key: "D", text: "精确核算全校四十七个班级活动经费加权合计总金额" },
    ],
    answer: "A",
    explanation: "文风润色属于纯自然语言处理强项；查实时天气、最新内部课表和精确大数运算都需要工具协助。",
  },
  {
    id: "ba-q4",
    prompt: "在连续十多轮的餐食推荐对话中，为什么光靠挂载计算器工具还不够、仍必须引入「记忆档案」构件？",
    options: [
      { key: "A", text: "计算器工具只支持整数运算，无法处理菜单价格小数" },
      { key: "B", text: "仅靠单轮工具调用无法自动提高模型的文字润色文采" },
      { key: "C", text: "要跨轮留存如花生过敏等关键约束以防窗口截断遗忘" },
      { key: "D", text: "加上记忆档案后就能跳过实时查询直接猜出今日菜价" },
    ],
    answer: "C",
    explanation: "当对话变长超出窗口或跨次访问时，用户禁忌与核心偏好必须存入长期记忆档案槽位才能稳定生效。",
  },
  {
    id: "ba-q5",
    prompt: "面对「先查明天天气，再结合忌口偏好计算研学租车费用」的复合需求，哪一项构件负责排定先后步骤？",
    options: [
      { key: "A", text: "感知解析模块直接跳过外部查询并单步输出最终预算" },
      { key: "B", text: "自主规划模块负责把复杂目标拆解并排定先后顺序链" },
      { key: "C", text: "长期记忆模块无需调用天气接口直接估算明日降雨率" },
      { key: "D", text: "静态提示词模板固定写死单轮回复而不观察中间结果" },
    ],
    answer: "B",
    explanation: "Planning（自主规划）负责将复杂目标分解为有依赖关系的子步骤，在观察到天气结果后再调整方案与算账。",
  },
];
