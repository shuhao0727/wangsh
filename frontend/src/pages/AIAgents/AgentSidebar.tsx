import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Bot,
  PanelLeftClose,
  Plus,
  History,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import dayjs from "dayjs";
import { stripMarkdownPreview } from "@/utils/stripMarkdownPreview";
import type { AgentSidebarProps } from "./types";

const AgentSidebar: React.FC<AgentSidebarProps> = ({
  agents,
  currentAgent,
  sessions,
  currentSessionId,
  historyVisible,
  showHeader = true,
  onAgentChange,
  onToggleSidebar,
  onStartNewConversation,
  onSelectSession,
}) => {
  // 折叠状态 - Hooks 必须在条件判断之前
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    today: false,
    yesterday: true,
    thisWeek: true,
    thisMonth: true,
    older: true,
  });

  // 按日期分组
  const groupedSessions = useMemo(() => {
    const now = dayjs();
    const groups = {
      today: [] as typeof sessions,
      yesterday: [] as typeof sessions,
      thisWeek: [] as typeof sessions,
      thisMonth: [] as typeof sessions,
      older: [] as typeof sessions,
    };

    sessions.forEach((s) => {
      const date = dayjs(s.last_at);
      const diffDays = now.diff(date, "day");

      if (diffDays === 0) groups.today.push(s);
      else if (diffDays === 1) groups.yesterday.push(s);
      else if (diffDays <= 7) groups.thisWeek.push(s);
      else if (diffDays <= 30) groups.thisMonth.push(s);
      else groups.older.push(s);
    });

    return groups;
  }, [sessions]);

  const formatTimestamp = (timestamp: string) => dayjs(timestamp).format("MM-DD HH:mm");

  useEffect(() => {
    if (sessions.length === 0) return;
    const groupEntries = [
      { key: "today", data: groupedSessions.today },
      { key: "yesterday", data: groupedSessions.yesterday },
      { key: "thisWeek", data: groupedSessions.thisWeek },
      { key: "thisMonth", data: groupedSessions.thisMonth },
      { key: "older", data: groupedSessions.older },
    ];
    const matched = currentSessionId
      ? groupEntries.find((g) => g.data.some((s) => s.session_id === currentSessionId))
      : undefined;
    const targetKey =
      matched?.key ??
      (groupedSessions.today.length > 0
        ? "today"
        : groupEntries.find((g) => g.data.length > 0)?.key);
    if (!targetKey) return;
    setCollapsed((prev) => (prev[targetKey] ? { ...prev, [targetKey]: false } : prev));
  }, [groupedSessions, sessions.length, currentSessionId]);

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (!currentAgent) {
    return (
      <div className="flex h-full flex-col">
        {showHeader && (
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--ws-color-border-secondary)] px-3.5">
            <Skeleton className="h-4 w-20 rounded-sm" />
            <Skeleton className="h-7 w-7 rounded-sm" />
          </div>
        )}
        <div className="space-y-3 p-3">
          <Skeleton className="h-10 w-full rounded-[var(--ws-radius-sm)]" />
          <div className="space-y-2 pt-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-[var(--ws-radius-sm)]" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={120}>
      <div className="flex h-full min-h-0 flex-col">
        {/* 顶部栏：与右侧对话顶栏保持严格一致的 h-12 (3rem) 基线 */}
        {showHeader && (
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--ws-color-border-secondary)] px-3.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
                <Bot className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold tracking-tight text-[var(--ws-color-text)]">
                智能体
              </span>
            </div>
            {onToggleSidebar && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] rounded-[var(--ws-radius-sm)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface)] hover:text-[var(--ws-color-text)]"
                    aria-label="隐藏侧边栏"
                    onClick={onToggleSidebar}
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>隐藏侧边栏</TooltipContent>
              </Tooltip>
            )}
          </div>
        )}

        {/* 智能体选择器 + 紧凑副标题（去除冗余信息卡重复展示） */}
        <div className="shrink-0 px-3 pt-3 pb-2.5">
          <Select value={currentAgent.id} onValueChange={onAgentChange}>
            <SelectTrigger
              aria-label="选择智能体"
              className="h-9 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 shadow-[shadow:var(--ws-table-shadow)] transition-all hover:border-[var(--ws-color-border-strong)]"
            >
              <SelectValue placeholder="请选择智能体" />
            </SelectTrigger>
            <SelectContent>
              {agents.map((agent) => (
                <SelectItem key={agent.id} value={agent.id}>
                  <div className="flex items-center gap-2">
                    <Avatar className="h-5 w-5 shrink-0 rounded-sm">
                      <AvatarFallback
                        className="rounded-sm text-xs text-primary-foreground"
                        style={{ backgroundColor: agent.color }}
                      >
                        {agent.icon}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate text-sm font-medium text-[var(--ws-color-text)]">
                      {agent.name}
                    </span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {currentAgent.description ? (
            <p className="mt-2 mb-0 line-clamp-2 px-1 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
              {currentAgent.description}
            </p>
          ) : null}
        </div>

        {/* 历史会话列表 */}
        {historyVisible && (
          <div className="flex min-h-0 flex-1 flex-col border-t border-[var(--ws-color-border-secondary)] px-3 pt-2.5 pb-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-medium text-[var(--ws-color-text-tertiary)]">
                历史会话
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={onStartNewConversation}
                className="h-[var(--ws-control-height-sm)] rounded-full border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-xs font-medium text-[var(--ws-color-primary)] hover:border-primary hover:bg-[var(--ws-color-primary-soft)] hover:text-[var(--ws-color-primary)]"
              >
                <Plus className="h-3.5 w-3.5" />
                新对话
              </Button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
              {sessions.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-[var(--ws-color-text-tertiary)]">
                  <History className="h-5 w-5 opacity-40" />
                  <span className="text-xs">暂无历史会话</span>
                </div>
              ) : (
                <>
                  {[
                    { key: "today", label: "今天", data: groupedSessions.today },
                    { key: "yesterday", label: "昨天", data: groupedSessions.yesterday },
                    { key: "thisWeek", label: "本周", data: groupedSessions.thisWeek },
                    { key: "thisMonth", label: "本月", data: groupedSessions.thisMonth },
                    { key: "older", label: "更早", data: groupedSessions.older },
                  ].map(
                    ({ key, label, data }) =>
                      data.length > 0 && (
                        <div key={key}>
                          <button
                            type="button"
                            onClick={() => toggleGroup(key)}
                            aria-expanded={!collapsed[key]}
                            className="flex w-full items-center justify-between rounded-[var(--ws-radius-sm)] px-1.5 py-1 text-left transition-colors hover:bg-[var(--ws-color-hover-bg)]"
                          >
                            <span className="text-xs font-medium text-[var(--ws-color-text-tertiary)]">
                              {label}{" "}
                              <span className="tabular-nums opacity-80">({data.length})</span>
                            </span>
                            {collapsed[key] ? (
                              <ChevronRight className="h-3.5 w-3.5 text-[var(--ws-color-text-tertiary)]" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-[var(--ws-color-text-tertiary)]" />
                            )}
                          </button>
                          {!collapsed[key] && (
                            <div className="mt-1 flex flex-col gap-1">
                              {data.map((s) => {
                                const isActive = s.session_id === currentSessionId;
                                return (
                                  <button
                                    type="button"
                                    key={s.session_id}
                                    onClick={() => onSelectSession(s.session_id)}
                                    className={`ai-session-item w-full rounded-[var(--ws-radius-sm)] py-2 pr-2.5 text-left transition-all duration-150 ${
                                      isActive
                                        ? "ai-session-item--active bg-[var(--ws-color-surface)] pl-3.5 shadow-[shadow:var(--ws-nav-active-shadow)]"
                                        : "bg-transparent pl-2.5 hover:bg-[var(--ws-color-hover-bg)]"
                                    }`}
                                  >
                                    <div
                                      className={`line-clamp-2 text-sm leading-snug ${
                                        isActive
                                          ? "font-semibold text-[var(--ws-color-primary)]"
                                          : "font-medium text-[var(--ws-color-text)]"
                                      }`}
                                    >
                                      {stripMarkdownPreview(s.preview, "新对话")}
                                    </div>
                                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[var(--ws-color-text-tertiary)] tabular-nums">
                                      <span>{s.turns} 轮</span>
                                      <span>{formatTimestamp(s.last_at)}</span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ),
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
};

export default AgentSidebar;
