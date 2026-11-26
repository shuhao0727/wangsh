/**
 * GamesManager — 游戏资源库后台管理页
 *
 * 路由: /admin/it-technology/games
 * 职责: 管理员对游戏资源的增删改查、上下架、下载日志查看
 * 与前台 /it-technology/games 职责分离：前台纯展示，后台管管理
 */

import React, { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import dayjs from "dayjs";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Gamepad2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AdminPage, AdminTablePanel, AdminFilterBar } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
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
import { useDebounce } from "@hooks/useDebounce";
import type {
  GameResource,
  GameDownloadLog,
} from "@services/it/games";
import { showMessage } from "@/lib/toast";
import { GameUploadModal } from "@pages/ITTechnology/components/GameUploadModal";
import { GameDetailModal } from "@pages/ITTechnology/components/GameDetailModal";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import {
  useAdminITGamesQuery,
  useITGameCategoriesQuery,
  useITGameLogsQuery,
  useITGameMutations,
} from "@hooks/queries/useITGamesQuery";

// 预设分类：与 GameUploadModal 保持一致
const PRESET_CATEGORIES = ["益智", "动作", "冒险", "模拟", "策略", "竞速", "工具", "其它"];
const FILTER_ALL = "__all__";

const CATEGORY_TONES = [
  { pill: "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]", dot: "bg-[var(--ws-color-indigo)]" },
  { pill: "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]", dot: "bg-[var(--ws-color-violet)]" },
  { pill: "bg-primary-soft text-primary", dot: "bg-primary" },
  { pill: "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]", dot: "bg-[var(--ws-color-info)]" },
  { pill: "bg-warning-soft text-warning", dot: "bg-warning" },
  { pill: "bg-success-soft text-success", dot: "bg-success" },
] as const;

const getCategoryTone = (name: string) => {
  const idx = PRESET_CATEGORIES.indexOf(name);
  if (idx >= 0) return CATEGORY_TONES[idx % CATEGORY_TONES.length];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return CATEGORY_TONES[hash % CATEGORY_TONES.length];
};

/** 格式化文件大小 */
const fmtSize = (bytes: number): string => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
};

