import type { AxiosRequestConfig, AxiosResponse } from "axios";
import { api } from "@/services";

export const PYTHONLAB_V2_ROOT = "/api/v2/pythonlab";

function pythonlabApiPath(path: string): string {
  if (!path) return PYTHONLAB_V2_ROOT;
  return path.startsWith("/") ? `${PYTHONLAB_V2_ROOT}${path}` : `${PYTHONLAB_V2_ROOT}/${path}`;
}

function withPythonlabBase(config?: AxiosRequestConfig): AxiosRequestConfig {
  return {
    ...config,
    baseURL: "",
  };
}

const pythonlabV2Client = {
  get<T = unknown>(path: string, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> {
    return api.client.get<T>(pythonlabApiPath(path), withPythonlabBase(config));
  },
  post<T = unknown>(path: string, data?: unknown, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> {
    return api.client.post<T>(pythonlabApiPath(path), data, withPythonlabBase(config));
  },
};

export const pythonlabAiApi = {
  testAgent: async (
    config: { api_url: string; api_key: string; prompt_template?: string; model?: string },
    options?: { timeoutMs?: number; silent?: boolean },
  ): Promise<{ success: boolean; error?: string }> => {
    const resp = await pythonlabV2Client.post<{ success: boolean; error?: string }>(
      "/flow/test_agent_connection",
      config,
      { timeout: options?.timeoutMs, silent: options?.silent },
    );
    return resp.data;
  },
  getPromptTemplate: async (): Promise<{ content: string }> => {
    const resp = await pythonlabV2Client.get<{ content: string }>("/flow/prompt_template");
    return resp.data;
  },
  savePromptTemplate: async (content: string): Promise<{ success: boolean }> => {
    const resp = await pythonlabV2Client.post<{ success: boolean }>("/flow/prompt_template", { content });
    return resp.data;
  },
  chatWithAI: async (
    messages: Array<{ role: string; content: string }>,
    options?: { silent?: boolean; timeoutMs?: number },
  ): Promise<{ message?: string; error?: string }> => {
    const resp = await pythonlabV2Client.post<{ message?: string; error?: string }>(
      "/ai/chat",
      { messages },
      { silent: options?.silent, timeout: options?.timeoutMs ?? 60_000 },
    );
    return resp.data;
  },
  optimizeCode: async (code: string): Promise<{ optimized_code: string; log_id: number; rollback_id: string }> => {
    const resp = await pythonlabV2Client.post<{ optimized_code: string; log_id: number; rollback_id: string }>(
      "/optimize/code",
      { code },
      { timeout: 60_000, silent: true },
    );
    return resp.data;
  },
  applyOptimization: async (logId: number): Promise<{ success: boolean }> => {
    const resp = await pythonlabV2Client.post<{ success: boolean }>(`/optimize/apply/${logId}`);
    return resp.data;
  },
  rollbackOptimization: async (logId: number): Promise<{ original_content: unknown; type: string }> => {
    const resp = await pythonlabV2Client.get<{ original_content: unknown; type: string }>(
      `/optimize/rollback/${logId}`,
    );
    return resp.data;
  },
};

export const pythonlabFlowApi = pythonlabAiApi;
