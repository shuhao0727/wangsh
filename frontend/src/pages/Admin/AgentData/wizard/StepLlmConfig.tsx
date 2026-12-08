/**
 * 新建任务分析向导 — Step 3：配置 LLM 分析与提示词模板
 */
import type React from "react";
import { useEffect, useState } from "react";
import { Check, ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  ANALYSIS_AGENT_HELP,
  ANALYSIS_AGENT_LABEL,
  CONTROL_SURFACE_CLASS,
  FIELD_HINT_CLASS,
  FIELD_LABEL_CLASS,
  FOCUS_RING_CLASS,
  type AgentOption,
  type PromptTemplate,
} from "./types";

interface StepLlmConfigProps {
  analysisAgentId: string;
  onAnalysisAgentIdChange: (value: string) => void;
  agentOptions: AgentOption[];
  agentsLoading: boolean;
  promptTemplates: PromptTemplate[];
  promptTemplateId: string;
  onSelectTemplate: (templateId: string, matchedContent?: string) => void;
  templatesLoading: boolean;
  templatesError: string;
  onReloadTemplates: () => void;
  templatesResetTick: number;
  customPrompt: string;
  onCustomPromptChange: (value: string) => void;
  savingTemplate: boolean;
  onSaveTemplate: (name: string) => Promise<boolean>;
  deletingTemplate: boolean;
  onDeleteTemplate: () => Promise<boolean>;
}

