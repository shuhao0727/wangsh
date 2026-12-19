/**
 * 新建任务分析向导 — Step 4：确认分析配置
 */
import type React from "react";
import { AlertCircle, X } from "lucide-react";
import {
  FOCUS_RING_CLASS,
  type RecentActivity,
  type VolumePreviewState,
} from "./types";
import { VolumePreviewBanner } from "./VolumePreviewBanner";

interface StepConfirmProps {
  agentId: string;
  dateRangeInvalid: boolean;
  volumePreview: VolumePreviewState;
  recentActivity: RecentActivity;
  className: string;
  onRefreshVolume: () => void;
  onApplyRecentActivity: () => void;
  submitError: string;
  onDismissSubmitError: () => void;
  selectedAgentName: string;
  startDate: string;
  endDate: string;
  bucketSeconds: number;
  taskSheet: string;
  validTeacherMarksCount: number;
  selectedAnalysisAgentName: string;
  selectedTemplateName: string;
  onJumpToStep: (step: number) => void;
}

export const StepConfirm: React.FC<StepConfirmProps> = ({
  agentId,
  dateRangeInvalid,
  volumePreview,
  recentActivity,
  className,
  onRefreshVolume,
  onApplyRecentActivity,
  submitError,
  onDismissSubmitError,
  selectedAgentName,
  startDate,
  endDate,
  bucketSeconds,
  taskSheet,
  validTeacherMarksCount,
  selectedAnalysisAgentName,
  selectedTemplateName,
  onJumpToStep,
}) => {
  return (
    <section aria-labelledby="wizard-step-4-title" className="space-y-6">
      <div className="pb-1">
        <h2 id="wizard-step-4-title" className="text-base font-medium text-text-base">
          确认分析配置
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          核对数据源、教学设计与 LLM 参数后即可启动流式分析，点击「修改」可快速返回对应步骤。
        </p>
      </div>

      {/* 实时数据量提示 */}
      <VolumePreviewBanner
        agentId={agentId}
        dateRangeInvalid={dateRangeInvalid}
        volumePreview={volumePreview}
        recentActivity={recentActivity}
        className={className}
        compact={false}
        onRefresh={onRefreshVolume}
        onApplyRecentActivity={onApplyRecentActivity}
        onEditStep1={() => onJumpToStep(1)}
      />

      {/* 提交失败错态提示 */}
      {submitError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-error-soft px-4 py-3 text-sm text-destructive"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>上次分析启动失败：{submitError}</span>
          </div>
          <button
            type="button"
            onClick={onDismissSubmitError}
            aria-label="关闭错误提示"
            className={`rounded-sm p-1 text-destructive hover:bg-surface ${FOCUS_RING_CLASS}`}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 结构化摘要分组（柔和浅底色差分节，零多余横线） */}
      <div className="space-y-3">
        {/* 分组 1：数据源 */}
        <div className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-text-base">1. 数据源范围</h3>
            <button
              type="button"
              onClick={() => onJumpToStep(1)}
              className={`rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
            >
              修改
            </button>
          </div>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">分析类型</dt>
              <dd className="font-medium text-text-base">热点问题分析</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">数据源智能体</dt>
              <dd className="truncate font-medium text-text-base">{selectedAgentName}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">日期范围</dt>
              <dd className="font-mono font-medium tabular-nums text-text-base">
                {startDate} ~ {endDate}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">班级范围</dt>
              <dd className="truncate font-medium text-text-base">
                {className.trim() || "全部班级"}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">时间桶粒度</dt>
              <dd className="font-mono font-medium tabular-nums text-text-base">
                {bucketSeconds / 60} 分钟
              </dd>
            </div>
          </dl>
        </div>

        {/* 分组 2：教学设计 */}
        <div className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-text-base">2. 教学设计</h3>
            <button
              type="button"
              onClick={() => onJumpToStep(2)}
              className={`rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
            >
              修改
            </button>
          </div>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">任务单</dt>
              <dd className="font-mono font-medium tabular-nums text-text-base">
                {taskSheet.trim() ? `已填写（${taskSheet.trim().length} 字）` : "未填写"}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">教师提问标记</dt>
              <dd className="font-mono font-medium tabular-nums text-text-base">
                {validTeacherMarksCount > 0 ? `${validTeacherMarksCount} 个节点` : "自动识别"}
              </dd>
            </div>
          </dl>
          {taskSheet.trim() && (
            <p className="mt-3 line-clamp-2 rounded-sm bg-surface px-3 py-2 text-xs leading-relaxed text-text-secondary">
              {taskSheet.trim()}
            </p>
          )}
        </div>

        {/* 分组 3：LLM 配置 */}
        <div className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-text-base">3. LLM 分析配置</h3>
            <button
              type="button"
              onClick={() => onJumpToStep(3)}
              className={`rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
            >
              修改
            </button>
          </div>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">分析智能体</dt>
              <dd className="truncate font-medium text-text-base">
                {selectedAnalysisAgentName}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-text-tertiary">提示词模板</dt>
              <dd className="truncate font-medium text-text-base">{selectedTemplateName}</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
};
