import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Blocks,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Plus,
  X,
} from "lucide-react";
import {
  FEATURED_SNIPPETS,
  PYTHON_CODE_SNIPPETS,
  SNIPPET_CATEGORIES,
  type CodeSnippet,
  type SnippetCategoryId,
} from "../curriculum/snippets";
import type { SyntaxIssue } from "../types";

export interface SnippetBarProps {
  syntaxErrors: SyntaxIssue[];
  onInsertSnippet: (snippetCode: string) => void;
  onJumpToSyntaxError?: (line: number) => void;
}

export const SnippetBar: React.FC<SnippetBarProps> = ({
  syntaxErrors,
  onInsertSnippet,
  onJumpToSyntaxError,
}) => {
  const firstError = syntaxErrors[0];
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<SnippetCategoryId>("io");
  const [previewSnippet, setPreviewSnippet] = useState<CodeSnippet | null>(
    () => PYTHON_CODE_SNIPPETS[0] ?? null,
  );

  const categorySnippets = useMemo(
    () => PYTHON_CODE_SNIPPETS.filter((item) => item.category === activeCategory),
    [activeCategory],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<SnippetCategoryId, number> = {
      io: 0,
      sequence: 0,
      branch: 0,
      loop: 0,
      structure: 0,
      algorithm: 0,
    };
    for (const s of PYTHON_CODE_SNIPPETS) {
      counts[s.category] += 1;
    }
    return counts;
  }, []);

  useEffect(() => {
    if (categorySnippets.length > 0 && (!previewSnippet || previewSnippet.category !== activeCategory)) {
      setPreviewSnippet(categorySnippets[0]);
    }
  }, [activeCategory, categorySnippets, previewSnippet]);

  useEffect(() => {
    if (!panelOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPanelOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [panelOpen]);

  const handleInsert = (snippet: CodeSnippet) => {
    onInsertSnippet(snippet.code);
    setPanelOpen(false);
  };

  return (
    <div ref={rootRef} className="relative border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 inline-flex items-center gap-1 text-xs text-text-tertiary">
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>结构积木：</span>
          </span>

          {FEATURED_SNIPPETS.map((item) => (
            <button
              key={item.id}
              type="button"
              title={`${item.label}：${item.description}`}
              onClick={() => onInsertSnippet(item.code)}
              className="h-6 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs font-medium text-text-secondary transition-colors hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
            >
              {item.shortLabel ?? item.label}
            </button>
          ))}

          <button
            type="button"
            aria-expanded={panelOpen}
            title="打开教科版高中 Python 分类结构积木库"
            onClick={() => setPanelOpen((o) => !o)}
            className={`inline-flex h-6 items-center gap-1 rounded-sm border px-2 text-xs font-medium transition-colors ${
              panelOpen
                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                : "border-[var(--ws-color-primary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]"
            }`}
          >
            <Blocks className="h-3 w-3" aria-hidden="true" />
            <span>全部积木 ({PYTHON_CODE_SNIPPETS.length})</span>
            {panelOpen ? (
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>

        {firstError ? (
          <button
            type="button"
            onClick={() => onJumpToSyntaxError?.(firstError.line)}
            className="inline-flex items-center gap-1 rounded-sm bg-[var(--ws-color-error-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-error)] hover:underline"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              第 {firstError.line} 行存在语法问题（{syntaxErrors.length} 处）
            </span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-[var(--ws-color-success)]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>语法正常</span>
          </span>
        )}
      </div>

      {/* 分类结构积木面板 */}
      {panelOpen && (
        <div
          role="region"
          aria-label="教科版分类结构积木面板"
          className="absolute left-2 right-2 top-full z-30 mt-1 rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2">
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="积木分类">
              {SNIPPET_CATEGORIES.map((cat) => {
                const selected = cat.id === activeCategory;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-xs font-medium transition-colors ${
                      selected
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-secondary hover:text-text-base"
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span className={selected ? "opacity-90" : "text-text-tertiary"}>
                      ({categoryCounts[cat.id]})
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label="关闭积木面板"
              onClick={() => setPanelOpen(false)}
              className="rounded-sm p-1 text-text-secondary hover:bg-[var(--ws-color-surface-2)] hover:text-text-base"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {categorySnippets.map((snippet) => {
                const isSelected = previewSnippet?.id === snippet.id;
                return (
                  <button
                    key={snippet.id}
                    type="button"
                    onMouseEnter={() => setPreviewSnippet(snippet)}
                    onFocus={() => setPreviewSnippet(snippet)}
                    onClick={() => handleInsert(snippet)}
                    className={`flex w-full items-start justify-between gap-2 rounded-sm border px-2.5 py-2 text-left transition-colors ${
                      isSelected
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:border-[var(--ws-color-primary)]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-text-base">{snippet.label}</span>
                        <span className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-xs text-text-secondary">
                          {snippet.unitTag}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-text-secondary">{snippet.description}</p>
                    </div>
                    <Plus
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ws-color-primary)]"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col justify-between rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5">
              {previewSnippet ? (
                <>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-text-base">
                        代码预览 · {previewSnippet.label}
                      </span>
                      <span className="text-xs text-text-tertiary">点击左侧卡片直接插入</span>
                    </div>
                    <pre className="max-h-40 overflow-auto rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2 font-mono text-xs leading-relaxed text-text-base">
                      {previewSnippet.code}
                    </pre>
                  </div>
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleInsert(previewSnippet)}
                      className="inline-flex h-7 items-center gap-1 rounded-sm bg-[var(--ws-color-primary)] px-2.5 text-xs font-medium text-white hover:bg-[var(--ws-color-primary-hover)]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>插入到光标处</span>
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