export const StepLlmConfig: React.FC<StepLlmConfigProps> = ({
  analysisAgentId,
  onAnalysisAgentIdChange,
  agentOptions,
  agentsLoading,
  promptTemplates,
  promptTemplateId,
  onSelectTemplate,
  templatesLoading,
  templatesError,
  onReloadTemplates,
  templatesResetTick,
  customPrompt,
  onCustomPromptChange,
  savingTemplate,
  onSaveTemplate,
  deletingTemplate,
  onDeleteTemplate,
}) => {
  const [showPromptEditor, setShowPromptEditor] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState(false);

  useEffect(() => {
    setSaveTemplateOpen(false);
    setConfirmDeleteTemplate(false);
  }, [templatesResetTick]);

  const selectedTemplate = promptTemplates.find((t) => String(t.id) === promptTemplateId);

  const handleConfirmSave = async () => {
    const ok = await onSaveTemplate(newTemplateName);
    if (ok) {
      setSaveTemplateOpen(false);
      setNewTemplateName("");
    }
  };

  const handleConfirmDelete = async () => {
    const ok = await onDeleteTemplate();
    if (ok) {
      setConfirmDeleteTemplate(false);
    }
  };

  return (
    <section aria-labelledby="wizard-step-3-title" className="space-y-6">
      <div className="border-b border-[var(--ws-color-border-secondary)] pb-4">
        <h2 id="wizard-step-3-title" className="text-base font-medium text-text-base">
          配置 LLM 分析
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          选择热点诊断智能体与分析提示词模板。
        </p>
      </div>

      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <div>
          <label htmlFor="wizard-analysis-agent" className={FIELD_LABEL_CLASS}>
            {ANALYSIS_AGENT_LABEL}
            <span className="ml-1 text-destructive" aria-hidden="true">
              *
            </span>
          </label>
          <Select
            value={analysisAgentId || "__empty__"}
            onValueChange={(v) => onAnalysisAgentIdChange(v === "__empty__" ? "" : v)}
            disabled={agentsLoading && agentOptions.length === 0}
          >
            <SelectTrigger
              id="wizard-analysis-agent"
              aria-label={ANALYSIS_AGENT_LABEL}
              className={`mt-1.5 ${CONTROL_SURFACE_CLASS}`}
            >
              <SelectValue placeholder="选择已配置 API Key 的智能体" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__empty__">请选择</SelectItem>
              {agentOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className={FIELD_HINT_CLASS}>{ANALYSIS_AGENT_HELP}</p>
        </div>

        <div>
          <label htmlFor="wizard-prompt-template" className={FIELD_LABEL_CLASS}>
            提示词模板
          </label>
          <Select
            value={promptTemplateId || "__custom__"}
            disabled={templatesLoading}
            onValueChange={(v) => {
              setConfirmDeleteTemplate(false);
              if (v === "__custom__") {
                onSelectTemplate("");
                return;
              }
              const matched = promptTemplates.find((i) => String(i.id) === v);
              onSelectTemplate(v, matched?.content);
            }}
          >
            <SelectTrigger
              id="wizard-prompt-template"
              aria-label="提示词模板"
              className={`mt-1.5 ${CONTROL_SURFACE_CLASS}`}
            >
              <SelectValue placeholder={templatesLoading ? "加载模板中..." : "选择模板"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__custom__">自定义</SelectItem>
              {promptTemplates.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.name}
                  {t.is_default ? "（默认）" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {templatesError ? (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-destructive">
              <span>{templatesError}</span>
              <button
                type="button"
                onClick={onReloadTemplates}
                className={`rounded-sm font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
              >
                重试
              </button>
            </div>
          ) : (
            <p className={FIELD_HINT_CLASS}>
              支持复用预设模板，或在下方展开编辑器微调后另存为新模板。
            </p>
          )}
        </div>
      </div>

      {/* 自定义提示词展开区 */}
      <div className="border-t border-[var(--ws-color-border-secondary)] pt-5">
        <button
          type="button"
          aria-expanded={showPromptEditor}
          onClick={() => setShowPromptEditor((prev) => !prev)}
          className={`flex w-full items-center justify-between gap-2 rounded-sm py-1 text-left transition-colors hover:text-primary ${FOCUS_RING_CLASS}`}
        >
          <div className="flex items-center gap-2">
            <ChevronDown
              className={`h-4 w-4 text-text-tertiary transition-transform ${
                showPromptEditor ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
            <span className="text-sm font-medium text-text-base">
              {showPromptEditor ? "收起自定义提示词" : "展开自定义提示词"}
            </span>
          </div>
          <span className="font-mono text-xs tabular-nums text-text-tertiary">
            {customPrompt.trim().length} 字
          </span>
        </button>

        {showPromptEditor && (
          <div className="mt-3 space-y-3">
            <Textarea
              aria-label="自定义分析提示词"
              className={`min-h-36 resize-y border-[var(--ws-color-border)] bg-surface px-3.5 py-2.5 font-mono text-xs leading-relaxed text-text-base ${FOCUS_RING_CLASS}`}
              placeholder="自定义 AI 分析提示词，留空则采用系统默认指令..."
              value={customPrompt}
              onChange={(e) => onCustomPromptChange(e.target.value)}
            />

            {saveTemplateOpen ? (
              <div className="flex flex-wrap items-center gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] p-2.5">
                <Input
                  aria-label="新模板名称"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="热点问题自定义模板"
                  className={`${CONTROL_SURFACE_CLASS} min-w-48 flex-1`}
                />
                <Button
                  type="button"
                  className="h-9 px-3.5"
                  disabled={savingTemplate}
                  onClick={handleConfirmSave}
                >
                  {savingTemplate ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  确认保存
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-9 px-3"
                  onClick={() => {
                    setSaveTemplateOpen(false);
                    setNewTemplateName("");
                  }}
                >
                  取消
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 px-3.5 text-sm"
                  onClick={() => {
                    setConfirmDeleteTemplate(false);
                    setNewTemplateName("热点问题自定义模板");
                    setSaveTemplateOpen(true);
                  }}
                >
                  保存为模板
                </Button>

                {promptTemplateId &&
                  (confirmDeleteTemplate ? (
                    <div className="inline-flex items-center gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-error-soft px-3 py-1">
                      <span className="text-xs text-destructive">
                        确认删除「{selectedTemplate?.name}」？
                      </span>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="px-2.5 text-xs"
                        disabled={deletingTemplate}
                        onClick={handleConfirmDelete}
                      >
                        {deletingTemplate ? "删除中..." : "确认删除"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="px-2 text-xs"
                        onClick={() => setConfirmDeleteTemplate(false)}
                      >
                        取消
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-9 px-3 text-sm text-destructive hover:bg-error-soft hover:text-destructive"
                      onClick={() => setConfirmDeleteTemplate(true)}
                    >
                      删除当前模板
                    </Button>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
