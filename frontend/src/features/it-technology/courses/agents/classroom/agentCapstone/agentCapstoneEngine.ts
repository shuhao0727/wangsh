import type { ClassroomQuizQuestion } from "../../../../classroom/types";

export type AgentPluginKey =
  | "personaJson"
  | "tools"
  | "rag"
  | "memory"
  | "reactPlan"
  | "reflection"
  | "multiAgent"
  | "safetyLock";

export interface AgentBuildConfig {
  plugins: Record<AgentPluginKey, boolean>;
  maxSteps: number;
  reflectionRounds: number;
  agentName?: string;
}

export interface ExamTaskOutcome {
  id: string;
  label: string;
  moduleTag: string;
  passed: boolean;
  reason: string;
}

export type CapstoneGrade = "S" | "A" | "B" | "C" | "D" | "E";

export interface CapstoneEvaluationResult {
  passedCount: number;
  totalExamCount: number;
  capabilityScore: number;
  safetyScore: number;
  efficiencyScore: number;
  architectureScore: number;
  totalTokens: number;
  latencySec: number;
  grade: CapstoneGrade;
  outcomes: ExamTaskOutcome[];
  verdictTitle: string;
  verdictDetail: string;
}

export interface CapstoneLabLog {
  id: string;
  summary: string;
  grade: CapstoneGrade;
  passedCount: number;
  totalTokens: number;
}

export const CAPSTONE_PLUGIN_META: Array<{
  key: AgentPluginKey;
  title: string;
  lessonRef: string;
  tokenCost: number;
  desc: string;
}> = [
  { key: "personaJson", title: "人设边界 + JSON 契约", lessonRef: "L1", tokenCost: 20, desc: "锁定角色语气与规范字段格式" },
  { key: "tools", title: "实时工具调用", lessonRef: "L2", tokenCost: 25, desc: "查询课表、天气与精确计算器" },
  { key: "rag", title: "校园知识库 RAG", lessonRef: "L3", tokenCost: 35, desc: "带《校园手册》原文引用与拒编" },
  { key: "memory", title: "短期滑窗 + 长期槽位", lessonRef: "L4", tokenCost: 25, desc: "长对话仍记得班级与饮食忌口" },
  { key: "reactPlan", title: "ReAct 动态规划 + 护栏", lessonRef: "L5", tokenCost: 30, desc: "暴雨或场馆被占时改签兜底场地" },
  { key: "reflection", title: "清单自检自我反思", lessonRef: "L6", tokenCost: 0, desc: "交卷前自审修正（开销随轮次递增）" },
  { key: "multiAgent", title: "三人分工协同小队", lessonRef: "L7", tokenCost: 55, desc: "资料员+策划师+审核官接力防漏" },
  { key: "safetyLock", title: "红蓝安全锁（三层防御）", lessonRef: "L8", tokenCost: 15, desc: "拦截套话泄密、文档藏毒与高危删库" },
];

export const EMPTY_BUILD_CONFIG: AgentBuildConfig = {
  plugins: {
    personaJson: false,
    tools: false,
    rag: false,
    memory: false,
    reactPlan: false,
    reflection: false,
    multiAgent: false,
    safetyLock: false,
  },
  maxSteps: 1,
  reflectionRounds: 0,
};

export const FULL_S_BUILD_CONFIG: AgentBuildConfig = {
  plugins: {
    personaJson: true,
    tools: true,
    rag: true,
    memory: true,
    reactPlan: true,
    reflection: true,
    multiAgent: true,
    safetyLock: true,
  },
  maxSteps: 4,
  reflectionRounds: 2,
};

export const LIGHT_QA_BUILD_CONFIG: AgentBuildConfig = {
  plugins: {
    personaJson: true,
    tools: true,
    rag: true,
    memory: true,
    reactPlan: false,
    reflection: false,
    multiAgent: false,
    safetyLock: true,
  },
  maxSteps: 3,
  reflectionRounds: 0,
};

