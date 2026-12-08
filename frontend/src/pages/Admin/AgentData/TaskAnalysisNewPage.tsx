/**
 * 新建任务分析 — 四步向导（C1 · 玉露清岚）
 * Step 1: 选择数据源 | Step 2: 教学设计 | Step 3: LLM 配置 | Step 4: 确认分析
 */
import type React from "react";
import { useCallback, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Flame,
  Play,
  RefreshCw,
} from "lucide-react";
import dayjs from "dayjs";
import { showMessage } from "@/lib/toast";
import { navigateBackFromTaskAnalysis } from "./results/SharedResultLayout";
import { ANALYSIS_AGENT_LABEL, STEP_ITEMS, type TeacherMark } from "./wizard/types";
import { useWizardData } from "./wizard/useWizardData";
import { useAnalysisStream } from "./wizard/useAnalysisStream";
import { WizardStepRail } from "./wizard/WizardStepRail";
import { AnalysisProgressPanel } from "./wizard/AnalysisProgressPanel";
import { StepDataSource } from "./wizard/StepDataSource";
import { StepTaskDesign } from "./wizard/StepTaskDesign";
import { StepLlmConfig } from "./wizard/StepLlmConfig";
import { StepConfirm } from "./wizard/StepConfirm";

const TaskAnalysisNewPage: React.FC = () => {
  const [step, setStep] = useState(1);
  const [taskSheet, setTaskSheet] = useState("");
  const [agentId, setAgentId] = useState("");
  const [analysisAgentId, setAnalysisAgentId] = useState("");
  const [startDate, setStartDate] = useState(() =>
    dayjs().subtract(7, "day").format("YYYY-MM-DD"),
  );
  const [endDate, setEndDate] = useState(() => dayjs().format("YYYY-MM-DD"));
  const [className, setClassName] = useState("");
  const [bucketSeconds, setBucketSeconds] = useState(180);
  const [teacherMarks, setTeacherMarks] = useState<TeacherMark[]>([]);

  const dateRangeInvalid = Boolean(
    startDate && endDate && dayjs(startDate).isAfter(dayjs(endDate)),
  );

  const {
    saving,
    submitError,
    setSubmitError,
    clearSubmitError,
    progress,
    progressSteps,
    partialResults,
    startStream,
    cancelStream,
  } = useAnalysisStream();

  const {
    agentOptions,
    agentsLoading,
    agentsError,
    reloadAgents,
    promptTemplates,
    promptTemplateId,
    setPromptTemplateId,
    customPrompt,
    setCustomPrompt,
    templatesLoading,
    templatesError,
    templatesReloadTick,
    reloadTemplates,
    savingTemplate,
    deletingTemplate,
    saveTemplate,
    deleteTemplate,
    recentActivity,
    volumePreview,
    refreshVolume,
  } = useWizardData({
    agentId,
    analysisAgentId,
    startDate,
    endDate,
    dateRangeInvalid,
    className,
    onDefaultAgentId: setAgentId,
    onDefaultAnalysisAgentId: setAnalysisAgentId,
    onTemplatesReset: clearSubmitError,
  });

  const addTeacherMark = () => setTeacherMarks((prev) => [...prev, { time: "", question: "" }]);
  const removeTeacherMark = (idx: number) =>
    setTeacherMarks((prev) => prev.filter((_, i) => i !== idx));
  const updateTeacherMark = (idx: number, field: "time" | "question", value: string) =>
    setTeacherMarks((prev) =>
      prev.map((mark, i) => (i === idx ? { ...mark, [field]: value } : mark)),
    );

  const applyRecentActivityRange = () => {
    if (!recentActivity) return;
    if (recentActivity.firstAt) setStartDate(dayjs(recentActivity.firstAt).format("YYYY-MM-DD"));
    if (recentActivity.lastAt) setEndDate(dayjs(recentActivity.lastAt).format("YYYY-MM-DD"));
  };

  const applyTaskSheetPreset = (content: string) => {
    setTaskSheet((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${content}` : content));
  };

  const validateStep = useCallback(
    (s: number): boolean => {
      if (s === 1) {
        if (!agentId) {
          showMessage.warning("请选择数据来源智能体");
          return false;
        }
        if (!startDate || !endDate) {
          showMessage.warning("请选择完整的起止日期");
          return false;
        }
        if (dateRangeInvalid) {
          showMessage.warning("开始日期不能晚于结束日期");
          return false;
        }
      }
      if (s === 2 && !taskSheet.trim()) {
        showMessage.warning("请输入任务单内容");
        return false;
      }
      if (s === 3 && !analysisAgentId) {
        showMessage.warning(`请选择${ANALYSIS_AGENT_LABEL}`);
        return false;
      }
      return true;
    },
    [agentId, startDate, endDate, dateRangeInvalid, taskSheet, analysisAgentId],
  );

  const goNext = () => {
    if (validateStep(step)) {
      setSubmitError("");
      setStep((s) => Math.min(s + 1, 4));
    }
  };

  const goPrev = () => {
    setSubmitError("");
    setStep((s) => Math.max(s - 1, 1));
  };

  const jumpToStep = (targetStep: number) => {
    setSubmitError("");
    setStep(targetStep);
  };

  const handleSave = () => {
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) return;
    void startStream({
      taskSheet,
      agentId,
      analysisAgentId,
      startDate,
      endDate,
      className,
      customPrompt,
      promptTemplateId,
      teacherMarks,
      bucketSeconds,
    });
  };

  const selectedAgentName = agentOptions.find((o) => o.value === agentId)?.label || "未选择";
  const selectedAnalysisAgentName =
    agentOptions.find((o) => o.value === analysisAgentId)?.label || "未选择";
  const selectedTemplate = promptTemplates.find((t) => String(t.id) === promptTemplateId);
  const selectedTemplateName = selectedTemplate
    ? `${selectedTemplate.name}${selectedTemplate.is_default ? "（默认）" : ""}`
    : customPrompt.trim()
      ? "自定义提示词"
      : "系统默认";
  const validTeacherMarksCount = teacherMarks.filter((m) => m.time.trim()).length;

  return (
    <div className="ws-task-analysis-shell flex h-screen flex-col">
      {/* 56px 顶栏（与 SharedResultLayout 严格对齐） */}
      <header className="ws-task-analysis-header sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] bg-surface px-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 gap-1.5 px-2.5 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
            onClick={navigateBackFromTaskAnalysis}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            返回
          </Button>
          <div className="h-4 w-px shrink-0 bg-[var(--ws-color-border)]" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-[length:var(--ws-text-md)] font-medium leading-tight tracking-tight text-text-base">
              新建热点问题分析
            </h1>
            <Badge variant="primary" className="shrink-0 gap-1 font-medium">
              <Flame className="h-3 w-3" aria-hidden="true" />
              热点
            </Badge>
          </div>
        </div>

        <span
          aria-live="polite"
          className="inline-flex shrink-0 items-center rounded-full border border-[var(--ws-color-border-secondary)] bg-primary-soft px-3 py-1 font-mono text-xs font-medium tabular-nums text-primary"
        >
          {saving ? `执行中 ${progress}%` : `步骤 ${step} / ${STEP_ITEMS.length}`}
        </span>
      </header>

      {saving ? (
        <AnalysisProgressPanel
          progress={progress}
          progressSteps={progressSteps}
          partialResults={partialResults}
          selectedAgentName={selectedAgentName}
          selectedAnalysisAgentName={selectedAnalysisAgentName}
          onCancel={cancelStream}
        />
      ) : (
        <main className="flex-1 overflow-y-auto">
          <div className="ws-task-analysis-content max-w-4xl">
            <div className="overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-surface">
              <WizardStepRail currentStep={step} onJumpToDoneStep={jumpToStep} />

              {agentsError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] bg-error-soft px-5 py-3 text-sm text-destructive sm:px-7"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>智能体列表加载失败：{agentsError}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 border-[var(--ws-color-border)] bg-surface text-text-base"
                    onClick={reloadAgents}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    重新加载
                  </Button>
                </div>
              )}

              <div className="px-5 py-6 sm:px-7 sm:py-7">
                {step === 1 && (
                  <StepDataSource
                    agentId={agentId}
                    onAgentIdChange={setAgentId}
                    agentOptions={agentOptions}
                    agentsLoading={agentsLoading}
                    agentsError={agentsError}
                    recentActivity={recentActivity}
                    onApplyRecentActivity={applyRecentActivityRange}
                    className={className}
                    onClassNameChange={setClassName}
                    startDate={startDate}
                    onStartDateChange={setStartDate}
                    endDate={endDate}
                    onEndDateChange={setEndDate}
                    dateRangeInvalid={dateRangeInvalid}
                    bucketSeconds={bucketSeconds}
                    onBucketSecondsChange={setBucketSeconds}
                    volumePreview={volumePreview}
                    onRefreshVolume={refreshVolume}
                  />
                )}

                {step === 2 && (
                  <StepTaskDesign
                    taskSheet={taskSheet}
                    onTaskSheetChange={setTaskSheet}
                    onApplyPreset={applyTaskSheetPreset}
                    teacherMarks={teacherMarks}
                    onAddTeacherMark={addTeacherMark}
                    onRemoveTeacherMark={removeTeacherMark}
                    onUpdateTeacherMark={updateTeacherMark}
                  />
                )}

                {step === 3 && (
                  <StepLlmConfig
                    analysisAgentId={analysisAgentId}
                    onAnalysisAgentIdChange={setAnalysisAgentId}
                    agentOptions={agentOptions}
                    agentsLoading={agentsLoading}
                    promptTemplates={promptTemplates}
                    promptTemplateId={promptTemplateId}
                    onSelectTemplate={(id, content) => {
                      setPromptTemplateId(id);
                      if (content !== undefined) setCustomPrompt(content);
                    }}
                    templatesLoading={templatesLoading}
                    templatesError={templatesError}
                    onReloadTemplates={reloadTemplates}
                    templatesResetTick={templatesReloadTick}
                    customPrompt={customPrompt}
                    onCustomPromptChange={setCustomPrompt}
                    savingTemplate={savingTemplate}
                    onSaveTemplate={saveTemplate}
                    deletingTemplate={deletingTemplate}
                    onDeleteTemplate={deleteTemplate}
                  />
                )}

                {step === 4 && (
                  <StepConfirm
                    agentId={agentId}
                    dateRangeInvalid={dateRangeInvalid}
                    volumePreview={volumePreview}
                    recentActivity={recentActivity}
                    className={className}
                    onRefreshVolume={refreshVolume}
                    onApplyRecentActivity={applyRecentActivityRange}
                    submitError={submitError}
                    onDismissSubmitError={clearSubmitError}
                    selectedAgentName={selectedAgentName}
                    startDate={startDate}
                    endDate={endDate}
                    bucketSeconds={bucketSeconds}
                    taskSheet={taskSheet}
                    validTeacherMarksCount={validTeacherMarksCount}
                    selectedAnalysisAgentName={selectedAnalysisAgentName}
                    selectedTemplateName={selectedTemplateName}
                    onJumpToStep={jumpToStep}
                  />
                )}
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-5 py-4 sm:px-7">
                {step > 1 ? (
                  <Button type="button" variant="outline" className="h-9 px-4" onClick={goPrev}>
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    上一步
                  </Button>
                ) : (
                  <span className="text-xs text-text-tertiary">
                    带 <span className="text-destructive">*</span> 为必填项，可在提交前随时返回修改
                  </span>
                )}

                {step < 4 ? (
                  <Button type="button" className="h-9 px-5" onClick={goNext}>
                    下一步
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    className="h-9 px-6"
                    disabled={saving || !agentId || !analysisAgentId || !taskSheet.trim()}
                    onClick={handleSave}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    开始热点分析
                  </Button>
                )}
              </footer>
            </div>
          </div>
        </main>
      )}
    </div>
  );
};

export default TaskAnalysisNewPage;
