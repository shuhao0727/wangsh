import React from "react";
import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";
import type { SmsScoreResult } from "./naiveBayesEngine";

interface WordSuspicionViewProps {
  result: SmsScoreResult;
  threshold?: number;
  priorSpamPct?: number;
}

export const WordSuspicionView: React.FC<WordSuspicionViewProps> = ({
  result,
  threshold = 0.5,
  priorSpamPct,
}) => {
  const isSpam = result.predicted === "spam";
  const maxAbsLog = Math.max(1.5, ...result.breakdown.map((b) => Math.abs(b.logOdds)));

  return (
    <div className="space-y-4">
      {/* 综合裁决横幅 */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4",
          result.zeroProbCollapse
            ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]"
            : isSpam
              ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
              : "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]",
        )}
      >
        <div className="flex items-center gap-2.5">
          {result.zeroProbCollapse ? (
            <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--ws-color-warning)]" />
          ) : isSpam ? (
            <ShieldAlert className="h-5 w-5 shrink-0 text-[var(--ws-color-error)]" />
          ) : (
            <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--ws-color-success)]" />
          )}
          <div>
            <div className="text-sm font-semibold text-[var(--ws-color-text)]">
              {result.zeroProbCollapse
                ? "零概率雪崩警报！生词让概率连乘归零，防火墙失灵放行"
                : isSpam
                  ? "防火墙判定：高危诈骗短信（拦截）"
                  : "防火墙判定：正常校园通知（放行）"}
            </div>
            <div className="text-xs text-[var(--ws-color-text-secondary)]">
              {result.unseenTokens.length > 0 ? (
                `检测到训练库未见生词：${result.unseenTokens.join("、")}`
              ) : priorSpamPct !== undefined ? (
                <>
                  先验 <MathFormula tex={String.raw`P(\text{诈})`} />={priorSpamPct.toFixed(0)}% ·
                  拦截阈值：{Math.round(threshold * 100)}%
                </>
              ) : (
                `拦截阈值：${Math.round(threshold * 100)}%`
              )}
            </div>
          </div>
        </div>

        <div className="text-right font-mono tabular-nums">
          <div className="text-xs text-[var(--ws-color-text-tertiary)]">诈骗后验概率</div>
          <div
            className={cn(
              "text-2xl font-bold",
              isSpam ? "text-[var(--ws-color-error)]" : "text-[var(--ws-color-success)]",
            )}
          >
            {result.spamProb.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* 逐词红绿嫌疑条 */}
      <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
        <div className="flex items-center justify-between text-xs font-semibold text-[var(--ws-color-text)]">
          <span>逐词条件概率与嫌疑贡献拆解</span>
          <span className="font-normal text-[var(--ws-color-text-tertiary)]">
            ← 偏向正常 | 偏向诈骗 →
          </span>
        </div>

        {result.breakdown.length === 0 ? (
          <p className="m-0 py-4 text-center text-xs text-[var(--ws-color-text-tertiary)]">
            请输入短信内容，实时查看每个词如何投票
          </p>
        ) : (
          <div className="space-y-2">
            {result.breakdown.map((item, idx) => {
              const pct = Math.min(100, Math.round((Math.abs(item.logOdds) / maxAbsLog) * 100));
              const leanSpam = item.logOdds > 0.05;
              const leanHam = item.logOdds < -0.05;
              const isZero = item.pGivenSpam === 0 || item.pGivenHam === 0;
              return (
                <div
                  key={`${item.token}-${idx}`}
                  className="grid grid-cols-12 items-center gap-2 text-xs"
                >
                  <div className="col-span-3 flex items-center gap-1.5">
                    <span
                      className={cn(
                        "truncate rounded px-2 py-0.5 font-medium",
                        isZero
                          ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                          : leanSpam
                            ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                            : leanHam
                              ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                              : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {item.token}
                    </span>
                  </div>

                  {/* 双向贡献条 */}
                  <div className="col-span-5 flex items-center gap-1">
                    <div className="flex h-3 flex-1 justify-end overflow-hidden rounded-l-md bg-[var(--ws-color-surface-2)]">
                      {leanHam && (
                        <div
                          className="h-full bg-[var(--ws-color-success)] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                    <div className="h-4 w-px bg-[var(--ws-color-border-strong)]" />
                    <div className="flex h-3 flex-1 justify-start overflow-hidden rounded-r-md bg-[var(--ws-color-surface-2)]">
                      {leanSpam && (
                        <div
                          className="h-full bg-[var(--ws-color-error)] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                  </div>

                  <div
                    className="col-span-4 text-right font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]"
                    title={`P(${item.token}|诈骗)=${(item.pGivenSpam * 100).toFixed(2)}% vs P(${item.token}|正常)=${(item.pGivenHam * 100).toFixed(2)}%`}
                  >
                    {isZero ? (
                      <span className="font-semibold text-[var(--ws-color-warning)]">
                        <MathFormula tex="P = 0" /> 归零!
                      </span>
                    ) : (
                      <span>
                        诈{item.spamCount}/正{item.hamCount} ·{" "}
                        {item.pGivenSpam >= item.pGivenHam
                          ? `诈×${Math.min(99, item.pGivenSpam / Math.max(1e-4, item.pGivenHam)).toFixed(1)}`
                          : `正×${Math.min(99, item.pGivenHam / Math.max(1e-4, item.pGivenSpam)).toFixed(1)}`}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
