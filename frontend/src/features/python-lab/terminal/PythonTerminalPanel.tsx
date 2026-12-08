import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import "@xterm/xterm/css/xterm.css";
import {
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  Keyboard,
  Sparkles,
  Trash2,
} from "lucide-react";
import { readCssColor } from "@/lib/cssTokens";
import type { FriendlyPythonError } from "@/lib/python/errorTranslator";
import type { PendingInputRequest } from "../types";
import { splitPresetStdin } from "../engine/usePythonEngine";
import { TerminalSearchBar, useTerminalSearch } from "./TerminalSearchBar";

export interface PythonTerminalPanelProps {
  stdout: string;
  stderr: string;
  fontSize: number;
  waitingInput: PendingInputRequest | null;
  presetStdin: string;
  friendlyError: FriendlyPythonError | null;
  isTraceMode: boolean;
  onPresetStdinChange: (next: string) => void;
  onSubmitInput: (line: string) => void;
  onClear: () => void;
  onJumpToLine?: (line: number) => void;
  onAskAiForError?: () => void;
}

function toXtermText(raw: string): string {
  return raw.replace(/\r?\n/g, "\r\n");
}

export const PythonTerminalPanel: React.FC<PythonTerminalPanelProps> = ({
  stdout,
  stderr,
  fontSize,
  waitingInput,
  presetStdin,
  friendlyError,
  isTraceMode,
  onPresetStdinChange,
  onSubmitInput,
  onClear,
  onJumpToLine,
  onAskAiForError,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const searchAddonRef = useRef<SearchAddon | null>(null);
  const writtenRawRef = useRef("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [xtermReady, setXtermReady] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);
  const [interactiveVal, setInteractiveVal] = useState("");

  const waitingInputRef = useRef(waitingInput);
  const onSubmitInputRef = useRef(onSubmitInput);
  const interactiveValRef = useRef(interactiveVal);
  waitingInputRef.current = waitingInput;
  onSubmitInputRef.current = onSubmitInput;
  interactiveValRef.current = interactiveVal;

  const focusTerminal = useCallback(() => {
    if (waitingInputRef.current) {
      inputRef.current?.focus();
    } else {
      termRef.current?.focus();
    }
  }, []);

  const {
    searchOpen,
    searchQuery,
    openSearch,
    closeSearch,
    handleQueryChange,
    findNext,
    findPrevious,
    handleContainerKeyDownCapture,
  } = useTerminalSearch({ searchAddonRef, onFocusTerminal: focusTerminal });

  const combinedText = useMemo(() => {
    if (!stderr) return stdout;
    if (!stdout) return stderr;
    return stdout.endsWith("\n") ? `${stdout}${stderr}` : `${stdout}\n${stderr}`;
  }, [stdout, stderr]);

  const presetLineCount = useMemo(() => splitPresetStdin(presetStdin).length, [presetStdin]);

  // 初始化 Xterm 实例
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;

    try {
      const monoFont =
        (typeof document !== "undefined"
          ? getComputedStyle(document.documentElement).getPropertyValue("--ws-font-mono").trim()
          : "") || 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      const term = new XTerm({
        convertEol: false,
        disableStdin: false,
        cursorBlink: false,
        fontFamily: monoFont,
        fontSize,
        lineHeight: 1.4,
        theme: {
          background: readCssColor("--ws-color-surface"),
          foreground: readCssColor("--ws-color-text"),
          cursor: readCssColor("--ws-color-primary"),
          selectionBackground: readCssColor("--ws-color-primary-muted"),
        },
      });
      const fit = new FitAddon();
      const search = new SearchAddon();
      term.loadAddon(fit);
      term.loadAddon(search);
      term.open(host);
      try {
        fit.fit();
      } catch {
        // 容器初始宽度为 0 时忽略，交由 ResizeObserver 重排
      }

      const dataDisposable = term.onData((chunk) => {
        if (!waitingInputRef.current) return;
        for (const ch of chunk) {
          if (ch === "\r" || ch === "\n") {
            const val = interactiveValRef.current;
            setInteractiveVal("");
            onSubmitInputRef.current(val);
            return;
          }
          if (ch === "\u007f" || ch === "\b") {
            setInteractiveVal((prev) => prev.slice(0, -1));
          } else if (ch >= " ") {
            setInteractiveVal((prev) => prev + ch);
          }
        }
      });

      termRef.current = term;
      fitRef.current = fit;
      searchAddonRef.current = search;
      writtenRawRef.current = "";
      if (!disposed) setXtermReady(true);

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== "undefined") {
        ro = new ResizeObserver(() => {
          try {
            if (host.clientWidth > 0 && host.clientHeight > 0) {
              fit.fit();
            }
          } catch {
            // ignore fit error
          }
        });
        ro.observe(host);
      }

      return () => {
        disposed = true;
        setXtermReady(false);
        ro?.disconnect();
        dataDisposable.dispose();
        searchAddonRef.current = null;
        fitRef.current = null;
        termRef.current = null;
        try {
          term.dispose();
        } catch {
          // ignore dispose error
        }
      };
    } catch {
      setXtermReady(false);
      return () => {
        disposed = true;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 响应字号变化
  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    try {
      term.options.fontSize = fontSize;
      fitRef.current?.fit();
    } catch {
      // ignore
    }
  }, [fontSize]);

  // 增量同步或回退重绘输出内容
  useEffect(() => {
    const term = termRef.current;
    if (!term || !xtermReady) return;
    const prev = writtenRawRef.current;
    if (combinedText === prev) return;
    if (prev && combinedText.startsWith(prev)) {
      const delta = combinedText.slice(prev.length);
      if (delta) {
        term.write(toXtermText(delta));
      }
    } else {
      term.reset();
      if (combinedText) {
        term.write(toXtermText(combinedText));
      }
    }
    writtenRawRef.current = combinedText;
  }, [combinedText, xtermReady]);

  // 等待输入时自动聚焦交互输入框
  useEffect(() => {
    if (!waitingInput) {
      setInteractiveVal("");
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [waitingInput]);

  const handleInteractiveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!waitingInput) return;
    const val = interactiveVal;
    setInteractiveVal("");
    onSubmitInput(val);
  };

  return (
    <section
      aria-label="终端与输入输出"
      className="flex h-full min-h-0 flex-col bg-[var(--ws-color-surface)]"
      onKeyDownCapture={handleContainerKeyDownCapture}
    >
      {/* 终端顶栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-1.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-text-base">终端与输入输出</span>
          {isTraceMode && (
            <span className="rounded-sm bg-[var(--ws-color-primary-soft)] px-1.5 py-0.5 text-xs text-[var(--ws-color-primary)]">
              同步时间轴输出
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPresetOpen((v) => !v)}
            aria-expanded={presetOpen}
            className={`inline-flex h-7 items-center gap-1 rounded-sm border px-2 text-xs font-medium transition-colors ${
              presetLineCount > 0 || presetOpen
                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base"
            }`}
          >
            {presetOpen ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>预设输入{presetLineCount > 0 ? ` (${presetLineCount})` : ""}</span>
          </button>

          <button
            type="button"
            title="清空终端输出"
            aria-label="清空终端"
            onClick={onClear}
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-text-secondary hover:text-text-base"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>清空</span>
          </button>
        </div>
      </div>

      {/* 预设测试输入区（可选折叠） */}
      {presetOpen && (
        <div className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2">
          <div className="mb-1 flex items-center justify-between text-xs text-text-secondary">
            <span>每行对应一次 input() 调用（优先消费此处预设，用完后切换为实时交互输入）</span>
            {presetStdin && (
              <button
                type="button"
                onClick={() => onPresetStdinChange("")}
                className="text-xs text-[var(--ws-color-primary)] hover:underline"
              >
                清空预设
              </button>
            )}
          </div>
          <textarea
            aria-label="预设测试输入"
            rows={3}
            value={presetStdin}
            onChange={(e) => onPresetStdinChange(e.target.value)}
            placeholder={"每行一条输入数据，例如：\n1.75\n65"}
            className="w-full resize-y rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 py-1.5 font-mono text-xs text-text-base focus:border-[var(--ws-color-primary)] focus:outline-none"
          />
        </div>
      )}

      {/* 终端主体区 */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-[var(--ws-color-surface)] p-2">
        <TerminalSearchBar
          open={searchOpen}
          query={searchQuery}
          onOpen={openSearch}
          onClose={closeSearch}
          onQueryChange={handleQueryChange}
          onFindNext={findNext}
          onFindPrevious={findPrevious}
        />

        <div
          ref={hostRef}
          className={`h-full w-full ${xtermReady ? "block" : "hidden"}`}
          aria-label="Python 终端输出"
        />

        {!xtermReady && (
          <pre
            data-testid="terminal-fallback-pre"
            className="h-full w-full overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-text-base"
          >
            {combinedText || "准备就绪，点击「运行」或「单步调试」查看输出结果..."}
          </pre>
        )}
      </div>

      {/* 实时交互输入栏（当代码调用 input() 且预设输入耗尽时显示） */}
      {waitingInput && (
        <form
          onSubmit={handleInteractiveSubmit}
          className="flex flex-wrap items-center gap-2 border-t border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] px-3 py-2"
        >
          <span className="text-xs font-semibold text-[var(--ws-color-primary)]">
            等待输入：{waitingInput.prompt || "请输入数据后按回车"}
          </span>
          <input
            ref={inputRef}
            type="text"
            aria-label="程序交互输入"
            value={interactiveVal}
            onChange={(e) => setInteractiveVal(e.target.value)}
            placeholder="输入内容并按回车..."
            className="h-7 min-w-36 flex-1 rounded-sm border border-[var(--ws-color-primary)] bg-[var(--ws-color-surface)] px-2.5 font-mono text-xs text-text-base focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex h-7 items-center gap-1 rounded-sm bg-[var(--ws-color-primary)] px-2.5 text-xs font-medium text-white hover:bg-[var(--ws-color-primary-hover)]"
          >
            <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>提交</span>
          </button>
        </form>
      )}

      {/* 中文教学报错引导卡 */}
      {friendlyError && (
        <div
          role="alert"
          className="border-t border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] px-3 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--ws-color-error)]">
              {friendlyError.line ? `第 ${friendlyError.line} 行 · ` : ""}
              {friendlyError.title}
            </span>
            <div className="flex items-center gap-2">
              {friendlyError.line && onJumpToLine && (
                <button
                  type="button"
                  onClick={() => onJumpToLine(friendlyError.line!)}
                  className="rounded-sm border border-[var(--ws-color-error)] bg-[var(--ws-color-surface)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-error)] hover:bg-[var(--ws-color-error-soft)]"
                >
                  定位第 {friendlyError.line} 行
                </button>
              )}
              {onAskAiForError && (
                <button
                  type="button"
                  onClick={onAskAiForError}
                  className="inline-flex items-center gap-1 rounded-sm border border-[var(--ws-color-primary)] bg-[var(--ws-color-surface)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>问 AI 助教</span>
                </button>
              )}
            </div>
          </div>
          <p className="mt-1 text-text-base">{friendlyError.explanation}</p>
          <p className="mt-0.5 text-text-secondary">排查建议：{friendlyError.suggestion}</p>
        </div>
      )}
    </section>
  );
};
