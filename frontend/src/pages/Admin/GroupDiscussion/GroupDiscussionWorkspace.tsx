/**
 * 小组讨论管理工作台 — 会话、消息、成员与智能分析统筹视图
 */
import type React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import { DEFAULT_PAGE_SIZE } from "@/constants/tableDefaults";
import { useAdminSSE } from "@hooks/useAdminSSE";
import { useDebounce } from "@hooks/useDebounce";
import {
  useAllAgents,
  useDiscussionPublicConfig,
  useGroupDiscussionAnalyses,
  useGroupDiscussionMembers,
  useGroupDiscussionMessages,
  useGroupDiscussionSessions,
} from "@hooks/queries/useAgentDataQuery";
import { queryKeys } from "@hooks/queries/queryKeys";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import DiscussionToolbar from "./DiscussionToolbar";
import {
  AddMemberDialog,
  CompareAnalysisDialog,
  MuteMemberDialog,
  StudentLearningProfileDialog,
} from "./DiscussionDialogs";
import type { SessionRow, SessionTab } from "./constants";
import { useDiscussionAnalysis } from "./workspace/useDiscussionAnalysis";
import { useMemberActions, type ConfirmPromptRequest } from "./workspace/useMemberActions";
import { useSessionActions } from "./workspace/useSessionActions";
import { SelectedSessionsBar } from "./workspace/SelectedSessionsBar";
import { SessionListPane } from "./workspace/SessionListPane";
import { SessionDetailPane } from "./workspace/SessionDetailPane";

