import type React from "react";
import {
  AlertTriangle,
  FastForward,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import type { FlowchartBranchEval, TraceStep } from "../types";

export interface TraceTimelineBarProps {
  stepIndex: number;
  totalSteps: number;
  currentStep: TraceStep | null;
  branchEval?: FlowchartBranchEval | null;
  playing: boolean;
  speed: 0.5 | 1 | 2;
  isStale: boolean;
  truncated: boolean;
  truncateReason?: string | null;
  hasBreakpoints: boolean;
  onFirst: () => void;
  onPrev: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onNextBreakpoint: () => void;
  onSeek: (index: number) => void;
  onSpeedChange: (speed: 0.5 | 1 | 2) => void;
  onRetrace: () => void;
}

const EVENT_LABEL: Record<TraceStep["event"], string> = {
  call: "进入函数",
  line: "执行行",
  return: "函数返回",
  exception: "触发异常",
  finish: "执行完成",
};

const SPEEDS: Array<0.5 | 1 | 2> = [0.5, 1, 2];

export const TraceTimelineBar: React.FC<TraceTimelineBarProps> = ({
  stepIndex,
  totalSteps,
  currentStep,
  branchEval = null,
  playing,
  speed,
  isStale,
  truncated,
  truncateReason,
  hasBreakpoints,
  onFirst,
  onPrev,
  onTogglePlay,
  onNext,
  onNextBreakpoint,
  onSeek,
  onSpeedChange,
  onRetrace,
}) => {
  const hasSteps = totalSteps > 0;
  const atStart = !hasSteps || stepIndex <= 0;
  const atEnd = !hasSteps || stepIndex >= totalSteps - 1;

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(speed);
    onSpeedChange(SPEEDS[(idx + 1) % SPEEDS.length]);
  };

  return (
    <div className="flex flex-col border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]">
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5">
        {/* 时间轴控制按钮：按规范统一使用原生 title 与 aria-label */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="回到第 1 步"
            aria-label="回到开头"
            disabled={atStart}
            onClick={onFirst}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="上一步 (←)"
            aria-label="上一步"
            disabled={atStart}
            onClick={onPrev}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base disabled:opacity-40"
          >
            <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title={playing ? "暂停自动播放" : "自动慢放演示"}
            aria-label={playing ? "暂停播放" : "自动播放"}
            disabled={!hasSteps}
            onClick={onTogglePlay}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white hover:bg-[var(--ws-color-primary-hover)] disabled:opacity-40"
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            title="下一步 (→)"
            aria-label="下一步"
            disabled={atEnd}
            onClick={onNext}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base disabled:opacity-40"
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title={hasBreakpoints ? "跳到下一个断点" : "先在编辑器行号左侧点击添加断点"}
            aria-label="跳到下一断点"
            disabled={atEnd || !hasBreakpoints}
            onClick={onNextBreakpoint}
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-text-secondary hover:text-text-base disabled:opacity-40"
          >
            <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
            <span>断点</span>
          </button>
          <button
            type="button"
            title="切换慢放倍速"
            aria-label="播放速度"
            onClick={cycleSpeed}
            className="inline-flex h-7 min-w-10 items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-1.5 text-xs font-medium tabular-nums text-text-secondary hover:text-text-base"
          >
            {speed}x
          </button>
        </div>

        {/* 步数滑块 */}
        <div className="flex min-w-28 flex-1 items-center gap-2">
          <input
            type="range"
            aria-label="执行步数时间轴"
            min={0}
            max={Math.max(0, totalSteps - 1)}
            value={hasSteps ? stepIndex : 0}
            disabled={!hasSteps}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer accent-[var(--ws-color-primary)] disabled:cursor-default"
          />
          <span className="shrink-0 text-xs font-medium tabular-nums text-text-secondary">
            {hasSteps ? `${stepIndex + 1} / ${totalSteps} 步` : "未录制"}
          </span>
        </div>

        {/* 当前步骤状态标签 + 判断框走向求值 */}
        {currentStep && (
          <span
            className={`shrink-0 rounded-sm px-2 py-0.5 text-xs font-medium ${
              currentStep.event === "exception"
                ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                : currentStep.event === "return"
                  ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                  : "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
            }`}
          >
            第 {currentStep.line} 行 · {EVENT_LABEL[currentStep.event]}
          </span>
        )}
        {branchEval && (
          <span
            data-testid="trace-branch-eval"
            className={`shrink-0 rounded-sm px-2 py-0.5 text-xs font-semibold ${
              branchEval.outcome === "true"
                ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                : "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
            }`}
          >
            {branchEval.outcome === "true" ? "True → 是" : "False → 否"}
          </span>
        )}
      </div>

      {/* 过期提示与步数截断提示 */}
      {(isStale || truncated) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-warning-soft)] px-3 py-1 text-xs text-[var(--ws-color-warning)]">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isStale
                ? "代码已改动，当前时间轴反映旧版代码执行过程。"
                : truncateReason || "追踪步数达到上限，已自动截断以防死循环卡顿。"}
            </span>
          </span>
          {isStale && (
            <button
              type="button"
              onClick={onRetrace}
              className="inline-flex items-center gap-1 rounded-sm border border-[var(--ws-color-warning)] bg-[var(--ws-color-surface)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-warning)] hover:bg-[var(--ws-color-warning-soft)]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              重新追踪
            </button>
          )}
        </div>
      )}
    </div>
  );
};
