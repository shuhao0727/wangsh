import type React from "react";
import { Link, useInRouterContext } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Footprints,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
} from "lucide-react";
import type { EnginePhase, LayoutPreset, PythonLabExample } from "../types";

export interface TopToolbarProps {
  backHref?: string;
  currentExample: PythonLabExample | null;
  isScratch: boolean;
  isModified: boolean;
  phase: EnginePhase;
  fontSize: number;
  layoutPreset: LayoutPreset;
  aiDrawerOpen: boolean;
  onOpenExamples: () => void;
  onResetExample: () => void;
  onRun: () => void;
  onTrace: () => void;
  onStop: () => void;
  onLayoutChange: (preset: LayoutPreset) => void;
  onFontSizeChange: (nextSize: number) => void;
  onToggleAiDrawer: () => void;
}

const PRESET_OPTIONS: Array<{ value: LayoutPreset; label: string; title: string }> = [
  { value: "teaching", label: "标准教学", title: "左代码与终端 + 右侧自动流程图" },
  { value: "projector", label: "投屏演示", title: "大字号投屏（左代码与终端 + 右侧流程图）" },
  { value: "coding", label: "专注编程", title: "全宽代码编辑器 + 下方终端，隐藏右侧流程图" },
];

export const TopToolbar: React.FC<TopToolbarProps> = ({
  backHref,
  currentExample,
  isScratch,
  isModified,
  phase,
  fontSize,
  layoutPreset,
  aiDrawerOpen,
  onOpenExamples,
  onResetExample,
  onRun,
  onTrace,
  onStop,
  onLayoutChange,
  onFontSizeChange,
  onToggleAiDrawer,
}) => {
  const inRouter = useInRouterContext();
  const isBusy = phase === "running" || phase === "tracing" || phase === "waiting_input";
  const isBooting = phase === "booting";

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 py-2 sm:px-4">
      {/* 左侧：返回目录 + 课标案例选择 + 当前标题 + 还原模板 */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {backHref &&
          (inRouter ? (
            <Link
              to={backHref}
              title="返回信息科技目录"
              aria-label="返回信息科技目录"
              className="inline-flex h-8 items-center gap-1 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2 text-xs font-medium text-text-secondary transition-colors hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">目录</span>
            </Link>
          ) : (
            <a
              href={backHref}
              title="返回信息科技目录"
              aria-label="返回信息科技目录"
              className="inline-flex h-8 items-center gap-1 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2 text-xs font-medium text-text-secondary transition-colors hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">目录</span>
            </a>
          ))}

        <button
          type="button"
          onClick={onOpenExamples}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-2.5 text-xs font-medium text-text-base transition-colors hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
        >
          <BookOpen className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" aria-hidden="true" />
          <span>课标案例</span>
        </button>

        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-text-base">
            {isScratch ? "自由空白脚本" : currentExample?.title || "Python 实验"}
          </span>
          {!isScratch && currentExample && (
            <span className="hidden rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-xs text-text-secondary sm:inline-block">
              {currentExample.module}
            </span>
          )}
          {isModified && (
            <span className="rounded-sm bg-[var(--ws-color-primary-soft)] px-1.5 py-0.5 text-xs text-[var(--ws-color-primary)]">
              已保存草稿
            </span>
          )}
        </div>

        {!isScratch && isModified && (
          <button
            type="button"
            title="恢复案例初始代码"
            aria-label="恢复初始代码"
            onClick={onResetExample}
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-text-secondary hover:text-text-base"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>还原</span>
          </button>
        )}
      </div>

      {/* 中间：主执行操作 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          title="运行代码 (Ctrl/⌘+Enter)"
          aria-label="运行代码"
          disabled={isBusy}
          onClick={onRun}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[var(--ws-color-primary)] px-3 text-xs font-semibold text-white transition-colors hover:bg-[var(--ws-color-primary-hover)] disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isBooting ? "引擎预热中..." : "运行"}</span>
        </button>

        <button
          type="button"
          title="从第 1 行录制单步时间轴 (Shift+Enter)"
          aria-label="单步调试"
          disabled={isBusy}
          onClick={onTrace}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] px-3 text-xs font-semibold text-[var(--ws-color-primary)] transition-colors hover:bg-[var(--ws-color-primary-muted)] disabled:opacity-50"
        >
          <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
          <span>单步调试</span>
        </button>

        {isBusy && (
          <button
            type="button"
            title="强制停止当前运行"
            aria-label="停止运行"
            onClick={onStop}
            className="inline-flex h-8 items-center gap-1 rounded-sm border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] px-2.5 text-xs font-semibold text-[var(--ws-color-error)] transition-colors hover:bg-[var(--ws-color-error)] hover:text-white"
          >
            <Square className="h-3 w-3" aria-hidden="true" />
            <span>停止</span>
          </button>
        )}
      </div>

      {/* 右侧：布局预设 + 字号缩放 + AI 助教 */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="工作台布局预设"
          className="inline-flex h-8 items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5"
        >
          {PRESET_OPTIONS.map((opt) => {
            const active = layoutPreset === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                title={opt.title}
                aria-pressed={active}
                onClick={() => onLayoutChange(opt.value)}
                className={`h-7 rounded-sm px-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)] shadow-xs"
                    : "text-text-secondary hover:text-text-base"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="inline-flex h-8 items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
          <button
            type="button"
            title="减小字号"
            aria-label="减小字号"
            disabled={fontSize <= 12}
            onClick={() => onFontSizeChange(Math.max(12, fontSize - 2))}
            className="inline-flex h-full w-7 items-center justify-center text-text-secondary hover:text-text-base disabled:opacity-40"
          >
            <Minus className="h-3 w-3" aria-hidden="true" />
          </button>
          <span className="min-w-8 text-center text-xs tabular-nums text-text-secondary">
            {fontSize}
          </span>
          <button
            type="button"
            title="增大字号"
            aria-label="增大字号"
            disabled={fontSize >= 24}
            onClick={() => onFontSizeChange(Math.min(24, fontSize + 2))}
            className="inline-flex h-full w-7 items-center justify-center text-text-secondary hover:text-text-base disabled:opacity-40"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          aria-expanded={aiDrawerOpen}
          onClick={onToggleAiDrawer}
          className={`inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-medium transition-colors ${
            aiDrawerOpen
              ? "border-[var(--ws-color-secondary)] bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-secondary)]"
              : "border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] text-text-base hover:border-[var(--ws-color-secondary)] hover:text-[var(--ws-color-secondary)]"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>AI 助教</span>
        </button>
      </div>
    </header>
  );
};
