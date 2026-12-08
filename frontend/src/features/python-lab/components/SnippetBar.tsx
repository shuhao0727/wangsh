import React from "react";
import { AlertCircle, CheckCircle2, Code2 } from "lucide-react";
import { PYTHON_CODE_SNIPPETS } from "../curriculum/snippets";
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

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 inline-flex items-center gap-1 text-xs text-text-tertiary">
          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>结构积木：</span>
        </span>
        {PYTHON_CODE_SNIPPETS.map((item) => (
          <button
            key={item.id}
            type="button"
            title={item.description}
            onClick={() => onInsertSnippet(item.code)}
            className="h-6 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs font-medium text-text-secondary transition-colors hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
          >
            {item.label}
          </button>
        ))}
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
  );
};
