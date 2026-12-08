/**
 * AI 智能体表单 schema、数据类型与表单转换辅助函数
 */
import { z } from "zod";
import type { AgentFormValues, AIAgent } from "@services/agents";

export const agentFormSchema = z.object({
  name: z.string().trim().min(1, "请输入名称"),
  agent_type: z.enum(["general", "dify"]),
  model_name: z.string(),
  description: z.string(),
  api_endpoint: z
    .string()
    .trim()
    .min(1, "请输入API地址")
    .url("请输入有效的URL"),
  api_key: z
    .string()
    .refine((value) => value.trim() === "" || value.trim().length >= 8, {
      message: "至少8位",
    }),
  clear_api_key: z.boolean(),
  is_active: z.boolean(),
  visibility: z.enum(["student", "backend_only"]),
  system_prompt: z.string().max(8000, "系统提示词不能超过8000字"),
});

export type FormValues = z.infer<typeof agentFormSchema>;

export type UITestResult = {
  success: boolean;
  message: string;
  timestamp: string;
  response_time?: number;
  provider?: string;
  model_count?: number;
};

export const EMPTY_VALUES: FormValues = {
  name: "",
  agent_type: "general",
  model_name: "",
  description: "",
  api_endpoint: "",
  api_key: "",
  clear_api_key: false,
  is_active: true,
  visibility: "student",
  system_prompt: "",
};

export function buildAgentFormValues(editingAgent: AIAgent | null): FormValues {
  if (!editingAgent) {
    return EMPTY_VALUES;
  }
  return {
    name: editingAgent.name || editingAgent.agent_name || "",
    agent_type: editingAgent.agent_type === "dify" ? "dify" : "general",
    model_name: editingAgent.model_name || "",
    description: editingAgent.description || "",
    api_endpoint: editingAgent.api_endpoint || "",
    api_key: "",
    clear_api_key: false,
    is_active: editingAgent.is_active ?? true,
    visibility: editingAgent.visibility === "backend_only" ? "backend_only" : "student",
    system_prompt: editingAgent.system_prompt || "",
  };
}

export function buildAgentSubmitPayload(
  values: FormValues,
  isEditing: boolean,
): AgentFormValues {
  const trimmedModel = values.model_name.trim();
  const trimmedDesc = values.description.trim();
  const trimmedPrompt = values.system_prompt.trim();
  const trimmedKey = values.api_key.trim();
  return {
    name: values.name.trim(),
    agent_type: values.agent_type,
    model_name: isEditing ? (trimmedModel || null) : (trimmedModel || undefined),
    description: isEditing ? (trimmedDesc || null) : (trimmedDesc || undefined),
    api_endpoint: values.api_endpoint.trim() || undefined,
    api_key: trimmedKey || undefined,
    clear_api_key: isEditing && values.clear_api_key && !trimmedKey ? true : undefined,
    is_active: values.is_active,
    visibility: values.visibility,
    system_prompt: isEditing ? (trimmedPrompt || null) : (trimmedPrompt || undefined),
  };
}
