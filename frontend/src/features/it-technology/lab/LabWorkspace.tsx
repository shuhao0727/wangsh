import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  RotateCcw,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  BookOpen,
  Terminal,
  Sparkles,
  AlertTriangle,
  ArrowRight,
  Loader2,
  Lock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LazyMonacoPythonEditor } from "@/pages/Admin/ITTechnology/pythonLab/components/LazyMonacoPythonEditor";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { copyTextSafe } from "../classroom/clipboard";
import {
  LAB_HELPER_SOURCES,
  PyodideLabEngine,
  type EngineStatus,
} from "./PyodideLabEngine";
import { LabRendererView } from "./renderers";
import { KnnDataSourceBar } from "./KnnDataSourceBar";
import type {
  KnnInjectedDataset,
  LabMetric,
  LabRunResult,
  LabScenario,
  LabTone,
} from "./types";

interface LabWorkspaceProps {
  scenarios: LabScenario[];
  completedItems: Record<string, boolean>;
  onToggleCompleted: (itemKey: string) => void;
  onJumpToBook?: (chapterSlug: string) => void;
}

interface ScenarioRunPair {
  previous: LabRunResult | null;
  current: LabRunResult | null;
}

const HEADLINE_STYLES: Record<LabTone, string> = {
  success: "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]",
  warning: "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
  error: "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-text)]",
  info: "border-[var(--ws-color-info)] bg-[var(--ws-color-info-soft)] text-[var(--ws-color-text)]",
  neutral: "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
};

const ENGINE_STATUS_TEXT: Record<EngineStatus, string> = {
  idle: "离线 Python 待机",
  booting: "正在加载本地 Pyodide...",
  ready: "离线 Python 就绪",
  running: "正在真跑 Python...",
  error: "Python 环境需重试",
};

function computeDelta(prev: LabMetric | undefined, curr: LabMetric) {
  if (!prev) return null;
  if (typeof prev.value !== "number" || typeof curr.value !== "number") {
    if (prev.formatted !== curr.formatted) {
      return { prevFormatted: prev.formatted, deltaText: "已切换", tone: "neutral" as const };
    }
    return null;
  }
  if (!Number.isFinite(prev.value) || !Number.isFinite(curr.value)) return null;
  const diff = curr.value - prev.value;
  if (Math.abs(diff) < 0.005) return null;

  const isPercent = curr.formatted.includes("%");
  const absText = Math.abs(diff) >= 10 ? Math.abs(diff).toFixed(1) : Math.abs(diff).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  const sign = diff > 0 ? "+" : "-";
  const deltaText = `${sign}${absText}${isPercent ? "%" : ""}`;

  let tone: "good" | "bad" | "neutral" = "neutral";
  if (typeof curr.higherIsBetter === "boolean") {
    const improved = curr.higherIsBetter ? diff > 0 : diff < 0;
    tone = improved ? "good" : "bad";
  }

  return {
    prevFormatted: prev.formatted,
    deltaText,
    tone,
  };
}

