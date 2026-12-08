import React, { useEffect, useMemo, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import type * as MonacoType from "monaco-editor";
import { configureMonaco, monaco } from "@/lib/monacoSetup";
import { shouldStopMonacoEditorKeyPropagation } from "./monacoKeyboardGuards";

configureMonaco();

export type MonacoEditorActions = {
  insertSnippet: (snippet: string) => void;
  focusLine: (line: number) => void;
};

export type MonacoPythonEditorProps = {
  value: string;
  onChange: (next: string) => void;
  activeLine?: number | null;
  revealLine?: number | null;
  breakpoints?: { line: number; enabled: boolean }[];
  onToggleBreakpoint?: (line: number) => void;
  syntaxErrors?: {
    line: number;
    col: number;
    message: string;
    endLine?: number | null;
    endCol?: number | null;
    source?: string;
  }[];
  inlineAnnotations?: Array<{ line: number; text: string }>;
  fontSize?: number;
  readOnly?: boolean;
  onCursorLineChange?: (line: number) => void;
  editorActionsRef?: React.MutableRefObject<MonacoEditorActions | null>;
};

export const MonacoPythonEditor = React.memo(function MonacoPythonEditor(props: MonacoPythonEditorProps) {
  const {
    value,
    onChange,
    activeLine,
    revealLine,
    breakpoints,
    onToggleBreakpoint,
    syntaxErrors,
    inlineAnnotations,
    fontSize = 14,
    readOnly = false,
    onCursorLineChange,
    editorActionsRef,
  } = props;

  const editorRef = useRef<MonacoType.editor.IStandaloneCodeEditor | null>(null);
  const bpDecoIdsRef = useRef<string[]>([]);
  const activeDecoIdsRef = useRef<string[]>([]);
  const inlineDecoIdsRef = useRef<string[]>([]);
  const lastRevealLineRef = useRef<number | null>(null);
  const onToggleBreakpointRef = useRef(onToggleBreakpoint);
  const onCursorLineChangeRef = useRef(onCursorLineChange);
  onToggleBreakpointRef.current = onToggleBreakpoint;
  onCursorLineChangeRef.current = onCursorLineChange;

  const [editorMounted, setEditorMounted] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);

  useEffect(() => {
    if (editorMounted) {
      setFallbackMode(false);
      return;
    }
    const t = window.setTimeout(() => {
      setFallbackMode(true);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [editorMounted]);

  const bpMap = useMemo(
    () => new Map((breakpoints ?? []).map((b) => [b.line, b.enabled] as const)),
    [breakpoints],
  );
  const focusLine = revealLine ?? activeLine ?? null;

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    const next: MonacoType.editor.IModelDeltaDecoration[] = [];
    for (const [line, enabled] of Array.from(bpMap.entries())) {
      if (!Number.isFinite(line) || line < 1) continue;
      next.push({
        range: new monaco.Range(line, 1, line, 1),
        options: {
          isWholeLine: false,
          glyphMarginClassName: enabled ? "wsMonacoBp" : "wsMonacoBpDisabled",
        },
      });
    }
    bpDecoIdsRef.current = editor.deltaDecorations(bpDecoIdsRef.current, next);
  }, [bpMap]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    const next: MonacoType.editor.IModelDeltaDecoration[] = [];
    if (activeLine && Number.isFinite(activeLine) && activeLine >= 1) {
      next.push({
        range: new monaco.Range(activeLine, 1, activeLine, 1),
        options: {
          isWholeLine: true,
          className: "wsMonacoActiveLine",
          linesDecorationsClassName: "wsMonacoActiveLineMargin",
        },
      });
    }
    activeDecoIdsRef.current = editor.deltaDecorations(activeDecoIdsRef.current, next);
  }, [activeLine]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    const next: MonacoType.editor.IModelDeltaDecoration[] = [];
    const lineCount = model.getLineCount();
    for (const item of inlineAnnotations ?? []) {
      if (!Number.isFinite(item.line) || item.line < 1 || item.line > lineCount) continue;
      const maxCol = model.getLineMaxColumn(item.line);
      next.push({
        range: new monaco.Range(item.line, maxCol, item.line, maxCol),
        options: {
          after: {
            content: `   # ${item.text}`,
            inlineClassName: "wsMonacoInlineHint",
          },
        },
      });
    }
    inlineDecoIdsRef.current = editor.deltaDecorations(inlineDecoIdsRef.current, next);
  }, [inlineAnnotations, value]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    if (syntaxErrors && syntaxErrors.length > 0) {
      const lineCount = model.getLineCount();
      const markers = syntaxErrors.map((err) => {
        const startLine = Math.min(Math.max(1, err.line), lineCount);
        const endLine = Math.min(Math.max(startLine, err.endLine || startLine), lineCount);
        const startCol = Math.max(1, err.col);
        const endCol = Math.max(startCol + 1, (err.endCol || startCol) + 1);
        return {
          startLineNumber: startLine,
          startColumn: startCol,
          endLineNumber: endLine,
          endColumn: endCol,
          message: err.message,
          severity: monaco.MarkerSeverity.Error,
          source: err.source || "syntax",
        };
      });
      monaco.editor.setModelMarkers(model, "owner", markers);
    } else {
      monaco.editor.setModelMarkers(model, "owner", []);
    }
  }, [syntaxErrors]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (!focusLine || !Number.isFinite(focusLine) || focusLine < 1) {
      lastRevealLineRef.current = null;
      return;
    }
    if (lastRevealLineRef.current === focusLine) return;
    lastRevealLineRef.current = focusLine;
    editor.revealLineInCenter(focusLine);
  }, [focusLine]);

  useEffect(() => {
    return () => {
      if (editorActionsRef) {
        editorActionsRef.current = null;
      }
    };
  }, [editorActionsRef]);

  return (
    <div className="wsMonacoRoot relative flex h-full min-h-0 flex-1 overflow-hidden bg-[var(--ws-color-bg)]">
      <style>{`
        .wsMonacoRoot .monaco-editor .margin-view-overlays .glyph-margin {
          width: 0.75rem !important;
          cursor: pointer;
        }
        .wsMonacoRoot .monaco-editor .margin-view-overlays .line-numbers {
          left: 0.625rem !important;
          width: 1.75rem !important;
          text-align: right !important;
          padding-right: 0.25rem !important;
          cursor: pointer;
          color: color-mix(in srgb, var(--ws-color-primary) 70%, var(--ws-color-text-secondary)) !important;
          font-family: var(--ws-font-mono) !important;
        }
        .wsMonacoRoot .monaco-editor .margin {
          background-color: var(--ws-color-bg) !important;
          border-right: 1px solid var(--ws-color-border-secondary) !important;
        }
        .wsMonacoBp,
        .wsMonacoBpDisabled {
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          background: transparent;
        }
        .wsMonacoBp::before {
          content: "";
          width: 0.5rem;
          height: 0.5rem;
          border-radius: 50%;
          background: var(--ws-color-error);
          box-shadow: 0 1px 4px color-mix(in srgb, var(--ws-color-error) 35%, transparent);
        }
        .wsMonacoBpDisabled::before {
          content: "";
          width: 0.5rem;
          height: 0.5rem;
          border-radius: 50%;
          box-sizing: border-box;
          border: 1px solid var(--ws-color-error);
          background: transparent;
        }
        .wsMonacoActiveLine {
          background: var(--ws-color-primary-soft);
        }
        .wsMonacoActiveLineMargin {
          background: var(--ws-color-primary-light);
        }
        .wsMonacoInlineHint {
          color: var(--ws-color-primary) !important;
          font-style: italic;
          opacity: 0.86;
        }
      `}</style>
      {fallbackMode && (
        <textarea
          aria-label="python-code-fallback"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          readOnly={readOnly}
          spellCheck={false}
          className="absolute inset-0 z-[2] h-full w-full resize-none border-0 bg-[var(--ws-color-bg)] p-3 font-mono text-[var(--ws-color-text)] outline-none"
          style={{
            fontSize: `${fontSize}px`,
            lineHeight: `${Math.round(fontSize * 1.45)}px`,
          }}
        />
      )}
      <Editor
        height="100%"
        defaultLanguage="python"
        theme="vs"
        value={value}
        loading={
          <div className="flex h-full items-center justify-center text-xs text-text-secondary">
            正在加载编辑器...
          </div>
        }
        onChange={(v) => onChange(v ?? "")}
        options={{
          readOnly,
          glyphMargin: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          tabSize: 4,
          insertSpaces: true,
          fontFamily: "var(--ws-font-mono)",
          fontSize,
          lineHeight: Math.round(fontSize * 1.45),
          fixedOverflowWidgets: true,
          renderLineHighlight: "line",
          lineNumbersMinChars: 2,
          lineDecorationsWidth: 4,
          automaticLayout: true,
          quickSuggestions: { other: true, comments: false, strings: false },
          wordBasedSuggestions: "off",
          acceptSuggestionOnEnter: "off",
        }}
        onMount={(editor) => {
          setEditorMounted(true);
          editorRef.current = editor;
          const model = editor.getModel();
          if (model) monaco.editor.setModelLanguage(model, "python");

          if (editorActionsRef) {
            editorActionsRef.current = {
              insertSnippet: (snippet: string) => {
                const currentModel = editor.getModel();
                if (!currentModel) return;
                const selection = editor.getSelection();
                const pos = selection
                  ? { lineNumber: selection.startLineNumber, column: selection.startColumn }
                  : { lineNumber: currentModel.getLineCount(), column: currentModel.getLineMaxColumn(currentModel.getLineCount()) };
                const lineText = currentModel.getLineContent(pos.lineNumber);
                const indentMatch = lineText.match(/^(\s*)/);
                const baseIndent = indentMatch ? indentMatch[1] : "";
                const indentedSnippet = snippet
                  .split("\n")
                  .map((ln, idx) => (idx === 0 && lineText.trim() === "" ? ln : `${baseIndent}${ln}`))
                  .join("\n");

                const needsNewlineBefore = lineText.trim().length > 0;
                const insertCol = needsNewlineBefore
                  ? currentModel.getLineMaxColumn(pos.lineNumber)
                  : pos.column;
                const insertText = needsNewlineBefore ? `\n${indentedSnippet}` : indentedSnippet;

                editor.executeEdits("pythonlab-snippet", [
                  {
                    range: new monaco.Range(pos.lineNumber, insertCol, pos.lineNumber, insertCol),
                    text: insertText,
                    forceMoveMarkers: true,
                  },
                ]);
                editor.focus();
              },
              focusLine: (line: number) => {
                const currentModel = editor.getModel();
                if (!currentModel) return;
                const clamped = Math.min(Math.max(1, line), currentModel.getLineCount());
                editor.revealLineInCenter(clamped);
                editor.setPosition({ lineNumber: clamped, column: 1 });
                editor.focus();
              },
            };
          }

          (window as typeof window & { __pythonlabMonacoSetValue?: (next: string) => void }).__pythonlabMonacoSetValue = (
            next,
          ) => {
            const currentModel = editor.getModel();
            if (!currentModel) return;
            currentModel.setValue(next);
          };

          editor.onDidChangeCursorPosition((event) => {
            onCursorLineChangeRef.current?.(event.position.lineNumber);
          });

          editor.onKeyDown((event) => {
            const browserEvent = event.browserEvent;
            if (!browserEvent) return;
            if (
              shouldStopMonacoEditorKeyPropagation({
                key: browserEvent.key,
                isComposing: browserEvent.isComposing,
                keyCode: browserEvent.keyCode,
              })
            ) {
              browserEvent.stopPropagation();
            }
          });

          editor.onMouseDown((e) => {
            const type = e.target.type;
            const isGutter =
              type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN ||
              type === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS;
            if (!isGutter) return;
            const line = e.target.position?.lineNumber;
            if (!line) return;
            onToggleBreakpointRef.current?.(line);
          });
        }}
      />
    </div>
  );
});
