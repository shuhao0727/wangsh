import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, Sparkles, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  evaluateCustomNoticeWorkshop,
  WORKSHOP_NOTICE_PRESETS,
  type PromptBlockId,
} from "./personaJsonEngine";

interface PersonaNoticeWorkshopCardProps {
  enabledBlocks: PromptBlockId[];
  temperature: number;
  retryOnError: boolean;
  onToggleRetry: (next: boolean) => void;
}

export const PersonaNoticeWorkshopCard: React.FC<PersonaNoticeWorkshopCardProps> = ({
  enabledBlocks,
  temperature,
  retryOnError,
  onToggleRetry,
}) => {
  const [rawNotice, setRawNotice] = useState(WORKSHOP_NOTICE_PRESETS[0].text);
  const [injectMissing, setInjectMissing] = useState(false);

  const result = useMemo(
    () =>
      evaluateCustomNoticeWorkshop(rawNotice, enabledBlocks, {
        retryOnError,
        injectMissingField: injectMissing,
        temperature,
      }),
    [rawNotice, enabledBlocks, retryOnError, injectMissing, temperature],
  );

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
            <Wrench className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>杂乱校园通知 → JSON 契约实时提取与故障注入工坊</span>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            编辑通知并切换故障/重试开关 → 实时看 5 字段校验定位与自愈修复结果。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {WORKSHOP_NOTICE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setRawNotice(p.text)}
              className={cn(
                "rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                rawNotice === p.text
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-5">
          <label className="block space-y-1">
            <span className="font-semibold text-[var(--ws-color-text)]">
              自由输入杂乱通知（改时间、地点或负责人实时重算）
            </span>
            <textarea
              aria-label="自定义校园通知输入框"
              rows={4}
              value={rawNotice}
              onChange={(e) => setRawNotice(e.target.value)}
              className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs leading-relaxed text-[var(--ws-color-text)] outline-none focus:border-[var(--ws-color-primary)]"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ws-color-text)]">
              <input
                type="checkbox"
                checked={injectMissing}
                onChange={(e) => setInjectMissing(e.target.checked)}
              />
              <span>模拟首轮漏字段故障</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ws-color-text)]">
              <input
                type="checkbox"
                checked={retryOnError}
                onChange={(e) => onToggleRetry(e.target.checked)}
              />
              <span>开启自愈重试环</span>
            </label>
          </div>

          <div
            className={cn(
              "rounded-lg border p-2.5 leading-relaxed",
              result.finalValid
                ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]"
                : "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error-dark)]",
            )}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              {result.finalValid ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ws-color-success)]" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 text-[var(--ws-color-error)]" />
              )}
              <span>{result.errorLocationTitle}</span>
            </div>
            <p className="m-0 mt-1 text-[var(--ws-color-text-secondary)]">{result.errorLocationDetail}</p>
          </div>
        </div>

        <div className="space-y-2.5 lg:col-span-7">
          <div className="grid gap-2 sm:grid-cols-5">
            {result.fieldChecks.map((fc) => (
              <div
                key={fc.field}
                className={cn(
                  "rounded-lg border px-2 py-1.5",
                  fc.finalValue
                    ? "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]"
                    : "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]",
                )}
              >
                <div className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">{fc.field}</div>
                <div className="mt-0.5 truncate font-semibold text-[var(--ws-color-text)]">
                  {fc.finalValue ?? "缺失"}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-2.5 md:grid-cols-2">
            <div className="space-y-1 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5">
              <div className="font-semibold text-[var(--ws-color-text-secondary)]">
                Attempt #1 原始输出（T={temperature.toFixed(1)}）
              </div>
              <pre className="m-0 max-h-36 overflow-auto whitespace-pre-wrap rounded bg-[var(--ws-color-surface)] p-2 font-mono text-xs text-[var(--ws-color-text)]">
                {result.firstRawText}
              </pre>
            </div>

            <div className="space-y-1 rounded-lg border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-2.5">
              <div className="inline-flex items-center gap-1 font-semibold text-[var(--ws-color-primary)]">
                {result.retryTriggered ? <RefreshCw className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                <span>
                  {result.retryTriggered
                    ? "Attempt #2 自愈修复后最终卡片"
                    : result.finalValid
                      ? "最终入库标准 JSON 卡片"
                      : "未通过 Schema（拒绝脏数据入库）"}
                </span>
              </div>
              <pre className="m-0 max-h-36 overflow-auto whitespace-pre-wrap rounded bg-[var(--ws-color-surface)] p-2 font-mono text-xs text-[var(--ws-color-text)]">
                {result.finalCard
                  ? JSON.stringify(result.finalCard, null, 2)
                  : "JSON 校验未通过，请补齐积木、降低温度或开启自愈重试环。"}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
