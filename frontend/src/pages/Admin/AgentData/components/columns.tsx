/**
 * 智能体数据表格列配置
 */
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Eye } from "lucide-react";
import dayjs from "dayjs";

import type { AgentUsageData } from "@services/znt/types";
import { HoverTip } from "@components/Common/HoverTip";
import { cn } from "@/lib/utils";
import { stripMarkdownPreview } from "@/utils/stripMarkdownPreview";

// 格式化响应时间
const formatResponseTime = (ms?: number) => {
  if (ms === null || ms === undefined || ms <= 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
};

const getResponseTimeTone = (ms?: number) => {
  if (ms === null || ms === undefined || ms <= 0) return "text-text-tertiary";
  if (ms >= 2000) return "font-medium text-destructive";
  if (ms >= 1000) return "font-medium text-warning";
  return "text-text-secondary";
};

// 格式化问题内容（截断显示，紧凑表格用）
const formatQuestion = (question: string, maxLength: number = 50) => {
  if (question.length <= maxLength) return question;
  return `${question.substring(0, maxLength)}...`;
};

// 智能体类型语义点配置（与 /admin/ai-agents 色系严格对齐）
const agentTypeConfig: Record<
  string,
  {
    text: string;
    dotClassName: string;
    textClassName: string;
  }
> = {
  general: {
    text: "通用",
    dotClassName: "bg-[var(--ws-color-info)]",
    textClassName: "text-[var(--ws-color-info)]",
  },
  openai: {
    text: "OpenAI",
    dotClassName: "bg-[var(--ws-color-indigo)]",
    textClassName: "text-[var(--ws-color-indigo)]",
  },
  dify: {
    text: "Dify",
    dotClassName: "bg-[var(--ws-color-violet)]",
    textClassName: "text-[var(--ws-color-violet)]",
  },
  anthropic: {
    text: "Anthropic",
    dotClassName: "bg-warning",
    textClassName: "text-warning",
  },
  custom: {
    text: "自定义",
    dotClassName: "bg-success",
    textClassName: "text-success",
  },
  azure: {
    text: "Azure",
    dotClassName: "bg-[var(--ws-color-info)]",
    textClassName: "text-[var(--ws-color-info)]",
  },
  system: {
    text: "系统",
    dotClassName: "bg-text-tertiary opacity-65",
    textClassName: "text-text-tertiary",
  },
};

const getAgentTypeConfig = (agentType?: string) => {
  const key = (agentType || "").trim().toLowerCase();
  return (
    agentTypeConfig[key] || {
      text: agentType?.trim() || "其他",
      dotClassName: "bg-text-tertiary opacity-65",
      textClassName: "text-text-tertiary",
    }
  );
};

// 表格列配置函数
export const getAgentDataColumns = (
  handleViewDetail: (record: AgentUsageData) => void,
) => [
  {
    title: "学生信息",
    key: "student_info",
    size: 176,
    fixed: "left" as const,
    render: (_: unknown, record: AgentUsageData) => {
      const user = record.user;
      if (!user) return <span className="text-sm text-text-tertiary">—</span>;

      const secondaryMeta = [user.class_name, user.student_id]
        .filter((part) => Boolean(part && String(part).trim()))
        .join(" · ");

      return (
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="min-w-0 truncate text-base font-medium leading-5 text-text-base"
              title={user.name}
            >
              {user.name}
            </span>
            {!user.is_active ? (
              <Badge
                variant="danger"
                className="shrink-0 whitespace-nowrap text-xs font-medium"
              >
                未激活
              </Badge>
            ) : null}
          </div>
          <div
            className="mt-0.5 truncate font-mono text-xs leading-4 tabular-nums text-[var(--ws-color-text-tertiary)]"
            title={secondaryMeta || undefined}
          >
            {secondaryMeta || "—"}
          </div>
        </div>
      );
    },
    sorter: (a: AgentUsageData, b: AgentUsageData) => {
      const nameA = a.user?.name || "";
      const nameB = b.user?.name || "";
      return nameA.localeCompare(nameB);
    },
  },
  {
    title: "智能体",
    key: "agent_info",
    size: 156,
    render: (_: unknown, record: AgentUsageData) => {
      const agent = record.moxing;
      if (!agent) return <span className="text-sm text-text-tertiary">—</span>;

      const config = getAgentTypeConfig(agent.agent_type);

      return (
        <div className="min-w-0">
          <div
            className="truncate text-base font-medium leading-5 text-text-base"
            title={agent.agent_name}
          >
            {agent.agent_name}
          </div>
          <div className="mt-0.5 inline-flex items-center gap-1.5 text-xs leading-4">
            <span
              className={cn("h-1.5 w-1.5 shrink-0 rounded-full", config.dotClassName)}
              aria-hidden="true"
            />
            <span className={cn("font-medium", config.textClassName)}>
              {config.text}
            </span>
          </div>
        </div>
      );
    },
    sorter: (a: AgentUsageData, b: AgentUsageData) => {
      const agentA = a.moxing?.agent_name || "";
      const agentB = b.moxing?.agent_name || "";
      return agentA.localeCompare(agentB);
    },
  },
  {
    title: "问题内容",
    dataIndex: "question",
    key: "question",
    size: 0,
    render: (question: string, record: AgentUsageData) => {
      const displayQuestion = stripMarkdownPreview(question, "—");
      const previewTip =
        displayQuestion.length > 360
          ? `${displayQuestion.slice(0, 360)}...`
          : displayQuestion;
      return (
        <HoverTip title={previewTip} contentClassName="max-w-md break-words">
          <button
            type="button"
            onClick={() => handleViewDetail(record)}
            className="block max-w-full truncate bg-transparent p-0 text-left text-base font-normal leading-5 text-text-base transition-colors hover:text-primary focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {displayQuestion}
          </button>
        </HoverTip>
      );
    },
  },
  {
    title: "回答摘要",
    dataIndex: "answer",
    key: "answer_summary",
    size: 0,
    render: (answer: string) => {
      const cleanedAnswer = stripMarkdownPreview(answer, "—");
      const previewTip =
        cleanedAnswer.length > 360
          ? `${cleanedAnswer.slice(0, 360)}...`
          : cleanedAnswer;

      return (
        <HoverTip title={previewTip} contentClassName="max-w-md break-words">
          <div className="max-w-full truncate text-sm leading-5 text-text-secondary">
            {cleanedAnswer}
          </div>
        </HoverTip>
      );
    },
  },
  {
    title: "响应耗时",
    dataIndex: "response_time_ms",
    key: "response_time",
    size: 84,
    render: (responseTime?: number) => (
      <span
        className={cn(
          "whitespace-nowrap font-mono text-xs tabular-nums",
          getResponseTimeTone(responseTime),
        )}
      >
        {formatResponseTime(responseTime)}
      </span>
    ),
    sorter: (a: AgentUsageData, b: AgentUsageData) =>
      (a.response_time_ms || 0) - (b.response_time_ms || 0),
  },
  {
    title: "使用时间",
    dataIndex: "used_at",
    key: "used_at",
    size: 108,
    render: (date: string) => (
      <time
        dateTime={date || undefined}
        className="whitespace-nowrap font-mono text-xs tabular-nums text-text-tertiary"
        title={date ? dayjs(date).format("YYYY-MM-DD HH:mm:ss") : undefined}
      >
        {date ? dayjs(date).format("MM-DD HH:mm") : "—"}
      </time>
    ),
    sorter: (a: AgentUsageData, b: AgentUsageData) =>
      dayjs(a.used_at).unix() - dayjs(b.used_at).unix(),
    defaultSortOrder: "descend" as const,
  },
  {
    title: "操作",
    key: "action",
    size: 72,
    fixed: "right" as const,
    render: (_: unknown, record: AgentUsageData) => (
      <div className="inline-flex items-center justify-end opacity-85 transition-opacity duration-150 group-hover:opacity-100 group-data-[state=selected]:opacity-100 focus-within:opacity-100">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-[var(--ws-control-height-sm)] rounded-sm px-2 text-xs font-medium text-primary hover:bg-primary-soft hover:text-primary-hover"
          aria-label="查看详情"
          title="查看完整对话详情"
          onClick={() => handleViewDetail(record)}
        >
          详情
        </Button>
      </div>
    ),
  },
];

// 导出简洁版的列配置（用于快速查看）
export const getCompactAgentDataColumns = (
  handleViewDetail: (record: AgentUsageData) => void,
) => [
  {
    title: "学生",
    key: "student",
    size: 120,
    render: (_: unknown, record: AgentUsageData) => {
      const user = record.user;
      if (!user) return "—";
      return (
        <div>
          <span className="text-base font-medium text-text-base">{user.name}</span>
          <div className="font-mono text-xs tabular-nums text-text-secondary">
            {user.student_id}
          </div>
        </div>
      );
    },
  },
  {
    title: "智能体",
    key: "agent",
    size: 120,
    render: (_: unknown, record: AgentUsageData) => {
      const agent = record.moxing;
      if (!agent) return "—";
      return (
        <HoverTip title={agent.agent_name}>
          <div className="max-w-28 truncate text-base font-medium text-text-base">
            {agent.agent_name}
          </div>
        </HoverTip>
      );
    },
  },
  {
    title: "问题",
    dataIndex: "question",
    key: "question",
    size: 200,
    render: (question: string) => (
      <span className="text-base text-text-base">
        {formatQuestion(stripMarkdownPreview(question, "—"), 40)}
      </span>
    ),
  },
  {
    title: "时间",
    dataIndex: "used_at",
    key: "time",
    size: 120,
    render: (date: string) => (
      <span
        className="font-mono text-xs tabular-nums text-text-secondary"
        title={date ? dayjs(date).format("YYYY-MM-DD HH:mm:ss") : undefined}
      >
        {date ? dayjs(date).format("HH:mm") : "—"}
      </span>
    ),
  },
  {
    title: "操作",
    key: "action",
    size: 80,
    render: (_: unknown, record: AgentUsageData) => (
      <div className="inline-flex items-center justify-end opacity-80 transition-opacity duration-150 group-hover:opacity-100 group-data-[state=selected]:opacity-100 focus-within:opacity-100">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-info-soft)] hover:text-[var(--ws-color-info)]"
          aria-label="查看详情"
          title="查看详情"
          onClick={() => handleViewDetail(record)}
        >
          <Eye className="h-4 w-4" />
        </Button>
      </div>
    ),
  },
];

const columns = {
  getAgentDataColumns,
  getCompactAgentDataColumns,
};

export default columns;
