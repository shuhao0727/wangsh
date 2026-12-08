import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Columns2,
  Cpu,
  FlaskConical,
  GitBranch,
  Info,
  Lightbulb,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  LazyMonacoPythonEditor,
  type MonacoEditorActions,
} from "@/components/python/LazyMonacoPythonEditor";
import {
  SCRATCH_EXAMPLE_ID,
  clearExampleDraft,
  loadExampleDraft,
  loadLastExampleId,
  loadPythonLabPrefs,
  saveExampleDraft,
  saveLastExampleId,
  savePythonLabPrefs,
} from "./curriculum/draftStorage";
import { PYTHON_LAB_EXAMPLES, resolvePythonExample } from "./curriculum/examples";
import { usePythonEngine } from "./engine/usePythonEngine";
import { computeBranchEvaluation } from "./flowchart/branchEval";
import { FlowchartSvg } from "./flowchart/FlowchartSvg";
import { AiTutorDrawer } from "./components/AiTutorDrawer";
import { ExampleDrawer } from "./components/ExampleDrawer";
import { SnippetBar } from "./components/SnippetBar";
import { SplitPane } from "./components/SplitPane";
import { TopToolbar } from "./components/TopToolbar";
import { PythonTerminalPanel } from "./terminal/PythonTerminalPanel";
import { MemoryVisualizer } from "./visualizer/MemoryVisualizer";
import { TraceTimelineBar } from "./visualizer/TraceTimelineBar";
import { buildInlineVariableAnnotations } from "./visualizer/inlineAnnotations";
import type {
  LayoutPreset,
  PythonLabExample,
  SelfCheckRunResult,
  VisualizerTab,
} from "./types";

export interface PythonLabWorkspaceProps {
  initialId?: string;
  onSelectId?: (nextId: string) => void;
  backHref?: string;
}

const PRESET_DEFAULT_H_RATIO: Record<LayoutPreset, number> = {
  teaching: 52,
  projector: 50,
  coding: 52,
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if ((target as HTMLElement).isContentEditable) return true;
  if (target.closest(".monaco-editor") || target.closest(".xterm")) return true;
  return false;
}

