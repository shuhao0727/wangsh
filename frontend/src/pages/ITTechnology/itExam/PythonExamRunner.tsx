import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Copy, Download, Loader2, Play, RotateCcw, Terminal, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import type { ExamQuestionPublic, QuestionGradeResult } from "@/services/it/exam";
import { itExamApi } from "@/services/it/exam";
import { assemblePythonCode, BLANK_MARKERS } from "./utils";

interface PythonExamRunnerProps {
  question: ExamQuestionPublic;
  attemptId?: number;
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  grade?: QuestionGradeResult;
  disabled?: boolean;
}

type RunState = "idle" | "booting" | "running";

const PYODIDE_BASE_URL = "/pyodide/";

function buildRunnableScript(code: string, stdinText: string): string {
  const lines = stdinText.length > 0 ? stdinText.split(/\r?\n/) : [];
  const escapedLines = JSON.stringify(lines);
  return [
    "import builtins as _bi",
    "_it_exam_inputs = iter(" + escapedLines + ")",
    "def _it_exam_input(prompt=''):",
    "    if prompt:",
    "        print(prompt, end='')",
    "    try:",
    "        val = next(_it_exam_inputs)",
    "        print(val)",
    "        return val",
    "    except StopIteration:",
    "        raise EOFError('测试输入行数不足，请在下方测试输入框补充对应测试数据')",
    "_bi.input = _it_exam_input",
    "",
    code,
  ].join("\n");
}

