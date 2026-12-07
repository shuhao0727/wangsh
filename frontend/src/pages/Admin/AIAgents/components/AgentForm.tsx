/**
 * AI智能体表单组件
 */
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import React, { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Bolt,
  CheckCircle2,
  CircleX,
  Cloud,
  Eye,
  Loader2,
  PlayCircle,
  RefreshCw,
} from "lucide-react";

import { aiAgentsApi } from "@/services/znt/api";
import type {
  AgentFormValues,
  AIAgent,
  AIModelInfo,
  ModelDiscoveryResponse,
} from "@/services/znt/types";
import { logger } from "@services/logger";

const AgentTypeOptions = [
  { value: "general", label: "通用智能体", icon: <Bolt className="h-4 w-4" /> },
  { value: "dify", label: "Dify智能体", icon: <Cloud className="h-4 w-4" /> },
];

interface AgentFormProps {
  visible: boolean;
  editingAgent: AIAgent | null;
  onSubmit: (values: AgentFormValues) => void;
  onCancel: () => void;
}

const agentFormSchema = z.object({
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
  is_active: z.boolean(),
  system_prompt: z.string().max(8000, "系统提示词不能超过8000字"),
});

type FormValues = z.infer<typeof agentFormSchema>;

type UITestResult = {
  success: boolean;
  message: string;
  timestamp: string;
  response_time?: number;
  provider?: string;
  model_count?: number;
};

const EMPTY_VALUES: FormValues = {
  name: "",
  agent_type: "general",
  model_name: "",
  description: "",
  api_endpoint: "",
  api_key: "",
  is_active: true,
  system_prompt: "",
};

