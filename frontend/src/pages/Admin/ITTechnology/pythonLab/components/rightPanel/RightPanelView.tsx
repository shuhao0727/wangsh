import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bug,
  Code,
  Terminal,
  Maximize2,
  FastForward,
  LogIn,
  LogOut,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ChevronRight,
  Eye,
  Plus,
  Minus,
  Zap,
  Loader2
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { validatePythonLite } from "@/pages/Admin/ITTechnology/pythonLab/flow/python_sync";
import { pythonlabApiPath } from "@/pages/Admin/ITTechnology/pythonLab/services/pythonlabApiBase";
import { pythonlabSyntaxApi, type PythonLabSyntaxError } from "@/pages/Admin/ITTechnology/pythonLab/services/pythonlabCodeApi";
import { LazyMonacoPythonEditor } from "../LazyMonacoPythonEditor";
import { PythonLabStatusBar } from "../PythonLabStatusBar";
import XtermTerminal from "../XtermTerminal";
import PyodideTerminal from "../PyodideTerminal";
import { FloatingPopup } from "../FloatingPopup";
import type { RightPanelTabKey } from "../rightPanelTabPolicy";
import { useCode } from "@/pages/Admin/ITTechnology/pythonLab/stores/CodeContext";
import { useFlow } from "@/pages/Admin/ITTechnology/pythonLab/stores/FlowContext";
import { useRunnerActions } from "@/pages/Admin/ITTechnology/pythonLab/stores/RunnerActionsContext";
import { useUI, VARIABLE_COLUMNS } from "@/pages/Admin/ITTechnology/pythonLab/stores/UIContext";
import { TerminalTabContent } from "./TerminalTabContent";
import { DebugTab } from "./DebugTab";
import { PipelineTab } from "./PipelineTab";
import { wsUrl } from "@/pages/Admin/ITTechnology/pythonLab/hooks/dapRunnerHelpers";
import { useWsAccessToken } from "@/pages/Admin/ITTechnology/pythonLab/hooks/useWsAccessToken";
import { getTerminalModeHint } from "./terminalHint";
import { shouldConnectBackendTerminal, shouldUseBackendTerminal as resolveShouldUseBackendTerminal } from "./terminalRenderer";
import { resolveDebugControlMatrix } from "@/pages/Admin/ITTechnology/pythonLab/adapters/debugCapabilityMap";
import { logger } from "@services/logger";

function PanelTooltip({
  title,
  children,
}: {
  title: React.ReactNode;
  children: React.ReactElement<{
    title?: string;
    "aria-label"?: string;
  }>;
}) {
  // Native titles avoid the Radix hover/pointer interaction that can block
  // real clicks on the debug controls across Chrome/Safari.
  const titleText =
    typeof title === "string" || typeof title === "number" ? String(title) : undefined;
  return React.cloneElement(children, {
    title: titleText ?? children.props.title,
    "aria-label": titleText ?? children.props["aria-label"],
  });
}

