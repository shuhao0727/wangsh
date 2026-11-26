/**
 * 测评配置列表页 - /admin/assessment
 */
import { showMessage } from "@/lib/toast";
import React, { useCallback, useMemo, useState } from "react";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useAdminSSE } from "@hooks/useAdminSSE";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import dayjs from "dayjs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  ClipboardCheck,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AdminPage, AdminTablePanel, AdminFilterBar } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import type { AssessmentConfig } from "@services/assessment";
import { aiAgentsApi } from "@services/agents";
import type { AIAgent } from "@services/znt/types";
import { logger } from "@services/logger";
import { PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAssessmentConfigs,
  useCreateAssessmentConfig,
  useToggleAssessmentConfig,
  useDeleteAssessmentConfig,
} from "@hooks/queries/useAssessmentQuery";
import { queryKeys } from "@hooks/queries/queryKeys";

const GRADE_OPTIONS = [
  "高一",
  "高二",
  "高三",
  "初一",
  "初二",
  "初三",
  "七年级",
  "八年级",
  "九年级",
];

const HIGH_SCHOOL_GRADES = new Set(["高一", "高二", "高三"]);

const getGradeBadgeMeta = (grade: string) => {
  if (HIGH_SCHOOL_GRADES.has(grade)) {
    return {
      variant: "indigo" as const,
      dotClassName: "bg-[var(--ws-color-indigo)]",
    };
  }
  return {
    variant: "info" as const,
    dotClassName: "bg-[var(--ws-color-info)]",
  };
};

const createAssessmentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "请输入标题")
    .max(200, "标题不能超过 200 个字符"),
  grade: z
    .string()
    .trim()
    .refine((value) => !value || GRADE_OPTIONS.includes(value), "请选择有效年级"),
  agent_id: z
    .string()
    .trim()
    .min(1, "请选择智能体")
    .regex(/^\d+$/, "请选择智能体"),
  knowledge_points: z.string(),
});

type CreateFormValues = z.infer<typeof createAssessmentSchema>;

const DEFAULT_CREATE_VALUES: CreateFormValues = {
  title: "",
  grade: "",
  agent_id: "",
  knowledge_points: "",
};

const parseKnowledgePoints = (value: string | null | undefined): string[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
  } catch {
    // Fall back to delimiter parsing for legacy/plain-text values.
  }
  return value.split(/[,，、\n\s]+/).map((item) => item.trim()).filter(Boolean);
};

const formatAssessmentSubtitle = (record: AssessmentConfig): string => {
  const agentLabel =
    record.agent_name?.trim() ||
    record.config_agents?.[0]?.name?.trim() ||
    "";
  const parts: string[] = [];
  if (agentLabel) parts.push(agentLabel);
  if (record.total_score > 0) parts.push(`满分 ${record.total_score}`);
  if (record.time_limit_minutes > 0) {
    parts.push(`${record.time_limit_minutes} 分钟`);
  }
  return parts.join(" · ");
};

