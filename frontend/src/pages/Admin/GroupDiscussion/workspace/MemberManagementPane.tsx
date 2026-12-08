/**
 * 小组讨论管理工作台 — 右侧成员管理表格区
 */
import type React from "react";
import { useMemo } from "react";
import dayjs from "dayjs";
import { Loader2, RefreshCw, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { type ColumnDef, useAppTable } from "@/lib/table";
import type { GroupDiscussionMember } from "@services/agents";
import EmptyState from "@components/Common/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { getAvatarTone, getInitial } from "../constants";

interface MemberManagementPaneProps {
  members: GroupDiscussionMember[];
  loading: boolean;
  isError: boolean;
  profileLoadingUserId: number | null;
  onRetry: () => void;
  onOpenAddMember: () => void;
  onGenerateProfile: (member: GroupDiscussionMember) => void;
  onMuteClick: (member: GroupDiscussionMember) => void;
  onUnmuteClick: (member: GroupDiscussionMember) => void;
  onKickMember: (member: GroupDiscussionMember) => void;
}

export const MemberManagementPane: React.FC<MemberManagementPaneProps> = ({
  members,
  loading,
  isError,
  profileLoadingUserId,
  onRetry,
  onOpenAddMember,
  onGenerateProfile,
  onMuteClick,
  onUnmuteClick,
  onKickMember,
}) => {
  const memberColumns = useMemo<ColumnDef<GroupDiscussionMember>[]>(
    () => [
      {
        id: "member",
        header: "成员",
        size: 180,
        meta: { className: "min-w-[11rem]" },
        cell: ({ row }) => {
          const member = row.original;
          const displayName = member.full_name || member.username || "-";
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={cn(
                  "inline-flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-full text-xs font-medium",
                  getAvatarTone(member.user_id),
                )}
                aria-hidden="true"
              >
                {getInitial(member.full_name || member.username)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-text-base" title={displayName}>
                  {displayName}
                </div>
                {member.username && member.username !== member.full_name ? (
                  <div
                    className="truncate font-mono text-xs text-text-tertiary"
                    title={member.username}
                  >
                    @{member.username}
                  </div>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: "user_id",
        header: "ID",
        accessorKey: "user_id",
        size: 64,
        meta: { className: "w-16 whitespace-nowrap" },
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs tabular-nums text-text-tertiary">
            #{row.original.user_id}
          </span>
        ),
      },
      {
        id: "student_id",
        header: "学号",
        accessorKey: "student_id",
        size: 112,
        meta: { className: "w-28 whitespace-nowrap" },
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs tabular-nums text-text-secondary">
            {row.original.student_id || "—"}
          </span>
        ),
      },
      {
        id: "joined_at",
        header: "加入时间",
        accessorKey: "joined_at",
        size: 120,
        meta: { className: "w-32 whitespace-nowrap" },
        cell: ({ row }) => (
          <time
            dateTime={row.original.joined_at}
            title={dayjs(row.original.joined_at).format("YYYY-MM-DD HH:mm:ss")}
            className="whitespace-nowrap font-mono text-xs tabular-nums text-text-tertiary"
          >
            {dayjs(row.original.joined_at).format("MM-DD HH:mm")}
          </time>
        ),
      },
      {
        id: "status",
        header: "状态",
        size: 96,
        meta: { className: "w-24 whitespace-nowrap" },
        cell: ({ row }) => {
          const isMuted = Boolean(
            row.original.muted_until && dayjs(row.original.muted_until).isAfter(dayjs()),
          );
          return isMuted ? (
            <Badge variant="danger" className="whitespace-nowrap font-mono tabular-nums">
              禁言至 {dayjs(row.original.muted_until).format("HH:mm")}
            </Badge>
          ) : (
            <Badge variant="success" className="gap-1.5 whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
              正常
            </Badge>
          );
        },
      },
      {
        id: "actions",
        header: "操作",
        size: 196,
        meta: { className: "w-48 text-right whitespace-nowrap" },
        cell: ({ row }) => {
          const member = row.original;
          const isMuted = Boolean(
            member.muted_until && dayjs(member.muted_until).isAfter(dayjs()),
          );
          return (
            <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={profileLoadingUserId === member.user_id}
                onClick={() => onGenerateProfile(member)}
              >
                {profileLoadingUserId === member.user_id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                画像
              </Button>
              {isMuted ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onUnmuteClick(member)}
                >
                  解除禁言
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-text-secondary hover:bg-warning-soft hover:text-warning"
                  onClick={() => onMuteClick(member)}
                >
                  禁言
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-text-secondary hover:bg-error-soft hover:text-destructive"
                onClick={() => onKickMember(member)}
              >
                移除
              </Button>
            </div>
          );
        },
      },
    ],
    [onGenerateProfile, onKickMember, onMuteClick, onUnmuteClick, profileLoadingUserId],
  );

  const membersTable = useAppTable({
    data: loading ? [] : members,
    columns: memberColumns,
  });

  return (
    <div className="ws-table-card flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-auto">
        {isError ? (
          <div className="flex h-full items-center justify-center py-10">
            <EmptyState
              variant="error"
              description="加载成员列表失败"
              action={
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  重试
                </Button>
              }
            />
          </div>
        ) : (
          <DataTable
            table={membersTable}
            loading={loading}
            loadingRows={5}
            className="rounded-none! border-0!"
            tableClassName="min-w-[46rem]"
            emptyState={
              <div className="py-8">
                <EmptyState
                  description="该小组暂无成员"
                  action={
                    <Button type="button" variant="outline" size="sm" onClick={onOpenAddMember}>
                      <UserPlus className="h-3.5 w-3.5" />
                      添加成员
                    </Button>
                  }
                />
              </div>
            }
          />
        )}
      </div>
    </div>
  );
};
