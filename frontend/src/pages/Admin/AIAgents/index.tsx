/**
 * AI智能体管理页面 - TanStack Query 迁移版
 * 使用 TanStack Query hooks 替代手动 useState/useEffect 数据获取
 */
import { showMessage } from "@/lib/toast";
import React, { useCallback, useMemo, useState } from "react";
import {
  type ColumnDef,
  type RowSelectionState,
  type Updater,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminSSE } from "@hooks/useAdminSSE";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// 导入组件
import { getAgentColumns, type AgentTestStatus } from "./components/columns";
import AgentForm from "./components/AgentForm";
import AgentDetail from "./components/AgentDetail";
import StatisticsCards from "./components/StatisticsCards";
import SearchBar, { type AgentStatusFilter } from "./components/SearchBar";

// 导入类型和API
import type { AIAgent, AgentStatisticsData } from "@services/znt/types";
import { aiAgentsApi } from "@services/agents";
import { logger } from "@services/logger";
import { AdminPage, AdminTablePanel, FloatingBulkBar } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";

// TanStack Query hooks
import {
  useAgentsList,
  useAgentStatistics,
  useCreateAgent,
  useUpdateAgent,
  useDeleteAgent,
  useBatchDeleteAgents,
} from "@hooks/queries/useAIAgentsQuery";
import { queryKeys } from "@hooks/queries/queryKeys";

