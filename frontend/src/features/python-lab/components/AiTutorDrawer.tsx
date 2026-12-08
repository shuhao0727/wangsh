import React, { useMemo, useState } from "react";
import {
  Bug,
  Check,
  HelpCircle,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { pythonlabAiApi } from "@/services/pythonlab";
import type { FriendlyPythonError } from "@/lib/python/errorTranslator";

export interface AiTutorDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  code: string;
  friendlyError: FriendlyPythonError | null;
  stderrText: string;
  onApplyCode: (nextCode: string) => void;
}

type ChatTurn = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type OptimizeState = {
  logId: number;
  originalCode: string;
  optimizedCode: string;
  applied: boolean;
};

type DiffRow = {
  kind: "same" | "remove" | "add";
  text: string;
};

function computeSimpleLineDiff(original: string, optimized: string): DiffRow[] {
  const a = original.replace(/\r\n/g, "\n").split("\n");
  const b = optimized.replace(/\r\n/g, "\n").split("\n");
  const m = a.length;
  const n = b.length;

  // 若代码非常长则走紧凑对比，避免大矩阵开销
  if (m * n > 25_000) {
    return [
      ...a.map((text) => ({ kind: "remove" as const, text })),
      ...b.map((text) => ({ kind: "add" as const, text })),
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] =
        a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      rows.push({ kind: "same", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ kind: "remove", text: a[i] });
      i++;
    } else {
      rows.push({ kind: "add", text: b[j] });
      j++;
    }
  }
  while (i < m) rows.push({ kind: "remove", text: a[i++] });
  while (j < n) rows.push({ kind: "add", text: b[j++] });
  return rows;
}

function readApiErrorText(err: unknown): string {
  const anyErr = err as {
    response?: { status?: number; data?: { detail?: string; error?: string; message?: string } };
    message?: string;
  };
  if (anyErr?.response?.status === 401) {
    return "请先登录学生或教师账号后再使用 AI 助教。";
  }
  return (
    anyErr?.response?.data?.detail ||
    anyErr?.response?.data?.error ||
    anyErr?.response?.data?.message ||
    anyErr?.message ||
    "AI 服务暂不可用，请确认后台已配置智能体参数。"
  );
}