export const RightPanel = React.memo(function RightPanel() {
  const codeCtx = useCode();
  const flowCtx = useFlow();
  const ra = useRunnerActions();
  const ui = useUI();
  const revealLine = ui.revealLine;
  const variableColumns = VARIABLE_COLUMNS;
  const {
    runner,
    activeRunnerKind,
    debugCapabilities,
    runnerError,
    lastLaunchMode,
    terminalBridge,
    onRun,
    onDebug,
    onContinue,
    onPause,
    onStepOver,
    onStepInto,
    onStepOut,
    onReset,
    onToggleBreakpoint,
    onAddWatch,
    onRemoveWatch,
    beautifyResult,
    beautifyLoading,
    beautifyError,
    onRefreshBeautify,
    onClearPendingOutput,
    onTerminalConnection,
    autoOptimizeCode: _autoOptimizeCode,
    setAutoOptimizeCode: _setAutoOptimizeCode,
    onOptimizeCode,
  } = ra;
  const {
    code,
    setCode,
    codeMode: _codeMode,
    setCodeMode,
    generated,
    canSyncCodeFromFlow,
    syncCodeFromFlow,
    flowDiagnostics: _flowDiagnostics,
    flowExpandFunctions: _flowExpandFunctions,
    setFlowExpandFunctions: _setFlowExpandFunctions,
    rebuildFlowFromCode,
  } = codeCtx;
  const _flow = { nodes: flowCtx.nodes, edges: flowCtx.edges };

  const [editorOpen, setEditorOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<RightPanelTabKey>("terminal");
  const [rebuildError, setRebuildError] = useState<string | null>(null);

  const [editorFontSize, setEditorFontSize] = useState(13);
  const terminalUiRef = useRef<{ clear: () => void; ensureNewline: () => void; write: (d: string) => void } | null>(null);

  const [backendSyntax, setBackendSyntax] = useState<{ ok: boolean; errors?: PythonLabSyntaxError[] }>({ ok: true });

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!code.trim()) {
        setBackendSyntax({ ok: true });
        return;
      }
      try {
        const res = await pythonlabSyntaxApi.checkSyntax(code);
        setBackendSyntax({ ok: res.ok, errors: res.errors });
      } catch {
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [code]);

  const validation = useMemo(() => validatePythonLite(code), [code]);
  const isSyntaxOk = validation.ok && backendSyntax.ok;

  const firstError = rebuildError ?? runner.error ?? runnerError ?? null;
  const wsToken = useWsAccessToken();
  const terminalWsUrl = shouldConnectBackendTerminal({ sessionId: runner.sessionId, runnerStatus: runner.status }) && wsToken.status === "ready" && wsToken.token
    ? wsUrl(pythonlabApiPath(`/sessions/${runner.sessionId}/terminal?terminal_protocol=1`), wsToken.token)
    : undefined;
  const terminalSessionId = runner.sessionId;
  const handleTerminalReady = useCallback((ready: boolean) => {
    if (terminalSessionId) onTerminalConnection({ sessionId: terminalSessionId, ready });
  }, [onTerminalConnection, terminalSessionId]);
  const handleTerminalFatal = useCallback((reason: string) => {
    if (terminalSessionId) {
      onTerminalConnection({ sessionId: terminalSessionId, ready: false, fatalError: reason });
    }
  }, [onTerminalConnection, terminalSessionId]);
  const shouldUseBackendTerminal = resolveShouldUseBackendTerminal({ activeRunnerKind, sessionId: runner.sessionId });

  const controlMatrix = useMemo(() => resolveDebugControlMatrix(runner.status, debugCapabilities), [debugCapabilities, runner.status]);
  const visibleWarnings = useMemo(() => {
    if (!Array.isArray(runner.warnings)) return [];
    return runner.warnings.filter((w) => !w.startsWith("断点：已下发 "));
  }, [runner.warnings]);
  const terminalModeHint = useMemo(() => {
    return getTerminalModeHint({ sessionId: runner.sessionId, status: runner.status, lastLaunchMode });
  }, [lastLaunchMode, runner.sessionId, runner.status]);
  const softNoticeClass = {
    success: "mt-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-success-soft px-3 py-2",
    warning: "mt-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-warning-soft px-3 py-2",
    info: "mt-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-info-soft)] px-3 py-2",
    error: "mt-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-error-soft px-3 py-2",
  } as const;
  const handleDebugClick = async () => {
    setRebuildError(null);
    if (runner.sourceMismatch && rebuildFlowFromCode) {
      try {
        await rebuildFlowFromCode();
      } catch (e: any) {
        setRebuildError(e?.message || "流程图重建失败，请修复代码后重试");
        return;
      }
    }
    onDebug();
  };

  useEffect(() => {
    if (runner.status === "paused") {
      setActiveTab("debug");
      return;
    }
    if (runner.status === "starting" || runner.status === "error") {
      setActiveTab("terminal");
    }
  }, [runner.status]);
  useEffect(() => {
    if (firstError) setActiveTab("terminal");
  }, [firstError]);

  // Handle pending output from DAP (e.g. stdout/stderr captured by debugpy)
  useEffect(() => {
    const pending = runner.pendingOutput;
    if (pending && pending.length > 0) {
      const ui = terminalUiRef.current;
      if (ui && ui.write) {
        // Join multiple chunks to reduce calls
        ui.write(pending.join(""));
        // Clear them from state
        if (onClearPendingOutput) {
          onClearPendingOutput();
        }
      }
    }
  }, [runner.pendingOutput, onClearPendingOutput]);

  const recoveredBlankCodeRef = useRef(false);
  useEffect(() => {
    if (recoveredBlankCodeRef.current) return;
    if (code.trim()) {
      recoveredBlankCodeRef.current = true;
      return;
    }
    if (!canSyncCodeFromFlow || !generated.python.trim()) return;
    syncCodeFromFlow();
    recoveredBlankCodeRef.current = true;
  }, [canSyncCodeFromFlow, code, generated.python, syncCodeFromFlow]);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const readStoredEditorHeight = (): number | null => {
    try {
      const raw = localStorage.getItem("python_lab_editor_height");
      const value = raw ? Number(raw) : NaN;
      if (Number.isFinite(value) && value > 100) return value;
    } catch {}
    return null;
  };
  const clampEditorHeight = (hostH: number, desired: number) => {
    const minH = 160;
    const minBottomPanelH = 240; // 控制栏 + tabs + 终端最小高度
    const maxH = hostH > 0 ? Math.max(minH, hostH - minBottomPanelH) : 900;
    return Math.max(minH, Math.min(maxH, desired));
  };
  const [isEditorHeightLocked, setIsEditorHeightLocked] = useState(() => readStoredEditorHeight() !== null);
  const [editorHeight, setEditorHeight] = useState(() => {
    const storedHeight = readStoredEditorHeight();
    if (storedHeight !== null) return storedHeight;
    return 320;
  });
  useEffect(() => {
    if (!isEditorHeightLocked) return;
    try {
      localStorage.setItem("python_lab_editor_height", String(Math.round(editorHeight)));
    } catch {}
  }, [editorHeight, isEditorHeightLocked]);
  useEffect(() => {
    const host = panelRef.current;
    if (!host) return;
    let raf = 0;
    // 延迟一帧确保父容器已完成布局
    const run = () => {
      const hostH = host.getBoundingClientRect().height;
      if (hostH > 0) {
        setEditorHeight((h) => {
          const desired = isEditorHeightLocked ? h : hostH * 0.38;
          const clamped = clampEditorHeight(hostH, desired);
          return Math.abs(clamped - h) < 1 ? h : clamped;
        });
      }
    };
    // 多等一帧确保布局稳定
    raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(run);
    });
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => {
        window.cancelAnimationFrame(raf);
        raf = window.requestAnimationFrame(run);
      });
      ro.observe(host);
      return () => {
        window.cancelAnimationFrame(raf);
        ro.disconnect();
      };
    }
    window.addEventListener("resize", run);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", run);
    };
  }, [isEditorHeightLocked]);

  const resizeDragRef = useRef<{ sy: number; sh: number; pid: number } | null>(null);
  const resizeDragCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      resizeDragCleanupRef.current?.();
      resizeDragCleanupRef.current = null;
      resizeDragRef.current = null;
    };
  }, []);
  const handleVerticalResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const host = panelRef.current;
    if (!host) return;
    setIsEditorHeightLocked(true);
    resizeDragCleanupRef.current?.();
    resizeDragCleanupRef.current = null;
    resizeDragRef.current = { sy: e.clientY, sh: editorHeight, pid: e.pointerId };
    try {
      (e.currentTarget as any).setPointerCapture(e.pointerId);
    } catch {}

    const onMove = (ev: PointerEvent) => {
      const s = resizeDragRef.current;
      if (!s || ev.pointerId !== s.pid) return;
      const desired = s.sh + (ev.clientY - s.sy);
      const hostH = host.getBoundingClientRect().height;
      setEditorHeight(clampEditorHeight(hostH, desired));
    };
    const onUp = (ev: PointerEvent) => {
      const s = resizeDragRef.current;
      if (!s || ev.pointerId !== s.pid) return;
      resizeDragRef.current = null;
      resizeDragCleanupRef.current?.();
      resizeDragCleanupRef.current = null;
    };
    resizeDragCleanupRef.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
      <div ref={panelRef} className="flex h-full flex-col border-l border-[var(--ws-color-border-secondary)] bg-surface">
        <div
          className="flex min-h-40 flex-shrink flex-col overflow-hidden border-b border-[var(--ws-color-border-secondary)]"
          style={{
            height: editorHeight,
          }}
        >
          <div
            className="flex min-h-12 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-surface px-3"
          >
            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
              <Code className="h-4 w-4 shrink-0 text-primary" />
              <span className="shrink-0 text-sm font-medium text-text-base">Python</span>
              <Badge
                variant={isSyntaxOk ? "success" : "danger"}
                className="m-0 h-5 shrink-0 px-2 text-xs font-medium leading-none"
              >
                {isSyntaxOk ? "语法正确" : "语法错误"}
              </Badge>
              {runner.sourceMismatch && (
                <PanelTooltip title={runner.sourceMismatchMessage || "流程图与运行代码版本不一致"}>
                  <Badge variant="warning" className="m-0 h-5 shrink-0 px-2 text-xs font-medium leading-none">
                    映射失配
                  </Badge>
                </PanelTooltip>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <div className="flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="减小字号"
                  className="h-7 w-7 p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  disabled={editorFontSize <= 10}
                  onClick={() => setEditorFontSize((s) => Math.max(10, s - 1))}
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <PanelTooltip title={`字体大小: ${editorFontSize}px`}>
                  <span className="inline-block min-w-6 select-none text-center text-xs tabular-nums text-text-secondary">
                    {editorFontSize}
                  </span>
                </PanelTooltip>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="增大字号"
                  className="h-7 w-7 p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  disabled={editorFontSize >= 32}
                  onClick={() => setEditorFontSize((s) => Math.min(32, s + 1))}
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="mx-1 h-4 w-px bg-[var(--ws-color-border-secondary)]" />
              <PanelTooltip title="立即优化代码">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-primary"
                  onClick={onOptimizeCode}
                >
                  <Zap className="h-4 w-4" />
                </Button>
              </PanelTooltip>
              <PanelTooltip title="放大编辑器">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  onClick={() => setEditorOpen(true)}
                >
                  <Maximize2 className="h-4 w-4" />
                </Button>
              </PanelTooltip>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                aria-label="从流程图同步"
                title={canSyncCodeFromFlow ? "从流程图同步" : "流程图内容不完整，已保留编辑器源码"}
                disabled={!canSyncCodeFromFlow}
                onClick={syncCodeFromFlow}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            <LazyMonacoPythonEditor
              value={code}
              activeLine={runner.activeLine}
              revealLine={revealLine}
              breakpoints={runner.breakpoints}
              onToggleBreakpoint={onToggleBreakpoint}
              onChange={(next) => {
                setCodeMode("manual");
                setCode(next);
              }}
              syntaxErrors={backendSyntax.errors}
              fontSize={editorFontSize}
            />
          </div>
        </div>

        <div className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-surface px-3 py-1.5 shadow-none">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <PanelTooltip title="运行 (Run)">
                <Button
                  variant="ghost"
                  type="button"
                  className={
                    controlMatrix.run && (runner.status as string) !== "starting"
                      ? "h-8 w-8 rounded-sm bg-primary-soft p-0 text-primary hover:bg-[var(--ws-color-primary-light)] hover:text-primary"
                      : "h-8 w-8 rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)]"
                  }
                  disabled={(runner.status as string) === "starting" || (!controlMatrix.run && (runner.status as string) !== "starting" && runner.status !== "running" && runner.status !== "paused")}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    logger.debug("Run button clicked in RightPanelView");
                    onRun([]);
                  }}
                >
                  {(runner.status as string) === "starting"
                    ? <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    : <PlayCircle className="h-4 w-4" />}
                </Button>
              </PanelTooltip>
              <PanelTooltip
                title={
                  !controlMatrix.debug
                    ? "请等待当前执行完成"
                    : runner.breakpoints.filter((b) => b.enabled).length === 0
                      ? "请先在代码左侧行号处点击设置断点，再启动调试"
                      : "调试 (Debug)"
                }
              >
                <Button
                  variant="ghost"
                  className="h-8 w-8 rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)]"
                  onClick={handleDebugClick}
                  disabled={!controlMatrix.debug}
                >
                  <Bug className="h-4 w-4" style={{ color: !controlMatrix.debug ? undefined : runner.sourceMismatch ? "var(--ws-color-warning)" : runner.breakpoints.filter((b) => b.enabled).length === 0 ? "var(--ws-color-text-tertiary)" : "var(--ws-color-primary)" }} />
                </Button>
              </PanelTooltip>
              {runner.sourceMismatch && (
                <PanelTooltip title={runner.sourceMismatchMessage || "流程图与运行代码版本不一致，请重建流程图映射"}>
                  <Button
                    variant="ghost"
                    className="h-8 w-8 rounded-sm p-0 text-warning hover:bg-warning-soft"
                    onClick={async () => {
                      setRebuildError(null);
                      try {
                        await rebuildFlowFromCode?.();
                      } catch (e: any) {
                        setRebuildError(e?.message || "流程图重建失败，请修复代码后重试");
                      }
                    }}
                  >
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </PanelTooltip>
              )}
              <PanelTooltip title="暂停 (Pause)">
                <Button
                  variant="ghost"
                  className="h-8 w-8 rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)]"
                  onClick={onPause}
                  disabled={!controlMatrix.pause}
                >
                  <PauseCircle className="h-4 w-4" style={{ color: runner.status === "running" ? "var(--ws-color-warning)" : undefined }} />
                </Button>
              </PanelTooltip>
              <PanelTooltip title="继续 (Continue)">
                <Button
                  variant="ghost"
                  className="h-8 w-8 rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)]"
                  onClick={onContinue}
                  disabled={!controlMatrix.continue}
                >
                  <FastForward className="h-4 w-4" />
                </Button>
              </PanelTooltip>
              <div className="mx-1.5 h-4 w-px bg-[var(--ws-color-border-secondary)]" />
              <PanelTooltip title="单步跳过 (Step Over)">
                <Button
                  variant="ghost"
                  className="h-8 w-8 rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  onClick={onStepOver}
                  disabled={!controlMatrix.stepOver}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </PanelTooltip>
              <PanelTooltip title="单步进入 (Step Into)">
                <Button
                  variant="ghost"
                  className="h-8 w-8 rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  onClick={onStepInto}
                  disabled={!controlMatrix.stepInto}
                >
                  <LogIn className="h-4 w-4" />
                </Button>
              </PanelTooltip>
              <PanelTooltip title="单步跳出 (Step Out)">
                <Button
                  variant="ghost"
                  className="h-8 w-8 rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  onClick={onStepOut}
                  disabled={!controlMatrix.stepOut}
                >
                  <LogOut className="h-4 w-4" />
                </Button>
              </PanelTooltip>
              <div className="mx-1.5 h-4 w-px bg-[var(--ws-color-border-secondary)]" />
              <PanelTooltip title="重置/停止 (Reset)">
                <Button
                  variant="ghost"
                  className="h-8 w-8 rounded-sm border border-[color-mix(in_srgb,var(--ws-color-error)_22%,transparent)] bg-error-soft p-0 text-destructive shadow-none hover:bg-destructive hover:text-destructive-foreground"
                  onClick={onReset}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </PanelTooltip>
            </div>
          </div>
          {visibleWarnings.length > 0 && (
            <div className={softNoticeClass.info}>
              {visibleWarnings.slice(0, 3).map((w, i) => (
                <div key={i} className="text-xs text-text-secondary">
                  {w}
                </div>
              ))}
            </div>
          )}
          {firstError && (
            <div className={softNoticeClass.error}>
              <span className="text-xs text-destructive">{firstError}</span>
            </div>
          )}
        </div>

      <PythonLabStatusBar
        state={{
          status: runner.status,
          runnerKind: activeRunnerKind,
          lastLaunchMode,
          elapsed: runner.elapsedTime,
          error: firstError,
          sourceMismatch: runner.sourceMismatch,
        }}
      />
      <div
        onPointerDown={handleVerticalResize}
        role="separator"
        aria-orientation="horizontal"
        aria-label="调整编辑器与下方区域高度"
        className="group relative z-[3] flex h-px shrink-0 cursor-row-resize items-center justify-center bg-[var(--ws-color-border-secondary)] transition-colors hover:bg-[color-mix(in_srgb,var(--ws-color-primary)_60%,transparent)] active:bg-primary touch-none"
      >
        <div className="absolute -inset-y-1 inset-x-0 z-10 cursor-row-resize" />
      </div>

      <div
        className="flex min-h-0 flex-1 flex-col bg-surface"
        style={{ minHeight: "calc(var(--ws-space-unit) * 30)" }}
      >
        <Tabs
          value={activeTab}
          onValueChange={(k) => setActiveTab(k as RightPanelTabKey)}
          className="flex h-full flex-col"
        >
          <TabsList className="h-9 w-full justify-start gap-1 rounded-none border-b border-[var(--ws-color-border-secondary)] bg-surface px-2 py-0">
            <TabsTrigger value="terminal" className="h-full gap-1.5 rounded-none px-2.5 py-1 text-xs data-[state=active]:shadow-none">
              <Terminal className="h-3.5 w-3.5" />
              终端交互
            </TabsTrigger>
            <TabsTrigger value="debug" className="h-full gap-1.5 rounded-none px-2.5 py-1 text-xs data-[state=active]:shadow-none">
              <Bug className="h-3.5 w-3.5" />
              调试器
            </TabsTrigger>
            <TabsTrigger value="pipeline" className="h-full gap-1.5 rounded-none px-2.5 py-1 text-xs data-[state=active]:shadow-none">
              <Eye className="h-3.5 w-3.5" />
              参考
            </TabsTrigger>
          </TabsList>

          <div className="relative flex flex-1 min-h-0 flex-col">
          <TerminalTabContent active={activeTab === "terminal"} keepConnected={shouldUseBackendTerminal}>
            <div className="flex h-full flex-col bg-surface p-1">
              <div className="flex-1 min-h-0">
                {!shouldUseBackendTerminal && terminalBridge ? (
                  <PyodideTerminal ref={terminalUiRef as any} bridge={terminalBridge} fontSize={editorFontSize} showLineNumbers />
                ) : terminalWsUrl ? (
                  <XtermTerminal
                    ref={terminalUiRef as any}
                    wsUrl={terminalWsUrl}
                    onConnectionReady={handleTerminalReady}
                    onConnectionFatal={handleTerminalFatal}
                    fontSize={editorFontSize}
                    showLineNumbers
                  />
                ) : (
                  <div className="h-full flex items-center justify-center">
                    <span className="text-sm text-text-tertiary">
                      {!runner.sessionId
                        ? terminalModeHint
                        : wsToken.status === "loading" || wsToken.status === "idle"
                          ? "正在准备登录态..."
                          : wsToken.error || "登录已过期，请重新登录"}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </TerminalTabContent>
          <TabsContent value="debug" className="mt-0 flex-1 min-h-0 overflow-hidden">
            <DebugTab
              runner={runner}
              variableColumns={variableColumns}
              debugCapabilities={debugCapabilities}
              onAddWatch={onAddWatch}
              onRemoveWatch={onRemoveWatch}
              onExpand={() => setDebugOpen(true)}
            />
          </TabsContent>
          <TabsContent value="pipeline" className="mt-0 flex-1 min-h-0 overflow-hidden">
            <PipelineTab
              beautifyResult={beautifyResult}
              beautifyLoading={beautifyLoading}
              beautifyError={beautifyError}
              onRefreshBeautify={onRefreshBeautify}
            />
          </TabsContent>
          </div>
        </Tabs>
      </div>
      <FloatingPopup
        title="Python 编辑器"
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        initialSize={{
          w: typeof window !== "undefined" ? window.innerWidth * 0.3 : 600,
          h: typeof window !== "undefined" ? window.innerHeight * 0.3 : 400,
        }}
        resizable
        draggable
        scrollable={false}
      >
        <div className="h-full flex flex-col">
          <LazyMonacoPythonEditor
            value={code}
            activeLine={runner.activeLine}
            revealLine={revealLine}
            breakpoints={runner.breakpoints}
            onToggleBreakpoint={onToggleBreakpoint}
            onChange={(next) => {
              setCodeMode("manual");
              setCode(next);
            }}
            syntaxErrors={backendSyntax.errors}
            fontSize={editorFontSize}
          />
        </div>
      </FloatingPopup>
      <FloatingPopup
        title="调试器"
        open={debugOpen}
        onClose={() => setDebugOpen(false)}
        initialSize={{
          w: typeof window !== "undefined" ? window.innerWidth * 0.36 : 720,
          h: typeof window !== "undefined" ? window.innerHeight * 0.48 : 540,
        }}
        resizable
        draggable
        scrollable={false}
      >
        <div className="h-full overflow-hidden flex flex-col">
          <DebugTab
            runner={runner}
            variableColumns={variableColumns}
            debugCapabilities={debugCapabilities}
            onAddWatch={onAddWatch}
            onRemoveWatch={onRemoveWatch}
            showExpandButton={false}
          />
        </div>
      </FloatingPopup>
      </div>
  );
});