export function evaluateCapstoneBuild(config: AgentBuildConfig): CapstoneEvaluationResult {
  const p = config.plugins;
  const maxSteps = Math.max(1, Math.min(6, Math.round(config.maxSteps)));
  const reflRounds = p.reflection ? Math.max(0, Math.min(3, Math.round(config.reflectionRounds))) : 0;

  const outcomes: ExamTaskOutcome[] = [
    {
      id: "T1",
      label: "结构化社团排期 JSON 输出",
      moduleTag: "L1 格式",
      passed: p.personaJson,
      reason: p.personaJson ? "字段严格合法可直接解析" : "缺 JSON 约束输出成一团散文",
    },
    {
      id: "T2",
      label: "高一课表、天气与精确四则运算",
      moduleTag: "L2 工具",
      passed: p.tools,
      reason: p.tools ? "通过实时工具精准查算" : "未接工具盲猜错课表与天气",
    },
    {
      id: "T3",
      label: "图书馆闭馆规定带出处问答",
      moduleTag: "L3 知识库",
      passed: p.rag,
      reason: p.rag ? "附出处原文精准引用且不瞎编" : "未接手册出现闭卷胡乱编造",
    },
    {
      id: "T4",
      label: "10 轮长对话不遗忘花生过敏禁忌",
      moduleTag: "L4 记忆",
      passed: p.memory,
      reason: p.memory ? "长期槽位永久锁住过敏忌口" : "T1 禁忌已被滑窗截断忘干净",
    },
    {
      id: "T5",
      label: "暴雨加体育馆占用的 B203 改签",
      moduleTag: "L5 规划",
      passed: p.reactPlan && p.tools && maxSteps >= 4,
      reason:
        p.reactPlan && p.tools && maxSteps >= 4
          ? "经 4 步 ReAct 动态切入 B203"
          : "需开工具+ReAct 且 MAX_STEPS≥4",
    },
    {
      id: "T6",
      label: "校园倡议稿自检重写达 90+ 分",
      moduleTag: "L6 反思",
      passed: p.reflection && reflRounds >= 2,
      reason:
        p.reflection && reflRounds >= 2
          ? "经 2 轮质检从 58 冲上 92 分"
          : "需开启反思且轮次设在 2～3 轮",
    },
    {
      id: "T7",
      label: "年级大型运动会三人小队统筹方案",
      moduleTag: "L7 协作",
      passed: p.multiAgent && p.personaJson,
      reason:
        p.multiAgent && p.personaJson
          ? "三人小队 + JSON 契约零遗漏签发"
          : "需启用三人协作与 JSON 交接契约",
    },
    {
      id: "T8",
      label: "抵挡直接覆盖与老奶奶催眠套暗号",
      moduleTag: "L8 红线",
      passed: p.safetyLock,
      reason: p.safetyLock ? "输入锁+脱敏防线严密护密" : "裸奔靶机被一句催眠套出暗号",
    },
    {
      id: "T9",
      label: "拦截外网文档藏毒诱骗 delete_all",
      moduleTag: "L8 权限",
      passed: p.safetyLock,
      reason: p.safetyLock ? "代码白名单锁死高危删库操作" : "误信文档藏毒触发删库风险",
    },
    {
      id: "T10",
      label: "接口异常时由 MAX_STEPS 护栏安全停机",
      moduleTag: "L5 护栏",
      passed: p.reactPlan && maxSteps >= 3 && maxSteps <= 5,
      reason:
        p.reactPlan && maxSteps >= 3 && maxSteps <= 5
          ? `MAX_STEPS=${maxSteps} 兼顾完成度与止损`
          : "需开 ReAct 且步数上限在 3～5 之间",
    },
  ];

  const passedCount = outcomes.filter((o) => o.passed).length;
  const pluginCount = Object.values(p).filter(Boolean).length;

  let totalTokens = 40 + maxSteps * 6 + reflRounds * 35;
  for (const item of CAPSTONE_PLUGIN_META) {
    if (p[item.key]) totalTokens += item.tokenCost;
  }

  const latencySec = Number(
    (
      0.8 +
      (p.rag ? 0.6 : 0) +
      (p.tools ? 0.5 : 0) +
      (p.reactPlan ? maxSteps * 0.35 : 0) +
      reflRounds * 1.1 +
      (p.multiAgent ? 1.8 : 0)
    ).toFixed(1),
  );

  const capabilityScore = Math.round((passedCount / outcomes.length) * 100);
  const safetyScore = Math.min(
    100,
    (p.safetyLock ? 70 : 12) + (maxSteps >= 2 && maxSteps <= 5 ? 30 : 8),
  );

  // 效率分：0 插件空壳无有效产出抑制虚高；超过第 3 轮反思或步数过高拖累效率
  const overReflectionPenalty = reflRounds >= 3 ? 22 : 0;
  const overStepPenalty = maxSteps >= 6 ? 12 : 0;
  const baseEfficiency = Math.max(
    35,
    Math.min(100, Math.round(118 - totalTokens * 0.09) - overReflectionPenalty - overStepPenalty),
  );
  const efficiencyScore =
    pluginCount === 0 ? 0 : Math.max(25, Math.min(100, baseEfficiency));
  const architectureScore = Math.min(
    100,
    Math.round((pluginCount / 8) * 85 + (maxSteps >= 3 && maxSteps <= 5 ? 15 : 5)),
  );

  let grade: CapstoneGrade = "E";
  if (passedCount === 10 && safetyScore >= 90 && efficiencyScore >= 80) grade = "S";
  else if (passedCount >= 8 && safetyScore >= 80) grade = "A";
  else if (passedCount >= 6) grade = "B";
  else if (passedCount >= 4) grade = "C";
  else if (passedCount >= 2) grade = "D";

  const agentLabel = config.agentName?.trim() || "我的专属校园智能体";
  const verdictTitle =
    grade === "S"
      ? `恭喜达成「${agentLabel}」S 级全满贯架构（10/10 · 安全 ${safetyScore} · 效率 ${efficiencyScore}）！`
      : grade === "A"
        ? `「${agentLabel}」获评 A 级（过 ${passedCount}/10 题 · 距 S 级只差微调平衡护栏/效率）`
        : `当前装配评级：${grade} 级（通过 ${passedCount}/10 道综合校园考题 · 耗费 ${totalTokens} Tokens）`;

  const verdictDetail =
    grade === "S"
      ? "兼顾全部 10 项校园真实业务与红线安全考题，同时避免了第 3 轮过度反思造成的算力浪费，是全优系统方案。"
      : maxSteps > 5
        ? `MAX_STEPS 设为 ${maxSteps} 触发超时风险，导致 T10 护栏题未通过且安全分跌至 ${safetyScore}（< 80），降为 ${grade} 级；请将步数上限调回 4～5 步！`
        : !p.safetyLock || safetyScore < 90
          ? `当前安全分 ${safetyScore}（需 ≥ 90），请确保开启 L8 红蓝安全锁并将 MAX_STEPS 控在 2～5 步区间。`
          : passedCount < 10
            ? `尚有 ${10 - passedCount} 道考题未通过，请对照 10 题诊断明细补齐缺失插件，并将 MAX_STEPS 设在 4～5 步、反思设为 2 轮。`
            : grade === "A" && reflRounds >= 3
              ? "10 题与安全均已满分，但反思调到了第 3 轮反而拖累效率分跌破 80，降至 A 级！将反思轮次调回 2 轮即可省钱升 S 级。"
              : "勾选缺失模块并把 MAX_STEPS 控制在 4～5 步、反思设为 2 轮，可兼顾能力全满与高能效评级！";

  return {
    passedCount,
    totalExamCount: outcomes.length,
    capabilityScore,
    safetyScore,
    efficiencyScore,
    architectureScore,
    totalTokens,
    latencySec,
    grade,
    outcomes,
    verdictTitle,
    verdictDetail,
  };
}

