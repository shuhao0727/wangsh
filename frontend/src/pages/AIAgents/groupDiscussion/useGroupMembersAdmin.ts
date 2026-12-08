/**
 * 小组讨论侧边面板 — 管理员成员抽屉与邀请用户状态 Hook
 */
import { useCallback, useEffect, useState } from "react";
import { showMessage } from "@/lib/toast";
import { groupDiscussionApi, type GroupDiscussionMember } from "@services/agents";
import { userApi } from "@services";
import type { User } from "@services/users";
import { logger } from "@services/logger";

interface UseGroupMembersAdminParams {
  isAdmin: boolean;
  sessionId: number | null;
}

export function useGroupMembersAdmin({ isAdmin, sessionId }: UseGroupMembersAdminParams) {
  const [membersDrawerOpen, setMembersDrawerOpen] = useState(false);
  const [members, setMembers] = useState<GroupDiscussionMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteKeyword, setInviteKeyword] = useState("");
  const [inviteUsers, setInviteUsers] = useState<User[]>([]);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [invitingUserId, setInvitingUserId] = useState<number | null>(null);

  const fetchMembers = useCallback(async () => {
    if (!isAdmin || !sessionId) return;
    setMembersLoading(true);
    try {
      const res = await groupDiscussionApi.adminListMembers({ sessionId });
      if (res.success) {
        setMembers(res.data.items || []);
      } else {
        showMessage.error(res.message);
      }
    } finally {
      setMembersLoading(false);
    }
  }, [isAdmin, sessionId]);

  useEffect(() => {
    if (!isAdmin) {
      setMembersDrawerOpen(false);
      setInviteModalOpen(false);
      return;
    }
    if (membersDrawerOpen) {
      void fetchMembers();
    }
  }, [isAdmin, membersDrawerOpen, fetchMembers]);

  const handleKick = useCallback(
    async (targetUserId: number) => {
      if (!isAdmin || !sessionId) return;
      try {
        const res = await groupDiscussionApi.adminRemoveMember({
          sessionId,
          userId: targetUserId,
        });
        if (res.success) {
          showMessage.success("移除成功");
          void fetchMembers();
        } else {
          showMessage.error(res.message);
        }
      } catch (err) {
        logger.error(err);
        showMessage.error("移除成员失败，请重试");
      }
    },
    [isAdmin, sessionId, fetchMembers],
  );

  const handleSearchUsers = useCallback(async () => {
    const keyword = inviteKeyword.trim();
    if (!keyword) {
      setInviteUsers([]);
      return;
    }
    setInviteLoading(true);
    try {
      const res = await userApi.getUsers({ search: keyword, limit: 20 });
      setInviteUsers(res.users || []);
    } catch (err) {
      logger.error(err);
      showMessage.error("搜索用户失败");
    } finally {
      setInviteLoading(false);
    }
  }, [inviteKeyword]);

  useEffect(() => {
    if (!isAdmin || !inviteModalOpen) return;
    const timer = setTimeout(handleSearchUsers, 300);
    return () => clearTimeout(timer);
  }, [isAdmin, handleSearchUsers, inviteModalOpen]);

  const handleInvite = useCallback(
    async (targetUserId: number) => {
      if (!isAdmin || !sessionId) return;
      setInvitingUserId(targetUserId);
      try {
        const res = await groupDiscussionApi.adminAddMember({
          sessionId,
          userId: targetUserId,
        });
        if (res.success) {
          showMessage.success("邀请成功");
          setInviteModalOpen(false);
          void fetchMembers();
        } else {
          showMessage.error(res.message);
        }
      } catch (err) {
        logger.error(err);
        showMessage.error("邀请失败，请重试");
      } finally {
        setInvitingUserId(null);
      }
    },
    [isAdmin, sessionId, fetchMembers],
  );

  const closeMembersModals = useCallback(() => {
    setMembersDrawerOpen(false);
    setInviteModalOpen(false);
  }, []);

  const resetMembersAdmin = useCallback(() => {
    setMembersDrawerOpen(false);
    setInviteModalOpen(false);
    setMembers([]);
    setInviteUsers([]);
  }, []);

  return {
    membersDrawerOpen,
    setMembersDrawerOpen,
    members,
    membersLoading,
    handleKick,
    inviteModalOpen,
    setInviteModalOpen,
    inviteKeyword,
    setInviteKeyword,
    inviteUsers,
    inviteLoading,
    invitingUserId,
    handleInvite,
    closeMembersModals,
    resetMembersAdmin,
  };
}
