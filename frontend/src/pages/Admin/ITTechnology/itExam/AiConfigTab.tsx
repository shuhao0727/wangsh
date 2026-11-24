import React, { useCallback, useEffect, useState } from "react";
import { Bot, CheckCircle2, Loader2, Save, ShieldCheck, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { showMessage } from "@/lib/toast";
import { itExamApi, type AdminExamConfigResponse } from "@/services/it/exam";
import { extractErrorMessage } from "@/pages/ITTechnology/itExam/utils";

const AiConfigTab: React.FC = () => {
  const [config, setConfig] = useState<AdminExamConfigResponse | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [enableAi, setEnableAi] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await itExamApi.getAdminConfig();
      setConfig(cfg);
      setSelectedAgentId(cfg.agent_id ? String(cfg.agent_id) : "");
      setEnableAi(Boolean(cfg.enable_ai_grading));
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "加载 AI 阅卷配置失败"));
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
      <div className="py-12 text-center text-xs text-text-tertiary">
        加载 AI 阅卷智能体配置...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-7 lg:border-r lg:border-border-secondary lg:pr-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-border-secondary pb-3">
          <Bot className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-bold text-text-base">绑定阅卷 AI 智能体（复用 /admin/ai-agents）</h3>
        </div>

        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between rounded-lg bg-[var(--ws-color-workspace-muted)] p-3">
            <div>
              <div className="font-semibold text-text-base">启用第二层 AI 等价复核与错因点评</div>
              <div className="mt-0.5 text-text-tertiary">
                开启后，第一层规则未命中的非空 Python 代码、综合填空及 Office 操作差异将自动交由绑定的智能体复核
              </div>
            </div>
            <Switch aria-label="启用第二层 AI 阅卷" checked={enableAi} onCheckedChange={setEnableAi} />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="it-exam-agent-select" className="block font-medium text-text-secondary">
              选择用于会考阅卷的智能体
            </label>
            <select
              id="it-exam-agent-select"
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="h-9 w-full rounded-md border border-border-secondary bg-surface px-3 text-xs text-text-base"
            >
              <option value="">不绑定（仅使用第一层确定性规则引擎）</option>
              {(config?.available_agents || []).map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}（{a.model_name || a.agent_type}）
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end pt-2">
            <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
              {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
              保存阅卷配置
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-lg bg-[var(--ws-color-workspace-muted)] p-4 lg:col-span-5 space-y-3 text-xs">
        <h3 className="text-sm font-bold text-text-base">双层混合判分流水线说明</h3>
        <div className="space-y-2.5 text-text-secondary">
          <div className="flex items-start gap-2.5 rounded-lg bg-[var(--ws-color-workspace-muted)] p-3">
            <Zap className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <div className="font-semibold text-text-base">第一层：确定性规则引擎（&lt;10ms · 零 Token）</div>
              <p className="mt-0.5">
                单选精确比对、Python AST 语法树等价（交换律 / 比较反转 / += 归一化）、综合同义词组匹配、Excel/Access 内存快照按步骤判分。
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 rounded-lg bg-[var(--ws-color-workspace-muted)] p-3">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />
            <div>
              <div className="font-semibold text-text-base">第二层：AI 智能体语义复核与白名单沉淀</div>
              <p className="mt-0.5">
                仅对第一层未拿满分的非空作答触发；发现高频等价写法后，可在「题库管理 → 白名单」一键沉淀，后续自动走第一层秒判。
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 rounded-lg bg-[var(--ws-color-workspace-muted)] p-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <div className="font-semibold text-text-base">超时降级与即判即焚</div>
              <p className="mt-0.5">
                智能体未绑定或超时时自动回退至第一层得分不阻塞交卷；学生上传的 Office 文件全程内存处理绝不落盘。
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AiConfigTab;
