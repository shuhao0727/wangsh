import React, { useCallback, useEffect, useState } from "react";
import { Bot, CheckCircle2, Loader2, RefreshCw, Save, ShieldCheck, Zap } from "lucide-react";
import EmptyState from "@/components/Common/EmptyState";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { showMessage } from "@/lib/toast";
import { itExamApi, type AdminExamConfigResponse } from "@/services/it/exam";
import { extractErrorMessage } from "@/pages/ITTechnology/itExam/utils";

const UNBOUND_AGENT_VALUE = "__none__";

const AiConfigTab: React.FC = () => {
  const [config, setConfig] = useState<AdminExamConfigResponse | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [enableAi, setEnableAi] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const cfg = await itExamApi.getAdminConfig();
      setConfig(cfg);
      setSelectedAgentId(cfg.agent_id ? String(cfg.agent_id) : "");
      setEnableAi(Boolean(cfg.enable_ai_grading));
    } catch (err) {
      const msg = extractErrorMessage(err, "加载 AI 阅卷配置失败");
      setError(msg);
      showMessage.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await itExamApi.updateAdminConfig({
        agent_id: selectedAgentId ? Number(selectedAgentId) : null,
        enable_ai_grading: enableAi,
      });
      setConfig(updated);
      showMessage.success("AI 阅卷配置已保存");
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "保存配置失败"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        className="flex flex-1 items-center justify-center gap-2 py-12 text-xs text-text-tertiary"
      >
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
        加载 AI 阅卷智能体配置...
      </div>
    );
  }

  if (error && !config) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          variant="error"
          description={error}
          action={
            <Button variant="outline" size="sm" onClick={() => void loadConfig()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              重试
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-7 lg:border-r lg:border-[var(--ws-color-border-secondary)] lg:pr-6">
        <div className="flex items-center gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
          <span className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary" aria-hidden="true">
            <Bot className="h-3.5 w-3.5" />
          </span>
          <h3 className="text-sm font-medium text-text-base">绑定阅卷 AI 智能体（复用 /admin/ai-agents）</h3>
        </div>

        <div className="space-y-4 text-sm">
          <div className="flex items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-3.5">
            <div className="min-w-0">
              <div className="font-medium text-text-base">启用第二层 AI 等价复核与错因点评</div>
              <div className="mt-0.5 text-xs leading-relaxed text-text-tertiary">
                开启后，第一层规则未命中的非空 Python 代码、综合填空及 Office 操作差异将自动交由绑定的智能体复核
              </div>
            </div>
            <Switch aria-label="启用第二层 AI 阅卷" checked={enableAi} onCheckedChange={setEnableAi} />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="it-exam-agent-select" className="block text-xs font-medium text-text-secondary">
              选择用于会考阅卷的智能体
            </label>
            <Select
              value={selectedAgentId || UNBOUND_AGENT_VALUE}
              onValueChange={(value) => setSelectedAgentId(value === UNBOUND_AGENT_VALUE ? "" : value)}
            >
              <SelectTrigger id="it-exam-agent-select" className="h-[var(--ws-control-height)] w-full text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNBOUND_AGENT_VALUE}>不绑定（仅使用第一层确定性规则引擎）</SelectItem>
                {(config?.available_agents || []).map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.name}（
                    {a.model_name ||
                      ((a.agent_type || "").trim().toLowerCase() === "dify"
                        ? "Dify 智能体"
                        : "通用智能体")}
                    {a.is_active === false ? " · 前台已隐藏" : ""}）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs leading-relaxed text-text-tertiary">
              支持选择在「AI 智能体」中关闭前台展示的隐藏智能体——学生在前台不可见，但仍可专供后台会考阅卷调用。
            </p>
          </div>

          <div className="flex justify-end pt-1">
            <Button className="h-[var(--ws-control-height)]" disabled={saving} onClick={() => void handleSave()}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
              保存阅卷配置
            </Button>
          </div>
        </div>
      </div>

      <div className="space-y-3 lg:col-span-5">
        <div className="flex min-h-6 items-center border-b border-[var(--ws-color-border-secondary)] pb-2.5">
          <h3 className="text-sm font-medium text-text-base">双层混合判分流水线说明</h3>
        </div>
        <div className="divide-y divide-[var(--ws-color-border-secondary)] text-xs text-text-secondary">
          <div className="flex items-start gap-3 py-3 first:pt-1">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-content-center rounded-sm bg-primary-soft text-primary" aria-hidden="true">
              <Zap className="h-3.5 w-3.5" />
            </span>
            <div>
              <div className="text-sm font-medium text-text-base">第一层：确定性规则引擎（&lt;10ms · 零 Token）</div>
              <p className="mt-1 leading-relaxed">
                单选精确比对、Python AST 语法树等价（交换律 / 比较反转 / += 归一化）、综合同义词组匹配、Excel/Access 内存快照按步骤判分。
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 py-3">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-content-center rounded-sm bg-success-soft text-success" aria-hidden="true">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
            <div>
              <div className="text-sm font-medium text-text-base">第二层：AI 智能体语义复核与白名单沉淀</div>
              <p className="mt-1 leading-relaxed">
                仅对第一层未拿满分的非空作答触发；发现高频等价写法后，可在「题库管理 → 白名单」一键沉淀，后续自动走第一层秒判。
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 py-3">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-content-center rounded-sm bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]" aria-hidden="true">
              <ShieldCheck className="h-3.5 w-3.5" />
            </span>
            <div>
              <div className="text-sm font-medium text-text-base">超时降级与即判即焚</div>
              <p className="mt-1 leading-relaxed">
                智能体未绑定或超时时自动回退至第一层得分不阻塞交卷；学生上传的 Office 文件全程内存处理绝不落盘。
              </p>
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};

export default AiConfigTab;
