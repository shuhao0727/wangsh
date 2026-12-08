import type React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiAgentsApi } from "@services/agents";
import type { AgentStatisticsData, AIAgent } from "@services/znt/types";
import {
  useAgentsList,
  useAgentStatistics,
  useBatchDeleteAgents,
  useCreateAgent,
  useUpdateAgent,
  useDeleteAgent,
} from "./useAIAgentsQuery";
import { queryKeys } from "./queryKeys";

vi.mock("@services/agents", () => ({
  aiAgentsApi: {
    getAgents: vi.fn(),
    getAgentStatistics: vi.fn(),
    createAgent: vi.fn(),
    updateAgent: vi.fn(),
    deleteAgent: vi.fn(),
  },
}));

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, Wrapper };
}

describe("useAIAgentsQuery error propagation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("throws error with HTTP status when useAgentsList receives success:false", async () => {
    vi.mocked(aiAgentsApi.getAgents).mockResolvedValueOnce({
      success: false,
      status: 403,
      message: "无权访问",
      data: { items: [], total: 0, page: 1, page_size: 20, total_pages: 0 },
    });
    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => useAgentsList({ page: 1, pageSize: 20 }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect((result.current.error as Error & { status?: number })?.status).toBe(403);
    expect(result.current.error?.message).toBe("无权访问");
  });

  it("throws error when useAgentStatistics receives success:false", async () => {
    vi.mocked(aiAgentsApi.getAgentStatistics).mockResolvedValueOnce({
      success: false,
      status: 500,
      message: "统计查询失败",
      data: {} as AgentStatisticsData,
    });
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useAgentStatistics(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe("统计查询失败");
  });

  it("rejects create and delete mutations when response.success is false without invalidating queries", async () => {
    const { client, Wrapper } = createWrapper();
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");

    vi.mocked(aiAgentsApi.createAgent).mockResolvedValueOnce({
      success: false,
      status: 400,
      message: "名称重复",
      data: {} as AIAgent,
    });
    const createHook = renderHook(() => useCreateAgent(), { wrapper: Wrapper });
    await expect(
      createHook.result.current.mutateAsync({ name: "dup", agent_type: "general", is_active: true }),
    ).rejects.toThrow("名称重复");

    vi.mocked(aiAgentsApi.deleteAgent).mockResolvedValueOnce({
      success: false,
      status: 403,
      message: "禁止删除",
      data: false,
    });
    const deleteHook = renderHook(() => useDeleteAgent(), { wrapper: Wrapper });
    await expect(deleteHook.result.current.mutateAsync(7)).rejects.toThrow("禁止删除");
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("invalidates aiAgents, activeAgents, and discussion.allAgents on create/update success", async () => {
    const { client, Wrapper } = createWrapper();
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");
    vi.mocked(aiAgentsApi.createAgent).mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { id: 1, name: "A", agent_type: "general", is_active: true, is_deleted: false, created_at: "2026-12-08T00:00:00Z" },
    });
    vi.mocked(aiAgentsApi.updateAgent).mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { id: 1, name: "B", agent_type: "general", is_active: true, is_deleted: false, created_at: "2026-12-08T00:00:00Z" },
    });

    const createHook = renderHook(() => useCreateAgent(), { wrapper: Wrapper });
    await createHook.result.current.mutateAsync({ name: "A", agent_type: "general", is_active: true });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.aiAgents.all });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.activeAgents.all });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.discussion.allAgents() });

    invalidateSpy.mockClear();
    const updateHook = renderHook(() => useUpdateAgent(), { wrapper: Wrapper });
    await updateHook.result.current.mutateAsync({ id: 1, data: { name: "B" } });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.aiAgents.all });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.activeAgents.all });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.discussion.allAgents() });
  });

  it("marks failed items as rejected in useBatchDeleteAgents", async () => {
    const { Wrapper } = createWrapper();
    vi.mocked(aiAgentsApi.deleteAgent)
      .mockResolvedValueOnce({ success: true, data: true, message: "ok" })
      .mockResolvedValueOnce({ success: false, status: 404, data: false, message: "不存在" });

    const hook = renderHook(() => useBatchDeleteAgents(), { wrapper: Wrapper });
    const settled = await hook.result.current.mutateAsync([1, 2]);
    expect(settled[0].status).toBe("fulfilled");
    expect(settled[1].status).toBe("rejected");
  });
});
