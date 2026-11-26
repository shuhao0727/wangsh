import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useAdminSSE } from "@hooks/useAdminSSE";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { stripMarkdownPreview } from "@/utils/stripMarkdownPreview";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  GitCompareArrows,
  Layers,
  Loader2,
  MessageSquare,
  MessagesSquare,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import dayjs from "dayjs";
import { groupDiscussionApi } from "@services/agents";
import { userApi } from "@services/users";
import type { User } from "@services/users";
import type { GroupDiscussionMember } from "@services/znt/api/group-discussion-api";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import EmptyState from "@components/Common/EmptyState";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import {
  useAllAgents,
  useDiscussionPublicConfig,
  useGroupDiscussionSessions,
  useGroupDiscussionMessages,
  useGroupDiscussionMembers,
  useGroupDiscussionAnalyses,
} from "@hooks/queries/useAgentDataQuery";
import { queryKeys } from "@hooks/queries/queryKeys";
import DiscussionToolbar from "./DiscussionToolbar";

type SessionRow = {
  id: number;
  session_date: string;
  class_name: string;
  group_no: string;
  group_name?: string | null;
  message_count: number;
  created_at: string;
  last_message_at?: string | null;
};

type SessionTab = "messages" | "members" | "analysis";

type AnalysisFormState = {
  agentId: string;
  analysisType: string;
  prompt: string;
};

type CompareFormState = {
  agentId: string;
  bucketSeconds: number;
  analysisType: string;
  prompt: string;
};

const AVATAR_TONES = [
  "bg-primary-soft text-primary",
  "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]",
  "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]",
  "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]",
  "bg-warning-soft text-warning",
] as const;

const getAvatarTone = (seed: number) =>
  AVATAR_TONES[Math.abs(seed) % AVATAR_TONES.length];

const getInitial = (name?: string | null, fallback = "学") => {
  const trimmed = name?.trim();
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : fallback;
};

const ANALYSIS_TYPE_META: Record<
  string,
  { label: string; variant: "indigo" | "violet" | "info" | "primary" }
> = {
  learning_topics: { label: "学习主题", variant: "indigo" },
  question_chain: { label: "问题链条", variant: "violet" },
  timeline: { label: "时间线（3分钟桶）", variant: "info" },
  learning_compare: { label: "横向对比", variant: "indigo" },
  cross_system: { label: "跨系统关联", variant: "violet" },
};

const SINGLE_ANALYSIS_TEMPLATES = [
  {
    label: "学习主题模板",
    prompt: "请提炼本次讨论的学习主题（按重要性排序），每个主题给出要点与代表性问题。",
  },
  {
    label: "问题链条模板",
    prompt: "请梳理本次讨论的问题链条：最初问题→追问→分歧→验证→结论，按步骤列出。",
  },
  {
    label: "时间线模板",
    prompt: "请按时间线总结本次讨论：按3分钟为桶概括每段主要内容、关键问题与结论变化。",
  },
  {
    label: "行动模板",
    prompt: "请给出下一步行动清单：按优先级列出3-8条学习建议/任务拆解。",
  },
] as const;

const COMPARE_ANALYSIS_TEMPLATES = [
  {
    label: "横向对比",
    prompt: "请按时间桶汇总各组讨论的学习主题，横向对比共性与差异，梳理代表性问题链条，给出教学建议。",
  },
  {
    label: "跨系统关联",
    prompt: "请对比小组讨论热点话题与AI智能体提问热门问题，分析话题关联性、学生学习路径、共性知识盲点和AI依赖度，给出教学调整建议。",
  },
  {
    label: "知识盲点诊断",
    prompt: "请重点分析各组讨论中暴露的知识薄弱点和认知误区，按严重程度排序，给出针对性的教学补救方案。",
  },
  {
    label: "讨论质量评估",
    prompt: "请评估各组的讨论质量（深度、参与度、问题解决率），排名并说明理由，推荐2-3个值得全班分享的优秀讨论片段。",
  },
] as const;

const MUTE_DURATION_OPTIONS = [
  { label: "10 分钟", desc: "短时冷静提醒", value: "10m" as const },
  { label: "1 小时", desc: "覆盖本节课堂", value: "1h" as const },
  { label: "24 小时", desc: "当日暂停发言", value: "24h" as const },
  { label: "自定义时长", desc: "按分钟精确设置", value: "custom" as const },
];

const createAnalysisFormState = (agentId: number | null): AnalysisFormState => ({
  agentId: agentId ? String(agentId) : "",
  analysisType: "learning_topics",
  prompt: "",
});

const createCompareFormState = (
  agentId: number | null,
  analysisType: "learning_compare" | "cross_system",
): CompareFormState => ({
  agentId: agentId ? String(agentId) : "",
  bucketSeconds: 180,
  analysisType,
  prompt: "",
});

