import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { showMessage } from "@/lib/toast";
import { mlBookAdminApi, type MLBookChapter, type MLBookResponse, type ReorderItem } from "@/services/ml/books";
import {
  ArrowLeft,
  Bold,
  BookOpen,
  Code,
  Columns2,
  Edit3,
  Eye,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Loader2,
  Plus,
  Save,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import "@/styles/editor.css";
import LineNumberedMarkdownTextArea from "@/pages/Admin/Articles/LineNumberedMarkdownTextArea";
import { ChapterList } from "./ChapterList";
import { MetadataPanel } from "./MetadataPanel";
import { AdminPage } from "@/components/Admin";

type EditMode = "edit" | "preview" | "split";
type EditableChapter = Omit<MLBookChapter, "id" | "book_id" | "created_at" | "updated_at">;

const DEFAULT_CHAPTER: EditableChapter = {
  slug: "",
  chapter_number: 1,
  title: "",
  summary: "",
  difficulty: "beginner",
  estimated_minutes: 30,
  markdown: "",
  goals: [],
  checklist: [],
  experiments: [],
  glossary: [],
  references: [],
  prerequisites: [],
  keywords: [],
  quiz: [],
  sort_order: 0,
  enabled: true,
};

const EMPTY_CHAPTER_SLUG = "__new__";

const VIEW_MODES: ReadonlyArray<{ key: EditMode; label: string; icon: LucideIcon }> = [
  { key: "edit", label: "编辑", icon: Edit3 },
  { key: "split", label: "分屏", icon: Columns2 },
  { key: "preview", label: "预览", icon: Eye },
];

const FORMAT_ACTIONS: ReadonlyArray<{ icon: LucideIcon; action: string; title: string }> = [
  { icon: Bold, action: "**粗体**", title: "加粗 (Ctrl+B)" },
  { icon: Italic, action: "*斜体*", title: "斜体 (Ctrl+I)" },
  { icon: Code, action: "```\n代码块\n```", title: "代码块" },
  { icon: LinkIcon, action: "[链接文字](url)", title: "链接" },
  { icon: List, action: "- 列表项", title: "无序列表" },
  { icon: ListOrdered, action: "1. 列表项", title: "有序列表" },
  { icon: ImageIcon, action: "![描述](url)", title: "图片" },
];

const CHAPTER_SIGNATURE_FIELDS = [
  "slug",
  "chapter_number",
  "title",
  "summary",
  "difficulty",
  "estimated_minutes",
  "markdown",
  "goals",
  "checklist",
  "experiments",
  "glossary",
  "references",
  "prerequisites",
  "keywords",
  "quiz",
  "sort_order",
  "enabled",
] as const;

/** Normalize an API chapter into the editable shape so dirty checks are stable. */
const normalizeChapter = (chapter: MLBookChapter | EditableChapter): EditableChapter => ({
  slug: chapter.slug ?? "",
  chapter_number: chapter.chapter_number ?? 1,
  title: chapter.title ?? "",
  summary: chapter.summary ?? "",
  difficulty: chapter.difficulty ?? "beginner",
  estimated_minutes: chapter.estimated_minutes ?? 30,
  markdown: chapter.markdown ?? "",
  goals: chapter.goals ?? [],
  checklist: chapter.checklist ?? [],
  experiments: chapter.experiments ?? [],
  glossary: chapter.glossary ?? [],
  references: chapter.references ?? [],
  prerequisites: chapter.prerequisites ?? [],
  keywords: chapter.keywords ?? [],
  quiz: chapter.quiz ?? [],
  sort_order: chapter.sort_order ?? 0,
  enabled: chapter.enabled ?? true,
});

const chapterSignature = (chapter: EditableChapter): string =>
  JSON.stringify(CHAPTER_SIGNATURE_FIELDS.map((field) => chapter[field]));

interface Props {
  onBack?: () => void;
}

const MlBookEditor: React.FC<Props> = ({ onBack }) => {
  const navigate = useNavigate();
  const handleBack = onBack ?? (() => navigate("/admin/it-technology"));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bookId, setBookId] = useState<number | null>(null);
  const [bookTitle, setBookTitle] = useState("机器学习百科式学习书");
  const [chapters, setChapters] = useState<MLBookChapter[]>([]);
  const [activeSlug, setActiveSlug] = useState("");
  const [editMode, setEditMode] = useState<EditMode>("split");

  // Active chapter form state (editable copy)
  const [editedChapter, setEditedChapter] = useState<EditableChapter>(DEFAULT_CHAPTER);

  const activeChapter = useMemo(() => chapters.find((chapter) => chapter.slug === activeSlug), [chapters, activeSlug]);
  const isNewChapter = activeSlug === EMPTY_CHAPTER_SLUG || (!loading && !activeChapter && Boolean(activeSlug));
  const enabledCount = useMemo(() => chapters.filter((chapter) => chapter.enabled).length, [chapters]);

  // Load book data
  const loadBook = useCallback(async () => {
    setLoading(true);
    try {
      const res = await mlBookAdminApi.getBook("ml");
      const data = (res.data as unknown as MLBookResponse)?.book;
      if (data) {
        setBookId(data.id ?? null);
        setBookTitle(data.title);
        const sorted = [...data.chapters].sort((a, b) => a.sort_order - b.sort_order);
        setChapters(sorted);
        // Always land on a usable state: first chapter, or the new-chapter draft.
        setActiveSlug((current) => {
          if (sorted.length === 0) return EMPTY_CHAPTER_SLUG;
          return sorted.some((chapter) => chapter.slug === current) ? current : sorted[0].slug;
        });
      } else {
        // No book yet - auto-create one
        await mlBookAdminApi.upsertBook("ml", {
          module_key: "ml",
          title: "机器学习百科式学习书",
          subtitle: "从数据理解到模型作品的完整成长路径",
          description: "面向信息技术课堂和项目学习的机器学习内置教材，强调概念、实验、证据和作品产出。",
          audience: "具备基础 Python 或数据表格经验的学习者",
          outcomes: [
            "能独立描述机器学习项目从问题定义到部署复盘的完整流程",
            "能完成至少三个可运行实验，并用指标和图表解释结果",
            "能把一次建模过程整理成可展示、可复现的学习作品",
          ],
          enabled: true,
        });
        showMessage.success("书籍已自动创建");
        await loadBook();
      }
    } catch {
      showMessage.error("加载书籍失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBook();
  }, [loadBook]);

  // Sync edited chapter when the selection changes
  useEffect(() => {
    if (isNewChapter) {
      setEditedChapter({
        ...DEFAULT_CHAPTER,
        chapter_number: Math.max(1, chapters.length + 1),
        slug: EMPTY_CHAPTER_SLUG,
      });
      return;
    }
    const chapter = chapters.find((item) => item.slug === activeSlug);
    if (chapter) setEditedChapter(normalizeChapter(chapter));
  }, [activeSlug, chapters, isNewChapter]);

  const baseChapter = useMemo(
    () => (isNewChapter ? null : chapters.find((chapter) => chapter.slug === editedChapter.slug) ?? null),
    [chapters, editedChapter.slug, isNewChapter],
  );

  // A new draft is never persisted, so it is always "未保存" until saved.
  const isDirty = useMemo(() => {
    if (saving) return true;
    if (isNewChapter) return true;
    if (!baseChapter) return false;
    return chapterSignature(editedChapter) !== chapterSignature(normalizeChapter(baseChapter));
  }, [baseChapter, editedChapter, isNewChapter, saving]);

  const activeChapterLabel = useMemo(() => {
    if (isNewChapter) return "新建章节";
    if (chapters.length === 0 || !activeChapter) return "暂无章节";
    return `编辑: ${activeChapter.title || "未命名章节"}`;
  }, [activeChapter, chapters.length, isNewChapter]);

  // Save current chapter
  const saveChapter = useCallback(async () => {
    if (!bookId || saving) return;
    if (!editedChapter.title.trim()) {
      showMessage.error("请输入章节标题");
      return;
    }
    const slug = isNewChapter
      ? editedChapter.title.replace(/[^a-zA-Z0-9\u4e00-\u9fff-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase() || `chapter-${editedChapter.chapter_number}`
      : editedChapter.slug;

    setSaving(true);
    try {
      const res = await mlBookAdminApi.upsertChapter("ml", slug, {
        ...editedChapter,
        slug,
      });
      const saved = (res.data as unknown as { chapter: MLBookChapter })?.chapter;
      showMessage.success("章节已保存");
      setChapters((prev) => {
        const rest = prev.filter((chapter) => chapter.slug !== slug);
        const updated = saved ? [saved, ...rest] : rest;
        return updated.sort((a, b) => a.sort_order - b.sort_order);
      });
      if (isNewChapter && saved) {
        setActiveSlug(saved.slug);
      }
    } catch {
      showMessage.error("保存失败");
    } finally {
      setSaving(false);
    }
  }, [bookId, editedChapter, isNewChapter, saving]);

  // Delete chapter
  const deleteChapter = async (slug: string) => {
    try {
      await mlBookAdminApi.deleteChapter("ml", slug);
      showMessage.success("章节已删除");
      const remaining = chapters.filter((chapter) => chapter.slug !== slug);
      setChapters(remaining);
      if (activeSlug === slug) {
        // Deleting the last chapter falls back to the new-chapter draft instead of a blank workspace.
        setActiveSlug(remaining[0]?.slug ?? EMPTY_CHAPTER_SLUG);
      }
    } catch {
      showMessage.error("删除失败");
    }
  };

  // Toggle chapter enabled
  const toggleChapter = async (slug: string, enabled: boolean) => {
    try {
      await mlBookAdminApi.toggleChapter("ml", slug, enabled);
      setChapters((prev) => prev.map((chapter) => (chapter.slug === slug ? { ...chapter, enabled } : chapter)));
    } catch {
      showMessage.error("操作失败");
    }
  };

  // Reorder chapters
  const handleReorder = async (items: ReorderItem[]) => {
    if (saving) return;
    setSaving(true);
    try {
      await mlBookAdminApi.reorderChapters("ml", items);
      const numbers = new Map(items.map((item) => [item.slug, item.chapter_number]));
      setChapters((prev) => prev.map((chapter) => {
        const number = numbers.get(chapter.slug);
        return number === undefined ? chapter : { ...chapter, chapter_number: number, sort_order: number };
      }).sort((a, b) => a.sort_order - b.sort_order));
    } catch {
      showMessage.error("排序保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleSelectChapter = (slug: string) => setActiveSlug(slug);

  // Create new empty chapter
  const handleNewChapter = () => {
    setActiveSlug(EMPTY_CHAPTER_SLUG);
    setEditMode("split");
  };

  // Insert markdown snippet at the caret
  const insertSnippet = (action: string) => {
    const textarea = document.getElementById("ml-book-editor-textarea") as HTMLTextAreaElement | null;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = editedChapter.markdown?.slice(0, start) ?? "";
    const after = editedChapter.markdown?.slice(end) ?? "";
    setEditedChapter((prev) => ({ ...prev, markdown: before + action + after }));
    setTimeout(() => {
      textarea.focus();
      const nextPosition = start + action.length;
      textarea.setSelectionRange(nextPosition, nextPosition);
    }, 0);
  };

  // Keyboard shortcut: Ctrl+S / Cmd+S to save
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveChapter();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [saveChapter]);

  const markdownLength = (editedChapter.markdown ?? "").length;
  const readingMinutes = Math.max(1, Math.round(markdownLength / 500));
  const showEditor = editMode === "edit" || editMode === "split";
  const showPreview = editMode === "preview" || editMode === "split";
  const saveStateClass = saving
    ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
    : isDirty
      ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
      : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]";
  const saveDotClass = saving
    ? "bg-[var(--ws-color-primary)]"
    : isDirty
      ? "bg-[var(--ws-color-warning)]"
      : "bg-[var(--ws-color-success)]";

  return (
    <AdminPage padding="var(--ws-panel-padding)" scrollable={false}>
      <div className="ws-fullscreen-editor-root ws-ml-book-editor-root flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-surface">
        {/* Topbar: one C1 workspace bar, 56px tall */}
        <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-[var(--ws-color-border-secondary)] bg-surface px-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleBack}
            className="h-8 gap-1.5 px-2.5 text-sm text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回
          </Button>
          <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <BookOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <h1 className="truncate text-sm font-semibold text-text-base">ML 学习书编辑器</h1>
            <span className="ws-editor-detail hidden truncate text-xs text-text-tertiary sm:inline tabular-nums">
              {bookTitle} · {chapters.length} 章 · {enabledCount} 启用
            </span>
          </div>
          <div className="ws-editor-actions flex shrink-0 items-center gap-2">
            <Badge variant="neutral" className="ws-book-active-chapter max-w-56 gap-1 truncate font-normal">
              <Eye className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{activeChapterLabel}</span>
            </Badge>
            <span
              aria-live="polite"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${saveStateClass}`}
            >
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${saveDotClass}`} />
              {saving ? "保存中" : isDirty ? "未保存" : "已保存"}
            </span>
            <div
              role="group"
              aria-label="编辑视图模式"
              className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5"
            >
              {VIEW_MODES.map(({ key, label, icon: ModeIcon }) => {
                const active = editMode === key;
                return (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-pressed={active}
                    onClick={() => setEditMode(key)}
                    className={`gap-1.5 rounded-md px-2.5 text-sm ${
                      active
                        ? "bg-surface font-medium text-primary shadow-sm hover:bg-surface"
                        : "text-text-secondary hover:bg-transparent hover:text-text-base"
                    }`}
                  >
                    <ModeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {label}
                  </Button>
                );
              })}
            </div>
            <Button
              size="sm"
              onClick={() => void saveChapter()}
              disabled={saving || loading || !bookId}
              title="保存 (Ctrl/Cmd + S)"
              className="gap-1.5 px-3"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {saving ? "保存中..." : "保存"}
            </Button>
          </div>
        </header>

        {/* Three-Column Layout */}
        {loading ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            正在加载学习书章节...
          </div>
        ) : (
          <div className="ws-book-editor-grid grid min-h-0 flex-1 lg:grid-cols-[240px_minmax(0,1fr)_272px]">
            {/* Left: Chapter List */}
            <div className="ws-book-editor-aside min-h-0 min-w-0">
              <ChapterList
                chapters={chapters}
                activeSlug={activeSlug}
                onSelectChapter={handleSelectChapter}
                onDeleteChapter={deleteChapter}
                onToggleChapter={toggleChapter}
                onReorder={handleReorder}
                onNewChapter={handleNewChapter}
              />
            </div>

            {/* Center: Markdown Editor */}
            <div className="ws-editor-panel flex min-h-0 min-w-0 flex-col">
              {/* Formatting toolbar */}
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-1.5">
                <span className="text-xs font-medium text-text-tertiary">快捷插入</span>
                <div className="flex items-center gap-0.5" role="group" aria-label="Markdown 快捷格式">
                  {FORMAT_ACTIONS.map(({ icon: FormatIcon, action, title }) => (
                    <Button
                      key={title}
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-text-secondary hover:bg-surface hover:text-text-base"
                      title={title}
                      aria-label={title}
                      onClick={() => insertSnippet(action)}
                    >
                      <FormatIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ))}
                </div>
                <span className="ml-auto text-xs text-text-tertiary tabular-nums">
                  {markdownLength} 字 · 约 {readingMinutes} 分钟
                </span>
              </div>

              {isNewChapter && (
                <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--ws-color-border-secondary)] bg-primary-soft px-3 py-1.5 text-xs font-medium text-primary">
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  新建章节草稿 · 填写右侧「章节设置」后点击保存
                </div>
              )}

              {/* Editor Body */}
              <div className={`ws-book-editor-body flex min-h-0 flex-1 ${editMode === "split" ? "flex-col xl:flex-row" : "flex-col"}`}>
                {showEditor && (
                  <div className={editMode === "split" ? "flex min-h-0 flex-1 flex-col xl:w-1/2" : "flex min-h-0 flex-1 flex-col"}>
                    <div className="flex min-h-72 flex-1 overflow-hidden">
                      <LineNumberedMarkdownTextArea
                        id="ml-book-editor-textarea"
                        value={editedChapter.markdown ?? ""}
                        onChange={(text) => setEditedChapter((prev) => ({ ...prev, markdown: text }))}
                        placeholder="输入章节 Markdown 内容，支持 GFM、LaTeX 公式、代码块..."
                      />
                    </div>
                    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-xs text-text-tertiary tabular-nums">
                      <div className="flex items-center gap-3">
                        <span>{markdownLength} 字</span>
                        <span>预计 {readingMinutes} 分钟阅读</span>
                      </div>
                      <span>支持 GFM · LaTeX</span>
                    </div>
                  </div>
                )}

                {/* Preview mode - renders with react-markdown + GFM + KaTeX */}
                {showPreview && (
                  <div className={editMode === "split" ? "flex min-h-0 flex-1 flex-col border-t border-[var(--ws-color-border-secondary)] bg-surface xl:w-1/2 xl:border-l xl:border-t-0" : "flex min-h-0 flex-1 flex-col bg-surface"}>
                    <div className="min-h-0 flex-1 overflow-auto px-6 py-5">
                      {editedChapter.markdown ? (
                        <div className="ws-markdown text-sm leading-7 text-text-base">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[rehypeKatex]}
                          >
                            {editedChapter.markdown}
                          </ReactMarkdown>
                        </div>
                      ) : (
                        <div className="flex h-full min-h-52 items-center justify-center rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-6 text-center text-sm text-text-tertiary">
                          {isNewChapter
                            ? "新章节还没有正文，在左侧编辑器中输入内容后此处将实时预览"
                            : "在编辑器中输入内容后，此处将实时预览"}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Metadata Panel */}
            <div className="ws-book-editor-aside min-h-0 min-w-0">
              <MetadataPanel
                chapter={editedChapter}
                allChapters={chapters}
                onChange={setEditedChapter}
              />
            </div>
          </div>
        )}
      </div>
    </AdminPage>
  );
};

export default MlBookEditor;