export const AiTutorDrawer: React.FC<AiTutorDrawerProps> = ({
  open,
  onOpenChange,
  code,
  friendlyError,
  stderrText,
  onApplyCode,
}) => {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [question, setQuestion] = useState("");
  const [busyMode, setBusyMode] = useState<"idle" | "chat" | "optimize" | "apply" | "rollback">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [optState, setOptState] = useState<OptimizeState | null>(null);

  const diffRows = useMemo(
    () => (optState ? computeSimpleLineDiff(optState.originalCode, optState.optimizedCode) : []),
    [optState],
  );

  const askAi = async (promptTitle: string, userMessage: string) => {
    if (busyMode !== "idle") return;
    setErrorMsg(null);
    setBusyMode("chat");
    const nextTurns: ChatTurn[] = [
      ...turns,
      { id: `${Date.now()}-u`, role: "user", content: promptTitle },
    ];
    setTurns(nextTurns);

    try {
      const payloadMessages = [
        {
          role: "system",
          content:
            "你是一位耐心的高中信息技术 Python 助教。请用简洁易懂的中文启发式解答，多引导思考逻辑和排查思路，避免直接长篇说教。",
        },
        ...turns.slice(-6).map((t) => ({ role: t.role, content: t.content })),
        { role: "user", content: userMessage },
      ];
      const res = await pythonlabAiApi.chatWithAI(payloadMessages, { silent: true });
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setTurns([
          ...nextTurns,
          {
            id: `${Date.now()}-a`,
            role: "assistant",
            content: res.message || "（AI 返回空响应）",
          },
        ]);
      }
    } catch (err) {
      setErrorMsg(readApiErrorText(err));
    } finally {
      setBusyMode("idle");
    }
  };

  const handleExplain = () => {
    void askAi(
      "解释当前代码的执行思路",
      `请用高中生能听懂的语言，分步骤解释下面这段 Python 代码的核心思路与关键变量作用：\n\`\`\`python\n${code}\n\`\`\``,
    );
  };

  const handleDiagnose = () => {
    const errSnippet = friendlyError
      ? `${friendlyError.rawType}: ${friendlyError.rawMessage}（第 ${friendlyError.line ?? "?"} 行）`
      : stderrText || "运行结果不符合预期";
    void askAi(
      "帮我排查报错与思路误区",
      `我在运行下面这段代码时遇到问题：\n报错信息：${errSnippet}\n请告诉我可能的原因和修改提示（先引导思考）：\n\`\`\`python\n${code}\n\`\`\``,
    );
  };

  const handleOptimize = async () => {
    if (busyMode !== "idle") return;
    setErrorMsg(null);
    setBusyMode("optimize");
    try {
      const res = await pythonlabAiApi.optimizeCode(code);
      setOptState({
        logId: res.log_id,
        originalCode: code,
        optimizedCode: res.optimized_code,
        applied: false,
      });
    } catch (err) {
      setErrorMsg(readApiErrorText(err));
    } finally {
      setBusyMode("idle");
    }
  };

  const handleApplyOptimization = async () => {
    if (!optState || busyMode !== "idle") return;
    setErrorMsg(null);
    setBusyMode("apply");
    try {
      await pythonlabAiApi.applyOptimization(optState.logId);
      onApplyCode(optState.optimizedCode);
      setOptState({ ...optState, applied: true });
    } catch (err) {
      setErrorMsg(readApiErrorText(err));
    } finally {
      setBusyMode("idle");
    }
  };

  const handleRollbackOptimization = async () => {
    if (!optState || busyMode !== "idle") return;
    setErrorMsg(null);
    setBusyMode("rollback");
    try {
      const res = await pythonlabAiApi.rollbackOptimization(optState.logId);
      const restored =
        typeof res.original_content === "string" ? res.original_content : optState.originalCode;
      onApplyCode(restored);
      setOptState({ ...optState, applied: false });
    } catch (err) {
      setErrorMsg(readApiErrorText(err));
    } finally {
      setBusyMode("idle");
    }
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setQuestion("");
    void askAi(
      q,
      `结合当前编辑器代码回答我的问题：${q}\n\`\`\`python\n${code}\n\`\`\``,
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full max-w-md flex-col gap-3 p-4 sm:max-w-lg">
        <SheetHeader className="text-left">
          <SheetTitle className="inline-flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[var(--ws-color-secondary)]" aria-hidden="true" />
            <span>AI 编程助教</span>
          </SheetTitle>
          <SheetDescription>
            提供代码思路解释、报错启发式排查与优化对比回滚（基于后台智能体配置）。
          </SheetDescription>
        </SheetHeader>

        {/* 三大快捷能力按钮 */}
        <div className="flex flex-wrap gap-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
          <button
            type="button"
            disabled={busyMode !== "idle"}
            onClick={handleExplain}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-xs font-medium text-text-base hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)] disabled:opacity-50"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>解释代码</span>
          </button>

          <button
            type="button"
            disabled={busyMode !== "idle"}
            onClick={handleDiagnose}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-xs font-medium text-text-base hover:border-[var(--ws-color-warning)] hover:text-[var(--ws-color-warning)] disabled:opacity-50"
          >
            <Bug className="h-3.5 w-3.5" aria-hidden="true" />
            <span>排查报错</span>
          </button>

          <button
            type="button"
            disabled={busyMode !== "idle"}
            onClick={() => void handleOptimize()}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--ws-color-secondary)] bg-[var(--ws-color-violet-soft)] px-2.5 text-xs font-medium text-[var(--ws-color-secondary)] hover:opacity-90 disabled:opacity-50"
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>优化 Diff 与回滚</span>
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-sm border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] px-3 py-2 text-xs text-[var(--ws-color-error)]">
            {errorMsg}
          </div>
        )}

        {/* 优化 Diff 预览与 Apply / Rollback 区 */}
        {optState && (
          <div className="rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-text-base">
                代码优化对比（记录 #{optState.logId}）
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={optState.applied || busyMode !== "idle"}
                  onClick={() => void handleApplyOptimization()}
                  className="inline-flex h-7 items-center gap-1 rounded-sm bg-[var(--ws-color-primary)] px-2.5 text-xs font-medium text-white hover:bg-[var(--ws-color-primary-hover)] disabled:opacity-50"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>{optState.applied ? "已应用" : "应用优化"}</span>
                </button>
                <button
                  type="button"
                  disabled={!optState.applied || busyMode !== "idle"}
                  onClick={() => void handleRollbackOptimization()}
                  className="inline-flex h-7 items-center gap-1 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-xs font-medium text-text-base hover:text-[var(--ws-color-warning)] disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>回滚原代码</span>
                </button>
              </div>
            </div>

            <pre className="max-h-48 overflow-auto rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2 font-mono text-xs leading-relaxed">
              {diffRows.map((row, idx) => (
                <div
                  key={idx}
                  className={
                    row.kind === "remove"
                      ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                      : row.kind === "add"
                        ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                        : "text-text-secondary"
                  }
                >
                  {row.kind === "remove" ? "- " : row.kind === "add" ? "+ " : "  "}
                  {row.text}
                </div>
              ))}
            </pre>
          </div>
        )}

        {/* 对话历史区 */}
        <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
          {turns.length === 0 && !optState && (
            <div className="rounded-md border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-4 text-center text-text-tertiary">
              点击上方快捷按钮，或在下方输入你想提问的问题，AI 助教会结合编辑器里的代码帮你梳理思路。
            </div>
          )}

          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-md px-3 py-2 whitespace-pre-wrap break-words ${
                turn.role === "user"
                  ? "ml-6 bg-[var(--ws-color-primary-soft)] text-text-base"
                  : "mr-4 border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-base"
              }`}
            >
              {turn.content}
            </div>
          ))}

          {busyMode !== "idle" && (
            <div className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>AI 助教正在思考...</span>
            </div>
          )}
        </div>

        {/* 自由提问表单 */}
        <form onSubmit={handleCustomSubmit} className="flex items-center gap-2 pt-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="例如：为什么循环条件写 n - 1？"
            aria-label="向 AI 助教提问"
            className="h-8 flex-1 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-xs text-text-base focus:border-[var(--ws-color-primary)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={busyMode !== "idle" || !question.trim()}
            aria-label="发送问题"
            className="inline-flex h-8 items-center gap-1 rounded-sm bg-[var(--ws-color-primary)] px-3 text-xs font-medium text-white hover:bg-[var(--ws-color-primary-hover)] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      </SheetContent>
    </Sheet>
  );
};
