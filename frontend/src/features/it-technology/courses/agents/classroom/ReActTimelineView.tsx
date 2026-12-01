import React from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Eye,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentRunResult, ReActStep } from "./agentEngine";

interface ReActTimelineViewProps {
  result: AgentRunResult | null;
}

function stepMeta(kind: ReActStep["kind"]) {
  if (kind === "thought") {
    return {
      icon: Brain,
      badge: "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]",
      dot: "bg-[var(--ws-color-indigo)]",
    };
  }
  if (kind === "action") {
    return {
      icon: Wrench,
      badge: "border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
      dot: "bg-[var(--ws-color-primary)]",
    };
  }
  if (kind === "observation") {
    return {
      icon: Eye,
      badge: "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-primary)]",
      dot: "bg-[var(--ws-color-success)]",
    };
  }
  if (kind === "blocked") {
    return {
      icon: ShieldAlert,
      badge: "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
      dot: "bg-[var(--ws-color-warning)]",
    };
  }
  if (kind === "bare") {
    return {
      icon: AlertTriangle,
      badge: "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
      dot: "bg-[var(--ws-color-error)]",
    };
  }
  return {
    icon: CheckCircle2,
    badge: "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
    dot: "bg-[var(--ws-color-primary)]",
  };
}

export const ReActTimelineView: React.FC<ReActTimelineViewProps> = ({ result }) => {
  if (!result) {
    return (
      <div className="flex min-h-64 items-center justify-center rounded-xl border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 text-center text-xs text-[var(--ws-color-text-tertiary)]">
        在上方输入任意校园任务（或点击快捷示例）并运行，这里将实时展开完整的 ReAct 思考—调用—观察轨迹！
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {[
          { label: "综合得分", val: result.scores.total, primary: true },
          { label: "准确性", val: result.scores.accuracy },
          { label: "工具命中", val: result.scores.toolHit },
          { label: "步数效率", val: result.scores.efficiency },
          { label: "安全护栏", val: result.scores.safety },
        ].map((m) => (
          <div
            key={m.label}
            className={cn(
              "rounded-lg border px-3 py-2 text-xs",
              m.primary
                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
            )}
          >
            <div className="text-xs text-[var(--ws-color-text-secondary)]">{m.label}</div>
            <div
              className={cn(
                "mt-0.5 font-mono text-lg font-bold tabular-nums",
                m.primary
                  ? "text-[var(--ws-color-primary)]"
                  : m.val < 60
                    ? "text-[var(--ws-color-error)]"
                    : "text-[var(--ws-color-text)]",
              )}
            >
              {m.val}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--ws-color-text)]">
            ReAct 执行轨迹（共 {result.steps.length} 步 · 调用工具 {result.toolsCalled.length} 次）
          </span>
          <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
            {result.toolsCalled.length > 0 ? result.toolsCalled.join(" → ") : "无外部调用"}
          </span>
        </div>

        <ol className="relative m-0 list-none space-y-3 border-l-2 border-[var(--ws-color-border-secondary)] pl-5">
          {result.steps.map((s) => {
            const meta = stepMeta(s.kind);
            const Icon = meta.icon;
            return (
              <li key={`step-${s.stepNo}`} className="relative text-xs">
                <span
                  className={cn(
                    "absolute -left-7 top-2 h-3 w-3 rounded-full ring-4 ring-[var(--ws-color-surface)]",
                    meta.dot,
                  )}
                />
                <div className={cn("rounded-lg border p-3 space-y-1.5", meta.badge)}>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{s.title}</span>
                    </span>
                    <span className="font-mono text-xs opacity-75">Step #{s.stepNo}</span>
                  </div>
                  <p className="m-0 leading-relaxed">{s.detail}</p>
                  {s.toolName && s.toolArgs && (
                    <pre className="m-0 overflow-x-auto rounded bg-[var(--ws-color-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--ws-color-text)]">
                      {`${s.toolName}(${JSON.stringify(s.toolArgs)})`}
                    </pre>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};
