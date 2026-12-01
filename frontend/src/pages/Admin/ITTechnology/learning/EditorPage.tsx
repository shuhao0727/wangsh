import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ConfirmDialog } from "@/components/Common/ConfirmDialog";
import { showMessage } from "@/lib/toast";
import { fetchLearningBookContent, saveLearningChapterMarkdown } from "@/features/it-technology/learning/helpers";
import type { LearningModuleKey, LearningBook } from "@/features/it-technology/learning/types";
import { BookReader } from "@/features/it-technology/learning/BookReader";
import {
  AlertCircle,
  ArrowLeft,
  Bold,
  BookOpen,
  Code,
  Columns2,
  Edit3,
  Eye,
  Image,
  Italic,
  Link,
  List,
  ListOrdered,
  Loader2,
  RotateCw,
  Save,
} from "lucide-react";

type EditorView = "edit" | "preview" | "split";

const MODULE_TITLES: Record<string, string> = {
  ml: "机器学习",
  ai: "人工智能探索",
  agents: "AI 智能体",
};

// 教材章节标题本身已带「第N章：」前缀，若再叠加列表序号就会出现「1 第1章：…」。
// 这里把内嵌编号拆出来，交给左侧序号槽显示，标题只保留纯文本。
const CHAPTER_NUMBER_PATTERN = /^第\s*([0-9]{1,3}|[一二三四五六七八九十百千零〇两]{1,3})\s*[章节讲课篇]\s*[：:.、\-—]?\s*/;
const LEADING_NUMBER_PATTERN = /^([0-9]{1,3})\s*[.、：:）)\-—]\s*/;

const splitChapterTitle = (rawTitle: string, fallbackIndex: number): { index: string; label: string } => {
  const source = (rawTitle ?? "").trim();
  const matched = source.match(CHAPTER_NUMBER_PATTERN) ?? source.match(LEADING_NUMBER_PATTERN);
  if (!matched) {
    return { index: String(fallbackIndex), label: source || "未命名章节" };
  }
  const label = source.slice(matched[0].length).trim();
  return { index: matched[1], label: label || source };
};

