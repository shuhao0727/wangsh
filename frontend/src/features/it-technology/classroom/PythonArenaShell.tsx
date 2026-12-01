import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LazyMonacoPythonEditor } from "@/pages/Admin/ITTechnology/pythonLab/components/LazyMonacoPythonEditor";
import { PyodideLabEngine, type EngineStatus } from "../lab/PyodideLabEngine";

export interface PythonChallengeLevel {
  level: 1 | 2 | 3;
  title: string;
  goal: string;
  targetHint: string;
  blankCode: string;
  solutionCode: string;
  /** 根据当前用户代码构造完整可执行的 Python 评测脚本（通过需打印 __PASS_LEVEL__） */
  buildHarness: (userCode: string) => string;
}

export interface PythonSandboxTemplate {
  id: string;
  label: string;
  code: string;
}

interface PythonArenaShellProps {
  helperName: "ml_lab" | "dl_lab" | "agent_lab";
  levels: PythonChallengeLevel[];
  sandboxTemplates: PythonSandboxTemplate[];
  sandboxHeaderInfo: React.ReactNode;
  buildSandboxScript: (userCode: string) => string;
  runChallengeLabel: string;
  runSandboxLabel?: string;
  passedLevels: number[];
  onPassLevel: (level: number) => void;
  consoleRightMeta?: string;
}

type ArenaTab = 1 | 2 | 3 | "sandbox";

