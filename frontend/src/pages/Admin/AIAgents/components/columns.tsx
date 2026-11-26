/**
 * AI智能体表格列配置 - 适配后端API
 */
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Bot,
  Cable,
  CheckCircle2,
  CircleX,
  Cloud,
  Eye,
  KeyRound,
  Loader2,
  Pencil,
  Trash2,
  Zap,
} from "lucide-react";
import dayjs from "dayjs";
import type { AIAgent } from "@services/znt/types";
import { HoverTip } from "@components/Common/HoverTip";

export type AgentTestStatus = {
  state: "testing" | "success" | "error";
  message?: string;
  responseTime?: number;
  testedAt?: string;
};

export type AgentTypeMeta = {
  text: string;
  fullText: string;
  icon: React.ReactNode;
  avatarIcon: React.ReactNode;
  avatarClassName: string;
  variant: React.ComponentProps<typeof Badge>["variant"];
};

const TYPE_META_MAP: Record<string, AgentTypeMeta> = {
  general: {
    text: "通用",
    fullText: "通用智能体",
    icon: <Bot className="h-3 w-3" />,
    avatarIcon: <Bot className="h-4 w-4" />,
    avatarClassName: "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]",
    variant: "info",
  },
  openai: {
    text: "OpenAI",
    fullText: "OpenAI 智能体",
    icon: <Zap className="h-3 w-3" />,
    avatarIcon: <Zap className="h-4 w-4" />,
    avatarClassName: "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]",
    variant: "indigo",
  },
  dify: {
    text: "Dify",
    fullText: "Dify 智能体",
    icon: <Cloud className="h-3 w-3" />,
    avatarIcon: <Cloud className="h-4 w-4" />,
    avatarClassName: "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]",
    variant: "violet",
  },
  custom: {
    text: "自定义",
    fullText: "自定义智能体",
    icon: <Cable className="h-3 w-3" />,
    avatarIcon: <Cable className="h-4 w-4" />,
    avatarClassName: "bg-success-soft text-success",
    variant: "success",
  },
  azure: {
    text: "Azure",
    fullText: "Azure 智能体",
    icon: <Cloud className="h-3 w-3" />,
    avatarIcon: <Cloud className="h-4 w-4" />,
    avatarClassName: "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]",
    variant: "cyan",
  },
  anthropic: {
    text: "Anthropic",
    fullText: "Anthropic 智能体",
    icon: <Zap className="h-3 w-3" />,
    avatarIcon: <Zap className="h-4 w-4" />,
    avatarClassName: "bg-warning-soft text-warning",
    variant: "warning",
  },
  system: {
    text: "系统",
    fullText: "系统智能体",
    icon: <Cable className="h-3 w-3" />,
    avatarIcon: <Cable className="h-4 w-4" />,
    avatarClassName: "bg-[var(--ws-color-surface-2)] text-text-secondary",
    variant: "neutral",
  },
};

export const getAgentTypeMeta = (agentType: string): AgentTypeMeta => {
  return (
    TYPE_META_MAP[agentType] || {
      text: agentType,
      fullText: agentType,
      icon: <Cable className="h-3 w-3" />,
      avatarIcon: <Cable className="h-4 w-4" />,
      avatarClassName: "bg-[var(--ws-color-surface-2)] text-text-secondary",
      variant: "neutral",
    }
  );
};

const formatApiKey = (agent: AIAgent): string => {
  if (!agent.has_api_key) return "未配置";
  if (agent.api_key_last4) return `****${agent.api_key_last4}`;
  return "已配置";
};

const formatEndpointPreview = (endpoint?: string): string => {
  const trimmed = (endpoint || "").trim();
  if (!trimmed) return "";
  return trimmed.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
};

