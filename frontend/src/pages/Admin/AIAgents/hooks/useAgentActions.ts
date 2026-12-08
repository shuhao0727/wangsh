/**
 * AI 智能体管理 — 列表操作与弹窗状态 Hook
 */
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { showMessage } from "@/lib/toast";
import { aiAgentsApi, type AgentFormValues, type AIAgent } from "@services/agents";
import { logger } from "@services/logger";
import {
  useBatchDeleteAgents,
  useCreateAgent,
  useDeleteAgent,
  useUpdateAgent,
} from "@hooks/queries/useAIAgentsQuery";
import type { AgentTestStatus } from "../components/columns";

interface UseAgentActionsParams {
  selectedRowKeys: number[];
  setSelectedRowKeys: Dispatch<SetStateAction<number[]>>;
}

function normalizeClearable(val: string | null | undefined): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  return val.trim() || null;
}

export function useAgentActions({
  selectedRowKeys,
  setSelectedRowKeys,
}: UseAgentActionsParams) {
  const [testStatusMap, setTestStatusMap] = useState<Record<number, AgentTestStatus>>({});
  const [formVisible, setFormVisible] = useState(false);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AIAgent | null>(null);
  const [editingAgent, setEditingAgent] = useState<AIAgent | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [currentAgent, setCurrentAgent] = useState<AIAgent | null>(null);
  const [testDialogTarget, setTestDialogTarget] = useState<{ id: number; name: string } | null>(
    null,
  );
  const [testPromptInput, setTestPromptInput] = useState("你好，请介绍一下你自己");

  const createAgentMutation = useCreateAgent();
  const updateAgentMutation = useUpdateAgent();
  const deleteAgentMutation = useDeleteAgent();
  const batchDeleteMutation = useBatchDeleteAgents();

  const handleAddAgent = useCallback(() => {
    setEditingAgent(null);
    setFormVisible(true);
  }, []);

  const handleEdit = useCallback((record: AIAgent) => {
    setEditingAgent(record);
    setFormVisible(true);
  }, []);

  const handleDeleteRequest = useCallback((record: AIAgent) => {
    setDeleteTarget(record);
  }, []);

  const executeDelete = useCallback(async () => {
    if (!deleteTarget) return;
    try {
      const response = await deleteAgentMutation.mutateAsync(deleteTarget.id);
      if (response.success) {
        showMessage.success("智能体删除成功");
        setSelectedRowKeys((prev) => prev.filter((key) => key !== deleteTarget.id));
      } else {
        showMessage.error(response.message || "删除智能体失败");
      }
    } catch (error) {
      logger.error("删除智能体失败:", error);
      showMessage.error(
        (error instanceof Error && error.message) || "删除智能体失败",
      );
    } finally {
      setDeleteTarget(null);
    }
  }, [deleteAgentMutation, deleteTarget, setSelectedRowKeys]);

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
        showMessage.error(
          (error instanceof Error && error.message) || "更新智能体状态失败",
        );
      }
    },
    [updateAgentMutation],
  );

  const handleFormSubmit = useCallback(
    async (values: AgentFormValues) => {
      try {
        if (editingAgent) {
          // 更新现有智能体：保留显式 null 以支持清空可选文本字段
          const modelNameRaw = Array.isArray(values.model_name)
            ? (values.model_name[0] ?? null)
            : values.model_name;
          const response = await updateAgentMutation.mutateAsync({
            id: editingAgent.id,
            data: {
              name: values.name,
              agent_type: values.agent_type,
              description: normalizeClearable(values.description),
              model_name: normalizeClearable(modelNameRaw),
              system_prompt: normalizeClearable(values.system_prompt),
              api_endpoint: values.api_endpoint,
              api_key: values.api_key || undefined,
              clear_api_key: values.clear_api_key,
              is_active: values.is_active,
              visibility: values.visibility,
            },
          });
          if (response.success) {
            showMessage.success("智能体信息更新成功");
            setFormVisible(false);
          } else {
            showMessage.error(response.message || "更新智能体信息失败");
          }
        } else {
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
            visibility: values.visibility || "student",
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
        showMessage.error(
          (error instanceof Error && error.message) || "保存智能体信息失败",
        );
      }
    },
    [createAgentMutation, editingAgent, updateAgentMutation],
  );

  const handleViewDetails = useCallback((record: AIAgent) => {
    setCurrentAgent(record);
    setDetailVisible(true);
  }, []);

  const handleTestAgent = useCallback((id: number, name: string) => {
    setTestPromptInput("你好，请介绍一下你自己");
    setTestDialogTarget({ id, name });
  }, []);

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

  const handleBatchDelete = useCallback(() => {
    if (selectedRowKeys.length === 0) {
      showMessage.warning("请选择要删除的智能体");
      return;
    }
    setBatchDeleteOpen(true);
  }, [selectedRowKeys.length]);

  const executeBatchDelete = useCallback(async () => {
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
  }, [batchDeleteMutation, selectedRowKeys, setSelectedRowKeys]);

  return {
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
  };
}