export const LabWorkspace: React.FC<LabWorkspaceProps> = ({
  scenarios,
  completedItems,
  onToggleCompleted,
  onJumpToBook,
}) => {
  const firstAvailable = useMemo(
    () => scenarios.find((s) => s.available) ?? scenarios[0],
    [scenarios],
  );
  const [activeId, setActiveId] = useState<string>(firstAvailable?.id ?? "");
  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === activeId) ?? firstAvailable,
    [scenarios, activeId, firstAvailable],
  );

  // 按情景保存用户正在编辑的代码、当前预设 ID 和「上次 vs 本次」运行记录
  const [codeByScenario, setCodeByScenario] = useState<Record<string, string>>({});
  const [presetByScenario, setPresetByScenario] = useState<Record<string, string>>({});
  const [runsByScenario, setRunsByScenario] = useState<Record<string, ScenarioRunPair>>({});
  const [knnDataset, setKnnDataset] = useState<KnnInjectedDataset | null>(null);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>("idle");
  const [showHelperSource, setShowHelperSource] = useState(false);

  const engineRef = useRef<PyodideLabEngine | null>(null);
  const autoRanRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const engine = new PyodideLabEngine({ onStatusChange: setEngineStatus });
    engineRef.current = engine;
    return () => {
      engine.terminate();
      engineRef.current = null;
    };
  }, []);

  const currentCode = activeScenario
    ? (codeByScenario[activeScenario.id] ?? activeScenario.defaultCode)
    : "";
  const activePresetId = activeScenario
    ? (presetByScenario[activeScenario.id] ?? activeScenario.presets[0]?.id ?? "")
    : "";
  const runPair = activeScenario
    ? (runsByScenario[activeScenario.id] ?? { previous: null, current: null })
    : { previous: null, current: null };

  const executeCode = useCallback(
    async (
      scenario: LabScenario,
      codeToRun: string,
      overrideKnn?: KnnInjectedDataset | null,
    ) => {
      if (!scenario.available) return;
      const engine = engineRef.current;
      if (!engine) return;

      const effectiveKnn = overrideKnn !== undefined ? overrideKnn : knnDataset;
      const injectedData: Record<string, unknown> = {};
      if (scenario.extraToolbar === "knn-data-source" && effectiveKnn) {
        injectedData.knn = effectiveKnn;
      }

      const result = await engine.run(codeToRun, {
        helperName: scenario.helperLibName,
        injectedData,
      });

      setRunsByScenario((prev) => {
        const existing = prev[scenario.id];
        return {
          ...prev,
          [scenario.id]: {
            previous: existing?.current ?? null,
            current: result,
          },
        };
      });
    },
    [knnDataset],
  );

  // 首次打开某个可用情景时自动运行一次，实现“打开即看结果”
  useEffect(() => {
    if (!activeScenario || !activeScenario.available) return;
    if (autoRanRef.current.has(activeScenario.id)) return;
    if (typeof Worker === "undefined") return;
    autoRanRef.current.add(activeScenario.id);
    const initialCode = codeByScenario[activeScenario.id] ?? activeScenario.defaultCode;
    void executeCode(activeScenario, initialCode);
  }, [activeScenario, codeByScenario, executeCode]);

  const handleRunClick = useCallback(() => {
    if (!activeScenario || !activeScenario.available) return;
    void executeCode(activeScenario, currentCode);
  }, [activeScenario, currentCode, executeCode]);

  const handleSelectPreset = useCallback(
    (presetId: string, presetCode: string) => {
      if (!activeScenario) return;
      setCodeByScenario((prev) => ({ ...prev, [activeScenario.id]: presetCode }));
      setPresetByScenario((prev) => ({ ...prev, [activeScenario.id]: presetId }));
      void executeCode(activeScenario, presetCode);
    },
    [activeScenario, executeCode],
  );

  const handleResetCode = useCallback(() => {
    if (!activeScenario) return;
    setCodeByScenario((prev) => ({ ...prev, [activeScenario.id]: activeScenario.defaultCode }));
    setPresetByScenario((prev) => ({
      ...prev,
      [activeScenario.id]: activeScenario.presets[0]?.id ?? "",
    }));
    showMessage.info("已重置为本情景初始代码");
  }, [activeScenario]);

  const handleKnnDatasetChange = useCallback(
    (next: KnnInjectedDataset | null) => {
      setKnnDataset(next);
      if (activeScenario && activeScenario.extraToolbar === "knn-data-source") {
        void executeCode(activeScenario, currentCode, next);
      }
    },
    [activeScenario, currentCode, executeCode],
  );

  // 支持 Ctrl/Cmd + Enter 快捷运行
  const handleEditorContainerKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        handleRunClick();
      }
    },
    [handleRunClick],
  );

  const availableScenarios = useMemo(() => scenarios.filter((s) => s.available), [scenarios]);
  const completedLabCount = useMemo(
    () => availableScenarios.filter((s) => Boolean(completedItems[`lab:${s.id}`])).length,
    [availableScenarios, completedItems],
  );

  const nextAvailableScenario = useMemo(() => {
    if (!activeScenario) return null;
    const idx = availableScenarios.findIndex((s) => s.id === activeScenario.id);
    if (idx < 0 || idx >= availableScenarios.length - 1) return null;
    return availableScenarios[idx + 1];
  }, [activeScenario, availableScenarios]);

  if (!activeScenario) return null;

  const isRunning = engineStatus === "booting" || engineStatus === "running";
  const isCompleted = Boolean(completedItems[`lab:${activeScenario.id}`]);
  const helperSource = LAB_HELPER_SOURCES[activeScenario.helperLibName] ?? "";
  const currentResult = runPair.current;
  const previousMetricsMap = new Map(
    (runPair.previous?.payload?.metrics ?? []).map((m) => [m.key, m]),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      {/* 顶部情景切换条 */}
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
          {scenarios.map((s) => {
            const active = s.id === activeScenario.id;
            const done = Boolean(completedItems[`lab:${s.id}`]);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveId(s.id);
                  setShowHelperSource(false);
                }}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : s.available
                      ? "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      : "border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-text-secondary)]",
                )}
              >
                <span className="font-mono font-semibold tabular-nums">{s.index}</span>
                <span className="max-w-[140px] truncate">{s.algorithm}</span>
                {done && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ws-color-success)]" />}
                {!s.available && (
                  <span className="rounded bg-[var(--ws-color-surface)] px-1 text-xs opacity-80">
                    {s.plannedPhase || "规划中"}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <span className="hidden shrink-0 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] lg:inline-flex">
          已体验 {completedLabCount}/{availableScenarios.length} 个已上线情景
        </span>
      </div>

      {/* 主工作区：若情景未上线展示路线卡，已上线展示左右分屏实验台 */}
      {!activeScenario.available ? (
        <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
          <div className="w-full max-w-xl rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6">
            <div className="mb-3 flex items-center gap-2">
              <Lock className="h-4 w-4 text-[var(--ws-color-text-tertiary)]" />
              <Badge variant="outline" className="text-xs">
                情景 {activeScenario.index} · {activeScenario.plannedPhase || "后续上线"}
              </Badge>
              <Badge variant="secondary" className="text-xs">
                {activeScenario.difficulty}
              </Badge>
            </div>
            <h3 className="m-0 text-lg font-semibold text-[var(--ws-color-text)]">
              《{activeScenario.title}》
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
              {activeScenario.subtitle}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4">
              {firstAvailable && (
                <Button
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setActiveId(firstAvailable.id)}
                >
                  回到已上线情景
                </Button>
              )}
              {activeScenario.bookChapterSlug && onJumpToBook && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => onJumpToBook(activeScenario.bookChapterSlug!)}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>先阅读对应学习书章节</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
          {/* 左栏：任务引导 + 预设 + Python 代码编辑器 + 底层抽屉 + 终端 */}
          <section className="flex min-h-0 flex-col gap-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-5 lg:overflow-y-auto lg:border-b-0 lg:border-r">
            {/* 情景标题与简介 */}
            <div className="space-y-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="info" className="font-mono text-xs tabular-nums">
                    情景 {activeScenario.index}
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    {activeScenario.module} · {activeScenario.difficulty}
                  </Badge>
                </div>
                {activeScenario.bookChapterSlug && onJumpToBook && (
                  <button
                    type="button"
                    onClick={() => onJumpToBook(activeScenario.bookChapterSlug!)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ws-color-primary)] hover:underline"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>读配套教材</span>
                  </button>
                )}
              </div>

              <h2 className="m-0 text-base font-semibold text-[var(--ws-color-text)]">
                《{activeScenario.title}》
              </h2>
              <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                {activeScenario.prompt}
              </p>

              {activeScenario.tryIdeas.length > 0 && (
                <ul className="m-0 space-y-1 pl-4 text-xs text-[var(--ws-color-text-secondary)]">
                  {activeScenario.tryIdeas.map((tip) => (
                    <li key={tip} className="leading-relaxed">
                      {tip}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* 一键对比预设 */}
            {activeScenario.presets.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-text)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                  <span>一键对比预设（点击立即运行并对比上次指标）</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeScenario.presets.map((preset) => {
                    const selected = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id, preset.code)}
                        disabled={isRunning}
                        title={preset.description}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60",
                          selected
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]",
                        )}
                      >
                        <span>{preset.label}</span>
                        {preset.badge && (
                          <span className="rounded bg-[var(--ws-color-surface-2)] px-1 text-xs text-[var(--ws-color-text-tertiary)]">
                            {preset.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 情景专属工具条（如 KNN 真实班级问卷直连） */}
            {activeScenario.extraToolbar === "knn-data-source" && (
              <KnnDataSourceBar
                dataset={knnDataset}
                onChangeDataset={handleKnnDatasetChange}
              />
            )}

            {/* 代码编辑器顶部工具条 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="h-8 gap-1.5 px-3 text-xs font-medium"
                  onClick={handleRunClick}
                  disabled={isRunning}
                >
                  {isRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>{isRunning ? "运行中..." : "运行代码"}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 px-2.5 text-xs"
                  onClick={handleResetCode}
                  disabled={isRunning}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>重置</span>
                </Button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
                  {ENGINE_STATUS_TEXT[engineStatus]}
                </span>
                <button
                  type="button"
                  onClick={() => setShowHelperSource((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1 text-xs font-medium text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]"
                >
                  {showHelperSource ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <Code2 className="h-3.5 w-3.5" />
                  <span>查看底层 {activeScenario.helperLibName}</span>
                </button>
              </div>
            </div>

            {/* Monaco Python 代码编辑器 */}
            <div
              className="h-[300px] shrink-0 overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
              onKeyDown={handleEditorContainerKeyDown}
            >
              <LazyMonacoPythonEditor
                value={currentCode}
                onChange={(next) =>
                  setCodeByScenario((prev) => ({ ...prev, [activeScenario.id]: next }))
                }
                fontSize={13}
              />
            </div>

            {/* 底层实现折叠抽屉 */}
            {showHelperSource && (
              <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]">
                <div className="flex items-center justify-between border-b border-[var(--ws-color-border-secondary)] px-3 py-2 text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    内置纯 Python 模块源码：{activeScenario.helperLibName}.py
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={() => {
                      void copyTextSafe(helperSource).then((ok) => {
                        if (ok) showMessage.success("底层源码已复制");
                        else showMessage.warning("当前浏览器限制自动复制，请手动选中源码复制");
                      });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>复制源码</span>
                  </Button>
                </div>
                <pre className="m-0 max-h-60 overflow-auto p-3 font-mono text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                  {helperSource}
                </pre>
              </div>
            )}

            {/* 真实 Python stdout / stderr 终端 */}
            <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-code-bg)] text-[var(--ws-color-code-text)]">
              <div className="flex items-center justify-between border-b border-[var(--ws-color-border-strong)] px-3 py-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Terminal className="h-3.5 w-3.5" />
                  <span>Python 输出终端</span>
                </span>
                {currentResult && (
                  <span className="font-mono tabular-nums opacity-80">
                    {currentResult.ok ? "完成" : "出错"} · {currentResult.durationMs} ms
                  </span>
                )}
              </div>
              <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap p-3 font-mono text-xs leading-relaxed">
                {!currentResult
                  ? isRunning
                    ? "正在启动离线 Python 并运行代码..."
                    : "点击「运行代码」或按 Ctrl/Cmd + Enter 查看真实 Python 输出。"
                  : currentResult.error
                    ? currentResult.error
                    : currentResult.stdout || "（代码运行成功，无 print 输出）"}
              </pre>
            </div>
          </section>

          {/* 右栏：上次 vs 本次差值对比 + 渲染器画布 + 结论闭环 */}
          <section className="flex min-h-0 flex-col gap-3.5 p-4 lg:col-span-7 lg:overflow-y-auto">
            {currentResult?.error && (
              <div className="flex items-start gap-2.5 rounded-md border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] px-3.5 py-3 text-xs text-[var(--ws-color-error)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <div className="font-semibold">Python 代码执行遇到错误</div>
                  <div className="whitespace-pre-wrap font-mono text-[var(--ws-color-text)]">
                    {currentResult.error}
                  </div>
                </div>
              </div>
            )}

            {currentResult?.payload ? (
              <>
                {/* 结论横幅 */}
                {currentResult.payload.headline && (
                  <div
                    className={cn(
                      "rounded-md border px-3.5 py-3",
                      HEADLINE_STYLES[currentResult.payload.statusTone ?? "info"],
                    )}
                  >
                    <div className="text-sm font-semibold">{currentResult.payload.headline}</div>
                    {currentResult.payload.insight && (
                      <p className="m-0 mt-1 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {currentResult.payload.insight}
                      </p>
                    )}
                  </div>
                )}

                {/* 上次 vs 本次指标差值条 */}
                {currentResult.payload.metrics.length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {currentResult.payload.metrics.map((metric) => {
                      const delta = computeDelta(previousMetricsMap.get(metric.key), metric);
                      return (
                        <div
                          key={metric.key}
                          className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-2.5"
                        >
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                            {metric.label}
                          </div>
                          <div className="mt-1 font-mono text-base font-bold tabular-nums text-[var(--ws-color-text)]">
                            {metric.formatted}
                          </div>
                          {delta ? (
                            <div
                              className={cn(
                                "mt-1 font-mono text-xs font-medium tabular-nums",
                                delta.tone === "good" && "text-[var(--ws-color-success)]",
                                delta.tone === "bad" && "text-[var(--ws-color-error)]",
                                delta.tone === "neutral" && "text-[var(--ws-color-text-secondary)]",
                              )}
                            >
                              {delta.prevFormatted} → ({delta.deltaText})
                            </div>
                          ) : (
                            <div className="mt-1 text-xs text-[var(--ws-color-text-tertiary)]">
                              {runPair.previous ? "与上次持平" : "首次基线"}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 通用渲染器画布 */}
                <div className="flex flex-col gap-3">
                  {currentResult.payload.views.map((view, idx) => (
                    <LabRendererView key={`${view.kind}-${idx}`} view={view} />
                  ))}
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-8 text-center">
                {isRunning ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--ws-color-primary)]" />
                    <div className="mt-2.5 text-sm font-medium text-[var(--ws-color-text)]">
                      {ENGINE_STATUS_TEXT[engineStatus]}
                    </div>
                    <p className="m-0 mt-1 text-xs text-[var(--ws-color-text-tertiary)]">
                      首次加载本地离线 Python 仅需 1~2 秒，后续改代码毫秒级实时出图
                    </p>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-6 w-6 text-[var(--ws-color-primary)]" />
                    <div className="mt-2 text-sm font-medium text-[var(--ws-color-text)]">
                      点击左侧「运行代码」或任意预设，立即生成交互可视化
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 底部学习闭环条 */}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
              <Button
                type="button"
                size="sm"
                variant={isCompleted ? "outline" : "default"}
                className="h-8 gap-1.5 text-xs"
                onClick={() => onToggleCompleted(`lab:${activeScenario.id}`)}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{isCompleted ? "已标记完成本情景（点击取消）" : "我已跑通，标记本情景完成"}</span>
              </Button>

              {nextAvailableScenario && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => {
                    setActiveId(nextAvailableScenario.id);
                    setShowHelperSource(false);
                  }}
                >
                  <span>
                    下一情景：{nextAvailableScenario.index} · {nextAvailableScenario.algorithm}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
