import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { canFocusTerminal } from "./terminalVisibility";
import { logger } from "@services/logger";
import { getTerminalFatalCloseMessage, isTerminalReadyFrame } from "../core/terminalReadiness";
import type { Terminal } from "@xterm/xterm";
import type { FitAddon } from "@xterm/addon-fit";
import type { SearchAddon } from "@xterm/addon-search";
import "@xterm/xterm/css/xterm.css";
import { TerminalSearchBar, useTerminalSearch } from "./TerminalSearchBar";

const MAX_PENDING_STDIN_CHARS = 64 * 1024;

type TerminalInternal = Terminal & {
  element?: HTMLElement;
  buffer?: { active?: { cursorX?: number } };
  onRender?: (callback: () => void) => { dispose: () => void } | null;
};

export type XtermTerminalHandle = {
  clear: () => void;
  ensureNewline: () => void;
  write: (data: string) => void;
};

interface XtermTerminalProps {
  wsUrl?: string | null;
  className?: string;
  onClear?: () => void;
  fontSize?: number;
  showLineNumbers?: boolean;
  onConnectionReady?: (ready: boolean) => void;
  onConnectionFatal?: (reason: string, code: number) => void;
}

const XtermTerminal = React.forwardRef<XtermTerminalHandle, XtermTerminalProps>(function XtermTerminal(
  { wsUrl, className, onClear: _onClear, fontSize = 14, showLineNumbers, onConnectionReady, onConnectionFatal },
  ref
) {
  const showLineNumbersOn = showLineNumbers !== false;
  const [gutterText, setGutterText] = useState("");
  const [_gutterDigits, setGutterDigits] = useState(2);
  const gutterRafRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<TerminalInternal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const searchAddonRef = useRef<SearchAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const fitRafRef = useRef<number | null>(null);
  const fitDebounceRef = useRef<number | null>(null);
  const fitTimerRef = useRef<number | null>(null);
  const textTailRef = useRef("");
  const pendingInputRef = useRef("");
  const [canInit, setCanInit] = useState(false);
  const [terminalReadyEpoch, setTerminalReadyEpoch] = useState(0);
  const afterEnterRef = useRef(false);
  const termEpochRef = useRef(0);
  const terminalDisposedRef = useRef(true);
  const fontSizeRef = useRef(fontSize);
  const onConnectionFatalRef = useRef(onConnectionFatal);

  useEffect(() => {
    onConnectionFatalRef.current = onConnectionFatal;
  }, [onConnectionFatal]);

  const focusTerminal = useCallback(() => {
    terminalRef.current?.focus();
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

  const getTerminalTheme = useCallback(() => {
    try {
      const styles = getComputedStyle(document.documentElement);
      const bg = styles.getPropertyValue("--ws-color-bg").trim() || "#F0FDFA";
      const fg = styles.getPropertyValue("--ws-color-text").trim() || "#1E293B";
      return {
        background: bg,
        foreground: fg,
        cursor: fg,
        selectionBackground: "color-mix(in srgb, var(--ws-color-primary) 20%, transparent)",
      };
    } catch {
      return {
        background: "#F0FDFA",
        foreground: "#1E293B",
        cursor: "#1E293B",
        selectionBackground: "color-mix(in srgb, var(--ws-color-primary) 20%, transparent)",
      };
    }
  }, []);

  useEffect(() => {
    fontSizeRef.current = fontSize;
  }, [fontSize]);

  const trace = useCallback((phase: string, extra?: Record<string, unknown>) => {
    try {
      const enabled =
        Boolean((window as unknown as { __PYTHONLAB_TERMINAL_TRACE__?: boolean }).__PYTHONLAB_TERMINAL_TRACE__) ||
        window.localStorage?.getItem("pythonlab:terminal:trace") === "1";
      if (!enabled) return;
      logger.info("[pythonlab:terminal:xterm]", {
        phase,
        epoch: termEpochRef.current,
        disposed: terminalDisposedRef.current,
        ts: Date.now(),
        ...(extra || {}),
      });
    } catch {}
  }, []);

  const shouldHideLine = useCallback((line: string) => {
    const s = line.trim();
    if (!s) return false;
    if (/^debugpy exited rc=0 \(iter=\d+\)$/.test(s)) return true;
    if (/^\d+\.\d+s - Debugger warning: It seems that frozen modules are being used, which may$/.test(s)) return true;
    if (/^\d+\.\d+s - make the debugger miss breakpoints\. Please pass -Xfrozen_modules=off$/.test(s)) return true;
    if (/^\d+\.\d+s - to python to disable frozen modules\.$/.test(s)) return true;
    if (/^\d+\.\d+s - Note: Debugging will proceed\. Set PYDEVD_DISABLE_FILE_VALIDATION=1 to disable this validation\.$/.test(s)) return true;
    return false;
  }, []);

  const filterTerminalText = useCallback((chunk: string, options?: { flushTail?: boolean }) => {
    if (!chunk) return "";
    const combined = textTailRef.current + chunk;
    const parts = combined.split(/\r\n|\n|\r/);
    const tail = parts.pop() ?? "";
    textTailRef.current = "";
    const out: string[] = [];
    for (const line of parts) {
      if (!shouldHideLine(line)) out.push(line);
    }
    const complete = out.length ? `${out.join("\r\n")}\r\n` : "";
    if (!tail) return complete;
    if (!options?.flushTail && shouldHideLine(tail)) {
      textTailRef.current = tail;
      return complete;
    }
    return `${complete}${tail}`;
  }, [shouldHideLine]);

  const refreshGutter = useCallback(() => {
    if (!showLineNumbersOn) return;
    const term = terminalRef.current;
    if (!term) return;
    const active = term.buffer?.active;
    const viewportY = typeof active?.viewportY === "number" ? active.viewportY : 0;
    const rows = Math.max(9, term.rows || 0);
    const start = viewportY + 1;
    const end = start + rows - 1;
    const digits = Math.max(2, String(end).length);
    let text = "";
    for (let i = start; i <= end; i++) {
      text += String(i).padStart(digits, " ") + "\n";
    }
    setGutterDigits(digits);
    setGutterText(text);
  }, [showLineNumbersOn]);

  const scheduleRefreshGutter = useCallback(() => {
    if (!showLineNumbersOn) return;
    if (gutterRafRef.current != null) window.cancelAnimationFrame(gutterRafRef.current);
    gutterRafRef.current = window.requestAnimationFrame(() => {
      gutterRafRef.current = null;
      refreshGutter();
    });
  }, [refreshGutter, showLineNumbersOn]);

  const queueInput = useCallback((data: string) => {
    if (!data) return;
    pendingInputRef.current = `${pendingInputRef.current}${data}`;
    if (pendingInputRef.current.length > MAX_PENDING_STDIN_CHARS) {
      pendingInputRef.current = pendingInputRef.current.slice(-MAX_PENDING_STDIN_CHARS);
    }
    trace("stdin_buffered", { size: pendingInputRef.current.length });
  }, [trace]);

  const flushQueuedInput = useCallback((ws: WebSocket | null = wsRef.current) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const pending = pendingInputRef.current;
    if (!pending) return;
    pendingInputRef.current = "";
    ws.send(pending);
    trace("stdin_flushed", { size: pending.length });
  }, [trace]);

  const safeFit = useCallback((expectedEpoch: number) => {
    try {
      const container = containerRef.current;
      const fit = fitAddonRef.current;
      const termAny = terminalRef.current;
      if (!container || !fit || !termAny) return;
      if (terminalDisposedRef.current) return;
      if (expectedEpoch !== termEpochRef.current) return;
      if (container.clientWidth === 0 || container.clientHeight === 0) return;
      if (!container.isConnected) return;
      if (container.offsetParent === null) return;
      if (!container.ownerDocument?.contains(container)) return;
      const termElement = termAny?.element as HTMLElement | undefined;
      if (!termElement || !termElement.isConnected) return;
      fit.fit();
      trace("safe_fit_ok", { expectedEpoch });
    } catch {}
  }, [trace]);

  const requestFit = useCallback(() => {
    if (fitDebounceRef.current != null) {
      window.clearTimeout(fitDebounceRef.current);
      fitDebounceRef.current = null;
    }
    if (fitRafRef.current != null) window.cancelAnimationFrame(fitRafRef.current);
    const epoch = termEpochRef.current;
    fitDebounceRef.current = window.setTimeout(() => {
      fitDebounceRef.current = null;
      fitRafRef.current = window.requestAnimationFrame(() => {
        fitRafRef.current = null;
        trace("request_fit_fire", { epoch });
        safeFit(epoch);
        scheduleRefreshGutter();
      });
    }, 24);
  }, [safeFit, scheduleRefreshGutter, trace]);
  const writeClearScreen = useCallback((t: TerminalInternal) => {
    try {
      // Keep clear sequence minimal; ESC[3J may trigger xterm viewport clear race.
      t.write("\x1b[2J\x1b[H");
    } catch {}
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      clear: () => {
        const t = terminalRef.current;
        if (!t) return;
        if (terminalDisposedRef.current) return;
        if (!t.element || !t.element.isConnected) return;
        trace("imperative_clear");
        writeClearScreen(t);
        scheduleRefreshGutter();
      },
      ensureNewline: () => {
        const t = terminalRef.current;
        if (!t) return;
        if (terminalDisposedRef.current) return;
        if (!t.element || !t.element.isConnected) return;
        const cx = t.buffer?.active?.cursorX;
        if (typeof cx === "number" && cx === 0) return;
        trace("imperative_newline");
        try {
          t.write("\r\n");
        } catch {}
        scheduleRefreshGutter();
      },
      write: (data: string) => {
        const t = terminalRef.current;
        if (!t) return;
        if (terminalDisposedRef.current) return;
        if (!t.element || !t.element.isConnected) return;
        trace("imperative_write", { size: data?.length ?? 0 });
        try {
          t.write(data);
        } catch {}
        scheduleRefreshGutter();
      },
    }),
    [scheduleRefreshGutter, trace, writeClearScreen]
  );

  // 1. Setup ResizeObserver
  useEffect(() => {
    if (!containerRef.current) return;
    let disposed = false;
    const fitTerminal = () => {
        if (!terminalRef.current || !fitAddonRef.current || !containerRef.current) return;
        if (containerRef.current.clientWidth === 0 || containerRef.current.clientHeight === 0) return;
        requestFit();
    };
    const maybeInit = () => {
      if (!containerRef.current) return;
      if (containerRef.current.clientWidth === 0 || containerRef.current.clientHeight === 0) return;
      if (!disposed) setCanInit(true);
    };
    const runResize = () => {
      maybeInit();
      fitTerminal();
    };
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", runResize);
      runResize();
      return () => {
        disposed = true;
        window.removeEventListener("resize", runResize);
        if (fitDebounceRef.current != null) {
          window.clearTimeout(fitDebounceRef.current);
          fitDebounceRef.current = null;
        }
        if (fitRafRef.current != null) {
          window.cancelAnimationFrame(fitRafRef.current);
          fitRafRef.current = null;
        }
      };
    }
    const ro = new ResizeObserver(() => {
      if (fitRafRef.current != null) window.cancelAnimationFrame(fitRafRef.current);
      fitRafRef.current = window.requestAnimationFrame(() => {
        fitRafRef.current = null;
        runResize();
      });
    });
    ro.observe(containerRef.current);
    maybeInit();
    return () => {
      disposed = true;
      if (fitDebounceRef.current != null) {
        window.clearTimeout(fitDebounceRef.current);
        fitDebounceRef.current = null;
      }
      if (fitRafRef.current != null) {
        window.cancelAnimationFrame(fitRafRef.current);
        fitRafRef.current = null;
      }
      ro.disconnect();
    };
  }, [requestFit]);

  // 2. Initialize Terminal
  useEffect(() => {
    if (!canInit || !containerRef.current || terminalRef.current) return;
    let disposed = false;
    let cleanup: (() => void) | null = null;
    const raf = window.requestAnimationFrame(() => {
      if (disposed) return;
      const container = containerRef.current;
      if (!container || terminalRef.current) return;
      if (container.clientWidth === 0 || container.clientHeight === 0) return;
      if (!container.isConnected || container.offsetParent === null) return;
      if (!container.ownerDocument?.contains(container)) return;

      void Promise.all([
        import(/* webpackChunkName: "xterm" */ "@xterm/xterm"),
        import(/* webpackChunkName: "xterm" */ "@xterm/addon-fit"),
        import(/* webpackChunkName: "xterm" */ "@xterm/addon-search"),
      ]).then(([{ Terminal }, { FitAddon }, { SearchAddon }]) => {
        if (disposed) return;
        if (!containerRef.current || terminalRef.current) return;
        const container = containerRef.current;

        const term = new Terminal({
          cursorBlink: true,
          fontSize: fontSizeRef.current,
          lineHeight: 1.35,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans CJK SC, monospace",
          theme: {
            ...getTerminalTheme(),
          },
          convertEol: true,
          disableStdin: false,
          allowProposedApi: true,
        });

      const fitAddon = new FitAddon();
      const searchAddon = new SearchAddon();
      term.loadAddon(fitAddon);
      term.loadAddon(searchAddon);
      try {
        term.open(container);
      } catch {
        try { term.dispose(); } catch {}
        return;
      }

      term.onKey(() => {});
      const inputDisposable = term.onData((data) => {
        const normalized = data === "\b" ? "\u007F" : data;
        if (data.includes("\r")) afterEnterRef.current = true;
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(normalized);
        } else {
          queueInput(normalized);
        }
      });

      const scrollDisposable = term.onScroll(() => scheduleRefreshGutter());
      const renderDisposable = term.onRender ? term.onRender(() => scheduleRefreshGutter()) : null;

      terminalRef.current = term;
      fitAddonRef.current = fitAddon;
      searchAddonRef.current = searchAddon;
      termEpochRef.current += 1;
      terminalDisposedRef.current = false;
      setTerminalReadyEpoch(termEpochRef.current);
      trace("terminal_init");
      requestFit();

      cleanup = () => {
        terminalDisposedRef.current = true;
        termEpochRef.current += 1;
        terminalRef.current = null;
        fitAddonRef.current = null;
        searchAddonRef.current = null;
        setTerminalReadyEpoch(0);
        trace("terminal_cleanup_start");
        inputDisposable.dispose();
        scrollDisposable.dispose();
        try { renderDisposable?.dispose(); } catch {}
        if (fitRafRef.current != null) {
          window.cancelAnimationFrame(fitRafRef.current);
          fitRafRef.current = null;
        }
        try { term.dispose(); } catch {}
        textTailRef.current = "";
        trace("terminal_cleanup_done");
      };
    }).catch((error: unknown) => {
      trace("terminal_import_failed", { message: error instanceof Error ? error.message : String(error) });
    }); // close .then()
    }); // close requestAnimationFrame

    return () => {
      disposed = true;
      window.cancelAnimationFrame(raf);
      cleanup?.();
    };
  }, [canInit, getTerminalTheme, queueInput, requestFit, scheduleRefreshGutter, trace]);


  // 3. WS Connection
  useEffect(() => {
      if (!wsUrl || !canInit || !terminalRef.current) return;
      const term = terminalRef.current;
      let disposed = false;

      const clearTimers = () => {
          if (reconnectRef.current != null) {
              window.clearTimeout(reconnectRef.current);
              reconnectRef.current = null;
          }
      };

      const closeCurrent = () => {
          if (wsRef.current) {
              const state = wsRef.current.readyState;
              if (state === WebSocket.OPEN) {
                try { wsRef.current.close(1000, "reconnect"); } catch {}
              }
              wsRef.current = null;
          }
      };

      const connect = () => {
          if (disposed) return;
          onConnectionReady?.(false);
          trace("ws_connect");
          clearTimers();
          closeCurrent();
          const ws = new WebSocket(wsUrl);
          ws.binaryType = "arraybuffer";
          wsRef.current = ws;

          ws.onopen = () => {
              if (disposed || wsRef.current !== ws) return;
              reconnectAttemptsRef.current = 0;
              if (canFocusTerminal(containerRef.current)) term.focus();
              flushQueuedInput(ws);
              trace("ws_open");
          };

          ws.onmessage = (ev) => {
              if (disposed || wsRef.current !== ws || terminalDisposedRef.current) return;
              if (isTerminalReadyFrame(ev.data)) {
                  onConnectionReady?.(true);
                  return;
              }
              const termElement = term?.element;
              if (!termElement || !termElement.isConnected) return;
              const data = ev.data;
              if (typeof data === "string") {
                  if (data.length < 10 && !textTailRef.current) {
                      term.write(data);
                      scheduleRefreshGutter();
                      return;
                  }

                  const filtered = filterTerminalText(data, { flushTail: true });
                  if (!filtered) return;
                  if (afterEnterRef.current) {
                    afterEnterRef.current = false;
                    const first = filtered[0] || "";
                    const cx = term.buffer?.active?.cursorX;
                    if (typeof cx === "number" && cx > 0 && first !== "\r" && first !== "\n") {
                      try { term.write("\r\n"); } catch {}
                    }
                  }
                  term.write(filtered);
                  scheduleRefreshGutter();
              } else {
                  term.write(new Uint8Array(data));
                  scheduleRefreshGutter();
              }
          };

          ws.onclose = (ev) => {
              if (disposed || wsRef.current !== ws) return;
              onConnectionReady?.(false);
              clearTimers();
              trace("ws_close", { code: ev.code });
              if (disposed) return;
              const fatalMessage = getTerminalFatalCloseMessage(ev.code);
              if (fatalMessage) {
                onConnectionFatalRef.current?.(fatalMessage, ev.code);
                pendingInputRef.current = "";
                if (!terminalDisposedRef.current && term?.element?.isConnected) {
                  term.write(`\r\n${fatalMessage}\r\n`);
                  scheduleRefreshGutter();
                }
                return;
              }
              if (terminalDisposedRef.current) return;
              const termElement = term?.element;
              if (!termElement || !termElement.isConnected) return;
              if (ev.code !== 1000) {
                  const attempts = reconnectAttemptsRef.current + 1;
                  reconnectAttemptsRef.current = attempts;
                  const delay = Math.min(8000, 500 * Math.pow(2, Math.min(attempts - 1, 4)));
                  if (attempts <= 8) {
                      term.write(`\r\n终端连接已断开 (Code: ${ev.code})，${Math.round(delay / 1000)}s 后重连...\r\n`);
                      reconnectRef.current = window.setTimeout(() => connect(), delay);
                  } else {
                      term.write(`\r\n终端连接多次失败 (Code: ${ev.code})，请点击运行重试。\r\n`);
                      pendingInputRef.current = "";
                  }
              } else {
                  pendingInputRef.current = "";
                  term.write("\r\n终端已断开\r\n");
              }
              scheduleRefreshGutter();
          };

          ws.onerror = () => {
              if (disposed || wsRef.current !== ws) return;
              onConnectionReady?.(false);
              trace("ws_error");
              if (!disposed) {
                  if (terminalDisposedRef.current) return;
                  const termElement = term?.element;
                  if (!termElement || !termElement.isConnected) return;
                  term.write("\r\n终端连接错误\r\n");
                  scheduleRefreshGutter();
              }
          };
      };

      scheduleRefreshGutter();
      connect();

      return () => {
          disposed = true;
          onConnectionReady?.(false);
          clearTimers();
          if (wsRef.current) {
              const state = wsRef.current.readyState;
              wsRef.current.onopen = null;
              wsRef.current.onmessage = null;
              wsRef.current.onclose = null;
              wsRef.current.onerror = null;
              if (state === WebSocket.OPEN) {
                try { wsRef.current.close(1000, "cleanup"); } catch {}
              }
              wsRef.current = null;
          }
          textTailRef.current = "";
          pendingInputRef.current = "";
      };
  }, [
    canInit,
    filterTerminalText,
    flushQueuedInput,
    requestFit,
    scheduleRefreshGutter,
    terminalReadyEpoch,
    onConnectionReady,
    trace,
    wsUrl,
  ]);

  useEffect(() => {
      return () => {
          if (reconnectRef.current != null) {
              window.clearTimeout(reconnectRef.current);
              reconnectRef.current = null;
          }
          if (gutterRafRef.current != null) {
              window.cancelAnimationFrame(gutterRafRef.current);
              gutterRafRef.current = null;
          }
      }
  }, []);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.options.fontSize = fontSize;
      if (fitTimerRef.current != null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
      fitTimerRef.current = window.setTimeout(() => {
        fitTimerRef.current = null;
        const container = containerRef.current;
        if (!terminalRef.current || !fitAddonRef.current || !container) return;
        if (container.clientWidth === 0 || container.clientHeight === 0) return;
        requestFit();
      }, 50);
    }
  }, [fontSize, requestFit]);

  useEffect(() => {
    return () => {
      if (fitTimerRef.current != null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
      if (fitDebounceRef.current != null) {
        window.clearTimeout(fitDebounceRef.current);
        fitDebounceRef.current = null;
      }
      if (fitRafRef.current != null) {
        window.cancelAnimationFrame(fitRafRef.current);
        fitRafRef.current = null;
      }
      if (gutterRafRef.current != null) {
        window.cancelAnimationFrame(gutterRafRef.current);
        gutterRafRef.current = null;
      }
    };
  }, []);

  return (
    <div
      className={className ? `relative ${className}` : "relative"}
      style={{ height: "100%", width: "100%", overflow: "hidden", display: "flex", background: "var(--ws-color-bg)" }}
      onClick={() => terminalRef.current?.focus()}
      onKeyDownCapture={handleContainerKeyDownCapture}
    >
      <TerminalSearchBar
        open={searchOpen}
        query={searchQuery}
        onOpen={openSearch}
        onClose={closeSearch}
        onQueryChange={handleQueryChange}
        onFindNext={findNext}
        onFindPrevious={findPrevious}
      />
      {showLineNumbersOn ? (
        <div
          style={{
            width: "30px",
            padding: "14px 0 12px 0",
            background: "var(--ws-color-bg)",
            color: "color-mix(in srgb, var(--ws-color-primary) 70%, var(--ws-color-text-secondary))",
            borderRight: "1px solid var(--ws-color-border-secondary)",
            overflow: "hidden",
            boxSizing: "border-box",
            userSelect: "none",
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
          }}
        >
          <pre style={{ margin: 0, paddingRight: 2, fontSize, lineHeight: 1.35, textAlign: "right", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace", opacity: 0.6 }}>{gutterText}</pre>
        </div>
      ) : null}
      <div ref={containerRef} style={{ flex: 1, minWidth: 0, height: "100%", overflow: "hidden", paddingLeft: 12, paddingTop: 12, background: "var(--ws-color-bg)" }} />
    </div>
  );
});

export default XtermTerminal;
