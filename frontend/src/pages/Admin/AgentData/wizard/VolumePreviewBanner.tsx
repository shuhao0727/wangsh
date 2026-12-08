/**
 * 新建任务分析向导 — 实时数据量预览横幅（复用在 Step 1 与 Step 4）
 */
import type React from "react";
import { AlertTriangle, Database, Info, Loader2, RefreshCw } from "lucide-react";
import { FOCUS_RING_CLASS, type RecentActivity, type VolumePreviewState } from "./types";

interface VolumePreviewBannerProps {
  agentId: string;
  dateRangeInvalid: boolean;
  volumePreview: VolumePreviewState;
  recentActivity: RecentActivity;
  className: string;
  compact?: boolean;
  onRefresh: () => void;
  onApplyRecentActivity: () => void;
  onEditStep1?: () => void;
}

export const VolumePreviewBanner: React.FC<VolumePreviewBannerProps> = ({
  agentId,
  dateRangeInvalid,
  volumePreview,
  recentActivity,
  className,
  compact = false,
  onRefresh,
  onApplyRecentActivity,
  onEditStep1,
}) => {
  if (!agentId || dateRangeInvalid) return null;

  const paddingClass = compact ? "px-3.5 py-2.5" : "px-4 py-3";

  if (volumePreview.status === "loading") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`flex items-center gap-2.5 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] ${paddingClass} text-xs text-text-secondary`}
      >
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <span>正在核对所选时段内的实时对话数据量...</span>
      </div>
    );
  }

  if (volumePreview.status === "error") {
    return (
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] ${paddingClass} text-xs text-text-secondary`}
      >
        <div className="flex items-center gap-2">
          <Info className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
          <span>实时数据量预估暂不可用（{volumePreview.message}），仍可直接提交分析。</span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className={`inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          重试
        </button>
      </div>
    );
  }

  if (volumePreview.status !== "ready") return null;

  if (volumePreview.questionCount === 0) {
    return (
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-warning-soft ${paddingClass} text-xs text-warning`}
      >
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="leading-relaxed">
            当前所选时段暂未检测到匹配的学生提问记录，建议调整起止日期
            {recentActivity?.firstAt ? "或使用近期活跃时段" : ""}。
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {recentActivity?.firstAt && (
            <button
              type="button"
              onClick={onApplyRecentActivity}
              className={`rounded-sm font-medium text-warning underline underline-offset-2 ${FOCUS_RING_CLASS}`}
            >
              填入近期活跃时段
            </button>
          )}
          {!compact && onEditStep1 && (
            <button
              type="button"
              onClick={onEditStep1}
              className={`rounded-sm font-medium text-warning underline underline-offset-2 ${FOCUS_RING_CLASS}`}
            >
              返回调整时段
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-primary-soft ${paddingClass} text-xs text-text-base`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Database className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="font-medium text-primary">实时数据量</span>
        <span className="text-text-secondary">
          所选时段共命中{" "}
          <strong className="font-mono font-medium tabular-nums text-text-base">
            {volumePreview.questionCount}
          </strong>{" "}
          条学生提问，分布于{" "}
          <strong className="font-mono font-medium tabular-nums text-text-base">
            {volumePreview.bucketCount}
          </strong>{" "}
          个活跃时段
          {className.trim() ? "（班级筛选将在提交后生效）" : ""}
        </span>
      </div>
      <button
        type="button"
        onClick={onRefresh}
        aria-label="刷新实时数据量"
        className={`inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
      >
        <RefreshCw className="h-3 w-3" aria-hidden="true" />
        刷新
      </button>
    </div>
  );
};
