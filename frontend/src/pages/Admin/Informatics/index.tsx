import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAdminSSE } from "@hooks/useAdminSSE";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  FileCode2,
  GitBranch,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AdminFilterBar, AdminPage, AdminTablePanel } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { githubSyncApi, typstCategoriesApi, typstNotesApi } from "@services";
import type {
  GithubSyncRun,
  GithubSyncSettings,
  GithubSyncTaskStatus,
  TypstCategoryListItem,
  TypstNoteListItem,
} from "@services";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogFooter,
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
import { Switch } from "@/components/ui/switch";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import useAuth from "@hooks/useAuth";
import {
  resolveMassDeleteConfirmation,
  resolveSyncTargetFromForm,
  resolveSyncTargetFromSettings,
} from "./massDeleteManifest";

const FILTER_ALL = "__all__";

const CATEGORY_TONES = [
  { pill: "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]", dot: "bg-[var(--ws-color-indigo)]" },
  { pill: "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]", dot: "bg-[var(--ws-color-violet)]" },
  { pill: "bg-primary-soft text-primary", dot: "bg-primary" },
  { pill: "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]", dot: "bg-[var(--ws-color-info)]" },
  { pill: "bg-warning-soft text-warning", dot: "bg-warning" },
] as const;

const getCategoryTone = (path: string) => {
  let hash = 0;
  for (let i = 0; i < path.length; i += 1) hash = (hash * 31 + path.charCodeAt(i)) >>> 0;
  return CATEGORY_TONES[hash % CATEGORY_TONES.length];
};

const formatDateTime = (raw?: string | null): string => {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type SyncFormState = {
  repo_url: string;
  branch: string;
  token: string;
  enabled: boolean;
  interval_hours: number;
  delete_mode: "unpublish" | "soft_delete";
};

interface ValidationErrorItem {
  msg?: unknown;
}

/** 安全提取错误信息（防止 FastAPI 422 返回对象数组导致 React 崩溃） */
const extractErrorMsg = (e: unknown, fallback = "操作失败"): string => {
  const err = e as { response?: { data?: { detail?: unknown } }; message?: string };
  const detail = err.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((d: string | ValidationErrorItem) => {
      if (typeof d === "string") return d;
      return String(d?.msg || JSON.stringify(d));
    }).join("; ");
  }
  if (detail && typeof detail === "object") {
    const obj = detail as { message?: unknown; msg?: unknown };
    if (typeof obj.message === "string" && obj.message.trim()) return obj.message;
    if (typeof obj.msg === "string" && obj.msg.trim()) return obj.msg;
  }
  return err.message || fallback;
};

const clampPercent = (value?: number) => {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
};