const LearningEditorPage: React.FC = () => {
  const navigate = useNavigate();
  const { moduleKey } = useParams<{ moduleKey: string }>();
  const mk = (moduleKey ?? "ml") as LearningModuleKey;

  const [book, setBook] = useState<LearningBook | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [activeSlug, setActiveSlug] = useState("");
  const [editValue, setEditValue] = useState("");
  const [view, setView] = useState<EditorView>("split");
  const [saving, setSaving] = useState(false);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<
    { type: "switch"; slug: string } | { type: "back" } | null
  >(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Load book with race-condition protection
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        let fallback: LearningBook;
        switch (mk) {
          case "ai":
            fallback = (await import("@/features/it-technology/courses/ai/book")).AI_BOOK;
            break;
          case "agents":
            fallback = (await import("@/features/it-technology/courses/agents/book")).AGENTS_BOOK;
            break;
          default:
            fallback = (await import("@/features/it-technology/courses/ml/book")).ML_BOOK;
            break;
        }
        const { book: loadedBook } = await fetchLearningBookContent(fallback, { requireSavedChapters: true });
        if (!cancelled) {
          setBook(loadedBook);
          setActiveSlug(loadedBook.chapters[0]?.slug ?? "");
          setEditValue(loadedBook.chapters[0]?.markdown ?? "");
        }
      } catch {
        if (!cancelled) {
          setBook(null);
          setLoadError("加载教材内容失败，请检查网络连接后重试");
          showMessage.error("加载失败");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [mk, reloadNonce]);

  const activeChapter = useMemo(
    () => book?.chapters.find((c) => c.slug === activeSlug),
    [book, activeSlug],
  );

  const chapterLabels = useMemo(
    () => (book?.chapters ?? []).map((chapter, index) => splitChapterTitle(chapter.title, index + 1)),
    [book],
  );

  const isDirty = useMemo(() => {
    if (!activeChapter) return false;
    return editValue !== (activeChapter.markdown ?? "");
  }, [activeChapter, editValue]);

  const { lineCount, charCount } = useMemo(() => {
    const chars = editValue.length;
    const lines = editValue ? editValue.split("\n").length : 0;
    return { lineCount: lines, charCount: chars };
  }, [editValue]);

  // Warn before closing/reloading page when there are unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const switchToChapter = useCallback(
    (slug: string) => {
      setActiveSlug(slug);
      const ch = book?.chapters.find((c) => c.slug === slug);
      setEditValue(ch?.markdown ?? "");
    },
    [book],
  );

  const handleSelectChapter = useCallback(
    (slug: string) => {
      if (slug === activeSlug) return;
      if (isDirty) {
        setPendingLeaveAction({ type: "switch", slug });
        return;
      }
      switchToChapter(slug);
    },
    [activeSlug, isDirty, switchToChapter],
  );

  const handleBack = useCallback(() => {
    if (isDirty) {
      setPendingLeaveAction({ type: "back" });
      return;
    }
    void navigate("/admin/it-technology");
  }, [isDirty, navigate]);

  const handleConfirmLeaveAction = useCallback(() => {
    const action = pendingLeaveAction;
    setPendingLeaveAction(null);
    if (!action) return;
    if (action.type === "switch") {
      switchToChapter(action.slug);
    } else {
      void navigate("/admin/it-technology");
    }
  }, [navigate, pendingLeaveAction, switchToChapter]);

  // Insert text at cursor
  const insertAtCursor = useCallback(
    (before: string, after = "") => {
      const ta = textareaRef.current;
      if (!ta) return;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const selected = editValue.substring(start, end);
      const newText = editValue.substring(0, start) + before + selected + after + editValue.substring(end);
      setEditValue(newText);
      setTimeout(() => {
        ta.focus();
        ta.setSelectionRange(start + before.length, start + before.length + selected.length);
      }, 0);
    },
    [editValue],
  );

  const handleSave = useCallback(async () => {
    if (!activeChapter || saving) return;
    setSaving(true);
    try {
      const saved = await saveLearningChapterMarkdown(mk, activeChapter, editValue);
      setBook((current) =>
        current === book && current
          ? {
              ...current,
              chapters: current.chapters.map((chapter) =>
                chapter.slug === saved.slug
                  ? {
                      ...chapter,
                      markdown: saved.markdown ?? editValue,
                    }
                  : chapter,
              ),
            }
          : current,
      );
      showMessage.success("保存成功");
    } catch {
      showMessage.error("保存失败");
    } finally {
      setSaving(false);
    }
  }, [activeChapter, book, editValue, mk, saving]);

  // Ctrl+S / Cmd+S shortcut to save
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (activeChapter && !saving) {
          void handleSave();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeChapter, handleSave, saving]);

  const moduleTitle = MODULE_TITLES[mk] ?? "AI 智能体";

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 bg-[var(--ws-color-surface)] text-sm text-[var(--ws-color-text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--ws-color-primary)]" aria-hidden="true" />
        <span>加载中...</span>
      </div>
    );
  }

  if (loadError || !book) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[var(--ws-color-surface)] px-4 text-center">
        <AlertCircle className="h-8 w-8 text-[var(--ws-color-error)]" aria-hidden="true" />
        <p className="text-sm font-medium text-[var(--ws-color-text)]">
          {loadError ?? "加载失败"}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/admin/it-technology")}
            className="h-8 gap-1.5 text-sm text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="h-8 gap-1.5 text-sm"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            重新加载
          </Button>
        </div>
      </div>
    );
  }

  const previewBook = {
    ...book,
    chapters: book.chapters.map((chapter) =>
      chapter.slug === activeSlug ? { ...chapter, markdown: editValue } : chapter,
    ),
  };

  const showEditor = view === "edit" || view === "split";
  const showPreview = view === "preview" || view === "split";

  return (
    <div className="ws-fullscreen-editor-root ws-learning-editor flex h-full min-h-0 flex-col overflow-hidden bg-[var(--ws-color-surface)]">
      {/* Toolbar */}
      <header className="ws-editor-toolbar flex h-auto shrink-0 items-center gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] min-[721px]:h-14">
        <Button
          variant="ghost"
          size="sm"
          onClick={handleBack}
          className="h-8 gap-1.5 px-2.5 text-sm text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          返回
        </Button>

        <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" />

        <div className="ws-editor-context flex min-w-0 items-center gap-2 text-sm">
          <span className="inline-flex shrink-0 items-center rounded-md bg-[var(--ws-color-primary-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-primary)]">
            {moduleTitle}
          </span>
          <span className="shrink-0 font-semibold text-[var(--ws-color-text)]">内容管理</span>
          {activeChapter && (
            <span className="ws-editor-detail truncate text-xs text-[var(--ws-color-text-tertiary)]">
              / {activeChapter.title}
            </span>
          )}
        </div>

        {activeChapter && (
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${
              saving
                ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                : isDirty
                  ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                  : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                saving
                  ? "bg-[var(--ws-color-primary)]"
                  : isDirty
                    ? "bg-[var(--ws-color-warning)]"
                    : "bg-[var(--ws-color-success)]"
              }`}
            />
            {saving ? "保存中" : isDirty ? "未保存" : "已保存"}
          </span>
        )}

        <div className="ws-editor-actions ml-auto flex items-center gap-2">
          <div
            role="group"
            aria-label="视图模式"
            className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5"
          >
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={view === "edit"}
              onClick={() => setView("edit")}
              className={`gap-1.5 rounded-md px-2.5 text-sm ${
                view === "edit"
                  ? "bg-[var(--ws-color-surface)] font-medium text-[var(--ws-color-primary)] shadow-sm hover:bg-[var(--ws-color-surface)]"
                  : "text-[var(--ws-color-text-secondary)] hover:bg-transparent hover:text-[var(--ws-color-text)]"
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              编辑
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={view === "split"}
              onClick={() => setView("split")}
              className={`gap-1.5 rounded-md px-2.5 text-sm ${
                view === "split"
                  ? "bg-[var(--ws-color-surface)] font-medium text-[var(--ws-color-primary)] shadow-sm hover:bg-[var(--ws-color-surface)]"
                  : "text-[var(--ws-color-text-secondary)] hover:bg-transparent hover:text-[var(--ws-color-text)]"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              分屏
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={view === "preview"}
              onClick={() => setView("preview")}
              className={`gap-1.5 rounded-md px-2.5 text-sm ${
                view === "preview"
                  ? "bg-[var(--ws-color-surface)] font-medium text-[var(--ws-color-primary)] shadow-sm hover:bg-[var(--ws-color-surface)]"
                  : "text-[var(--ws-color-text-secondary)] hover:bg-transparent hover:text-[var(--ws-color-text)]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              预览
            </Button>
          </div>

          <Button
            size="sm"
            onClick={() => void handleSave()}
            disabled={saving || !activeChapter}
            title="保存（Ctrl / ⌘ + S）"
            aria-keyshortcuts="Control+S Meta+S"
            className="gap-1.5 px-3 text-sm"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? "保存中..." : "保存"}
          </Button>
        </div>
      </header>

      {/* Mobile chapter switcher */}
      <div className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 lg:hidden">
        <select
          aria-label="选择章节"
          value={activeSlug}
          onChange={(event) => handleSelectChapter(event.target.value)}
          className="h-9 w-full min-w-0 rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-sm text-[var(--ws-color-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ws-color-primary)]"
        >
          {book.chapters.map((chapter, index) => {
            const option = chapterLabels[index] ?? splitChapterTitle(chapter.title, index + 1);
            return (
              <option key={chapter.slug} value={chapter.slug}>
                {`${option.index}. ${option.label}`}
              </option>
            );
          })}
        </select>
      </div>

      {/* Main area */}
      <div className="flex min-h-0 flex-1 bg-[var(--ws-color-surface)]">
        {/* Chapter sidebar */}
        <aside className="ws-editor-sidebar hidden shrink-0 border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] lg:flex lg:flex-col">
          <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3">
            <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-text)]">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-primary)]" aria-hidden="true" />
              <span className="truncate">{book.title}</span>
            </div>
            <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
              {book.chapters.length} 章
            </span>
          </div>
          <ScrollArea className="flex-1">
            {book.chapters.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-[var(--ws-color-text-tertiary)]">
                暂无章节
              </div>
            ) : (
              <nav aria-label="教材章节" className="space-y-0.5 p-1.5">
                {book.chapters.map((ch, i) => {
                  const selected = ch.slug === activeSlug;
                  const label = chapterLabels[i] ?? splitChapterTitle(ch.title, i + 1);
                  return (
                    <button
                      key={ch.slug}
                      type="button"
                      aria-current={selected ? "page" : undefined}
                      title={ch.title}
                      onClick={() => handleSelectChapter(ch.slug)}
                      className={`flex w-full items-center gap-2 rounded-md border-l-2 px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ws-color-focus-ring)] ${
                        selected
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-medium text-[var(--ws-color-primary)]"
                          : "border-transparent text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      }`}
                    >
                      <span
                        className={`w-5 shrink-0 text-right font-mono tabular-nums ${
                          selected ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text-tertiary)]"
                        }`}
                      >
                        {label.index}
                      </span>
                      <span className="min-w-0 flex-1 truncate leading-5">{label.label}</span>
                      {selected && isDirty && (
                        <span
                          aria-label="未保存"
                          title="未保存"
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ws-color-warning)]"
                        />
                      )}
                    </button>
                  );
                })}
              </nav>
            )}
          </ScrollArea>
        </aside>

        {/* Editor / Preview workspace */}
        {!activeChapter ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-[var(--ws-color-surface)] px-4 text-center">
            <BookOpen className="h-8 w-8 text-[var(--ws-color-text-tertiary)]" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--ws-color-text-secondary)]">暂无可编辑章节</p>
            <p className="text-xs text-[var(--ws-color-text-tertiary)]">当前教材尚未配置任何章节内容</p>
          </div>
        ) : (
          <div className="ws-learning-split flex min-h-0 min-w-0 flex-1 bg-[var(--ws-color-surface)]">
            {showEditor && (
              <section
                aria-label="Markdown 编辑区"
                className={`flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--ws-color-surface)] ${
                  showPreview ? "border-r border-[var(--ws-color-border-secondary)]" : ""
                }`}
              >
                <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3">
                  <div
                    className="flex items-center gap-0.5"
                    role="group"
                    aria-label="Markdown 格式"
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      title="粗体"
                      aria-label="粗体"
                      onClick={() => insertAtCursor("**", "**")}
                    >
                      <Bold className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      title="斜体"
                      aria-label="斜体"
                      onClick={() => insertAtCursor("*", "*")}
                    >
                      <Italic className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      title="代码"
                      aria-label="代码"
                      onClick={() => insertAtCursor("`", "`")}
                    >
                      <Code className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      title="链接"
                      aria-label="链接"
                      onClick={() => insertAtCursor("[", "](url)")}
                    >
                      <Link className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      title="无序列表"
                      aria-label="无序列表"
                      onClick={() => insertAtCursor("\n- ")}
                    >
                      <List className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      title="有序列表"
                      aria-label="有序列表"
                      onClick={() => insertAtCursor("\n1. ")}
                    >
                      <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                      title="图片"
                      aria-label="图片"
                      onClick={() => insertAtCursor("![alt](", ")")}
                    >
                      <Image className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>

                  <span className="shrink-0 text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                    {lineCount} 行 · {charCount} 字
                  </span>
                </div>

                <textarea
                  ref={textareaRef}
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="ws-editor-textarea min-h-0 flex-1 w-full resize-none border-0 bg-[var(--ws-color-surface)] p-5 font-mono text-sm leading-relaxed text-[var(--ws-color-text)] outline-none placeholder:text-[var(--ws-color-text-tertiary)]"
                  aria-label="章节 Markdown 内容"
                  placeholder="在此编辑 Markdown 内容..."
                  spellCheck={false}
                />
              </section>
            )}

            {showPreview && (
              <section
                aria-label="章节预览区"
                className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--ws-color-surface)]"
              >
                {view === "split" && (
                  <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4 text-xs">
                    <span className="font-medium text-[var(--ws-color-text-secondary)]">实时预览</span>
                    <span className="truncate text-[var(--ws-color-text-tertiary)]">{activeChapter.title}</span>
                  </div>
                )}
                <div className="min-h-0 flex-1 overflow-hidden">
                  <BookReader
                    embedded
                    book={previewBook}
                    activeSlug={activeSlug}
                    completedChapters={{}}
                    favoriteChapters={{}}
                    onSelectChapter={handleSelectChapter}
                    onToggleComplete={() => {}}
                    onToggleFavorite={() => {}}
                  />
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingLeaveAction)}
        onOpenChange={(open) => !open && setPendingLeaveAction(null)}
        title="放弃未保存的修改？"
        description={
          pendingLeaveAction?.type === "switch"
            ? "当前章节有未保存的修改，切换章节将丢失这些更改，确定继续吗？"
            : "当前章节有未保存的修改，确定要离开吗？"
        }
        confirmText={pendingLeaveAction?.type === "switch" ? "放弃并切换" : "放弃并离开"}
        variant="destructive"
        onConfirm={handleConfirmLeaveAction}
      />
    </div>
  );
};

export default LearningEditorPage;
