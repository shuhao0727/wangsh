/**
 * 小组讨论管理工作台 — 会话删除、批量删除、导出 Excel 与前台开关控制 Hook
 */
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { showMessage } from "@/lib/toast";
import { groupDiscussionApi } from "@services/agents";
import { queryKeys } from "@hooks/queries/queryKeys";
import type { SessionRow } from "../constants";
import type { ConfirmPromptRequest } from "./useMemberActions";

interface UseSessionActionsParams {
  currentSession: SessionRow | null;
  setCurrentSession: Dispatch<SetStateAction<SessionRow | null>>;
  sessions: SessionRow[];
  selectedSessionIds: number[];
  setSelectedSessionIds: Dispatch<SetStateAction<number[]>>;
  dateRange: [string, string];
  keyword: string;
  onClearAnalysisPreview: () => void;
  onRequestConfirm: (request: ConfirmPromptRequest) => void;
}

export function useSessionActions({
  currentSession,
  setCurrentSession,
  sessions,
  selectedSessionIds,
  setSelectedSessionIds,
  dateRange,
  keyword,
  onClearAnalysisPreview,
  onRequestConfirm,
}: UseSessionActionsParams) {
  const queryClient = useQueryClient();
  const [deletingSessionId, setDeletingSessionId] = useState<number | null>(null);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [frontendVisibleLoading, setFrontendVisibleLoading] = useState(false);

  const handleDeleteSession = useCallback(
    async (row: SessionRow) => {
      setDeletingSessionId(row.id);
      try {
        const res = await groupDiscussionApi.adminDeleteSession({ sessionId: row.id });
        if (!res.success) {
          showMessage.error(res.message || "删除失败");
          return;
        }
        setSelectedSessionIds((prev) => prev.filter((id) => id !== row.id));
        if (currentSession?.id === row.id) {
          const next = sessions.find((item) => item.id !== row.id) ?? null;
          setCurrentSession(next);
          onClearAnalysisPreview();
        }
        showMessage.success("删除成功");
        void queryClient.invalidateQueries({
          queryKey: [...queryKeys.discussion.all, "sessions"],
        });
      } finally {
        setDeletingSessionId(null);
      }
    },
    [
      currentSession?.id,
      onClearAnalysisPreview,
      queryClient,
      sessions,
      setCurrentSession,
      setSelectedSessionIds,
    ],
  );

  const handleBatchDeleteSessions = useCallback(async () => {
    if (!selectedSessionIds.length) return;
    setBatchDeleting(true);
    try {
      const res = await groupDiscussionApi.adminBatchDeleteSessions({
        sessionIds: selectedSessionIds,
      });
      if (!res.success) {
        showMessage.error(res.message || "删除失败");
        return;
      }
      if (currentSession?.id && selectedSessionIds.includes(currentSession.id)) {
        setCurrentSession(null);
        onClearAnalysisPreview();
      }
      setSelectedSessionIds([]);
      showMessage.success(`已删除 ${res.data} 个会话`);
      void queryClient.invalidateQueries({
        queryKey: [...queryKeys.discussion.all, "sessions"],
      });
    } finally {
      setBatchDeleting(false);
    }
  }, [
    currentSession?.id,
    onClearAnalysisPreview,
    queryClient,
    selectedSessionIds,
    setCurrentSession,
    setSelectedSessionIds,
  ]);

  const requestDeleteSession = useCallback(
    (session: SessionRow) => {
      onRequestConfirm({
        title: "确认删除会话",
        confirmText: "删除",
        message: `确认删除「${session.class_name} · ${session.group_no}组」吗？将同时删除消息、成员和分析记录，且不可恢复。`,
        onOk: () => handleDeleteSession(session),
      });
    },
    [handleDeleteSession, onRequestConfirm],
  );

  const handleExportExcel = useCallback(async () => {
    setExportLoading(true);
    try {
      const res = await groupDiscussionApi.adminExportSessions({
        startDate: dateRange[0] || undefined,
        endDate: dateRange[1] || undefined,
        keyword: keyword.trim() || undefined,
      });
      if (!res.success || !res.data) {
        showMessage.error(res.message || "导出失败");
        return;
      }

      const objUrl = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = `小组讨论会话_${dayjs().format("YYYYMMDD_HHmmss")}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objUrl);
      showMessage.success("导出成功");
    } catch (e: unknown) {
      showMessage.error("导出失败：" + (e instanceof Error ? e.message : "网络错误"));
    } finally {
      setExportLoading(false);
    }
  }, [dateRange, keyword]);

  const handleFrontendVisibleChange = useCallback(
    async (enabled: boolean) => {
      setFrontendVisibleLoading(true);
      try {
        const res = await groupDiscussionApi.setPublicConfig({ enabled });
        if (!res.success) {
          showMessage.error(res.message || "设置失败");
          return;
        }
        void queryClient.invalidateQueries({
          queryKey: queryKeys.discussion.publicConfig(),
        });
        showMessage.success(`学生端小组讨论已${res.data.enabled ? "开启" : "关闭"}`);
      } finally {
        setFrontendVisibleLoading(false);
      }
    },
    [queryClient],
  );

  return {
    deletingSessionId,
    batchDeleting,
    batchDeleteOpen,
    setBatchDeleteOpen,
    exportLoading,
    frontendVisibleLoading,
    handleBatchDeleteSessions,
    requestDeleteSession,
    handleExportExcel,
    handleFrontendVisibleChange,
  };
}