const PythonExamRunner: React.FC<PythonExamRunnerProps> = ({
  question,
  attemptId,
  value,
  onChange,
  grade,
  disabled = false,
}) => {
  const blankLabels = useMemo(
    () => (question.blank_labels.length > 0 ? question.blank_labels : ["①", "②", "③"]),
    [question.blank_labels],
  );
  const [stdinText, setStdinText] = useState("");
  const [runState, setRunState] = useState<RunState>("idle");
  const [stdout, setStdout] = useState("");
  const [stderr, setStderr] = useState("");
  const [showConsole, setShowConsole] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const readyRef = useRef(false);
  const pendingCodeRef = useRef<string | null>(null);
  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  useEffect(() => {
    setStdinText("");
    setStdout("");
    setStderr("");
    setShowConsole(false);
  }, [question.id]);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
        readyRef.current = false;
      }
    };
  }, []);

  const assembledCode = useMemo(
    () => assemblePythonCode(question.code_template || "", value, blankLabels),
    [question.code_template, value, blankLabels],
  );

  const filledCount = useMemo(
    () => blankLabels.filter((_, idx) => Boolean((value[String(idx + 1)] || "").trim())).length,
    [blankLabels, value],
  );

  const runInPyodide = useCallback(() => {
    const missing = blankLabels.filter((_, idx) => !(value[String(idx + 1)] || "").trim());
    if (missing.length > 0) {
      showMessage.warning("还有空位未填写（" + missing.join("、") + "），请补全后再试运行");
      return;
    }

    setShowConsole(true);
    setStdout("");
    setStderr("");
    const script = buildRunnableScript(assembledCode, stdinText);

    if (workerRef.current && readyRef.current) {
      setRunState("running");
      workerRef.current.postMessage({ type: "run", code: script });
      return;
    }

    setRunState("booting");
    pendingCodeRef.current = script;
    if (!workerRef.current) {
      const worker = new Worker(
        new URL("../../Admin/ITTechnology/pythonLab/workers/pyodideRunner.worker.ts", import.meta.url),
        { type: "module" },
      );
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<{ type?: string; ok?: boolean; data?: string; error?: string }>) => {
        const msg = event.data || {};
        if (msg.type === "ready") {
          if (msg.ok) {
            readyRef.current = true;
            const nextScript = pendingCodeRef.current;
            pendingCodeRef.current = null;
            if (nextScript) {
              setRunState("running");
              worker.postMessage({ type: "run", code: nextScript });
            } else {
              setRunState("idle");
            }
          } else {
            setRunState("idle");
            setStderr(msg.error || "Python 运行环境初始化失败");
          }
          return;
        }
        if (msg.type === "stdout" && typeof msg.data === "string") {
          setStdout((prev) => prev + msg.data);
          return;
        }
        if (msg.type === "stderr" && typeof msg.data === "string") {
          setStderr((prev) => prev + msg.data);
          return;
        }
        if (msg.type === "finished" || msg.type === "done") {
          setRunState("idle");
          if (!msg.ok && msg.error) {
            setStderr((prev) => (prev ? prev + "\n" + msg.error : String(msg.error)));
          }
        }
      };
      worker.onerror = (err) => {
        setRunState("idle");
        setStderr("运行引擎异常：" + (err.message || "无法加载 Pyodide"));
      };
      const resolvedBaseUrl = new URL(PYODIDE_BASE_URL, window.location.origin).toString();
      worker.postMessage({ type: "init", pyodideBaseUrl: resolvedBaseUrl, sharedBuffer: null });
    }
  }, [assembledCode, blankLabels, stdinText, value]);

  const handleStopWorker = () => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
      readyRef.current = false;
      pendingCodeRef.current = null;
    }
    setRunState("idle");
    setStderr((prev) => (prev ? prev + "\n已中止本次试运行。" : "已中止本次试运行。"));
  };

  const handleCopyAssembled = async () => {
    const ok = await copyTextSafe(assembledCode);
    if (ok) {
      showMessage.success("已复制完整拼装代码");
    } else {
      showMessage.error("复制失败，请手动选中复制");
    }
  };

  const blankResultByIndex = useMemo(() => {
    const map = new Map<number, NonNullable<QuestionGradeResult["blank_results"]>[number]>();
    for (const item of grade?.blank_results || []) {
      map.set(item.index, item);
    }
    return map;
  }, [grade]);

  const codeLines = useMemo(() => (question.code_template || "").split(/\r?\n/), [question.code_template]);

  const renderHighlightedLine = (line: string) => {
    const markerPattern = new RegExp("(" + BLANK_MARKERS.join("|") + ")", "g");
    const parts = line.split(markerPattern);
    return parts.map((part, idx) => {
      const mIdx = blankLabels.indexOf(part);
      if (mIdx >= 0) {
        const blankNo = mIdx + 1;
        const filled = (value[String(blankNo)] || "").trim();
        return (
          <button
            key={idx}
            type="button"
            disabled={disabled}
            onClick={() => inputRefs.current[blankNo]?.focus()}
            title={"点击定位到空位 " + part}
            className={
              "it-exam-code-blank-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-muted)] " +
              (filled ? "it-exam-code-blank-chip-filled" : "")
            }
          >
            {filled ? part + " " + filled : part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const blankGridClass =
    blankLabels.length === 1
      ? "grid-cols-1"
      : blankLabels.length === 2
        ? "grid-cols-1 sm:grid-cols-2"
        : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3";

  const gradeTone = !grade
    ? "neutral"
    : grade.earned_score >= grade.max_score && grade.max_score > 0
      ? "success"
      : grade.earned_score > 0
        ? "warning"
        : "error";

  return (
    <div className="space-y-5">
      {/* 程序代码展示框（深墨绿语义代码块） */}
      {question.code_template && (
        <div className="it-exam-code-frame">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--ws-color-code-text)_14%,transparent)] bg-[color-mix(in_srgb,var(--ws-color-code-text)_5%,var(--ws-color-code-bg))] px-4 py-2.5 text-xs text-[color-mix(in_srgb,var(--ws-color-code-text)_82%,transparent)]">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[var(--ws-color-code-text)]">
                <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-primary-muted)]" />
                <span className="truncate">{question.asset_filename || "program.py"}</span>
              </span>
              <span className="rounded-sm bg-[color-mix(in_srgb,var(--ws-color-code-text)_10%,transparent)] px-2 py-0.5 font-mono text-xs tabular-nums text-[var(--ws-color-primary-muted)]">
                已填 {filledCount} / {blankLabels.length} 空
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="inline-flex h-[var(--ws-control-height-sm)] items-center gap-1 rounded-sm px-2.5 text-xs text-[color-mix(in_srgb,var(--ws-color-code-text)_82%,transparent)] transition-colors hover:bg-[color-mix(in_srgb,var(--ws-color-code-text)_12%,transparent)] hover:text-[var(--ws-color-code-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-muted)]"
                onClick={() => void handleCopyAssembled()}
              >
                <Copy className="h-3.5 w-3.5" />
                复制代码
              </button>
              {question.has_asset && (
                <button
                  type="button"
                  className="inline-flex h-[var(--ws-control-height-sm)] items-center gap-1 rounded-sm px-2.5 text-xs text-[color-mix(in_srgb,var(--ws-color-code-text)_82%,transparent)] transition-colors hover:bg-[color-mix(in_srgb,var(--ws-color-code-text)_12%,transparent)] hover:text-[var(--ws-color-code-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-muted)]"
                  onClick={() => void itExamApi.downloadAsset(question.id, question.asset_filename || "program.py", attemptId)}
                >
                  <Download className="h-3.5 w-3.5" />
                  下载原件
                </button>
              )}
            </div>
          </div>
          <div className="max-h-80 overflow-auto py-2.5">
            {codeLines.map((line, idx) => (
              <div key={idx} className="it-exam-code-line">
                <span className="it-exam-code-gutter">{idx + 1}</span>
                <span className="whitespace-pre px-3.5">{renderHighlightedLine(line)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 空位填空作答区 */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium text-text-base">空位代码填写</h3>
            <span className="text-xs text-text-tertiary">点击上方代码中的空位标记可快速聚焦对应输入框</span>
          </div>
          {grade && blankResultByIndex.size > 0 ? (
            <span
              className={
                "inline-flex items-center rounded-sm border px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums " +
                (gradeTone === "success"
                  ? "border-[color-mix(in_srgb,var(--ws-color-success)_32%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                  : gradeTone === "warning"
                    ? "border-[color-mix(in_srgb,var(--ws-color-warning)_32%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                    : "border-[color-mix(in_srgb,var(--ws-color-error)_32%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive")
              }
            >
              得分 {grade.earned_score} / {grade.max_score} 分
            </span>
          ) : (
            <span className="font-mono text-xs tabular-nums text-text-tertiary">
              完成度 {filledCount} / {blankLabels.length}
            </span>
          )}
        </div>

        <div className={"grid gap-3.5 " + blankGridClass}>
          {blankLabels.map((label, idx) => {
            const blankNo = idx + 1;
            const bRes = blankResultByIndex.get(blankNo);
            const cardToneClass = bRes
              ? bRes.is_correct
                ? "border-[color-mix(in_srgb,var(--ws-color-success)_34%,transparent)] bg-[color-mix(in_srgb,var(--ws-color-success-soft)_42%,var(--ws-color-surface))]"
                : "border-[color-mix(in_srgb,var(--ws-color-error)_32%,transparent)] bg-[color-mix(in_srgb,var(--ws-color-error-soft)_36%,var(--ws-color-surface))]"
              : "border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_46%,var(--ws-color-surface))]";

            return (
              <div
                key={label}
                className={"rounded-md border p-4 space-y-2.5 transition-colors " + cardToneClass}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label
                    htmlFor={"py-blank-" + question.id + "-" + blankNo}
                    className="inline-flex items-center gap-1.5 font-medium text-primary"
                  >
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-[var(--ws-color-primary-soft)] px-1 font-mono text-xs tabular-nums text-primary">
                      {label}
                    </span>
                    <span className="text-text-base">第 {blankNo} 空</span>
                  </label>
                  {bRes && (
                    <span
                      className={
                        "inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-xs font-medium tabular-nums " +
                        (bRes.is_correct
                          ? "border-[color-mix(in_srgb,var(--ws-color-success)_30%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                          : "border-[color-mix(in_srgb,var(--ws-color-error)_30%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive")
                      }
                    >
                      {bRes.is_correct ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                      {bRes.earned_score} / {bRes.max_score} 分
                    </span>
                  )}
                </div>

                <Input
                  ref={(el) => {
                    inputRefs.current[blankNo] = el;
                  }}
                  id={"py-blank-" + question.id + "-" + blankNo}
                  disabled={disabled}
                  spellCheck={false}
                  autoComplete="off"
                  className="h-[var(--ws-control-height)] border border-[var(--ws-color-border)] bg-surface font-mono text-sm text-text-base shadow-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-[var(--ws-color-focus-ring)]"
                  placeholder={"填入 " + label + " 处 Python 代码..."}
                  value={value[String(blankNo)] || ""}
                  onChange={(e) => onChange({ ...value, [String(blankNo)]: e.target.value })}
                />

                {bRes && (!bRes.is_correct || bRes.comment) && (
                  <div className="border-t border-[var(--ws-color-border-secondary)] pt-2 text-xs leading-relaxed text-text-secondary">
                    {!bRes.is_correct && (
                      <div>
                        <span className="text-text-tertiary">参考答案：</span>
                        <code className="it-exam-inline-code">
                          {(bRes.expected_values || []).join(" / ") || "见解析"}
                        </code>
                      </div>
                    )}
                    {bRes.comment && <div className={!bRes.is_correct ? "mt-1" : ""}>{bRes.comment}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 本地沙箱试运行区 */}
      <section className="it-exam-soft-block p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-medium text-text-base">代码试运行</div>
            <div className="text-xs text-text-tertiary">
              自动拼装已填代码并在浏览器沙箱中执行，验证运行结果
            </div>
          </div>
          <div className="flex items-center gap-2">
            {runState !== "idle" && (
              <Button
                size="sm"
                variant="outline"
                className="h-[var(--ws-control-height)] border-[var(--ws-color-border)] bg-surface px-3 text-xs shadow-none"
                onClick={handleStopWorker}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                中止运行
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              className="h-[var(--ws-control-height)] border border-[color-mix(in_srgb,var(--ws-color-primary)_26%,transparent)] bg-[var(--ws-color-primary-soft)] px-3.5 text-xs text-primary shadow-none hover:bg-[var(--ws-color-primary-light)]"
              disabled={runState !== "idle"}
              onClick={runInPyodide}
            >
              {runState !== "idle" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="mr-1.5 h-3.5 w-3.5" />
              )}
              {runState === "booting" ? "启动 Python..." : runState === "running" ? "运行中..." : "试运行代码"}
            </Button>
          </div>
        </div>

        {(question.code_template || "").includes("input(") && (
          <div className="flex flex-col gap-2 border-t border-[var(--ws-color-border-secondary)] pt-3 sm:flex-row sm:items-start sm:gap-3">
            <label
              htmlFor={"py-stdin-" + question.id}
              className="shrink-0 pt-1.5 text-xs font-medium text-text-secondary"
            >
              模拟 <code className="it-exam-inline-code">input()</code> 输入
            </label>
            <Textarea
              id={"py-stdin-" + question.id}
              rows={2}
              className="min-h-[var(--ws-control-height)] flex-1 border border-[var(--ws-color-border)] bg-surface font-mono text-xs leading-relaxed text-text-base shadow-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-[var(--ws-color-focus-ring)]"
              placeholder="每行对应一次 input() 调用，如需输入多组数据请按回车换行"
              value={stdinText}
              onChange={(e) => setStdinText(e.target.value)}
            />
          </div>
        )}

        {showConsole && (
          <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-code-bg)] text-[var(--ws-color-code-text)]">
            <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--ws-color-code-text)_14%,transparent)] bg-[color-mix(in_srgb,var(--ws-color-code-text)_5%,var(--ws-color-code-bg))] px-3.5 py-2 text-xs">
              <span className="font-mono text-[color-mix(in_srgb,var(--ws-color-code-text)_72%,transparent)]">
                运行输出
                {runState === "booting"
                  ? " · 正在加载 Python 引擎..."
                  : runState === "running"
                    ? " · 执行中..."
                    : stderr
                      ? " · 检测到异常"
                      : " · 执行完成"}
              </span>
              {runState === "idle" && (
                <button
                  type="button"
                  onClick={() => {
                    setStdout("");
                    setStderr("");
                    setShowConsole(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs text-[color-mix(in_srgb,var(--ws-color-code-text)_68%,transparent)] transition-colors hover:bg-[color-mix(in_srgb,var(--ws-color-code-text)_10%,transparent)] hover:text-[var(--ws-color-code-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-muted)]"
                >
                  <Trash2 className="h-3 w-3" />
                  收起
                </button>
              )}
            </div>
            <div className="max-h-56 overflow-auto px-3.5 py-3 font-mono text-xs leading-relaxed space-y-1.5">
              {stdout ? (
                <pre className="whitespace-pre-wrap text-[var(--ws-color-primary-muted)]">{stdout}</pre>
              ) : !stderr && runState === "idle" ? (
                <div className="text-[color-mix(in_srgb,var(--ws-color-code-text)_58%,transparent)]">
                  （程序执行完毕，无标准输出）
                </div>
              ) : null}
              {stderr && (
                <pre className="whitespace-pre-wrap text-[var(--ws-color-error-light)]">{stderr}</pre>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export default PythonExamRunner;
