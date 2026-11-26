/**
 * 用户详情弹窗组件
 */

import React from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import dayjs from "dayjs";
import { cn } from "@/lib/utils";
import { formatUserSecondaryId, getRoleMeta, getUserInitial } from "../data";
import type { UserDetailModalProps } from "../types";

const DetailField: React.FC<{
  label: string;
  value: React.ReactNode;
}> = ({ label, value }) => (
  <div className="min-w-0">
    <dt className="text-xs text-[var(--ws-color-text-tertiary)]">{label}</dt>
    <dd className="m-0 mt-1 min-w-0 truncate text-sm font-medium text-text-base">
      {value}
    </dd>
  </div>
);

const UserDetailModal: React.FC<UserDetailModalProps> = ({
  visible,
  currentUser,
  onCancel,
  onEdit,
}) => {
  if (!currentUser) return null;

  const roleMeta = getRoleMeta(currentUser.role_code);
  const displayName = currentUser.full_name?.trim() || "未命名用户";
  const secondaryId = formatUserSecondaryId(currentUser);
  const initial = getUserInitial(currentUser.full_name, currentUser.username);

  return (
    <Dialog open={visible} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>用户详情</DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--ws-radius-sm)] bg-[var(--ws-well-grad)] px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold select-none",
                roleMeta.avatarClassName,
                !currentUser.is_active && "opacity-60",
              )}
              aria-hidden="true"
            >
              {initial}
            </span>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold text-text-base" title={displayName}>
                {displayName}
              </div>
              <div
                className="mt-0.5 truncate font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]"
                title={secondaryId}
              >
                {secondaryId}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={roleMeta.badgeVariant}
              className={cn("font-medium", roleMeta.badgeClassName)}
            >
              {roleMeta.label}
            </Badge>
            <Badge
              variant={currentUser.is_active ? "success" : "danger"}
              className="gap-1.5 font-medium"
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  currentUser.is_active ? "bg-success" : "bg-error",
                )}
                aria-hidden="true"
              />
              {currentUser.is_active ? "活跃" : "停用"}
            </Badge>
          </div>
        </div>

        <div className="space-y-3">
          <section
            aria-label="账号与班级信息"
            className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] p-4"
          >
            <h3 className="m-0 mb-3 text-xs font-semibold tracking-wide text-[var(--ws-color-text-tertiary)]">
              账号与班级信息
            </h3>
            <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
              <DetailField
                label="用户 ID"
                value={
                  <span className="font-mono text-xs tabular-nums text-text-secondary">
                    #{currentUser.id}
                  </span>
                }
              />
              <DetailField
                label="用户名"
                value={
                  currentUser.username ? (
                    <span
                      className="font-mono text-xs text-text-base"
                      title={currentUser.username}
                    >
                      {currentUser.username}
                    </span>
                  ) : (
                    <span className="font-normal text-[var(--ws-color-text-tertiary)]">未设置</span>
                  )
                }
              />
              <DetailField
                label="学号"
                value={
                  currentUser.student_id ? (
                    <span
                      className="font-mono text-xs tabular-nums text-text-base"
                      title={currentUser.student_id}
                    >
                      {currentUser.student_id}
                    </span>
                  ) : (
                    <span className="font-normal text-[var(--ws-color-text-tertiary)]">未设置</span>
                  )
                }
              />
              <DetailField label="姓名" value={displayName} />
              <DetailField
                label="学年"
                value={
                  currentUser.study_year ? (
                    <span className="font-mono text-xs tabular-nums text-text-base">
                      {currentUser.study_year}
                    </span>
                  ) : (
                    <span className="font-normal text-[var(--ws-color-text-tertiary)]">未设置</span>
                  )
                }
              />
              <DetailField
                label="班级"
                value={
                  currentUser.class_name ? (
                    <span title={currentUser.class_name}>{currentUser.class_name}</span>
                  ) : (
                    <span className="font-normal text-[var(--ws-color-text-tertiary)]">未设置</span>
                  )
                }
              />
            </dl>
          </section>

          <section
            aria-label="时间记录"
            className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-4 py-3.5"
          >
            <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              <DetailField
                label="创建时间"
                value={
                  <span className="font-mono text-xs font-normal tabular-nums text-[var(--ws-color-text-tertiary)]">
                    {currentUser.created_at
                      ? dayjs(currentUser.created_at).format("YYYY-MM-DD HH:mm")
                      : "—"}
                  </span>
                }
              />
              <DetailField
                label="更新时间"
                value={
                  <span className="font-mono text-xs font-normal tabular-nums text-[var(--ws-color-text-tertiary)]">
                    {currentUser.updated_at
                      ? dayjs(currentUser.updated_at).format("YYYY-MM-DD HH:mm")
                      : "—"}
                  </span>
                }
              />
            </dl>
          </section>
        </div>

        <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:space-x-0">
          <Button type="button" variant="outline" onClick={onCancel}>
            关闭
          </Button>
          <Button
            type="button"
            onClick={() => {
              onCancel();
              onEdit(currentUser);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default UserDetailModal;
