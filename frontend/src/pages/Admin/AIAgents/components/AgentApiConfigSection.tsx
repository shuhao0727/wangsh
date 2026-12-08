/**
 * AI 智能体表单 — 分区 2：接口配置（API 地址、密钥、模型发现与系统提示词）
 */
import type React from "react";
import type { Control } from "react-hook-form";
import { Eye, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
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
import type { AIAgent, AIModelInfo, ModelDiscoveryResponse } from "@services/agents";
import type { FormValues } from "./agentFormSchema";

interface AgentApiConfigSectionProps {
  control: Control<FormValues>;
  formValues: FormValues;
  editingAgent: AIAgent | null;
  canRevealApiKey: boolean;
  isDifyAgent: boolean;
  watchedApiEndpoint: string;
  watchedSystemPrompt: string;
  availableModels: AIModelInfo[];
  discoveringModels: boolean;
  modelDiscoveryResult: ModelDiscoveryResponse | null;
  setField: <K extends keyof FormValues>(key: K, value: FormValues[K]) => void;
  onOpenReveal: () => void;
  onDiscoverModels: () => void;
  onSwitchCustomModel: () => void;
}

export const AgentApiConfigSection: React.FC<AgentApiConfigSectionProps> = ({
  control,
  formValues,
  editingAgent,
  canRevealApiKey,
  isDifyAgent,
  watchedApiEndpoint,
  watchedSystemPrompt,
  availableModels,
  discoveringModels,
  modelDiscoveryResult,
  setField,
  onOpenReveal,
  onDiscoverModels,
  onSwitchCustomModel,
}) => {
  return (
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
          control={control}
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
                  onChange={(e) => setField("api_endpoint", e.target.value)}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={control}
          name="api_key"
          render={() => (
            <FormItem>
              <div className="flex min-h-5 items-center justify-between gap-2">
                <FormLabel>API 密钥</FormLabel>
                {editingAgent?.id && editingAgent.has_api_key && canRevealApiKey ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-xs"
                    onClick={onOpenReveal}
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
                  disabled={Boolean(editingAgent?.id && formValues.clear_api_key)}
                  placeholder={
                    editingAgent?.has_api_key
                      ? formValues.clear_api_key
                        ? "保存后将清除已保存密钥"
                        : `已保存（****${editingAgent.api_key_last4 || ""}）`
                      : "请输入API密钥"
                  }
                  value={formValues.api_key}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (nextVal.trim() && formValues.clear_api_key) {
                      setField("clear_api_key", false);
                    }
                    setField("api_key", nextVal);
                  }}
                />
              </FormControl>
              {editingAgent?.id && editingAgent.has_api_key ? (
                <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
                  <Checkbox
                    checked={formValues.clear_api_key}
                    onCheckedChange={(checked) => {
                      const nextChecked = checked === true;
                      setField("clear_api_key", nextChecked);
                      if (nextChecked && formValues.api_key) {
                        setField("api_key", "");
                      }
                    }}
                  />
                  清除已保存密钥
                </label>
              ) : null}
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {!isDifyAgent && (
        <FormField
          control={control}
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
                    onClick={onDiscoverModels}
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
                      onSwitchCustomModel();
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
                    <SelectItem value="__custom__">手动输入其他模型...</SelectItem>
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
                    onChange={(e) => setField("model_name", e.target.value)}
                    disabled={discoveringModels}
                  />
                </FormControl>
              )}
              {formValues.model_name &&
                availableModels.length > 0 &&
                !availableModels.some((m) => m.id === formValues.model_name) && (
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
                      ? `发现失败: ${modelDiscoveryResult.error_message || "未知错误"}`
                      : "点击「刷新模型」或「测试连接」获取可用模型列表"}
              </p>
              <FormMessage />
            </FormItem>
          )}
        />
      )}

      <FormField
        control={control}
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
                onChange={(e) => setField("system_prompt", e.target.value)}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </section>
  );
};
