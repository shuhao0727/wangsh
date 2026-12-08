/**
 * AI智能体管理页面 - TanStack Query 迁移版
 */
import type React from "react";
import { useCallback, useMemo, useState } from "react";
import {
  type ColumnDef,
  type RowSelectionState,
  type Updater,
  useAppTable,
} from "@/lib/table";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminSSE } from "@hooks/useAdminSSE";
import { useOptionalAuth } from "@hooks/useAuth";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";

import { getAgentColumns } from "./components/columns";
import AgentForm from "./components/AgentForm";
import AgentDetail from "./components/AgentDetail";
import StatisticsCards from "./components/StatisticsCards";
import SearchBar, { type AgentStatusFilter } from "./components/SearchBar";
import { AgentTestPromptDialog } from "./components/AgentTestPromptDialog";
import { useAgentActions } from "./hooks/useAgentActions";

import type { AIAgent, AgentStatisticsData } from "@services/agents";
import { AdminPage, AdminTablePanel, FloatingBulkBar } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";

import {
  invalidateAgentCatalogQueries,
  useAgentsList,
  useAgentStatistics,
} from "@hooks/queries/useAIAgentsQuery";
import { useDebounce } from "@hooks/useDebounce";
import { queryKeys } from "@hooks/queries/queryKeys";

const STATISTICS_DEFAULTS: AgentStatisticsData = {
  total: 0,
  generalCount: 0,
  difyCount: 0,
  activeCount: 0,
  total_agents: 0,
  active_agents: 0,
  deleted_agents: 0,
  api_errors: 0,
};

