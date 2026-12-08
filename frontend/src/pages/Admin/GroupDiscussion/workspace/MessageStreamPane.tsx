/**
 * 小组讨论管理工作台 — 右侧讨论消息流检视区
 */
import type React from "react";
import dayjs from "dayjs";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GroupDiscussionMessage } from "@services/agents";
import EmptyState from "@components/Common/EmptyState";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getAvatarTone, getInitial } from "../constants";

interface MessageStreamPaneProps {
  sessionDate: string;
  messages: GroupDiscussionMessage[];
  loading: boolean;
  isError: boolean;
  onRetry: () => void;
}

export const MessageStreamPane: React.FC<MessageStreamPaneProps> = ({
  sessionDate,
  messages,
  loading,
  isError,
  onRetry,
}) => {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      {loading ? (
        <div className="space-y-4" role="status" aria-label="加载讨论消息中">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex items-start gap-3">
              <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-36" />
                <Skeleton className="h-14 w-full max-w-xl rounded-[var(--ws-radius-sm)]" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="flex h-full items-center justify-center py-10">
          <EmptyState
            variant="error"
            description="加载讨论消息失败"
            action={
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <RefreshCw className="h-3.5 w-3.5" />
                重试
              </Button>
            }
          />
        </div>
      ) : messages.length === 0 ? (
        <div className="flex h-full items-center justify-center py-10">
          <EmptyState description="该讨论会话暂无发言记录" />
        </div>
      ) : (
        <ol className="m-0 list-none space-y-4 p-0">
          {messages.map((message, index) => {
            const msgDate = dayjs(message.created_at);
            const timeText =
              msgDate.format("YYYY-MM-DD") === sessionDate
                ? msgDate.format("HH:mm:ss")
                : msgDate.format("MM-DD HH:mm:ss");

            return (
              <li key={message.id} className="flex items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 inline-flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-full text-xs font-medium",
                    getAvatarTone(message.user_id),
                  )}
                  aria-hidden="true"
                >
                  {getInitial(message.user_display_name)}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="text-sm font-medium text-text-base">
                      {message.user_display_name}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-text-tertiary">
                      #{index + 1}
                    </span>
                    <time
                      dateTime={message.created_at}
                      className="font-mono text-xs tabular-nums text-text-tertiary"
                    >
                      {timeText}
                    </time>
                  </div>

                  <div className="w-fit max-w-[46rem] whitespace-pre-wrap break-words rounded-[var(--ws-radius-sm)] bg-surface-2 px-3.5 py-2.5 text-base leading-relaxed text-text-base">
                    {message.content}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};
