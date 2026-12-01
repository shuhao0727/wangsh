import type { ClassroomQuizQuestion } from "../../../../classroom/types";

export type ReflectionTaskId = "essay" | "code";
export type RubricItemKey = "facts" | "structure" | "constraints" | "tone";

export interface RubricItemSpec {
  key: RubricItemKey;
  label: string;
  weightR1: number;
  weightR2: number;
  description: string;
}

export interface ReflectionRoundSnapshot {
  round: number;
  stageLabel: string;
  draftText: string;
  critiqueNotes: string[];
  score: number;
  tokenCost: number;
}

export interface ReflectionSimulationInput {
  taskId: ReflectionTaskId;
  rounds: number;
  enabledRubrics: RubricItemKey[];
  stopThreshold: number;
  customTopic?: string;
}

export interface ReflectionSimulationResult {
  taskId: ReflectionTaskId;
  requestedRounds: number;
  executedRounds: number;
  initialScore: number;
  finalScore: number;
  scoreGain: number;
  stoppedEarly: boolean;
  totalTokenCost: number;
  snapshots: ReflectionRoundSnapshot[];
}

export interface ReflectionLabLog {
  id: string;
  summary: string;
  finalScore: number;
  executedRounds: number;
  stoppedEarly: boolean;
}

export const RUBRIC_ITEMS: RubricItemSpec[] = [
  {
    key: "facts",
    label: "关键论据与边界检查",
    weightR1: 8,
    weightR2: 4,
    description: "核对校园事实依据、空列表/除零等边界条件是否遗漏",
  },
  {
    key: "structure",
    label: "逻辑分层结构清楚",
    weightR1: 7,
    weightR2: 3,
    description: "避免流水账，按“现象-机理-建议”总分总或函数拆分",
  },
  {
    key: "constraints",
    label: "严守字数与格式约束",
    weightR1: 5,
    weightR2: 3,
    description: "对齐字数上限、必需返回值字段及分点清单要求",
  },
  {
    key: "tone",
    label: "读者视角与语言润色",
    weightR1: 2,
    weightR2: 2,
    description: "去掉空洞废话与生硬腔调，读起来清晰有力",
  },
];

const ESSAY_DRAFTS = [
  "AI 很有用，同学可以用它写东西查资料，科技改变生活，未来大家都得学人工智 能，我们要珍惜时间好好学习，总之非常厉害。（无校园具体案例、缺结构分层、口号化严重）",
  "第一版修订：补充了“校园图书馆借阅问答”案例并分段论述了效率提升与数据真实性边界，但末尾仍缺可落地的同学行动公约。",
  "第二版精修：按「效率增益—幻觉核验—校园倡议」三段重构，引用本周校园 RAG 实验数据（从闭卷误答降至零幻觉），并提出两条具体使用公约，文字凝练有力。",
  "第三版过润：在已达标的文本里反复替换近义词（“显著提升”改为“卓有成效地促成跃升”），语义几乎无增量却多花一倍 Token。",
];

const CODE_DRAFTS = [
  "def avg(scores):\n    return sum(scores) / len(scores)\n# 缺点：遇到空列表 scores=[] 直接抛出 ZeroDivisionError 崩溃，且未四舍五入与缺文档说明",
  "def avg(scores):\n    if len(scores) == 0:\n        return 0.0\n    return sum(scores) / len(scores)\n# 已修补空列表崩溃边界，但尚未保留两位小数且缺少参数类型提示",
  "def calc_safe_avg(scores: list[float]) -> float:\n    \"\"\"安全计算成绩均分，空列表兜底返回 0.0 并保留两位小数。\"\"\"\n    if not scores:\n        return 0.0\n    return round(sum(scores) / len(scores), 2)",
  "def calc_safe_avg(scores: list[float]) -> float:\n    # 强行追加冗余变量与过度防御分支，功能与 R2 完全等价却拉长了维护体积",
];

export function simulateReflectionLoop(input: ReflectionSimulationInput): ReflectionSimulationResult {
  const requestedRounds = Math.max(0, Math.min(3, Math.round(input.rounds)));
  const activeSet = new Set(input.enabledRubrics);
  const rubrics = RUBRIC_ITEMS.filter((r) => activeSet.has(r.key));
  const drafts = input.taskId === "essay" ? ESSAY_DRAFTS : CODE_DRAFTS;
  const topicNote = input.customTopic?.trim();

  const snapshots: ReflectionRoundSnapshot[] = [
    {
      round: 0,
      stageLabel: "第 0 版：一遍直出初稿（无自检）",
      draftText:
        topicNote && input.taskId === "essay"
          ? `【围绕「${topicNote}」的一遍直出】${drafts[0]}`
          : drafts[0],
      critiqueNotes: ["尚未调用审稿人 Critic，存在明显结构/边界疏漏"],
      score: 58,
      tokenCost: 45,
    },
  ];

  let score = 58;
  let totalTokenCost = 45;
  let stoppedEarly = false;
  let executedRounds = 0;

  for (let r = 1; r <= requestedRounds; r += 1) {
    let gain = 0;
    const notes: string[] = [];

    if (r === 1) {
      if (rubrics.length === 0) {
        gain = 2;
        notes.push("未勾选任何自检标准，仅做表面错别字微调 (+2分)");
      } else {
        for (const item of rubrics) {
          gain += item.weightR1;
          notes.push(`依据「${item.label}」定位硬伤并定向改写 (+${item.weightR1}分)`);
        }
      }
      score = Math.min(98, score + gain);
      totalTokenCost += 60;
      snapshots.push({
        round: 1,
        stageLabel: "第 1 轮：自检挑刺与重构改写",
        draftText:
          topicNote && input.taskId === "essay"
            ? `【「${topicNote}」一轮自检修订】${drafts[1]}`
            : drafts[1],
        critiqueNotes: notes,
        score,
        tokenCost: 60,
      });
    } else if (r === 2) {
      if (rubrics.length === 0) {
        gain = 1;
        notes.push("缺乏质检维度，二轮修改收益微弱 (+1分)");
      } else {
        for (const item of rubrics) {
          gain += item.weightR2;
          notes.push(`复查「${item.label}」并精炼细节 (+${item.weightR2}分)`);
        }
      }
      score = Math.min(98, score + gain);
      totalTokenCost += 65;
      snapshots.push({
        round: 2,
        stageLabel: "第 2 轮：二次质检收敛精修",
        draftText:
          topicNote && input.taskId === "essay"
            ? `【「${topicNote}」二轮精修定稿】${drafts[2]}`
            : drafts[2],
        critiqueNotes: notes,
        score,
        tokenCost: 65,
      });
    } else {
      gain = rubrics.length > 0 ? 1 : 0;
      score = Math.min(98, score + gain);
      totalTokenCost += 75;
      snapshots.push({
        round: 3,
        stageLabel: "第 3 轮：边际收益骤减（冗余微调）",
        draftText: drafts[3],
        critiqueNotes: ["前两轮关键问题已修复，第 3 轮仅换近义词，多耗 75 Tokens 只涨 1 分"],
        score,
        tokenCost: 75,
      });
    }

    executedRounds = r;
    if (score >= input.stopThreshold && r < requestedRounds) {
      stoppedEarly = true;
      break;
    }
  }

  return {
    taskId: input.taskId,
    requestedRounds,
    executedRounds,
    initialScore: 58,
    finalScore: score,
    scoreGain: score - 58,
    stoppedEarly,
    totalTokenCost,
    snapshots,
  };
}