const GroupDiscussionAdminTab: React.FC = () => {
  const queryClient = useQueryClient();
  const [confirmState, setConfirmState] = useState<ConfirmPromptRequest | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const today = useMemo(() => dayjs().format("YYYY-MM-DD"), []);
  const [dateRange, setDateRange] = useState<[string, string]>([today, today]);
  const [keyword, setKeyword] = useState<string>("");
  const debouncedKeyword = useDebounce(keyword, 300);
  const effectiveKeyword = keyword.trim() === "" ? "" : debouncedKeyword;
  const [selectedSessionIds, setSelectedSessionIds] = useState<number[]>([]);

  const [currentSession, setCurrentSession] = useState<SessionRow | null>(null);
  const [activeTab, setActiveTab] = useState<SessionTab>("messages");
  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null);

  const {
    data: sessionsData,
    isLoading,
    isFetching: sessionsFetching,
    isError: sessionsError,
    refetch: refetchSessions,
  } = useGroupDiscussionSessions({
    startDate: dateRange[0] || undefined,
    endDate: dateRange[1] || undefined,
    keyword: effectiveKeyword.trim() || undefined,
    page,
    size: pageSize,
  });
  const sessions = useMemo(() => sessionsData?.items ?? [], [sessionsData?.items]);
  const total = sessionsData?.total ?? 0;

  const { data: publicConfig } = useDiscussionPublicConfig();
  const frontendVisible = Boolean(publicConfig?.enabled);

  const { data: agentsData } = useAllAgents();
  const agents = useMemo(() => agentsData?.items ?? [], [agentsData?.items]);

  const {
    data: messages,
    isLoading: messagesLoading,
    isFetching: messagesFetching,
    isError: messagesError,
    refetch: refetchMessages,
  } = useGroupDiscussionMessages(currentSession?.id, Boolean(currentSession?.id));
  const safeMessages = messages ?? [];

  const {
    data: membersData,
    isLoading: membersLoading,
    isError: membersError,
    refetch: refetchMembers,
  } = useGroupDiscussionMembers(currentSession?.id, Boolean(currentSession?.id));
  const members = membersData?.items ?? [];

  const {
    data: analyses,
    isLoading: analysesLoading,
    isError: analysesError,
    refetch: refetchAnalyses,
  } = useGroupDiscussionAnalyses(
    currentSession?.id,
    Boolean(currentSession?.id) && activeTab === "analysis",
  );
  const safeAnalyses = analyses ?? [];

  // 同步当前选中会话：实时刷新保留当前会话并更新计数；筛选变更后自动对齐列表首项
  useEffect(() => {
    if (isLoading) return;
    setCurrentSession((prev) => {
      if (sessions.length === 0) return null;
      if (prev) {
        const matched = sessions.find((s) => s.id === prev.id);
        if (matched) return matched;
      }
      return sessions[0];
    });
  }, [isLoading, sessions]);

  const analysis = useDiscussionAnalysis({
    currentSession,
    activeTab,
    analysesLoading,
    safeAnalyses,
    selectedAgentId,
    selectedSessionIds,
    sessions,
    dateRange,
  });

  const memberActions = useMemberActions({
    currentSession,
    selectedAgentId,
    onRequestConfirm: setConfirmState,
  });

  const sessionActions = useSessionActions({
    currentSession,
    setCurrentSession,
    sessions,
    selectedSessionIds,
    setSelectedSessionIds,
    dateRange,
    keyword,
    onClearAnalysisPreview: analysis.clearAnalysisPreview,
    onRequestConfirm: setConfirmState,
  });

  const handleSelectAgent = useCallback(
    (agentId: number | null) => {
      setSelectedAgentId(agentId);
      analysis.syncAnalysisAgentId(agentId);
    },
    [analysis],
  );

  // SSE 实时更新（静默后台刷新）
  useAdminSSE("discussion_changed", () => {
    void queryClient.invalidateQueries({ queryKey: [...queryKeys.discussion.all, "sessions"] });
    void queryClient.invalidateQueries({ queryKey: [...queryKeys.discussion.all, "messages"] });
    void queryClient.invalidateQueries({ queryKey: [...queryKeys.discussion.all, "members"] });
  });

  const handleCopyText = useCallback(async (text: string) => {
    if (!text) return;
    const ok = await copyTextSafe(text);
    if (ok) showMessage.success("已复制");
    else showMessage.error("复制失败");
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasActiveFilters =
    Boolean(keyword.trim()) ||
    selectedAgentId !== null ||
    dateRange[0] !== today ||
    dateRange[1] !== today;

  const handleResetFilters = useCallback(() => {
    setDateRange([today, today]);
    setKeyword("");
    handleSelectAgent(null);
    setPage(1);
  }, [handleSelectAgent, today]);

  const agentNameById = useMemo(() => {
    const map = new Map<number, string>();
    agents.forEach((agent) => {
      map.set(agent.id, agent.agent_name || agent.name || `智能体${agent.id}`);
    });
    return map;
  }, [agents]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col" aria-label="小组讨论工作区">
      <DiscussionToolbar
        dateRange={dateRange}
        keyword={keyword}
        onKeywordChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        agents={agents}
        selectedAgentId={selectedAgentId}
        onAgentChange={handleSelectAgent}
        isLoading={isLoading}
        isFetching={sessionsFetching}
        exportLoading={sessionActions.exportLoading}
        onExport={sessionActions.handleExportExcel}
        frontendVisible={frontendVisible}
        onFrontendVisibleChange={sessionActions.handleFrontendVisibleChange}
        frontendVisibleLoading={sessionActions.frontendVisibleLoading}
        onDateRangeChange={(range) => {
          setDateRange(range);
          setPage(1);
        }}
        onResetPage={() => {
          setPage(1);
          void refetchSessions();
        }}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
        total={total}
      />

      <SelectedSessionsBar
        selectedCount={selectedSessionIds.length}
        batchDeleting={sessionActions.batchDeleting}
        onOpenLearningCompare={() => analysis.openCompareDialog("learning_compare")}
        onOpenCrossSystem={() => analysis.openCompareDialog("cross_system")}
        onRequestBatchDelete={() => sessionActions.setBatchDeleteOpen(true)}
        onClearSelection={() => setSelectedSessionIds([])}
      />

      <section
        aria-label="小组讨论会话与详情分栏"
        className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-[var(--ws-color-border-secondary)] bg-surface lg:flex-row"
      >
        <SessionListPane
          sessions={sessions}
          total={total}
          page={page}
          pageSize={pageSize}
          totalPages={totalPages}
          isLoading={isLoading}
          isFetching={sessionsFetching}
          isError={sessionsError}
          keyword={keyword}
          currentSessionId={currentSession?.id ?? null}
          selectedSessionIds={selectedSessionIds}
          deletingSessionId={sessionActions.deletingSessionId}
          onToggleSelectAll={(checked) => {
            setSelectedSessionIds((prev) =>
              checked
                ? Array.from(new Set([...prev, ...sessions.map((s) => s.id)]))
                : prev.filter((id) => !sessions.some((s) => s.id === id)),
            );
          }}
          onToggleSessionSelect={(sessionId, checked) => {
            setSelectedSessionIds((prev) =>
              checked
                ? Array.from(new Set([...prev, sessionId]))
                : prev.filter((id) => id !== sessionId),
            );
          }}
          onSelectSession={setCurrentSession}
          onRequestDeleteSession={sessionActions.requestDeleteSession}
          onRetrySessions={() => void refetchSessions()}
          onClearKeyword={() => {
            setKeyword("");
            setPage(1);
          }}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />

        <SessionDetailPane
          currentSession={currentSession}
          hasSessions={sessions.length > 0}
          activeTab={activeTab}
          onActiveTabChange={setActiveTab}
          deleting={sessionActions.deletingSessionId === currentSession?.id}
          onRequestDeleteSession={sessionActions.requestDeleteSession}
          messages={safeMessages}
          messagesLoading={messagesLoading}
          messagesFetching={messagesFetching}
          messagesError={messagesError}
          onRefetchMessages={() => void refetchMessages()}
          members={members}
          membersLoading={membersLoading}
          membersError={membersError}
          onRefetchMembers={() => void refetchMembers()}
          onOpenAddMember={memberActions.openAddMemberDialog}
          profileLoadingUserId={memberActions.profileLoadingUserId}
          onGenerateProfile={(member) => void memberActions.handleGenerateProfile(member)}
          onMuteClick={memberActions.handleMuteClick}
          onUnmuteClick={(member) => void memberActions.handleUnmuteClick(member)}
          onKickMember={memberActions.handleKickMember}
          agents={agents}
          agentNameById={agentNameById}
          analysisForm={analysis.analysisForm}
          setAnalysisForm={analysis.setAnalysisForm}
          analysisLoading={analysis.analysisLoading}
          analysisResult={analysis.analysisResult}
          analyses={safeAnalyses}
          analysesLoading={analysesLoading}
          analysesError={analysesError}
          selectedHistoryId={analysis.selectedHistoryId}
          onAnalyze={() => void analysis.handleAnalyze()}
          onRefetchAnalyses={() => void refetchAnalyses()}
          onSelectHistory={(item) => {
            analysis.setAnalysisResult(item.result_text);
            analysis.setSelectedHistoryId(item.id);
          }}
          onCopyResult={(text) => void handleCopyText(text)}
        />
      </section>

      <CompareAnalysisDialog
        open={analysis.compareVisible}
        onOpenChange={analysis.handleCompareOpenChange}
        selectedCount={selectedSessionIds.length}
        agents={agents}
        compareForm={analysis.compareForm}
        setCompareForm={analysis.setCompareForm}
        compareState={analysis.compareState}
        setCompareState={analysis.setCompareState}
        onStartCompare={analysis.handleStartCompare}
        onCopyText={(text) => void handleCopyText(text)}
      />

      <MuteMemberDialog
        muteState={memberActions.muteState}
        setMuteState={memberActions.setMuteState}
        onConfirmMute={memberActions.handleConfirmMute}
      />

      <AddMemberDialog
        open={memberActions.addMemberVisible}
        onOpenChange={memberActions.setAddMemberVisible}
        keyword={memberActions.userSearchKeyword}
        onKeywordChange={memberActions.setUserSearchKeyword}
        onClearSearch={memberActions.clearUserSearch}
        loading={memberActions.userSearchLoading}
        users={memberActions.searchedUsers}
        selectedUserId={memberActions.selectedUserId}
        onSelectUser={memberActions.setSelectedUserId}
        submitting={memberActions.addMemberLoading}
        onConfirmAdd={memberActions.handleAddMember}
      />

      <StudentLearningProfileDialog
        profileDialog={memberActions.profileDialog}
        onClose={memberActions.closeProfileDialog}
        onCopyText={(text) => void handleCopyText(text)}
      />

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
        title={confirmState?.title ?? "确认操作"}
        description={confirmState?.message ?? ""}
        confirmText={confirmState?.confirmText ?? "确认"}
        variant="destructive"
        onConfirm={async () => {
          await confirmState?.onOk();
          setConfirmState(null);
        }}
      />

      <ConfirmDialog
        open={sessionActions.batchDeleteOpen}
        onOpenChange={sessionActions.setBatchDeleteOpen}
        title="确认批量删除"
        description={`确认删除所选 ${selectedSessionIds.length} 个会话吗？将同时删除关联消息、成员与分析记录，且不可恢复。`}
        confirmText="删除"
        variant="destructive"
        loading={sessionActions.batchDeleting}
        onConfirm={async () => {
          await sessionActions.handleBatchDeleteSessions();
          sessionActions.setBatchDeleteOpen(false);
        }}
      />
    </div>
  );
};

export default GroupDiscussionAdminTab;
