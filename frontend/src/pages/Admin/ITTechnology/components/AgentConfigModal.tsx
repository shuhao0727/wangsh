import { showMessage } from "@/lib/toast";
import React, { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { featureFlagsApi } from "@/services/system/featureFlags";
import { pythonlabFlowApi } from "../pythonLab/services/pythonlabCodeApi";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

interface AgentConfigModalProps {
  visible: boolean;
  onClose: () => void;
}

const formSchema = z.object({
  api_url: z.string().trim().min(1, "请输入 API URL"),
  api_key: z.string().trim().min(1, "请输入 API Key"),
  model: z.string().optional(),
  prompt_template: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

const inferRecommendedModel = (apiUrl?: string): string | null => {
  const lower = String(apiUrl || "").toLowerCase();
  if (!lower) return null;
  if (lower.includes("deepseek")) return "deepseek-chat";
  if (lower.includes("api.openai.com")) return "gpt-4o-mini";
  return null;
};

const isDeepSeekGptMismatch = (apiUrl?: string, model?: string): boolean => {
  const lowerUrl = String(apiUrl || "").toLowerCase();
  const lowerModel = String(model || "").trim().toLowerCase();
  return lowerUrl.includes("deepseek") && lowerModel.startsWith("gpt-");
};

const AgentConfigModal: React.FC<AgentConfigModalProps> = ({ visible, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success?: boolean; error?: string } | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      api_url: "",
      api_key: "",
      model: "",
      prompt_template: "",
    },
  });
  const {
    reset,
    trigger,
    getValues,
    setValue,
    watch,
  } = form;

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await featureFlagsApi.list();
      const flag = res.find((f) => f.key === "python_lab_agent_config");
      const promptRes = await pythonlabFlowApi.getPromptTemplate();
      const flagValue = (flag?.value || {}) as Partial<FormValues>;
      reset({
        api_url: String(flagValue.api_url || ""),
        api_key: String(flagValue.api_key || ""),
        model: String(flagValue.model || ""),
        prompt_template: String(promptRes.content || flagValue.prompt_template || ""),
      });
    } catch (_error) {
      showMessage.error("加载智能体配置失败");
    } finally {
      setLoading(false);
    }
  }, [reset]);

  useEffect(() => {
    if (visible) {
      void loadConfig();
      setTestResult(null);
    }
  }, [visible, loadConfig]);

  const handleSave = async (values: FormValues) => {
    const normalizedValues = { ...values };
    if (isDeepSeekGptMismatch(values.api_url, values.model)) {
      normalizedValues.model = "deepseek-chat";
      setValue("model", "deepseek-chat", { shouldDirty: true });
      showMessage.warning("检测到 DeepSeek 接口，模型已自动修正为 deepseek-chat");
    } else if (!String(values.model || "").trim()) {
      const recommended = inferRecommendedModel(values.api_url);
      if (recommended) {
        normalizedValues.model = recommended;
        setValue("model", recommended, { shouldDirty: true });
      }
    }
    try {
      setSaving(true);

      // Save URL/Key to DB
      await featureFlagsApi.save({
        key: "python_lab_agent_config",
        value: {
          api_url: normalizedValues.api_url,
          api_key: normalizedValues.api_key,
          model: normalizedValues.model,
        },
      });

      // Save Prompt to File
      await pythonlabFlowApi.savePromptTemplate(normalizedValues.prompt_template || "");

      showMessage.success("智能体配置已保存");
      onClose();
    } catch (_error) {
      showMessage.error("保存智能体配置失败");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    const valid = await trigger();
    if (!valid) return;
    const values = getValues();
    const normalizedValues = { ...values };
    if (isDeepSeekGptMismatch(values.api_url, values.model)) {
      normalizedValues.model = "deepseek-chat";
      setValue("model", "deepseek-chat", { shouldDirty: true });
      showMessage.warning("检测到 DeepSeek 接口，模型已自动修正为 deepseek-chat");
    } else if (!String(values.model || "").trim()) {
      const recommended = inferRecommendedModel(values.api_url);
      if (recommended) {
        normalizedValues.model = recommended;
        setValue("model", recommended, { shouldDirty: true });
        showMessage.warning(`已自动填充推荐模型：${recommended}`);
      }
    }

    try {
      setTesting(true);
      setTestResult(null);
      const res = await pythonlabFlowApi.testAgent(normalizedValues, { timeoutMs: 60000, silent: true });
      if (res.success) {
        showMessage.success("连接测试成功");
        setTestResult({ success: true });
      } else {
        const rawError = String(res.error || "未知错误");
        const hasModelNotExist = /model not exist|invalid_request_error/i.test(rawError);
        const hint =
          hasModelNotExist && String(normalizedValues.api_url || "").toLowerCase().includes("deepseek")
            ? "建议将模型改为 deepseek-chat 或 deepseek-reasoner。"
            : "";
        const finalError = hint ? `${rawError}\n\n${hint}` : rawError;
        showMessage.error("连接测试失败");
        setTestResult({ success: false, error: finalError });
      }
    } catch (error: unknown) {
      const errObj = error as { response?: { data?: { error?: string; detail?: string } }; message?: string };
      const detail =
        errObj?.response?.data?.error ||
        errObj?.response?.data?.detail ||
        errObj?.message ||
        "网络错误或响应格式无效";
      const rawError = String(detail);
      const hasModelNotExist = /model not exist|invalid_request_error/i.test(rawError);
      const hint =
        hasModelNotExist && String(normalizedValues.api_url || "").toLowerCase().includes("deepseek")
          ? "建议将模型改为 deepseek-chat 或 deepseek-reasoner。"
          : "";
      const finalError = hint ? `${rawError}\n\n${hint}` : rawError;
      showMessage.error("测试请求失败");
      setTestResult({ success: false, error: finalError });
    } finally {
      setTesting(false);
    }
  };

  const apiUrlValue = watch("api_url");
  const modelValue = watch("model");
  const recommendedModel = inferRecommendedModel(apiUrlValue);
  const hasDeepSeekModelMismatch = isDeepSeekGptMismatch(apiUrlValue, modelValue);

  return (
    <Dialog open={visible} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>管理智能体配置</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSave)} className="space-y-4">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-text-tertiary" />
              </div>
            ) : (
              <div className="space-y-4">
                <FormField
                  control={form.control}
                  name="api_url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>接口地址 (API URL)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="例如：https://api.example.com/v1/chat/completions"
                          disabled={saving || testing}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="api_key"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>API Key</FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          placeholder="sk-..."
                          disabled={saving || testing}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="model"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>模型名称 (Model)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="gpt-3.5-turbo"
                          disabled={saving || testing}
                          {...field}
                        />
                      </FormControl>
                      <p className="text-xs text-text-tertiary">
                        如果是 OpenAI 兼容接口，请填写模型名称（例如: gpt-3.5-turbo, stepfun-ai/Step-3.5-Flash）
                      </p>
                      {recommendedModel ? (
                        <p className="text-xs text-primary">
                          检测到当前接口，推荐模型：{recommendedModel}
                        </p>
                      ) : null}
                      {hasDeepSeekModelMismatch ? (
                        <p className="text-xs text-destructive">
                          当前 URL 是 DeepSeek，模型名称不能使用 gpt-*，请改为 deepseek-chat 或 deepseek-reasoner。
                        </p>
                      ) : null}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="prompt_template"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>提示词模板 (Prompt Template)</FormLabel>
                      <FormControl>
                        <Textarea
                          rows={8}
                          placeholder="例如：你是一位耐心的 Python 编程助教..."
                          disabled={saving || testing}
                          {...field}
                        />
                      </FormControl>
                      <p className="text-xs text-text-tertiary">
                        发送给智能体的系统提示词。后端会自动注入流程图 JSON 数据。
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {testResult ? (
                  <Alert
                    variant={testResult.success ? "default" : "destructive"}
                    className={
                      testResult.success
                        ? "border border-[var(--ws-color-border)] bg-[var(--ws-color-success-soft)]"
                        : undefined
                    }
                  >
                    <AlertTitle>{testResult.success ? "测试通过" : "测试失败"}</AlertTitle>
                    {testResult.error ? (
                      <AlertDescription className="whitespace-pre-line">{testResult.error}</AlertDescription>
                    ) : null}
                  </Alert>
                ) : null}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleTest} disabled={loading || saving || testing}>
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                测试连接
              </Button>
              <Button type="button" variant="outline" onClick={onClose} disabled={saving || testing}>
                取消
              </Button>
              <Button type="submit" disabled={loading || saving || testing}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                保存
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default AgentConfigModal;
