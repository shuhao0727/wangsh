/**
 * 新建任务分析向导 — 共享类型与配置常量
 */

export type PromptTemplate = {
  id: number;
  analysis_type: "hot_questions";
  name: string;
  content: string;
  is_default?: boolean;
};

export type TeacherMark = {
  time: string;
  question: string;
};

export type VolumePreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "ready";
      questionCount: number;
      bucketCount: number;
    }
  | { status: "error"; message: string };

export type AgentOption = {
  label: string;
  value: string;
};

export type RecentActivity = {
  firstAt?: string;
  lastAt?: string;
} | null;

export const STEP_ITEMS = [
  { step: 1, label: "数据源" },
  { step: 2, label: "教学设计" },
  { step: 3, label: "LLM 配置" },
  { step: 4, label: "确认分析" },
] as const;

export const BUCKET_OPTIONS = [
  { value: 60, label: "1 分钟" },
  { value: 180, label: "3 分钟" },
  { value: 300, label: "5 分钟" },
] as const;

export const TASK_SHEET_OUTLINE_PRESETS = [
  {
    key: "inquiry",
    label: "探究任务单框架",
    content: "一、学习目标\n1. \n\n二、课堂核心任务\n1. \n2. \n\n三、拓展思考\n1. ",
  },
  {
    key: "layered",
    label: "分层实践框架",
    content: "一、基础必做任务\n1. \n\n二、进阶提升任务\n1. \n\n三、常见疑问与反思\n1. ",
  },
] as const;

export const FIELD_LABEL_CLASS = "block text-sm font-medium text-text-base";
export const FIELD_HINT_CLASS = "mt-1.5 text-xs leading-relaxed text-text-tertiary";
export const CONTROL_SURFACE_CLASS =
  "h-9 border-[var(--ws-color-border)] bg-surface text-sm text-text-base";
export const FOCUS_RING_CLASS =
  "focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-light)] focus-visible:ring-offset-0";

export const ANALYSIS_AGENT_LABEL = "热点问题诊断智能体";
export const ANALYSIS_AGENT_HELP = "调用 API 生成主题根因、任务单盲区和可执行教学建议";