const GroupDiscussionAdminTab: React.FC = () => {
  const queryClient = useQueryClient();
  const [deletingSessionId, setDeletingSessionId] = useState<number | null>(null);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    confirmText: string;
    message: string;
    onOk: () => void | Promise<void>;
  } | null>(null);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [frontendVisibleLoading, setFrontendVisibleLoading] = useState(false);

  const today = useMemo(() => dayjs().format("YYYY-MM-DD"), []);
  const [dateRange, setDateRange] = useState<[string, string]>([today, today]);
  const [keyword, setKeyword] = useState<string>("");
  const [selectedSessionIds, setSelectedSessionIds] = useState<number[]>([]);
  const [exportLoading, setExportLoading] = useState(false);

  const [currentSession, setCurrentSession] = useState<SessionRow | null>(null);
  const [activeTab, setActiveTab] = useState<SessionTab>("messages");

  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null);
  const [analysisForm, setAnalysisForm] = useState<AnalysisFormState>(() =>
    createAnalysisFormState(null),
  );
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<string>("");
  const [selectedHistoryId, setSelectedHistoryId] = useState<number | null>(null);

  // ---- TanStack Query 数据查询 ----

  // 会话列表
  const {
    data: sessionsData,
    isLoading,
    isFetching: sessionsFetching,
    isError: sessionsError,
    refetch: refetchSessions,
  } = useGroupDiscussionSessions({
    startDate: dateRange[0] || undefined,
    endDate: dateRange[1] || undefined,
    keyword: keyword.trim() || undefined,
    page,
    size: pageSize,
  });
  const sessions = useMemo(() => sessionsData?.items ?? [], [sessionsData?.items]);
  const total = sessionsData?.total ?? 0;

  // 公共配置
  const { data: publicConfig } = useDiscussionPublicConfig();
  const frontendVisible = Boolean(publicConfig?.enabled);

  // 全部智能体（下拉选择用）
  const { data: agentsData } = useAllAgents();
  const agents = useMemo(() => agentsData?.items ?? [], [agentsData?.items]);

  // 会话消息（右侧详情）
  const {
    data: messages,
    isLoading: messagesLoading,
    isFetching: messagesFetching,
    isError: messagesError,
    refetch: refetchMessages,
  } = useGroupDiscussionMessages(currentSession?.id, Boolean(currentSession?.id));
  const safeMessages = messages ?? [];

  // 会话成员（右侧详情）
  const {
    data: membersData,
    isLoading: membersLoading,
    isError: membersError,
    refetch: refetchMembers,
  } = useGroupDiscussionMembers(currentSession?.id, Boolean(currentSession?.id));
  const members = membersData?.items ?? [];

  // 分析历史（右侧分析页签）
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

  // 同步当前选中会话：实时刷新保留当前会话并更新计数；筛选变更后自动对齐到列表首项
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

  // 切换不同会话时清空上一会话的分析预览
  const activeSessionId = currentSession?.id ?? null;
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
  }, [activeTab, analysesLoading, analysisLoading, analysisResult, selectedHistoryId, safeAnalyses]);

  const handleSelectAgent = useCallback((agentId: number | null) => {
    setSelectedAgentId(agentId);
    setAnalysisForm((prev) => ({
      ...prev,
      agentId: agentId ? String(agentId) : "",
    }));
  }, []);

  const handleSelectSession = useCallback(
    (session: SessionRow, tab?: SessionTab) => {
      setCurrentSession(session);
      if (tab) {
        setActiveTab(tab);
      }
    },
    [],
  );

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
          setAnalysisResult("");
          setSelectedHistoryId(null);
        }
        showMessage.success("删除成功");
        void queryClient.invalidateQueries({
          queryKey: [...queryKeys.discussion.all, "sessions"],
        });
      } finally {
        setDeletingSessionId(null);
      }
    },
    [currentSession?.id, queryClient, sessions],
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
        setAnalysisResult("");
        setSelectedHistoryId(null);
      }
      setSelectedSessionIds([]);
      showMessage.success(`已删除 ${res.data} 个会话`);
      void queryClient.invalidateQueries({
        queryKey: [...queryKeys.discussion.all, "sessions"],
      });
    } finally {
      setBatchDeleting(false);
    }
  }, [currentSession?.id, queryClient, selectedSessionIds]);

  // SSE 实时更新（静默后台刷新，保持已渲染列表可点击与滚动位置不变）
  useAdminSSE("discussion_changed", () => {
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.discussion.all, "sessions"],
    });
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.discussion.all, "messages"],
    });
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.discussion.all, "members"],
    });
  });

  const handleAnalyze = async () => {
    if (!currentSession) return;
    if (!analysisForm.agentId) {
      showMessage.warning("请选择智能体");
      return;
    }
    try {
      setAnalysisLoading(true);
      const res = await groupDiscussionApi.adminAnalyze({
        sessionId: currentSession.id,
        agentId: Number(analysisForm.agentId),
        analysisType: analysisForm.analysisType || "learning_topics",
        prompt: analysisForm.prompt || undefined,
      });
      if (!res.success) {
        showMessage.error(res.message || "分析失败");
        return;
      }
      setAnalysisResult(res.data.result_text || "");
      setSelectedHistoryId(res.data.analysis_id || null);
      showMessage.success("分析完成");
      void queryClient.invalidateQueries({
        queryKey: queryKeys.discussion.analyses(currentSession.id),
      });
    } finally {
      setAnalysisLoading(false);
    }
  };

  const handleCompareAnalyze = async () => {
    if (selectedSessionIds.length < 2) {
      showMessage.warning("请至少选择2个会话");
      return;
    }
    if (!compareForm.agentId) {
      showMessage.warning("请选择智能体");
      return;
    }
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
      setCompareState((s) => ({ ...s, loading: false }));
    }
  };

  const handleStartCompare = async () => {
    if (compareForm.analysisType === "cross_system") {
      if (!compareForm.agentId) {
        showMessage.warning("请选择智能体");
        return;
      }
      setCompareState((s) => ({ ...s, loading: true, result: "" }));
      try {
        const res = await groupDiscussionApi.adminCrossSystemAnalyze({
          sessionIds: selectedSessionIds,
          agentId: Number(compareForm.agentId),
        });
        if (!res.success) {
          showMessage.error(res.message || "跨系统分析失败");
          return;
        }
        setCompareState((s) => ({ ...s, result: res.data.result_text || "" }));
        showMessage.success("跨系统分析完成");
      } catch {
        showMessage.error("跨系统分析失败");
      } finally {
        setCompareState((s) => ({ ...s, loading: false }));
      }
      return;
    }

    await handleCompareAnalyze();
  };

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

  const handleAddMember = async () => {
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
  };

  const handleKickMember = useCallback(
    (member: GroupDiscussionMember) => {
      if (!currentSession) return;
      const targetName = member.full_name || member.username || `ID #${member.user_id}`;
      setConfirmState({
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
    [currentSession, queryClient],
  );

  const handleGenerateProfile = useCallback(
    async (member: GroupDiscussionMember) => {
      if (!selectedAgentId) {
        showMessage.warning("请先在上方选择分析智能体");
        return;
      }
      if (!currentSession) return;

      setProfileLoadingUserId(member.user_id);
      showMessage.loading({ content: "正在生成学习画像...", key: "profile", duration: 0 });
      try {
        const res = await groupDiscussionApi.adminStudentProfile({
          sessionId: currentSession.id,
          userId: member.user_id,
          agentId: selectedAgentId,
        });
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
        showMessage.destroy("profile");
        setProfileLoadingUserId(null);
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

  const handleConfirmMute = async () => {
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
  };

  const handleCopyText = useCallback(async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showMessage.success("已复制");
    } catch {
      showMessage.error("复制失败");
    }
  }, []);

  const requestDeleteSession = useCallback(
    (session: SessionRow) => {
      setConfirmState({
        title: "确认删除会话",
        confirmText: "删除",
        message: `确认删除「${session.class_name} · ${session.group_no}组」吗？将同时删除消息、成员和分析记录，且不可恢复。`,
        onOk: () => handleDeleteSession(session),
      });
    },
    [handleDeleteSession],
  );

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const allChecked =
    sessions.length > 0 &&
    sessions.every((session) => selectedSessionIds.includes(session.id));
  const someChecked =
    !allChecked && sessions.some((session) => selectedSessionIds.includes(session.id));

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
                  "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold select-none",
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
                onClick={() => void handleGenerateProfile(member)}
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
                  onClick={() => void handleUnmuteClick(member)}
                >
                  解除禁言
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-text-secondary hover:bg-warning-soft hover:text-warning"
                  onClick={() => handleMuteClick(member)}
                >
                  禁言
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-text-secondary hover:bg-error-soft hover:text-destructive"
                onClick={() => handleKickMember(member)}
              >
                移除
              </Button>
            </div>
          );
        },
      },
    ],
    [
      handleGenerateProfile,
      handleKickMember,
      handleMuteClick,
      handleUnmuteClick,
      profileLoadingUserId,
    ],
  );

  const membersTable = useReactTable({
    data: membersLoading ? [] : members,
    columns: memberColumns,
    getCoreRowModel: getCoreRowModel(),
  });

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

      const blob = res.data;
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      const now = dayjs().format("YYYYMMDD_HHmmss");
      a.download = `小组讨论会话_${now}.xlsx`;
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

  const openAddMemberDialog = () => {
    setSearchedUsers([]);
    setSelectedUserId(null);
    setUserSearchKeyword("");
    setAddMemberVisible(true);
  };

  return (
    <div
      className="flex h-full min-h-0 flex-1 flex-col"
      aria-label="小组讨论工作区"
    >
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
        exportLoading={exportLoading}
        onExport={handleExportExcel}
        frontendVisible={frontendVisible}
        onFrontendVisibleChange={async (enabled) => {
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
        }}
        frontendVisibleLoading={frontendVisibleLoading}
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

      {selectedSessionIds.length > 0 ? (
        <div
          role="region"
          aria-label="已选会话操作"
          className="mb-3 flex flex-none flex-wrap items-center justify-between gap-2.5 rounded-[var(--ws-radius-sm)] bg-primary-soft px-3.5 py-2 text-sm"
        >
          <div className="flex items-center gap-2 text-text-base">
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 font-mono text-xs font-semibold tabular-nums text-primary-foreground">
              {selectedSessionIds.length}
            </span>
            <span className="font-medium">
              已选{" "}
              <span className="font-mono tabular-nums">{selectedSessionIds.length}</span>{" "}
              个会话
            </span>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="toolbar"
            aria-label="已选会话批量操作"
          >
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-[var(--ws-control-height-sm)] shrink-0 bg-surface"
              disabled={selectedSessionIds.length < 2}
              title={
                selectedSessionIds.length < 2
                  ? "请至少选择 2 个会话以进行横向对比"
                  : "对已选会话进行横向对比分析"
              }
              onClick={() => {
                setCompareState((s) => ({ ...s, result: "", lastAnalysisId: null }));
                setCompareForm(createCompareFormState(selectedAgentId, "learning_compare"));
                setCompareVisible(true);
              }}
            >
              <GitCompareArrows className="h-3.5 w-3.5 text-[var(--ws-color-indigo)]" />
              <span>
                横向对比（
                <span className="font-mono tabular-nums">{selectedSessionIds.length}</span>）
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-[var(--ws-control-height-sm)] shrink-0 bg-surface"
              onClick={() => {
                setCompareState((s) => ({ ...s, result: "", lastAnalysisId: null }));
                setCompareForm(createCompareFormState(selectedAgentId, "cross_system"));
                setCompareVisible(true);
              }}
            >
              <Layers className="h-3.5 w-3.5 text-[var(--ws-color-violet)]" />
              <span>
                跨系统（
                <span className="font-mono tabular-nums">{selectedSessionIds.length}</span>）
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-[var(--ws-control-height-sm)] shrink-0 border-transparent bg-error-soft text-destructive hover:bg-destructive hover:text-destructive-foreground"
              disabled={batchDeleting}
              onClick={() => setBatchDeleteOpen(true)}
            >
              {batchDeleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>
                批量删除（
                <span className="font-mono tabular-nums">{selectedSessionIds.length}</span>）
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-[var(--ws-control-height-sm)] shrink-0 text-text-secondary hover:bg-surface hover:text-text-base"
              onClick={() => setSelectedSessionIds([])}
            >
              清空选择
            </Button>
          </div>
        </div>
      ) : null}

      {/* C1 · 玉露清岚一体化分栏工作区：无外框边到边发丝线分栏，左侧柔玉会话轨 + 右侧纯白详情画布 */}
      <section
        aria-label="小组讨论会话与详情分栏"
        className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-[var(--ws-color-border-secondary)] bg-surface lg:flex-row"
      >
        {/* 左侧：会话列表轨 */}
        <aside
          aria-label="讨论会话列表"
          className="flex max-h-[42vh] min-h-0 w-full flex-none flex-col border-b border-[var(--ws-color-border-secondary)] bg-[image:var(--ws-chat-side-bg)] lg:max-h-none lg:w-[23rem] lg:border-b-0 lg:border-r xl:w-[25rem] 2xl:w-[27rem]"
        >
          {/* 左侧轨顶栏 */}
          <div className="flex h-12 flex-none items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Checkbox
                checked={allChecked ? true : someChecked ? "indeterminate" : false}
                disabled={isLoading || sessions.length === 0}
                onCheckedChange={(checked) => {
                  if (checked === true) {
                    setSelectedSessionIds((prev) =>
                      Array.from(new Set([...prev, ...sessions.map((s) => s.id)])),
                    );
                    return;
                  }
                  setSelectedSessionIds((prev) =>
                    prev.filter((id) => !sessions.some((s) => s.id === id)),
                  );
                }}
                aria-label="选择当前页全部会话"
              />
              <span className="truncate text-sm font-semibold text-text-base">
                讨论会话
              </span>
              <span className="font-mono text-xs tabular-nums text-text-tertiary">
                {total}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {sessionsFetching && !isLoading ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-primary"
                  aria-label="正在刷新会话列表"
                />
              ) : null}
              {total > 0 ? (
                <span className="font-mono text-xs tabular-nums text-text-tertiary">
                  {page}/{totalPages}
                </span>
              ) : null}
            </div>
          </div>

          {/* 左侧会话滚动列表 */}
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {isLoading ? (
              <div className="space-y-2 px-1 py-1" role="status" aria-label="加载会话列表中">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 border-b border-[var(--ws-color-border-secondary)] px-2.5 py-2.5 last:border-b-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-4 w-10" />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-3.5 w-16" />
                    </div>
                  </div>
                ))}
              </div>
            ) : sessionsError ? (
              <div className="flex h-full items-center justify-center p-4">
                <EmptyState
                  variant="error"
                  description="加载讨论会话失败，请稍后重试"
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void refetchSessions()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      重试
                    </Button>
                  }
                />
              </div>
            ) : sessions.length === 0 ? (
              <div className="flex h-full items-center justify-center p-4">
                {keyword.trim() ? (
                  <EmptyState
                    variant="no-results"
                    description="未找到匹配的讨论会话"
                    action={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setKeyword("");
                          setPage(1);
                        }}
                      >
                        清空关键词
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState description="当前日期范围暂无小组讨论会话" />
                )}
              </div>
            ) : (
              <div role="list" aria-label="讨论会话清单" className="space-y-0.5">
                {sessions.map((session) => {
                  const isActive = currentSession?.id === session.id;
                  const isChecked = selectedSessionIds.includes(session.id);
                  const lastMsgDisplay = session.last_message_at
                    ? dayjs(session.last_message_at).format("MM-DD HH:mm")
                    : "暂无发言";

                  return (
                    <div
                      key={session.id}
                      role="listitem"
                      className={cn(
                        "group relative flex items-start gap-2 rounded-[var(--ws-radius-sm)] px-2.5 py-2.5 transition-colors",
                        isActive
                          ? "bg-surface shadow-[shadow:var(--ws-nav-active-shadow)] before:absolute before:inset-y-2 before:left-0.5 before:w-[0.1875rem] before:rounded-full before:bg-primary"
                          : "border-b border-[var(--ws-color-border-secondary)] bg-transparent last:border-b-0 hover:border-b-transparent hover:bg-[var(--ws-color-hover-bg)]",
                      )}
                    >
                      <div className="pt-0.5 pl-1">
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={(checked) => {
                            setSelectedSessionIds((prev) => {
                              if (checked === true) {
                                return Array.from(new Set([...prev, session.id]));
                              }
                              return prev.filter((id) => id !== session.id);
                            });
                          }}
                          aria-label={`选择会话 ${session.class_name} ${session.group_no}组`}
                        />
                      </div>

                      <button
                        type="button"
                        aria-current={isActive ? "true" : undefined}
                        onClick={() => handleSelectSession(session)}
                        className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                "truncate text-sm leading-snug",
                                isActive
                                  ? "font-semibold text-primary"
                                  : "font-medium text-text-base group-hover:text-primary",
                              )}
                              title={session.class_name}
                            >
                              {session.class_name}
                            </span>
                            <Badge
                              variant="indigo"
                              className="shrink-0 px-1.5 py-0 font-mono text-xs font-medium tabular-nums"
                            >
                              {session.group_no}组
                            </Badge>
                          </div>

                          <span
                            className={cn(
                              "inline-flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums",
                              session.message_count > 0
                                ? "font-semibold text-primary"
                                : "text-text-tertiary",
                            )}
                            title={`共 ${session.message_count} 条消息`}
                          >
                            <MessageSquare className="h-3 w-3 opacity-80" aria-hidden="true" />
                            {session.message_count}
                          </span>
                        </div>

                        {session.group_name ? (
                          <div
                            className="mt-0.5 truncate text-xs text-text-secondary"
                            title={session.group_name}
                          >
                            {session.group_name}
                          </div>
                        ) : null}

                        <div className="mt-1 flex items-center justify-between gap-2 font-mono text-xs tabular-nums text-text-tertiary">
                          <span className="truncate">
                            {session.session_date} · #{session.id}
                          </span>
                          <span className="shrink-0">{lastMsgDisplay}</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-label={`删除会话 ${session.class_name} ${session.group_no}组`}
                        title="删除该会话"
                        disabled={deletingSessionId === session.id}
                        onClick={() => requestDeleteSession(session)}
                        className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-text-tertiary opacity-0 transition-all hover:bg-error-soft hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100 group-focus-within:opacity-100 disabled:pointer-events-none"
                      >
                        {deletingSessionId === session.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 左侧底部吸底分页条 */}
          {total > 0 ? (
            <div className="mt-auto flex flex-none items-center justify-between gap-2 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-footer-bg)] px-3 py-2">
              <Select
                value={String(pageSize)}
                onValueChange={(value) => {
                  const nextSize = Number(value);
                  if (Number.isFinite(nextSize) && nextSize > 0) {
                    setPageSize(nextSize);
                    setPage(1);
                  }
                }}
              >
                <SelectTrigger
                  aria-label="每页会话条数"
                  className="h-[var(--ws-control-height-sm)] w-[5.75rem] border-[var(--ws-color-border)] bg-surface text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start">
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <SelectItem key={size} value={String(size)} className="text-xs">
                      {size} / 页
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] px-0 text-text-secondary hover:text-primary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="上一页"
                  title="上一页"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="inline-flex h-[var(--ws-control-height-sm)] min-w-[3.5rem] items-center justify-center rounded-sm bg-[var(--ws-color-surface-2)] px-2 font-mono text-xs font-medium tabular-nums text-text-base">
                  {page} / {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] px-0 text-text-secondary hover:text-primary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="下一页"
                  title="下一页"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : null}
        </aside>

        {/* 右侧：纯白消息 / 成员 / 分析检视画布 */}
        <div
          aria-label="会话详情检查区"
          className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface"
        >
          {currentSession ? (
            <>
              {/* 会话主信息顶栏 */}
              <header className="flex flex-none flex-wrap items-start justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="m-0 truncate text-lg font-semibold tracking-tight text-text-base">
                      {currentSession.class_name}
                    </h2>
                    <Badge
                      variant="indigo"
                      className="font-mono text-xs font-medium tabular-nums"
                    >
                      {currentSession.group_no}组
                    </Badge>
                    {currentSession.group_name ? (
                      <span className="truncate text-sm font-medium text-text-secondary">
                        {currentSession.group_name}
                      </span>
                    ) : null}
                  </div>

                  <dl className="m-0 mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-tertiary">
                    <div className="inline-flex items-center gap-1">
                      <dt className="sr-only">会话编号</dt>
                      <dd className="m-0 font-mono tabular-nums">
                        ID #{currentSession.id}
                      </dd>
                    </div>
                    <div className="inline-flex items-center gap-1">
                      <dt className="sr-only">日期</dt>
                      <dd className="m-0 font-mono tabular-nums">
                        {currentSession.session_date}
                      </dd>
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          currentSession.message_count > 0
                            ? "bg-primary"
                            : "bg-[var(--ws-color-text-tertiary)] opacity-40",
                        )}
                        aria-hidden="true"
                      />
                      <dt>消息</dt>
                      <dd className="m-0 font-mono font-semibold tabular-nums text-text-secondary">
                        {currentSession.message_count}
                      </dd>
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-indigo)]"
                        aria-hidden="true"
                      />
                      <dt>成员</dt>
                      <dd className="m-0 font-mono font-semibold tabular-nums text-text-secondary">
                        {membersLoading ? "—" : members.length}
                      </dd>
                    </div>
                    {currentSession.last_message_at ? (
                      <div className="inline-flex items-center gap-1">
                        <dt>最后发言</dt>
                        <dd className="m-0 font-mono tabular-nums text-text-secondary">
                          {dayjs(currentSession.last_message_at).format("YYYY-MM-DD HH:mm:ss")}
                        </dd>
                      </div>
                    ) : null}
                    <div className="inline-flex items-center gap-1">
                      <dt>创建于</dt>
                      <dd className="m-0 font-mono tabular-nums">
                        {dayjs(currentSession.created_at).format("MM-DD HH:mm")}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-text-secondary hover:bg-error-soft hover:text-destructive"
                    disabled={deletingSessionId === currentSession.id}
                    onClick={() => requestDeleteSession(currentSession)}
                    aria-label="删除当前会话"
                    title="删除当前会话"
                  >
                    {deletingSessionId === currentSession.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    删除会话
                  </Button>
                </div>
              </header>

              {/* 三页签工作流：消息 / 成员 / 智能分析 */}
              <Tabs
                value={activeTab}
                onValueChange={(value) => setActiveTab(value as SessionTab)}
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-5">
                  <TabsList className="border-b-0">
                    <TabsTrigger value="messages" className="gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>消息</span>
                      <span className="font-mono text-xs tabular-nums text-text-tertiary">
                        {messagesLoading ? currentSession.message_count : safeMessages.length}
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
                      {safeAnalyses.length > 0 ? (
                        <span className="font-mono text-xs tabular-nums text-text-tertiary">
                          {safeAnalyses.length}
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
                        onClick={() => void refetchMessages()}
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
                      <Button
                        type="button"
                        size="sm"
                        onClick={openAddMemberDialog}
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        添加成员
                      </Button>
                    ) : null}

                    {activeTab === "analysis" ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={analysisLoading}
                        onClick={handleAnalyze}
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

                {/* 页签 1：消息检视流 */}
                <TabsContent
                  value="messages"
                  className="mt-0 min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                >
                  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                    {messagesLoading ? (
                      <div className="space-y-4" role="status" aria-label="加载讨论消息中">
                        {Array.from({ length: 4 }).map((_, idx) => (
                          <div key={idx} className="flex items-start gap-3">
                            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
                            <div className="flex-1 space-y-2">
                              <Skeleton className="h-3.5 w-36" />
                              <Skeleton className="h-14 w-full max-w-xl rounded-[var(--ws-radius-sm)]" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : messagesError ? (
                      <div className="flex h-full items-center justify-center py-10">
                        <EmptyState
                          variant="error"
                          description="加载讨论消息失败"
                          action={
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void refetchMessages()}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              重试
                            </Button>
                          }
                        />
                      </div>
                    ) : safeMessages.length === 0 ? (
                      <div className="flex h-full items-center justify-center py-10">
                        <EmptyState description="该讨论会话暂无发言记录" />
                      </div>
                    ) : (
                      <ol className="m-0 list-none space-y-4 p-0">
                        {safeMessages.map((message, index) => {
                          const msgDate = dayjs(message.created_at);
                          const timeText =
                            msgDate.format("YYYY-MM-DD") === currentSession.session_date
                              ? msgDate.format("HH:mm:ss")
                              : msgDate.format("MM-DD HH:mm:ss");

                          return (
                            <li key={message.id} className="flex items-start gap-3">
                              <span
                                className={cn(
                                  "mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold select-none",
                                  getAvatarTone(message.user_id),
                                )}
                                aria-hidden="true"
                              >
                                {getInitial(message.user_display_name)}
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="mb-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                  <span className="text-sm font-semibold text-text-base">
                                    {message.user_display_name}
                                  </span>
                                  <span className="font-mono text-xs tabular-nums text-text-tertiary">
                                    #{index + 1}
                                  </span>
                                  <time
                                    dateTime={message.created_at}
                                    className="font-mono text-xs tabular-nums text-text-tertiary"
                                  >
                                    {timeText}
                                  </time>
                                </div>

                                <div className="w-fit max-w-[46rem] whitespace-pre-wrap break-words rounded-[var(--ws-radius-sm)] bg-surface-2 px-3.5 py-2.5 text-base leading-relaxed text-text-base">
                                  {message.content}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                </TabsContent>

                {/* 页签 2：成员管理 */}
                <TabsContent
                  value="members"
                  className="mt-0 min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                >
                  <div className="ws-table-card flex min-h-0 flex-1 flex-col overflow-hidden">
                    <div className="min-h-0 flex-1 overflow-auto">
                      {membersError ? (
                        <div className="flex h-full items-center justify-center py-10">
                          <EmptyState
                            variant="error"
                            description="加载成员列表失败"
                            action={
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void refetchMembers()}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                重试
                              </Button>
                            }
                          />
                        </div>
                      ) : (
                        <DataTable
                          table={membersTable}
                          loading={membersLoading}
                          loadingRows={5}
                          className="!rounded-none !border-0"
                          tableClassName="min-w-[46rem]"
                          emptyState={
                            <div className="py-8">
                              <EmptyState
                                description="该小组暂无成员"
                                action={
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={openAddMemberDialog}
                                  >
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
                </TabsContent>

                {/* 页签 3：单会话智能分析 */}
                <TabsContent
                  value="analysis"
                  className="mt-0 min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                >
                  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                    <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                      {/* 分析参数配置区 */}
                      <section aria-label="分析参数配置" className="pb-5">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="gd-analysis-agent"
                              className="block text-xs font-medium text-text-secondary"
                            >
                              使用智能体
                            </label>
                            <Select
                              value={analysisForm.agentId || "__none__"}
                              onValueChange={(value) =>
                                setAnalysisForm((prev) => ({
                                  ...prev,
                                  agentId: value === "__none__" ? "" : value,
                                }))
                              }
                            >
                              <SelectTrigger
                                id="gd-analysis-agent"
                                className="h-[var(--ws-control-height)] text-sm"
                              >
                                <SelectValue placeholder="请选择智能体" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__" className="text-sm">
                                  请选择智能体
                                </SelectItem>
                                {(agents || []).map((agent) => (
                                  <SelectItem
                                    key={agent.id}
                                    value={String(agent.id)}
                                    className="text-sm"
                                  >
                                    {`${agent.agent_name || agent.name}（${agent.agent_type}）`}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="gd-analysis-type"
                              className="block text-xs font-medium text-text-secondary"
                            >
                              分析类型
                            </label>
                            <Select
                              value={analysisForm.analysisType}
                              onValueChange={(value) =>
                                setAnalysisForm((prev) => ({
                                  ...prev,
                                  analysisType: value,
                                }))
                              }
                            >
                              <SelectTrigger
                                id="gd-analysis-type"
                                className="h-[var(--ws-control-height)] text-sm"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="learning_topics" className="text-sm">
                                  学习主题
                                </SelectItem>
                                <SelectItem value="question_chain" className="text-sm">
                                  问题链条
                                </SelectItem>
                                <SelectItem value="timeline" className="text-sm">
                                  时间线（3分钟桶）
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-xs text-text-tertiary">快捷模板</span>
                          {SINGLE_ANALYSIS_TEMPLATES.map((tpl) => (
                            <Button
                              key={tpl.label}
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setAnalysisForm((prev) => ({
                                  ...prev,
                                  prompt: tpl.prompt,
                                }))
                              }
                            >
                              {tpl.label}
                            </Button>
                          ))}
                          {analysisForm.prompt ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-text-tertiary hover:text-text-base"
                              onClick={() =>
                                setAnalysisForm((prev) => ({ ...prev, prompt: "" }))
                              }
                            >
                              清空
                            </Button>
                          ) : null}
                        </div>

                        <div className="mt-3 space-y-1.5">
                          <label
                            htmlFor="gd-analysis-prompt"
                            className="block text-xs font-medium text-text-secondary"
                          >
                            自定义 Prompt（可选）
                          </label>
                          <Textarea
                            id="gd-analysis-prompt"
                            rows={2}
                            placeholder="留空则使用默认模板"
                            value={analysisForm.prompt}
                            onChange={(e) =>
                              setAnalysisForm((prev) => ({
                                ...prev,
                                prompt: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </section>

                      {/* 分析结果展示区 */}
                      <section aria-label="分析结果" className="py-5">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <h3 className="m-0 text-sm font-semibold text-text-base">
                            分析结果
                          </h3>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!analysisResult}
                            onClick={() => void handleCopyText(analysisResult)}
                          >
                            <Copy className="h-3.5 w-3.5" />
                            复制
                          </Button>
                        </div>

                        {analysisLoading ? (
                          <div className="flex items-center gap-2.5 rounded-[var(--ws-radius-sm)] bg-primary-soft px-4 py-3 text-sm text-primary">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>正在调用智能体生成分析结果，请稍候...</span>
                          </div>
                        ) : analysisResult ? (
                          <div className="prose prose-sm max-w-none overflow-x-auto rounded-[var(--ws-radius-sm)] bg-surface-2 px-4 py-3.5 text-text-base">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {analysisResult}
                            </ReactMarkdown>
                          </div>
                        ) : (
                          <p className="m-0 text-sm text-text-tertiary">
                            暂无分析结果，配置参数后点击右上角「开始分析」或从下方历史记录查看。
                          </p>
                        )}
                      </section>

                      {/* 历史分析记录 */}
                      <section aria-label="历史分析记录" className="pt-5">
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <h3 className="m-0 text-sm font-semibold text-text-base">
                              历史分析
                            </h3>
                            <span className="font-mono text-xs tabular-nums text-text-tertiary">
                              {safeAnalyses.length} 条
                            </span>
                          </div>
                        </div>

                        {analysesLoading ? (
                          <div className="space-y-2" role="status" aria-label="加载历史分析中">
                            <Skeleton className="h-12 w-full" />
                            <Skeleton className="h-12 w-full" />
                          </div>
                        ) : analysesError ? (
                          <EmptyState
                            variant="error"
                            description="加载历史分析失败"
                            action={
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void refetchAnalyses()}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                重试
                              </Button>
                            }
                          />
                        ) : safeAnalyses.length === 0 ? (
                          <p className="m-0 text-sm text-text-tertiary">暂无历史分析记录</p>
                        ) : (
                          <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                            {safeAnalyses.map((analysis) => {
                              const typeMeta = ANALYSIS_TYPE_META[analysis.analysis_type];
                              const isViewing = selectedHistoryId === analysis.id;
                              const previewText = stripMarkdownPreview(
                                analysis.result_text,
                                "点击查看分析结果",
                              );

                              return (
                                <button
                                  key={analysis.id}
                                  type="button"
                                  onClick={() => {
                                    setAnalysisResult(analysis.result_text);
                                    setSelectedHistoryId(analysis.id);
                                  }}
                                  className={cn(
                                    "relative flex w-full flex-col gap-1 rounded-[var(--ws-radius-sm)] px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                    isViewing
                                      ? "bg-primary-soft before:absolute before:inset-y-2 before:left-0.5 before:w-[0.1875rem] before:rounded-full before:bg-primary"
                                      : "bg-transparent hover:bg-[var(--ws-table-row-hover)]",
                                  )}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                      <Badge variant={typeMeta?.variant ?? "neutral"}>
                                        {typeMeta?.label ?? analysis.analysis_type}
                                      </Badge>
                                      <span className="truncate text-sm font-medium text-text-base">
                                        {agentNameById.get(analysis.agent_id) ||
                                          `智能体 #${analysis.agent_id}`}
                                      </span>
                                    </div>
                                    <time
                                      dateTime={analysis.created_at}
                                      className="shrink-0 font-mono text-xs tabular-nums text-text-tertiary"
                                    >
                                      {dayjs(analysis.created_at).format("YYYY-MM-DD HH:mm")}
                                    </time>
                                  </div>
                                  <p className="m-0 line-clamp-1 text-xs text-text-secondary">
                                    {previewText}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    </div>
                  </div>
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
              <p className="m-0 text-base font-semibold text-text-base">
                {sessions.length > 0 ? "选择一个讨论会话" : "暂无可检视的讨论会话"}
              </p>
              <p className="m-0 mt-1.5 max-w-sm text-sm text-text-tertiary">
                {sessions.length > 0
                  ? "点击左侧任意小组会话，在此查看实时讨论消息、管理成员或发起智能分析。"
                  : "调整上方日期范围或清空搜索关键词后点击「查询」加载历史小组讨论。"}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 弹窗 1：多会话深度分析（横向对比 / 跨系统关联） */}
      <Dialog open={compareVisible} onOpenChange={setCompareVisible}>
        <DialogContent className="flex h-[90vh] w-[92vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="border-b border-[var(--ws-color-border-secondary)] bg-surface-2 px-6 py-4">
            <div className="flex flex-wrap items-center gap-2.5 pr-6">
              <DialogTitle className="text-xl font-semibold text-text-base">
                深度分析
              </DialogTitle>
              <Badge
                variant={compareForm.analysisType === "cross_system" ? "violet" : "indigo"}
                className="font-mono tabular-nums"
              >
                已选 {selectedSessionIds.length} 个会话
              </Badge>
            </div>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto bg-surface px-6 py-5">
            <div className="divide-y divide-[var(--ws-color-border-secondary)]">
              {/* 参数配置 */}
              <div className="space-y-4 pb-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="space-y-1.5 sm:col-span-5">
                    <label
                      htmlFor="gd-compare-agent"
                      className="block text-xs font-medium text-text-secondary"
                    >
                      使用智能体
                    </label>
                    <Select
                      value={compareForm.agentId || "__none__"}
                      onValueChange={(value) =>
                        setCompareForm((prev) => ({
                          ...prev,
                          agentId: value === "__none__" ? "" : value,
                        }))
                      }
                    >
                      <SelectTrigger
                        id="gd-compare-agent"
                        className="h-[var(--ws-control-height)] text-sm"
                      >
                        <SelectValue placeholder="请选择智能体" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" className="text-sm">
                          请选择智能体
                        </SelectItem>
                        {(agents || []).map((agent) => (
                          <SelectItem
                            key={agent.id}
                            value={String(agent.id)}
                            className="text-sm"
                          >
                            {`${agent.agent_name || agent.name}（${agent.agent_type}）`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 sm:col-span-3">
                    <label
                      htmlFor="gd-compare-bucket"
                      className="block text-xs font-medium text-text-secondary"
                    >
                      时间桶
                    </label>
                    <Select
                      value={String(compareForm.bucketSeconds)}
                      onValueChange={(value) =>
                        setCompareForm((prev) => ({
                          ...prev,
                          bucketSeconds: Number(value),
                        }))
                      }
                    >
                      <SelectTrigger
                        id="gd-compare-bucket"
                        className="h-[var(--ws-control-height)] font-mono text-sm tabular-nums"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="180" className="text-sm">
                          3 分钟
                        </SelectItem>
                        <SelectItem value="300" className="text-sm">
                          5 分钟
                        </SelectItem>
                        <SelectItem value="600" className="text-sm">
                          10 分钟
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 sm:col-span-4">
                    <label
                      htmlFor="gd-compare-type"
                      className="block text-xs font-medium text-text-secondary"
                    >
                      分析类型
                    </label>
                    <Select
                      value={compareForm.analysisType}
                      onValueChange={(value) =>
                        setCompareForm((prev) => ({ ...prev, analysisType: value }))
                      }
                    >
                      <SelectTrigger
                        id="gd-compare-type"
                        className="h-[var(--ws-control-height)] text-sm"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="learning_compare" className="text-sm">
                          横向对比分析
                        </SelectItem>
                        <SelectItem value="cross_system" className="text-sm">
                          跨系统关联分析
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs text-text-tertiary">预设模板</span>
                    {COMPARE_ANALYSIS_TEMPLATES.map((tpl) => (
                      <Button
                        key={tpl.label}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setCompareForm((prev) => ({ ...prev, prompt: tpl.prompt }))
                        }
                      >
                        {tpl.label}
                      </Button>
                    ))}
                    {compareForm.prompt ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-text-tertiary hover:text-text-base"
                        onClick={() =>
                          setCompareForm((prev) => ({ ...prev, prompt: "" }))
                        }
                      >
                        清空
                      </Button>
                    ) : null}
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
                    <span>使用缓存</span>
                    <Switch
                      aria-label="切换对比分析缓存"
                      checked={compareState.useCache}
                      onCheckedChange={(checked) =>
                        setCompareState((prev) => ({ ...prev, useCache: checked }))
                      }
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="gd-compare-prompt"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    自定义 Prompt（可选，留空使用默认模板）
                  </label>
                  <Textarea
                    id="gd-compare-prompt"
                    rows={4}
                    placeholder="输入你的分析指令..."
                    value={compareForm.prompt}
                    onChange={(e) =>
                      setCompareForm((prev) => ({ ...prev, prompt: e.target.value }))
                    }
                  />
                </div>
              </div>

              {/* 结果区 */}
              <div className="pt-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h4 className="m-0 text-sm font-semibold text-text-base">分析结果</h4>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!compareState.result}
                    onClick={() => void handleCopyText(compareState.result)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制
                  </Button>
                </div>

                {compareState.loading ? (
                  <div className="flex items-center gap-3 rounded-[var(--ws-radius-sm)] bg-primary-soft px-4 py-4 text-sm text-primary">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    <span>
                      正在调用智能体分析，请耐心等待（可能需要{" "}
                      <span className="font-mono tabular-nums">30–120</span> 秒）...
                    </span>
                  </div>
                ) : compareState.result ? (
                  <div className="prose prose-sm max-w-none overflow-x-auto rounded-[var(--ws-radius-sm)] bg-surface-2 p-4 text-text-base">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {compareState.result}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p className="m-0 text-sm text-text-tertiary">
                    暂无结果，请点击右下角「开始分析」
                  </p>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-footer-bg)] px-6 py-3.5 sm:space-x-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCompareVisible(false)}
            >
              关闭
            </Button>
            <Button
              type="button"
              onClick={handleStartCompare}
              disabled={compareState.loading}
            >
              {compareState.loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              开始分析
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 弹窗 2：禁言成员 */}
      <Dialog
        open={muteState.visible}
        onOpenChange={(open) =>
          !open && setMuteState((prev) => ({ ...prev, visible: false }))
        }
      >
        <DialogContent className="w-[92vw] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>禁言成员</DialogTitle>
          </DialogHeader>

          {muteState.target ? (
            <div className="flex items-center gap-3 rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3.5 py-2.5">
              <span
                className={cn(
                  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold select-none",
                  getAvatarTone(muteState.target.user_id),
                )}
                aria-hidden="true"
              >
                {getInitial(muteState.target.full_name || muteState.target.username)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-text-base">
                  {muteState.target.full_name || muteState.target.username || "未知成员"}
                </div>
                <div className="mt-0.5 truncate font-mono text-xs tabular-nums text-text-tertiary">
                  ID #{muteState.target.user_id}
                  {muteState.target.student_id
                    ? ` · 学号 ${muteState.target.student_id}`
                    : ""}
                </div>
              </div>
            </div>
          ) : null}

          <div className="space-y-3">
            <p className="m-0 text-xs font-medium text-text-secondary">选择禁言时长</p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="禁言时长">
              {MUTE_DURATION_OPTIONS.map((option) => {
                const checked = muteState.durationType === option.value;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "flex cursor-pointer items-start gap-2.5 rounded-[var(--ws-radius-sm)] border px-3 py-2.5 transition-colors",
                      checked
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-[var(--ws-color-border-secondary)] bg-surface text-text-base hover:border-[var(--ws-color-border)] hover:bg-surface-2",
                    )}
                  >
                    <input
                      type="radio"
                      name="mute-duration"
                      value={option.value}
                      checked={checked}
                      className="mt-0.5 accent-primary"
                      onChange={(e) => {
                        const value = e.target.value as
                          | "10m"
                          | "1h"
                          | "24h"
                          | "custom";
                        const minutes =
                          value === "10m"
                            ? 10
                            : value === "1h"
                              ? 60
                              : value === "24h"
                                ? 1440
                                : muteState.customMinutes;
                        setMuteState((prev) => ({
                          ...prev,
                          durationType: value,
                          customMinutes: minutes,
                        }));
                      }}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-tight">
                        {option.label}
                      </span>
                      <span className="mt-0.5 block text-xs text-text-tertiary">
                        {option.desc}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>

            {muteState.durationType === "custom" ? (
              <div className="flex items-center gap-2 pt-1">
                <label
                  htmlFor="gd-mute-custom-minutes"
                  className="text-xs font-medium text-text-secondary"
                >
                  自定义时长
                </label>
                <Input
                  id="gd-mute-custom-minutes"
                  type="number"
                  className="h-[var(--ws-control-height)] w-28 font-mono tabular-nums"
                  min={1}
                  value={muteState.customMinutes}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setMuteState((prev) => ({
                      ...prev,
                      customMinutes: Number.isFinite(next) && next > 0 ? next : 1,
                    }));
                  }}
                />
                <span className="text-sm text-text-tertiary">分钟</span>
              </div>
            ) : null}
          </div>

          <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:space-x-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMuteState((prev) => ({ ...prev, visible: false }))}
            >
              取消
            </Button>
            <Button
              type="button"
              onClick={handleConfirmMute}
              disabled={muteState.loading}
            >
              {muteState.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              确认禁言
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 弹窗 3：添加成员 */}
      <Dialog open={addMemberVisible} onOpenChange={setAddMemberVisible}>
        <DialogContent className="w-[92vw] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>添加成员</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="gd-user-search"
                className="block text-xs font-medium text-text-secondary"
              >
                搜索用户（姓名 / 学号）
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
                  aria-hidden="true"
                />
                <Input
                  id="gd-user-search"
                  placeholder="输入姓名或学号搜索"
                  className={cn(
                    "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)]",
                    userSearchKeyword && "pr-8",
                  )}
                  value={userSearchKeyword}
                  onChange={(e) => setUserSearchKeyword(e.target.value)}
                />
                {userSearchKeyword ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    title="清空搜索"
                    onClick={() => {
                      setUserSearchKeyword("");
                      setSearchedUsers([]);
                      setSelectedUserId(null);
                    }}
                    className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-surface-3)] hover:text-text-base"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-surface">
              {userSearchLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-text-tertiary">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>搜索中...</span>
                </div>
              ) : searchedUsers.length === 0 ? (
                <div className="py-8 text-center text-sm text-text-tertiary">
                  {userSearchKeyword.trim() ? "未找到匹配用户" : "请输入姓名或学号关键词进行搜索"}
                </div>
              ) : (
                <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                  {searchedUsers.map((user) => {
                    const selected = selectedUserId === user.id;
                    const secondaryId = user.student_id || user.username || "-";
                    return (
                      <button
                        key={user.id}
                        type="button"
                        className={cn(
                          "relative flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          selected
                            ? "bg-primary-soft text-primary before:absolute before:inset-y-1.5 before:left-0.5 before:w-[0.1875rem] before:rounded-full before:bg-primary"
                            : "bg-transparent hover:bg-[var(--ws-table-row-hover)]",
                        )}
                        onClick={() => setSelectedUserId(user.id)}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold select-none",
                              getAvatarTone(user.id),
                            )}
                            aria-hidden="true"
                          >
                            {getInitial(user.full_name || user.username)}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-text-base">
                              {user.full_name || "-"}
                            </div>
                            <div className="truncate font-mono text-xs tabular-nums text-text-tertiary">
                              {secondaryId}
                            </div>
                          </div>
                        </div>
                        {selected ? (
                          <Badge variant="primary" className="shrink-0">
                            已选
                          </Badge>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:space-x-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddMemberVisible(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              onClick={handleAddMember}
              disabled={!selectedUserId || addMemberLoading}
            >
              {addMemberLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              添加
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 弹窗 4：学生学习画像 */}
      <Dialog
        open={profileDialog.visible}
        onOpenChange={(open) =>
          !open && setProfileDialog({ visible: false, title: "", content: "" })
        }
      >
        <DialogContent className="w-[92vw] sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{profileDialog.title || "学习画像"}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto rounded-[var(--ws-radius-sm)] bg-surface-2 p-4">
            {profileDialog.content ? (
              <div className="prose prose-sm max-w-none overflow-x-auto text-text-base">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {profileDialog.content}
                </ReactMarkdown>
              </div>
            ) : (
              <p className="m-0 text-sm text-text-tertiary">暂无内容</p>
            )}
          </div>
          <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:space-x-0">
            {profileDialog.content ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleCopyText(profileDialog.content)}
              >
                <Copy className="h-3.5 w-3.5" />
                复制内容
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => setProfileDialog({ visible: false, title: "", content: "" })}
            >
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 弹窗 5 & 6：危险操作确认 */}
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
        open={batchDeleteOpen}
        onOpenChange={setBatchDeleteOpen}
        title="确认批量删除"
        description={`确认删除所选 ${selectedSessionIds.length} 个会话吗？将同时删除关联消息、成员与分析记录，且不可恢复。`}
        confirmText="删除"
        variant="destructive"
        loading={batchDeleting}
        onConfirm={async () => {
          await handleBatchDeleteSessions();
          setBatchDeleteOpen(false);
        }}
      />
    </div>
  );
};

export default GroupDiscussionAdminTab;