const AgentForm: React.FC<AgentFormProps> = ({
  visible,
  editingAgent,
  onSubmit,
  onCancel,
}) => {
  const form = useForm<FormValues>({
    resolver: zodResolver(agentFormSchema),
    defaultValues: EMPTY_VALUES,
    mode: "onChange",
  });

  const formValues = form.watch() as FormValues;
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<UITestResult | null>(null);
  const [availableModels, setAvailableModels] = useState<AIModelInfo[]>([]);
  const [discoveringModels, setDiscoveringModels] = useState(false);
  const [modelDiscoveryResult, setModelDiscoveryResult] =
    useState<ModelDiscoveryResponse | null>(null);
  const [revealVisible, setRevealVisible] = useState(false);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealedKeyVisible, setRevealedKeyVisible] = useState(false);
  const [revealedApiKey, setRevealedApiKey] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  const watchedApiEndpoint = form.watch("api_endpoint");
  const watchedSystemPrompt = form.watch("system_prompt");
  // Dify 的模型由平台侧应用决定，请求体不携带模型名，因此不展示该字段
  const isDifyAgent = form.watch("agent_type") === "dify";

  const canTest = Boolean(editingAgent?.id && editingAgent.api_endpoint?.trim() && editingAgent.has_api_key);
  const hasConnectionDraft = Boolean(editingAgent && (
    formValues.agent_type !== (editingAgent.agent_type === "dify" ? "dify" : "general") ||
    formValues.api_endpoint?.trim() !== (editingAgent.api_endpoint || "").trim() ||
    formValues.model_name?.trim() !== (editingAgent.model_name || "").trim() ||
    formValues.api_key?.trim()
  ));

  useEffect(() => {
    if (!visible) return;
    if (editingAgent) {
      form.reset({
        name: editingAgent.name || editingAgent.agent_name || "",
        agent_type: editingAgent.agent_type === "dify" ? "dify" : "general",
        model_name: editingAgent.model_name || "",
        description: editingAgent.description || "",
        api_endpoint: editingAgent.api_endpoint || "",
        api_key: "",
        is_active: editingAgent.is_active ?? true,
        system_prompt: editingAgent.system_prompt || "",
      });
    } else {
      form.reset(EMPTY_VALUES);
    }
    setTestResult(null);
    setAvailableModels([]);
    setModelDiscoveryResult(null);
    setAdminPassword("");
    setRevealedApiKey("");
    setRevealVisible(false);
    setRevealedKeyVisible(false);
  }, [editingAgent, form, visible]);

  const resetTestState = () => {
    setTestResult(null);
  };

  const setField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    form.setValue(key as any, value as any, {
      shouldDirty: true,
      shouldValidate: true,
    });
    // 修改 API 端点时清掉旧模型列表
    if (key === "api_endpoint" && availableModels.length > 0) {
      setAvailableModels([]);
      setModelDiscoveryResult(null);
    }
    if (key !== "model_name") {
      resetTestState();
    }
  };

  const handleFormSubmit = async (values: FormValues) => {
    const cleaned: AgentFormValues = {
      name: values.name.trim(),
      agent_type: values.agent_type,
      model_name: values.model_name.trim() || undefined,
      description: values.description.trim() || undefined,
      api_endpoint: values.api_endpoint.trim() || undefined,
      api_key: values.api_key.trim() || undefined,
      is_active: values.is_active,
      system_prompt: values.system_prompt.trim() || undefined,
    };
    onSubmit(cleaned);
  };

  const handleRevealApiKey = async () => {
    if (!editingAgent?.id) return;
    if (!adminPassword.trim()) {
      showMessage.warning("请输入管理员密码");
      return;
    }
    try {
      setRevealLoading(true);
      const resp = await aiAgentsApi.revealApiKey(editingAgent.id, adminPassword);
      if (!resp.success || !resp.data) {
        showMessage.error(resp.message || "获取API密钥失败");
        return;
      }
      setField("api_key", resp.data);
      setRevealVisible(false);
      setAdminPassword("");
      setRevealedApiKey(resp.data);
      setRevealedKeyVisible(true);
      showMessage.success("API密钥获取成功");
    } catch (error: any) {
      showMessage.error(error?.message || "请求失败");
    } finally {
      setRevealLoading(false);
    }
  };

  const discoverModels = useCallback(async (useSavedConnection = false) => {
    const values = form.getValues();
    const apiEndpoint = values.api_endpoint.trim();
    const apiKey = values.api_key.trim();
    const savedAgentId = editingAgent?.has_api_key ? editingAgent.id : undefined;
    const agentId = useSavedConnection || !apiKey ? savedAgentId : undefined;
    if (useSavedConnection ? !agentId : !apiEndpoint || (!apiKey && !agentId)) return;

    setDiscoveringModels(true);
    setModelDiscoveryResult(null);
    setAvailableModels([]);

    try {
      const result = agentId
        ? await aiAgentsApi.discoverModelsByAgentId(agentId)
        : await aiAgentsApi.discoverModels({
            api_endpoint: apiEndpoint,
            api_key: apiKey,
          });
      setModelDiscoveryResult(result);
      if (result.success && result.models.length > 0) {
        setAvailableModels(result.models);
      }
    } catch (error) {
      logger.warn("模型发现失败:", error);
      setModelDiscoveryResult({
        success: false,
        provider: "custom",
        models: [],
        total_count: 0,
        error_message: "模型发现请求失败，请检查 API 地址和密钥",
        response_time_ms: 0,
      });
    } finally {
      setDiscoveringModels(false);
    }
  }, [form, editingAgent]);

  const handleTest = async () => {
    if (!editingAgent?.id || !canTest) return;
    setTesting(true);
    setTestResult(null);
    try {
      const { data } = await aiAgentsApi.testAgent(editingAgent.id, "测试API连接");
      // 外层 success 只表示请求完成，连接结果取后端 data.success。
      const passed = data.success === true;
      setTestResult({
        success: passed,
        message: (typeof data.message === "string" && data.message) || (passed ? "连接测试成功" : "测试失败"),
        timestamp: new Date().toISOString(),
        response_time: typeof data.response_time === "number" ? data.response_time : undefined,
      });
      if (!hasConnectionDraft && !isDifyAgent) await discoverModels(true);
    } catch (error) {
      logger.warn("智能体测试失败:", error);
      setTestResult({ success: false, message: "测试失败", timestamp: new Date().toISOString() });
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <Dialog open={visible} onOpenChange={(next) => !next && onCancel()}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingAgent ? "编辑智能体" : "添加智能体"}</DialogTitle>
            <DialogDescription>
              配置智能体基础信息、API 接入参数与启用状态。
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              className="space-y-5"
              onSubmit={form.handleSubmit(handleFormSubmit)}
            >
              {/* 分区 1：基本信息 */}
              <section className="space-y-3.5" aria-label="基本信息">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 text-xs font-medium tracking-wide text-text-tertiary">
                    基本信息
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="name"
                    render={() => (
                      <FormItem>
                        <FormLabel>名称</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="如：MiniMax"
                            value={formValues.name}
                            onChange={(e) => setField("name", e.target.value)}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="agent_type"
                    render={() => (
                      <FormItem>
                        <FormLabel>类型</FormLabel>
                        <Select
                          value={formValues.agent_type}
                          onValueChange={(v) =>
                            setField("agent_type", v as "general" | "dify")
                          }
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="请选择类型" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {AgentTypeOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                <span className="flex items-center gap-2">
                                  {option.icon}
                                  {option.label}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="description"
                  render={() => (
                    <FormItem>
                      <FormLabel>描述</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="简要说明智能体的用途或适用课程（可选）"
                          rows={2}
                          value={formValues.description}
                          onChange={(e) => setField("description", e.target.value)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </section>

              {/* 分区 2：接口配置 */}
              <section
                className="space-y-3.5 border-t border-[var(--ws-color-border-secondary)] pt-4"
                aria-label="接口配置"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-xs font-medium tracking-wide text-text-tertiary">
                    接口配置
                  </h3>
                  {isDifyAgent ? (
                    <span className="text-xs text-text-tertiary">
                      Dify 模型由平台侧应用配置决定
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="api_endpoint"
                    render={() => (
                      <FormItem>
                        <div className="flex min-h-5 items-center gap-2">
                          <FormLabel>API 地址</FormLabel>
                        </div>
                        <FormControl>
                          <Input
                            className="font-mono text-xs sm:text-sm"
                            placeholder="https://api.siliconflow.cn/v1"
                            value={formValues.api_endpoint}
                            onChange={(e) =>
                              setField("api_endpoint", e.target.value)
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="api_key"
                    render={() => (
                      <FormItem>
                        <div className="flex min-h-5 items-center justify-between gap-2">
                          <FormLabel>API 密钥</FormLabel>
                          {editingAgent?.id && editingAgent.has_api_key ? (
                            <Button
                              type="button"
                              variant="link"
                              size="sm"
                              className="h-auto p-0 text-xs"
                              onClick={() => {
                                setAdminPassword("");
                                setRevealVisible(true);
                              }}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              查看
                            </Button>
                          ) : null}
                        </div>
                        <FormControl>
                          <Input
                            type="password"
                            className="font-mono"
                            placeholder={
                              editingAgent?.has_api_key
                                ? `已保存（****${editingAgent.api_key_last4 || ""}）`
                                : "请输入API密钥"
                            }
                            value={formValues.api_key}
                            onChange={(e) => setField("api_key", e.target.value)}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {!isDifyAgent && (
                  <FormField
                    control={form.control}
                    name="model_name"
                    render={() => (
                      <FormItem>
                        <div className="flex min-h-5 items-center justify-between gap-2">
                          <FormLabel>模型</FormLabel>
                          {discoveringModels ? (
                            <span className="inline-flex items-center gap-1 text-xs text-text-tertiary">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                              发现中
                            </span>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-auto px-1.5 py-0.5 text-xs text-text-secondary hover:text-primary"
                              onClick={() => void discoverModels()}
                              disabled={!watchedApiEndpoint?.trim()}
                              title="重新获取可用模型列表"
                            >
                              <RefreshCw className="h-3 w-3" />
                              刷新模型
                            </Button>
                          )}
                        </div>
                        {availableModels.length > 0 ? (
                          <Select
                            value={formValues.model_name || ""}
                            onValueChange={(v) => {
                              if (v === "__custom__") {
                                setAvailableModels([]);
                                return;
                              }
                              setField("model_name", v);
                            }}
                          >
                            <FormControl>
                              <SelectTrigger className="font-mono text-xs sm:text-sm">
                                <SelectValue placeholder="请选择模型" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {availableModels.map((model) => (
                                <SelectItem key={model.id} value={model.id}>
                                  {model.id}
                                </SelectItem>
                              ))}
                              <SelectItem value="__custom__">
                                手动输入其他模型...
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          <FormControl>
                            <Input
                              className="font-mono text-xs sm:text-sm"
                              placeholder={
                                discoveringModels
                                  ? "正在发现可用模型..."
                                  : "测试连接或点击「刷新模型」获取列表"
                              }
                              value={formValues.model_name}
                              onChange={(e) =>
                                setField("model_name", e.target.value)
                              }
                              disabled={discoveringModels}
                            />
                          </FormControl>
                        )}
                        {formValues.model_name &&
                          availableModels.length > 0 &&
                          !availableModels.some(
                            (m) => m.id === formValues.model_name,
                          ) && (
                            <p className="text-xs text-warning">
                              当前模型不在发现列表中，请确认模型名称正确
                            </p>
                          )}
                        <p className="text-xs text-text-tertiary">
                          {discoveringModels
                            ? "正在发现可用模型..."
                            : modelDiscoveryResult?.success
                              ? `已发现 ${availableModels.length} 个模型`
                              : modelDiscoveryResult?.success === false
                                ? `发现失败: ${
                                    modelDiscoveryResult.error_message ||
                                    "未知错误"
                                  }`
                                : "点击「刷新模型」或「测试连接」获取可用模型列表"}
                        </p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="system_prompt"
                  render={() => (
                    <FormItem>
                      <div className="flex items-center justify-between gap-2">
                        <FormLabel>系统提示词</FormLabel>
                        <span className="font-mono text-xs tabular-nums text-text-tertiary">
                          {watchedSystemPrompt?.length || 0} / 8000
                        </span>
                      </div>
                      <FormControl>
                        <Textarea
                          placeholder="设置智能体的角色和行为约束（可选）"
                          rows={3}
                          maxLength={8000}
                          value={formValues.system_prompt}
                          onChange={(e) =>
                            setField("system_prompt", e.target.value)
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </section>

              {/* 分区 3：开关与连接测试 */}
              <section
                className="space-y-3 border-t border-[var(--ws-color-border-secondary)] pt-4"
                aria-label="开关与状态"
              >
                <FormField
                  control={form.control}
                  name="is_active"
                  render={() => (
                    <FormItem className="space-y-0">
                      <div className="flex items-center justify-between gap-4 rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-4 py-3">
                        <div className="min-w-0">
                          <FormLabel className="text-sm font-medium text-text-base">
                            启用状态
                          </FormLabel>
                          <p className="m-0 mt-0.5 text-xs text-text-tertiary">
                            {formValues.is_active
                              ? "开启后该智能体将在前台对话与课堂模块中可见"
                              : "停用后前台将暂时隐藏此智能体，不影响已有历史记录"}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span
                            className={`text-xs font-medium ${
                              formValues.is_active
                                ? "text-success"
                                : "text-text-tertiary"
                            }`}
                          >
                            {formValues.is_active ? "启用" : "停用"}
                          </span>
                          <FormControl>
                            <Switch
                              checked={formValues.is_active}
                              onCheckedChange={(checked) =>
                                setField("is_active", checked)
                              }
                            />
                          </FormControl>
                        </div>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {canTest && hasConnectionDraft && (
                  <p className="m-0 rounded-[var(--ws-radius-sm)] bg-primary-soft px-3.5 py-2 text-xs text-text-secondary">
                    测试使用已保存的连接配置。当前修改保存后生效。
                  </p>
                )}

                {testing ? (
                  <div className="flex items-center justify-center gap-2 rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] py-4 text-sm text-text-secondary">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    正在测试连接...
                  </div>
                ) : null}

                {testResult && !testing ? (
                  <Alert
                    variant={testResult.success ? "default" : "destructive"}
                    className={
                      testResult.success
                        ? "rounded-[var(--ws-radius-sm)] bg-success-soft text-text-base [&>svg]:text-success"
                        : "rounded-[var(--ws-radius-sm)] bg-error-soft"
                    }
                  >
                    {testResult.success ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <CircleX className="h-4 w-4" />
                    )}
                    <AlertTitle>{testResult.message}</AlertTitle>
                    <AlertDescription>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
                        {testResult.response_time ? (
                          <div>响应时间: {testResult.response_time}ms</div>
                        ) : null}
                        {testResult.provider ? (
                          <div>服务商: {testResult.provider}</div>
                        ) : null}
                        {testResult.model_count != null ? (
                          <div>可用模型: {testResult.model_count} 个</div>
                        ) : null}
                      </div>
                    </AlertDescription>
                  </Alert>
                ) : null}
              </section>

              <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:justify-between sm:space-x-0">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleTest}
                          disabled={!canTest || testing}
                        >
                          {testing ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <PlayCircle className="h-4 w-4" />
                          )}
                          测试连接
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {canTest
                        ? "测试已保存的连接配置"
                        : "保存 API 地址和密钥后可测试连接"}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onCancel}
                    disabled={testing}
                  >
                    取消
                  </Button>
                  <Button type="submit" disabled={testing}>
                    {editingAgent ? "保存" : "添加"}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={revealVisible}
        onOpenChange={(next) => !next && setRevealVisible(false)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>验证管理员密码</DialogTitle>
            <DialogDescription>
              请输入当前管理员密码以查看已保存的 API 密钥。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 pt-1">
            <label
              htmlFor="admin-reveal-password"
              className="block text-xs font-medium text-text-secondary"
            >
              管理员密码
            </label>
            <Input
              id="admin-reveal-password"
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleRevealApiKey();
                }
              }}
              placeholder="请输入管理员密码"
            />
          </div>
          <DialogFooter className="border-t border-[var(--ws-color-border-secondary)] pt-3.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRevealVisible(false)}
              disabled={revealLoading}
            >
              取消
            </Button>
            <Button
              type="button"
              onClick={handleRevealApiKey}
              disabled={revealLoading}
            >
              {revealLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              确认
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={revealedKeyVisible}
        onOpenChange={(next) => !next && setRevealedKeyVisible(false)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>API 密钥</DialogTitle>
            <DialogDescription>
              请谨慎处理敏感信息，避免在公开环境泄露。
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] p-3.5">
            <pre className="m-0 whitespace-pre-wrap break-all font-mono text-xs text-text-base">
              {revealedApiKey}
            </pre>
          </div>
          <DialogFooter className="border-t border-[var(--ws-color-border-secondary)] pt-3.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRevealedKeyVisible(false)}
            >
              关闭
            </Button>
            <Button
              type="button"
              onClick={async () => {
                const ok = await copyTextSafe(revealedApiKey);
                if (ok) {
                  showMessage.success("已复制到剪贴板");
                } else {
                  showMessage.error("复制失败");
                }
              }}
            >
              复制
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AgentForm;