const AdminInformatics: React.FC = () => {
  const auth = useAuth();
  const canManageGithubSync = auth.isAdmin();
  const [loading, setLoading] = useState(false);
  const [publishingIds, setPublishingIds] = useState<Set<number>>(new Set());
  const [items, setItems] = useState<TypstNoteListItem[]>([]);
  const [categories, setCategories] = useState<TypstCategoryListItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [titleKeyword, setTitleKeyword] = useState<string>("");

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncSaving, setSyncSaving] = useState(false);
  const [syncTriggering, setSyncTriggering] = useState(false);
  const [syncRecompileTriggering, setSyncRecompileTriggering] = useState(false);
  const [syncSettings, setSyncSettings] = useState<GithubSyncSettings | null>(null);
  const [lastRun, setLastRun] = useState<GithubSyncRun | null>(null);
  const [syncTaskId, setSyncTaskId] = useState<string>("");
  const [syncTaskStatus, setSyncTaskStatus] = useState<GithubSyncTaskStatus | null>(null);
  const [confirmState, setConfirmState] = useState<{ message: string; onOk: () => void } | null>(null);
  const [syncResultShownTaskId, setSyncResultShownTaskId] = useState<string>("");
  const [syncResultOpen, setSyncResultOpen] = useState(false);
  const [syncResultTitle, setSyncResultTitle] = useState("");
  const [syncResultDetail, setSyncResultDetail] = useState("");

  const [syncForm, setSyncForm] = useState<SyncFormState>({
    repo_url: "",
    branch: "main",
    token: "",
    enabled: false,
    interval_hours: 48,
    delete_mode: "unpublish",
  });
  const syncTaskRunning = Boolean(syncTaskId) || Boolean(syncTaskStatus && !syncTaskStatus.ready);
  const massDeleteConfirm = useMemo(
    () =>
      resolveMassDeleteConfirmation({
        lastRun,
        syncSettings,
        syncForm,
        syncTaskStatus,
      }),
    [lastRun, syncSettings, syncForm, syncTaskStatus],
  );
  const pendingDeletePaths = massDeleteConfirm.pendingDeletePaths;
  const pendingDeleteToken = massDeleteConfirm.pendingDeleteToken;
  const currentTriggerTarget = useMemo(
    () =>
      resolveSyncTargetFromForm(syncForm.repo_url, syncForm.branch) ??
      resolveSyncTargetFromSettings(syncSettings),
    [syncForm.repo_url, syncForm.branch, syncSettings],
  );

  const openSyncResult = useCallback((title: string, detail: string) => {
    setSyncResultTitle(title);
    setSyncResultDetail(detail);
    setSyncResultOpen(true);
  }, []);

  const loadSync = useCallback(
    async (syncFormMode = true) => {
      setSyncLoading(true);
      try {
        const [settingsRes, runs] = await Promise.all([
          githubSyncApi.getSettings(),
          githubSyncApi.listRuns(1),
        ]);
        setSyncSettings(settingsRes);
        setLastRun((runs || [])[0] || null);
        if (syncFormMode) {
          setSyncForm({
            repo_url: settingsRes.repo_url || "",
            branch: settingsRes.branch || "main",
            token: "",
            enabled: Boolean(settingsRes.enabled),
            interval_hours: settingsRes.interval_hours || 48,
            delete_mode: settingsRes.delete_mode || "unpublish",
          });
        }
      } catch (e: unknown) {
        showMessage.error(extractErrorMsg(e, "加载 GitHub 同步配置失败"));
      } finally {
        setSyncLoading(false);
      }
    },
    [],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await typstNotesApi.list({ limit: 100 });
      setItems(res || []);
      try {
        const cats = await typstCategoriesApi.list();
        setCategories(cats || []);
      } catch {
        setCategories([]);
      }
    } catch (e: unknown) {
      showMessage.error(extractErrorMsg(e, "加载 Typst 笔记失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canManageGithubSync) return;
    let cancelled = false;
    void githubSyncApi
      .listRuns(1)
      .then((runs) => {
        if (!cancelled) setLastRun((runs || [])[0] || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canManageGithubSync]);

  useAdminSSE("informatics_changed", load);

  useEffect(() => {
    if (syncModalOpen && canManageGithubSync) {
      void loadSync();
    }
  }, [syncModalOpen, canManageGithubSync, loadSync]);

  useEffect(() => {
    if (!canManageGithubSync || !syncModalOpen || !syncTaskId) return;
    let stopped = false;
    const tick = async () => {
      try {
        const [taskStatus] = await Promise.all([
          githubSyncApi.getTaskStatus(syncTaskId),
          loadSync(false),
        ]);
        if (stopped) return;
        setSyncTaskStatus(taskStatus);
        if (taskStatus.ready) {
          setSyncTaskId("");
          await loadSync(false);
        }
      } catch {
        return;
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [canManageGithubSync, syncModalOpen, syncTaskId, loadSync]);

  useEffect(() => {
    const completedTaskId = syncTaskStatus?.task_id || syncTaskId;
    if (!completedTaskId || !syncTaskStatus?.ready || syncResultShownTaskId === completedTaskId) return;
    const created = syncTaskStatus.created_paths || [];
    const updated = syncTaskStatus.updated_paths || [];
    const deleted = syncTaskStatus.deleted_paths || [];
    const failed = syncTaskStatus.compile_failed || [];
    const compiledCount = (syncTaskStatus.compiled_note_ids || []).length;
    const pathPreview = (arr: string[]) => arr.slice(0, 8).join("\n");
    const lines: string[] = [
      `新增：${created.length} 个`,
      `更新：${updated.length} 个`,
      `删除：${deleted.length} 个`,
      `已编译：${compiledCount} 个`,
      `编译失败：${failed.length} 个`,
    ];
    if (created.length > 0) lines.push(`\n新增文件：\n${pathPreview(created)}`);
    if (updated.length > 0) lines.push(`\n更新文件：\n${pathPreview(updated)}`);
    if (deleted.length > 0) lines.push(`\n删除文件：\n${pathPreview(deleted)}`);
    if (failed.length > 0) {
      lines.push(
        `\n编译失败：\n${failed
          .slice(0, 5)
          .map((x) => `${x.path || "-"}: ${x.error || "编译失败"}`)
          .join("\n")}`,
      );
    }
    openSyncResult(
      syncTaskStatus.successful ? "同步完成" : "同步结束（有失败）",
      lines.join("\n"),
    );
    setSyncResultShownTaskId(completedTaskId);
  }, [syncTaskId, syncTaskStatus, syncResultShownTaskId, openSyncResult]);

  const openEditor = useCallback((url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  }, []);

  const displayedItems = useMemo(() => {
    const kw = titleKeyword.trim().toLowerCase();
    const filtered = categoryFilter
      ? (items || []).filter((x) => (x.category_path || "") === categoryFilter)
      : items || [];
    const searched = kw
      ? filtered.filter((x) =>
          String(x.title || "")
            .toLowerCase()
            .includes(kw),
        )
      : filtered;
    return [...searched].sort((a, b) => {
      const byTitle = String(a.title || "").localeCompare(String(b.title || ""), "en", {
        numeric: true,
        sensitivity: "base",
      });
      if (byTitle !== 0) return byTitle;
      return new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
    });
  }, [items, categoryFilter, titleKeyword]);

  const totalPages = Math.max(1, Math.ceil(displayedItems.length / pageSize));
  const pagedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return displayedItems.slice(start, start + pageSize);
  }, [displayedItems, page, pageSize]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const publishedCount = useMemo(() => (items || []).filter((x) => x.published).length, [items]);
  const compiledCount = useMemo(() => (items || []).filter((x) => Boolean(x.compiled_at)).length, [items]);

  const columns = useMemo<ColumnDef<TypstNoteListItem>[]>(
    () => [
      {
        id: "title",
        header: "讲义标题",
        accessorKey: "title",
        cell: ({ row }) => {
          const published = !!row.original.published;
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] ring-1 ring-inset ring-[var(--ws-color-border-secondary)] ${
                  published
                    ? "bg-primary-soft text-primary"
                    : "bg-warning-soft text-warning"
                }`}
                aria-hidden="true"
              >
                <FileCode2 className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => openEditor(`/admin/informatics/editor/${row.original.id}`)}
                  className="block max-w-[26rem] truncate text-left font-medium text-text-base transition-colors hover:text-primary"
                >
                  {row.original.title}
                </button>
              </div>
            </div>
          );
        },
      },
      {
        id: "category",
        header: "分类",
        size: 240,
        meta: { className: "w-60" },
        cell: ({ row }) => {
          const cat = row.original.category_path;
          if (!cat) {
            return <Badge variant="neutral">未分类</Badge>;
          }
          const tone = getCategoryTone(String(cat));
          return (
            <span
              className={`inline-flex max-w-[14.5rem] items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${tone.pill}`}
              title={String(cat)}
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
              <span className="truncate">{String(cat)}</span>
            </span>
          );
        },
      },
      {
        id: "published",
        header: "发布状态",
        size: 124,
        meta: { className: "w-32" },
        cell: ({ row }) => {
          const record = row.original;
          const checked = !!record.published;
          const publishing = publishingIds.has(record.id);
          return (
            <div className="flex items-center gap-2">
              <Switch
                aria-label={`${record.title}发布状态`}
                checked={checked}
                disabled={publishing}
                onCheckedChange={async (val) => {
                  const prev = !!record.published;
                  const needsCompile = val && !record.compiled_at;
                  let compiledAtNext = record.compiled_at;
                  setItems((list) =>
                    list.map((it) => (it.id === record.id ? { ...it, published: val } : it)),
                  );
                  setPublishingIds((s) => new Set(s).add(record.id));
                  try {
                    if (needsCompile) {
                      try {
                        await typstNotesApi.compilePdf(record.id);
                        compiledAtNext = new Date().toISOString();
                      } catch {
                        setItems((list) =>
                          list.map((it) => (it.id === record.id ? { ...it, published: prev } : it)),
                        );
                        showMessage.warning("自动编译 PDF 失败，暂未发布，请打开编辑器修复 Typst 语法后重试");
                        return;
                      }
                    }
                    const updated = await typstNotesApi.update(record.id, {
                      published: val,
                    });
                    setItems((list) =>
                      list.map((it) =>
                        it.id === record.id
                          ? {
                              ...it,
                              published: !!updated.published,
                              updated_at: updated.updated_at,
                              compiled_at: updated.compiled_at ?? compiledAtNext ?? it.compiled_at,
                            }
                          : it,
                      ),
                    );
                    showMessage.success(val ? (needsCompile ? "已编译并发布" : "已发布") : "已停用");
                  } catch (e: unknown) {
                    setItems((list) =>
                      list.map((it) =>
                        it.id === record.id
                          ? { ...it, published: prev, compiled_at: compiledAtNext ?? it.compiled_at }
                          : it,
                      ),
                    );
                    showMessage.error(extractErrorMsg(e, "切换发布状态失败"));
                  } finally {
                    setPublishingIds((s) => {
                      const next = new Set(s);
                      next.delete(record.id);
                      return next;
                    });
                  }
                }}
              />
              {publishing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-text-tertiary" />
              ) : (
                <span className={checked ? "text-xs font-medium text-primary" : "text-xs text-text-tertiary"}>
                  {checked ? "已发布" : "草稿"}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "status",
        header: "编译",
        size: 110,
        meta: { className: "w-28" },
        cell: ({ row }) =>
          row.original.compiled_at ? (
            <Badge variant="info" className="gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-info)]" aria-hidden="true" />
              已编译
            </Badge>
          ) : (
            <Badge variant="neutral">未编译</Badge>
          ),
      },
      {
        id: "updated_at",
        header: "更新时间",
        size: 164,
        meta: { className: "w-40 font-mono text-xs text-text-tertiary tabular-nums" },
        cell: ({ row }) => formatDateTime(row.original.updated_at),
      },
      {
        id: "action",
        header: () => <div className="text-right">操作</div>,
        size: 100,
        meta: { className: "w-24 text-right" },
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="编辑笔记"
              aria-label={`编辑 ${row.original.title}`}
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
              onClick={() => openEditor(`/admin/informatics/editor/${row.original.id}`)}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              title="删除笔记"
              aria-label={`删除 ${row.original.title}`}
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-error-soft hover:text-destructive"
              onClick={() => {
                setConfirmState({ message: `确认删除「${row.original.title}」？`, onOk: async () => {
                  try {
                    await typstNotesApi.remove(row.original.id);
                    showMessage.success("已删除");
                    await load();
                  } catch (e: unknown) {
                    showMessage.error(extractErrorMsg(e, "删除失败"));
                  }
                }});
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [load, openEditor, publishingIds],
  );

  const table = useReactTable({
    data: pagedItems,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const validateSyncForm = (fields?: Array<keyof SyncFormState>) => {
    const checkAll = !fields || fields.length === 0;
    const should = (key: keyof SyncFormState) => checkAll || fields.includes(key);
    if (should("repo_url") && !syncForm.repo_url.trim()) {
      showMessage.warning("请输入仓库地址");
      return false;
    }
    if (should("branch") && !syncForm.branch.trim()) {
      showMessage.warning("请输入分支");
      return false;
    }
    if (should("interval_hours")) {
      const hours = Number(syncForm.interval_hours || 0);
      if (!Number.isFinite(hours) || hours < 1 || hours > 24 * 30) {
        showMessage.warning("同步周期需在 1-720 小时之间");
        return false;
      }
    }
    return true;
  };

  const formatSyncStatusLabel = (status?: string | null) => {
    if (!status) return "暂无";
    if (status.includes("success")) return "同步成功";
    if (status.includes("failed")) return "同步失败";
    if (status.startsWith("queued:")) return "排队中";
    if (status.includes("running")) return "同步中";
    return status;
  };

  const hasActiveFilters = Boolean(categoryFilter || titleKeyword.trim());

  return (
    <>
    <AdminPage scrollable={false}>
      {/* C1 去卡片一体化顶部摘要条（右侧集成 GitHub 同步状态） */}
      <div className="ws-c1-stat-inline">
        <span className="ws-c1-stat-chip !items-center">
          <span
            className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary"
            aria-hidden="true"
          >
            <FileCode2 className="h-3.5 w-3.5" />
          </span>
          <span>讲义总数</span>
          <strong className="!text-primary">{items.length.toLocaleString("zh-CN")}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          <span>已发布</span>
          <strong>{publishedCount.toLocaleString("zh-CN")}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-info)]" aria-hidden="true" />
          <span>已编译</span>
          <strong>{compiledCount.toLocaleString("zh-CN")}</strong>
        </span>
        {categories.length > 0 ? (
          <span className="ws-c1-stat-chip !items-center">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-violet)]" aria-hidden="true" />
            <span>分类</span>
            <strong>{categories.length.toLocaleString("zh-CN")}</strong>
          </span>
        ) : null}

        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
          {hasActiveFilters ? (
            <span className="font-mono text-text-tertiary tabular-nums">
              已匹配 {displayedItems.length} / {items.length} 篇
            </span>
          ) : null}
          {hasActiveFilters && canManageGithubSync && (lastRun || syncTaskRunning) ? (
            <span
              className="h-3.5 w-px bg-[var(--ws-color-border-secondary)]"
              aria-hidden="true"
            />
          ) : null}
          {canManageGithubSync && (lastRun || syncTaskRunning) ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-text-secondary">
                <GitBranch className="h-3.5 w-3.5 text-text-tertiary" aria-hidden="true" />
                <span>GitHub 同步</span>
              </span>
              <Badge
                variant={
                  syncTaskRunning
                    ? "info"
                    : lastRun?.status?.includes("success")
                      ? "success"
                      : lastRun?.status?.includes("failed")
                        ? "danger"
                        : "neutral"
                }
              >
                {syncTaskRunning ? "同步中" : formatSyncStatusLabel(lastRun?.status)}
              </Badge>
              {lastRun ? (
                <span className="hidden font-mono text-text-tertiary tabular-nums xl:inline">
                  +{lastRun.created_count ?? 0} / ~{lastRun.updated_count ?? 0} / -{lastRun.deleted_count ?? 0}
                </span>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-[var(--ws-control-height-sm)] px-2 text-xs text-primary hover:bg-primary-soft hover:text-primary"
                onClick={() => setSyncModalOpen(true)}
              >
                同步详情
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <AdminTablePanel
        ariaLabel="信息学笔记列表"
        loading={loading}
        isEmpty={items.length === 0}
        emptyDescription="暂无笔记数据"
        noResults={items.length > 0 && displayedItems.length === 0}
        noResultsDescription="没有匹配的笔记，请调整分类或搜索关键词"
        filters={
          <AdminFilterBar className="w-full justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56 xl:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
                <Input
                  aria-label="搜索笔记标题"
                  value={titleKeyword}
                  placeholder="搜索笔记标题..."
                  className={
                    titleKeyword
                      ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm"
                      : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm"
                  }
                  onChange={(e) => {
                    setTitleKeyword(e.target.value);
                    setPage(1);
                  }}
                />
                {titleKeyword ? (
                  <button
                    type="button"
                    aria-label="清空搜索关键词"
                    onClick={() => {
                      setTitleKeyword("");
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <Select
                value={categoryFilter || FILTER_ALL}
                onValueChange={(v) => {
                  setCategoryFilter(v === FILTER_ALL ? "" : v);
                  setPage(1);
                }}
              >
                <SelectTrigger className="h-[var(--ws-control-height)] w-full text-sm sm:w-52" aria-label="按分类筛选">
                  <SelectValue placeholder="全部分类" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={FILTER_ALL}>全部分类</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.path} value={c.path}>
                      {c.path}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-[var(--ws-control-height)] px-2.5 text-sm text-text-secondary hover:text-primary"
                  aria-label="重置筛选"
                  title="重置筛选"
                  onClick={() => {
                    setCategoryFilter("");
                    setTitleKeyword("");
                    setPage(1);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  重置
                </Button>
              ) : null}
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              {canManageGithubSync ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-[var(--ws-control-height)]"
                  onClick={() => setSyncModalOpen(true)}
                >
                  <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                  GitHub 同步
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="h-[var(--ws-control-height)]"
                onClick={() => void load()}
                disabled={loading}
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                刷新
              </Button>
              <Button
                type="button"
                className="h-[var(--ws-control-height)]"
                onClick={() => openEditor("/admin/informatics/editor/new")}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                新建笔记
              </Button>
            </div>
          </AdminFilterBar>
        }
        pagination={
          displayedItems.length > 0 ? (
            <DataTablePagination
              currentPage={Math.max(1, page)}
              totalPages={Math.max(1, totalPages)}
              total={displayedItems.length}
              pageSize={pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              onPageChange={(nextPage, nextPageSize) => {
                if (nextPageSize && nextPageSize !== pageSize) {
                  setPageSize(nextPageSize);
                  setPage(1);
                  return;
                }
                setPage(Math.max(1, Math.min(Math.max(1, totalPages), nextPage)));
              }}
            />
          ) : null
        }
      >
        <DataTable
          table={table}
          tableClassName="min-w-[54rem]"
          tableScrollContainer={false}
          stickyHeader
        />
      </AdminTablePanel>

      {canManageGithubSync ? (
      <Dialog open={syncModalOpen} onOpenChange={setSyncModalOpen}>
        <DialogContent className="sm:max-w-[48.75rem]">
          <DialogHeader>
            <DialogTitle>GitHub 同步配置</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="github-sync-repo-url" className="text-sm font-medium text-text-base">
                GitHub 仓库地址
              </label>
              <Input
                id="github-sync-repo-url"
                value={syncForm.repo_url}
                placeholder="https://github.com/shuhao0727/2-My-notes"
                onChange={(e) =>
                  setSyncForm((prev) => ({ ...prev, repo_url: e.target.value }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="github-sync-branch" className="text-sm font-medium text-text-base">
                  分支
                </label>
                <Input
                  id="github-sync-branch"
                  value={syncForm.branch}
                  placeholder="main"
                  onChange={(e) =>
                    setSyncForm((prev) => ({ ...prev, branch: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="github-sync-interval" className="text-sm font-medium text-text-base">
                  同步周期（小时）
                </label>
                <Input
                  id="github-sync-interval"
                  type="number"
                  min={1}
                  max={24 * 30}
                  value={String(syncForm.interval_hours)}
                  onChange={(e) =>
                    setSyncForm((prev) => ({
                      ...prev,
                      interval_hours: Number(e.target.value || 0),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="github-sync-enabled" className="text-sm font-medium text-text-base">
                  启用定时
                </label>
                <div className="flex h-[var(--ws-control-height)] items-center justify-between rounded-sm border border-border bg-surface px-3">
                  <span className="text-xs text-text-secondary">
                    {syncForm.enabled ? "开启" : "关闭"}
                  </span>
                  <Switch
                    id="github-sync-enabled"
                    checked={syncForm.enabled}
                    onCheckedChange={(checked) =>
                      setSyncForm((prev) => ({ ...prev, enabled: checked }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5 text-xs leading-relaxed text-text-secondary">
              对账规则：只读同步 GitHub（不写回）。GitHub 删除的章节自动清理；后台编辑过的笔记转为手工维护，后台删除的记为本地屏蔽不再同步。
            </div>

            <div className="space-y-1.5">
              <label htmlFor="github-sync-token" className="text-sm font-medium text-text-base">
                {`GitHub Token${syncSettings?.token_masked ? `（已保存：${syncSettings.token_masked}）` : ""}`}
              </label>
              <Input
                id="github-sync-token"
                type="password"
                value={syncForm.token}
                placeholder="留空表示不修改已保存 Token"
                onChange={(e) =>
                  setSyncForm((prev) => ({ ...prev, token: e.target.value }))
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
              <Button
                type="button"
                variant="outline"
                className="h-[var(--ws-control-height)]"
                disabled={syncLoading}
                onClick={() => void loadSync()}
              >
                {syncLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                刷新状态
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-[var(--ws-control-height)]"
                disabled={syncSaving}
                onClick={async () => {
                  if (!validateSyncForm()) return;
                  setSyncSaving(true);
                  try {
                    const saved = await githubSyncApi.saveSettings({
                      repo_url: syncForm.repo_url.trim(),
                      branch: syncForm.branch.trim(),
                      token: syncForm.token.trim() || undefined,
                      enabled: syncForm.enabled,
                      interval_hours: Number(syncForm.interval_hours || 48),
                      delete_mode: syncForm.delete_mode,
                    });
                    setSyncSettings(saved);
                    setSyncForm((prev) => ({ ...prev, token: "" }));
                    showMessage.success("配置已保存");
                  } catch (e: unknown) {
                    showMessage.error(extractErrorMsg(e, "保存失败"));
                  } finally {
                    setSyncSaving(false);
                  }
                }}
              >
                {syncSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                保存配置
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-[var(--ws-control-height)]"
                onClick={async () => {
                  if (!validateSyncForm(["repo_url", "branch"])) return;
                  const token = syncForm.token.trim();
                  if (!token && !syncSettings?.token_configured) {
                    showMessage.warning("请先输入 Token 或先保存过 Token");
                    return;
                  }
                  try {
                    await githubSyncApi.testConnection({
                      repo_url: syncForm.repo_url.trim(),
                      branch: syncForm.branch.trim(),
                      token: token || "__use_saved_token__",
                    });
                    showMessage.success("连接成功");
                  } catch (e: unknown) {
                    showMessage.error(extractErrorMsg(e, "连接失败"));
                  }
                }}
              >
                测试连接
              </Button>
              <Button
                type="button"
                className="h-[var(--ws-control-height)]"
                disabled={syncTriggering || syncTaskRunning}
                onClick={async () => {
                  setSyncResultShownTaskId("");
                  setSyncTriggering(true);
                  setSyncTaskStatus({
                    task_id: "__local__",
                    state: "PROGRESS",
                    ready: false,
                    successful: false,
                    progress_percent: 10,
                    progress_done: 0,
                    progress_total: 1,
                    progress_phase: "sync",
                    progress_current: "正在同步...",
                    created_paths: [],
                    updated_paths: [],
                    deleted_paths: [],
                    compiled_note_ids: [],
                    compile_failed: [],
                  });
                  try {
                    const run = await githubSyncApi.trigger(
                      false,
                      false,
                      false,
                      undefined,
                      undefined,
                      currentTriggerTarget,
                    );
                    setLastRun(run);
                    const taskId =
                      run.task_id ||
                      (run.status?.startsWith("queued:")
                        ? run.status.split("queued:")[1]
                        : "");
                    if (taskId) {
                      setSyncTaskId(taskId);
                      setSyncTaskStatus(null);
                    } else {
                      setSyncTaskStatus({
                        task_id: "__local__",
                        state: "SUCCESS",
                        ready: true,
                        successful: run.status === "success",
                        progress_percent: 100,
                        progress_done: 1,
                        progress_total: 1,
                        progress_phase: "done",
                        progress_current: "",
                        created_paths: [],
                        updated_paths: [],
                        deleted_paths: [],
                        compiled_note_ids: [],
                        compile_failed: [],
                      });
                      openSyncResult(
                        "同步完成",
                        `新增 ${run.created_count}，更新 ${run.updated_count}，删除 ${run.deleted_count}，跳过 ${run.skipped_count}`,
                      );
                    }
                    await load();
                    await loadSync(false);
                  } catch (e: unknown) {
                    setSyncTaskStatus(null);
                    await loadSync(false);
                    showMessage.error(extractErrorMsg(e, "触发同步失败"));
                  } finally {
                    setSyncTriggering(false);
                  }
                }}
              >
                {syncTriggering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                立即同步
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-[var(--ws-control-height)]"
                disabled={syncRecompileTriggering || syncTaskRunning}
                onClick={async () => {
                  setSyncResultShownTaskId("");
                  setSyncRecompileTriggering(true);
                  setSyncTaskStatus({
                    task_id: "__local__",
                    state: "PROGRESS",
                    ready: false,
                    successful: false,
                    progress_percent: 10,
                    progress_done: 0,
                    progress_total: 1,
                    progress_phase: "recompile",
                    progress_current: "正在重新编译...",
                    created_paths: [],
                    updated_paths: [],
                    deleted_paths: [],
                    compiled_note_ids: [],
                    compile_failed: [],
                  });
                  try {
                    const run = await githubSyncApi.trigger(
                      false,
                      true,
                      false,
                      undefined,
                      undefined,
                      currentTriggerTarget,
                    );
                    setLastRun(run);
                    const taskId =
                      run.task_id ||
                      (run.status?.startsWith("queued:")
                        ? run.status.split("queued:")[1]
                        : "");
                    if (taskId) {
                      setSyncTaskId(taskId);
                      setSyncTaskStatus(null);
                    } else {
                      setSyncTaskStatus({
                        task_id: "__local__",
                        state: "SUCCESS",
                        ready: true,
                        successful: run.status === "success",
                        progress_percent: 100,
                        progress_done: 1,
                        progress_total: 1,
                        progress_phase: "done",
                        progress_current: "",
                        created_paths: [],
                        updated_paths: [],
                        deleted_paths: [],
                        compiled_note_ids: [],
                        compile_failed: [],
                      });
                      openSyncResult(
                        "重新编译完成",
                        `新增 ${run.created_count}，更新 ${run.updated_count}，删除 ${run.deleted_count}，跳过 ${run.skipped_count}`,
                      );
                    }
                    await loadSync(false);
                  } catch (e: unknown) {
                    setSyncTaskStatus(null);
                    await loadSync(false);
                    showMessage.error(extractErrorMsg(e, "触发全部重新编译失败"));
                  } finally {
                    setSyncRecompileTriggering(false);
                  }
                }}
              >
                {syncRecompileTriggering ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                全部重新编译
              </Button>
            </div>

            <div className="border-t border-[var(--ws-color-border-secondary)] pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-text-base">最近同步状态</span>
                  <Badge
                    variant={
                      syncTaskRunning ||
                      lastRun?.status?.startsWith("queued:") ||
                      lastRun?.status?.includes("running")
                        ? "info"
                        : lastRun?.status?.includes("success")
                          ? "success"
                          : lastRun?.status?.includes("failed")
                            ? "danger"
                            : "neutral"
                    }
                  >
                    {syncTaskRunning ? "同步中" : formatSyncStatusLabel(lastRun?.status)}
                  </Badge>
                </div>
                {lastRun?.finished_at ? (
                  <span className="font-mono text-xs text-text-tertiary tabular-nums">
                    完成时间：{formatDateTime(lastRun.finished_at)}
                  </span>
                ) : null}
              </div>

              <div className="mt-2.5 grid grid-cols-2 divide-y divide-[var(--ws-color-border-secondary)] border-y border-[var(--ws-color-border-secondary)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-3 py-2 first:pl-0">
                  <div className="text-xs text-text-tertiary">新增</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-primary">
                    {lastRun?.created_count ?? 0}
                  </div>
                </div>
                <div className="px-3 py-2">
                  <div className="text-xs text-text-tertiary">更新</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-text-base">
                    {lastRun?.updated_count ?? 0}
                  </div>
                </div>
                <div className="px-3 py-2">
                  <div className="text-xs text-text-tertiary">删除</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-text-base">
                    {lastRun?.deleted_count ?? 0}
                  </div>
                </div>
                <div className="px-3 py-2">
                  <div className="text-xs text-text-tertiary">跳过</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-text-secondary">
                    {lastRun?.skipped_count ?? 0}
                  </div>
                </div>
              </div>

              {lastRun?.error_summary || (pendingDeletePaths && pendingDeletePaths.length > 0) ? (
                <div className="mt-2.5 space-y-2 text-sm text-destructive">
                  {lastRun?.error_summary ? <div>错误：{lastRun.error_summary}</div> : null}
                  {pendingDeletePaths && pendingDeletePaths.length > 0 ? (
                    <div className="space-y-2">
                      <div className="rounded-md border border-border bg-surface p-2.5 text-xs text-text-secondary">
                        <div className="font-medium text-destructive">
                          当前待删文件清单（共 {pendingDeletePaths.length} 篇
                          {massDeleteConfirm.targetLabel ? ` · 目标 ${massDeleteConfirm.targetLabel}` : ""}
                          {massDeleteConfirm.runId ? ` · 运行 #${massDeleteConfirm.runId}` : ""}）：
                        </div>
                        <ul className="mt-1 max-h-36 space-y-0.5 overflow-auto font-mono break-all">
                          {pendingDeletePaths.map((p) => (
                            <li key={p}>{p}</li>
                          ))}
                        </ul>
                      </div>
                      {!massDeleteConfirm.targetMatched ? (
                        <div className="text-xs text-text-tertiary">
                          当前待删清单的目标仓库/分支或运行记录与当前配置及表单不一致，请先保存配置并重新点击“立即同步”生成最新待删清单。
                        </div>
                      ) : !pendingDeleteToken ? (
                        <div className="text-xs text-text-tertiary">
                          当前待删清单缺少确认令牌，请先重新点击“立即同步”生成最新待删清单。
                        </div>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={syncTriggering || syncTaskRunning || !massDeleteConfirm.canConfirm}
                        onClick={async () => {
                          if (
                            !massDeleteConfirm.canConfirm ||
                            !pendingDeleteToken ||
                            !massDeleteConfirm.runTarget ||
                            !massDeleteConfirm.runId
                          ) {
                            return;
                          }
                          setSyncResultShownTaskId("");
                          setSyncTriggering(true);
                          try {
                            const run = await githubSyncApi.trigger(
                              false,
                              false,
                              true,
                              pendingDeletePaths,
                              pendingDeleteToken,
                              massDeleteConfirm.runTarget,
                              massDeleteConfirm.runId,
                            );
                            setLastRun(run);
                            const taskId =
                              run.task_id ||
                              (run.status?.startsWith("queued:")
                                ? run.status.split("queued:")[1]
                                : "");
                            if (taskId) {
                              setSyncTaskId(taskId);
                              setSyncTaskStatus(null);
                            }
                            await load();
                            await loadSync(false);
                          } catch (e: unknown) {
                            setSyncTaskStatus(null);
                            await loadSync(false);
                            showMessage.error(extractErrorMsg(e, "确认删除同步失败"));
                          } finally {
                            setSyncTriggering(false);
                          }
                        }}
                      >
                        确认删除这 {pendingDeletePaths.length} 篇并继续同步
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {syncTaskStatus ? (
                <div className="mt-3 border-t border-[var(--ws-color-border-secondary)] pt-2.5">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ws-color-border-secondary)]">
                    <div
                      className={
                        syncTaskStatus.state === "FAILURE"
                          ? "h-full bg-[var(--ws-color-error)] transition-all"
                          : syncTaskStatus.ready
                            ? "h-full bg-[var(--ws-color-success)] transition-all"
                            : "h-full bg-[var(--ws-color-info)] transition-all"
                      }
                      style={{ width: `${clampPercent(syncTaskStatus.progress_percent)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 text-xs text-text-tertiary tabular-nums">
                    进度：{syncTaskStatus.progress_done}/{syncTaskStatus.progress_total || "?"}
                    {syncTaskStatus.progress_phase
                      ? ` · 阶段 ${syncTaskStatus.progress_phase}`
                      : ""}
                  </div>
                  {syncTaskStatus.progress_current ? (
                    <div className="mt-1 truncate font-mono text-xs text-text-tertiary">
                      当前文件：{syncTaskStatus.progress_current}
                    </div>
                  ) : null}
                  {syncTaskStatus.error ? (
                    <div className="mt-1 text-xs text-destructive">
                      任务错误：{syncTaskStatus.error}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSyncModalOpen(false)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      ) : null}

      <Dialog open={syncResultOpen} onOpenChange={setSyncResultOpen}>
        <DialogContent className="sm:max-w-[48.75rem]">
          <DialogHeader>
            <DialogTitle>{syncResultTitle || "同步结果"}</DialogTitle>
          </DialogHeader>
          <pre className="max-h-[28.75rem] overflow-auto whitespace-pre-wrap rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] p-3.5 font-mono text-xs leading-relaxed text-text-base">
            {syncResultDetail}
          </pre>
          <DialogFooter>
            <Button type="button" onClick={() => setSyncResultOpen(false)}>
              确定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminPage>

    <ConfirmDialog
      open={confirmState !== null}
      onOpenChange={(open) => { if (!open) setConfirmState(null); }}
      title="确认操作"
      description={confirmState?.message ?? ""}
      confirmText="确认"
      variant="destructive"
      onConfirm={() => { confirmState?.onOk(); setConfirmState(null); }}
    />
    </>
  );
};

export default AdminInformatics;
