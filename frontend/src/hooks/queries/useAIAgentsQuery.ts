import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { aiAgentsApi } from "@services/agents";
import type { AgentFormValues } from "@services/znt/types";
import { queryKeys } from "./queryKeys";

/** @deprecated Use queryKeys.aiAgents instead */
export const AI_AGENTS_QUERY_KEY = "ai-agents";

export function invalidateAgentCatalogQueries(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.aiAgents.all });
  void queryClient.invalidateQueries({ queryKey: queryKeys.activeAgents.all });
  void queryClient.invalidateQueries({ queryKey: queryKeys.discussion.allAgents() });
}

type ApiResponseError = Error & { status?: number };

function throwApiFailure(
  response: { message?: string; status?: number },
  fallbackMessage: string,
): never {
  const err = new Error(response.message || fallbackMessage) as ApiResponseError;
  if (typeof response.status === "number") {
    err.status = response.status;
  }
  throw err;
}

export function useAgentsList(params: {
  page: number;
  pageSize: number;
  search?: string;
  agentType?: string;
  isActive?: boolean;
}) {
  return useQuery({
    queryKey: queryKeys.aiAgents.list(params),
    queryFn: async () => {
      const response = await aiAgentsApi.getAgents({
        skip: (params.page - 1) * params.pageSize,
        limit: params.pageSize,
        search: params.search,
        agent_type: params.agentType,
        is_active: params.isActive,
      });
      if (!response.success) {
        throwApiFailure(response, "获取智能体列表失败");
      }
      return response.data;
    },
    placeholderData: (prev) => prev,
  });
}

export function useAgentStatistics() {
  return useQuery({
    queryKey: queryKeys.aiAgents.statistics(),
    queryFn: async () => {
      const response = await aiAgentsApi.getAgentStatistics();
      if (!response.success) {
        throwApiFailure(response, "获取智能体统计数据失败");
      }
      return response.data;
    },
  });
}

export function useCreateAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: AgentFormValues) => {
      const response = await aiAgentsApi.createAgent(data);
      if (!response.success) {
        throwApiFailure(response, "创建智能体失败");
      }
      return response;
    },
    onSuccess: () => {
      invalidateAgentCatalogQueries(queryClient);
    },
  });
}

export function useUpdateAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<AgentFormValues> }) => {
      const response = await aiAgentsApi.updateAgent(id, data);
      if (!response.success) {
        throwApiFailure(response, "更新智能体信息失败");
      }
      return response;
    },
    onSuccess: () => {
      invalidateAgentCatalogQueries(queryClient);
    },
  });
}

export function useDeleteAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const response = await aiAgentsApi.deleteAgent(id);
      if (!response.success) {
        throwApiFailure(response, "删除智能体失败");
      }
      return response;
    },
    onSuccess: () => {
      invalidateAgentCatalogQueries(queryClient);
    },
  });
}

export function useBatchDeleteAgents() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: number[]) => {
      const results = await Promise.allSettled(
        ids.map(async (id) => {
          const response = await aiAgentsApi.deleteAgent(id);
          if (!response.success) {
            throwApiFailure(response, "删除智能体失败");
          }
          return response;
        }),
      );
      return results;
    },
    onSuccess: (results) => {
      if (results.some((r) => r.status === "fulfilled")) {
        invalidateAgentCatalogQueries(queryClient);
      }
    },
  });
}
