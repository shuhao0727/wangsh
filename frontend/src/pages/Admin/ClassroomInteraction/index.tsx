// 课堂互动 - 管理端

import { showMessage } from "@/lib/toast";
import React, { useCallback, useMemo, useState } from "react";
import { useAdminSSE } from "@hooks/useAdminSSE";
import {
  type RowSelectionState,
  type Updater,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";
import { AdminPage, AdminTablePanel, AdminFilterBar, FloatingBulkBar } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { ActivityDetailDrawer } from "@components/ActivityDetailDrawer";
import { Button } from "@/components/ui/button";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Activity } from "@services/classroom";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import { parseErrorMessage } from "./utils";
import ActivityFormDialog from "./components/ActivityFormDialog";
import { getActivityColumns } from "./components/ActivityColumns";
import type {
  ActivityColumnHandlers,
  ActivityConfirmRequest,
} from "./components/ActivityColumns";
import { useQueryClient } from "@tanstack/react-query";
import {
  useClassroomList,
  useActiveAgents,
  activityDetailUnavailable,
  useActivityDetail,
  useStartActivity,
  useEndActivity,
  useDeleteActivity,
  useBulkDeleteActivities,
  useDuplicateActivity,
  useRestartActivity,
} from "@hooks/queries/useClassroomQuery";
import { queryKeys } from "@hooks/queries/queryKeys";

const FILTER_ALL = "__all__";

const AdminClassroomInteractionPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingRecord, setEditingRecord] = useState<Activity | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailActivityId, setDetailActivityId] = useState<number | null>(null);

  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [confirmState, setConfirmState] = useState<
    (ActivityConfirmRequest & { onOk: () => void }) | null
  >(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // ── TanStack Query: list ─────────────────────────────────
  const listParams = useMemo(
    () => ({
      skip: (page - 1) * pageSize,
      limit: pageSize,
      status: statusFilter || undefined,
    }),
    [page, pageSize, statusFilter],
  );

  const {
    data: listData,
    isLoading,
    isFetching,
    isError,
    error: listError,
  } = useClassroomList(listParams);

  const isRefreshing = Boolean(isFetching) && !isLoading;

  const isPermissionDenied = useMemo(() => {
    if (!isError || !listError) return false;
    const err = listError as { status?: number; response?: { status?: number } };
    return err?.status === 403 || err?.response?.status === 403;
  }, [isError, listError]);

  const rawItems = useMemo(() => listData?.items ?? [], [listData?.items]);

  // Client-side filtering
  const activities = useMemo(() => {
    let items = rawItems;
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter((a) => a.title.toLowerCase().includes(q));
    }
    if (typeFilter) {
      items = items.filter((a) => a.activity_type === typeFilter);
    }
    return items;
  }, [rawItems, search, typeFilter]);
  const total = listData?.total ?? 0;
  const isPageSubset = total > rawItems.length;

  const summaryStats = useMemo(() => {
    let activeCount = 0;
    let draftCount = 0;
    let endedCount = 0;
    let voteCount = 0;
    let fillBlankCount = 0;
    let totalResponses = 0;

    for (const item of rawItems) {
      if (item.status === "active") activeCount += 1;
      else if (item.status === "draft") draftCount += 1;
      else if (item.status === "ended") endedCount += 1;

      if (item.activity_type === "vote") voteCount += 1;
      else fillBlankCount += 1;

      totalResponses += item.response_count ?? 0;
    }

    return {
      activeCount,
      draftCount,
      endedCount,
      voteCount,
      fillBlankCount,
      totalResponses,
    };
  }, [rawItems]);

  // ── TanStack Query: active agents ────────────────────────
  const { data: activeAgents = [], isLoading: loadingAgents } = useActiveAgents();

  // ── TanStack Query: detail ───────────────────────────────
  const detail = useActivityDetail(detailOpen ? detailActivityId : null);
  const unavailable = activityDetailUnavailable(detail.error);
  const detailActivity = unavailable ? undefined : detail.data;
  const detailStats = detailActivity?.stats ?? null;
  const refetchDetail = detail.refetch;

  // SSE
  useAdminSSE("classroom_interaction_changed", () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.classroom.all });
  });

  // ── Mutations ────────────────────────────────────────────
  const startMutation = useStartActivity();
  const endMutation = useEndActivity();
  const deleteMutation = useDeleteActivity();
  const bulkDeleteMutation = useBulkDeleteActivities();
  const duplicateMutation = useDuplicateActivity();
  const restartMutation = useRestartActivity();

  // ── Handlers ─────────────────────────────────────────────
  const handleRefreshList = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.classroom.all });
    showMessage.success("已刷新");
  }, [queryClient]);

  const handleResetFilters = useCallback(() => {
    setSearch("");
    setStatusFilter("");
    setTypeFilter("");
    setPage(1);
  }, []);

  const openCreate = useCallback(() => {
    setEditingId(null);
    setEditingRecord(null);
    setModalOpen(true);
  }, []);

  const openEdit = useCallback((record: Activity) => {
    setEditingId(record.id);
    setEditingRecord(record);
    setModalOpen(true);
  }, []);

  const handleStart = useCallback(async (id: number) => {
    try {
      await startMutation.mutateAsync(id);
      showMessage.success("活动已开始");
    } catch (e: any) {
      showMessage.error(parseErrorMessage(e));
    }
  }, [startMutation]);

  const handleEnd = useCallback(async (id: number) => {
    const act = activities.find((a) => a.id === id) || detailActivity;
    try {
      await endMutation.mutateAsync({
        id,
        data: {
          analysis_agent_id: act?.analysis_agent_id ?? undefined,
          analysis_prompt: act?.analysis_prompt ?? undefined,
        },
      });
      showMessage.success("活动已结束");
      if (detailActivityId === id) {
        void refetchDetail();
      }
    } catch (e: any) {
      showMessage.error(parseErrorMessage(e));
    }
  }, [activities, detailActivity, detailActivityId, endMutation, refetchDetail]);

  const handleDelete = useCallback(async (id: number) => {
    try {
      await deleteMutation.mutateAsync(id);
      showMessage.success("已删除");
    } catch (e: any) {
      showMessage.error(parseErrorMessage(e));
    }
  }, [deleteMutation]);

  const executeBulkDelete = async () => {
    if (selectedRowKeys.length === 0) return;
    try {
      setBulkDeleteOpen(false);
      const result = await bulkDeleteMutation.mutateAsync(selectedRowKeys);
      if (result.skipped.length > 0) {
        showMessage.warning(`已删除 ${result.deleted.length} 条，${result.skipped.length} 条进行中无法删除`);
      } else {
        showMessage.success(`已删除 ${result.deleted.length} 条`);
      }
      setSelectedRowKeys([]);
    } catch (e: any) {
      showMessage.error(parseErrorMessage(e));
    }
  };

  const handleDuplicate = useCallback(async (id: number) => {
    try {
      await duplicateMutation.mutateAsync(id);
      showMessage.success("已复制为新草稿");
    } catch (e: any) {
      showMessage.error(parseErrorMessage(e));
    }
  }, [duplicateMutation]);

  const handleRestart = useCallback(async (id: number) => {
    try {
      await restartMutation.mutateAsync(id);
      showMessage.success("已重新开始");
    } catch (e: any) {
      showMessage.error(parseErrorMessage(e));
    }
  }, [restartMutation]);

  const openDetail = useCallback((record: Activity) => {
    setDetailOpen(true);
    setDetailActivityId(record.id);
  }, []);

  const closeDetail = () => {
    setDetailOpen(false);
    setDetailActivityId(null);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Boolean(search.trim() || statusFilter || typeFilter);

  const rowSelection = useMemo<RowSelectionState>(() => {
    const selected = new Set(selectedRowKeys.map((id) => String(id)));
    return activities.reduce<RowSelectionState>((acc, activity) => {
      const key = String(activity.id);
      if (selected.has(key)) acc[key] = true;
      return acc;
    }, {});
  }, [activities, selectedRowKeys]);

  const handleRowSelectionChange = useCallback(
    (updater: Updater<RowSelectionState>) => {
      const nextSelection =
        typeof updater === "function" ? updater(rowSelection) : updater;
      const pageIds = new Set(activities.map((activity) => activity.id));
      const nextPageSelected = Object.keys(nextSelection)
        .filter((key) => nextSelection[key])
        .map((key) => Number(key));
      setSelectedRowKeys((prev) => [
        ...prev.filter((id) => !pageIds.has(id)),
        ...nextPageSelected,
      ]);
    },
    [activities, rowSelection],
  );

  const columnHandlers: ActivityColumnHandlers = useMemo(() => ({
    handleEdit: openEdit,
    handleDelete: (record: Activity) => {
      void handleDelete(record.id);
    },
    handleStart,
    handleEnd,
    handleRestart,
    handleDuplicate,
    openDetail,
    onConfirm: (request, onOk) => setConfirmState({ ...request, onOk }),
  }), [
    handleDelete,
    handleDuplicate,
    handleEnd,
    handleRestart,
    handleStart,
    openDetail,
    openEdit,
  ]);

  const columns = useMemo(
    () => getActivityColumns(columnHandlers),
    [columnHandlers],
  );

  const table = useReactTable({
    data: activities,
    columns,
    state: { rowSelection },
    getRowId: (row) => String(row.id),
    enableRowSelection: true,
    onRowSelectionChange: handleRowSelectionChange,
    getCoreRowModel: getCoreRowModel(),
  });

  const detailExtra =
    detailActivity?.status === "active" ? (
      <div className="mt-5">
        <Button
          type="button"
          variant="destructive"
          className="h-[var(--ws-control-height)] w-full"
          onClick={() => {
            if (!detailActivity) return;
            setConfirmState({
              title: "结束活动",
              message: `确认结束活动「${detailActivity.title}」？结束后学生将无法继续提交。`,
              confirmText: "结束",
              variant: "destructive",
              onOk: () => {
                void handleEnd(detailActivity.id);
              },
            });
          }}
        >
          <Square className="h-4 w-4" />
          结束活动
        </Button>
      </div>
    ) : null;

  const pageScopePrefix = isPageSubset ? "本页" : "";

  const workspaceToolbar = (
    <>
      {listData !== undefined && !isError ? (
        <dl
          className={cn(
            "ws-c1-stat-inline m-0 justify-between text-sm transition-opacity duration-150",
            isRefreshing && "opacity-75",
          )}
          aria-label="课堂互动统计概览"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="ws-c1-stat-chip !items-center">
              <span
                className="grid h-6 w-6 place-content-center rounded-sm bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]"
                aria-hidden="true"
              >
                <Zap className="h-3.5 w-3.5" />
              </span>
              <dt className="text-sm text-text-secondary">
                {statusFilter ? "筛选活动" : "活动总数"}
              </dt>
              <dd className="m-0">
                <strong className="!text-[var(--ws-color-violet)]">
                  {total.toLocaleString("zh-CN")}
                </strong>
              </dd>
            </div>

            {rawItems.length > 0 ? (
              <>
                <span
                  className="hidden h-3.5 w-px bg-[var(--ws-color-border)] sm:inline-block"
                  aria-hidden="true"
                />

                {!statusFilter || statusFilter === "active" ? (
                  <div className="ws-c1-stat-chip !items-center">
                    {summaryStats.activeCount > 0 ? (
                      <span
                        className="relative flex h-2 w-2 shrink-0"
                        aria-hidden="true"
                      >
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-55" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
                      </span>
                    ) : (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-success opacity-45"
                        aria-hidden="true"
                      />
                    )}
                    <dt className="text-sm text-text-secondary">
                      {pageScopePrefix}进行中
                    </dt>
                    <dd className="m-0">
                      <strong
                        className={
                          summaryStats.activeCount > 0
                            ? "!text-success"
                            : "!text-text-tertiary"
                        }
                      >
                        {summaryStats.activeCount.toLocaleString("zh-CN")}
                      </strong>
                    </dd>
                  </div>
                ) : null}

                {!statusFilter || statusFilter === "draft" ? (
                  <div className="ws-c1-stat-chip !items-center">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-warning"
                      aria-hidden="true"
                    />
                    <dt className="text-sm text-text-secondary">
                      {pageScopePrefix}草稿
                    </dt>
                    <dd className="m-0">
                      <strong>
                        {summaryStats.draftCount.toLocaleString("zh-CN")}
                      </strong>
                    </dd>
                  </div>
                ) : null}

                {!statusFilter || statusFilter === "ended" ? (
                  <div className="ws-c1-stat-chip !items-center">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-text-tertiary opacity-65"
                      aria-hidden="true"
                    />
                    <dt className="text-sm text-text-secondary">
                      {pageScopePrefix}已结束
                    </dt>
                    <dd className="m-0">
                      <strong className="!text-text-secondary">
                        {summaryStats.endedCount.toLocaleString("zh-CN")}
                      </strong>
                    </dd>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>

          {rawItems.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <div className="ws-c1-stat-chip !items-center">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-info)]"
                  aria-hidden="true"
                />
                <dt className="text-sm text-text-secondary">
                  {pageScopePrefix}投票
                </dt>
                <dd className="m-0">
                  <strong>
                    {summaryStats.voteCount.toLocaleString("zh-CN")}
                  </strong>
                </dd>
              </div>

              <div className="ws-c1-stat-chip !items-center">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-violet)]"
                  aria-hidden="true"
                />
                <dt className="text-sm text-text-secondary">
                  {pageScopePrefix}填空
                </dt>
                <dd className="m-0">
                  <strong>
                    {summaryStats.fillBlankCount.toLocaleString("zh-CN")}
                  </strong>
                </dd>
              </div>

              <div className="ws-c1-stat-chip !items-center">
                <Users
                  className="h-3.5 w-3.5 text-primary"
                  aria-hidden="true"
                />
                <dt className="text-sm text-text-secondary">
                  {isPageSubset ? "本页参与" : "累计参与"}
                </dt>
                <dd className="m-0">
                  <strong
                    className={
                      summaryStats.totalResponses > 0
                        ? "!text-primary"
                        : "!text-text-tertiary"
                    }
                  >
                    {summaryStats.totalResponses.toLocaleString("zh-CN")}
                  </strong>
                </dd>
              </div>
            </div>
          ) : null}
        </dl>
      ) : null}

      <AdminFilterBar
        className="flex-none px-0"
        searchSlot={
          <div
            className="relative w-full sm:w-64"
            role="search"
            aria-label="活动搜索"
          >
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
              aria-hidden="true"
            />
            <Input
              aria-label="搜索活动标题"
              placeholder="搜索活动标题..."
              className={cn(
                "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)]",
                search && "pr-9",
              )}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            {search ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute right-1 top-1/2 h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] -translate-y-1/2 p-0 text-text-tertiary hover:text-text-base"
                aria-label="清空搜索"
                title="清空搜索"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        }
        filterSlot={
          <>
            <Select
              value={statusFilter || FILTER_ALL}
              onValueChange={(v) => {
                setStatusFilter(v === FILTER_ALL ? "" : v);
                setPage(1);
              }}
            >
              <SelectTrigger
                aria-label="活动状态"
                className="h-[var(--ws-control-height)] w-32"
              >
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FILTER_ALL} className="text-sm">
                  全部状态
                </SelectItem>
                <SelectItem value="draft" className="text-sm">
                  草稿
                </SelectItem>
                <SelectItem value="active" className="text-sm">
                  进行中
                </SelectItem>
                <SelectItem value="ended" className="text-sm">
                  已结束
                </SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={typeFilter || FILTER_ALL}
              onValueChange={(v) => {
                setTypeFilter(v === FILTER_ALL ? "" : v);
                setPage(1);
              }}
            >
              <SelectTrigger
                aria-label="活动类型"
                className="h-[var(--ws-control-height)] w-32"
              >
                <SelectValue placeholder="全部类型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FILTER_ALL} className="text-sm">
                  全部类型
                </SelectItem>
                <SelectItem value="vote" className="text-sm">
                  投票
                </SelectItem>
                <SelectItem value="fill_blank" className="text-sm">
                  填空
                </SelectItem>
              </SelectContent>
            </Select>

            {hasFilters ? (
              <Button
                type="button"
                variant="ghost"
                className="h-[var(--ws-control-height)] px-2.5 text-sm text-text-secondary hover:text-primary"
                onClick={handleResetFilters}
                aria-label="重置筛选"
                title="重置筛选"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重置
              </Button>
            ) : null}
          </>
        }
        bulkSlot={
          selectedRowKeys.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="h-[var(--ws-control-height)] border-transparent bg-error-soft font-mono tabular-nums text-destructive hover:bg-destructive hover:text-destructive-foreground"
              onClick={() => setBulkDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
              批量删除 ({selectedRowKeys.length})
            </Button>
          ) : undefined
        }
        actionSlot={
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-[var(--ws-control-height)] w-[var(--ws-control-height)] text-text-secondary hover:text-primary"
              onClick={() => void handleRefreshList()}
              disabled={isRefreshing}
              aria-label="刷新列表"
              title="刷新列表"
            >
              <RefreshCw
                className={cn("h-4 w-4", isRefreshing && "animate-spin")}
                aria-hidden="true"
              />
            </Button>
            <Button
              type="button"
              className="h-[var(--ws-control-height)]"
              onClick={openCreate}
            >
              <Plus className="h-4 w-4" />
              创建活动
            </Button>
          </>
        }
      />
    </>
  );

  return (
    <AdminPage scrollable={false}>
      <AdminTablePanel
        ariaLabel="课堂互动活动列表"
        filters={workspaceToolbar}
        loading={isLoading}
        permissionDenied={isPermissionDenied}
        permissionDeniedDescription="仅管理员或授权教师可查看和管理课堂互动活动"
        error={Boolean(isError) && !isPermissionDenied}
        errorDescription="无法加载课堂互动活动列表，请检查网络连接后重试"
        onRetry={() => void handleRefreshList()}
        isEmpty={!isLoading && !isError && !hasFilters && activities.length === 0}
        emptyDescription="暂无课堂互动活动，创建后可在课堂中发起实时投票或填空测验"
        emptyAction={
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            创建活动
          </Button>
        }
        noResults={!isLoading && !isError && hasFilters && activities.length === 0}
        noResultsDescription={
          <div className="flex flex-col items-center gap-3">
            <span>未找到匹配的课堂互动活动，可尝试调整关键词或筛选条件</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-sm"
              onClick={handleResetFilters}
            >
              重置筛选
            </Button>
          </div>
        }
        pagination={
          total > 0 && (activities.length > 0 || totalPages > 1) ? (
            <DataTablePagination
              currentPage={page}
              totalPages={totalPages}
              total={total}
              pageSize={pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              onPageChange={(nextPage, nextPageSize) => {
                if (nextPageSize && nextPageSize !== pageSize) {
                  setPageSize(nextPageSize);
                }
                setPage(nextPage);
              }}
            />
          ) : undefined
        }
      >
        <DataTable
          table={table}
          tableClassName="min-w-[58rem]"
          getRowClassName={() => "group"}
        />
      </AdminTablePanel>

      <FloatingBulkBar
        count={selectedRowKeys.length}
        unit="条活动"
        onClear={() => setSelectedRowKeys([])}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 border-transparent bg-error-soft px-2.5 text-xs text-destructive hover:bg-destructive hover:text-destructive-foreground"
          onClick={() => setBulkDeleteOpen(true)}
        >
          <Trash2 className="h-3.5 w-3.5" />
          批量删除 ({selectedRowKeys.length})
        </Button>
      </FloatingBulkBar>

      <ActivityFormDialog
        open={modalOpen}
        editingId={editingId}
        editingRecord={editingRecord}
        activeAgents={activeAgents}
        loadingAgents={loadingAgents}
        onRefreshAgents={() => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.activeAgents.all });
        }}
        onClose={() => setModalOpen(false)}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.classroom.all });
        }}
      />

      <ActivityDetailDrawer
        open={detailOpen}
        activity={detailActivity ?? null}
        stats={detailStats}
        onClose={closeDetail}
        extra={detail.isError ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-text-secondary">
            <p role="alert">{unavailable ? "活动已不可用" : "活动详情暂时无法读取"}。</p>
            <Button variant="outline" size="sm" disabled={detail.isFetching} onClick={() => void refetchDetail()}>重试</Button>
          </div>
        ) : detailExtra}
      />

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => { if (!open) setConfirmState(null); }}
        title={confirmState?.title ?? "确认操作"}
        description={confirmState?.message ?? ""}
        confirmText={confirmState?.confirmText ?? "确认"}
        variant={confirmState?.variant ?? "destructive"}
        onConfirm={() => {
          const action = confirmState?.onOk;
          setConfirmState(null);
          action?.();
        }}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title="确认删除"
        description={`确认删除选中的 ${selectedRowKeys.length} 条活动？（只有草稿状态可被删除）`}
        confirmText="删除"
        variant="destructive"
        onConfirm={executeBulkDelete}
      />
    </AdminPage>
  );
};

export default AdminClassroomInteractionPage;