const GamesManagerPage: React.FC = () => {
  const navigate = useNavigate();
  // 列表数据
  // 筛选
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [category, setCategory] = useState<string>(FILTER_ALL);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  // 弹窗
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<GameResource | null>(null);
  const [detailGame, setDetailGame] = useState<GameResource | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GameResource | null>(null);
  const [logsGame, setLogsGame] = useState<GameResource | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);

  // 下载日志
  const listParams = {
    category: category === FILTER_ALL ? undefined : category,
    search: debouncedSearch.trim() || undefined,
    page,
    size: pageSize,
  };
  const listQuery = useAdminITGamesQuery(listParams);
  const categoriesQuery = useITGameCategoriesQuery();
  const logsQuery = useITGameLogsQuery(logsOpen ? logsGame?.id ?? null : null);
  const { deleteGame } = useITGameMutations();
  const games = useMemo(() => listQuery.data?.items ?? [], [listQuery.data?.items]);
  const total = listQuery.data?.total ?? 0;
  const loading = listQuery.isLoading || categoriesQuery.isLoading;
  const fetching = listQuery.isFetching || categoriesQuery.isFetching;
  const logs: GameDownloadLog[] = logsQuery.data?.items ?? [];
  const logsTotal = logsQuery.data?.total ?? 0;
  const logsLoading = logsQuery.isLoading;
  const hasAppliedFilter = Boolean(debouncedSearch.trim()) || category !== FILTER_ALL;
  const hasActiveFilter = Boolean(search) || category !== FILTER_ALL;

  // 打开下载日志弹窗
  const openLogs = useCallback((game: GameResource) => {
    setLogsGame(game);
    setLogsOpen(true);
  }, []);

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    try {
      await deleteGame.mutateAsync(deleteTarget.id);
      showMessage.success("已删除");
      setDeleteTarget(null);
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      showMessage.error(detail || "删除失败");
    }
  }, [deleteGame, deleteTarget]);

  // 合并预设分类与 DB 分类，去重排序
  const categoryOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...PRESET_CATEGORIES,
          ...(categoriesQuery.data?.categories ?? []),
        ]),
      ).sort(),
    [categoriesQuery.data?.categories],
  );

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const activeOnPage = useMemo(() => games.filter((g) => g.is_active).length, [games]);
  const inactiveOnPage = games.length - activeOnPage;
  const downloadsOnPage = useMemo(
    () => games.reduce((sum, g) => sum + (Number(g.download_count) || 0), 0),
    [games],
  );

  // 表格列定义
  const columns = useMemo<ColumnDef<GameResource>[]>(
    () => [
      {
        id: "title",
        header: "游戏名称",
        cell: ({ row }) => {
          const tone = getCategoryTone(row.original.category);
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] ring-1 ring-inset ring-[var(--ws-color-border-secondary)] ${tone.pill}`}
                aria-hidden="true"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  title={row.original.title}
                  className="block max-w-[26rem] truncate text-left font-medium text-text-base transition-colors hover:text-primary xl:max-w-[34rem]"
                  onClick={() => {
                    setDetailGame(row.original);
                    setDetailOpen(true);
                  }}
                >
                  {row.original.title}
                </button>
                <div
                  className="mt-0.5 max-w-[28rem] truncate text-xs text-text-tertiary xl:max-w-[36rem]"
                  title={row.original.description || row.original.filename}
                >
                  {row.original.description || row.original.filename}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        id: "category",
        header: "分类",
        size: 112,
        meta: { className: "w-28" },
        cell: ({ row }) => {
          const tone = getCategoryTone(row.original.category);
          return (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${tone.pill}`}>
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
              {row.original.category}
            </span>
          );
        },
      },
      {
        id: "file_size",
        header: "大小",
        size: 100,
        meta: { className: "w-24" },
        cell: ({ row }) => (
          <span className="font-mono text-xs text-text-secondary tabular-nums">
            {fmtSize(row.original.file_size)}
          </span>
        ),
      },
      {
        id: "download_count",
        header: "下载次数",
        size: 100,
        meta: { className: "w-24" },
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 font-mono text-xs text-text-secondary tabular-nums">
            <Download className="h-3 w-3 text-text-tertiary" aria-hidden="true" />
            {row.original.download_count}
          </span>
        ),
      },
      {
        id: "is_active",
        header: "状态",
        size: 112,
        meta: { className: "w-28" },
        cell: ({ row }) =>
          row.original.is_active ? (
            <Badge variant="success" className="gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
              已上架
            </Badge>
          ) : (
            <Badge variant="neutral" className="gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-border-strong)]" aria-hidden="true" />
              已下架
            </Badge>
          ),
      },
      {
        id: "created_at",
        header: "上传时间",
        size: 160,
        meta: { className: "w-40" },
        cell: ({ row }) => (
          <span className="font-mono text-xs text-text-tertiary tabular-nums">
            {row.original.created_at
              ? dayjs(row.original.created_at).format("YYYY-MM-DD HH:mm")
              : "-"}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-right">操作</div>,
        size: 128,
        meta: { className: "w-32 text-right" },
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-0.5">
            <Button
              variant="ghost"
              size="icon"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
              title="编辑"
              aria-label={`编辑 ${row.original.title}`}
              onClick={() => {
                setEditRecord(row.original);
                setUploadOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-info-soft)] hover:text-[var(--ws-color-info)]"
              title="下载日志"
              aria-label={`查看 ${row.original.title} 下载日志`}
              onClick={() => void openLogs(row.original)}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-error-soft hover:text-destructive"
              title="删除"
              aria-label={`删除 ${row.original.title}`}
              onClick={() => setDeleteTarget(row.original)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [openLogs],
  );

  const table = useReactTable({
    data: games,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.id),
  });

  return (
    <AdminPage scrollable={false}>
      {/* 统一子视图返回头条，与点名/KNN/导图/会考保持一致 */}
      <header className="mb-3.5 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            variant="ghost"
            size="sm"
            className="h-[var(--ws-control-height-sm)] px-2 text-text-secondary hover:text-text-base"
            onClick={() => navigate("/admin/it-technology")}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回 IT 应用管理
          </Button>
          <span className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" aria-hidden="true" />
          <h2 className="truncate text-base font-semibold text-text-base">游戏资源 · 资源库管理</h2>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-[var(--ws-control-height-sm)]"
          onClick={() => navigate("/it-technology/games")}
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          打开前台资源库
        </Button>
      </header>

      {/* C1 去卡片一体化顶部摘要条 */}
      <div className="ws-c1-stat-inline">
        <span className="ws-c1-stat-chip !items-center">
          <span
            className="grid h-6 w-6 place-content-center rounded-sm bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]"
            aria-hidden="true"
          >
            <Gamepad2 className="h-3.5 w-3.5" />
          </span>
          <span>游戏总数</span>
          <strong className="!text-primary">{total.toLocaleString("zh-CN")}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          <span>本页已上架</span>
          <strong>{activeOnPage.toLocaleString("zh-CN")}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-border-strong)]" aria-hidden="true" />
          <span>本页已下架</span>
          <strong>{inactiveOnPage.toLocaleString("zh-CN")}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-info)]" aria-hidden="true" />
          <span>本页下载</span>
          <strong>{downloadsOnPage.toLocaleString("zh-CN")}</strong>
        </span>
        <div className="ml-auto hidden text-xs text-text-tertiary sm:block">
          <span className="font-mono tabular-nums">共 {categoryOptions.length} 个分类</span>
        </div>
      </div>

      <AdminTablePanel
        className="ws-game-manager-panel"
        ariaLabel="游戏资源库管理"
        loading={loading}
        error={listQuery.isError || categoriesQuery.isError}
        errorDescription="游戏资源加载失败"
        isEmpty={!loading && games.length === 0 && !hasAppliedFilter}
        emptyDescription="暂无游戏资源"
        noResults={!loading && games.length === 0 && hasAppliedFilter}
        noResultsDescription="没有匹配筛选条件的游戏"
        onRetry={() => {
          void listQuery.refetch();
          void categoriesQuery.refetch();
        }}
        filters={
          <AdminFilterBar className="w-full justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-44 max-w-[20rem] flex-[1_1_15rem]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
                <Input
                  className={
                    search
                      ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm"
                      : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm"
                  }
                  aria-label="搜索游戏名称或简介"
                  value={search}
                  placeholder="搜索游戏名称或简介..."
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
                {search ? (
                  <button
                    type="button"
                    aria-label="清空搜索关键词"
                    onClick={() => {
                      setSearch("");
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <Select
                value={category}
                onValueChange={(v) => {
                  setCategory(v);
                  setPage(1);
                }}
              >
                <SelectTrigger className="h-[var(--ws-control-height)] w-36 text-sm" aria-label="游戏分类">
                  <SelectValue placeholder="全部分类" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={FILTER_ALL}>全部分类</SelectItem>
                  {categoryOptions.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasActiveFilter && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-[var(--ws-control-height)] px-2.5 text-text-secondary hover:text-text-base"
                  onClick={() => {
                    setSearch("");
                    setCategory(FILTER_ALL);
                    setPage(1);
                  }}
                >
                  重置
                </Button>
              )}
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="outline"
                className="h-[var(--ws-control-height)]"
                aria-label="刷新游戏资源"
                disabled={fetching}
                onClick={() => {
                  void listQuery.refetch();
                  void categoriesQuery.refetch();
                }}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${fetching ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                刷新
              </Button>
              <Button
                className="h-[var(--ws-control-height)]"
                onClick={() => {
                  setEditRecord(null);
                  setUploadOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                上传
              </Button>
            </div>
          </AdminFilterBar>
        }
        pagination={
          total > 0 ? (
            <DataTablePagination
              currentPage={page}
              totalPages={totalPages}
              total={total}
              pageSize={pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              onPageChange={(p, size) => {
                setPage(p);
                if (typeof size === "number") setPageSize(size);
              }}
            />
          ) : null
        }
      >


        <DataTable
          table={table}
          className="min-w-[55rem]"
          tableScrollContainer={false}
          stickyHeader
        />
      </AdminTablePanel>

      {/* 上传/编辑弹窗：复用前台组件 */}
      <GameUploadModal
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setEditRecord(null);
        }}
        onSuccess={() => void listQuery.refetch()}
        editRecord={editRecord}
      />

      {/* 详情弹窗：复用前台组件 */}
      <GameDetailModal
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetailGame(null);
        }}
        game={detailGame}
      />

      {/* 删除确认 */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(v) => {
          if (!v) setDeleteTarget(null);
        }}
        title="确认删除"
        description={`确定要删除「${deleteTarget?.title ?? ""}」吗？文件将一并移除。`}
        confirmText="删除"
        variant="destructive"
        onConfirm={handleDelete}
      />

      {/* 下载日志弹窗 */}
      <Dialog open={logsOpen} onOpenChange={(v) => setLogsOpen(v)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              「{logsGame?.title}」下载日志
              <span className="ml-2 font-mono text-xs font-normal text-text-tertiary tabular-nums">
                共 {logsTotal} 条
              </span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              查看该游戏资源的下载记录
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-auto rounded-sm border border-[var(--ws-color-border-secondary)]">
            {logsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-text-tertiary" />
              </div>
            ) : logsQuery.isError ? (
              <div
                role="alert"
                className="flex flex-col items-center justify-center gap-2.5 py-8 text-center"
              >
                <p className="text-sm text-error">下载日志加载失败，请重试</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-[var(--ws-control-height-sm)]"
                  disabled={logsQuery.isFetching}
                  onClick={() => void logsQuery.refetch()}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${logsQuery.isFetching ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  重试
                </Button>
              </div>
            ) : logs.length === 0 ? (
              <div className="py-8 text-center text-sm text-text-tertiary">暂无下载记录</div>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] text-text-secondary">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">时间</th>
                    <th className="px-3 py-2 text-left font-semibold">用户ID</th>
                    <th className="px-3 py-2 text-left font-semibold">IP</th>
                    <th className="px-3 py-2 text-left font-semibold">UA</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-t border-[var(--ws-color-border-secondary)] hover:bg-[var(--ws-table-row-hover)]">
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-text-secondary tabular-nums">
                        {log.downloaded_at
                          ? dayjs(log.downloaded_at).format("YYYY-MM-DD HH:mm")
                          : "-"}
                      </td>
                      <td className="px-3 py-2 font-mono text-text-secondary tabular-nums">
                        {log.user_id ?? "游客"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-text-secondary tabular-nums">
                        {log.ip_address}
                      </td>
                      <td
                        className="max-w-48 truncate px-3 py-2 text-text-tertiary"
                        title={log.user_agent || undefined}
                      >
                        {log.user_agent || "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
};

export default GamesManagerPage;
