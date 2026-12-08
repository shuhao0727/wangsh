/**
 * 小组讨论管理工作台 — 右侧会话详情检查画布（顶栏 + 三页签 + 空状态）
 */
import type React from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  Loader2,
  MessageSquare,
  MessagesSquare,
  RefreshCw,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  AIAgent,
  GroupDiscussionAdminAnalysis,
  GroupDiscussionMember,
  GroupDiscussionMessage,
} from "@services/agents";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AnalysisFormState, SessionRow, SessionTab } from "../constants";
import { SessionDetailHeader } from "./SessionDetailHeader";
import { MessageStreamPane } from "./MessageStreamPane";
import { MemberManagementPane } from "./MemberManagementPane";
import { SessionAnalysisPane } from "./SessionAnalysisPane";

interface SessionDetailPaneProps {
  currentSession: SessionRow | null;
  hasSessions: boolean;
  activeTab: SessionTab;
  onActiveTabChange: (tab: SessionTab) => void;
  deleting: boolean;
  onRequestDeleteSession: (session: SessionRow) => void;
  messages: GroupDiscussionMessage[];
  messagesLoading: boolean;
  messagesFetching: boolean;
  messagesError: boolean;
  onRefetchMessages: () => void;
  members: GroupDiscussionMember[];
  membersLoading: boolean;
  membersError: boolean;
  onRefetchMembers: () => void;
  onOpenAddMember: () => void;
  profileLoadingUserId: number | null;
  onGenerateProfile: (member: GroupDiscussionMember) => void;
  onMuteClick: (member: GroupDiscussionMember) => void;
  onUnmuteClick: (member: GroupDiscussionMember) => void;
  onKickMember: (member: GroupDiscussionMember) => void;
  agents: AIAgent[];
  agentNameById: Map<number, string>;
  analysisForm: AnalysisFormState;
  setAnalysisForm: Dispatch<SetStateAction<AnalysisFormState>>;
  analysisLoading: boolean;
  analysisResult: string;
  analyses: GroupDiscussionAdminAnalysis[];
  analysesLoading: boolean;
  analysesError: boolean;
  selectedHistoryId: number | null;
  onAnalyze: () => void;
  onRefetchAnalyses: () => void;
  onSelectHistory: (analysis: GroupDiscussionAdminAnalysis) => void;
  onCopyResult: (text: string) => void;
}

export const SessionDetailPane: React.FC<SessionDetailPaneProps> = ({
  currentSession,
  hasSessions,
  activeTab,
  onActiveTabChange,
  deleting,
  onRequestDeleteSession,
  messages,
  messagesLoading,
  messagesFetching,
  messagesError,
  onRefetchMessages,
  members,
  membersLoading,
  membersError,
  onRefetchMembers,
  onOpenAddMember,
  profileLoadingUserId,
  onGenerateProfile,
  onMuteClick,
  onUnmuteClick,
  onKickMember,
  agents,
  agentNameById,
  analysisForm,
  setAnalysisForm,
  analysisLoading,
  analysisResult,
  analyses,
  analysesLoading,
  analysesError,
  selectedHistoryId,
  onAnalyze,
  onRefetchAnalyses,
  onSelectHistory,
  onCopyResult,
}) => {
  return (
    <div
      aria-label="会话详情检查区"
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface"
    >
      {currentSession ? (
        <>
          <SessionDetailHeader
            session={currentSession}
            membersCount={members.length}
            membersLoading={membersLoading}
            deleting={deleting}
            onRequestDelete={onRequestDeleteSession}
          />

          <Tabs
            value={activeTab}
            onValueChange={(value) => onActiveTabChange(value as SessionTab)}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-5">
              <TabsList className="border-b-0">
                <TabsTrigger value="messages" className="gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>消息</span>
                  <span className="font-mono text-xs tabular-nums text-text-tertiary">
                    {messagesLoading ? currentSession.message_count : messages.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="members" className="gap-1.5">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>成员</span>
                  <span className="font-mono text-xs tabular-nums text-text-tertiary">
                    {membersLoading ? "—" : members.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="analysis" className="gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>智能分析</span>
                  {analyses.length > 0 ? (
                    <span className="font-mono text-xs tabular-nums text-text-tertiary">
                      {analyses.length}
                    </span>
                  ) : null}
                </TabsTrigger>
              </TabsList>

              <div className="flex items-center gap-2 py-1">
                {activeTab === "messages" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-text-secondary hover:text-primary"
                    disabled={messagesFetching}
                    onClick={onRefetchMessages}
                    aria-label="刷新消息列表"
                    title="刷新消息列表"
                  >
                    <RefreshCw
                      className={cn("h-3.5 w-3.5", messagesFetching && "animate-spin")}
                    />
                    刷新
                  </Button>
                ) : null}

                {activeTab === "members" ? (
                  <Button type="button" size="sm" onClick={onOpenAddMember}>
                    <UserPlus className="h-3.5 w-3.5" />
                    添加成员
                  </Button>
                ) : null}

                {activeTab === "analysis" ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={analysisLoading}
                    onClick={onAnalyze}
                  >
                    {analysisLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    开始分析
                  </Button>
                ) : null}
              </div>
            </div>

            <TabsContent
              value="messages"
              className="mt-0 min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
            >
              <MessageStreamPane
                sessionDate={currentSession.session_date}
                messages={messages}
                loading={messagesLoading}
                isError={messagesError}
                onRetry={onRefetchMessages}
              />
            </TabsContent>

            <TabsContent
              value="members"
              className="mt-0 min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
            >
              <MemberManagementPane
                members={members}
                loading={membersLoading}
                isError={membersError}
                profileLoadingUserId={profileLoadingUserId}
                onRetry={onRefetchMembers}
                onOpenAddMember={onOpenAddMember}
                onGenerateProfile={onGenerateProfile}
                onMuteClick={onMuteClick}
                onUnmuteClick={onUnmuteClick}
                onKickMember={onKickMember}
              />
            </TabsContent>

            <TabsContent
              value="analysis"
              className="mt-0 min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
            >
              <SessionAnalysisPane
                agents={agents}
                agentNameById={agentNameById}
                analysisForm={analysisForm}
                setAnalysisForm={setAnalysisForm}
                analysisLoading={analysisLoading}
                analysisResult={analysisResult}
                analyses={analyses}
                analysesLoading={analysesLoading}
                analysesError={analysesError}
                selectedHistoryId={selectedHistoryId}
                onRetryAnalyses={onRefetchAnalyses}
                onSelectHistory={onSelectHistory}
                onCopyResult={onCopyResult}
              />
            </TabsContent>
          </Tabs>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
          <span
            className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-[var(--ws-radius-md)] bg-primary-soft text-primary"
            aria-hidden="true"
          >
            <MessagesSquare className="h-5 w-5" />
          </span>
          <p className="m-0 text-sm font-medium text-text-base">
            {hasSessions ? "选择一个讨论会话" : "暂无可检视的讨论会话"}
          </p>
          <p className="m-0 mt-1.5 max-w-sm text-sm text-text-tertiary">
            {hasSessions
              ? "点击左侧任意小组会话，在此查看实时讨论消息、管理成员或发起智能分析。"
              : "调整上方日期范围或清空搜索关键词后点击「查询」加载历史小组讨论。"}
          </p>
        </div>
      )}
    </div>
  );
};
