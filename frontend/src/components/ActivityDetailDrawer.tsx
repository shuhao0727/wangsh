/**
 * 活动详情 Drawer - 管理端复用组件
 */
import React from "react";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatBlankAnswers } from "@/lib/classroomAnswers";
import type { Activity, ActivityStats, OptionItem } from "@services/classroom";

const ANALYSIS_STATUS_MAP: Record<string, { variant: React.ComponentProps<typeof Badge>["variant"]; text: string }> = {
  pending:        { variant: "neutral", text: "待分析" },
  running:        { variant: "info", text: "分析中" },
  success:        { variant: "success", text: "分析完成" },
  failed:         { variant: "danger", text: "分析失败" },
  skipped:        { variant: "warning", text: "已跳过" },
  not_applicable: { variant: "neutral", text: "不适用" },
};

const SimpleMarkdown: React.FC<{ text: string }> = ({ text }) => {
  if (!text) return null;
  return (
    <div className="text-sm leading-relaxed text-text-secondary">
      {text.split(/\n{2}/).map((para, i) => {
        if (para.startsWith("```")) {
          const code = para.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
          return (
            <pre key={i} className="my-2 overflow-auto rounded-md bg-surface-2 px-3 py-2.5 font-mono text-sm leading-relaxed text-text-base">
              {code}
            </pre>
          );
        }
        return (
          <p key={i} className="my-1.5 whitespace-pre-wrap">
            {para.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, j) => {
              if (part.startsWith("**") && part.endsWith("**")) {
                return (
                  <strong key={j} className="font-semibold text-text-base">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              if (part.startsWith("`") && part.endsWith("`")) {
                return (
                  <code
                    key={j}
                    className="mx-0.5 rounded bg-[var(--ws-color-surface-3)] px-1.5 py-0.5 font-mono text-xs text-[var(--ws-color-primary-active)]"
                  >
                    {part.slice(1, -1)}
                  </code>
                );
              }
              return part;
            })}
          </p>
        );
      })}
    </div>
  );
};

const CircleProgress: React.FC<{ percent: number; size?: number; color?: string; label?: string }> = ({
  percent,
  size = 100,
  color = "var(--ws-color-primary)",
  label,
}) => {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="var(--ws-color-border-secondary)"
          strokeWidth={stroke}
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        <text
          x="50%"
          y="50%"
          dominantBaseline="middle"
          textAnchor="middle"
          fill="var(--ws-color-text)"
          className="font-mono text-lg font-semibold tabular-nums"
        >
          {clamped}%
        </text>
      </svg>
      {label ? <div className="text-xs text-text-tertiary">{label}</div> : null}
    </div>
  );
};

const LineProgress: React.FC<{ percent: number; color?: string }> = ({ percent, color = "var(--ws-color-primary)" }) => {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
      <div
        className="h-full rounded-full transition-all duration-200"
        style={{ width: `${clamped}%`, background: color }}
      />
    </div>
  );
};

