/**
 * 小组讨论侧边面板 — 管理员成员列表抽屉与邀请用户弹窗
 */
import type React from "react";
import dayjs from "dayjs";
import { Loader2, Search, Trash2, User as UserIcon, UserPlus } from "lucide-react";
import type { useGroupMembersAdmin } from "./useGroupMembersAdmin";
import EmptyState from "@components/Common/EmptyState";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type MembersAdminState = ReturnType<typeof useGroupMembersAdmin>;

interface MembersSheetAndInviteDialogProps {
  membersAdmin: MembersAdminState;
  onRequestKickMember: (userId: number) => void;
}

export const MembersSheetAndInviteDialog: React.FC<MembersSheetAndInviteDialogProps> = ({
  membersAdmin,
  onRequestKickMember,
}) => {
  const {
    membersDrawerOpen,
    setMembersDrawerOpen: onMembersDrawerOpenChange,
    members,
    membersLoading,
    inviteModalOpen,
    setInviteModalOpen: onInviteModalOpenChange,
    inviteKeyword,
    setInviteKeyword: onInviteKeywordChange,
    inviteLoading,
    inviteUsers,
    invitingUserId,
    handleInvite,
  } = membersAdmin;
  const onInviteUser = (userId: number) => {
    void handleInvite(userId);
  };
  return (
    <>
      <Sheet open={membersDrawerOpen} onOpenChange={onMembersDrawerOpenChange}>
        <SheetContent
          side="right"
          className="w-[26rem] bg-[var(--ws-color-bg)] p-0 sm:max-w-[26rem]"
        >
          <SheetHeader className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-3.5">
            <div className="flex items-center justify-between gap-3 pr-8">
              <SheetTitle>{`成员列表 (${members.length})`}</SheetTitle>
              <Button
                type="button"
                size="sm"
                onClick={() => onInviteModalOpenChange(true)}
              >
                <UserPlus className="h-4 w-4" />
                邀请
              </Button>
            </div>
          </SheetHeader>
          <div className="h-[calc(100dvh-4rem)] overflow-y-auto p-4">
            {membersLoading ? (
              <div className="flex justify-center p-6">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--ws-color-text-tertiary)]" />
              </div>
            ) : members.length ? (
              <div className="flex flex-col gap-2">
                {members.map((item) => (
                  <div
                    key={String(item.user_id)}
                    className="rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 gap-3">
                        <Avatar className="h-9 w-9 bg-primary text-primary-foreground">
                          <AvatarFallback>
                            <UserIcon className="h-4 w-4" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="overflow-hidden text-ellipsis whitespace-nowrap font-medium text-text-base">
                            {item.full_name || item.username || `User ${item.user_id}`}
                          </div>
                          {item.student_id ? (
                            <div className="text-xs text-text-tertiary tabular-nums">
                              {item.student_id}
                            </div>
                          ) : null}
                          <div className="text-xs text-text-tertiary tabular-nums">
                            {dayjs(item.joined_at).format("MM-DD HH:mm")}
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`移除成员 ${item.full_name || item.username || item.user_id}`}
                        className="text-destructive hover:text-destructive"
                        onClick={() => onRequestKickMember(item.user_id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState description="暂无成员" />
            )}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={inviteModalOpen} onOpenChange={onInviteModalOpenChange}>
        <DialogContent className="w-[92vw] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>邀请用户</DialogTitle>
            <DialogDescription>搜索姓名或学号，邀请同学加入当前小组讨论。</DialogDescription>
          </DialogHeader>
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
            <Input
              placeholder="搜索姓名、学号..."
              value={inviteKeyword}
              onChange={(e) => onInviteKeywordChange(e.target.value)}
              className="pl-[var(--ws-search-input-padding-start)]"
              autoFocus
            />
          </div>
          <div className="max-h-[25rem] overflow-y-auto">
            {inviteLoading ? (
              <div className="flex justify-center p-6">
                <Loader2 className="h-5 w-5 animate-spin text-text-tertiary" />
              </div>
            ) : inviteUsers.length ? (
              <div className="flex flex-col gap-2">
                {inviteUsers.map((user) => {
                  const isMember = members.some((m) => m.user_id === user.id);
                  return (
                    <div
                      key={String(user.id)}
                      className="rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3"
                    >
                      <div className="flex justify-between gap-3">
                        <div className="flex min-w-0 gap-3">
                          <Avatar>
                            <AvatarImage />
                            <AvatarFallback>
                              {(user.full_name || user.username || "?")[0]}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="overflow-hidden text-ellipsis whitespace-nowrap font-medium">
                              {user.full_name}
                            </div>
                            <div className="text-xs text-text-tertiary">
                              {`${user.student_id || ""} ${user.class_name || ""}`.trim()}
                            </div>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isMember}
                          onClick={() => onInviteUser(user.id)}
                        >
                          {invitingUserId === user.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : null}
                          {isMember ? "已加入" : "邀请"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                variant={inviteKeyword ? "no-results" : "no-data"}
                description={inviteKeyword ? "未找到用户" : "请输入关键词搜索"}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
