/**
 * 小组讨论侧边面板 — 组内实时对话视图
 */
import type React from "react";
import type { RefObject } from "react";
import dayjs from "dayjs";
import { Loader2, LogOut, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DiscussionMessage } from "./storage";

interface DiscussionChatViewProps {
  currentGroup: { no: string; name: string };
  isAdmin: boolean;
  rateLimitSeconds: number;
  messages: DiscussionMessage[];
  listRef: RefObject<HTMLDivElement | null>;
  draft: string;
  sending: boolean;
  onDraftChange: (value: string) => void;
  onSend: () => void;
  onExit: () => void;
  onOpenMembers: () => void;
}

export const DiscussionChatView: React.FC<DiscussionChatViewProps> = ({
  currentGroup,
  isAdmin,
  rateLimitSeconds,
  messages,
  listRef,
  draft,
  sending,
  onDraftChange,
  onSend,
  onExit,
  onOpenMembers,
}) => {
  return (
    <div className="flex h-full flex-col bg-[var(--ws-color-surface)]">
      <div className="mx-3 mt-1 flex items-center justify-between rounded-[var(--ws-radius-md)] bg-[var(--ws-color-surface-2)] px-3 py-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-[var(--ws-color-text)]">{currentGroup.no}组</span>
            {currentGroup.name ? (
              <Badge variant="info" className="border-0 ring-0">
                {currentGroup.name}
              </Badge>
            ) : null}
          </div>
          <div className="mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">
            <Users className="mr-1 inline h-3.5 w-3.5" />
            正在讨论中
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {isAdmin ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-hover-bg)]"
              onClick={onOpenMembers}
            >
              <Users className="h-3.5 w-3.5" />
              成员
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-hover-bg)]"
            onClick={onExit}
          >
            <LogOut className="h-3.5 w-3.5" />
            切换小组
          </Button>
        </div>
      </div>

      <div
        ref={listRef}
        className="flex flex-1 flex-col gap-[var(--ws-space-2)] overflow-y-auto bg-[var(--ws-color-surface)] p-3.5"
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`max-w-3/4 ${msg.is_mine ? "self-end" : "self-start"}`}
          >
            <div
              className={`mb-0.5 px-[var(--ws-space-1)] text-xs text-[var(--ws-color-text-tertiary)] tabular-nums ${
                msg.is_mine ? "text-right" : "text-left"
              }`}
            >
              {msg.is_mine ? "" : `${msg.user_display_name} · `}
              {dayjs(msg.created_at).format("HH:mm")}
            </div>
            <div
              className={
                msg.is_mine
                  ? "ai-discussion-mine break-words whitespace-pre-wrap px-3 py-2 text-sm leading-relaxed"
                  : "break-words whitespace-pre-wrap rounded-[var(--ws-radius-md)] rounded-bl-[0.3125rem] bg-[var(--ws-color-surface-2)] px-3 py-2 text-sm leading-relaxed text-[var(--ws-color-text)]"
              }
            >
              {msg.content}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-[var(--ws-color-surface)] p-3 pt-2">
        <div className="flex w-full items-center gap-2">
          <Input
            value={draft}
            placeholder="输入消息..."
            disabled={sending}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.key === "Process") return;
              if (e.key === "Enter") {
                e.preventDefault();
                onSend();
              }
            }}
          />
          <Button type="button" onClick={onSend} disabled={sending || !draft.trim()}>
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            发送
          </Button>
        </div>
        <div className="mt-1 text-center text-xs text-[var(--ws-color-text-tertiary)]">
          每 {rateLimitSeconds} 秒可发送一条消息
        </div>
      </div>
    </div>
  );
};
