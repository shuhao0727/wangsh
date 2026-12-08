import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SearchAddon } from "@xterm/addon-search";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";

interface UseTerminalSearchOptions {
  searchAddonRef: React.RefObject<SearchAddon | null>;
  onFocusTerminal: () => void;
}

/**
 * 复用终端输出搜索状态与键盘快捷键逻辑。
 */
export function useTerminalSearch({
  searchAddonRef,
  onFocusTerminal,
}: UseTerminalSearchOptions) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const openSearch = useCallback(() => {
    setSearchOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    searchAddonRef.current?.clearDecorations();
    onFocusTerminal();
  }, [onFocusTerminal, searchAddonRef]);

  const handleQueryChange = useCallback(
    (nextQuery: string) => {
      setSearchQuery(nextQuery);
      const addon = searchAddonRef.current;
      if (!addon) return;
      if (!nextQuery) {
        addon.clearDecorations();
        return;
      }
      addon.findNext(nextQuery, { incremental: true });
    },
    [searchAddonRef],
  );

  const findNext = useCallback(() => {
    if (!searchQuery) return;
    searchAddonRef.current?.findNext(searchQuery);
  }, [searchAddonRef, searchQuery]);

  const findPrevious = useCallback(() => {
    if (!searchQuery) return;
    searchAddonRef.current?.findPrevious(searchQuery);
  }, [searchAddonRef, searchQuery]);

  const handleContainerKeyDownCapture = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        event.stopPropagation();
        openSearch();
      }
    },
    [openSearch],
  );

  return {
    searchOpen,
    searchQuery,
    openSearch,
    closeSearch,
    handleQueryChange,
    findNext,
    findPrevious,
    handleContainerKeyDownCapture,
  };
}

interface TerminalSearchBarProps {
  open: boolean;
  query: string;
  onOpen: () => void;
  onClose: () => void;
  onQueryChange: (query: string) => void;
  onFindNext: () => void;
  onFindPrevious: () => void;
}

/**
 * 终端右上角悬浮搜索条：收起为轻量放大镜按钮，展开后支持 Enter / Shift+Enter / Escape。
 */
export const TerminalSearchBar: React.FC<TerminalSearchBarProps> = ({
  open,
  query,
  onOpen,
  onClose,
  onQueryChange,
  onFindNext,
  onFindPrevious,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  if (!open) {
    return (
      <div
        className="pointer-events-auto absolute top-1.5 right-2 z-10"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onOpen}
          title="搜索终端输出 (Ctrl/⌘+F)"
          aria-label="搜索终端输出"
          className="inline-flex h-6 w-6 items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] shadow-xs transition-colors hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-light)]"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="search"
      aria-label="终端输出搜索"
      onClick={(event) => event.stopPropagation()}
      className="pointer-events-auto absolute top-1.5 right-2 z-10 flex items-center gap-1 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-1.5 py-1 shadow-sm"
    >
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (event.shiftKey) onFindPrevious();
            else onFindNext();
          } else if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        placeholder="搜索输出..."
        aria-label="搜索终端输出内容"
        className="h-6 w-36 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] px-2 text-xs text-[var(--ws-color-text)] placeholder:text-[var(--ws-color-text-tertiary)] focus:border-[var(--ws-color-primary)] focus:outline-none"
      />
      <button
        type="button"
        onClick={onFindPrevious}
        disabled={!query}
        title="上一个匹配 (Shift+Enter)"
        aria-label="上一个匹配"
        className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[var(--ws-color-text-secondary)] transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)] disabled:opacity-40"
      >
        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onFindNext}
        disabled={!query}
        title="下一个匹配 (Enter)"
        aria-label="下一个匹配"
        className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[var(--ws-color-text-secondary)] transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)] disabled:opacity-40"
      >
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onClose}
        title="关闭搜索 (Esc)"
        aria-label="关闭终端搜索"
        className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[var(--ws-color-text-secondary)] transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};
