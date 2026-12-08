/**
 * 小组讨论管理工作台 — 成员管理、禁言控制与学生学习画像生成 Hook
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { showMessage } from "@/lib/toast";
import { groupDiscussionApi, type GroupDiscussionMember } from "@services/agents";
import { userApi, type User } from "@services/users";
import { queryKeys } from "@hooks/queries/queryKeys";
import type { SessionRow } from "../constants";

export interface ConfirmPromptRequest {
  title: string;
  confirmText: string;
  message: string;
  onOk: () => void | Promise<void>;
}

interface UseMemberActionsParams {
  currentSession: SessionRow | null;
  selectedAgentId: number | null;
  onRequestConfirm: (request: ConfirmPromptRequest) => void;
}

export function useMemberActions({
  currentSession,
  selectedAgentId,
  onRequestConfirm,
}: UseMemberActionsParams) {
  const queryClient = useQueryClient();

  const [addMemberVisible, setAddMemberVisible] = useState(false);
  const [userSearchKeyword, setUserSearchKeyword] = useState("");
  const [userSearchLoading, setUserSearchLoading] = useState(false);
  const [searchedUsers, setSearchedUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [addMemberLoading, setAddMemberLoading] = useState(false);

  const [muteState, setMuteState] = useState<{
    visible: boolean;
    target: GroupDiscussionMember | null;
    durationType: "10m" | "1h" | "24h" | "custom";
    customMinutes: number;
    loading: boolean;
  }>({
    visible: false,
    target: null,
    durationType: "10m",
    customMinutes: 10,
    loading: false,
  });

  const [profileDialog, setProfileDialog] = useState<{
    visible: boolean;
    title: string;
    content: string;
  }>({ visible: false, title: "", content: "" });
  const [profileLoadingUserId, setProfileLoadingUserId] = useState<number | null>(null);

  const activeSessionId = currentSession?.id ?? null;
  const activeSessionIdRef = useRef<number | null>(activeSessionId);
  activeSessionIdRef.current = activeSessionId;
  const profileReqSeqRef = useRef(0);

  const handleSearchUsers = useCallback(async (value: string) => {
    if (!value) {
      setSearchedUsers([]);
      return;
    }
    setUserSearchLoading(true);
    try {
      const res = await userApi.getUsers({ search: value, limit: 20 });
      setSearchedUsers(res.users || []);
    } finally {
      setUserSearchLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!addMemberVisible) return;
    const trimmed = userSearchKeyword.trim();
    if (!trimmed) {
      setSearchedUsers([]);
      return;
    }

    const timer = window.setTimeout(() => {
      void handleSearchUsers(trimmed);
    }, 300);

    return () => window.clearTimeout(timer);
  }, [addMemberVisible, userSearchKeyword, handleSearchUsers]);

  const openAddMemberDialog = useCallback(() => {
    setSearchedUsers([]);
    setSelectedUserId(null);
    setUserSearchKeyword("");
    setAddMemberVisible(true);
  }, []);

  const clearUserSearch = useCallback(() => {
    setUserSearchKeyword("");
    setSearchedUsers([]);
    setSelectedUserId(null);
  }, []);

  const handleAddMember = useCallback(async () => {
    if (!currentSession || !selectedUserId) return;
    setAddMemberLoading(true);
    try {
      const res = await groupDiscussionApi.adminAddMember({
        sessionId: currentSession.id,
        userId: selectedUserId,
      });
      if (res.success) {
        showMessage.success("添加成功");
        setAddMemberVisible(false);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.discussion.members(currentSession.id),
        });
      } else {
        showMessage.error(res.message || "添加失败");
      }
    } finally {
      setAddMemberLoading(false);
    }
  }, [currentSession, queryClient, selectedUserId]);

  const handleKickMember = useCallback(
    (member: GroupDiscussionMember) => {
      if (!currentSession) return;
      const targetName = member.full_name || member.username || `ID #${member.user_id}`;
      onRequestConfirm({
        title: "确认移除成员",
        confirmText: "移除",
        message: `确认将「${targetName}」移出当前小组讨论吗？移除后该成员将无法继续参与讨论。`,
        onOk: async () => {
          try {
            const res = await groupDiscussionApi.adminRemoveMember({
              sessionId: currentSession.id,
              userId: member.user_id,
            });
            if (res.success) {
              showMessage.success("移除成功");
              void queryClient.invalidateQueries({
                queryKey: queryKeys.discussion.members(currentSession.id),
              });
            } else {
              showMessage.error(res.message || "移除失败");
            }
          } catch {
            showMessage.error("移除失败");
          }
        },
      });
    },
    [currentSession, onRequestConfirm, queryClient],
  );

  const handleGenerateProfile = useCallback(
    async (member: GroupDiscussionMember) => {
      if (!selectedAgentId) {
        showMessage.warning("请先在上方选择分析智能体");
        return;
      }
      if (!currentSession) return;

      const targetSessionId = currentSession.id;
      const reqSeq = ++profileReqSeqRef.current;
      setProfileLoadingUserId(member.user_id);
      showMessage.loading({ content: "正在生成学习画像...", key: "profile", duration: 0 });
      try {
        const res = await groupDiscussionApi.adminStudentProfile({
          sessionId: targetSessionId,
          userId: member.user_id,
          agentId: selectedAgentId,
        });
        if (
          activeSessionIdRef.current !== targetSessionId ||
          profileReqSeqRef.current !== reqSeq
        ) {
          return;
        }
        if (res.success) {
          setProfileDialog({
            visible: true,
            title: `${member.full_name || member.username || "学生"} 学习画像`,
            content: res.data.result_text || "",
          });
        } else {
          showMessage.error(res.message || "学习画像生成失败");
        }
      } finally {
        if (profileReqSeqRef.current === reqSeq) {
          showMessage.destroy("profile");
          setProfileLoadingUserId((prev) => (prev === member.user_id ? null : prev));
        }
      }
    },
    [currentSession, selectedAgentId],
  );

  const handleMuteClick = useCallback((member: GroupDiscussionMember) => {
    setMuteState({
      visible: true,
      target: member,
      durationType: "10m",
      customMinutes: 10,
      loading: false,
    });
  }, []);

  const handleUnmuteClick = useCallback(
    async (member: GroupDiscussionMember) => {
      if (!currentSession) return;
      try {
        const res = await groupDiscussionApi.adminUnmuteUser({
          sessionId: currentSession.id,
          userId: member.user_id,
        });
        if (res.success) {
          showMessage.success("解除禁言成功");
          void queryClient.invalidateQueries({
            queryKey: queryKeys.discussion.members(currentSession.id),
          });
        } else {
          showMessage.error(res.message || "解除禁言失败");
        }
      } catch {
        showMessage.error("解除禁言失败");
      }
    },
    [currentSession, queryClient],
  );

  const handleConfirmMute = useCallback(async () => {
    if (!currentSession || !muteState.target) return;
    setMuteState((s) => ({ ...s, loading: true }));
    try {
      let minutes = 10;
      if (muteState.durationType === "10m") minutes = 10;
      else if (muteState.durationType === "1h") minutes = 60;
      else if (muteState.durationType === "24h") minutes = 1440;
      else if (muteState.durationType === "custom") minutes = muteState.customMinutes;

      const res = await groupDiscussionApi.adminMuteUser({
        sessionId: currentSession.id,
        userId: muteState.target.user_id,
        minutes,
      });
      if (res.success) {
        showMessage.success("禁言成功");
        setMuteState((s) => ({ ...s, visible: false }));
        void queryClient.invalidateQueries({
          queryKey: queryKeys.discussion.members(currentSession.id),
        });
      } else {
        showMessage.error(res.message || "禁言失败");
      }
    } catch {
      showMessage.error("禁言失败");
    } finally {
      setMuteState((s) => ({ ...s, loading: false }));
    }
  }, [currentSession, muteState.customMinutes, muteState.durationType, muteState.target, queryClient]);

  const closeProfileDialog = useCallback(() => {
    setProfileDialog({ visible: false, title: "", content: "" });
  }, []);

  return {
    addMemberVisible,
    setAddMemberVisible,
    userSearchKeyword,
    setUserSearchKeyword,
    userSearchLoading,
    searchedUsers,
    selectedUserId,
    setSelectedUserId,
    addMemberLoading,
    openAddMemberDialog,
    clearUserSearch,
    handleAddMember,
    muteState,
    setMuteState,
    handleMuteClick,
    handleUnmuteClick,
    handleConfirmMute,
    profileDialog,
    closeProfileDialog,
    profileLoadingUserId,
    handleGenerateProfile,
    handleKickMember,
  };
}