export const ActivityDetailContent: React.FC<{ activity: Activity; stats: ActivityStats | null }> = ({ activity, stats }) => {
  const analysisContext = activity.analysis_context || {};
  const riskSlots = Array.isArray(analysisContext.risk_slots) ? analysisContext.risk_slots : [];
  const commonMistakes = Array.isArray(analysisContext.common_mistakes) ? analysisContext.common_mistakes : [];
  const analysisStatus = ANALYSIS_STATUS_MAP[String(activity.analysis_status || "")] || ANALYSIS_STATUS_MAP.pending;
  const codeOpt = Array.isArray(activity.options) ? activity.options.find((o) => o.key === "__code__") : null;

  const lifecycle =
    activity.status === "active"
      ? { text: "进行中", variant: "success" as const, dot: "bg-success", live: true }
      : activity.status === "ended"
        ? { text: "已结束", variant: "neutral" as const, dot: "bg-text-tertiary opacity-65", live: false }
        : { text: "草稿", variant: "warning" as const, dot: "bg-warning", live: false };

  const typeMeta =
    activity.activity_type === "vote"
      ? activity.allow_multiple
        ? { text: "多选", variant: "indigo" as const }
        : { text: "单选", variant: "info" as const }
      : codeOpt && String(codeOpt.text || "").trim()
        ? { text: "代码填空", variant: "violet" as const }
        : { text: "填空", variant: "violet" as const };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={typeMeta.variant} className="font-medium">
          {typeMeta.text}
        </Badge>
        <Badge variant={lifecycle.variant} className="gap-1.5 font-medium">
          {lifecycle.live ? (
            <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
            </span>
          ) : (
            <span className={cn("inline-block h-1.5 w-1.5 rounded-full", lifecycle.dot)} aria-hidden="true" />
          )}
          {lifecycle.text}
        </Badge>
        {activity.time_limit > 0 && (
          <Badge variant="neutral" className="font-mono font-normal tabular-nums">
            限时 {activity.time_limit}s
          </Badge>
        )}
        {activity.class_name?.trim() ? (
          <Badge variant="neutral" className="font-normal">
            {activity.class_name.trim()}
          </Badge>
        ) : null}
      </div>

      {activity.activity_type === "vote" && Array.isArray(activity.options) && activity.options.length > 0 && (
        <div>
          <div className="mb-1.5 text-xs font-medium text-text-tertiary">选项</div>
          <div className="divide-y divide-[var(--ws-color-border-secondary)] border-y border-[var(--ws-color-border-secondary)]">
            {activity.options.map((opt: OptionItem) => {
              const isCorrect = activity.correct_answer?.includes(opt.key);
              return (
                <div
                  key={opt.key}
                  className={cn(
                    "px-2.5 py-2 text-sm leading-relaxed",
                    isCorrect
                      ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                      : "bg-transparent text-text-base",
                  )}
                >
                  <span className={cn("mr-1.5 font-mono font-semibold", !isCorrect && "text-text-secondary")}>
                    {opt.key}.
                  </span>
                  <span className={cn(isCorrect && "font-medium")}>{opt.text}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activity.correct_answer && (
        <div className="rounded-sm bg-[var(--ws-color-success-soft)] px-3 py-2 text-sm text-text-base">
          <span className="font-medium text-[var(--ws-color-success)]">参考答案：</span>
          <span className="font-mono">{formatBlankAnswers(activity.correct_answer)}</span>
        </div>
      )}

      {codeOpt && (
        <div>
          <div className="mb-1.5 text-xs font-medium text-text-tertiary">代码模板</div>
          <pre className="m-0 overflow-x-auto rounded-md bg-code-bg px-3.5 py-3 font-mono text-sm leading-relaxed text-code-text">
            {codeOpt.text}
          </pre>
        </div>
      )}

      {stats && (
        <div>
          <Separator className="my-3.5" />
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <span className="text-base font-semibold text-text-base">答题统计</span>
            <span className="font-mono text-xs tabular-nums text-text-tertiary">
              {stats.total_responses.toLocaleString("zh-CN")} 人参与
            </span>
          </div>
          {activity.activity_type === "vote" &&
            Array.isArray(activity.options) &&
            activity.options.map((opt: OptionItem) => {
              const count = stats.option_counts?.[opt.key] || 0;
              const pct = stats.total_responses > 0 ? Math.round((count / stats.total_responses) * 100) : 0;
              const isCorrect = activity.correct_answer?.includes(opt.key);
              return (
                <div key={opt.key} className="mb-3 last:mb-0">
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                    <span className={cn("min-w-0 truncate", isCorrect ? "font-semibold text-[var(--ws-color-success)]" : "text-text-base")}>
                      <span className="mr-1 font-mono">{opt.key}.</span>
                      {opt.text}
                    </span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-text-tertiary">
                      {count} 票 ({pct}%)
                    </span>
                  </div>
                  <LineProgress percent={pct} color={isCorrect ? "var(--ws-color-success)" : "var(--ws-color-primary)"} />
                </div>
              );
            })}

          {activity.activity_type === "fill_blank" && (
            <div>
              {stats.correct_rate != null ? (
                <div className="py-4 text-center">
                  <CircleProgress percent={stats.correct_rate} size={100} label="整体正确率" />
                </div>
              ) : (
                <div className="py-2 text-xs text-text-tertiary">暂无作答数据</div>
              )}
              {Array.isArray(stats.blank_slot_stats) && stats.blank_slot_stats.length > 0 && (
                <div className="divide-y divide-[var(--ws-color-border-secondary)] border-t border-[var(--ws-color-border-secondary)]">
                  {stats.blank_slot_stats.map((slot) => (
                    <div key={slot.slot_index} className="py-2.5">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="violet" className="font-mono font-medium tabular-nums">
                            空位 {slot.slot_index}
                          </Badge>
                          <span className="text-text-secondary">
                            标准答案：<strong className="font-mono font-medium text-text-base">{slot.correct_answer}</strong>
                          </span>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-text-tertiary">
                          {slot.correct_rate ?? 0}% 正确
                        </span>
                      </div>
                      <LineProgress
                        percent={slot.correct_rate ?? 0}
                        color={
                          slot.correct_rate != null && slot.correct_rate >= 60
                            ? "var(--ws-color-success)"
                            : "var(--ws-color-error)"
                        }
                      />
                      {slot.top_wrong_answers?.length > 0 && (
                        <div className="mt-1.5 text-xs text-text-tertiary">
                          高频错答：{slot.top_wrong_answers.slice(0, 3).map((x) => `${x.answer}(${x.count})`).join("、")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activity.analysis_status && activity.analysis_status !== "not_applicable" && (
        <div>
          <Separator className="my-3.5" />
          <div className="mb-2.5 flex items-center gap-2">
            <span className="text-base font-semibold text-text-base">AI 分析</span>
            <Badge variant={analysisStatus.variant}>{analysisStatus.text}</Badge>
          </div>
          {activity.analysis_status === "success" && activity.analysis_result && (
            <div>
              <SimpleMarkdown text={activity.analysis_result} />
              {riskSlots.length > 0 && (
                <div className="mt-2 text-xs text-[var(--ws-color-warning)]">
                  薄弱空位：{riskSlots
                    .map((s: { slot_index?: number; slot?: number; correct_rate?: number; accuracy?: number }) => {
                      const idx = s.slot_index ?? s.slot;
                      const rate = s.correct_rate ?? s.accuracy ?? 0;
                      return `空位${idx ?? "—"}(${rate}%)`;
                    })
                    .join("、")}
                </div>
              )}
              {commonMistakes.length > 0 && (
                <div className="mt-1 text-xs text-text-secondary">
                  高频错答：{commonMistakes.slice(0, 5).map((x: { answer?: string; count?: number }) => `${x.answer}(${x.count})`).join("、")}
                </div>
              )}
            </div>
          )}
          {activity.analysis_status === "failed" && (
            <Alert variant="destructive">
              <AlertTitle>自动分析失败</AlertTitle>
              <AlertDescription>失败原因：{activity.analysis_error || "未知错误"}</AlertDescription>
            </Alert>
          )}
          {activity.analysis_status === "skipped" && (
            <Alert variant="warning">
              <AlertTitle>自动分析已跳过</AlertTitle>
              <AlertDescription>作答数据不足，已跳过分析</AlertDescription>
            </Alert>
          )}
          {(!activity.analysis_status || activity.analysis_status === "pending") && (
            <div className="text-xs text-text-tertiary">活动结束后将自动触发分析（需在活动中配置分析智能体）</div>
          )}
        </div>
      )}
    </div>
  );
};

interface Props {
  open: boolean;
  activity: Activity | null;
  stats: ActivityStats | null;
  loading?: boolean;
  onClose: () => void;
  extra?: React.ReactNode;
}

export const ActivityDetailDrawer: React.FC<Props> = ({
  open,
  activity,
  stats,
  loading = false,
  onClose,
  extra,
}) => (
  <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
    <SheetContent side="right" className="flex w-[min(92vw,42rem)] flex-col gap-0 p-0 sm:max-w-[42rem]">
      <SheetHeader className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[image:var(--ws-chat-side-bg)] px-6 py-4 pr-12 text-left">
        <div className="flex items-center gap-2">
          <SheetTitle className="truncate text-lg font-semibold leading-snug text-text-base">
            {activity?.title || "活动详情"}
          </SheetTitle>
          {loading ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-text-tertiary" aria-hidden="true" />
          ) : null}
        </div>
        <SheetDescription className="sr-only">
          查看活动配置、作答统计与 AI 分析
        </SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {activity ? <ActivityDetailContent activity={activity} stats={stats} /> : null}
        {extra}
      </div>
    </SheetContent>
  </Sheet>
);

export default ActivityDetailDrawer;
