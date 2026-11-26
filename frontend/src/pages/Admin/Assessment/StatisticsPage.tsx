/**
 * 答题统计页 - /admin/assessment/:id/statistics
 *
 * Data fetching migrated from manual useState + useEffect + API
 * to TanStack Query hooks (useAssessmentStatisticsQuery).
 */
import { showMessage } from "@/lib/toast";
import { echarts } from "@/lib/echarts";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Database,
  Download,
  FlaskConical,
  Loader2,
  Redo,
  RefreshCw,
  RotateCcw,
  Search,
  TrendingUp,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import ReactECharts from "echarts-for-react/lib/core";
import { useNavigate, useParams } from "react-router-dom";
import { AdminPage } from "@components/Admin";
import EmptyState from "@components/Common/EmptyState";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import RadarChart from "@components/RadarChart";
import { formatRgba, parseColor, readChartPalette } from "@/lib/cssTokens";
import {
  BasicProfileView,
  AdvancedProfileView,
  AdvancedProfileEmpty,
} from "@components/ProfileView";
import {
  assessmentSessionApi,
  type SessionListItem,
  type AnswerDetailResponse,
} from "@services/assessment";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import { useAssessmentConfig } from "@/hooks/queries/useAssessmentQuery";
import {
  useAssessmentStatistics,
  useAssessmentSessions,
  useAssessmentClassNames,
  useGradedStudents,
  useSessionDetail,
  useStudentProfile,
  useAllowRetest,
  useBatchRetest,
  useExportXlsx,
  useGenerateProfile,
  useBatchGenerateProfiles,
} from "@/hooks/queries/useAssessmentStatisticsQuery";

const FILTER_ALL = "__all__";
const TREND_LINE_WIDTH = 2.5;
const CHART_AXIS_FONT_SIZE = 12;

type RadarPick =
  | { type: "all" }
  | { type: "class"; value: string }
  | { type: "student"; value: number };

type RadarOption = {
  label: string;
  value: string;
  group: string;
};

type StudentDialogMeta = {
  userName: string | null;
  className: string | null;
};

const statusMap: Record<
  string,
  {
    label: string;
    variant: React.ComponentProps<typeof Badge>["variant"];
    dotClass: string;
  }
> = {
  in_progress: {
    label: "答题中",
    variant: "info",
    dotClass: "bg-[var(--ws-color-info)]",
  },
  submitted: {
    label: "已提交",
    variant: "warning",
    dotClass: "bg-warning",
  },
  graded: {
    label: "已评分",
    variant: "success",
    dotClass: "bg-success",
  },
};

const questionTypeLabelMap: Record<string, string> = {
  choice: "选择题",
  fill: "填空题",
  short_answer: "简答题",
};

const StatusTag: React.FC<{ status: string }> = ({ status }) => {
  const item = statusMap[status] || {
    label: status,
    variant: "neutral" as const,
    dotClass: "bg-text-tertiary",
  };
  return (
    <Badge variant={item.variant} className="gap-1.5 font-medium">
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.dotClass}`}
        aria-hidden="true"
      />
      {item.label}
    </Badge>
  );
};

const interpolateScoreColor = (c1: string, c2: string, t: number) => {
  const start = parseColor(c1);
  const end = parseColor(c2);
  if (!start || !end) return c1;
  return formatRgba({
    red: Math.round(start.red + (end.red - start.red) * t),
    green: Math.round(start.green + (end.green - start.green) * t),
    blue: Math.round(start.blue + (end.blue - start.blue) * t),
    alpha: start.alpha + (end.alpha - start.alpha) * t,
  });
};

const formatDateTime = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}`;
};

const formatDuration = (
  startedAt: string | null | undefined,
  submittedAt: string | null | undefined,
): string => {
  if (!startedAt || !submittedAt) return "—";
  const startMs = new Date(startedAt).getTime();
  const endMs = new Date(submittedAt).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return "—";
  const totalSec = Math.round((endMs - startMs) / 1000);
  if (totalSec < 60) return `${totalSec}秒`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}分${String(secs).padStart(2, "0")}秒` : `${mins}分`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}时${String(remMins).padStart(2, "0")}分`;
};

type ParsedOptionItem = { key?: string; text: string };

const parseAnswerOptions = (raw: string | null): ParsedOptionItem[] | null => {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => ({ text: String(item ?? "").trim() }))
        .filter((item) => item.text.length > 0);
    }
    if (parsed && typeof parsed === "object") {
      return Object.entries(parsed as Record<string, unknown>)
        .map(([key, value]) => ({
          key: key.trim(),
          text: String(value ?? "").trim(),
        }))
        .filter((item) => item.text.length > 0);
    }
  } catch {
    return null;
  }
  return null;
};

const getMasteryVisual = (rate: number) => {
  if (rate >= 80) {
    return { barClass: "bg-success", textClass: "text-success" };
  }
  if (rate >= 60) {
    return { barClass: "bg-primary", textClass: "text-primary" };
  }
  if (rate >= 40) {
    return { barClass: "bg-warning", textClass: "text-warning" };
  }
  return { barClass: "bg-destructive", textClass: "text-destructive" };
};

const StatisticsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const configId = Number(id);
  const navigate = useNavigate();

  // ─── UI filter state (kept as local React state) ───

  const [filterClass, setFilterClass] = useState<string | undefined>();
  const [filterStatus, setFilterStatus] = useState<string | undefined>();
  const [searchText, setSearchText] = useState("");
  const [searchValue, setSearchValue] = useState("");

  // 时间筛选
  const [timeField, setTimeField] = useState<string>("submitted_at");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const quickPresets = [
    { label: "近7天", days: 7 },
    { label: "近30天", days: 30 },
    { label: "本月", days: "month" },
    { label: "全部", days: 0 },
  ] as const;

  const [activePreset, setActivePreset] = useState<string | null>(null);

  const applyPreset = (preset: (typeof quickPresets)[number]) => {
    setActivePreset(preset.label);
    const today = new Date();
    const fmt = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };
    if (preset.days === 0) {
      setStartDate("");
      setEndDate("");
    } else if (preset.days === "month") {
      setStartDate(fmt(new Date(today.getFullYear(), today.getMonth(), 1)));
      setEndDate(fmt(today));
    } else {
      const start = new Date(today);
      start.setDate(start.getDate() - preset.days);
      setStartDate(fmt(start));
      setEndDate(fmt(today));
    }
  };

  // ─── Radar chart picker state ───

  const [radarLeft, setRadarLeft] = useState<RadarPick>({ type: "all" });
  const [radarRight, setRadarRight] = useState<RadarPick | null>(null);
  const [radarLeftData, setRadarLeftData] = useState<{
    name: string;
    data: Record<string, number>;
  } | null>(null);
  const [radarRightData, setRadarRightData] = useState<{
    name: string;
    data: Record<string, number>;
  } | null>(null);

  // ─── Pagination & selection (local UI state) ───

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [confirmState, setConfirmState] = useState<{
    title?: string;
    message: string;
    confirmText?: string;
    variant?: "default" | "destructive";
    onOk: () => void;
  } | null>(null);

  // ─── Dialog state ───

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailSessionId, setDetailSessionId] = useState<number | null>(null);
  const [detailStudentMeta, setDetailStudentMeta] =
    useState<StudentDialogMeta | null>(null);
  const [detailOnlyWrong, setDetailOnlyWrong] = useState(false);
  const [expandedAnswerIds, setExpandedAnswerIds] = useState<number[]>([]);

  const [profileOpen, setProfileOpen] = useState(false);
  const [profileUserId, setProfileUserId] = useState<number | null>(null);
  const [profileSessionId, setProfileSessionId] = useState<number | null>(null);
  const [profileStudentMeta, setProfileStudentMeta] =
    useState<StudentDialogMeta | null>(null);
  const [profileTab, setProfileTab] = useState<"basic" | "advanced">("basic");

  // ─── Derived time params ───

  const timeParams = useMemo(() => {
    const params: {
      time_field?: string;
      start_date?: string;
      end_date?: string;
    } = {};
    if (timeField && (startDate || endDate)) {
      params.time_field = timeField;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
    }
    return params;
  }, [timeField, startDate, endDate]);

  // ─── TanStack Query hooks ───

  const configQuery = useAssessmentConfig(configId);
  const config = configQuery.data ?? null;
  const configTitle = config?.title ?? "";
  const configAgentId = config?.agent_id ?? null;

  const statsQuery = useAssessmentStatistics(configId, {
    class_name: filterClass,
    ...timeParams,
  });
  const stats = statsQuery.data ?? null;

  const sessionsQuery = useAssessmentSessions(configId, {
    skip: (page - 1) * pageSize,
    limit: pageSize,
    class_name: filterClass,
    status: filterStatus,
    search: searchValue || undefined,
    ...timeParams,
  });
  const sessions = useMemo(
    () => sessionsQuery.data?.items ?? [],
    [sessionsQuery.data?.items],
  );
  const total = sessionsQuery.data?.total ?? 0;

  const classNamesQuery = useAssessmentClassNames(configId);
  const classNames = useMemo(
    () => classNamesQuery.data ?? [],
    [classNamesQuery.data],
  );

  const gradedStudentsQuery = useGradedStudents(configId);
  const allGradedStudents = useMemo(
    () => gradedStudentsQuery.data ?? [],
    [gradedStudentsQuery.data],
  );

  const detailQuery = useSessionDetail(detailSessionId);

  const profileQuery = useStudentProfile(
    profileSessionId,
    profileUserId,
    configId,
  );

  // ─── Mutations ───

  const allowRetestMutation = useAllowRetest();
  const batchRetestMutation = useBatchRetest();
  const exportMutation = useExportXlsx();
  const generateProfileMutation = useGenerateProfile();
  const batchGenerateMutation = useBatchGenerateProfiles();

  // ─── Sync detail modal expanded answers on data load ───

  useEffect(() => {
    setDetailOnlyWrong(false);
    const answers = detailQuery.data?.answers;
    if (!answers?.length) {
      setExpandedAnswerIds([]);
      return;
    }
    const wrongIds = answers
      .filter((a) => a.is_correct === false)
      .map((a) => a.id);
    if (wrongIds.length > 0) {
      setExpandedAnswerIds(wrongIds);
    } else if (answers.length <= 5) {
      setExpandedAnswerIds(answers.map((a) => a.id));
    } else {
      setExpandedAnswerIds([answers[0].id]);
    }
  }, [detailSessionId, detailQuery.data]);

  // ─── List filter key (reset pagination on filter change) ───

  const listFilterKey = useMemo(
    () =>
      [
        filterClass ?? "",
        filterStatus ?? "",
        searchValue,
        timeParams.time_field ?? "",
        timeParams.start_date ?? "",
        timeParams.end_date ?? "",
      ].join(""),
    [filterClass, filterStatus, searchValue, timeParams],
  );

  useEffect(() => {
    setPage((prev) => (prev === 1 ? prev : 1));
    setSelectedRowKeys((prev) => (prev.length ? [] : prev));
  }, [listFilterKey]);

  // ─── Radar data loading (complex reuse-from-cache logic kept as-is) ───

  const loadRadarPick = useCallback(
    async (
      pick: RadarPick,
    ): Promise<{ name: string; data: Record<string, number> } | null> => {
      if (pick.type === "all") {
        const response = await assessmentSessionApi.getStatistics(configId, {
          ...timeParams,
        });
        return {
          name: "全部数据",
          data: (response.knowledge_rates || {}) as Record<string, number>,
        };
      }
      if (pick.type === "class") {
        const response = await assessmentSessionApi.getStatistics(configId, {
          class_name: pick.value,
          ...timeParams,
        });
        return {
          name: pick.value,
          data: (response.knowledge_rates || {}) as Record<string, number>,
        };
      }
      if (pick.type === "student") {
        const profile = await assessmentSessionApi.getAdminBasicProfile(
          pick.value,
        );
        const knowledgePoints: Record<string, number> = {};
        if (profile.knowledge_scores) {
          try {
            const raw: Record<string, { total: number; earned: number }> =
              JSON.parse(profile.knowledge_scores);
            for (const [key, score] of Object.entries(raw)) {
              knowledgePoints[key] =
                score.total > 0
                  ? Math.round((score.earned / score.total) * 100)
                  : 0;
            }
          } catch {}
        }
        const student = allGradedStudents.find(
          (item) => item.id === pick.value,
        );
        return {
          name: student?.user_name || `学生#${pick.value}`,
          data: knowledgePoints,
        };
      }
      return null;
    },
    [configId, allGradedStudents, timeParams],
  );

  const resolveRadarPickFromLoadedStats = useCallback(
    (
      pick: RadarPick,
    ):
      | {
          handled: true;
          data: { name: string; data: Record<string, number> } | null;
        }
      | { handled: false } => {
      const canReuseStats =
        (pick.type === "all" && !filterClass) ||
        (pick.type === "class" && pick.value === filterClass);

      if (!canReuseStats) return { handled: false };
      if (!stats) return { handled: true, data: null };

      return {
        handled: true,
        data: {
          name: pick.type === "class" ? pick.value : "全部数据",
          data: (stats.knowledge_rates || {}) as Record<string, number>,
        },
      };
    },
    [filterClass, stats],
  );

  useEffect(() => {
    const loaded = resolveRadarPickFromLoadedStats(radarLeft);
    if (loaded.handled) {
      setRadarLeftData(loaded.data);
      return;
    }

    let cancelled = false;
    void loadRadarPick(radarLeft)
      .then((data) => {
        if (!cancelled) setRadarLeftData(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [radarLeft, loadRadarPick, resolveRadarPickFromLoadedStats]);

  useEffect(() => {
    if (!radarRight) {
      setRadarRightData(null);
      return;
    }

    const loaded = resolveRadarPickFromLoadedStats(radarRight);
    if (loaded.handled) {
      setRadarRightData(loaded.data);
      return;
    }

    let cancelled = false;
    void loadRadarPick(radarRight)
      .then((data) => {
        if (!cancelled) setRadarRightData(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [radarRight, loadRadarPick, resolveRadarPickFromLoadedStats]);

  // ─── Action handlers ───

  const { refetch: refetchStats } = statsQuery;
  const { refetch: refetchSessions } = sessionsQuery;
  const { refetch: refetchClasses } = classNamesQuery;
  const { refetch: refetchGradedStudents } = gradedStudentsQuery;

  const handleRefresh = useCallback(() => {
    void Promise.all([
      refetchStats(),
      refetchSessions(),
      refetchClasses(),
      refetchGradedStudents(),
    ]);
  }, [refetchStats, refetchSessions, refetchClasses, refetchGradedStudents]);

  const handleViewDetail = useCallback((row: SessionListItem) => {
    setDetailStudentMeta({
      userName: row.user_name,
      className: row.class_name,
    });
    setDetailOpen(true);
    setDetailSessionId(row.id);
  }, []);

  const handleViewProfile = useCallback((row: SessionListItem) => {
    setProfileStudentMeta({
      userName: row.user_name,
      className: row.class_name,
    });
    setProfileOpen(true);
    setProfileTab("basic");
    setProfileUserId(row.user_id);
    setProfileSessionId(row.id);
  }, []);

  const handleAllowRetest = useCallback(
    (sessionId: number) => {
      setConfirmState({
        title: "确认允许重测",
        message: "允许该学生重新测试？当前作答记录将被重置。",
        confirmText: "确认重测",
        variant: "destructive",
        onOk: () => {
          allowRetestMutation.mutate(sessionId, {
            onSuccess: () => showMessage.success("已允许重新测试"),
            onError: (e: any) => showMessage.error(e.message || "操作失败"),
          });
        },
      });
    },
    [allowRetestMutation],
  );

  const handleBatchRetest = useCallback(
    (mode: "class" | "selection") => {
      const params =
        mode === "class"
          ? { class_name: filterClass! }
          : { session_ids: selectedRowKeys.map(Number) };
      batchRetestMutation.mutate(
        { configId, params },
        {
          onSuccess: (result) => {
            showMessage.success(
              result.message || `已删除 ${result.deleted_count} 条记录`,
            );
            setSelectedRowKeys([]);
          },
          onError: (e: any) => showMessage.error(e.message || "批量重测失败"),
        },
      );
    },
    [configId, filterClass, selectedRowKeys, batchRetestMutation],
  );

  const handleExport = useCallback(() => {
    exportMutation.mutate(
      {
        configId,
        params: {
          class_name: filterClass,
          status: filterStatus,
          search: searchValue || undefined,
          ...timeParams,
        },
      },
      {
        onSuccess: () => showMessage.success("导出成功"),
        onError: (e: any) => showMessage.error(e.message || "导出失败"),
      },
    );
  }, [
    configId,
    filterClass,
    filterStatus,
    searchValue,
    timeParams,
    exportMutation,
  ]);

  const handleGenerateProfile = useCallback(() => {
    if (!profileUserId || !configAgentId) {
      showMessage.warning("缺少配置信息，无法生成画像");
      return;
    }

    generateProfileMutation.mutate(
      { sessionId: profileSessionId!, profileUserId, configAgentId, configId },
      {
        onSuccess: () => {
          setProfileTab("advanced");
          showMessage.success("三维画像生成成功");
        },
        onError: (e: any) => showMessage.error(e.message || "生成画像失败"),
      },
    );
  }, [
    profileUserId,
    configAgentId,
    configId,
    profileSessionId,
    generateProfileMutation,
  ]);

  const handleBatchGenerateProfiles = useCallback(() => {
    if (!configAgentId) {
      showMessage.warning("该测评未配置 AI 智能体，无法生成画像");
      return;
    }

    batchGenerateMutation.mutate(
      { configId, configAgentId, filterClass },
      {
        onSuccess: (result) =>
          showMessage.success(`已为 ${result.count} 名学生生成画像`),
        onError: (e: any) => {
          if (e?.message === "NO_GRADED_STUDENTS") {
            showMessage.info("没有已评分的学生");
          } else {
            showMessage.error(e.message || "批量生成失败");
          }
        },
      },
    );
  }, [configAgentId, configId, filterClass, batchGenerateMutation]);

  // ─── Derived data ───

  const radarSeries = useMemo(() => {
    const palette = readChartPalette();
    const arr: {
      name: string;
      data: Record<string, number>;
      color?: string;
    }[] = [];
    if (radarLeftData && Object.keys(radarLeftData.data).length > 0) {
      arr.push({ ...radarLeftData, color: palette.primary });
    }
    if (radarRightData && Object.keys(radarRightData.data).length > 0) {
      arr.push({ ...radarRightData, color: palette.tags.indigo });
    }
    return arr;
  }, [radarLeftData, radarRightData]);

  const knowledgeBreakdown = useMemo(() => {
    const leftData = radarLeftData?.data ?? {};
    const rightData = radarRightData?.data ?? null;
    const keySet = new Set<string>(Object.keys(leftData));
    if (rightData) {
      Object.keys(rightData).forEach((k) => keySet.add(k));
    }
    return Array.from(keySet)
      .map((name) => {
        const primary =
          leftData[name] != null ? Math.round(Number(leftData[name])) : null;
        const compare =
          rightData && rightData[name] != null
            ? Math.round(Number(rightData[name]))
            : null;
        const diff =
          primary != null && compare != null ? primary - compare : null;
        return { name, primary, compare, diff };
      })
      .sort((a, b) => {
        const av = a.primary ?? -1;
        const bv = b.primary ?? -1;
        if (av !== bv) return av - bv;
        return a.name.localeCompare(b.name, "zh-CN", { numeric: true });
      });
  }, [radarLeftData, radarRightData]);

  const radarOptions = useMemo<RadarOption[]>(() => {
    const options: RadarOption[] = [
      { group: "汇总", label: "全部数据", value: "all" },
    ];
    classNames.forEach((className) => {
      options.push({
        group: "按班级",
        label: className,
        value: `class:${className}`,
      });
    });
    allGradedStudents.forEach((student) => {
      options.push({
        group: "按学生",
        label: `${student.user_name}${student.class_name ? ` (${student.class_name})` : ""}`,
        value: `student:${student.id}`,
      });
    });
    return options;
  }, [classNames, allGradedStudents]);

  const parsePickerValue = (value: string): RadarPick => {
    if (value === "all") return { type: "all" };
    if (value.startsWith("class:"))
      return { type: "class", value: value.slice(6) };
    if (value.startsWith("student:"))
      return { type: "student", value: Number(value.slice(8)) };
    return { type: "all" };
  };

  const pickToValue = (pick: RadarPick | null): string | undefined => {
    if (!pick) return undefined;
    if (pick.type === "all") return "all";
    if (pick.type === "class") return `class:${pick.value}`;
    if (pick.type === "student") return `student:${pick.value}`;
    return undefined;
  };

  const statItems = useMemo(() => {
    if (!stats) return [];
    const submittedPct =
      stats.total_students > 0
        ? Math.round((stats.submitted_count / stats.total_students) * 100)
        : null;
    const passPct =
      stats.pass_rate != null ? Math.round(stats.pass_rate * 100) : null;

    return [
      {
        label: "参与人数",
        value: stats.total_students.toLocaleString("zh-CN"),
        unit: "人",
        dotClass: "bg-primary",
        valueClass: "text-primary",
        hint: filterClass ? `班级 · ${filterClass}` : "全量统计范围",
      },
      {
        label: "已评分",
        value: stats.submitted_count.toLocaleString("zh-CN"),
        unit: "人",
        dotClass: "bg-success",
        valueClass: "text-text-base",
        hint: submittedPct != null ? `评分占比 ${submittedPct}%` : "暂无提交",
      },
      {
        label: "平均分",
        value: stats.avg_score != null ? stats.avg_score.toFixed(1) : "—",
        unit: stats.avg_score != null ? "分" : "",
        dotClass: "bg-[var(--ws-color-indigo)]",
        valueClass:
          stats.avg_score != null ? "text-text-base" : "text-text-tertiary",
        hint: config?.total_score ? `满分 ${config.total_score} 分` : undefined,
      },
      {
        label: "最高分",
        value: stats.max_score != null ? String(stats.max_score) : "—",
        unit: stats.max_score != null ? "分" : "",
        dotClass: "bg-warning",
        valueClass:
          stats.max_score != null ? "text-text-base" : "text-text-tertiary",
        hint: "最佳作答成绩",
      },
      {
        label: "最低分",
        value: stats.min_score != null ? String(stats.min_score) : "—",
        unit: stats.min_score != null ? "分" : "",
        dotClass: "bg-destructive",
        valueClass:
          stats.min_score != null ? "text-text-base" : "text-text-tertiary",
        hint: "需重点关注底线",
      },
      {
        label: "通过率",
        value: passPct != null ? `${passPct}%` : "—",
        unit: "",
        dotClass:
          passPct == null
            ? "bg-text-tertiary opacity-40"
            : passPct >= 60
              ? "bg-success"
              : "bg-warning",
        valueClass:
          passPct == null
            ? "text-text-tertiary"
            : passPct >= 60
              ? "text-success"
              : "text-warning",
        hint: "及格标准 ≥ 60%",
      },
    ];
  }, [stats, filterClass, config?.total_score]);

  const hasScopeFilters = Boolean(filterClass || startDate || endDate);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const selectableSessionIds = useMemo(
    () =>
      sessions
        .filter((s) => ["graded", "submitted"].includes(s.status))
        .map((s) => s.id),
    [sessions],
  );

  const allSelectableChecked =
    selectableSessionIds.length > 0 &&
    selectableSessionIds.every((sessionId) =>
      selectedRowKeys.includes(sessionId),
    );

  const toggleSelectAll = useCallback(() => {
    if (allSelectableChecked) {
      setSelectedRowKeys([]);
      return;
    }
    setSelectedRowKeys(selectableSessionIds);
  }, [allSelectableChecked, selectableSessionIds]);

  const toggleSelectOne = useCallback((sessionId: number, checked: boolean) => {
    setSelectedRowKeys((prev) => {
      if (checked) {
        if (prev.includes(sessionId)) return prev;
        return [...prev, sessionId];
      }
      return prev.filter((id) => id !== sessionId);
    });
  }, []);

  const sessionColumns: ColumnDef<SessionListItem>[] = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <input
            type="checkbox"
            checked={allSelectableChecked}
            onChange={toggleSelectAll}
            disabled={selectableSessionIds.length === 0}
            className="h-3.5 w-3.5 rounded border border-[var(--ws-color-border)] accent-primary"
            aria-label="全选可重测学生"
          />
        ),
        size: 40,
        meta: {
          headerClassName: "w-10 text-center",
          cellClassName: "w-10 align-middle text-center",
        },
        cell: ({ row }) => {
          const selectable = ["graded", "submitted"].includes(
            row.original.status,
          );
          const checked = selectedRowKeys.includes(row.original.id);
          return (
            <input
              type="checkbox"
              checked={checked}
              disabled={!selectable}
              onChange={(event) =>
                toggleSelectOne(row.original.id, event.target.checked)
              }
              className="h-3.5 w-3.5 rounded border border-[var(--ws-color-border)] accent-primary"
              aria-label={`选择学生 ${row.original.user_name || row.original.id}`}
            />
          );
        },
      },
      {
        id: "user_name",
        header: "学生",
        accessorKey: "user_name",
        size: 132,
        meta: { className: "w-36 align-middle" },
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={
                row.original.user_name
                  ? "truncate font-medium text-text-base"
                  : "text-text-tertiary"
              }
              title={row.original.user_name || undefined}
            >
              {row.original.user_name || "—"}
            </span>
          </div>
        ),
      },
      {
        id: "class_name",
        header: "班级",
        accessorKey: "class_name",
        size: 120,
        meta: { className: "w-32 align-middle" },
        cell: ({ row }) => (
          <span
            className={
              row.original.class_name
                ? "truncate text-text-secondary"
                : "text-text-tertiary"
            }
          >
            {row.original.class_name || "—"}
          </span>
        ),
      },
      {
        id: "status",
        header: "状态",
        accessorKey: "status",
        size: 100,
        meta: { className: "w-28 align-middle whitespace-nowrap" },
        cell: ({ row }) => <StatusTag status={row.original.status} />,
      },
      {
        id: "score",
        header: () => <div className="text-right">得分</div>,
        size: 112,
        meta: {
          headerClassName: "w-28 text-right whitespace-nowrap",
          cellClassName: "w-28 align-middle text-right whitespace-nowrap",
        },
        cell: ({ row }) => {
          const { earned_score, total_score } = row.original;
          if (earned_score == null) {
            return <span className="font-mono tabular-nums text-text-tertiary">—</span>;
          }
          const ratio = total_score > 0 ? earned_score / total_score : 0;
          const scoreColor =
            ratio >= 0.8
              ? "text-success"
              : ratio >= 0.6
                ? "text-text-base"
                : "text-warning";
          return (
            <span className="font-mono text-sm tabular-nums">
              <span className={`font-semibold ${scoreColor}`}>
                {earned_score}
              </span>
              <span className="text-xs text-text-tertiary">
                /{total_score}
              </span>
            </span>
          );
        },
      },
      {
        id: "duration",
        header: () => <div className="text-right">用时</div>,
        size: 96,
        meta: {
          headerClassName: "w-24 text-right whitespace-nowrap",
          cellClassName: "w-24 align-middle text-right whitespace-nowrap",
        },
        cell: ({ row }) => {
          const duration = formatDuration(
            row.original.started_at,
            row.original.submitted_at,
          );
          return (
            <span
              className={
                duration === "—"
                  ? "font-mono text-xs tabular-nums text-text-tertiary"
                  : "font-mono text-xs tabular-nums text-text-secondary"
              }
            >
              {duration}
            </span>
          );
        },
      },
      {
        id: "submitted_at",
        header: "提交时间",
        accessorKey: "submitted_at",
        size: 164,
        meta: {
          headerClassName: "w-44 whitespace-nowrap",
          cellClassName: "w-44 align-middle whitespace-nowrap",
        },
        cell: ({ row }) =>
          row.original.submitted_at ? (
            <span className="whitespace-nowrap font-mono text-xs tabular-nums text-text-secondary">
              {formatDateTime(row.original.submitted_at)}
            </span>
          ) : (
            <span className="font-mono text-xs tabular-nums text-text-tertiary">
              —
            </span>
          ),
      },
      {
        id: "actions",
        header: () => <div className="text-right">操作</div>,
        size: 148,
        meta: {
          headerClassName: "w-36 text-right whitespace-nowrap",
          cellClassName: "w-36 align-middle text-right whitespace-nowrap",
        },
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-2.5 whitespace-nowrap">
            <Button
              size="sm"
              variant="link"
              className="h-auto px-0 py-0.5 text-sm font-normal"
              onClick={() => {
                handleViewDetail(row.original);
              }}
            >
              详情
            </Button>
            {(row.original.status === "graded" ||
              row.original.status === "submitted") && (
              <Button
                size="sm"
                variant="link"
                className="h-auto px-0 py-0.5 text-sm font-normal"
                onClick={() => {
                  handleViewProfile(row.original);
                }}
              >
                画像
              </Button>
            )}
            {(row.original.status === "graded" ||
              row.original.status === "submitted") && (
              <Button
                size="sm"
                variant="link"
                className="h-auto px-0 py-0.5 text-sm font-normal text-text-secondary hover:text-destructive"
                onClick={() => {
                  handleAllowRetest(row.original.id);
                }}
              >
                重测
              </Button>
            )}
          </div>
        ),
      },
    ],
    [
      allSelectableChecked,
      handleAllowRetest,
      handleViewDetail,
      handleViewProfile,
      selectableSessionIds.length,
      selectedRowKeys,
      toggleSelectAll,
      toggleSelectOne,
    ],
  );

  const sessionTable = useReactTable({
    data: sessions,
    columns: sessionColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  // ─── Chart options (100% CSS token palette, >= 12px fonts) ───

  const trendChartOption = useMemo(() => {
    const trendData = stats?.trend_data;
    if (!trendData?.length) return null;
    const palette = readChartPalette();
    const counts = trendData.map((p) => p.count);
    const avgScores = trendData.map((p) => p.avg_score);
    return {
      color: [palette.primary, palette.warning],
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "cross",
          crossStyle: { color: palette.textTertiary },
        },
        backgroundColor: palette.surface,
        borderColor: palette.border,
        borderWidth: 1,
        textStyle: { color: palette.text, fontSize: CHART_AXIS_FONT_SIZE },
        formatter: (params: any[]) => {
          const rows = Array.isArray(params) ? params : [params];
          const date = rows[0]?.axisValue ?? "";
          const lines = rows.map((row) => {
            const value =
              row.seriesName === "平均分" && row.value != null
                ? Number(row.value).toFixed(1)
                : row.value;
            return `${row.marker}${row.seriesName}：${value ?? "—"}`;
          });
          return [`<strong>${date}</strong>`, ...lines].join("<br />");
        },
      },
      legend: {
        data: ["提交数", "平均分"],
        top: "top",
        left: "center",
        itemWidth: 12,
        itemHeight: 8,
        textStyle: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
        },
      },
      grid: {
        top: "20%",
        right: "5%",
        bottom: "8%",
        left: "3%",
        containLabel: true,
      },
      xAxis: {
        type: "category",
        data: trendData.map((p) => p.date),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: palette.border } },
        axisLabel: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
          hideOverlap: true,
        },
      },
      yAxis: [
        {
          type: "value",
          name: "提交数",
          nameTextStyle: {
            fontSize: CHART_AXIS_FONT_SIZE,
            color: palette.textSecondary,
          },
          minInterval: 1,
          axisLabel: {
            fontSize: CHART_AXIS_FONT_SIZE,
            color: palette.textSecondary,
          },
          axisLine: { show: false },
          splitLine: {
            lineStyle: { color: palette.borderSecondary, type: "dashed" },
          },
        },
        {
          type: "value",
          name: "平均分",
          nameTextStyle: {
            fontSize: CHART_AXIS_FONT_SIZE,
            color: palette.textSecondary,
          },
          axisLabel: {
            fontSize: CHART_AXIS_FONT_SIZE,
            color: palette.textSecondary,
          },
          axisLine: { show: false },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "提交数",
          type: "bar",
          data: counts,
          barMaxWidth: 24,
          itemStyle: { borderRadius: [4, 4, 0, 0] },
          emphasis: { focus: "series" },
        },
        {
          name: "平均分",
          type: "line",
          yAxisIndex: 1,
          data: avgScores,
          smooth: true,
          connectNulls: true,
          symbol: "circle",
          symbolSize: 6,
          lineStyle: { width: TREND_LINE_WIDTH },
          areaStyle: { opacity: 0.08 },
          emphasis: { focus: "series" },
        },
      ],
    };
  }, [stats?.trend_data]);

  const scoreDistributionTotal = useMemo(
    () =>
      (stats?.score_distribution ?? []).reduce(
        (sum, bucket) => sum + bucket.count,
        0,
      ),
    [stats?.score_distribution],
  );

  const scoreDistributionOption = useMemo(() => {
    const dist = stats?.score_distribution;
    if (!dist?.length) return null;
    const palette = readChartPalette();
    const totalBuckets = dist.length;
    const totalCount = dist.reduce((sum, bucket) => sum + bucket.count, 0);
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "shadow",
          shadowStyle: { color: palette.hoverBg },
        },
        backgroundColor: palette.surface,
        borderColor: palette.border,
        borderWidth: 1,
        textStyle: { color: palette.text, fontSize: CHART_AXIS_FONT_SIZE },
        formatter: (params: any[]) => {
          const row = Array.isArray(params) ? params[0] : params;
          const count = Number(row?.value ?? 0);
          const percent =
            totalCount > 0 ? `${((count / totalCount) * 100).toFixed(1)}%` : "0%";
          return [
            `<strong>${row?.axisValue ?? ""}</strong>`,
            `${row?.marker ?? ""}人数：${count}`,
            `占比：${percent}`,
          ].join("<br />");
        },
      },
      grid: {
        top: "16%",
        right: "4%",
        bottom: "8%",
        left: "3%",
        containLabel: true,
      },
      xAxis: {
        type: "category",
        data: dist.map((b) => b.range),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: palette.border } },
        axisLabel: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
          hideOverlap: true,
        },
      },
      yAxis: {
        type: "value",
        name: "人数",
        nameTextStyle: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
        },
        minInterval: 1,
        axisLabel: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
        },
        axisLine: { show: false },
        splitLine: {
          lineStyle: { color: palette.borderSecondary, type: "dashed" },
        },
      },
      series: [
        {
          name: "人数",
          type: "bar",
          barMaxWidth: 34,
          data: dist.map((b, idx) => {
            const ratio = totalBuckets > 1 ? idx / (totalBuckets - 1) : 0;
            const color =
              ratio < 0.5
                ? interpolateScoreColor(palette.error, palette.warning, ratio * 2)
                : interpolateScoreColor(
                    palette.warning,
                    palette.success,
                    (ratio - 0.5) * 2,
                  );
            return {
              value: b.count,
              itemStyle: { color, borderRadius: [4, 4, 0, 0] },
            };
          }),
          label: {
            show: true,
            position: "top",
            color: palette.textSecondary,
            fontSize: CHART_AXIS_FONT_SIZE,
            formatter: ({ value }: { value: number }) =>
              value > 0 ? String(value) : "",
          },
          emphasis: { focus: "series" },
        },
      ],
    };
  }, [stats?.score_distribution]);

  const onSearchSubmit = () => {
    setSearchValue(searchText.trim());
  };

  // ─── Detail dialog derived summary ───

  const detailAnswers = useMemo(
    () => detailQuery.data?.answers ?? [],
    [detailQuery.data?.answers],
  );
  const detailCorrectCount = useMemo(
    () => detailAnswers.filter((a) => a.is_correct === true).length,
    [detailAnswers],
  );
  const detailWrongCount = useMemo(
    () => detailAnswers.filter((a) => a.is_correct === false).length,
    [detailAnswers],
  );
  const visibleDetailAnswers = useMemo(
    () =>
      detailOnlyWrong
        ? detailAnswers.filter((a) => a.is_correct === false)
        : detailAnswers,
    [detailAnswers, detailOnlyWrong],
  );
  const allVisibleExpanded =
    visibleDetailAnswers.length > 0 &&
    visibleDetailAnswers.every((a) => expandedAnswerIds.includes(a.id));

  const toggleAnswerExpand = (answerId: number) => {
    setExpandedAnswerIds((prev) =>
      prev.includes(answerId)
        ? prev.filter((item) => item !== answerId)
        : [...prev, answerId],
    );
  };

  const toggleAllVisibleAnswers = () => {
    if (allVisibleExpanded) {
      setExpandedAnswerIds([]);
      return;
    }
    setExpandedAnswerIds(visibleDetailAnswers.map((a) => a.id));
  };

  // ─── Render ───

  const statsLoading = statsQuery.isLoading && !statsQuery.data;
  const isRefreshing = statsQuery.isFetching || sessionsQuery.isFetching;
  const pageTitle = configTitle || stats?.config_title || "答题统计";

  return (
    <AdminPage scrollable>
      <div className="shrink-0 space-y-4 pb-6">
        {/* ─── 页面顶栏 ─── */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <Button
              variant="ghost"
              size="sm"
              className="px-2 text-text-secondary hover:text-text-base"
              onClick={() => navigate("/admin/assessment")}
            >
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Button>
            <span
              className="h-4 w-px bg-[var(--ws-color-border-secondary)]"
              aria-hidden="true"
            />
            <h1 className="m-0 truncate text-lg font-semibold tracking-tight text-text-base">
              {pageTitle}
            </h1>
            {config ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant={config.enabled ? "success" : "neutral"}
                  className="gap-1.5 font-medium"
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${config.enabled ? "bg-success" : "bg-text-tertiary opacity-60"}`}
                    aria-hidden="true"
                  />
                  {config.enabled ? "已启用" : "已停用"}
                </Badge>
                {config.grade ? (
                  <Badge variant="indigo" className="font-medium">
                    {config.grade}
                  </Badge>
                ) : null}
                <span className="hidden items-center gap-2 pl-1 font-mono text-xs tabular-nums text-text-tertiary xl:inline-flex">
                  <span>满分 {config.total_score} 分</span>
                  {config.time_limit_minutes > 0 ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>限时 {config.time_limit_minutes} 分钟</span>
                    </>
                  ) : null}
                  {config.agent_name ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">
                        智能体：{config.agent_name}
                      </span>
                    </>
                  ) : null}
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefreshing}
              aria-label="刷新统计数据"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              刷新
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate(`/admin/assessment/${configId}/questions`)}
            >
              <Database className="h-3.5 w-3.5" />
              题库设置
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={batchGenerateMutation.isPending || !stats}
              onClick={() => {
                const msg = filterClass
                  ? `为「${filterClass}」已评分学生生成三维画像？`
                  : "为所有已评分学生生成三维画像？";
                setConfirmState({
                  title: "批量生成三维画像",
                  message: msg,
                  confirmText: "开始生成",
                  variant: "default",
                  onOk: () => {
                    handleBatchGenerateProfiles();
                  },
                });
              }}
            >
              {batchGenerateMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              批量画像
            </Button>
            <Button
              size="sm"
              variant="default"
              disabled={exportMutation.isPending || !stats}
              onClick={() => {
                handleExport();
              }}
            >
              {exportMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              导出
            </Button>
          </div>
        </header>

        {statsLoading ? (
          <div className="flex flex-col items-center justify-center gap-2.5 rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] py-20 text-sm text-text-tertiary">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span>正在加载测评统计数据…</span>
          </div>
        ) : stats ? (
          <>
            {/* ─── 顶部核心 KPI 指标网格（C1 发丝线 gap-px） ─── */}
            <section
              aria-label="测评统计指标"
              className="overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
            >
              <dl className="grid grid-cols-2 gap-px bg-[var(--ws-color-border-secondary)] sm:grid-cols-3 lg:grid-cols-6">
                {statItems.map((item) => (
                  <div
                    key={item.label}
                    className="bg-[var(--ws-color-surface)] px-4 py-3.5"
                  >
                    <dt className="flex items-center gap-1.5 text-xs font-medium text-text-tertiary">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${item.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </dt>
                    <dd className="mt-2 flex items-baseline gap-1">
                      <span
                        className={`font-mono text-2xl font-semibold leading-none tracking-tight tabular-nums ${item.valueClass}`}
                      >
                        {item.value}
                      </span>
                      {item.unit ? (
                        <span className="text-xs font-normal text-text-tertiary">
                          {item.unit}
                        </span>
                      ) : null}
                    </dd>
                    {item.hint ? (
                      <p className="mt-1.5 truncate font-mono text-xs tabular-nums text-text-tertiary">
                        {item.hint}
                      </p>
                    ) : null}
                  </div>
                ))}
              </dl>
            </section>

            {/* ─── 全局统计范围筛选栏（作用于 KPI、图表与学生列表） ─── */}
            <div
              role="search"
              aria-label="统计范围筛选"
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3.5 py-2.5"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Select value={timeField} onValueChange={setTimeField}>
                  <SelectTrigger
                    aria-label="时间类型"
                    className="h-[var(--ws-control-height)] w-28 text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="submitted_at">提交时间</SelectItem>
                    <SelectItem value="started_at">开始时间</SelectItem>
                  </SelectContent>
                </Select>

                <div className="inline-flex flex-wrap items-center gap-1.5">
                  <Input
                    type="date"
                    aria-label="开始日期"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setActivePreset(null);
                    }}
                    className="h-[var(--ws-control-height)] w-[9.5rem] font-mono text-xs tabular-nums"
                  />
                  <span className="text-xs text-text-tertiary">至</span>
                  <Input
                    type="date"
                    aria-label="结束日期"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setActivePreset(null);
                    }}
                    className="h-[var(--ws-control-height)] w-[9.5rem] font-mono text-xs tabular-nums"
                  />
                </div>

                <div
                  role="group"
                  aria-label="快捷时间范围"
                  className="inline-flex h-[var(--ws-control-height)] items-center rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5"
                >
                  {quickPresets.map((preset) => {
                    const isActive = activePreset === preset.label;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className={`h-full rounded-[calc(var(--ws-radius-sm)-2px)] px-2.5 text-xs font-medium transition-colors ${
                          isActive
                            ? "bg-[var(--ws-color-surface)] text-primary"
                            : "text-text-secondary hover:text-text-base"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {(startDate || endDate) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-[var(--ws-control-height)] w-[var(--ws-control-height)] p-0 text-text-secondary hover:text-text-base"
                    onClick={() => {
                      setStartDate("");
                      setEndDate("");
                      setActivePreset(null);
                    }}
                    title="清除时间筛选"
                    aria-label="清除时间筛选"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}

                <span
                  className="mx-0.5 hidden h-4 w-px bg-[var(--ws-color-border-secondary)] sm:inline-block"
                  aria-hidden="true"
                />

                <Select
                  value={filterClass || FILTER_ALL}
                  onValueChange={(value) =>
                    setFilterClass(value === FILTER_ALL ? undefined : value)
                  }
                >
                  <SelectTrigger
                    aria-label="班级"
                    className="h-[var(--ws-control-height)] w-32 text-xs"
                  >
                    <SelectValue placeholder="全部班级" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={FILTER_ALL}>全部班级</SelectItem>
                    {classNames.map((className) => (
                      <SelectItem key={className} value={className}>
                        {className}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {hasScopeFilters ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-[var(--ws-control-height)] text-text-secondary hover:text-text-base"
                    onClick={() => {
                      setFilterClass(undefined);
                      setStartDate("");
                      setEndDate("");
                      setActivePreset(null);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    重置范围
                  </Button>
                ) : null}
                {filterClass ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-[var(--ws-control-height)] hover:border-destructive hover:bg-error-soft hover:text-destructive"
                    disabled={batchRetestMutation.isPending}
                    onClick={() => {
                      setConfirmState({
                        title: "确认全班重测",
                        message: `确定让「${filterClass}」全班重新测试？`,
                        confirmText: "确认重测",
                        variant: "destructive",
                        onOk: () => {
                          handleBatchRetest("class");
                        },
                      });
                    }}
                  >
                    <Redo className="h-3.5 w-3.5" />
                    全班重测
                  </Button>
                ) : null}
              </div>
            </div>

            {/* ─── 图表卡片行：提交趋势 + 分数分布（对称双栏） ─── */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="flex min-w-0 flex-col overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="grid h-6 w-6 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] bg-primary-soft text-primary"
                      aria-hidden="true"
                    >
                      <TrendingUp className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="m-0 text-sm font-semibold text-text-base">
                        提交趋势
                      </h2>
                      <p className="m-0 text-xs text-text-tertiary">
                        按日期追踪提交量与平均分变化
                      </p>
                    </div>
                  </div>
                  {stats.trend_data?.length ? (
                    <span className="shrink-0 rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                      共 {stats.trend_data.length} 天
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-1 items-center justify-center px-3 py-3">
                  {trendChartOption ? (
                    <ReactECharts
                      echarts={echarts}
                      option={trendChartOption}
                      style={{ height: "16rem", width: "100%" }}
                      notMerge
                      lazyUpdate
                    />
                  ) : (
                    <div className="w-full">
                      <EmptyState className="py-8" description="当前筛选范围内暂无趋势数据" />
                    </div>
                  )}
                </div>
              </section>

              <section className="flex min-w-0 flex-col overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="grid h-6 w-6 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]"
                      aria-hidden="true"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="m-0 text-sm font-semibold text-text-base">
                        分数分布
                      </h2>
                      <p className="m-0 text-xs text-text-tertiary">
                        查看各分数段人数与占比分布
                      </p>
                    </div>
                  </div>
                  {scoreDistributionTotal > 0 ? (
                    <span className="shrink-0 rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                      样本 {scoreDistributionTotal} 人
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-1 items-center justify-center px-3 py-3">
                  {scoreDistributionOption ? (
                    <ReactECharts
                      echarts={echarts}
                      option={scoreDistributionOption}
                      style={{ height: "16rem", width: "100%" }}
                      notMerge
                      lazyUpdate
                    />
                  ) : (
                    <div className="w-full">
                      <EmptyState className="py-8" description="当前筛选范围内暂无分数分布" />
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* ─── 知识点掌握度 & 雷达对比卡片 ─── */}
            <section className="overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="grid h-6 w-6 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]"
                    aria-hidden="true"
                  >
                    <Compass className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="m-0 text-sm font-semibold text-text-base">
                      知识点掌握率与雷达对比
                    </h2>
                    <p className="m-0 text-xs text-text-tertiary">
                      支持全量、班级与个体学生两两对比，右侧按掌握率由低到高排序定位薄弱点
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                    <Select
                      value={pickToValue(radarLeft) || FILTER_ALL}
                      onValueChange={(value) =>
                        setRadarLeft(parsePickerValue(value))
                      }
                    >
                      <SelectTrigger
                        aria-label="雷达图主数据"
                        className="h-[var(--ws-control-height)] w-44 text-xs sm:w-48"
                      >
                        <SelectValue placeholder="选择主数据" />
                      </SelectTrigger>
                      <SelectContent>
                        {radarOptions.map((option) => (
                          <SelectItem
                            key={`left-${option.value}`}
                            value={option.value}
                          >
                            {`${option.group} · ${option.label}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <span className="text-xs text-text-tertiary">对比</span>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${radarRight ? "bg-[var(--ws-color-indigo)]" : "bg-[var(--ws-color-border-strong)]"}`}
                      aria-hidden="true"
                    />
                    <Select
                      value={pickToValue(radarRight) || FILTER_ALL}
                      onValueChange={(value) =>
                        setRadarRight(
                          value === FILTER_ALL ? null : parsePickerValue(value),
                        )
                      }
                    >
                      <SelectTrigger
                        aria-label="雷达图对比数据"
                        className="h-[var(--ws-control-height)] w-44 text-xs sm:w-48"
                      >
                        <SelectValue placeholder="不对比" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={FILTER_ALL}>不对比</SelectItem>
                        {radarOptions.map((option) => (
                          <SelectItem
                            key={`right-${option.value}`}
                            value={option.value}
                          >
                            {`${option.group} · ${option.label}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {radarSeries.length > 0 &&
              radarSeries.some((series) => Object.keys(series.data).length > 0) ? (
                <div className="grid grid-cols-1 divide-y divide-[var(--ws-color-border-secondary)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                  <div className="flex min-w-0 items-center justify-center px-3 py-4 lg:col-span-5">
                    <RadarChart
                      series={radarSeries}
                      size={300}
                      width="100%"
                      height={300}
                    />
                  </div>

                  <div className="min-w-0 px-5 py-4 lg:col-span-7">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-text-secondary">
                        各知识点掌握明细（共{" "}
                        <span className="font-mono tabular-nums">
                          {knowledgeBreakdown.length}
                        </span>{" "}
                        项）
                      </span>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-text-tertiary">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full bg-primary"
                            aria-hidden="true"
                          />
                          {radarLeftData?.name || "主数据"}
                        </span>
                        {radarRightData ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full bg-[var(--ws-color-indigo)]"
                              aria-hidden="true"
                            />
                            {radarRightData.name}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                      {knowledgeBreakdown.map((item) => {
                        const hasPrimary = item.primary != null;
                        const primaryVal = item.primary ?? 0;
                        const visual = hasPrimary
                          ? getMasteryVisual(primaryVal)
                          : { barClass: "bg-[var(--ws-color-border)]", textClass: "text-text-tertiary" };
                        return (
                          <div key={item.name} className="space-y-1">
                            <div className="flex items-center justify-between gap-3 text-xs">
                              <span
                                className="min-w-0 truncate font-medium text-text-base"
                                title={item.name}
                              >
                                {item.name}
                              </span>
                              <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                                <span className={`font-semibold ${visual.textClass}`}>
                                  {hasPrimary ? `${item.primary}%` : "—"}
                                </span>
                                {item.compare != null ? (
                                  <>
                                    <span className="text-text-tertiary">
                                      vs {item.compare}%
                                    </span>
                                    {item.diff != null && item.diff !== 0 ? (
                                      <span
                                        className={`rounded-full px-1.5 py-0.5 text-xs ${
                                          item.diff > 0
                                            ? "bg-success-soft text-success"
                                            : "bg-error-soft text-destructive"
                                        }`}
                                      >
                                        {item.diff > 0
                                          ? `+${item.diff}%`
                                          : `${item.diff}%`}
                                      </span>
                                    ) : null}
                                  </>
                                ) : null}
                              </div>
                            </div>

                            <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                              {hasPrimary ? (
                                <div
                                  className={`h-full rounded-full transition-all ${visual.barClass}`}
                                  style={{
                                    width: `${Math.max(0, Math.min(100, primaryVal))}%`,
                                  }}
                                />
                              ) : null}
                              {item.compare != null ? (
                                <span
                                  aria-hidden="true"
                                  title={`对比值：${item.compare}%`}
                                  className="absolute inset-y-0 w-0.5 bg-[var(--ws-color-indigo)]"
                                  style={{
                                    left: `${Math.max(0.5, Math.min(99.5, item.compare))}%`,
                                  }}
                                />
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="w-full">
                  <EmptyState className="py-8" description="暂无知识点数据" />
                </div>
              )}
            </section>

            {/* ─── 学生作答列表卡片（全宽无溢出） ─── */}
            <section className="flex min-w-0 flex-col overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="m-0 text-sm font-semibold text-text-base">
                    学生答题列表
                  </h2>
                  <span className="rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                    共 {total.toLocaleString("zh-CN")} 条
                  </span>
                  {sessionsQuery.isFetching && sessions.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs text-text-tertiary">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      同步中
                    </span>
                  ) : null}
                  {selectedRowKeys.length > 0 ? (
                    <div className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-[var(--ws-color-info-soft)] px-2.5 py-0.5">
                      <span className="font-mono text-xs font-medium tabular-nums text-[var(--ws-color-info)]">
                        已选 {selectedRowKeys.length} 人
                      </span>
                      <span
                        className="h-3 w-px bg-[var(--ws-color-border)]"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        disabled={batchRetestMutation.isPending}
                        className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                        onClick={() => {
                          setConfirmState({
                            title: "确认批量重测",
                            message: `确定让选中的 ${selectedRowKeys.length} 名学生重新测试？`,
                            confirmText: "确认重测",
                            variant: "destructive",
                            onOk: () => {
                              handleBatchRetest("selection");
                            },
                          });
                        }}
                      >
                        批量重测
                      </button>
                      <button
                        type="button"
                        className="text-xs text-text-secondary hover:text-text-base"
                        onClick={() => setSelectedRowKeys([])}
                      >
                        取消
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={filterStatus || FILTER_ALL}
                    onValueChange={(value) =>
                      setFilterStatus(value === FILTER_ALL ? undefined : value)
                    }
                  >
                    <SelectTrigger
                      aria-label="状态"
                      className="h-[var(--ws-control-height)] w-28 text-xs"
                    >
                      <SelectValue placeholder="全部状态" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={FILTER_ALL}>全部状态</SelectItem>
                      <SelectItem value="in_progress">答题中</SelectItem>
                      <SelectItem value="submitted">已提交</SelectItem>
                      <SelectItem value="graded">已评分</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="inline-flex shrink-0 items-center gap-1.5">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" />
                      <Input
                        value={searchText}
                        placeholder="搜索学生姓名"
                        aria-label="搜索学生"
                        className="h-[var(--ws-control-height)] w-44 pl-8 pr-7 text-xs sm:w-52"
                        onChange={(e) => setSearchText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            onSearchSubmit();
                          }
                        }}
                      />
                      {searchText ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchText("");
                            setSearchValue("");
                          }}
                          aria-label="清空学生搜索"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-base"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-[var(--ws-control-height)] px-3 text-xs"
                      onClick={onSearchSubmit}
                    >
                      查询
                    </Button>
                  </div>
                </div>
              </div>

              <DataTable
                table={sessionTable}
                className="min-w-0 rounded-none border-0"
                tableClassName="min-w-[52rem]"
                getRowClassName={(row) =>
                  selectedRowKeys.includes(row.original.id)
                    ? "bg-[var(--ws-table-row-selected)]"
                    : undefined
                }
                emptyState={
                  sessionsQuery.isFetching && !sessionsQuery.data ? (
                    <div className="py-12 text-center text-sm text-text-tertiary">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        正在加载答题记录…
                      </span>
                    </div>
                  ) : (
                    <div className="py-10">
                      <EmptyState description="暂无答题记录" />
                    </div>
                  )
                }
              />

              <div className="shrink-0 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-footer-bg)] px-4 py-2.5">
                <DataTablePagination
                  currentPage={page}
                  totalPages={totalPages}
                  total={total}
                  pageSize={pageSize}
                  pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
                  onPageChange={(nextPage, nextPageSize) => {
                    const normalizedPageSize = nextPageSize ?? pageSize;
                    const nextTotalPages = Math.max(
                      1,
                      Math.ceil(total / normalizedPageSize),
                    );
                    const normalizedPage = Math.min(
                      Math.max(1, nextPage),
                      nextTotalPages,
                    );
                    if (
                      normalizedPage === page &&
                      normalizedPageSize === pageSize
                    )
                      return;
                    if (normalizedPageSize !== pageSize) {
                      setPageSize(normalizedPageSize);
                    }
                    if (normalizedPage !== page) {
                      setPage(normalizedPage);
                    }
                    if (selectedRowKeys.length > 0) {
                      setSelectedRowKeys([]);
                    }
                  }}
                />
              </div>
            </section>
          </>
        ) : statsQuery.isError ? (
          <div className="rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] py-14 text-center text-sm text-text-tertiary">
            <p className="m-0">加载统计数据失败</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => {
                void statsQuery.refetch();
              }}
            >
              重试
            </Button>
          </div>
        ) : null}
      </div>

      {/* ─── 学生作答详情弹窗 ─── */}
      <Dialog
        open={detailOpen}
        onOpenChange={(next) => {
          if (!next) {
            setDetailOpen(false);
            setDetailSessionId(null);
            setDetailStudentMeta(null);
          }
        }}
      >
        <DialogContent className="flex max-h-[86vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-6 py-4 pr-12 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-base font-semibold text-text-base">
                答题详情
              </DialogTitle>
              {detailStudentMeta?.userName ? (
                <Badge variant="primary" className="gap-1 font-medium">
                  <UserCheck className="h-3 w-3" />
                  {detailStudentMeta.userName}
                </Badge>
              ) : null}
              {detailStudentMeta?.className ? (
                <Badge variant="neutral" className="font-normal">
                  {detailStudentMeta.className}
                </Badge>
              ) : null}
              {detailQuery.data ? (
                <StatusTag status={detailQuery.data.status} />
              ) : null}
            </div>
            <DialogDescription className="mt-1 text-xs text-text-tertiary">
              {detailQuery.data?.config_title || pageTitle}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            {detailQuery.isFetching && !detailQuery.data ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-text-tertiary">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span>正在加载作答详情…</span>
              </div>
            ) : detailQuery.isError && !detailQuery.data ? (
              <div className="py-12 text-center text-sm text-text-tertiary">
                <p className="m-0">加载作答详情失败</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    void detailQuery.refetch();
                  }}
                >
                  重试
                </Button>
              </div>
            ) : detailQuery.data ? (
              <div className="space-y-4">
                {/* 摘要指标条 */}
                <div className="overflow-hidden rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
                  <dl className="grid grid-cols-2 gap-px bg-[var(--ws-color-border-secondary)] sm:grid-cols-4">
                    <div className="bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                      <dt className="text-xs text-text-tertiary">作答得分</dt>
                      <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-text-base">
                        {detailQuery.data.earned_score ?? "—"}
                        <span className="text-xs font-normal text-text-tertiary">
                          {" "}
                          / {detailQuery.data.total_score} 分
                        </span>
                      </dd>
                    </div>
                    <div className="bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                      <dt className="text-xs text-text-tertiary">对错统计</dt>
                      <dd className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 font-mono text-xs tabular-nums">
                        <span className="whitespace-nowrap font-semibold text-success">
                          对 {detailCorrectCount}
                        </span>
                        <span className="text-text-tertiary">/</span>
                        <span className="whitespace-nowrap font-semibold text-destructive">
                          错 {detailWrongCount}
                        </span>
                        <span className="whitespace-nowrap text-text-tertiary">
                          共 {detailAnswers.length} 题
                        </span>
                      </dd>
                    </div>
                    <div className="bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                      <dt className="flex items-center gap-1 text-xs text-text-tertiary">
                        <Clock className="h-3 w-3" />
                        作答用时
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-medium tabular-nums text-text-base">
                        {formatDuration(
                          detailQuery.data.started_at,
                          detailQuery.data.submitted_at,
                        )}
                      </dd>
                    </div>
                    <div className="bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                      <dt className="text-xs text-text-tertiary">提交时间</dt>
                      <dd className="mt-1 whitespace-nowrap font-mono text-xs font-medium tabular-nums text-text-secondary">
                        {formatDateTime(detailQuery.data.submitted_at)}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* 题目筛选与展开工具条 */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-text-secondary">
                      作答明细
                    </span>
                    {detailWrongCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => setDetailOnlyWrong((prev) => !prev)}
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                          detailOnlyWrong
                            ? "border-destructive bg-error-soft text-destructive"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-secondary hover:text-text-base"
                        }`}
                      >
                        仅看错题（{detailWrongCount}）
                      </button>
                    ) : null}
                  </div>
                  {visibleDetailAnswers.length > 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-xs text-text-secondary hover:text-text-base"
                      onClick={toggleAllVisibleAnswers}
                    >
                      {allVisibleExpanded ? "全部收起" : "全部展开"}
                    </Button>
                  ) : null}
                </div>

                {/* 题目列表 */}
                {visibleDetailAnswers.length === 0 ? (
                  <EmptyState description="当前条件下暂无题目记录" />
                ) : (
                  <div className="space-y-2.5">
                    {visibleDetailAnswers.map((answer: AnswerDetailResponse) => {
                      const originalIndex = detailAnswers.findIndex(
                        (item) => item.id === answer.id,
                      );
                      const isExpanded = expandedAnswerIds.includes(answer.id);
                      const parsedOptions = parseAnswerOptions(answer.options);
                      const accentClass =
                        answer.is_correct === true
                          ? "border-l-success"
                          : answer.is_correct === false
                            ? "border-l-destructive"
                            : "border-l-[var(--ws-color-border-strong)]";

                      return (
                        <article
                          key={answer.id}
                          className={`overflow-hidden rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] border-l-2 bg-[var(--ws-color-surface)] ${accentClass}`}
                        >
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleAnswerExpand(answer.id)}
                            className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--ws-color-hover-bg)]"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-text-base">
                                第 {originalIndex + 1} 题
                              </span>
                              <Badge
                                variant="neutral"
                                className="shrink-0 font-normal"
                              >
                                {questionTypeLabelMap[answer.question_type] ??
                                  answer.question_type}
                              </Badge>
                              {answer.is_correct === true ? (
                                <Badge
                                  variant="success"
                                  className="shrink-0 gap-1"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  正确
                                </Badge>
                              ) : answer.is_correct === false ? (
                                <Badge
                                  variant="danger"
                                  className="shrink-0 gap-1"
                                >
                                  <XCircle className="h-3 w-3" />
                                  错误
                                </Badge>
                              ) : (
                                <Badge variant="warning" className="shrink-0">
                                  待评
                                </Badge>
                              )}
                              {!isExpanded ? (
                                <span className="min-w-0 truncate text-xs text-text-tertiary">
                                  {answer.content}
                                </span>
                              ) : null}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {answer.earned_score != null ? (
                                <span className="font-mono text-xs font-medium tabular-nums text-text-secondary">
                                  {answer.earned_score}/{answer.max_score} 分
                                </span>
                              ) : null}
                              <ChevronDown
                                className={`h-4 w-4 text-text-tertiary transition-transform ${isExpanded ? "rotate-180" : ""}`}
                              />
                            </div>
                          </button>

                          {isExpanded ? (
                            <div className="space-y-3 border-t border-[var(--ws-color-border-secondary)] px-4 py-3 text-sm">
                              {/* 长题干 */}
                              <div>
                                <div className="mb-1 text-xs font-medium text-text-tertiary">
                                  题干内容
                                </div>
                                <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-base">
                                  {answer.content}
                                </div>
                              </div>

                              {/* 选项（结构化渲染 JSON 或纯文本） */}
                              {answer.options ? (
                                <div>
                                  <div className="mb-1.5 text-xs font-medium text-text-tertiary">
                                    题目选项
                                  </div>
                                  {parsedOptions && parsedOptions.length > 0 ? (
                                    <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                      {parsedOptions.map((opt, optIdx) => (
                                        <li
                                          key={opt.key ?? String(optIdx)}
                                          className="flex items-start gap-2 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs leading-relaxed text-text-secondary"
                                        >
                                          {opt.key ? (
                                            <span className="shrink-0 font-mono font-semibold text-text-base">
                                              {opt.key}.
                                            </span>
                                          ) : null}
                                          <span className="min-w-0 whitespace-pre-wrap break-words">
                                            {opt.text}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <div className="whitespace-pre-wrap break-words rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs leading-relaxed text-text-secondary">
                                      {answer.options}
                                    </div>
                                  )}
                                </div>
                              ) : null}

                              {/* 学生答案 vs 正确答案 */}
                              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                <div
                                  className={`rounded-[var(--ws-radius-sm)] border px-3 py-2 ${
                                    answer.is_correct === false
                                      ? "border-[color-mix(in_srgb,var(--ws-color-error)_24%,transparent)] bg-error-soft"
                                      : answer.is_correct === true
                                        ? "border-[color-mix(in_srgb,var(--ws-color-success)_24%,transparent)] bg-success-soft"
                                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]"
                                  }`}
                                >
                                  <div className="mb-1 text-xs font-medium text-text-tertiary">
                                    学生答案
                                  </div>
                                  <div className="whitespace-pre-wrap break-words font-mono text-sm leading-relaxed text-text-base">
                                    {answer.student_answer || "（未作答）"}
                                  </div>
                                </div>

                                <div className="rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2">
                                  <div className="mb-1 text-xs font-medium text-text-tertiary">
                                    正确答案
                                  </div>
                                  <div className="whitespace-pre-wrap break-words font-mono text-sm leading-relaxed text-text-base">
                                    {answer.correct_answer || "—"}
                                  </div>
                                </div>
                              </div>

                              {/* 解析与 AI 反馈 */}
                              {answer.explanation ? (
                                <div className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs leading-relaxed text-text-secondary">
                                  <span className="font-semibold text-text-base">
                                    题目解析：
                                  </span>
                                  <span className="whitespace-pre-wrap break-words">
                                    {answer.explanation}
                                  </span>
                                </div>
                              ) : null}

                              {answer.ai_feedback ? (
                                <div className="rounded-[var(--ws-radius-sm)] border-l-2 border-l-primary bg-primary-soft px-3 py-2 text-xs leading-relaxed text-text-base">
                                  <span className="font-semibold text-primary">
                                    AI 批改反馈：
                                  </span>
                                  <span className="whitespace-pre-wrap break-words">
                                    {answer.ai_feedback}
                                  </span>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
        title={confirmState?.title ?? "确认操作"}
        description={confirmState?.message ?? ""}
        confirmText={confirmState?.confirmText ?? "确认"}
        variant={confirmState?.variant ?? "default"}
        onConfirm={() => {
          confirmState?.onOk();
          setConfirmState(null);
        }}
      />

      {/* ─── 学生画像详情弹窗 ─── */}
      <Dialog
        open={profileOpen}
        onOpenChange={(next) => {
          if (!next) {
            setProfileOpen(false);
            setProfileSessionId(null);
            setProfileUserId(null);
            setProfileStudentMeta(null);
          }
        }}
      >
        <DialogContent className="flex max-h-[86vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-6 py-4 pr-12 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-base font-semibold text-text-base">
                学生画像详情
              </DialogTitle>
              {profileStudentMeta?.userName ? (
                <Badge variant="primary" className="gap-1 font-medium">
                  <UserCheck className="h-3 w-3" />
                  {profileStudentMeta.userName}
                </Badge>
              ) : null}
              {profileStudentMeta?.className ? (
                <Badge variant="neutral" className="font-normal">
                  {profileStudentMeta.className}
                </Badge>
              ) : null}
            </div>
            <DialogDescription className="mt-1 text-xs text-text-tertiary">
              {pageTitle} · 切换查看初级测评画像与 AI 三维学习画像
            </DialogDescription>
          </DialogHeader>

          {profileQuery.isFetching && !profileQuery.data ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-sm text-text-tertiary">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span>正在加载学生画像…</span>
            </div>
          ) : profileQuery.isError && !profileQuery.data ? (
            <div className="py-16 text-center text-sm text-text-tertiary">
              <p className="m-0">加载学生画像失败</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => {
                  void profileQuery.refetch();
                }}
              >
                重试
              </Button>
            </div>
          ) : (
            <Tabs
              value={profileTab}
              onValueChange={(value) =>
                setProfileTab(value as "basic" | "advanced")
              }
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-6">
                <TabsList className="h-10 gap-6 border-b-0">
                  <TabsTrigger value="basic" className="gap-1.5 text-sm">
                    <span>初级画像</span>
                    {profileQuery.data?.basic ? (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-success"
                        aria-hidden="true"
                      />
                    ) : null}
                  </TabsTrigger>
                  <TabsTrigger value="advanced" className="gap-1.5 text-sm">
                    <span>三维画像</span>
                    {profileQuery.data?.advanced ? (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-indigo)]"
                        aria-hidden="true"
                      />
                    ) : null}
                  </TabsTrigger>
                </TabsList>

                {profileTab === "advanced" &&
                profileQuery.data?.advanced &&
                configAgentId ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={generateProfileMutation.isPending}
                    onClick={handleGenerateProfile}
                  >
                    {generateProfileMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    重新生成画像
                  </Button>
                ) : null}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <TabsContent value="basic" className="mt-0">
                  {profileQuery.data?.basic ? (
                    <div className="pb-2">
                      <BasicProfileView data={profileQuery.data.basic} />
                    </div>
                  ) : (
                    <EmptyState description="暂无初级画像数据" />
                  )}
                </TabsContent>

                <TabsContent value="advanced" className="mt-0">
                  {profileQuery.data?.advanced ? (
                    <div className="pb-1">
                      <AdvancedProfileView
                        profile={profileQuery.data.advanced}
                        compact
                      />
                    </div>
                  ) : (
                    <AdvancedProfileEmpty
                      onGenerate={handleGenerateProfile}
                      loading={generateProfileMutation.isPending}
                    />
                  )}
                </TabsContent>
              </div>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
};

export default StatisticsPage;