export const PythonLabWorkspace: React.FC<PythonLabWorkspaceProps> = ({
  initialId,
  onSelectId,
  backHref,
}) => {
  const initialPrefs = useMemo(() => loadPythonLabPrefs(), []);

  const initialContext = useMemo(() => {
    const requested = initialId || loadLastExampleId();
    if (requested === SCRATCH_EXAMPLE_ID) {
      const draft = loadExampleDraft(SCRATCH_EXAMPLE_ID);
      return {
        isScratch: true,
        example: resolvePythonExample(undefined),
        code: draft?.code ?? '# 自由 Python 实验脚本\nprint("Hello, Python!")\n',
        stdin: draft?.stdin ?? "",
      };
    }
    const resolved = resolvePythonExample(requested);
    const draft = loadExampleDraft(resolved.id);
    return {
      isScratch: false,
      example: resolved,
      code: draft?.code ?? resolved.code,
      stdin: draft?.stdin ?? resolved.presetStdin ?? "",
    };
  }, [initialId]);

  const [isScratch, setIsScratch] = useState(initialContext.isScratch);
  const [currentExample, setCurrentExample] = useState<PythonLabExample>(initialContext.example);
  const [code, setCode] = useState<string>(initialContext.code);
  const [presetStdin, setPresetStdin] = useState<string>(initialContext.stdin);

  const [fontSize, setFontSize] = useState<number>(initialPrefs.fontSize);
  const [layoutPreset, setLayoutPreset] = useState<LayoutPreset>(initialPrefs.layoutPreset);
  const [visualizerTab, setVisualizerTab] = useState<VisualizerTab>(initialPrefs.visualizerTab);
  const [hRatio, setHRatio] = useState<number>(PRESET_DEFAULT_H_RATIO[initialPrefs.layoutPreset]);
  const [editorTerminalRatio, setEditorTerminalRatio] = useState<number>(64);
  const [rightSplitRatio, setRightSplitRatio] = useState<number>(56);

  const [breakpoints, setBreakpoints] = useState<Array<{ line: number; enabled: boolean }>>([]);
  const [revealLine, setRevealLine] = useState<number | null>(null);
  const [cursorLine, setCursorLine] = useState<number | null>(1);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);
  const [selectedScopeId, setSelectedScopeId] = useState("<module>");
  const [exampleDrawerOpen, setExampleDrawerOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"plain" | "trace">("plain");
  const [hintExpanded, setHintExpanded] = useState(false);
  const [checkResult, setCheckResult] = useState<SelfCheckRunResult | null>(null);
  const [checkDetailOpen, setCheckDetailOpen] = useState(false);

  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
    return window.matchMedia("(min-width: 960px)").matches;
  });

  const editorActionsRef = useRef<MonacoEditorActions | null>(null);
  const checkSessionRef = useRef(0);

  const engine = usePythonEngine();
  const {
    phase,
    waitingInput,
    friendlyError,
    stdoutText,
    stderrText,
    traceResult,
    tracedCode,
    syntaxErrors,
    scopes,
    subscriptHints,
    flowTruncated,
    hasValidFlow,
    isChecking,
    runCode,
    traceCode,
    runSelfChecks,
    submitInput,
    stopExecution,
    analyzeCode,
    clearTrace,
    clearOutputs,
  } = engine;

  // 响应式监听桌面/窄屏切换
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 960px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // 持久化工作台偏好
  useEffect(() => {
    savePythonLabPrefs({ fontSize, layoutPreset, visualizerTab });
  }, [fontSize, layoutPreset, visualizerTab]);

  // 自动保存草稿
  const activeStorageId = isScratch ? SCRATCH_EXAMPLE_ID : currentExample.id;
  useEffect(() => {
    saveLastExampleId(activeStorageId);
    if (isScratch || code !== currentExample.code || presetStdin !== (currentExample.presetStdin ?? "")) {
      saveExampleDraft(activeStorageId, code, presetStdin);
    } else {
      clearExampleDraft(activeStorageId);
    }
  }, [activeStorageId, code, currentExample, isScratch, presetStdin]);

  // 同步 URL（处理旧别名重定向）
  useEffect(() => {
    if (!isScratch && initialId && initialId !== currentExample.id) {
      onSelectId?.(currentExample.id);
    }
  }, [currentExample.id, initialId, isScratch, onSelectId]);

  // 代码变化时防抖语法与 AST 流程图分析
  useEffect(() => {
    analyzeCode(code);
  }, [analyzeCode, code]);

  // 收到新的追踪结果时归位到第 1 步
  useEffect(() => {
    if (traceResult) {
      setStepIndex(0);
      setPlaying(false);
    }
  }, [traceResult]);

  // 校验流程图当前 scope 有效
  useEffect(() => {
    if (scopes.length === 0) return;
    if (!scopes.some((s) => s.id === selectedScopeId)) {
      const mainScope = scopes.find((s) => s.id === "<module>");
      if (mainScope && (mainScope.blocks.length > 0 || scopes.length === 1)) {
        setSelectedScopeId("<module>");
      } else {
        setSelectedScopeId(scopes[0].id);
      }
    }
  }, [scopes, selectedScopeId]);

  const steps = useMemo(() => traceResult?.steps ?? [], [traceResult]);
  const isTraceMode = viewMode === "trace" && steps.length > 0;
  const clampedStepIdx = isTraceMode ? Math.min(Math.max(0, stepIndex), steps.length - 1) : 0;
  const currentStep = isTraceMode ? steps[clampedStepIdx] : null;
  const prevStep = isTraceMode && clampedStepIdx > 0 ? steps[clampedStepIdx - 1] : null;
  const isTraceStale = Boolean(traceResult && tracedCode !== code);

  // 单步进入函数时自动跟随流程图作用域
  useEffect(() => {
    if (!isTraceMode || !currentStep) return;
    if (scopes.some((s) => s.id === currentStep.funcName)) {
      setSelectedScopeId(currentStep.funcName);
    }
  }, [currentStep, isTraceMode, scopes]);

  // 自动慢放定时器
  useEffect(() => {
    if (!playing || !isTraceMode) return;
    if (clampedStepIdx >= steps.length - 1) {
      setPlaying(false);
      return;
    }
    const intervalMs = Math.round(700 / speed);
    const t = window.setTimeout(() => {
      setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
    }, intervalMs);
    return () => window.clearTimeout(t);
  }, [clampedStepIdx, isTraceMode, playing, speed, steps.length]);

  const handleRun = useCallback(() => {
    setPlaying(false);
    setViewMode("plain");
    void runCode(code, presetStdin);
  }, [code, presetStdin, runCode]);

  const handleTrace = useCallback(() => {
    setPlaying(false);
    setViewMode("trace");
    if (layoutPreset === "coding") {
      setLayoutPreset("teaching");
      setHRatio(PRESET_DEFAULT_H_RATIO.teaching);
    }
    void traceCode(code, presetStdin);
  }, [code, layoutPreset, presetStdin, traceCode]);

  const handleToggleBreakpoint = useCallback((line: number) => {
    setBreakpoints((prev) => {
      const exists = prev.some((b) => b.line === line);
      if (exists) return prev.filter((b) => b.line !== line);
      return [...prev, { line, enabled: true }].sort((a, b) => a.line - b.line);
    });
  }, []);

  const handleNextBreakpoint = useCallback(() => {
    if (!isTraceMode || breakpoints.length === 0) return;
    setPlaying(false);
    const bpSet = new Set(breakpoints.filter((b) => b.enabled).map((b) => b.line));
    for (let i = clampedStepIdx + 1; i < steps.length; i++) {
      if (steps[i].event === "line" && bpSet.has(steps[i].line)) {
        setStepIndex(i);
        return;
      }
    }
    setStepIndex(steps.length - 1);
  }, [breakpoints, clampedStepIdx, isTraceMode, steps]);

  const handleCodeChange = useCallback((nextCode: string) => {
    checkSessionRef.current += 1;
    setCode(nextCode);
    setCheckResult(null);
  }, []);

  const handleSelectExample = useCallback(
    (example: PythonLabExample) => {
      checkSessionRef.current += 1;
      setPlaying(false);
      setViewMode("plain");
      clearTrace();
      clearOutputs();
      setBreakpoints([]);
      setRevealLine(1);
      setCursorLine(1);
      setHintExpanded(false);
      setCheckResult(null);
      setCheckDetailOpen(false);
      setIsScratch(false);
      setCurrentExample(example);
      const draft = loadExampleDraft(example.id);
      setCode(draft?.code ?? example.code);
      setPresetStdin(draft?.stdin ?? example.presetStdin ?? "");
      onSelectId?.(example.id);
    },
    [clearOutputs, clearTrace, onSelectId],
  );

  const handleNewScratch = useCallback(() => {
    checkSessionRef.current += 1;
    setPlaying(false);
    setViewMode("plain");
    clearTrace();
    clearOutputs();
    setBreakpoints([]);
    setCursorLine(1);
    setHintExpanded(false);
    setCheckResult(null);
    setCheckDetailOpen(false);
    setIsScratch(true);
    setCode('# 自由实验脚本\nprint("开始编写你的 Python 程序吧！")\n');
    setPresetStdin("");
    onSelectId?.(SCRATCH_EXAMPLE_ID);
  }, [clearOutputs, clearTrace, onSelectId]);

  const handleImportCode = useCallback(
    (importedCode: string) => {
      checkSessionRef.current += 1;
      setPlaying(false);
      setViewMode("plain");
      clearTrace();
      clearOutputs();
      setBreakpoints([]);
      setCursorLine(1);
      setHintExpanded(false);
      setCheckResult(null);
      setCheckDetailOpen(false);
      setIsScratch(true);
      setCode(importedCode);
    },
    [clearOutputs, clearTrace],
  );

  const handleResetExample = useCallback(() => {
    if (isScratch) return;
    checkSessionRef.current += 1;
    clearExampleDraft(currentExample.id);
    setCode(currentExample.code);
    setPresetStdin(currentExample.presetStdin ?? "");
    clearTrace();
    setCheckResult(null);
    setCheckDetailOpen(false);
    setHintExpanded(false);
    setViewMode("plain");
  }, [clearTrace, currentExample, isScratch]);

  const handleLayoutChange = useCallback((preset: LayoutPreset) => {
    setLayoutPreset(preset);
    setHRatio(PRESET_DEFAULT_H_RATIO[preset]);
  }, []);

  const handleJumpToLine = useCallback((line: number) => {
    setRevealLine(line);
    editorActionsRef.current?.focusLine(line);
  }, []);

  // 全局快捷键：Ctrl/⌘+Enter 运行，Shift+Enter 单步调试，Esc 停止/关闭抽屉
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        handleRun();
        return;
      }
      if (e.shiftKey && e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
        if (isEditableTarget(e.target) && !(e.target instanceof Element && e.target.closest(".monaco-editor"))) {
          return;
        }
        e.preventDefault();
        handleTrace();
        return;
      }
      if (e.key === "Escape") {
        if (phase === "running" || phase === "tracing" || phase === "waiting_input") {
          stopExecution();
        } else if (exampleDrawerOpen) {
          setExampleDrawerOpen(false);
        } else if (aiDrawerOpen) {
          setAiDrawerOpen(false);
        }
        return;
      }
      if (!isEditableTarget(e.target) && isTraceMode) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          setPlaying(false);
          setStepIndex((i) => Math.max(0, i - 1));
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          setPlaying(false);
          setStepIndex((i) => Math.min(steps.length - 1, i + 1));
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    aiDrawerOpen,
    exampleDrawerOpen,
    handleRun,
    handleTrace,
    isTraceMode,
    phase,
    steps.length,
    stopExecution,
  ]);

  const effectiveFontSize = layoutPreset === "projector" ? Math.max(fontSize, 18) : fontSize;
  const isModified = isScratch
    ? true
    : code !== currentExample.code || presetStdin !== (currentExample.presetStdin ?? "");

  const inlineAnnotations = useMemo(
    () => (isTraceMode && !isTraceStale ? buildInlineVariableAnnotations(currentStep, code) : []),
    [code, currentStep, isTraceMode, isTraceStale],
  );

  const visitedLines = useMemo(() => {
    const s = new Set<number>();
    if (!isTraceMode) return s;
    for (let i = 0; i <= clampedStepIdx; i++) {
      if (steps[i]?.line) s.add(steps[i].line);
    }
    return s;
  }, [clampedStepIdx, isTraceMode, steps]);

  const terminalStdout = isTraceMode && traceResult
    ? (traceResult.stdout || "").slice(0, currentStep?.stdoutOffset ?? 0)
    : stdoutText;

  const terminalStderr = isTraceMode && traceResult
    ? clampedStepIdx >= steps.length - 1 || currentStep?.event === "exception"
      ? traceResult.stderr || ""
      : ""
    : stderrText;

  const terminalFriendlyError =
    isTraceMode && !(clampedStepIdx >= steps.length - 1 || currentStep?.event === "exception")
      ? null
      : friendlyError;

  const selfCheckCases = useMemo(
    () => (!isScratch ? (currentExample.selfCheckCases ?? []) : []),
    [currentExample.selfCheckCases, isScratch],
  );
  const exampleHintText = !isScratch ? (currentExample.bugHint || currentExample.solutionHint) : undefined;
  const isBusy = phase === "running" || phase === "tracing" || phase === "waiting_input";

  const handleRunSelfChecks = useCallback(async () => {
    if (selfCheckCases.length === 0) return;
    const session = ++checkSessionRef.current;
    const res = await runSelfChecks(code, selfCheckCases);
    if (checkSessionRef.current !== session) return;
    setCheckResult(res);
    setCheckDetailOpen(true);
  }, [code, runSelfChecks, selfCheckCases]);

  const editorPane = (
    <section
      aria-label="Python 代码编辑区"
      className="flex h-full min-h-0 flex-col bg-[var(--ws-color-surface)]"
    >
      <SnippetBar
        syntaxErrors={syntaxErrors}
        onInsertSnippet={(snippet) => editorActionsRef.current?.insertSnippet(snippet)}
        onJumpToSyntaxError={handleJumpToLine}
      />

      {!isScratch && (layoutPreset !== "projector" || selfCheckCases.length > 0) && (
        <div className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-dawn-soft)] px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-text-secondary">
              <Info className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-primary)]" aria-hidden="true" />
              {currentExample.textbookUnit && (
                <span className="hidden shrink-0 rounded-sm bg-[var(--ws-color-surface)] px-1.5 py-0.5 text-text-secondary lg:inline-block">
                  {currentExample.textbookUnit}
                </span>
              )}
              {currentExample.kind === "debug" && (
                <span className="shrink-0 rounded-sm bg-[var(--ws-color-warning-soft)] px-1.5 py-0.5 font-medium text-[var(--ws-color-warning)]">
                  找错排错
                </span>
              )}
              {currentExample.kind === "challenge" && (
                <span className="shrink-0 rounded-sm bg-[var(--ws-color-success-soft)] px-1.5 py-0.5 font-medium text-[var(--ws-color-success)]">
                  填空自检
                </span>
              )}
              <span className="truncate">{currentExample.tip}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {exampleHintText && (
                <button
                  type="button"
                  aria-expanded={hintExpanded}
                  onClick={() => setHintExpanded((v) => !v)}
                  className={`inline-flex h-6 items-center gap-1 rounded-sm border px-2 text-xs font-medium transition-colors ${
                    hintExpanded
                      ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base"
                  }`}
                >
                  <Lightbulb className="h-3 w-3" aria-hidden="true" />
                  <span>思路提示</span>
                </button>
              )}

              {selfCheckCases.length > 0 && (
                <button
                  type="button"
                  disabled={isChecking || isBusy}
                  onClick={() => void handleRunSelfChecks()}
                  className="inline-flex h-6 items-center gap-1 rounded-sm border border-[var(--ws-color-primary)] bg-[var(--ws-color-surface)] px-2 text-xs font-semibold text-[var(--ws-color-primary)] transition-colors hover:bg-[var(--ws-color-primary-soft)] disabled:opacity-50"
                >
                  {isChecking ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <FlaskConical className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{isChecking ? "自测中..." : `自测验证 (${selfCheckCases.length})`}</span>
                </button>
              )}

              {checkResult && (
                <button
                  type="button"
                  aria-expanded={checkDetailOpen}
                  onClick={() => setCheckDetailOpen((v) => !v)}
                  className={`inline-flex h-6 items-center gap-1 rounded-sm px-2 text-xs font-semibold ${
                    checkResult.ok && checkResult.passedCount === checkResult.totalCount
                      ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                      : "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                  }`}
                >
                  {checkResult.ok && checkResult.passedCount === checkResult.totalCount ? (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {checkResult.passedCount}/{checkResult.totalCount} 通过
                  </span>
                </button>
              )}
            </div>
          </div>

          {hintExpanded && exampleHintText && (
            <div className="mt-1.5 rounded-sm border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] px-2.5 py-1.5 text-xs text-text-base">
              <span className="font-semibold text-[var(--ws-color-warning)]">教材提示：</span>
              {exampleHintText}
            </div>
          )}

          {checkDetailOpen && checkResult && (
            <div
              role="region"
              aria-label="自测用例详情"
              className="mt-1.5 max-h-36 space-y-1 overflow-y-auto rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] p-2"
            >
              {checkResult.compileError ? (
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--ws-color-error)]">
                  <span>语法错误导致无法自测：{checkResult.compileError}</span>
                  <button
                    type="button"
                    onClick={() => setAiDrawerOpen(true)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[var(--ws-color-primary)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-primary)]"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>请 AI 排查</span>
                  </button>
                </div>
              ) : (
                <>
                  {checkResult.results.map((item, idx) => (
                    <div
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-sm px-2 py-1 text-xs ${
                        item.passed
                          ? "bg-[var(--ws-color-success-soft)] text-text-base"
                          : "bg-[var(--ws-color-error-soft)] text-text-base"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 font-medium">
                        {item.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ws-color-success)]" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 text-[var(--ws-color-error)]" aria-hidden="true" />
                        )}
                        <span>
                          用例 {idx + 1} · {item.label}
                        </span>
                      </span>
                      {!item.passed && (
                        <span className="font-mono text-xs text-[var(--ws-color-error)]">
                          期望「{item.expectedStdout}」，实际「{item.error || item.actualStdout || "无输出"}」
                        </span>
                      )}
                    </div>
                  ))}
                  {checkResult.passedCount < checkResult.totalCount && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => setAiDrawerOpen(true)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[var(--ws-color-secondary)] bg-[var(--ws-color-violet-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-secondary)] hover:opacity-90"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>让 AI 助教结合失败用例引导排查</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex-1 min-h-0">
        <LazyMonacoPythonEditor
          value={code}
          onChange={handleCodeChange}
          activeLine={isTraceMode && !isTraceStale ? (currentStep?.line ?? null) : null}
          revealLine={revealLine}
          breakpoints={breakpoints}
          onToggleBreakpoint={handleToggleBreakpoint}
          onCursorLineChange={setCursorLine}
          syntaxErrors={syntaxErrors}
          inlineAnnotations={inlineAnnotations}
          fontSize={effectiveFontSize}
          editorActionsRef={editorActionsRef}
        />
      </div>
    </section>
  );

  const effectiveScopes = useMemo(() => {
    if (hasValidFlow && scopes.length > 0) return scopes;
    return [{ id: "<module>", label: "主程序", startLine: 1, blocks: [] }];
  }, [hasValidFlow, scopes]);

  const branchEval = useMemo(
    () =>
      isTraceMode && !isTraceStale
        ? computeBranchEvaluation(effectiveScopes, selectedScopeId, steps, clampedStepIdx)
        : null,
    [clampedStepIdx, effectiveScopes, isTraceStale, isTraceMode, selectedScopeId, steps],
  );

  const visualizerPane = (
    <section
      aria-label="执行可视化与流程图"
      className="flex h-full min-h-0 flex-col bg-[var(--ws-color-surface)]"
    >
      <TraceTimelineBar
        stepIndex={clampedStepIdx}
        totalSteps={steps.length}
        currentStep={currentStep}
        branchEval={branchEval}
        playing={playing}
        speed={speed}
        isStale={isTraceStale}
        truncated={Boolean(traceResult?.truncated)}
        truncateReason={traceResult?.truncateReason}
        hasBreakpoints={breakpoints.length > 0}
        onFirst={() => {
          setPlaying(false);
          setStepIndex(0);
        }}
        onPrev={() => {
          setPlaying(false);
          setStepIndex((i) => Math.max(0, i - 1));
        }}
        onTogglePlay={() => setPlaying((p) => !p)}
        onNext={() => {
          setPlaying(false);
          setStepIndex((i) => Math.min(steps.length - 1, i + 1));
        }}
        onNextBreakpoint={handleNextBreakpoint}
        onSeek={(idx) => {
          setPlaying(false);
          setStepIndex(idx);
        }}
        onSpeedChange={setSpeed}
        onRetrace={handleTrace}
      />

      {/* 可视化子页签 */}
      <div className="flex items-center justify-between border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-1">
        <div role="tablist" aria-label="可视化模式" className="flex items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={visualizerTab === "flowchart"}
            onClick={() => setVisualizerTab("flowchart")}
            className={`inline-flex h-7 items-center gap-1 rounded-sm px-2.5 text-xs font-medium transition-colors ${
              visualizerTab === "flowchart"
                ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                : "text-text-secondary hover:text-text-base"
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>自动流程图</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={visualizerTab === "memory"}
            onClick={() => setVisualizerTab("memory")}
            className={`inline-flex h-7 items-center gap-1 rounded-sm px-2.5 text-xs font-medium transition-colors ${
              visualizerTab === "memory"
                ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                : "text-text-secondary hover:text-text-base"
            }`}
          >
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            <span>内存与变量</span>
            {isTraceMode && visualizerTab !== "memory" && (
              <span
                aria-hidden="true"
                className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--ws-color-primary)]"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={visualizerTab === "split"}
            onClick={() => setVisualizerTab("split")}
            className={`inline-flex h-7 items-center gap-1 rounded-sm px-2.5 text-xs font-medium transition-colors ${
              visualizerTab === "split"
                ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                : "text-text-secondary hover:text-text-base"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>流程图 + 变量</span>
          </button>
        </div>

        <span className="hidden text-xs text-text-tertiary sm:inline">
          行号左侧点击可设断点
        </span>
      </div>

      {/* 可视化内容 */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {visualizerTab === "flowchart" && (
          <FlowchartSvg
            scopes={effectiveScopes}
            selectedScopeId={selectedScopeId}
            onSelectScope={setSelectedScopeId}
            activeLine={isTraceMode && !isTraceStale ? (currentStep?.line ?? null) : null}
            cursorLine={isTraceMode ? null : cursorLine}
            visitedLines={visitedLines}
            branchEval={branchEval}
            prevStep={prevStep}
            hasSyntaxError={syntaxErrors.length > 0}
            truncated={flowTruncated}
            onSelectLine={handleJumpToLine}
          />
        )}

        {visualizerTab === "memory" && (
          <MemoryVisualizer
            currentStep={currentStep}
            prevStep={prevStep}
            subscriptHints={subscriptHints}
            onSelectLine={handleJumpToLine}
          />
        )}

        {visualizerTab === "split" && (
          <SplitPane
            direction="vertical"
            ratio={rightSplitRatio}
            defaultRatio={56}
            minRatio={25}
            maxRatio={75}
            onRatioChange={setRightSplitRatio}
            ariaLabel="调整流程图与内存变量比例"
            first={
              <FlowchartSvg
                scopes={effectiveScopes}
                selectedScopeId={selectedScopeId}
                onSelectScope={setSelectedScopeId}
                activeLine={isTraceMode && !isTraceStale ? (currentStep?.line ?? null) : null}
                cursorLine={isTraceMode ? null : cursorLine}
                visitedLines={visitedLines}
                branchEval={branchEval}
                prevStep={prevStep}
                hasSyntaxError={syntaxErrors.length > 0}
                truncated={flowTruncated}
                onSelectLine={handleJumpToLine}
              />
            }
            second={
              <MemoryVisualizer
                currentStep={currentStep}
                prevStep={prevStep}
                subscriptHints={subscriptHints}
                onSelectLine={handleJumpToLine}
              />
            }
          />
        )}
      </div>
    </section>
  );

  const terminalPane = (
    <PythonTerminalPanel
      stdout={terminalStdout}
      stderr={terminalStderr}
      fontSize={Math.max(12, effectiveFontSize - 1)}
      waitingInput={waitingInput}
      presetStdin={presetStdin}
      friendlyError={terminalFriendlyError}
      isTraceMode={isTraceMode}
      onPresetStdinChange={setPresetStdin}
      onSubmitInput={submitInput}
      onClear={() => {
        clearOutputs();
        if (isTraceMode) setViewMode("plain");
      }}
      onJumpToLine={handleJumpToLine}
      onAskAiForError={() => setAiDrawerOpen(true)}
    />
  );

  const leftWorkPane = (
    <SplitPane
      direction="vertical"
      ratio={editorTerminalRatio}
      defaultRatio={64}
      minRatio={34}
      maxRatio={80}
      onRatioChange={setEditorTerminalRatio}
      ariaLabel="调整代码编辑区与终端输出比例"
      first={editorPane}
      second={terminalPane}
    />
  );

  return (
    <div
      data-testid="pythonlab-workspace"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)] text-text-base"
    >
      <TopToolbar
        backHref={backHref}
        currentExample={currentExample}
        isScratch={isScratch}
        isModified={isModified}
        phase={phase}
        fontSize={fontSize}
        layoutPreset={layoutPreset}
        aiDrawerOpen={aiDrawerOpen}
        onOpenExamples={() => setExampleDrawerOpen(true)}
        onResetExample={handleResetExample}
        onRun={handleRun}
        onTrace={handleTrace}
        onStop={stopExecution}
        onLayoutChange={handleLayoutChange}
        onFontSizeChange={setFontSize}
        onToggleAiDrawer={() => setAiDrawerOpen((o) => !o)}
      />

      <div className="flex-1 min-h-0 overflow-hidden">
        {isDesktop ? (
          layoutPreset === "coding" ? (
            leftWorkPane
          ) : (
            <SplitPane
              direction="horizontal"
              ratio={hRatio}
              defaultRatio={PRESET_DEFAULT_H_RATIO[layoutPreset]}
              minRatio={30}
              maxRatio={72}
              onRatioChange={setHRatio}
              ariaLabel="调整左侧代码终端与右侧流程图比例"
              first={leftWorkPane}
              second={visualizerPane}
            />
          )
        ) : (
          <div className="flex h-full flex-col divide-y divide-[var(--ws-color-border)] overflow-y-auto">
            <div className="min-h-72 shrink-0">{editorPane}</div>
            <div className="min-h-56 shrink-0">{terminalPane}</div>
            {layoutPreset !== "coding" && (
              <div className="min-h-80 shrink-0">{visualizerPane}</div>
            )}
          </div>
        )}
      </div>

      <ExampleDrawer
        open={exampleDrawerOpen}
        onOpenChange={setExampleDrawerOpen}
        currentExampleId={isScratch ? SCRATCH_EXAMPLE_ID : currentExample.id}
        currentCode={code}
        onSelectExample={handleSelectExample}
        onNewScratch={handleNewScratch}
        onImportCode={(imported) => handleImportCode(imported)}
      />

      <AiTutorDrawer
        open={aiDrawerOpen}
        onOpenChange={setAiDrawerOpen}
        code={code}
        friendlyError={friendlyError}
        stderrText={stderrText}
        stdoutText={terminalStdout}
        exampleKey={activeStorageId}
        exampleTitle={isScratch ? "自由空白脚本" : currentExample.title}
        exampleKind={isScratch ? "demo" : currentExample.kind}
        exampleTip={isScratch ? undefined : currentExample.tip}
        currentStep={currentStep}
        selfCheckResult={checkResult}
        onApplyCode={handleCodeChange}
      />

      {/* 供屏幕阅读器与键盘无障碍读取的隐藏案例总数 */}
      <span className="sr-only">内置 {PYTHON_LAB_EXAMPLES.length} 个高中信息科技案例</span>
    </div>
  );
};
