export type SessionRow = {
  id: number;
  session_date: string;
  class_name: string;
  group_no: string;
  group_name?: string | null;
  message_count: number;
  created_at: string;
  last_message_at?: string | null;
};

export type SessionTab = "messages" | "members" | "analysis";

export type AnalysisFormState = {
  agentId: string;
  analysisType: string;
  prompt: string;
};

export type CompareFormState = {
  agentId: string;
  bucketSeconds: number;
  analysisType: string;
  prompt: string;
};

export const AVATAR_TONES = [
  "bg-primary-soft text-primary",
  "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]",
  "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]",
  "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]",
  "bg-warning-soft text-warning",
] as const;

export const getAvatarTone = (seed: number) =>
  AVATAR_TONES[Math.abs(seed) % AVATAR_TONES.length];

export const getInitial = (name?: string | null, fallback = "学") => {
  const trimmed = name?.trim();
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : fallback;
};

export const ANALYSIS_TYPE_META: Record<
  string,
  { label: string; variant: "indigo" | "violet" | "info" | "primary" }
> = {
  learning_topics: { label: "学习主题", variant: "indigo" },
  question_chain: { label: "问题链条", variant: "violet" },
  timeline: { label: "时间线（3分钟桶）", variant: "info" },
  learning_compare: { label: "横向对比", variant: "indigo" },
  cross_system: { label: "跨系统关联", variant: "violet" },
};

export const SINGLE_ANALYSIS_TEMPLATES = [
  {
    label: "学习主题模板",
    prompt: "请提炼本次讨论的学习主题（按重要性排序），每个主题给出要点与代表性问题。",
  },
  {
    label: "问题链条模板",
    prompt: "请梳理本次讨论的问题链条：最初问题→追问→分歧→验证→结论，按步骤列出。",
  },
  {
    label: "时间线模板",
    prompt: "请按时间线总结本次讨论：按3分钟为桶概括每段主要内容、关键问题与结论变化。",
  },
  {
    label: "行动模板",
    prompt: "请给出下一步行动清单：按优先级列出3-8条学习建议/任务拆解。",
  },
] as const;

export const COMPARE_ANALYSIS_TEMPLATES = [
  {
    label: "横向对比",
    prompt: "请按时间桶汇总各组讨论的学习主题，横向对比共性与差异，梳理代表性问题链条，给出教学建议。",
  },
  {
    label: "跨系统关联",
    prompt: "请对比小组讨论热点话题与AI智能体提问热门问题，分析话题关联性、学生学习路径、共性知识盲点和AI依赖度，给出教学调整建议。",
  },
  {
    label: "知识盲点诊断",
    prompt: "请重点分析各组讨论中暴露的知识薄弱点和认知误区，按严重程度排序，给出针对性的教学补救方案。",
  },
  {
    label: "讨论质量评估",
    prompt: "请评估各组的讨论质量（深度、参与度、问题解决率），排名并说明理由，推荐2-3个值得全班分享的优秀讨论片段。",
  },
] as const;

export const MUTE_DURATION_OPTIONS = [
  { label: "10 分钟", desc: "短时冷静提醒", value: "10m" as const },
  { label: "1 小时", desc: "覆盖本节课堂", value: "1h" as const },
  { label: "24 小时", desc: "当日暂停发言", value: "24h" as const },
  { label: "自定义时长", desc: "按分钟精确设置", value: "custom" as const },
];

export const createAnalysisFormState = (agentId: number | null): AnalysisFormState => ({
  agentId: agentId ? String(agentId) : "",
  analysisType: "learning_topics",
  prompt: "",
});

export const createCompareFormState = (
  agentId: number | null,
  analysisType: "learning_compare" | "cross_system",
): CompareFormState => ({
  agentId: agentId ? String(agentId) : "",
  bucketSeconds: 180,
  analysisType,
  prompt: "",
});