const AdminAIAgents: React.FC = () => {
  // 本地状态
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<AgentStatusFilter>("all");
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [testStatusMap, setTestStatusMap] = useState<
    Record<number, AgentTestStatus>
  >({});

  // 弹窗状态
  const [formVisible, setFormVisible] = useState(false);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AIAgent | null>(null);
  const [editingAgent, setEditingAgent] = useState<AIAgent | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [currentAgent, setCurrentAgent] = useState<AIAgent | null>(null);
  const [testDialogTarget, setTestDialogTarget] = useState<{ id: number; name: string } | null>(null);
  const [testPromptInput, setTestPromptInput] = useState("你好，请介绍一下你自己");

  // TanStack Query — 数据查询
  const agentsQueryParams = useMemo(
    () => ({
      page: currentPage,
      pageSize,
      search: searchKeyword.trim() || undefined,
      agentType: selectedType !== "all" ? selectedType : undefined,
    }),
    [currentPage, pageSize, searchKeyword, selectedType],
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
  const filteredAgents = useMemo(() => {
    if (selectedStatus === "all") return agents;
    const wantActive = selectedStatus === "active";
    return agents.filter(
      (agent) => Boolean(agent.status ?? agent.is_active) === wantActive,
    );
  }, [agents, selectedStatus]);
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

  // TanStack Query — 变更 mutations
  const createAgentMutation = useCreateAgent();
  const updateAgentMutation = useUpdateAgent();
  const deleteAgentMutation = useDeleteAgent();
  const batchDeleteMutation = useBatchDeleteAgents();

  const queryClient = useQueryClient();

  // SSE 实时更新 — 收到变更事件后刷新查询缓存
  useAdminSSE("agent_changed", () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.aiAgents.all });
  });

  // 处理搜索输入与提交
  const handleSearchChange = useCallback((value: string) => {
    setSearchKeyword(value);
    setCurrentPage(1);
  }, []);

  const handleSearch = useCallback((value: string) => {
    setSearchKeyword(value);
    setCurrentPage(1);
  }, []);

  // 处理类型筛选
  const handleTypeChange = useCallback((value: string) => {
    setSelectedType(value);
    setCurrentPage(1);
  }, []);

  // 处理状态筛选
  const handleStatusChange = useCallback((value: AgentStatusFilter) => {
    setSelectedStatus(value);
    setCurrentPage(1);
  }, []);

  // 处理手动刷新
  const handleRefresh = useCallback(() => {
    if (refetch) void refetch();
    void queryClient.invalidateQueries({ queryKey: queryKeys.aiAgents.all });
  }, [queryClient, refetch]);

  // 处理重置
  const handleReset = useCallback(() => {
    setSearchKeyword("");
    setSelectedType("all");
    setSelectedStatus("all");
    setCurrentPage(1);
  }, []);

  // 处理分页变化
  const handlePageChange = useCallback((page: number, size?: number) => {
    setCurrentPage(Math.max(1, page));
    if (size) setPageSize(size);
  }, []);

  // 处理添加智能体
  const handleAddAgent = useCallback(() => {
    setEditingAgent(null);
    setFormVisible(true);
  }, []);

  // 处理编辑智能体
  const handleEdit = useCallback((record: AIAgent) => {
    setEditingAgent(record);
    setFormVisible(true);
  }, []);

  // 请求删除单个智能体
  const handleDeleteRequest = useCallback((record: AIAgent) => {
    setDeleteTarget(record);
  }, []);

  // 执行删除智能体
  const executeDelete = useCallback(async () => {
    if (!deleteTarget) return;
    try {
      const response = await deleteAgentMutation.mutateAsync(deleteTarget.id);
      if (response.success) {
        showMessage.success("智能体删除成功");
        setSelectedRowKeys((prev) =>
          prev.filter((key) => key !== deleteTarget.id),
        );
      } else {
        showMessage.error(response.message || "删除智能体失败");
      }
    } catch (error) {
      logger.error("删除智能体失败:", error);
      showMessage.error("删除智能体失败");
    } finally {
      setDeleteTarget(null);
    }
  }, [deleteAgentMutation, deleteTarget]);

  // 处理切换激活状态
  const handleToggleActive = useCallback(
    async (id: number, isActive: boolean) => {
      try {
        const response = await updateAgentMutation.mutateAsync({
          id,
          data: { is_active: isActive },
        });
        if (response.success) {
          showMessage.success(`智能体已${isActive ? "启用" : "停用"}`);
        } else {
          showMessage.error(response.message || "更新智能体状态失败");
        }
      } catch (error) {
        logger.error("更新智能体状态失败:", error);
        showMessage.error("更新智能体状态失败");
      }
    },
    [updateAgentMutation],
  );

  // 处理表单提交
  const handleFormSubmit = async (values: any) => {
    try {
      if (editingAgent) {
        // 更新现有智能体
        const modelName = Array.isArray(values.model_name)
          ? (values.model_name[0] ?? "")
          : (values.model_name || "");
        const response = await updateAgentMutation.mutateAsync({
          id: editingAgent.id,
          data: {
            name: values.name,
            agent_type: values.agent_type,
            description: values.description || undefined,
            model_name: modelName || undefined,
            system_prompt: values.system_prompt || undefined,
            api_endpoint: values.api_endpoint,
            api_key: values.api_key || undefined,
            is_active: values.is_active,
          },
        });
        if (response.success) {
          showMessage.success("智能体信息更新成功");
          setFormVisible(false);
        } else {
          showMessage.error(response.message || "更新智能体信息失败");
        }
      } else {
        // 创建新智能体
        const createModelName = Array.isArray(values.model_name)
          ? (values.model_name[0] ?? "")
          : (values.model_name || "");
        const response = await createAgentMutation.mutateAsync({
          name: values.name,
          agent_type: values.agent_type || "general",
          description: values.description || undefined,
          model_name: createModelName || undefined,
          system_prompt: values.system_prompt || undefined,
          api_endpoint: values.api_endpoint || undefined,
          api_key: values.api_key || undefined,
          is_active: values.is_active !== undefined ? values.is_active : true,
        });
        if (response.success) {
          showMessage.success("智能体添加成功");
          setFormVisible(false);
        } else {
          showMessage.error(response.message || "创建智能体失败");
        }
      }
    } catch (error) {
      logger.error("保存智能体信息失败:", error);
      showMessage.error("保存智能体信息失败");
    }
  };

  // 处理查看详情
  const handleViewDetails = useCallback((record: AIAgent) => {
    setCurrentAgent(record);
    setDetailVisible(true);
  }, []);

  // 打开测试智能体弹窗
  const handleTestAgent = useCallback((id: number, name: string) => {
    setTestPromptInput("你好，请介绍一下你自己");
    setTestDialogTarget({ id, name });
  }, []);

  // 执行测试智能体
  const executeTestAgent = useCallback(async (id: number, rawInput: string) => {
    try {
      const testMessage = rawInput.trim();
      if (!testMessage) {
        showMessage.warning("请输入测试消息");
        return;
      }

      setTestDialogTarget(null);
      setTestStatusMap((prev) => ({
        ...prev,
        [id]: { state: "testing" },
      }));

      const response = await aiAgentsApi.testAgent(id, testMessage);
      // 外层 success 只表示请求完成；测试是否通过以后端 AgentTestResponse.success 为准。
      const testData = response.data as {
        success?: boolean;
        message?: string;
        response_time?: number;
      };
      const testedAt = new Date().toISOString();
      if (testData.success !== true) {
        const failMsg = testData.message || "测试失败";
        setTestStatusMap((prev) => ({
          ...prev,
          [id]: { state: "error", message: failMsg, testedAt },
        }));
        showMessage.error(failMsg);
        return;
      }
      setTestStatusMap((prev) => ({
        ...prev,
        [id]: {
          state: "success",
          message: testData.message,
          responseTime: testData.response_time,
          testedAt,
        },
      }));
      showMessage.success(
        `测试成功${testData.response_time ? `（${testData.response_time.toFixed(2)}ms）` : ""}`,
      );
      if (testData.message) {
        showMessage.info(testData.message);
      }
    } catch (error) {
      logger.error("测试智能体失败:", error);
      setTestStatusMap((prev) => ({
        ...prev,
        [id]: {
          state: "error",
          message: "测试智能体失败",
          testedAt: new Date().toISOString(),
        },
      }));
      showMessage.error("测试智能体失败");
    }
  }, []);

  // 批量删除
  const handleBatchDelete = () => {
    if (selectedRowKeys.length === 0) {
      showMessage.warning("请选择要删除的智能体");
      return;
    }
    setBatchDeleteOpen(true);
  };

  const executeBatchDelete = async () => {
    try {
      const results = await batchDeleteMutation.mutateAsync(selectedRowKeys);

      let successCount = 0;
      let errorCount = 0;
      results.forEach((r) => {
        if (r.status === "fulfilled" && r.value?.success) {
          successCount++;
        } else {
          errorCount++;
        }
      });

      setSelectedRowKeys([]);

      if (errorCount === 0) {
        showMessage.success(`成功删除 ${successCount} 个智能体`);
      } else if (successCount > 0) {
        showMessage.warning(
          `成功删除 ${successCount} 个智能体，${errorCount} 个删除失败`,
        );
      } else {
        showMessage.error(
          `批量删除失败，所有 ${errorCount} 个智能体删除失败`,
        );
      }
    } catch (error) {
      logger.error("批量删除失败:", error);
      showMessage.error("批量删除失败");
    } finally {
      setBatchDeleteOpen(false);
    }
  };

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
    return filteredAgents.reduce<RowSelectionState>((acc, agent) => {
      const id = String(agent.id);
      if (selectedIds.has(id)) {
        acc[id] = true;
      }
      return acc;
    }, {});
  }, [filteredAgents, selectedRowKeys]);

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

  const table = useReactTable({
    data: filteredAgents,
    columns,
    state: { rowSelection },
    getRowId: (row) => String(row.id),
    enableRowSelection: true,
    onRowSelectionChange: handleRowSelectionChange,
    getCoreRowModel: getCoreRowModel(),
  });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const statisticsDefaults: AgentStatisticsData = {
    total: 0,
    generalCount: 0,
    difyCount: 0,
    activeCount: 0,
    total_agents: 0,
    active_agents: 0,
    deleted_agents: 0,
    api_errors: 0,
  };

  const workspaceToolbar = (
    <>
      <StatisticsCards
        data={statisticsData || statisticsDefaults}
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
          filteredAgents.length === 0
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
          filteredAgents.length === 0
        }
        emptyDescription="暂无智能体数据，创建后即可在对话与教学场景中启用"
        emptyAction={
          <Button type="button" onClick={handleAddAgent}>
            <Plus className="h-4 w-4" />
            添加第一个智能体
          </Button>
        }
        pagination={
          filteredAgents.length > 0 ? (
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

      {/* 智能体表单弹窗 */}
      <AgentForm
        visible={formVisible}
        editingAgent={editingAgent}
        onSubmit={handleFormSubmit}
        onCancel={() => setFormVisible(false)}
      />

      {/* 智能体详情弹窗 */}
      <AgentDetail
        visible={detailVisible}
        agent={
          currentAgent
            ? (agents.find((item) => item.id === currentAgent.id) ??
              currentAgent)
            : null
        }
        lastTestResult={
          currentAgent ? testStatusMap[currentAgent.id] : undefined
        }
        onClose={() => setDetailVisible(false)}
        onEdit={handleEdit}
        onTestAgent={handleTestAgent}
      />

      {/* 单个删除确认弹窗 */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="确认删除智能体"
        description={`确定要删除智能体「${deleteTarget?.agent_name || deleteTarget?.name || ""}」吗？此操作不可恢复。`}
        confirmText="删除"
        variant="destructive"
        onConfirm={executeDelete}
      />

      {/* 批量删除确认弹窗 */}
      <ConfirmDialog
        open={batchDeleteOpen}
        onOpenChange={setBatchDeleteOpen}
        title="确认删除"
        description={`确定要删除选中的 ${selectedRowKeys.length} 个智能体吗？此操作不可恢复。`}
        confirmText="删除"
        variant="destructive"
        onConfirm={executeBatchDelete}
      />

      {/* 连接测试输入弹窗 */}
      <Dialog
        open={Boolean(testDialogTarget)}
        onOpenChange={(open) => !open && setTestDialogTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>测试智能体连接</DialogTitle>
            <DialogDescription>
              向「{testDialogTarget?.name || ""}」发送一条测试消息，验证模型接口可用性与响应耗时。
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!testDialogTarget) return;
              void executeTestAgent(testDialogTarget.id, testPromptInput);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="agent-test-prompt-input">测试消息</Label>
              <Input
                id="agent-test-prompt-input"
                value={testPromptInput}
                onChange={(e) => setTestPromptInput(e.target.value)}
                placeholder="请输入测试消息"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTestDialogTarget(null)}
              >
                取消
              </Button>
              <Button type="submit" size="sm">
                发送测试
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
};

export default AdminAIAgents;
