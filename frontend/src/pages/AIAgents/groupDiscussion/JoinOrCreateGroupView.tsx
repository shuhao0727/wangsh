/**
 * 小组讨论侧边面板 — 加入/新建小组视图
 */
import type React from "react";
import dayjs from "dayjs";
import { Loader2, Plus, Search, User as UserIcon, Users } from "lucide-react";
import EmptyState from "@components/Common/EmptyState";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { useGroupDiscovery } from "./useGroupDiscovery";

type DiscoveryState = ReturnType<typeof useGroupDiscovery>;

interface JoinOrCreateGroupViewProps {
  isAdmin: boolean;
  className?: string;
  discovery: DiscoveryState;
}

export const JoinOrCreateGroupView: React.FC<JoinOrCreateGroupViewProps> = ({
  isAdmin,
  className,
  discovery,
}) => {
  const {
    config,
    introMode,
    setIntroMode: onIntroModeChange,
    joinLockHint,
    joinLockRemaining,
    filterDate,
    setFilterDate: onFilterDateChange,
    filterClass,
    setFilterClass: onFilterClassChange,
    classList,
    searchKeyword,
    setSearchKeyword: onSearchKeywordChange,
    groups,
    groupsLoading,
    joiningTarget,
    handleJoinOrCreate,
    createClassName,
    setCreateClassName: onCreateClassNameChange,
    createGroupNo,
    setCreateGroupNo: onCreateGroupNoChange,
    createGroupName,
    setCreateGroupName: onCreateGroupNameChange,
    handleCreateSubmit,
  } = discovery;
  const onJoinGroup = (values: { groupNo: string; groupName?: string; className?: string }) => {
    void handleJoinOrCreate(values);
  };
  const onCreateSubmit = () => {
    void handleCreateSubmit();
  };
  return (
    <div className="flex h-full flex-col bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-[var(--ws-radius-md)] bg-[var(--ws-color-surface-2)] p-1">
        {[
          { key: "join", label: "加入小组", icon: <Users className="h-4 w-4" /> },
          { key: "create", label: "新建小组", icon: <Plus className="h-4 w-4" /> },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-[var(--ws-radius-sm)] px-3 py-1.5 text-sm transition-colors",
              introMode === item.key
                ? "bg-[var(--ws-color-surface)] font-medium text-[var(--ws-color-primary)]"
                : "text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
            )}
            onClick={() => onIntroModeChange(item.key as "join" | "create")}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {joinLockHint && joinLockRemaining > 0 ? (
        <Alert className="mb-3 border-0 bg-warning-soft text-warning [&>svg]:text-warning">
          <AlertTitle>
            {joinLockHint.lockedGroupNo
              ? `组号已锁定为 ${joinLockHint.lockedGroupNo} 组`
              : "切换小组冷却中"}
          </AlertTitle>
          <AlertDescription>
            {joinLockHint.lockedGroupNo
              ? `请在 ${joinLockRemaining} 秒后切换到其他组，或直接加入 ${joinLockHint.lockedGroupNo} 组。`
              : `请在 ${joinLockRemaining} 秒后再切换到其他小组。`}
          </AlertDescription>
        </Alert>
      ) : null}

      {introMode === "join" ? (
        <div className="flex flex-1 flex-col overflow-hidden">
          {isAdmin ? (
            <div className="mb-3 flex w-full flex-wrap gap-2">
              <Input
                type="date"
                value={filterDate || ""}
                placeholder="日期"
                className="w-36"
                onChange={(e) => onFilterDateChange(e.target.value || null)}
              />
              <Select
                value={filterClass || "__all__"}
                onValueChange={(v) => onFilterClassChange(v === "__all__" ? null : v)}
              >
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="班级" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">全部班级</SelectItem>
                  {classList.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="relative min-w-44 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
                <Input
                  value={searchKeyword}
                  placeholder="搜索组号/组名"
                  className="pl-[var(--ws-search-input-padding-start)]"
                  onChange={(e) => onSearchKeywordChange(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
              <Input
                value={searchKeyword}
                placeholder="搜索组号或组名..."
                className="pl-[var(--ws-search-input-padding-start)]"
                onChange={(e) => onSearchKeywordChange(e.target.value)}
              />
            </div>
          )}

          <div className="flex-1 overflow-y-auto">
            {groupsLoading ? (
              <div className="flex justify-center p-6">
                <Loader2 className="h-5 w-5 animate-spin text-text-tertiary" />
              </div>
            ) : groups.length ? (
              <div className="flex flex-col gap-2 px-0.5">
                {groups.map((item) => {
                  const isJoining = joiningTarget !== null;
                  const isJoiningThis = joiningTarget === item.group_no;
                  const isLockedOtherGroup =
                    !isAdmin &&
                    joinLockHint !== null &&
                    joinLockRemaining > 0 &&
                    (!joinLockHint.lockedGroupNo || item.group_no !== joinLockHint.lockedGroupNo);
                  const isLockedOwnGroup =
                    !isAdmin &&
                    joinLockHint !== null &&
                    joinLockRemaining > 0 &&
                    joinLockHint.lockedGroupNo === item.group_no;

                  return (
                    <div
                      key={`${item.session_date}-${item.class_name || ""}-${item.group_no}`}
                      className="rounded-[var(--ws-radius-md)] bg-[var(--ws-color-surface-2)] p-3 transition-colors hover:bg-[var(--ws-color-hover-bg)]"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-text-base">{item.group_no}组</span>
                            {item.group_name ? (
                              <Badge variant="info" className="border-0 ring-0">
                                {item.group_name}
                              </Badge>
                            ) : null}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-text-tertiary tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <UserIcon className="h-3.5 w-3.5" />
                              {item.member_count}人
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.message_count}条消息</span>
                            <span aria-hidden="true">·</span>
                            <span>{dayjs(item.session_date).format("MM-DD")}</span>
                          </div>
                        </div>
                        <div className="shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)] hover:text-[var(--ws-color-primary)]"
                            disabled={isJoining || isLockedOtherGroup}
                            onClick={() =>
                              onJoinGroup({
                                groupNo: item.group_no,
                                className: item.class_name,
                              })
                            }
                          >
                            {isJoiningThis ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                            {isLockedOtherGroup
                              ? `冷却中(${joinLockRemaining}s)`
                              : isLockedOwnGroup
                                ? "返回原组"
                                : "加入"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-6">
                <EmptyState description="暂无小组，快去新建一个吧" />
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-[var(--ws-space-3)] p-[var(--ws-panel-padding)]">
          {isAdmin ? (
            <div className="space-y-1.5">
              <label className="text-sm font-medium">班级 (必填)</label>
              <Input
                value={createClassName}
                placeholder="例如: 高一(1)班"
                onChange={(e) => onCreateClassNameChange(e.target.value)}
              />
              <p className="text-xs text-text-tertiary">
                {classList.length > 0
                  ? `建议使用已有班级：${classList.slice(0, 3).join("、")}`
                  : "请输入目标班级，例如：高一(1)班"}
              </p>
            </div>
          ) : className ? (
            <div className="space-y-1.5">
              <label className="text-sm font-medium">班级</label>
              <Input value={className} disabled />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label className="text-sm font-medium">组号 (必填)</label>
            <Input
              value={createGroupNo}
              placeholder="例如: 101"
              onChange={(e) => onCreateGroupNoChange(e.target.value)}
            />
            <p className="text-xs text-text-tertiary">请输入数字组号，如 101</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">组名 (必填)</label>
            <Input
              value={createGroupName}
              placeholder="例如: 飞跃小队"
              onChange={(e) => onCreateGroupNameChange(e.target.value)}
            />
            <p className="text-xs text-text-tertiary">给小组起个好听的名字</p>
          </div>

          {(() => {
            const createLocked =
              !isAdmin &&
              joinLockHint !== null &&
              joinLockRemaining > 0 &&
              (!joinLockHint.lockedGroupNo || createGroupNo.trim() !== joinLockHint.lockedGroupNo);
            const isJoining = joiningTarget !== null;
            return (
              <Button
                type="button"
                className="w-full"
                disabled={isJoining || createLocked}
                onClick={onCreateSubmit}
              >
                {isJoining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {createLocked
                  ? `冷却中 (${joinLockRemaining}s)`
                  : isJoining
                    ? "提交中..."
                    : "立即创建并加入"}
              </Button>
            );
          })()}

          <div className="rounded-[var(--ws-radius-md)] bg-[var(--ws-color-surface-2)] p-3 text-xs text-[var(--ws-color-text-secondary)]">
            <div className="mb-1 font-medium text-[var(--ws-color-text)]">注意事项</div>
            <div>
              1. 创建/加入小组后，需等待 {Math.ceil(config.join_lock_seconds / 60)} 分钟才能切换其他小组。
            </div>
            <div>2. 发送消息有 {config.rate_limit_seconds} 秒冷却限制。</div>
          </div>
        </div>
      )}
    </div>
  );
};
