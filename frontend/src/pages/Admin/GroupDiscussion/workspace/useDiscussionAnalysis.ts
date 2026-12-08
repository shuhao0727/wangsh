/**
 * 小组讨论管理工作台 — 单会话分析与多会话横向/跨系统对比 Hook（含竞态保护）
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { showMessage } from "@/lib/toast";
import {
  groupDiscussionApi,
  type GroupDiscussionAdminAnalysis,
} from "@services/agents";
import { queryKeys } from "@hooks/queries/queryKeys";
import {
  createAnalysisFormState,
  createCompareFormState,
  type AnalysisFormState,
  type CompareFormState,
  type SessionRow,
  type SessionTab,
} from "../constants";

interface UseDiscussionAnalysisParams {
  currentSession: SessionRow | null;
  activeTab: SessionTab;
  analysesLoading: boolean;
  safeAnalyses: GroupDiscussionAdminAnalysis[];
  selectedAgentId: number | null;
  selectedSessionIds: number[];
  sessions: SessionRow[];
  dateRange: [string, string];
}

export function useDiscussionAnalysis({
  currentSession,
  activeTab,
  analysesLoading,
  safeAnalyses,
  selectedAgentId,
  selectedSessionIds,
  sessions,
  dateRange,
}: UseDiscussionAnalysisParams) {
  const queryClient = useQueryClient();

  const [analysisForm, setAnalysisForm] = useState<AnalysisFormState>(() =>
    createAnalysisFormState(null),
  );
  const [analyzingSessionId, setAnalyzingSessionId] = useState<number | null>(null);
  const [analysisResult, setAnalysisResult] = useState<string>("");
  const [selectedHistoryId, setSelectedHistoryId] = useState<number | null>(null);

  const [compareVisible, setCompareVisible] = useState(false);
  const [compareForm, setCompareForm] = useState<CompareFormState>(() =>
    createCompareFormState(null, "learning_compare"),
  );
  const [compareState, setCompareState] = useState<{
    loading: boolean;
    result: string;
    lastAnalysisId: number | null;
    useCache: boolean;
  }>({ loading: false, result: "", lastAnalysisId: null, useCache: true });

  const activeSessionId = currentSession?.id ?? null;
  const activeSessionIdRef = useRef<number | null>(activeSessionId);
  activeSessionIdRef.current = activeSessionId;

  const analysisLoading = activeSessionId !== null && analyzingSessionId === activeSessionId;
  const analysisReqSeqRef = useRef(0);
  const compareReqSeqRef = useRef(0);

  // 切换不同会话时清空上一会话的分析预览
  useEffect(() => {
    setAnalysisResult("");
    setSelectedHistoryId(null);
  }, [activeSessionId]);

  // 进入智能分析页签且已有历史记录时，默认展示最新一次分析，避免首屏空白
  useEffect(() => {
    if (
      activeTab !== "analysis" ||
      analysesLoading ||
      analysisLoading ||
      analysisResult ||
      selectedHistoryId !== null ||
      safeAnalyses.length === 0
    ) {
      return;
    }
    const latest = safeAnalyses[0];
    if (latest?.result_text) {
      setAnalysisResult(latest.result_text);
      setSelectedHistoryId(latest.id);
    }
  }, [
    activeTab,
    analysesLoading,
    analysisLoading,
    analysisResult,
    selectedHistoryId,
    safeAnalyses,
  ]);

  const syncAnalysisAgentId = useCallback((agentId: number | null) => {
    setAnalysisForm((prev) => ({
      ...prev,
      agentId: agentId ? String(agentId) : "",
    }));
  }, []);

  const clearAnalysisPreview = useCallback(() => {
    setAnalysisResult("");
    setSelectedHistoryId(null);
  }, []);

  const handleAnalyze = useCallback(async () => {
    if (!currentSession) return;
    if (!analysisForm.agentId) {
      showMessage.warning("请选择智能体");
      return;
    }
    const targetSessionId = currentSession.id;
    const reqSeq = ++analysisReqSeqRef.current;
    try {
      setAnalyzingSessionId(targetSessionId);
      const res = await groupDiscussionApi.adminAnalyze({
        sessionId: targetSessionId,
        agentId: Number(analysisForm.agentId),
        analysisType: analysisForm.analysisType || "learning_topics",
        prompt: analysisForm.prompt || undefined,
      });
      const isCurrent =
        activeSessionIdRef.current === targetSessionId && analysisReqSeqRef.current === reqSeq;
      if (!res.success) {
        if (isCurrent) {
          showMessage.error(res.message || "分析失败");
        }
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: queryKeys.discussion.analyses(targetSessionId),
      });
      if (isCurrent) {
        setAnalysisResult(res.data.result_text || "");
        setSelectedHistoryId(res.data.analysis_id || null);
        showMessage.success("分析完成");
      }
    } finally {
      if (analysisReqSeqRef.current === reqSeq) {
        setAnalyzingSessionId(null);
      }
    }
  }, [analysisForm.agentId, analysisForm.analysisType, analysisForm.prompt, currentSession, queryClient]);

  const handleCompareAnalyze = useCallback(async () => {
    if (selectedSessionIds.length < 2) {
      showMessage.warning("请至少选择2个会话");
      return;
    }
    if (!compareForm.agentId) {
      showMessage.warning("请选择智能体");
      return;
    }
    const reqSeq = ++compareReqSeqRef.current;
    try {
      setCompareState((s) => ({ ...s, loading: true }));
      const res = await groupDiscussionApi.adminCompareAnalyze({
        sessionIds: selectedSessionIds,
        agentId: Number(compareForm.agentId),
        bucketSeconds: compareForm.bucketSeconds,
        analysisType: compareForm.analysisType,
        prompt: compareForm.prompt || undefined,
        useCache: compareState.useCache,
      });
      if (compareReqSeqRef.current !== reqSeq) return;
      if (!res.success) {
        showMessage.error(res.message || "对比分析失败");
        return;
      }
      const nextId = Number(res.data.analysis_id || 0);
      if (
        compareState.useCache &&
        compareState.lastAnalysisId &&
        nextId === compareState.lastAnalysisId
      ) {
        showMessage.success("对比分析完成（命中缓存）");
      } else {
        showMessage.success("对比分析完成");
      }
      setCompareState((s) => ({
        ...s,
        result: res.data.result_text || "",
        lastAnalysisId: Number.isFinite(nextId) && nextId > 0 ? nextId : s.lastAnalysisId,
      }));
    } finally {
      if (compareReqSeqRef.current === reqSeq) {
        setCompareState((s) => ({ ...s, loading: false }));
      }
    }
  }, [
    compareForm.agentId,
    compareForm.analysisType,
    compareForm.bucketSeconds,
    compareForm.prompt,
    compareState.lastAnalysisId,
    compareState.useCache,
    selectedSessionIds,
  ]);

  const handleStartCompare = useCallback(async () => {
    if (compareForm.analysisType === "cross_system") {
      if (selectedSessionIds.length === 0) {
        showMessage.warning("请至少选择1个会话");
        return;
      }
      if (!compareForm.agentId) {
        showMessage.warning("请选择智能体");
        return;
      }
      const selectedRows = sessions.filter((s) => selectedSessionIds.includes(s.id));
      const hasAllSelectedRows = selectedRows.length === selectedSessionIds.length;
      const uniqueDates = hasAllSelectedRows
        ? Array.from(new Set(selectedRows.map((s) => s.session_date).filter(Boolean)))
        : [];
      const uniqueClasses = hasAllSelectedRows
        ? Array.from(new Set(selectedRows.map((s) => s.class_name).filter(Boolean)))
        : [];
      const targetDate =
        uniqueDates.length === 1
          ? uniqueDates[0]
          : !hasAllSelectedRows && dateRange[0] && dateRange[0] === dateRange[1]
            ? dateRange[0]
            : undefined;
      const targetClassName = uniqueClasses.length === 1 ? uniqueClasses[0] : undefined;
      const reqSeq = ++compareReqSeqRef.current;
      setCompareState((s) => ({ ...s, loading: true, result: "" }));
      try {
        const res = await groupDiscussionApi.adminCrossSystemAnalyze({
          sessionIds: selectedSessionIds,
          agentId: Number(compareForm.agentId),
          date: targetDate,
          className: targetClassName,
          prompt: compareForm.prompt.trim() || undefined,
        });
        if (compareReqSeqRef.current !== reqSeq) return;
        if (!res.success) {
          showMessage.error(res.message || "跨系统分析失败");
          return;
        }
        setCompareState((s) => ({ ...s, result: res.data.result_text || "" }));
        showMessage.success("跨系统分析完成");
      } catch {
        if (compareReqSeqRef.current === reqSeq) {
          showMessage.error("跨系统分析失败");
        }
      } finally {
        if (compareReqSeqRef.current === reqSeq) {
          setCompareState((s) => ({ ...s, loading: false }));
        }
      }
      return;
    }

    await handleCompareAnalyze();
  }, [
    compareForm.agentId,
    compareForm.analysisType,
    compareForm.prompt,
    dateRange,
    handleCompareAnalyze,
    selectedSessionIds,
    sessions,
  ]);

  const openCompareDialog = useCallback(
    (mode: "learning_compare" | "cross_system") => {
      compareReqSeqRef.current += 1;
      setCompareState((s) => ({ ...s, loading: false, result: "", lastAnalysisId: null }));
      setCompareForm(createCompareFormState(selectedAgentId, mode));
      setCompareVisible(true);
    },
    [selectedAgentId],
  );

  const handleCompareOpenChange = useCallback((nextOpen: boolean) => {
    if (!nextOpen) {
      compareReqSeqRef.current += 1;
      setCompareState((s) => ({ ...s, loading: false }));
    }
    setCompareVisible(nextOpen);
  }, []);

  return {
    analysisForm,
    setAnalysisForm,
    analysisLoading,
    analysisResult,
    setAnalysisResult,
    selectedHistoryId,
    setSelectedHistoryId,
    syncAnalysisAgentId,
    clearAnalysisPreview,
    handleAnalyze,
    compareVisible,
    compareForm,
    setCompareForm,
    compareState,
    setCompareState,
    openCompareDialog,
    handleCompareOpenChange,
    handleStartCompare,
  };
}