export const getAgentColumns = (
  handleEdit: (record: AIAgent) => void,
  handleDelete: (record: AIAgent) => void,
  handleToggleActive: (id: number, isActive: boolean) => void,
  handleViewDetails: (record: AIAgent) => void,
  handleTestAgent: (id: number, name: string) => void,
  testStatusMap: Record<number, AgentTestStatus> = {},
): ColumnDef<AIAgent>[] => [
  {
    id: "name",
    header: "智能体",
    accessorFn: (row) => row.agent_name || row.name,
    size: 216,
    meta: {
      headerClassName: "w-52 min-w-48",
      cellClassName: "w-52 min-w-48 max-w-56 align-middle",
    },
    cell: ({ row }) => {
      const record = row.original;
      const displayName = record.agent_name || record.name;
      const typeMeta = getAgentTypeMeta(record.agent_type);
      const modelName = record.model_name?.trim();
      const endpointPreview = formatEndpointPreview(record.api_endpoint);
      const subtitle =
        modelName || endpointPreview || record.description?.trim() || "";
      const subtitleTitle = modelName
        ? endpointPreview
          ? `${modelName} · ${record.api_endpoint}`
          : modelName
        : record.api_endpoint || record.description || "";

      return (
        <div className="flex items-center gap-3">
          <div
            className={`grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] ring-1 ring-inset ring-[var(--ws-color-border-secondary)] ${typeMeta.avatarClassName}`}
            aria-hidden="true"
          >
            {typeMeta.avatarIcon}
          </div>
          <div className="min-w-0 flex-1">
            <button
              type="button"
              title={displayName}
              onClick={() => handleViewDetails(record)}
              className="block max-w-full truncate bg-transparent p-0 text-left text-base font-medium leading-5 text-text-base transition-colors hover:text-primary focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-light)]"
            >
              {displayName}
            </button>
            {subtitle ? (
              <div
                title={subtitleTitle}
                className={`mt-0.5 truncate text-xs leading-4 text-text-tertiary ${
                  modelName || endpointPreview ? "font-mono" : ""
                }`}
              >
                {subtitle}
              </div>
            ) : null}
          </div>
        </div>
      );
    },
  },
  {
    id: "agent_type",
    header: "类型",
    accessorKey: "agent_type",
    size: 100,
    meta: {
      headerClassName: "w-24 whitespace-nowrap",
      cellClassName: "w-24 align-middle whitespace-nowrap",
    },
    cell: ({ row }) => {
      const typeMeta = getAgentTypeMeta(row.original.agent_type);
      return (
        <Badge variant={typeMeta.variant} className="gap-1 whitespace-nowrap">
          {typeMeta.icon}
          {typeMeta.text}
        </Badge>
      );
    },
  },
  {
    id: "description",
    header: "描述",
    accessorKey: "description",
    size: 260,
    meta: {
      headerClassName: "min-w-44",
      cellClassName: "min-w-44 max-w-[16rem] xl:max-w-[24rem] 2xl:max-w-[30rem] align-middle",
    },
    cell: ({ row }) => {
      const value = (row.original.description || "").trim();
      if (!value) {
        return <span className="text-sm text-text-tertiary">暂无描述</span>;
      }
      return (
        <span
          title={value}
          className="block max-w-full truncate text-sm text-text-secondary"
        >
          {value}
        </span>
      );
    },
  },
  {
    id: "api_key",
    header: "API 密钥",
    accessorKey: "api_key",
    size: 116,
    meta: {
      headerClassName: "w-28 whitespace-nowrap",
      cellClassName: "w-28 align-middle whitespace-nowrap",
    },
    cell: ({ row }) => {
      const record = row.original;
      return (
        <HoverTip
          title={
            record.has_api_key
              ? "已保存 API 密钥（仅展示末 4 位）"
              : "未配置 API 密钥，请在编辑中补充"
          }
        >
          <span className="inline-flex">
            <Badge
              variant={record.has_api_key ? "neutral" : "warning"}
              className="gap-1.5 whitespace-nowrap font-mono font-normal"
            >
              <KeyRound
                className={`h-3 w-3 ${record.has_api_key ? "text-primary" : ""}`}
              />
              {formatApiKey(record)}
            </Badge>
          </span>
        </HoverTip>
      );
    },
  },
  {
    id: "status",
    header: "状态",
    accessorFn: (row) => row.status ?? row.is_active,
    size: 128,
    meta: {
      headerClassName: "w-32 whitespace-nowrap",
      cellClassName: "w-32 align-middle whitespace-nowrap",
    },
    cell: ({ row }) => {
      const record = row.original;
      const isActive = Boolean(record.status ?? record.is_active);
      const testStatus = testStatusMap[record.id];

      return (
        <div className="inline-flex flex-nowrap items-center gap-2 whitespace-nowrap">
          <Switch
            aria-label={`切换智能体 ${record.agent_name || record.name} 状态`}
            checked={isActive}
            onCheckedChange={(checked) =>
              handleToggleActive(record.id, checked)
            }
          />
          <Badge
            variant={isActive ? "success" : "neutral"}
            className="gap-1.5 font-medium"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isActive ? "bg-success" : "bg-text-tertiary opacity-60"
              }`}
              aria-hidden="true"
            />
            {isActive ? "启用" : "停用"}
          </Badge>

          {testStatus ? (
            <HoverTip
              title={
                testStatus.state === "testing"
                  ? "正在测试智能体连接..."
                  : testStatus.message ||
                    (testStatus.state === "success" ? "连接正常" : "连接失败")
              }
            >
              <span className="inline-flex">
                {testStatus.state === "testing" ? (
                  <Badge variant="info" className="gap-1 font-normal">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    测试中
                  </Badge>
                ) : testStatus.state === "success" ? (
                  <Badge
                    variant="success"
                    className="gap-1 font-mono font-normal tabular-nums"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {typeof testStatus.responseTime === "number"
                      ? `${Math.round(testStatus.responseTime)}ms`
                      : "连通"}
                  </Badge>
                ) : (
                  <Badge variant="danger" className="gap-1 font-normal">
                    <CircleX className="h-3 w-3" />
                    异常
                  </Badge>
                )}
              </span>
            </HoverTip>
          ) : null}
        </div>
      );
    },
  },
  {
    id: "created_at",
    header: "创建时间",
    accessorKey: "created_at",
    size: 100,
    meta: {
      headerClassName: "w-24 whitespace-nowrap",
      cellClassName: "w-24 align-middle whitespace-nowrap",
    },
    cell: ({ row }) => (
      <span className="whitespace-nowrap font-mono text-xs tabular-nums text-text-secondary">
        {dayjs(row.original.created_at).format("YYYY-MM-DD")}
      </span>
    ),
  },
  {
    id: "action",
    header: () => <div className="text-right">操作</div>,
    size: 136,
    meta: {
      headerClassName: "w-36 text-right whitespace-nowrap",
      cellClassName: "w-36 text-right align-middle whitespace-nowrap",
    },
    cell: ({ row }) => {
      const record = row.original;
      const isTesting = testStatusMap[record.id]?.state === "testing";

      return (
        <div className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap opacity-80 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
          <HoverTip title="测试连接">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isTesting}
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-secondary hover:bg-primary-soft hover:text-primary"
              aria-label="测试连接"
              title="测试连接"
              onClick={() => handleTestAgent(record.id, record.name)}
            >
              {isTesting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
            </Button>
          </HoverTip>
          <HoverTip title="查看详情">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-secondary hover:bg-[var(--ws-color-info-soft)] hover:text-[var(--ws-color-info)]"
              aria-label="查看详情"
              title="查看详情"
              onClick={() => handleViewDetails(record)}
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
          </HoverTip>
          <HoverTip title="编辑">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
              aria-label="编辑"
              title="编辑"
              onClick={() => handleEdit(record)}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </HoverTip>
          <HoverTip title="删除">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-secondary hover:bg-error-soft hover:text-destructive"
              aria-label="删除"
              title="删除"
              onClick={() => handleDelete(record)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </HoverTip>
        </div>
      );
    },
  },
];
