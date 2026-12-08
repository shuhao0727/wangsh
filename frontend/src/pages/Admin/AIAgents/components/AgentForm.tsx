/**
 * AI智能体表单组件
 */
import { showMessage } from "@/lib/toast";
import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Bolt, Cloud, Loader2, PlayCircle } from "lucide-react";

import { aiAgentsApi } from "@services/agents";
import type {
  AgentFormValues,
  AIAgent,
  AIModelInfo,
  ModelDiscoveryResponse,
} from "@services/agents";
import { logger } from "@services/logger";
import {
  agentFormSchema,
  buildAgentFormValues,
  buildAgentSubmitPayload,
  EMPTY_VALUES,
  type FormValues,
  type UITestResult,
} from "./agentFormSchema";
import { AgentApiConfigSection } from "./AgentApiConfigSection";
import { AgentStatusAndTestSection } from "./AgentStatusAndTestSection";
import { AgentRevealKeyDialogs } from "./AgentRevealKeyDialogs";

const AgentTypeOptions = [
  { value: "general", label: "通用智能体", icon: <Bolt className="h-4 w-4" /> },
  { value: "dify", label: "Dify智能体", icon: <Cloud className="h-4 w-4" /> },
];

interface AgentFormProps {
  visible: boolean;
  editingAgent: AIAgent | null;
  canRevealApiKey?: boolean;
  onSubmit: (values: AgentFormValues) => void;
  onCancel: () => void;
}

const AgentForm: React.FC<AgentFormProps> = ({
  visible,
  editingAgent,
  canRevealApiKey = false,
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

  const canTest = Boolean(
    editingAgent?.id && editingAgent.api_endpoint?.trim() && editingAgent.has_api_key,
  );
  const hasConnectionDraft = Boolean(
    editingAgent &&
      (formValues.agent_type !== (editingAgent.agent_type === "dify" ? "dify" : "general") ||
        formValues.api_endpoint?.trim() !== (editingAgent.api_endpoint || "").trim() ||
        formValues.model_name?.trim() !== (editingAgent.model_name || "").trim() ||
        formValues.api_key?.trim()),
  );

  useEffect(() => {
    if (!visible) return;
    form.reset(buildAgentFormValues(editingAgent));
    setTestResult(null);
    setAvailableModels([]);
    setModelDiscoveryResult(null);
    setAdminPassword("");
    setRevealedApiKey("");
    setRevealVisible(false);
    setRevealedKeyVisible(false);
  }, [editingAgent, form, visible]);

  const setField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    form.setValue(key as never, value as never, {
      shouldDirty: true,
      shouldValidate: true,
    });
    // 修改 API 端点时清掉旧模型列表
    if (key === "api_endpoint" && availableModels.length > 0) {
      setAvailableModels([]);
      setModelDiscoveryResult(null);
    }
    if (key !== "model_name") {
      setTestResult(null);
    }
  };

  const handleFormSubmit = async (values: FormValues) => {
    onSubmit(buildAgentSubmitPayload(values, Boolean(editingAgent)));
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
      setRevealVisible(false);
      setAdminPassword("");
      setRevealedApiKey(resp.data);
      setRevealedKeyVisible(true);
      showMessage.success("API密钥获取成功");
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "请求失败";
      showMessage.error(msg || "请求失败");
    } finally {
      setRevealLoading(false);
    }
  };

  const discoverModels = useCallback(
    async (useSavedConnection = false) => {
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
    },
    [form, editingAgent],
  );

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
        message:
          (typeof data.message === "string" && data.message) ||
          (passed ? "连接测试成功" : "测试失败"),
        timestamp: new Date().toISOString(),
        response_time: typeof data.response_time === "number" ? data.response_time : undefined,
      });
      if (!hasConnectionDraft && !isDifyAgent) await discoverModels(true);
    } catch (error) {
      logger.warn("智能体测试失败:", error);
      setTestResult({
        success: false,
        message: "测试失败",
        timestamp: new Date().toISOString(),
      });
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
            <form className="space-y-5" onSubmit={form.handleSubmit(handleFormSubmit)}>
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

              <AgentApiConfigSection
                control={form.control}
                formValues={formValues}
                editingAgent={editingAgent}
                canRevealApiKey={canRevealApiKey}
                isDifyAgent={isDifyAgent}
                watchedApiEndpoint={watchedApiEndpoint}
                watchedSystemPrompt={watchedSystemPrompt}
                availableModels={availableModels}
                discoveringModels={discoveringModels}
                modelDiscoveryResult={modelDiscoveryResult}
                setField={setField}
                onOpenReveal={() => {
                  setAdminPassword("");
                  setRevealVisible(true);
                }}
                onDiscoverModels={() => void discoverModels()}
                onSwitchCustomModel={() => setAvailableModels([])}
              />

              <AgentStatusAndTestSection
                control={form.control}
                formValues={formValues}
                canTest={canTest}
                hasConnectionDraft={hasConnectionDraft}
                testing={testing}
                testResult={testResult}
                setField={setField}
              />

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

      <AgentRevealKeyDialogs
        revealVisible={revealVisible}
        onRevealVisibleChange={setRevealVisible}
        adminPassword={adminPassword}
        onAdminPasswordChange={setAdminPassword}
        revealLoading={revealLoading}
        onConfirmReveal={() => void handleRevealApiKey()}
        revealedKeyVisible={revealedKeyVisible}
        onRevealedKeyVisibleChange={setRevealedKeyVisible}
        revealedApiKey={revealedApiKey}
      />
    </>
  );
};

export default AgentForm;