export const REFLECTION_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "q1",
    prompt: "在智能体工程里，「自我反思（Reflection）」最准确的工作方式是？",
    options: [
      { key: "A", text: "一模一样的问题原地重复运行三遍并抽签选一句输出" },
      { key: "B", text: "生成初稿后不加修改直接随机替换两成常用中文词汇" },
      { key: "C", text: "按质检清单扮演审稿人挑出缺陷后再做定向修订重写" },
      { key: "D", text: "先关闭全部规则和检查单，靠调高温度碰撞出新灵感" },
    ],
    answer: "C",
    explanation: "Reflection 核心是“生成初稿 Actor -> 对照清晰清单批判 Critic -> 针对性修正 Revisor”，不是瞎碰运气重写。",
  },
  {
    id: "q2",
    prompt: "为什么在「写校园倡议稿」或「写 Python 函数」时，明确质检 Rubric 清单至关重要？",
    options: [
      { key: "A", text: "因为没有清单时模型只能输出单行纯文本无法分段" },
      { key: "B", text: "为了把用户原本输入的所有对话记录从后台库永久清除" },
      { key: "C", text: "可以让模型跳过思维链推理直接输出最终定稿答案" },
      { key: "D", text: "没有具体标准时模型的自检只会打高分走过场难定位漏洞" },
    ],
    answer: "D",
    explanation: "空泛要求“你自己检查一下”往往只收到空洞夸奖；具体清单（边界异常/格式/论据）才能迫使 Critic 精准抓出缺陷。",
  },
  {
    id: "q3",
    prompt: "观察「第 0 版 58 分 -> 第 1 轮 80 分 -> 第 2 轮 92 分 -> 第 3 轮 93 分」的提分曲线，规律是？",
    options: [
      { key: "A", text: "头 1～2 轮改善最大，继续无限循环会遇到边际收益递减" },
      { key: "B", text: "反思次数越多越好，跑够五十轮一定比两轮好十倍以上" },
      { key: "C", text: "第 0 版初稿分数必然最高，越反复自检只会把文章越改越差" },
      { key: "D", text: "反思每一轮消耗的时间和 Token 开销都严格等于零成本" },
    ],
    answer: "A",
    explanation: "绝大多数明显结构与边界问题在前 1～2 轮就被修完；盲目无限轮次既多花 Token 费钱，还可能过度改写弄巧成拙。",
  },
  {
    id: "q4",
    prompt: "为了让代码/写作反思既保质量又不烧光费用，最合理的自动终止策略是？",
    options: [
      { key: "A", text: "只要用户还没关掉网页标签，就让审稿人永不停机改下去" },
      { key: "B", text: "预设达标分门槛与最大轮数上限，达标立即触发早停输出" },
      { key: "C", text: "直接跳过第 1 轮改写，把一遍直出 58 分初稿原封交差" },
      { key: "D", text: "每修改一个句子就自动清空短期对话滑窗重新开始" },
    ],
    answer: "B",
    explanation: "Score >= 达标门槛（或无新增致命问题）即早停 Early Stopping，外加 MAX_ROUNDS 兜底，是高效省流的黄金工程组合。",
  },
  {
    id: "q5",
    prompt: "当「单元测试 / 工具执行报错」作为 Critic 依据反馈给 Revisor 智能体时，属于哪种进化形态？",
    options: [
      { key: "A", text: "完全放弃短期滑窗功能并主动删除长期记忆 JSON 档案" },
      { key: "B", text: "只做文本表面语病微调而不执行代码的纯人工盲审" },
      { key: "C", text: "基于真实外部执行反馈的可验证自我反思（闭环纠错）" },
      { key: "D", text: "把代码随机加密后强行返回固定常量欺骗评测断言" },
    ],
    answer: "C",
    explanation: "代码反思比纯文本反思更强大之处，在于有真实单元测试报错当“铁面审稿人”，把大模型幻觉按在事实面前修正。",
  },
];
