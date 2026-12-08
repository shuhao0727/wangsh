/**
 * AI 智能体表单 — 分区 3：可见范围、启用状态与连接测试结果展示
 */
import type React from "react";
import type { Control } from "react-hook-form";
import { CheckCircle2, CircleX, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { FormValues, UITestResult } from "./agentFormSchema";

interface AgentStatusAndTestSectionProps {
  control: Control<FormValues>;
  formValues: FormValues;
  canTest: boolean;
  hasConnectionDraft: boolean;
  testing: boolean;
  testResult: UITestResult | null;
  setField: <K extends keyof FormValues>(key: K, value: FormValues[K]) => void;
}

export const AgentStatusAndTestSection: React.FC<AgentStatusAndTestSectionProps> = ({
  control,
  formValues,
  canTest,
  hasConnectionDraft,
  testing,
  testResult,
  setField,
}) => {
  return (
    <section
      className="space-y-3 border-t border-[var(--ws-color-border-secondary)] pt-4"
      aria-label="开关与状态"
    >
      <FormField
        control={control}
        name="visibility"
        render={() => (
          <FormItem>
            <div className="flex flex-col gap-2 rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <FormLabel className="text-sm font-medium text-text-base">
                  可见范围
                </FormLabel>
                <p className="m-0 mt-0.5 text-xs text-text-tertiary">
                  {formValues.visibility === "backend_only"
                    ? "仅后台评测、阅卷与管理端复用，学生对话页与课程端不可见"
                    : "学生可在 AI 对话页和课程互动中选择使用"}
                </p>
              </div>
              <Select
                value={formValues.visibility}
                onValueChange={(v) =>
                  setField("visibility", v as "student" | "backend_only")
                }
              >
                <FormControl>
                  <SelectTrigger className="w-full sm:w-44">
                    <SelectValue placeholder="请选择可见范围" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="student">学生可见</SelectItem>
                  <SelectItem value="backend_only">仅后台复用</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={control}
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
                    ? formValues.visibility === "backend_only"
                      ? "开启后仅后台模块与测试可调用，不对学生展示"
                      : "开启后该智能体将在前台对话与课堂模块中可见"
                    : "停用后前台将暂时隐藏此智能体，不影响后台连接测试与历史记录"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                <span
                  className={`text-xs font-medium ${
                    formValues.is_active ? "text-success" : "text-text-tertiary"
                  }`}
                >
                  {formValues.is_active ? "启用" : "停用"}
                </span>
                <FormControl>
                  <Switch
                    checked={formValues.is_active}
                    onCheckedChange={(checked) => setField("is_active", checked)}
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
              {testResult.provider ? <div>服务商: {testResult.provider}</div> : null}
              {testResult.model_count != null ? (
                <div>可用模型: {testResult.model_count} 个</div>
              ) : null}
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
};