const AdminAssessment: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState<string>("__all__");
  const [enabledFilter, setEnabledFilter] = useState<string>("__all__");
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AssessmentConfig | null>(null);
  const [agents, setAgents] = useState<AIAgent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const createForm = useForm<CreateFormValues>({
    resolver: zodResolver(createAssessmentSchema),
    defaultValues: DEFAULT_CREATE_VALUES,
  });

  // ── TanStack Query ────────────────────────────────────────
  const queryParams = useMemo(
    () => ({
      skip: (currentPage - 1) * pageSize,
      limit: pageSize,
      search: search.trim() || undefined,
      grade: gradeFilter === "__all__" ? undefined : gradeFilter,
      enabled: enabledFilter === "__all__" ? undefined : enabledFilter === "enabled",
    }),
    [currentPage, pageSize, search, gradeFilter, enabledFilter],
  );

  const {
    data: listData,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAssessmentConfigs(queryParams);
  const items = useMemo(() => listData?.items ?? [], [listData?.items]);
  const total = listData?.total ?? 0;

  const createMutation = useCreateAssessmentConfig();
  const toggleMutation = useToggleAssessmentConfig();
  const deleteMutation = useDeleteAssessmentConfig();

  // ── SSE ───────────────────────────────────────────────────
  useAdminSSE("assessment_changed", () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.assessment.all });
  });

  // ── Agents for create form ────────────────────────────────
  const loadAgents = useCallback(async () => {
    setAgentsLoading(true);
    try {
      const resp = await aiAgentsApi.getAgents({ limit: 100 });
      if (resp.success) {
        setAgents(resp.data.items);
      }
    } catch (error) {
      logger.error("加载智能体失败:", error);
    } finally {
      setAgentsLoading(false);
    }
  }, []);

  const openCreateModal = useCallback(() => {
    createForm.reset(DEFAULT_CREATE_VALUES);
    void loadAgents();
    setCreateOpen(true);
  }, [createForm, loadAgents]);

  const closeCreateModal = useCallback(() => {
    setCreateOpen(false);
    createForm.reset(DEFAULT_CREATE_VALUES);
  }, [createForm]);

  const handleCreate = async (values: CreateFormValues) => {
    try {
      const title = values.title.trim();
      const agentId = values.agent_id.trim();
      const kpStr = values.knowledge_points.trim();
      const kps = kpStr ? kpStr.split(/[,，、\s]+/).filter(Boolean) : [];

      const config = await createMutation.mutateAsync({
        title,
        grade: values.grade || undefined,
        agent_id: Number(agentId),
        knowledge_points: JSON.stringify(kps),
        question_config: JSON.stringify({}),
      });
      showMessage.success("创建成功");
      setCreateOpen(false);
      createForm.reset(DEFAULT_CREATE_VALUES);
      void navigate(`/admin/assessment/${config.id}/questions`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "";
      showMessage.error(message || "创建失败");
    }
  };

  const handleToggle = useCallback(
    async (id: number) => {
      setTogglingId(id);
      try {
        await toggleMutation.mutateAsync(id);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "";
        showMessage.error(message || "切换状态失败");
      } finally {
        setTogglingId((current) => (current === id ? null : current));
      }
    },
    [toggleMutation],
  );

  const handleDelete = useCallback((record: AssessmentConfig) => {
    setDeleteTarget(record);
  }, []);

  const executeDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      showMessage.success("删除成功");
      setDeleteTarget(null);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "";
      showMessage.error(message || "删除失败");
    }
  };

  const handleSearchSubmit = () => {
    const next = searchInput.trim();
    if (currentPage !== 1) {
      setCurrentPage(1);
    }
    if (search !== next) {
      setSearch(next);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.assessment.all });
  };

  const handleClearKeyword = () => {
    setSearchInput("");
    if (search !== "") {
      setSearch("");
      if (currentPage !== 1) {
        setCurrentPage(1);
      }
    }
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setGradeFilter("__all__");
    setEnabledFilter("__all__");
    if (search !== "") {
      setSearch("");
    }
    if (currentPage !== 1) {
      setCurrentPage(1);
    }
  };

  const handleRefresh = useCallback(() => {
    void refetch();
  }, [refetch]);

  const columns = useMemo<ColumnDef<AssessmentConfig>[]>(
    () => [
      {
        id: "title",
        header: "测评标题",
        accessorKey: "title",
        size: 320,
        meta: {
          headerClassName: "min-w-[18rem]",
          cellClassName: "min-w-[18rem] align-middle",
        },
        cell: ({ row }) => {
          const record = row.original;
          const isMock = record.id < 0;
          const subtitle = formatAssessmentSubtitle(record);
          return (
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] ring-1 ring-inset ring-[var(--ws-color-border-secondary)] ${
                  !isMock && record.enabled
                    ? "bg-primary-soft text-primary"
                    : "bg-[var(--ws-color-surface-2)] text-text-tertiary"
                }`}
                aria-hidden="true"
              >
                <ClipboardCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <button
                    type="button"
                    title={record.title}
                    disabled={isMock}
                    onClick={() => {
                      if (!isMock) {
                        void navigate(`/admin/assessment/${record.id}/questions`);
                      }
                    }}
                    className="block max-w-full truncate bg-transparent p-0 text-left text-base font-medium leading-5 text-text-base transition-colors hover:text-primary focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:text-text-base"
                  >
                    {record.title}
                  </button>
                  {isMock ? (
                    <Badge variant="neutral" className="shrink-0 font-normal">
                      模拟
                    </Badge>
                  ) : null}
                </div>
                {subtitle ? (
                  <div
                    title={subtitle}
                    className="mt-0.5 truncate text-xs leading-4 tabular-nums text-[var(--ws-color-text-tertiary)]"
                  >
                    {subtitle}
                  </div>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: "grade",
        header: "年级",
        accessorKey: "grade",
        size: 96,
        meta: {
          headerClassName: "w-24 whitespace-nowrap",
          cellClassName: "w-24 align-middle whitespace-nowrap",
        },
        cell: ({ row }) => {
          const grade = row.original.grade;
          if (!grade) {
            return (
              <span className="text-xs text-[var(--ws-color-text-tertiary)]">—</span>
            );
          }
          const meta = getGradeBadgeMeta(grade);
          return (
            <Badge variant={meta.variant} className="gap-1.5 text-xs font-medium">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClassName}`}
                aria-hidden="true"
              />
              {grade}
            </Badge>
          );
        },
      },
      {
        id: "knowledge_points",
        header: "章节/知识点",
        accessorKey: "knowledge_points",
        size: 240,
        meta: {
          headerClassName: "min-w-[12rem]",
          cellClassName: "min-w-[12rem] align-middle",
        },
        cell: ({ row }) => {
          const allPoints = parseKnowledgePoints(row.original.knowledge_points);
          const points = allPoints.slice(0, 2);
          if (allPoints.length === 0) {
            return (
              <span className="text-xs text-[var(--ws-color-text-tertiary)]">—</span>
            );
          }
          return (
            <div
              className="flex min-w-0 items-center gap-1.5 text-sm text-text-secondary"
              title={allPoints.join("、")}
            >
              <span className="truncate">{points.join("、")}</span>
              {allPoints.length > points.length ? (
                <span className="shrink-0 rounded-full bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                  +{allPoints.length - points.length}
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "question_count",
        header: () => <div className="text-center">题目数</div>,
        accessorKey: "question_count",
        size: 84,
        meta: {
          headerClassName: "w-20 text-center whitespace-nowrap",
          cellClassName: "w-20 text-center align-middle whitespace-nowrap",
        },
        cell: ({ row }) => {
          const count = row.original.question_count ?? 0;
          return (
            <span
              className={`font-mono text-sm tabular-nums ${
                count > 0
                  ? "font-semibold text-text-base"
                  : "text-[var(--ws-color-text-tertiary)]"
              }`}
            >
              {count.toLocaleString("zh-CN")}
            </span>
          );
        },
      },
      {
        id: "session_count",
        header: () => <div className="text-center">答题人数</div>,
        accessorKey: "session_count",
        size: 92,
        meta: {
          headerClassName: "w-24 text-center whitespace-nowrap",
          cellClassName: "w-24 text-center align-middle whitespace-nowrap",
        },
        cell: ({ row }) => {
          const count = row.original.session_count ?? 0;
          return (
            <span
              className={`font-mono text-sm tabular-nums ${
                count > 0
                  ? "font-medium text-text-secondary"
                  : "text-[var(--ws-color-text-tertiary)]"
              }`}
            >
              {count.toLocaleString("zh-CN")}
            </span>
          );
        },
      },
      {
        id: "enabled",
        header: "状态",
        accessorKey: "enabled",
        size: 132,
        meta: {
          headerClassName: "w-32 whitespace-nowrap",
          cellClassName: "w-32 align-middle whitespace-nowrap",
        },
        cell: ({ row }) => {
          const record = row.original;
          const isMock = record.id < 0;
          return (
            <div className="inline-flex flex-nowrap items-center gap-2 whitespace-nowrap">
              <Switch
                aria-label={`切换测评 ${record.title} 状态`}
                checked={record.enabled}
                disabled={isMock || togglingId === record.id}
                onCheckedChange={() => {
                  if (isMock) return;
                  void handleToggle(record.id);
                }}
              />
              <Badge
                variant={record.enabled ? "success" : "neutral"}
                className="gap-1.5 text-xs font-medium"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    record.enabled ? "bg-success" : "bg-text-tertiary opacity-60"
                  }`}
                  aria-hidden="true"
                />
                {record.enabled ? "已启用" : "已停用"}
              </Badge>
            </div>
          );
        },
      },
      {
        id: "created_at",
        header: "创建时间",
        accessorKey: "created_at",
        size: 140,
        meta: {
          headerClassName: "w-36 whitespace-nowrap",
          cellClassName: "w-36 align-middle whitespace-nowrap",
        },
        cell: ({ row }) => {
          const created = row.original.created_at
            ? dayjs(row.original.created_at)
            : null;
          return created?.isValid() ? (
            <time
              dateTime={row.original.created_at}
              title={created.format("YYYY-MM-DD HH:mm:ss")}
              className="whitespace-nowrap font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]"
            >
              {created.format("YYYY-MM-DD HH:mm")}
            </time>
          ) : (
            <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
              —
            </span>
          );
        },
      },
      {
        id: "action",
        header: () => <div className="text-right">操作</div>,
        size: 148,
        meta: {
          headerClassName: "w-36 text-right whitespace-nowrap",
          cellClassName: "w-36 text-right align-middle whitespace-nowrap",
        },
        cell: ({ row }) => {
          const record = row.original;
          const isMock = record.id < 0;
          return (
            <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap opacity-85 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-[var(--ws-control-height-sm)] rounded-sm px-2 text-xs font-medium text-primary hover:bg-primary-soft hover:text-primary-hover"
                disabled={isMock}
                title="管理题目与设置"
                aria-label={`管理测评 ${record.title}`}
                onClick={() =>
                  void navigate(`/admin/assessment/${record.id}/questions`)
                }
              >
                题库
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-[var(--ws-control-height-sm)] rounded-sm px-2 text-xs font-medium text-text-secondary hover:bg-[var(--ws-color-info-soft)] hover:text-[var(--ws-color-info)]"
                disabled={isMock}
                title="查看答题统计"
                aria-label={`查看测评 ${record.title} 统计`}
                onClick={() =>
                  void navigate(`/admin/assessment/${record.id}/statistics`)
                }
              >
                统计
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] rounded-sm p-0 text-text-secondary hover:bg-error-soft hover:text-destructive"
                disabled={isMock}
                title="删除测评"
                aria-label={`删除测评 ${record.title}`}
                onClick={() => handleDelete(record)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          );
        },
      },
    ],
    [handleDelete, handleToggle, navigate, togglingId],
  );

  const table = useReactTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasActiveFilters =
    Boolean(search) || gradeFilter !== "__all__" || enabledFilter !== "__all__";
  const hasFilterOrInput = hasActiveFilters || Boolean(searchInput);

  const enabledOnPage = useMemo(
    () => items.filter((item) => item.enabled).length,
    [items],
  );
  const disabledOnPage = Math.max(0, items.length - enabledOnPage);
  const totalQuestionsOnPage = useMemo(
    () => items.reduce((sum, item) => sum + (item.question_count || 0), 0),
    [items],
  );
  const totalSessionsOnPage = useMemo(
    () => items.reduce((sum, item) => sum + (item.session_count || 0), 0),
    [items],
  );

  const workspaceToolbar = (
    <>
      <div
        className="ws-c1-stat-inline text-sm"
        role="region"
        aria-label="测评统计概览"
      >
        <span className="ws-c1-stat-chip !items-center">
          <span
            className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary"
            aria-hidden="true"
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
          </span>
          <span>测评配置</span>
          <strong className="!text-primary">{total.toLocaleString("zh-CN")}</strong>
        </span>

        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          <span>本页已启用</span>
          <strong>{enabledOnPage.toLocaleString("zh-CN")}</strong>
        </span>

        <span className="ws-c1-stat-chip !items-center">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              disabledOnPage > 0 ? "bg-warning" : "bg-text-tertiary opacity-40"
            }`}
            aria-hidden="true"
          />
          <span>本页已停用</span>
          <strong
            className={
              disabledOnPage === 0
                ? "!text-[var(--ws-color-text-tertiary)]"
                : undefined
            }
          >
            {disabledOnPage.toLocaleString("zh-CN")}
          </strong>
        </span>

        <span
          className="hidden h-3.5 w-px bg-[var(--ws-color-border)] sm:inline-block"
          aria-hidden="true"
        />

        <span className="ws-c1-stat-chip !items-center">
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-indigo)]"
            aria-hidden="true"
          />
          <span>本页题目数</span>
          <strong>{totalQuestionsOnPage.toLocaleString("zh-CN")}</strong>
        </span>

        <span className="ws-c1-stat-chip !items-center">
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-violet)]"
            aria-hidden="true"
          />
          <span>本页答题人次</span>
          <strong>{totalSessionsOnPage.toLocaleString("zh-CN")}</strong>
        </span>

        {hasActiveFilters ? (
          <div className="ml-auto flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ws-color-indigo-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--ws-color-indigo)]">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ws-color-indigo)]"
                aria-hidden="true"
              />
              <span className="font-mono tabular-nums">
                已筛选 · 共 {total.toLocaleString("zh-CN")} 项
              </span>
            </span>
          </div>
        ) : null}
      </div>

      <AdminFilterBar className="ws-articles-toolbar">
        <div className="ws-articles-toolbar__filters">
          <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none xl:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
            <Input
              aria-label="搜索测评标题、章节或知识点"
              placeholder="搜索标题/章节/知识点"
              className={
                searchInput
                  ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm"
                  : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm"
              }
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleSearchSubmit();
                }
              }}
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="清空搜索关键词"
                onClick={handleClearKeyword}
                className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <Select
            value={gradeFilter}
            onValueChange={(value) => {
              setGradeFilter(value);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger
              className="h-[var(--ws-control-height)] w-[calc(50%-0.25rem)] text-sm sm:w-32"
              aria-label="按年级筛选"
            >
              <SelectValue placeholder="全部年级" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__" className="text-sm">
                全部年级
              </SelectItem>
              {GRADE_OPTIONS.map((grade) => {
                const meta = getGradeBadgeMeta(grade);
                return (
                  <SelectItem key={grade} value={grade} className="text-sm">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClassName}`}
                        aria-hidden="true"
                      />
                      <span>{grade}</span>
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>

          <Select
            value={enabledFilter}
            onValueChange={(value) => {
              setEnabledFilter(value);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger
              className="h-[var(--ws-control-height)] w-[calc(50%-0.25rem)] text-sm sm:w-32"
              aria-label="按状态筛选"
            >
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__" className="text-sm">
                全部状态
              </SelectItem>
              <SelectItem value="enabled" className="text-sm">
                <span className="inline-flex items-center gap-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
                  <span>已启用</span>
                </span>
              </SelectItem>
              <SelectItem value="disabled" className="text-sm">
                <span className="inline-flex items-center gap-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-text-tertiary opacity-60" aria-hidden="true" />
                  <span>已停用</span>
                </span>
              </SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            className="h-[var(--ws-control-height)] shrink-0 text-sm"
            onClick={handleSearchSubmit}
          >
            <Search className="h-4 w-4" />
            搜索
          </Button>

          {hasFilterOrInput ? (
            <Button
              type="button"
              variant="ghost"
              className="h-[var(--ws-control-height)] px-2.5 text-sm text-text-secondary hover:text-primary"
              onClick={handleClearSearch}
            >
              清空筛选
            </Button>
          ) : null}
        </div>

        <div className="ws-articles-toolbar__actions">
          <Button
            type="button"
            variant="outline"
            className="h-[var(--ws-control-height)] shrink-0 text-sm"
            onClick={handleRefresh}
            disabled={isFetching}
          >
            {isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RotateCcw className="h-4 w-4" />
            )}
            刷新
          </Button>
          <Button
            type="button"
            className="h-[var(--ws-control-height)] shrink-0 text-sm"
            onClick={openCreateModal}
          >
            <Plus className="h-4 w-4" />
            新建测评
          </Button>
        </div>
      </AdminFilterBar>
    </>
  );

  const noResultsDescription = (
    <div className="flex flex-col items-center gap-2.5">
      <span>未找到匹配的测评配置，试试调整筛选条件或搜索关键词</span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-1"
        onClick={handleClearSearch}
      >
        清空筛选
      </Button>
    </div>
  );

  return (
    <AdminPage scrollable={false}>
      <AdminTablePanel
        ariaLabel="测评配置列表"
        filters={workspaceToolbar}
        loading={isLoading}
        error={isError}
        errorDescription="无法加载测评列表"
        onRetry={() => void refetch()}
        noResults={hasActiveFilters && items.length === 0}
        noResultsDescription={noResultsDescription}
        isEmpty={!hasActiveFilters && items.length === 0}
        emptyDescription="暂无测评配置，创建第一份测评开始出题与诊断"
        emptyAction={
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            新建测评
          </Button>
        }
        pagination={
          !isError && total > 0 ? (
            <DataTablePagination
              currentPage={currentPage}
              totalPages={totalPages}
              total={total}
              pageSize={pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              onPageChange={(page, size) => {
                if (size && size !== pageSize) {
                  setPageSize(size);
                  setCurrentPage(1);
                  return;
                }
                setCurrentPage(Math.max(1, Math.min(totalPages, page)));
              }}
            />
          ) : undefined
        }
      >
        <DataTable
          table={table}
          tableClassName="min-w-[62rem]"
          getRowClassName={() => "group"}
        />
      </AdminTablePanel>

      <Dialog
        open={createOpen}
        onOpenChange={(next) => {
          if (!next) {
            closeCreateModal();
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-3.5">
            <DialogTitle className="text-xl font-semibold text-text-base">
              新建测评
            </DialogTitle>
            <DialogDescription className="text-sm text-text-secondary">
              配置测评基础信息，创建后将自动跳转至题目与详细设置页面。
            </DialogDescription>
          </DialogHeader>
          <Form {...createForm}>
            <form
              className="space-y-4"
              onSubmit={createForm.handleSubmit(handleCreate)}
            >
              <FormField
                control={createForm.control}
                name="title"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="text-sm font-medium text-text-base">
                      测评标题
                      <span className="ml-0.5 text-destructive" aria-hidden="true">
                        *
                      </span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="如：Python循环结构课堂检测"
                        maxLength={200}
                        className="h-[var(--ws-control-height)] text-sm"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                <FormField
                  control={createForm.control}
                  name="grade"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-sm font-medium text-text-base">
                        年级
                        <span className="ml-1 text-xs font-normal text-[var(--ws-color-text-tertiary)]">
                          (选填)
                        </span>
                      </FormLabel>
                      <Select
                        value={field.value || "__none__"}
                        onValueChange={(value) =>
                          field.onChange(value === "__none__" ? "" : value)
                        }
                      >
                        <FormControl>
                          <SelectTrigger className="h-[var(--ws-control-height)] text-sm">
                            <SelectValue placeholder="选择年级" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="__none__" className="text-sm">
                            不设置
                          </SelectItem>
                          {GRADE_OPTIONS.map((grade) => (
                            <SelectItem key={grade} value={grade} className="text-sm">
                              {grade}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={createForm.control}
                  name="agent_id"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-sm font-medium text-text-base">
                        智能体
                        <span className="ml-0.5 text-destructive" aria-hidden="true">
                          *
                        </span>
                      </FormLabel>
                      <Select
                        value={field.value || "__none__"}
                        onValueChange={(value) =>
                          field.onChange(value === "__none__" ? "" : value)
                        }
                        disabled={agentsLoading}
                      >
                        <FormControl>
                          <SelectTrigger className="h-[var(--ws-control-height)] text-sm">
                            <SelectValue
                              placeholder={agentsLoading ? "加载智能体中..." : "选择智能体"}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="__none__" className="text-sm">
                            请选择
                          </SelectItem>
                          {agents.map((agent) => (
                            <SelectItem
                              key={agent.id}
                              value={String(agent.id)}
                              className="text-sm"
                            >
                              {agent.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={createForm.control}
                name="knowledge_points"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="text-sm font-medium text-text-base">
                      知识点
                      <span className="ml-1 text-xs font-normal text-[var(--ws-color-text-tertiary)]">
                        (选填)
                      </span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="如：for循环、while循环、递归"
                        className="h-[var(--ws-control-height)] text-sm"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      用逗号、顿号或空格分隔，创建后可在题库页继续细化
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-[var(--ws-control-height)] text-sm"
                  onClick={closeCreateModal}
                  disabled={createForm.formState.isSubmitting}
                >
                  取消
                </Button>
                <Button
                  type="submit"
                  className="h-[var(--ws-control-height)] text-sm"
                  disabled={createForm.formState.isSubmitting}
                >
                  {createForm.formState.isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  创建
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="确认删除测评"
        description={
          deleteTarget
            ? `确定要删除测评「${deleteTarget.title}」吗？将同时删除关联的题目、答题记录和画像，此操作不可恢复。`
            : ""
        }
        confirmText="删除"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={executeDelete}
      />
    </AdminPage>
  );
};

export default AdminAssessment;
