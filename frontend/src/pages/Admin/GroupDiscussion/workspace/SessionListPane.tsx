/**
 * 小组讨论管理工作台 — 左侧讨论会话列表与底部分页条
 */
import type React from "react";
import dayjs from "dayjs";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageSquare,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import EmptyState from "@components/Common/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { SessionRow } from "../constants";

interface SessionListPaneProps {
  sessions: SessionRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  keyword: string;
  currentSessionId: number | null;
  selectedSessionIds: number[];
  deletingSessionId: number | null;
  onToggleSelectAll: (checked: boolean) => void;
  onToggleSessionSelect: (sessionId: number, checked: boolean) => void;
  onSelectSession: (session: SessionRow) => void;
  onRequestDeleteSession: (session: SessionRow) => void;
  onRetrySessions: () => void;
  onClearKeyword: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

export const SessionListPane: React.FC<SessionListPaneProps> = ({
  sessions,
  total,
  page,
  pageSize,
  totalPages,
  isLoading,
  isFetching,
  isError,
  keyword,
  currentSessionId,
  selectedSessionIds,
  deletingSessionId,
  onToggleSelectAll,
  onToggleSessionSelect,
  onSelectSession,
  onRequestDeleteSession,
  onRetrySessions,
  onClearKeyword,
  onPageChange,
  onPageSizeChange,
}) => {
  const allChecked =
    sessions.length > 0 && sessions.every((session) => selectedSessionIds.includes(session.id));
  const someChecked =
    !allChecked && sessions.some((session) => selectedSessionIds.includes(session.id));

  return (
    <aside
      aria-label="讨论会话列表"
      className="flex max-h-[42vh] min-h-0 w-full flex-none flex-col border-b border-[var(--ws-color-border-secondary)] bg-[image:var(--ws-chat-side-bg)] lg:max-h-none lg:w-[23rem] lg:border-b-0 lg:border-r xl:w-[25rem] 2xl:w-[27rem]"
    >
      {/* 左侧轨顶栏 */}
      <div className="flex h-12 flex-none items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Checkbox
            checked={allChecked ? true : someChecked ? "indeterminate" : false}
            disabled={isLoading || sessions.length === 0}
            onCheckedChange={(checked) => onToggleSelectAll(checked === true)}
            aria-label="选择当前页全部会话"
          />
          <span className="truncate text-sm font-medium text-text-base">讨论会话</span>
          <span className="font-mono text-xs tabular-nums text-text-tertiary">{total}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isFetching && !isLoading ? (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-primary"
              aria-label="正在刷新会话列表"
            />
          ) : null}
          {total > 0 ? (
            <span className="font-mono text-xs tabular-nums text-text-tertiary">
              {page}/{totalPages}
            </span>
          ) : null}
        </div>
      </div>

      {/* 左侧会话滚动列表 */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {isLoading ? (
          <div className="space-y-2 px-1 py-1" role="status" aria-label="加载会话列表中">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-2 border-b border-[var(--ws-color-border-secondary)] px-2.5 py-2.5 last:border-b-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-4 w-10" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3.5 w-16" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="flex h-full items-center justify-center p-4">
            <EmptyState
              variant="error"
              description="加载讨论会话失败，请稍后重试"
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onRetrySessions}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  重试
                </Button>
              }
            />
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex h-full items-center justify-center p-4">
            {keyword.trim() ? (
              <EmptyState
                variant="no-results"
                description="未找到匹配的讨论会话"
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onClearKeyword}
                  >
                    清空关键词
                  </Button>
                }
              />
            ) : (
              <EmptyState description="当前日期范围暂无小组讨论会话" />
            )}
          </div>
        ) : (
          <div role="list" aria-label="讨论会话清单" className="space-y-0.5">
            {sessions.map((session) => {
              const isActive = currentSessionId === session.id;
              const isChecked = selectedSessionIds.includes(session.id);
              const lastMsgDisplay = session.last_message_at
                ? dayjs(session.last_message_at).format("MM-DD HH:mm")
                : "暂无发言";

              return (
                <div
                  key={session.id}
                  role="listitem"
                  className={cn(
                    "group relative flex items-start gap-2 rounded-[var(--ws-radius-sm)] px-2.5 py-2.5 transition-colors",
                    isActive
                      ? "bg-surface shadow-[shadow:var(--ws-nav-active-shadow)] before:absolute before:inset-y-2 before:left-0.5 before:w-[0.1875rem] before:rounded-full before:bg-primary"
                      : "border-b border-[var(--ws-color-border-secondary)] bg-transparent last:border-b-0 hover:border-b-transparent hover:bg-[var(--ws-color-hover-bg)]",
                  )}
                >
                  <div className="pl-1 pt-0.5">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={(checked) =>
                        onToggleSessionSelect(session.id, checked === true)
                      }
                      aria-label={`选择会话 ${session.class_name} ${session.group_no}组`}
                    />
                  </div>

                  <button
                    type="button"
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => onSelectSession(session)}
                    className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={cn(
                            "truncate text-sm leading-snug",
                            isActive
                              ? "font-medium text-primary"
                              : "font-medium text-text-base group-hover:text-primary",
                          )}
                          title={session.class_name}
                        >
                          {session.class_name}
                        </span>
                        <Badge
                          variant="indigo"
                          className="shrink-0 px-1.5 py-0 font-mono text-xs font-medium tabular-nums"
                        >
                          {session.group_no}组
                        </Badge>
                      </div>

                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums",
                          session.message_count > 0
                            ? "font-medium text-primary"
                            : "text-text-tertiary",
                        )}
                        title={`共 ${session.message_count} 条消息`}
                      >
                        <MessageSquare className="h-3 w-3 opacity-80" aria-hidden="true" />
                        {session.message_count}
                      </span>
                    </div>

                    {session.group_name ? (
                      <div
                        className="mt-0.5 truncate text-xs text-text-secondary"
                        title={session.group_name}
                      >
                        {session.group_name}
                      </div>
                    ) : null}

                    <div className="mt-1 flex items-center justify-between gap-2 font-mono text-xs tabular-nums text-text-tertiary">
                      <span className="truncate">
                        {session.session_date} · #{session.id}
                      </span>
                      <span className="shrink-0">{lastMsgDisplay}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`删除会话 ${session.class_name} ${session.group_no}组`}
                    title="删除该会话"
                    disabled={deletingSessionId === session.id}
                    onClick={() => onRequestDeleteSession(session)}
                    className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-text-tertiary opacity-0 transition-all hover:bg-error-soft hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100 group-focus-within:opacity-100 disabled:pointer-events-none"
                  >
                    {deletingSessionId === session.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 左侧底部吸底分页条 */}
      {total > 0 ? (
        <div className="mt-auto flex flex-none items-center justify-between gap-2 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-footer-bg)] px-3 py-2">
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              const nextSize = Number(value);
              if (Number.isFinite(nextSize) && nextSize > 0) {
                onPageSizeChange(nextSize);
              }
            }}
          >
            <SelectTrigger
              aria-label="每页会话条数"
              className="h-[var(--ws-control-height-sm)] w-[5.75rem] border-[var(--ws-color-border)] bg-surface text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start">
              {PAGE_SIZE_OPTIONS.map((size) => (
                <SelectItem key={size} value={String(size)} className="text-xs">
                  {size} / 页
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] px-0 text-text-secondary hover:text-primary"
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              aria-label="上一页"
              title="上一页"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="inline-flex h-[var(--ws-control-height-sm)] min-w-[3.5rem] items-center justify-center rounded-sm bg-[var(--ws-color-surface-2)] px-2 font-mono text-xs font-medium tabular-nums text-text-base">
              {page} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] px-0 text-text-secondary hover:text-primary"
              disabled={page >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
              aria-label="下一页"
              title="下一页"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : null}
    </aside>
  );
};
