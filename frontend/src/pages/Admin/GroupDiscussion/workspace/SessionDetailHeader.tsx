/**
 * 小组讨论管理工作台 — 右侧当前选中会话主信息顶栏
 */
import type React from "react";
import dayjs from "dayjs";
import { Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SessionRow } from "../constants";

interface SessionDetailHeaderProps {
  session: SessionRow;
  membersCount: number;
  membersLoading: boolean;
  deleting: boolean;
  onRequestDelete: (session: SessionRow) => void;
}

export const SessionDetailHeader: React.FC<SessionDetailHeaderProps> = ({
  session,
  membersCount,
  membersLoading,
  deleting,
  onRequestDelete,
}) => {
  return (
    <header className="flex flex-none flex-wrap items-start justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] px-5 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 truncate text-base font-medium tracking-tight text-text-base">
            {session.class_name}
          </h2>
          <Badge variant="indigo" className="font-mono text-xs font-medium tabular-nums">
            {session.group_no}组
          </Badge>
          {session.group_name ? (
            <span className="truncate text-sm font-medium text-text-secondary">
              {session.group_name}
            </span>
          ) : null}
        </div>

        <dl className="m-0 mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-tertiary">
          <div className="inline-flex items-center gap-1">
            <dt className="sr-only">会话编号</dt>
            <dd className="m-0 font-mono tabular-nums">ID #{session.id}</dd>
          </div>
          <div className="inline-flex items-center gap-1">
            <dt className="sr-only">日期</dt>
            <dd className="m-0 font-mono tabular-nums">{session.session_date}</dd>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                session.message_count > 0
                  ? "bg-primary"
                  : "bg-[var(--ws-color-text-tertiary)] opacity-40",
              )}
              aria-hidden="true"
            />
            <dt>消息</dt>
            <dd className="m-0 font-mono font-medium tabular-nums text-text-secondary">
              {session.message_count}
            </dd>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-indigo)]"
              aria-hidden="true"
            />
            <dt>成员</dt>
            <dd className="m-0 font-mono font-medium tabular-nums text-text-secondary">
              {membersLoading ? "—" : membersCount}
            </dd>
          </div>
          {session.last_message_at ? (
            <div className="inline-flex items-center gap-1">
              <dt>最后发言</dt>
              <dd className="m-0 font-mono tabular-nums text-text-secondary">
                {dayjs(session.last_message_at).format("YYYY-MM-DD HH:mm:ss")}
              </dd>
            </div>
          ) : null}
          <div className="inline-flex items-center gap-1">
            <dt>创建于</dt>
            <dd className="m-0 font-mono tabular-nums">
              {dayjs(session.created_at).format("MM-DD HH:mm")}
            </dd>
          </div>
        </dl>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-text-secondary hover:bg-error-soft hover:text-destructive"
          disabled={deleting}
          onClick={() => onRequestDelete(session)}
          aria-label="删除当前会话"
          title="删除当前会话"
        >
          {deleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
          删除会话
        </Button>
      </div>
    </header>
  );
};
