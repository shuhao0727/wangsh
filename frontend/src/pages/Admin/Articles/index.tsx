import { showMessage } from "@/lib/toast";
import { useSearchParams } from "react-router-dom";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Ellipsis,
  Eye,
  FileText,
  FolderOpen,
  Info,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import dayjs from "dayjs";
import { categoryApi } from "@services";
import { logger } from "@services/logger";
import type { ArticleWithRelations, ArticleFilterParams, Category } from "@services";
import { AdminPage, AdminTablePanel, AdminFilterBar } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { subscribeArticleUpdated } from "@utils/articleUpdatedEvent";
import CategoryManageModal from "./CategoryManageModal";
import { getCategoryVisual } from "@pages/Articles/components/ArticleItem";
import { useAdminSSE } from "@hooks/useAdminSSE";
import { PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import { useQueryClient } from "@tanstack/react-query";
import {
  useArticlesList,
  useDeleteArticle,
  useTogglePublish,
  useBatchDeleteArticles,
  useBatchPublishArticles,
} from "@hooks/queries/useArticlesQuery";
import { queryKeys } from "@hooks/queries/queryKeys";

const getArticleColumns = (
  handleEdit: (record: ArticleWithRelations) => void,
  handleRequestDelete: (record: ArticleWithRelations) => void,
  handleTogglePublish: (id: number, published: boolean) => void,
  handleView: (slug: string) => void,
  mutating: boolean,
): ColumnDef<ArticleWithRelations>[] => [
  {
    id: "title",
    header: "文章标题",
    accessorKey: "title",
    size: 360,
    meta: { className: "min-w-[16rem] align-middle" },
    cell: ({ row }) => {
      const record = row.original;
      return (
        <div className="flex min-w-0 max-w-md items-center gap-3 xl:max-w-xl 2xl:max-w-2xl">
          <span
            className={`grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] ring-1 ring-inset ring-[var(--ws-color-border-secondary)] ${
              record.published
                ? "bg-primary-soft text-primary"
                : "bg-warning-soft text-warning"
            }`}
            aria-hidden="true"
          >
            <FileText className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <button
              type="button"
              title={record.title}
              onClick={() => handleEdit(record)}
              className="block max-w-full truncate text-left text-base font-medium leading-5 text-text-base transition-colors hover:text-primary focus-visible:text-primary focus-visible:underline"
            >
              {record.title}
            </button>
            {record.slug ? (
              <div
                title={`/articles/${record.slug}`}
                className="mt-0.5 truncate font-mono text-xs leading-4 text-[var(--ws-color-text-tertiary)]"
              >
                /articles/{record.slug}
              </div>
            ) : null}
          </div>
        </div>
      );
    },
  },
  {
    id: "category",
    header: "分类",
    accessorKey: "category",
    size: 148,
    meta: { className: "w-36 align-middle" },
    cell: ({ row }) => {
      const category = row.original.category;
      if (!category) {
        return <span className="text-xs text-[var(--ws-color-text-tertiary)]">未分类</span>;
      }
      const visual = getCategoryVisual(category);
      return (
        <Badge
          variant={visual.badgeVariant}
          title={category.name}
          className="max-w-[8.5rem] gap-1.5 text-xs font-medium"
        >
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${visual.dotClassName}`}
            aria-hidden="true"
          />
          <span className="truncate">{category.name}</span>
        </Badge>
      );
    },
  },
  {
    id: "published",
    header: "状态",
    accessorKey: "published",
    size: 108,
    meta: { className: "w-28 align-middle" },
    cell: ({ row }) => (
      <Badge
        variant={row.original.published ? "success" : "warning"}
        className="gap-1.5 text-xs font-medium"
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${row.original.published ? "bg-success" : "bg-warning"}`}
          aria-hidden="true"
        />
        {row.original.published ? "已发布" : "草稿"}
      </Badge>
    ),
  },
  {
    id: "updated_at",
    header: "更新时间",
    accessorKey: "updated_at",
    size: 128,
    meta: { className: "w-32 align-middle" },
    cell: ({ row }) => {
      const updated = row.original.updated_at ? dayjs(row.original.updated_at) : null;
      return updated?.isValid() ? (
        <time
          dateTime={row.original.updated_at}
          title={updated.format("YYYY-MM-DD HH:mm")}
          className="whitespace-nowrap font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]"
        >
          {updated.format("YYYY-MM-DD")}
        </time>
      ) : (
        <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">—</span>
      );
    },
  },
  {
    id: "action",
    header: "操作",
    size: 152,
    meta: {
      headerClassName: "w-40 text-right align-middle",
      cellClassName: "w-40 text-right align-middle",
    },
    cell: ({ row }) => {
      const record = row.original;
      return (
        <div className="inline-flex items-center justify-end gap-1 opacity-80 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
          <Button
            variant="ghost"
            size="icon"
            className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-info-soft)] hover:text-[var(--ws-color-info)]"
            disabled={!record.slug}
            title={record.slug ? "预览文章" : "暂无访问路径"}
            aria-label={`预览文章 ${record.title}`}
            onClick={() => handleView(record.slug)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
            title="编辑文章"
            aria-label={`编辑文章 ${record.title}`}
            onClick={() => handleEdit(record)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={
              record.published
                ? "h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-warning-soft hover:text-warning"
                : "h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-success-soft hover:text-success"
            }
            disabled={mutating}
            title={record.published ? "撤回为草稿" : "发布文章"}
            aria-label={
              record.published
                ? `撤回文章 ${record.title} 为草稿`
                : `发布文章 ${record.title}`
            }
            onClick={() => handleTogglePublish(record.id, !record.published)}
          >
            {record.published ? (
              <Undo2 className="h-3.5 w-3.5" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-error-soft hover:text-destructive"
            disabled={mutating}
            title="删除文章"
            aria-label={`删除文章 ${record.title}`}
            onClick={() => handleRequestDelete(record)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      );
    },
  },
];

const AdminArticles: React.FC = () => {
  const queryClient = useQueryClient();
  const [routeParams, setRouteParams] = useSearchParams();
  const draftsOnly = routeParams.get("status") === "draft";

  const [searchParams, setSearchParams] = useState<ArticleFilterParams>({
    page: 1,
    size: 20,
    published_only: false,
    include_relations: true,
  });

  // TanStack Query hooks
  const { data: articlesData, isLoading, isPlaceholderData, isError, refetch } = useArticlesList(searchParams);
  const articles = useMemo(() => articlesData?.articles ?? [], [articlesData?.articles]);
  const total = articlesData?.total || 0;
  const currentPage = searchParams.page || 1;
  const pageSize = searchParams.size || 20;

  const deleteArticleMutation = useDeleteArticle();
  const togglePublishMutation = useTogglePublish();
  const batchDeleteMutation = useBatchDeleteArticles();
  const batchPublishMutation = useBatchPublishArticles();

  const [categories, setCategories] = useState<Category[]>([]);
  const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
  const [categoryFilter, setCategoryFilter] = useState<number | undefined>(undefined);
  const [titleKeyword, setTitleKeyword] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ArticleWithRelations | null>(null);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [categoryModalVisible, setCategoryModalVisible] = useState(false);

  const loadCategories = useCallback(async () => {
    try {
      const response = await categoryApi.listCategories({
        page: 1,
        size: 100,
      });
      const categoriesData = response.data?.categories || [];
      setCategories(categoriesData);
    } catch (error) {
      logger.error("加载分类列表失败:", error);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  // SSE-based refresh
  const invalidateArticles = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.articles.all });
  }, [queryClient]);

  useAdminSSE("article_changed", invalidateArticles);

  // Global article update event + postMessage fallback
  const refreshTimerRef = useRef<number | null>(null);
  const lastRefreshAtRef = useRef(0);
  const seenSignalIdsRef = useRef<Map<string, number>>(new Map());

  const requestRefreshFromSignal = useCallback((signalId?: string) => {
    const now = Date.now();
    if (signalId) {
      const seen = seenSignalIdsRef.current;
      const prev = seen.get(signalId);
      if (prev && now - prev < 60_000) return;
      seen.set(signalId, now);
      const toDelete: string[] = [];
      seen.forEach((ts, id) => {
        if (now - ts > 60_000) toDelete.push(id);
      });
      for (let i = 0; i < toDelete.length; i++) seen.delete(toDelete[i]);
    }

    const minInterval = 500;
    const since = now - lastRefreshAtRef.current;
    if (since >= minInterval) {
      lastRefreshAtRef.current = now;
      invalidateArticles();
      return;
    }
    if (refreshTimerRef.current) return;
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      lastRefreshAtRef.current = Date.now();
      invalidateArticles();
    }, minInterval - since);
  }, [invalidateArticles]);

  useEffect(() => {
    const unsub = subscribeArticleUpdated((_payload, meta) => {
      requestRefreshFromSignal(meta?.id);
    });

    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const data: any = e.data;
      if (!data || data.type !== "article_updated") return;
      requestRefreshFromSignal(typeof data.id === "string" ? data.id : undefined);
    };

    window.addEventListener("message", onMessage);
    return () => {
      unsub();
      window.removeEventListener("message", onMessage);
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    };
  }, [requestRefreshFromSignal]);

  // Visibility / focus refresh
  useEffect(() => {
    const onFocus = () => requestRefreshFromSignal();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") requestRefreshFromSignal();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [requestRefreshFromSignal]);

  // The API paginates all articles. Apply the draft and title filters to the returned page.
  const displayedArticles = useMemo(() => {
    const kw = titleKeyword.trim().toLowerCase();
    return articles.filter((a) => {
      if (draftsOnly && a.published !== false) return false;
      if (!kw) return true;
      const title = String(a.title || "").toLowerCase();
      const slug = String(a.slug || "").toLowerCase();
      return title.includes(kw) || slug.includes(kw);
    });
  }, [articles, titleKeyword, draftsOnly]);

  // Keep rowSelection valid only for visible rows
  useEffect(() => {
    const allowedIds = new Set(displayedArticles.map((item) => String(item.id)));
    setRowSelection((prev) => {
      const next = Object.fromEntries(
        Object.entries(prev).filter(([id, checked]) => checked && allowedIds.has(id)),
      );
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        prevKeys.every((key) => prev[key] === next[key])
      ) {
        return prev;
      }
      return next;
    });
  }, [displayedArticles]);

  const selectedRowKeys = useMemo(
    () =>
      Object.keys(rowSelection)
        .filter((id) => rowSelection[id])
        .map((id) => Number(id)),
    [rowSelection],
  );

  const handlePageChange = useCallback((nextPage: number, size?: number) => {
    const resolvedSize = size ?? pageSize;
    const boundedPage = Math.max(1, Math.min(Math.max(1, Math.ceil(total / resolvedSize)), nextPage));
    setSearchParams((prev) => ({
      ...prev,
      page: boundedPage,
      size: resolvedSize,
    }));
  }, [pageSize, total]);

  const handleEdit = useCallback((record: ArticleWithRelations) => {
    window.open(`/admin/articles/editor/${record.id}`, "_blank", "noopener,noreferrer");
  }, []);

  const handleDelete = useCallback(async (id: number) => {
    try {
      await deleteArticleMutation.mutateAsync(id);
      showMessage.success("文章删除成功");
    } catch (error) {
      logger.error("删除文章失败:", error);
      showMessage.error("删除文章失败");
    }
  }, [deleteArticleMutation]);

  const handleTogglePublish = useCallback(async (id: number, published: boolean) => {
    try {
      await togglePublishMutation.mutateAsync({ id, published });
      showMessage.success(`文章已${published ? "发布" : "转为草稿"}`);
    } catch (error) {
      logger.error("切换发布状态失败:", error);
      showMessage.error("操作失败");
    }
  }, [togglePublishMutation]);

  const handleView = useCallback((slug: string) => {
    window.open(`/articles/${slug}`, "_blank");
  }, []);

  const handleAddArticle = useCallback(() => {
    window.open("/admin/articles/editor/new", "_blank", "noopener,noreferrer");
  }, []);

  const handleBatchDelete = async () => {
    if (selectedRowKeys.length === 0) {
      showMessage.warning("请选择要删除的文章");
      return;
    }

    const invalidIds = selectedRowKeys.filter(
      (id) => !articles.some((article) => article.id === id),
    );
    if (invalidIds.length > 0) {
      logger.warn("检测到无效的文章ID:", invalidIds);
      showMessage.error("选中的文章中包含无效ID，请刷新页面后重试");
      return;
    }

    setBatchDeleteOpen(true);
  };

  const executeBatchDelete = async () => {
    if (selectedRowKeys.length === 0) return;

    try {
      const result = await batchDeleteMutation.mutateAsync(selectedRowKeys);
      if (result.errorCount === 0) {
        showMessage.success(`成功删除 ${result.successCount} 篇文章`);
      } else if (result.successCount > 0) {
        showMessage.warning(`部分删除成功：成功删除 ${result.successCount} 篇，失败 ${result.errorCount} 篇`);
      } else {
        showMessage.error("全部删除失败，请检查文章ID是否正确");
      }
    } catch (error) {
      logger.error("批量删除失败:", error);
      showMessage.error("批量删除操作失败");
    } finally {
      setBatchDeleteOpen(false);
    }
  };

  const handleBatchPublish = async (published: boolean) => {
    if (selectedRowKeys.length === 0) {
      showMessage.warning("请选择要操作的文章");
      return;
    }

    try {
      const result = await batchPublishMutation.mutateAsync({
        ids: selectedRowKeys,
        published,
      });

      const actionText = published ? "发布" : "转为草稿";
      if (result.errorCount === 0) {
        showMessage.success(`成功${actionText} ${result.successCount} 篇文章`);
      } else if (result.successCount > 0) {
        showMessage.warning(`部分${actionText}成功：成功 ${result.successCount} 篇，失败 ${result.errorCount} 篇`);
      } else {
        showMessage.error(`批量${actionText}失败`);
      }
    } catch (error) {
      logger.error("批量操作失败:", error);
      showMessage.error("批量操作失败");
    }
  };

  const handleRequestDelete = useCallback((record: ArticleWithRelations) => {
    setDeleteTarget(record);
  }, []);

  const executeDeleteArticle = useCallback(async () => {
    if (!deleteTarget) return;
    await handleDelete(deleteTarget.id);
    setDeleteTarget(null);
  }, [deleteTarget, handleDelete]);

  // Whether a mutation is in-flight (for button disabled state)
  const mutating =
    deleteArticleMutation.isPending ||
    togglePublishMutation.isPending ||
    batchDeleteMutation.isPending ||
    batchPublishMutation.isPending;

  const columns = useMemo<ColumnDef<ArticleWithRelations>[]>(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <label className="inline-flex h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] cursor-pointer items-center justify-center">
            <Checkbox
              aria-label="选择当前页全部文章"
              checked={
                table.getIsAllPageRowsSelected() ||
                (table.getIsSomePageRowsSelected() ? "indeterminate" : false)
              }
              onCheckedChange={(checked) => table.toggleAllPageRowsSelected(checked === true)}
            />
          </label>
        ),
        cell: ({ row }) => (
          <label className="inline-flex h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] cursor-pointer items-center justify-center">
            <Checkbox
              aria-label={`选择文章 ${row.original.title}`}
              checked={row.getIsSelected()}
              onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            />
          </label>
        ),
        enableSorting: false,
        enableHiding: false,
        size: 44,
        meta: { className: "w-11 align-middle" },
      },
      ...getArticleColumns(handleEdit, handleRequestDelete, handleTogglePublish, handleView, mutating),
    ],
    [handleEdit, handleRequestDelete, handleTogglePublish, handleView, mutating],
  );

  const table = useReactTable({
    data: displayedArticles,
    columns,
    state: { rowSelection },
    getRowId: (row) => String(row.id),
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
  });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const publishedOnPage = useMemo(
    () => articles.filter((a) => a.published).length,
    [articles],
  );
  const draftOnPage = articles.length - publishedOnPage;
  const hasActiveFilters =
    categoryFilter != null || draftsOnly || titleKeyword.trim() !== "";

  const handleResetFilters = () => {
    setTitleKeyword("");
    setCategoryFilter(undefined);
    setRowSelection({});
    setSearchParams((prev) => ({ ...prev, page: 1, category_id: undefined }));
    if (draftsOnly) {
      setRouteParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.delete("status");
          return next;
        },
        { replace: true },
      );
    }
  };

  const workspaceToolbar = (
    <>
      <div
        className="ws-c1-stat-inline text-sm"
        role="region"
        aria-label="文章统计概览"
      >
        <span className="ws-c1-stat-chip !items-center">
          <span
            className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary"
            aria-hidden="true"
          >
            <FileText className="h-3.5 w-3.5" />
          </span>
          <span>文章总数</span>
          <strong className="!text-primary">{total.toLocaleString("zh-CN")}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          <span>本页已发布</span>
          <strong>{publishedOnPage.toLocaleString("zh-CN")}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
          <span>本页草稿</span>
          <strong>{draftOnPage.toLocaleString("zh-CN")}</strong>
        </span>
        {categories.length > 0 ? (
          <span className="ws-c1-stat-chip !items-center">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-violet)]" aria-hidden="true" />
            <span>分类</span>
            <strong>{categories.length.toLocaleString("zh-CN")}</strong>
          </span>
        ) : null}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {draftsOnly ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs text-text-secondary">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
              <span className="font-medium text-text-base">本页草稿筛选</span>
              <span aria-hidden="true">·</span>
              <span>按全部文章分页，仅展示当前页草稿</span>
            </span>
          ) : titleKeyword.trim() ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ws-color-indigo-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--ws-color-indigo)]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ws-color-indigo)]" aria-hidden="true" />
              <span className="tabular-nums">
                本页匹配 {displayedArticles.length} / {articles.length} 篇
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ws-color-text-tertiary)]">
              <Info className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-info)]" aria-hidden="true" />
              <span>草稿与标题筛选仅作用于当前页</span>
            </span>
          )}
        </div>
      </div>

      <AdminFilterBar className="ws-articles-toolbar">
        <div className="ws-articles-toolbar__filters">
          <div className="relative w-full sm:w-52 xl:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
            <Input
              aria-label="搜索文章标题"
              value={titleKeyword}
              placeholder="搜索当前页标题或 slug..."
              className={
                titleKeyword
                  ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm"
                  : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm"
              }
              onChange={(e) => setTitleKeyword(e.target.value)}
            />
            {titleKeyword ? (
              <button
                type="button"
                aria-label="清空搜索关键词"
                onClick={() => setTitleKeyword("")}
                className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <Select
            value={categoryFilter != null ? String(categoryFilter) : "__all__"}
            onValueChange={(value) => {
              const next = value === "__all__" ? undefined : Number(value);
              setCategoryFilter(next);
              setSearchParams((prev) => ({ ...prev, page: 1, category_id: next }));
            }}
          >
            <SelectTrigger
              aria-label="按分类筛选"
              className="h-[var(--ws-control-height)] w-[calc(50%-0.25rem)] text-sm sm:w-40"
            >
              <SelectValue placeholder="全部分类" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__" className="text-sm">
                全部分类
              </SelectItem>
              {categories.map((category) => {
                const visual = getCategoryVisual(category);
                return (
                  <SelectItem key={category.id} value={String(category.id)} className="text-sm">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${visual.dotClassName}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{category.name}</span>
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
          <Select
            value={draftsOnly ? "draft" : "all"}
            onValueChange={(value) => {
              setRowSelection({});
              setSearchParams((prev) => ({ ...prev, page: 1 }));
              setRouteParams(
                (previous) => {
                  const next = new URLSearchParams(previous);
                  if (value === "draft") next.set("status", "draft");
                  else next.delete("status");
                  return next;
                },
                { replace: true },
              );
            }}
          >
            <SelectTrigger
              aria-label="按发布状态筛选"
              className="h-[var(--ws-control-height)] w-[calc(50%-0.25rem)] text-sm sm:w-32"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-sm">全部状态</SelectItem>
              <SelectItem value="draft" className="text-sm">本页草稿</SelectItem>
            </SelectContent>
          </Select>
          {hasActiveFilters ? (
            <Button
              variant="ghost"
              className="h-[var(--ws-control-height)] px-2.5 text-sm text-text-secondary hover:text-text-base"
              onClick={handleResetFilters}
            >
              清空筛选
            </Button>
          ) : null}
        </div>
        <div className="ws-articles-toolbar__actions">
          {selectedRowKeys.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" className="text-sm" disabled={mutating}>
                  <Ellipsis className="h-4 w-4" />
                  批量操作 ({selectedRowKeys.length})
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem className="text-sm" onClick={() => handleBatchPublish(true)}>
                  批量发布
                </DropdownMenuItem>
                <DropdownMenuItem className="text-sm" onClick={() => handleBatchPublish(false)}>
                  批量转为草稿
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-sm text-destructive" onClick={handleBatchDelete}>
                  批量删除
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <Button variant="outline" className="text-sm" onClick={invalidateArticles} disabled={isLoading || mutating}>
            {(isLoading || mutating) ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
            刷新
          </Button>
          <Button variant="outline" className="text-sm" onClick={() => setCategoryModalVisible(true)}>
            <FolderOpen className="h-4 w-4" />
            分类管理
          </Button>
          <Button className="text-sm" onClick={handleAddArticle}>
            <Plus className="h-4 w-4" />
            新建文章
          </Button>
        </div>
      </AdminFilterBar>
    </>
  );

  const noResultsDescription = (
    <div className="flex flex-col items-center gap-2.5">
      <span>
        {draftsOnly
          ? "本页没有符合条件的草稿"
          : "未找到匹配的文章，试试调整筛选条件或搜索关键词"}
      </span>
      {draftsOnly && totalPages > 1 ? (
        <span className="text-[var(--ws-color-text-tertiary)]">
          草稿筛选仅作用于当前页，可翻页继续查找或查看全部状态
        </span>
      ) : null}
      <Button
        variant="outline"
        size="sm"
        className="mt-1"
        onClick={handleResetFilters}
      >
        清空筛选
      </Button>
    </div>
  );

  return (
    <AdminPage scrollable={false}>
      <AdminTablePanel
        ariaLabel="文章列表"
        filters={workspaceToolbar}
        loading={isLoading || isPlaceholderData}
        error={isError}
        errorDescription="无法加载文章列表"
        onRetry={() => void refetch()}
        noResults={hasActiveFilters && displayedArticles.length === 0}
        noResultsDescription={noResultsDescription}
        isEmpty={!hasActiveFilters && displayedArticles.length === 0}
        emptyDescription="暂无文章数据，创建第一篇文章开始写作"
        emptyAction={
          <Button size="sm" onClick={handleAddArticle}>
            <Plus className="h-4 w-4" />
            新建文章
          </Button>
        }
        pagination={
          articlesData && !isError && total > 0 ? (
            <DataTablePagination
              currentPage={Math.max(1, currentPage)}
              totalPages={Math.max(1, totalPages)}
              total={total}
              pageSize={pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              onPageChange={handlePageChange}
            />
          ) : undefined
        }
      >
        <DataTable
          table={table}
          tableClassName="min-w-[52rem]"
          getRowClassName={() => "group"}
        />
      </AdminTablePanel>

      <CategoryManageModal
        visible={categoryModalVisible}
        onClose={() => setCategoryModalVisible(false)}
        onCategoryChange={loadCategories}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="确认删除文章"
        description={
          deleteTarget
            ? `确定要删除文章「${deleteTarget.title}」吗？此操作不可恢复。`
            : ""
        }
        confirmText="删除"
        variant="destructive"
        loading={deleteArticleMutation.isPending}
        onConfirm={executeDeleteArticle}
      />

      <ConfirmDialog
        open={batchDeleteOpen}
        onOpenChange={setBatchDeleteOpen}
        title="确认批量删除"
        description={`确定要删除选中的 ${selectedRowKeys.length} 篇文章吗？此操作不可恢复。`}
        confirmText="删除"
        variant="destructive"
        loading={batchDeleteMutation.isPending}
        onConfirm={executeBatchDelete}
      />
    </AdminPage>
  );
};

export default AdminArticles;
