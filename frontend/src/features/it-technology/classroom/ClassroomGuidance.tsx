import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, HelpCircle, Lightbulb, X } from "lucide-react";
import { cn } from "@/lib/utils";

const CLIP_OVERFLOW_VALUES = new Set(["hidden", "clip", "auto", "scroll"]);

function getHorizontalClipBounds(el: HTMLElement): { left: number; right: number } {
  let left = 8;
  let right = window.innerWidth - 8;
  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    if (CLIP_OVERFLOW_VALUES.has(style.overflowX)) {
      const rect = parent.getBoundingClientRect();
      if (rect.width > 0) {
        left = Math.max(left, rect.left + 8);
        right = Math.min(right, rect.right - 8);
      }
    }
    parent = parent.parentElement;
  }
  return { left, right };
}

interface ConceptTipPopoverProps {
  /** 触发按钮文字，例如「看不懂点我」「符号说明」「提示」 */
  label: string;
  /** 弹出小卡片标题 */
  title?: string;
  /** 弹出小卡片内容（支持文字或 KaTeX 公式） */
  children: React.ReactNode;
  /** 弹出方向 */
  align?: "left" | "right";
  /** 按钮图标风格 */
  variant?: "help" | "tip";
  className?: string;
}

/**
 * 按需弹出提示小卡片：默认只占一个极简小胶囊按钮，不堆文字；
 * 学生有疑问时点击即可在原地弹出小卡片，点击外部或按 Esc 关闭。
 */
export const ConceptTipPopover: React.FC<ConceptTipPopoverProps> = ({
  label,
  title,
  children,
  align = "left",
  variant = "help",
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<"left" | "right">(align);
  const [shiftX, setShiftX] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setResolvedAlign(align);
      setShiftX(0);
      return;
    }

    const updatePosition = () => {
      const rootEl = rootRef.current;
      const popEl = popoverRef.current;
      if (!rootEl || !popEl) return;

      const triggerRect = rootEl.getBoundingClientRect();
      const popWidth = popEl.offsetWidth || popEl.getBoundingClientRect().width;
      if (triggerRect.width <= 0 || popWidth <= 0) return;

      const { left: clipLeft, right: clipRight } = getHorizontalClipBounds(rootEl);

      const leftSpace = triggerRect.right - clipLeft;
      const rightSpace = clipRight - triggerRect.left;

      let nextAlign: "left" | "right" = align;
      if (align === "right" && leftSpace < popWidth) {
        nextAlign = rightSpace >= leftSpace ? "left" : "right";
      } else if (align === "left" && rightSpace < popWidth) {
        nextAlign = leftSpace >= rightSpace ? "right" : "left";
      }

      const rawLeft = nextAlign === "right" ? triggerRect.right - popWidth : triggerRect.left;
      const rawRight = rawLeft + popWidth;

      let nextShift = 0;
      if (rawLeft < clipLeft) {
        nextShift = clipLeft - rawLeft;
      } else if (rawRight > clipRight) {
        nextShift = clipRight - rawRight;
      }

      setResolvedAlign(nextAlign);
      setShiftX(Math.round(nextShift));
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const Icon = variant === "tip" ? Lightbulb : HelpCircle;

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
          open
            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
            : "border-[color-mix(in_srgb,var(--ws-color-primary)_35%,transparent)] bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]",
        )}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={title || label}
          style={shiftX !== 0 ? { transform: `translateX(${shiftX}px)` } : undefined}
          className={cn(
            "absolute top-full z-40 mt-2 w-80 max-w-sm rounded-xl border border-[color-mix(in_srgb,var(--ws-color-primary)_35%,transparent)] bg-[var(--ws-color-surface)] p-4 text-left text-xs shadow-lg",
            resolvedAlign === "right" ? "right-0" : "left-0",
          )}
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ws-color-primary)]">
              <Icon className="h-3.5 w-3.5" />
              <span>{title || label}</span>
            </span>
            <button
              type="button"
              aria-label="关闭提示卡片"
              onClick={() => setOpen(false)}
              className="rounded p-0.5 text-[var(--ws-color-text-tertiary)] hover:bg-[var(--ws-color-surface-2)] hover:text-[var(--ws-color-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-2 leading-relaxed text-[var(--ws-color-text)]">{children}</div>
        </div>
      )}
    </div>
  );
};

export interface GuidedTaskItem {
  id: string;
  /** 极简短句（8-14 字），如 "先猜一猜" / "降到 τ≤0.20" */
  text: string;
  done: boolean;
}

interface StepQuestionBannerProps {
  /** 环节标签，如 "01 · 情景引入" */
  stepTag: string;
  /** 本步最核心的一句话聚焦问题（大字加粗，视觉重心） */
  question: string;
  /** 可选：紧凑单行分步引导胶囊（集成在问题卡片内，不额外占垂直空间） */
  steps?: GuidedTaskItem[];
  /** 可选：点击弹出的帮助小卡片 */
  helpTip?: {
    label: string;
    title?: string;
    content: React.ReactNode;
  };
  projectorMode?: boolean;
  rightSlot?: React.ReactNode;
}

/**
 * 极简杂志风聚焦问题标题：去掉厚重套框，用清晰大字号标题与极简徽章直切重点，
 * 把更多视觉重心留给插画、曲线图与交互体验。
 */
export const StepQuestionBanner: React.FC<StepQuestionBannerProps> = ({
  stepTag,
  question,
  steps,
  helpTip,
  projectorMode = false,
  rightSlot,
}) => (
  <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-3.5">
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="shrink-0 rounded-full bg-[var(--ws-color-primary)] px-2.5 py-0.5 font-mono text-xs font-medium text-white">
          {stepTag}
        </span>
        {steps && steps.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {steps.map((item, idx) => (
              <span
                key={item.id}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition-colors",
                  item.done
                    ? "bg-[var(--ws-color-success-soft)] font-medium text-[var(--ws-color-success)]"
                    : "text-[var(--ws-color-text-secondary)]",
                )}
              >
                {item.done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Circle className="h-3 w-3 shrink-0 text-[var(--ws-color-text-tertiary)]" />
                )}
                <span>
                  {idx + 1}. {item.text}
                </span>
              </span>
            ))}
          </div>
        )}
        {helpTip && (
          <ConceptTipPopover label={helpTip.label} title={helpTip.title} variant="tip">
            {helpTip.content}
          </ConceptTipPopover>
        )}
      </div>
      <h2
        className={cn(
          "m-0 font-medium tracking-tight leading-snug text-[var(--ws-color-text)]",
          projectorMode ? "text-2xl" : "text-lg sm:text-xl",
        )}
      >
        {question}
      </h2>
    </div>
    {rightSlot && <div className="shrink-0">{rightSlot}</div>}
  </header>
);
