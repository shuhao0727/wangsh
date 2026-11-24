import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Copy, Download, Loader2, Play, RotateCcw, Terminal, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { showMessage } from "@/lib/toast";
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
    try {
      await navigator.clipboard.writeText(assembledCode);
      showMessage.success("已复制完整拼装代码");
    } catch {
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
            className={"it-exam-code-blank-chip" + (filled ? " it-exam-code-blank-chip-filled" : "")}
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
        : "grid-cols-1 sm:grid-cols-3";

  return (
    <div className="space-y-3">
      {question.code_template && (
        <div className="it-exam-code-frame">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/70 px-3 py-1.5 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <Terminal className="h-3.5 w-3.5 text-teal-400" />
              {question.asset_filename || "program.py"}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs text-slate-300 hover:bg-slate-700/60 hover:text-white"
                onClick={() => void handleCopyAssembled()}
              >
                <Copy className="mr-1 h-3 w-3" />
                复制
              </Button>
              {question.has_asset && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs text-slate-300 hover:bg-slate-700/60 hover:text-white"
                  onClick={() => void itExamApi.downloadAsset(question.id, question.asset_filename || "program.py", attemptId)}
                >
                  <Download className="mr-1 h-3 w-3" />
                  原件
                </Button>
              )}
            </div>
          </div>
          <div className="max-h-72 overflow-auto py-1.5">
            {codeLines.map((line, idx) => (
              <div key={idx} className="it-exam-code-line">
                <span className="it-exam-code-gutter">{idx + 1}</span>
                <span className="whitespace-pre px-3">{renderHighlightedLine(line)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 紧凑无边框空位填写条 */}
      <div className={"grid gap-2.5 " + blankGridClass}>
        {blankLabels.map((label, idx) => {
          const blankNo = idx + 1;
          const bRes = blankResultByIndex.get(blankNo);
          return (
            <div
              key={label}
              className="it-exam-soft-block px-3 py-2 space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor={"py-blank-" + question.id + "-" + blankNo}
                  className="font-semibold text-primary"
                >
                  空位 {label}
                </label>
                {bRes && (
                  <span
                    className={
                      "inline-flex items-center gap-1 font-medium " +
                      (bRes.is_correct ? "text-[var(--ws-color-success)]" : "text-destructive")
                    }
                  >
                    {bRes.is_correct ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                    {bRes.earned_score}/{bRes.max_score}
                  </span>
                )}
              </div>
              <Input
                ref={(el) => {
                  inputRefs.current[blankNo] = el;
                }}
                id={"py-blank-" + question.id + "-" + blankNo}
                disabled={disabled}
                className="h-8 border-0 bg-surface font-mono text-sm text-text-base shadow-none focus-visible:ring-1 focus-visible:ring-primary"
                placeholder={"填入 " + label + " 代码..."}
                value={value[String(blankNo)] || ""}
                onChange={(e) => onChange({ ...value, [String(blankNo)]: e.target.value })}
              />
              {bRes && !bRes.is_correct && (
                <div className="text-xs text-text-secondary">
                  参考：<code className="it-exam-inline-code">{(bRes.expected_values || []).join(" / ") || "见解析"}</code>
                  {bRes.comment ? " · " + bRes.comment : ""}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 紧凑试运行条 */}
      <div className="it-exam-soft-block px-3 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-text-base">代码试运行</div>
          <div className="flex items-center gap-2">
            {runState !== "idle" && (
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={handleStopWorker}>
                <RotateCcw className="mr-1 h-3 w-3" />
                中止
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              className="h-7 px-3 text-xs"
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
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2.5">
            <label className="shrink-0 pt-1 text-xs text-text-secondary">
              模拟 <code className="it-exam-inline-code">input()</code>：
            </label>
            <Textarea
              rows={1}
              className="min-h-8 flex-1 border-0 bg-surface font-mono text-xs text-text-base shadow-none focus-visible:ring-1 focus-visible:ring-primary"
              placeholder="每行对应一次 input()，如输入多个数字请换行"
              value={stdinText}
              onChange={(e) => setStdinText(e.target.value)}
            />
          </div>
        )}

        {showConsole && (
          <div className="rounded-md bg-[var(--ws-color-code-bg)] p-2.5 font-mono text-xs text-slate-100 space-y-1">
            <div className="text-slate-400">运行输出：</div>
            {stdout ? (
              <pre className="whitespace-pre-wrap text-teal-200">{stdout}</pre>
            ) : !stderr && runState === "idle" ? (
              <div className="text-slate-400">（程序执行完毕，无标准输出）</div>
            ) : null}
            {stderr && <pre className="whitespace-pre-wrap text-rose-300">{stderr}</pre>}
          </div>
        )}
      </div>
    </div>
  );
};

export default PythonExamRunner;