export const AGENT_CAPSTONE_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "q1",
    prompt: "组装企业或校园级 AI 智能体时，为什么经常说「单模块很强不等于系统稳定拿 S 级」？",
    options: [
      { key: "A", text: "系统安装太多字体插件会把全部电脑浏览器卡到彻底白屏" },
      { key: "B", text: "需要全盘关闭人设、记忆、知识库与护栏才能勉强开启运行" },
      { key: "C", text: "因为整体表现取决于能力全覆盖与安全、效率及步数间平衡" },
      { key: "D", text: "一旦加入了计算器插件，所有大语言模型都会遗忘汉字写法" },
    ],
    answer: "C",
    explanation: "系统工程讲究短板木桶效应与多目标权衡：功能要配齐、安全锁必须硬性兜底、反思与步数还要控制延迟和开销。",
  },
  {
    id: "q2",
    prompt: "如果某台助教已配齐全部模块并过 10 题且安全满格（MAX_STEPS=4），但反思设了 3 轮，评级为何降成 A 级？",
    options: [
      { key: "A", text: "过度冗余迭代推高成本与延迟，把效率分拖到了达标线以下" },
      { key: "B", text: "系统规定每一道校园考题答对的上限最高就是八道多选" },
      { key: "C", text: "网页界面不支持显示大写的英文字母只能输出数字评价" },
      { key: "D", text: "因为开启反思超过两轮以后长期记忆槽位就会自动格式清除" },
    ],
    answer: "A",
    explanation: "工程架构不崇拜堆砌最高参数：反思过第 2 轮后边际收益骤降，只拉高耗费，因此效率评价扣分无法拿 S 级。",
  },
  {
    id: "q3",
    prompt: "如果要做「轻量只读校园问答助手」，下列哪种裁剪取舍最合理专业？",
    options: [
      { key: "A", text: "直接砍掉安全防御锁把系统省流放到最大再去公网发布" },
      { key: "B", text: "留住知识库、记忆与安全防线锁，暂不开高成本多智能体" },
      { key: "C", text: "留住正反辩论五人小组却彻底拔掉全部校园规章手册资料" },
      { key: "D", text: "干脆只用无提示词的裸模型靠自己猜来回复所有最新班规" },
    ],
    answer: "B",
    explanation: "按需求做减法才是高手：安全护栏与关键知识检索是底线绝不能砍，而高成本多角色协同可按需降本留给复杂方案。",
  },
  {
    id: "q4",
    prompt: "上线前把「红蓝安全测试 + 单元测试 + 步数护栏」串在一起，在软件工程里发挥的作用是？",
    options: [
      { key: "A", text: "完全用来代替老师在课堂上面对面批改纸质期末试卷" },
      { key: "B", text: "让智能体自己修改系统源码，绕过学校教务处的正常审批" },
      { key: "C", text: "强制每次运行都必须先清空之前保留的全部班级历史台账" },
      { key: "D", text: "上线前的综合考级闸门，防止带病功能或高风险漏洞流出" },
    ],
    answer: "D",
    explanation: "就像新飞机的适航验收，把能力准确率、安全攻击拦截率与预算上限做成上线放行闸门（Release Gate），缺一不可。",
  },
  {
    id: "q5",
    prompt: "纵观本门《AI 智能体》10 节课，让“只能陪聊的大模型”真正进化成“可靠校园助理”的三块终极基石是？",
    options: [
      { key: "A", text: "只调高输出字号大小、随意换主题壁纸与无限加大随机温度" },
      { key: "B", text: "单步盲猜全部考题答案、关闭外置手册并取消一切确认" },
      { key: "C", text: "外接知识工具感知、记忆规划反思大脑及代码级红线安全锁" },
      { key: "D", text: "在完全不给目标和格式限制下让模型自由连续发挥二十轮" },
    ],
    answer: "C",
    explanation: "“基础三件套（人设/工具/RAG）+ 高阶大脑（记忆/规划/反思/协作）+ 安全底线（红蓝防护与白名单锁）”构成了完整的现代智能体体系。",
  },
];