const AdminAIAgents: React.FC = () => {
  const auth = useOptionalAuth();
  const canRevealApiKey = Boolean(auth?.isSuperAdmin());

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState<string | null>(null);
  const debouncedSearchKeyword = useDebounce(searchKeyword, 300);
  const effectiveSearchKeyword =
    submittedSearch !== null
      ? submittedSearch
      : searchKeyword.trim() === ""
        ? ""
        : debouncedSearchKeyword;
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<AgentStatusFilter>("all");
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);

  const {
    testStatusMap,
    formVisible,
    setFormVisible,
    editingAgent,
    detailVisible,
    setDetailVisible,
    currentAgent,
    deleteTarget,
    setDeleteTarget,
    batchDeleteOpen,
    setBatchDeleteOpen,
    testDialogTarget,
    setTestDialogTarget,
    testPromptInput,
    setTestPromptInput,
    handleAddAgent,
    handleEdit,
    handleDeleteRequest,
    executeDelete,
    handleToggleActive,
    handleFormSubmit,
    handleViewDetails,
    handleTestAgent,
    executeTestAgent,
    handleBatchDelete,
    executeBatchDelete,
  } = useAgentActions({ selectedRowKeys, setSelectedRowKeys });

  // TanStack Query — 数据查询（输入 300ms 防抖，回车/清空立即生效）
  const agentsQueryParams = useMemo(
    () => ({
      page: currentPage,
      pageSize,
      search: effectiveSearchKeyword.trim() || undefined,
      agentType: selectedType !== "all" ? selectedType : undefined,
      isActive:
        selectedStatus === "all" ? undefined : selectedStatus === "active",
    }),
    [currentPage, pageSize, effectiveSearchKeyword, selectedType, selectedStatus],
  );

  const {
    data: agentsData,
    isLoading,
    isFetching,
    isError,
    error: listError,
    refetch,
  } = useAgentsList(agentsQueryParams);

  const { data: statisticsData, isLoading: statsLoading } = useAgentStatistics();

  const agents = useMemo(() => agentsData?.items ?? [], [agentsData?.items]);
  const total = agentsData?.total ?? 0;

  const isPermissionDenied = useMemo(() => {
    if (!isError || !listError) return false;
    const err = listError as { status?: number; response?: { status?: number } };
    return err?.status === 403 || err?.response?.status === 403;
  }, [isError, listError]);

  const hasActiveFilters =
    Boolean(searchKeyword.trim()) ||
    selectedType !== "all" ||
    selectedStatus !== "all";

  const queryClient = useQueryClient();

  useAdminSSE("agent_changed", () => {
    invalidateAgentCatalogQueries(queryClient);
  });

  const handleSearchChange = useCallback((value: string) => {
    setSubmittedSearch(null);
    setSearchKeyword(value);
    setCurrentPage(1);
  }, []);

  const handleSearch = useCallback((value: string) => {
    setSearchKeyword(value);
    setSubmittedSearch(value);
    setCurrentPage(1);
  }, []);

  const handleTypeChange = useCallback((value: string) => {
    setSelectedType(value);
    setCurrentPage(1);
  }, []);

  const handleStatusChange = useCallback((value: AgentStatusFilter) => {
    setSelectedStatus(value);
    setCurrentPage(1);
  }, []);

  const handleRefresh = useCallback(() => {
    if (refetch) void refetch();
    void queryClient.invalidateQueries({ queryKey: queryKeys.aiAgents.all });
  }, [queryClient, refetch]);

  const handleReset = useCallback(() => {
    setSearchKeyword("");
    setSubmittedSearch("");
    setSelectedType("all");
    setSelectedStatus("all");
    setCurrentPage(1);
  }, []);

  const handlePageChange = useCallback((page: number, size?: number) => {
    setCurrentPage(Math.max(1, page));
    if (size) setPageSize(size);
  }, []);

  const baseColumns = useMemo(
    () =>
      getAgentColumns(
        handleEdit,
        handleDeleteRequest,
        handleToggleActive,
        handleViewDetails,
        handleTestAgent,
        testStatusMap,
      ),
    [
      handleDeleteRequest,
      handleEdit,
      handleTestAgent,
      handleToggleActive,
      handleViewDetails,
      testStatusMap,
    ],
  );

  const rowSelection = useMemo<RowSelectionState>(() => {
    const selectedIds = new Set(selectedRowKeys.map((id) => String(id)));
    return agents.reduce<RowSelectionState>((acc, agent) => {
      const id = String(agent.id);
      if (selectedIds.has(id)) {
        acc[id] = true;
      }
      return acc;
    }, {});
  }, [agents, selectedRowKeys]);

  const handleRowSelectionChange = useCallback(
    (updater: Updater<RowSelectionState>) => {
      const nextSelection =
        typeof updater === "function" ? updater(rowSelection) : updater;
      const nextKeys = Object.keys(nextSelection)
        .filter((key) => nextSelection[key])
        .map((key) => Number(key));
      setSelectedRowKeys(nextKeys);
    },
    [rowSelection],
  );

  const columns = useMemo<ColumnDef<AIAgent>[]>(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <div className="flex items-center justify-center">
            <Checkbox
              aria-label="选择当前页全部智能体"
              checked={
                table.getIsAllPageRowsSelected() ||
                (table.getIsSomePageRowsSelected() ? "indeterminate" : false)
              }
              onCheckedChange={(checked) =>
                table.toggleAllPageRowsSelected(checked === true)
              }
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex items-center justify-center">
            <Checkbox
              aria-label={`选择智能体 ${row.original.name}`}
              checked={row.getIsSelected()}
              onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            />
          </div>
        ),
        enableSorting: false,
        enableHiding: false,
        size: 44,
        meta: { className: "w-11 align-middle" },
      },
      ...baseColumns,
    ],
    [baseColumns],
  );

  const table = useAppTable({
    data: agents,
    columns,
    state: { rowSelection },
    getRowId: (row) => String(row.id),
    enableRowSelection: true,
    onRowSelectionChange: handleRowSelectionChange,
  });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const workspaceToolbar = (
    <>
      <StatisticsCards
        data={statisticsData || STATISTICS_DEFAULTS}
        loading={Boolean(statsLoading)}
      />
      <SearchBar
        searchKeyword={searchKeyword}
        selectedType={selectedType}
        selectedStatus={selectedStatus}
        selectedRowKeys={selectedRowKeys}
        isRefreshing={Boolean(isFetching) && !isLoading}
        onSearchChange={handleSearchChange}
        onSearch={handleSearch}
        onTypeChange={handleTypeChange}
        onStatusChange={handleStatusChange}
        onRefresh={handleRefresh}
        onReset={handleReset}
        onBatchDelete={handleBatchDelete}
        onAddAgent={handleAddAgent}
      />
    </>
  );

  return (
    <AdminPage scrollable={false}>
      <AdminTablePanel
        ariaLabel="智能体列表"
        filters={workspaceToolbar}
        loading={isLoading}
        permissionDenied={isPermissionDenied}
        permissionDeniedDescription="仅管理员可查看和管理 AI 智能体配置"
        error={Boolean(isError) && !isPermissionDenied}
        errorDescription="无法加载智能体列表，请检查网络连接后重试"
        onRetry={handleRefresh}
        noResults={
          !isLoading &&
          !isError &&
          hasActiveFilters &&
          agents.length === 0
        }
        noResultsDescription={
          <div className="flex flex-col items-center gap-3">
            <span>未找到匹配的智能体，可尝试调整关键词或筛选条件</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-sm"
              onClick={handleReset}
            >
              重置筛选
            </Button>
          </div>
        }
        isEmpty={
          !isLoading &&
          !isError &&
          !hasActiveFilters &&
          agents.length === 0
        }
        emptyDescription="暂无智能体数据，创建后即可在对话与教学场景中启用"
        emptyAction={
          <Button type="button" onClick={handleAddAgent}>
            <Plus className="h-4 w-4" />
            添加第一个智能体
          </Button>
        }
        pagination={
          agents.length > 0 ? (
            <DataTablePagination
              currentPage={currentPage}
              totalPages={totalPages}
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
          tableClassName="min-w-[56rem]"
          getRowClassName={() => "group"}
        />
      </AdminTablePanel>

      <FloatingBulkBar
        count={selectedRowKeys.length}
        unit="个智能体"
        onClear={() => setSelectedRowKeys([])}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1 border-[color-mix(in_srgb,var(--ws-color-error)_35%,transparent)] px-2.5 text-xs text-destructive hover:bg-error-soft hover:text-destructive"
          onClick={handleBatchDelete}
        >
          <Trash2 className="h-3.5 w-3.5" />
          批量删除
        </Button>
      </FloatingBulkBar>

      <AgentForm
        visible={formVisible}
        editingAgent={editingAgent}
        canRevealApiKey={canRevealApiKey}
        onSubmit={handleFormSubmit}
        onCancel={() => setFormVisible(false)}
      />

      <AgentDetail
        visible={detailVisible}
        agent={
          currentAgent
            ? (agents.find((item) => item.id === currentAgent.id) ?? currentAgent)
            : null
        }
        lastTestResult={
          currentAgent ? testStatusMap[currentAgent.id] : undefined
        }
        onClose={() => setDetailVisible(false)}
        onEdit={handleEdit}
        onTestAgent={handleTestAgent}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="确认删除智能体"
        description={`确定要删除智能体「${deleteTarget?.agent_name || deleteTarget?.name || ""}」吗？此操作不可恢复。`}
        confirmText="删除"
        variant="destructive"
        onConfirm={executeDelete}
      />

      <ConfirmDialog
        open={batchDeleteOpen}
        onOpenChange={setBatchDeleteOpen}
        title="确认删除"
        description={`确定要删除选中的 ${selectedRowKeys.length} 个智能体吗？此操作不可恢复。`}
        confirmText="删除"
        variant="destructive"
        onConfirm={executeBatchDelete}
      />

      <AgentTestPromptDialog
        target={testDialogTarget}
        promptInput={testPromptInput}
        onPromptInputChange={setTestPromptInput}
        onClose={() => setTestDialogTarget(null)}
        onSubmit={(id, input) => void executeTestAgent(id, input)}
      />
    </AdminPage>
  );
};

export default AdminAIAgents;
