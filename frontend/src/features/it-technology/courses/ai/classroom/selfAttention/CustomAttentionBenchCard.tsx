import React, { useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";
import {
  computeCustomSentenceAttention,
  CUSTOM_CAMPUS_SENTENCES,
  type AttentionHeadKind,
} from "./selfAttentionEngine";

interface CustomAttentionBenchCardProps {
  head: AttentionHeadKind;
  useScaling: boolean;
  causalMask: boolean;
  dimSize: 4 | 16 | 64;
}

export const CustomAttentionBenchCard: React.FC<CustomAttentionBenchCardProps> = ({
  head,
  useScaling,
  causalMask,
  dimSize,
}) => {
  const [rawSentence, setRawSentence] = useState(CUSTOM_CAMPUS_SENTENCES[0].sentence);
  const [focusIdx, setFocusIdx] = useState(CUSTOM_CAMPUS_SENTENCES[0].defaultQueryIdx);

  const report = useMemo(
    () =>
      computeCustomSentenceAttention(rawSentence, {
        head,
        useScaling,
        causalMask,
        dimSize,
        focusQueryIdx: focusIdx,
      }),
    [rawSentence, head, useScaling, causalMask, dimSize, focusIdx],
  );

  const safeFocus = Math.min(focusIdx, Math.max(0, report.tokens.length - 1));
  const activeRow = report.result?.rows[safeFocus];

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>自造句子注意力试验台（自由填词，实时测双向 vs 因果遮罩）</span>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            输入 3～6 个空格分隔的词语，点击任意词作为 Query，联动当前实验室的注意力头、
            <MathFormula tex={String.raw`\sqrt{d_k}`} /> 缩放与因果遮罩实时计算权重。
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CUSTOM_CAMPUS_SENTENCES.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setRawSentence(preset.sentence);
                setFocusIdx(preset.defaultQueryIdx);
              }}
              className={cn(
                "rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                rawSentence === preset.sentence
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <input
        type="text"
        aria-label="自造句子注意力输入框"
        value={rawSentence}
        onChange={(e) => setRawSentence(e.target.value)}
        placeholder="用空格分隔 3～6 个词语，例如：小明 借了 小红 笔记本 她 很开心"
        className="h-9 w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 text-xs text-[var(--ws-color-text)] outline-none focus:border-[var(--ws-color-primary)]"
      />

      {!report.valid || !report.result || !activeRow ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
          {report.errorMessage}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--ws-color-text-secondary)]">点击选择 Query 词元：</span>
            {report.tokens.map((tok, i) => (
              <button
                key={`${tok}-${i}`}
                type="button"
                onClick={() => setFocusIdx(i)}
                className={cn(
                  "rounded-md border px-2.5 py-1 font-medium transition-colors",
                  safeFocus === i
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                )}
              >
                {tok}
              </button>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {report.tokens.map((tok, j) => {
              const weight = activeRow.keys[j]?.weight ?? 0;
              const pct = Math.round(weight * 100);
              const masked = causalMask && j > safeFocus;
              return (
                <div
                  key={`${tok}-w-${j}`}
                  className={cn(
                    "rounded-lg border p-2.5",
                    masked
                      ? "border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] opacity-60"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                  )}
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold text-[var(--ws-color-text)]">Key: {tok}</span>
                    <span className="text-[var(--ws-color-primary)]">
                      {masked ? (
                        <span className="inline-flex items-center gap-0.5 font-sans">
                          <span>遮罩</span>
                          <MathFormula tex={String.raw`(-\infty)`} />
                        </span>
                      ) : (
                        `${pct}%`
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--ws-color-surface)]">
                    <div
                      className="h-full bg-[var(--ws-color-primary)] transition-all"
                      style={{ width: `${masked ? 0 : pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-primary-soft)] px-3 py-2 text-[var(--ws-color-text)]">
            <span>
              双向最关注 <strong>「{report.bidirectionalTopToken}」</strong>（
              {Math.round((report.bidirectionalTopWeight ?? 0) * 100)}%） vs 因果遮罩最关注{" "}
              <strong>「{report.causalTopToken}」</strong>（
              {Math.round((report.causalTopWeight ?? 0) * 100)}%）
            </span>
            {report.maskedFutureTokens.length > 0 && (
              <span className="font-mono text-[var(--ws-color-primary)]">
                右侧被遮罩：{report.maskedFutureTokens.join(" / ")}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