export const PythonArenaShell: React.FC<PythonArenaShellProps> = ({
  helperName,
  levels,
  sandboxTemplates,
  sandboxHeaderInfo,
  buildSandboxScript,
  runChallengeLabel,
  runSandboxLabel = "运行我的 Python 实验",
  passedLevels,
  onPassLevel,
  consoleRightMeta,
}) => {
  const [activeTab, setActiveTab] = useState<ArenaTab>(1);
  const [codeByTab, setCodeByTab] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const lv of levels) init[String(lv.level)] = lv.blankCode;
    init.sandbox = sandboxTemplates[0]?.code ?? "";
    return init;
  });
  const [status, setStatus] = useState<EngineStatus>("idle");
  const [stdout, setStdout] = useState<string>("");
  const [errorText, setErrorText] = useState<string>("");
  const [lastPassed, setLastPassed] = useState<boolean>(false);

  const engineRef = useRef<PyodideLabEngine | null>(null);

  useEffect(() => {
    return () => {
      engineRef.current?.terminate();
      engineRef.current = null;
    };
  }, []);

  const isSandbox = activeTab === "sandbox";
  const currentDef = !isSandbox
    ? levels.find((l) => l.level === activeTab) ?? levels[0]
    : null;
  const currentCode = codeByTab[String(activeTab)] ?? "";

  const handleRun = async () => {
    if (!isSandbox && currentCode.includes("___")) {
      setErrorText("代码里还有未填完的「___」空缺，请先补全，或点击「填入参考答案」体验真跑评测。");
      setStdout("");
      setLastPassed(false);
      return;
    }
    if (!engineRef.current) {
      engineRef.current = new PyodideLabEngine({ onStatusChange: setStatus });
    }
    setErrorText("");
    setStdout("");
    setLastPassed(false);

    const script = isSandbox
      ? buildSandboxScript(currentCode)
      : currentDef
        ? currentDef.buildHarness(currentCode)
        : currentCode;

    const res = await engineRef.current.run(script, { helperName });
    if (!res.ok) {
      setErrorText(res.error || res.stderr || "Python 运行报错，请检查语法。");
      return;
    }
    if (isSandbox) {
      setStdout(res.stdout.trim() || "（运行成功，无 print 输出）");
      setLastPassed(false);
    } else {
      const passed = res.stdout.includes("__PASS_LEVEL__");
      setStdout(res.stdout.replace(/__PASS_LEVEL__/g, "").trim());
      setLastPassed(passed);
      if (passed) {
        onPassLevel(activeTab);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {levels.map((lv) => {
          const active = activeTab === lv.level;
          const done = passedLevels.includes(lv.level);
          return (
            <button
              key={lv.level}
              type="button"
              onClick={() => {
                setActiveTab(lv.level);
                setStdout("");
                setErrorText("");
                setLastPassed(false);
              }}
              className={cn(
                "flex flex-col items-start rounded-xl border p-3 text-left transition-colors",
                active
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
              )}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  LEVEL {lv.level}
                </span>
                {done && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--ws-color-success)]">
                    <CheckCircle2 className="h-3 w-3" />
                    已通关
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs font-semibold text-[var(--ws-color-text)]">
                {lv.title}
              </div>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setActiveTab("sandbox");
            setStdout("");
            setErrorText("");
            setLastPassed(false);
          }}
          className={cn(
            "flex flex-col items-start rounded-xl border p-3 text-left transition-colors",
            isSandbox
              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
          )}
        >
          <div className="flex w-full items-center justify-between">
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
              <Sparkles className="h-3.5 w-3.5" />
              SANDBOX
            </span>
            <span className="rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs text-[var(--ws-color-text-secondary)]">
              自由编程
            </span>
          </div>
          <div className="mt-1 text-xs font-semibold text-[var(--ws-color-text)]">
            自由 Python 试验场（直连当前数据）
          </div>
        </button>
      </div>

      <div className="space-y-3.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
          <div className="space-y-1 text-xs">
            {isSandbox ? (
              <>
                <div className="font-semibold text-[var(--ws-color-text)]">{sandboxHeaderInfo}</div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[var(--ws-color-text-tertiary)]">快速模板：</span>
                  {sandboxTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        setCodeByTab((prev) => ({ ...prev, sandbox: tpl.code }))
                      }
                      className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="font-semibold text-[var(--ws-color-text)]">{currentDef?.goal}</div>
                <div className="text-[var(--ws-color-text-tertiary)]">
                  提示：{currentDef?.targetHint}
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isSandbox && currentDef && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setCodeByTab((prev) => ({
                      ...prev,
                      [String(activeTab)]: currentDef.blankCode,
                    }))
                  }
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>重置挖空</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setCodeByTab((prev) => ({
                      ...prev,
                      [String(activeTab)]: currentDef.solutionCode,
                    }))
                  }
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>填入参考答案</span>
                </Button>
              </>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => void handleRun()}
              disabled={status === "booting" || status === "running"}
              className="h-8 gap-1.5 px-4 text-xs font-semibold"
            >
              {status === "booting" || status === "running" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>
                {status === "booting"
                  ? "加载离线 Python..."
                  : status === "running"
                    ? "正在运行..."
                    : isSandbox
                      ? runSandboxLabel
                      : runChallengeLabel}
              </span>
            </Button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="h-[360px] overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] lg:col-span-7">
            <LazyMonacoPythonEditor
              value={currentCode}
              onChange={(next) =>
                setCodeByTab((prev) => ({ ...prev, [String(activeTab)]: next }))
              }
              fontSize={13}
            />
          </div>

          <div className="flex flex-col rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 lg:col-span-5">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[var(--ws-color-text)]">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                {isSandbox ? "自由试验场输出（离线 Pyodide）" : "真实评测控制台（离线 Pyodide）"}
              </span>
              {consoleRightMeta && !isSandbox && (
                <span className="font-mono font-normal tabular-nums text-[var(--ws-color-text-tertiary)]">
                  {consoleRightMeta}
                </span>
              )}
            </div>

            {errorText ? (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 font-mono text-xs leading-relaxed text-red-700 whitespace-pre-wrap">
                {errorText}
              </div>
            ) : stdout ? (
              <div className="flex flex-1 flex-col gap-3">
                <pre className="m-0 flex-1 overflow-auto rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3 font-mono text-xs leading-relaxed text-[var(--ws-color-text)] whitespace-pre-wrap">
                  {stdout}
                </pre>
                {lastPassed && !isSandbox && (
                  <div className="flex items-center gap-2 rounded-md border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--ws-color-text)]">
                    <Trophy className="h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />
                    <span>挑战 {activeTab} 通关！你的手写算法已成功接管评测！</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center text-center text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                {isSandbox
                  ? "直接改写或点选上方模板后点击运行，实时操作当前动态实验数据。"
                  : "补全代码后点击运行按钮，浏览器将通过离线 Pyodide 执行你写的 Python 代码并输出详细报告。"}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
