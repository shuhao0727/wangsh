import React from "react";
import { Loader2, Play, Pause, Square, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { DebugSessionStatus } from "../core/debugStateMachine";

type StatusBarState = {
  status: DebugSessionStatus;
  runnerKind: "pyodide" | "dap";
  lastLaunchMode: "idle" | "run" | "debug";
  elapsed?: number;
  error?: string | null;
  sourceMismatch?: boolean;
};

const STATUS_CONFIG: Record<DebugSessionStatus, { icon: React.ReactNode; label: string; className: string }> = {
  idle: {
    icon: <CheckCircle2 className="h-3 w-3" />,
    label: "就绪",
    className: "border border-[var(--ws-color-border-secondary)] bg-surface text-text-secondary",
  },
  starting: {
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
    label: "启动中",
    className: "bg-primary-soft text-primary",
  },
  running: {
    icon: <Play className="h-3 w-3" />,
    label: "运行中",
    className: "bg-success-soft text-success",
  },
  paused: {
    icon: <Pause className="h-3 w-3" />,
    label: "已暂停",
    className: "bg-warning-soft text-warning",
  },
  stopped: {
    icon: <Square className="h-3 w-3" />,
    label: "已停止",
    className: "border border-[var(--ws-color-border-secondary)] bg-surface text-text-tertiary",
  },
  error: {
    icon: <AlertTriangle className="h-3 w-3" />,
    label: "出错",
    className: "bg-error-soft text-destructive",
  },
};

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const PythonLabStatusBar: React.FC<{
  state: StatusBarState;
}> = ({ state }) => {
  const { status, runnerKind, lastLaunchMode, elapsed, error } = state;
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.idle;

  const modeLabel = lastLaunchMode === "debug" ? "调试" : lastLaunchMode === "run" ? "运行" : "";
  const kindLabel = runnerKind === "dap" ? "DAP" : "Pyodide";

  return (
    <div
      className="flex items-center gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_70%,transparent)] px-3 py-1.5 text-xs text-text-secondary"
      role="status"
    >
      <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium leading-4 ${cfg.className}`}>
        {cfg.icon}
        {cfg.label}
      </span>
      {modeLabel && (
        <span className="shrink-0 text-text-tertiary tabular-nums">
          · {modeLabel} · {kindLabel}
        </span>
      )}
      {elapsed != null && status === "running" && (
        <span className="shrink-0 text-text-tertiary tabular-nums">{formatElapsed(elapsed)}</span>
      )}
      {error && (
        <span className="min-w-0 truncate text-destructive" title={error}>
          {error}
        </span>
      )}
    </div>
  );
};
