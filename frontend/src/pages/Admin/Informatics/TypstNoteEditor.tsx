import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  FileCode2,
  FileText,
  FolderTree,
  List,
  Loader2,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { publicTypstNotesApi, typstCategoriesApi, typstNotesApi, typstStylesApi } from "@services";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import type { TypstAssetListItem, TypstCategoryListItem, TypstNote, TypstStyleListItem, TypstStyleResponse } from "@services";
import PdfCanvasVirtualViewer from "@components/Pdf/PdfCanvasVirtualViewer";
import LineNumberedTextArea from "./typst/LineNumberedTextArea";
import TypstSidebar from "./typst/TypstSidebar";
import TypstTocDrawer from "./typst/TypstTocDrawer";
import "./typstEditor.css";

type ViewMode = "split" | "edit" | "preview";

interface TocItem {
  level: number;
  text: string;
  offset: number;
}

const normalizePath = (p: string) => (p || "").replace(/\\/g, "/").replace(/^\/+/, "").trim();

const getSavedContent = (note: TypstNote | null) =>
  note?.files?.[note.entry_path || "main.typ"] ?? note?.content_typst ?? "";

const ensureDefaultStyleImport = (source: string) => {
  let s = source || "";
  const hasImport = /#import\s+['"]style\/my_style\.typ['"]/.test(s);
  if (!hasImport) {
    s = `#import "style/my_style.typ":my_style\n${s}`;
  }
  
  if (!/#show:\s*my_style/.test(s)) {
    // 找到 import 行，在它后面插入 show 规则
    const lines = s.split('\n');
    const importIdx = lines.findIndex(l => /#import\s+['"]style\/my_style\.typ['"]/.test(l));
    if (importIdx !== -1) {
      lines.splice(importIdx + 1, 0, '#show: my_style');
      s = lines.join('\n');
    } else {
      // 如果没找到 import（理论上前面已经加了），就加在最前面
      s = `#show: my_style\n${s}`;
    }
  }
  return s;
};

const TypstNoteEditorInner: React.FC<{
  note: TypstNote | null;
  isCreateMode: boolean;
  onCreated: (note: TypstNote) => void;
  onBack: () => void;
}> = ({ note, isCreateMode, onCreated }) => {
  const getErrMsg = (e: unknown, fallback: string): string => {
    const d = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
    if (typeof d === "string") return d;
    return (e as { message?: string })?.message || fallback;
  };

  const [submitting, setSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [sideCollapsed, setSideCollapsed] = useState(false);

  const [savedNote, setSavedNote] = useState(note);
  const [title, setTitle] = useState(note?.title || "");
  const [summary, setSummary] = useState(note?.summary || "");
  const [categoryPath, setCategoryPath] = useState(note?.category_path || "");
  const [published, setPublished] = useState(Boolean(note?.published));
  const [styleKey, setStyleKey] = useState(note?.style_key || "my_style");
  const noteId = note?.id;
  const entryPath = savedNote?.entry_path || "main.typ";
  const [content, setContent] = useState(() => getSavedContent(note));
  const [assetPrefix, setAssetPrefix] = useState<string>("images");
  const [assets, setAssets] = useState<TypstAssetListItem[]>([]);
  const [styleOptions, setStyleOptions] = useState<string[]>(["my_style"]);
  const [autoPreview, setAutoPreview] = useState(true);
  const [categoryOptions, setCategoryOptions] = useState<TypstCategoryListItem[]>([]);
  const [categoryManageOpen, setCategoryManageOpen] = useState(false);
  const [stylesManageOpen, setStylesManageOpen] = useState(false);
  const [styleList, setStyleList] = useState<TypstStyleListItem[]>([]);
  const [styleEditingKey, setStyleEditingKey] = useState<string>("my_style");
  const [styleEditing, setStyleEditing] = useState<TypstStyleResponse | null>(null);
  const [categoryDrafts, setCategoryDrafts] = useState<TypstCategoryListItem[]>([]);
  const [newCategoryPath, setNewCategoryPath] = useState("");
  const [styleDraft, setStyleDraft] = useState<TypstStyleResponse | null>(null);

  const toc: TocItem[] = savedNote?.toc ?? [];
  const [tocOpen, setTocOpen] = useState(false);
  const [assetSearch, setAssetSearch] = useState("");
  const [renderLoading, setRenderLoading] = useState(false);

  const [confirmState, setConfirmState] = useState<{ message: string; onOk: () => void } | null>(null);
  const [renderError, setRenderError] = useState<string>("");
  const [previewPdfData, setPreviewPdfData] = useState<Uint8Array | null>(null);
  const assetInputRef = useRef<HTMLInputElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const [previewRefreshSeq, setPreviewRefreshSeq] = useState(0);
  const editorRef = useRef<{ focus: () => void; getLineNumber: (offset: number) => number } | null>(null);

  useEffect(() => {
    setSavedNote(note);
    setTitle(note?.title || "");
    setSummary(note?.summary || "");
    setCategoryPath(note?.category_path || "");
    setPublished(Boolean(note?.published));
    setStyleKey(note?.style_key || "my_style");
    setContent(getSavedContent(note));
  }, [note]);

  useEffect(() => {
    setAssets([]);
    if (noteId) {
      typstNotesApi
        .listAssets(noteId)
        .then((res) => setAssets(res || []))
        .catch(() => {});
    }
  }, [noteId]);

  useEffect(() => {
    setPreviewPdfData(null);
    setRenderError("");
    setRenderLoading(false);
  }, [noteId]);

  useEffect(() => {
    publicTypstNotesApi
      .listStyles()
      .then((res) => setStyleOptions((res && res.length ? res : ["my_style"]).filter(Boolean)))
      .catch(() => setStyleOptions(["my_style"]));
  }, []);

  const refreshCategories = useCallback(async () => {
    try {
      const list = await typstCategoriesApi.list();
      setCategoryOptions(list || []);
    } catch {
      setCategoryOptions([]);
    }
  }, []);

  const refreshStyles = useCallback(async () => {
    try {
      const list = await typstStylesApi.list();
      setStyleList(list || []);
    } catch {
      setStyleList([]);
    }
  }, []);

  useEffect(() => {
    void refreshCategories();
    void refreshStyles();
  }, [refreshCategories, refreshStyles]);

  useEffect(() => {
    if (!categoryManageOpen) return;
    setCategoryDrafts([...(categoryOptions || [])]);
    setNewCategoryPath("");
  }, [categoryManageOpen, categoryOptions]);

  useEffect(() => {
    if (!stylesManageOpen) return;
    setStyleDraft(styleEditing ? { ...styleEditing } : null);
  }, [stylesManageOpen, styleEditing]);

  const [canSplit, setCanSplit] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      const mql = window.matchMedia("(min-width: 62em)");
      setCanSplit(mql.matches);
      if (!mql.matches) setViewMode((mode) => mode === "split" ? "edit" : mode);
      const handler = (e: MediaQueryListEvent) => {
        setCanSplit(e.matches);
        if (!e.matches) setViewMode((mode) => mode === "split" ? "edit" : mode);
      };
      if (mql.addEventListener) {
        mql.addEventListener("change", handler);
        return () => mql.removeEventListener("change", handler);
      }
    }
  }, []);

  const refreshAssets = async (id = noteId) => {
    if (!id) return;
    setAssets((await typstNotesApi.listAssets(id)) || []);
  };

  const parseAxiosBlobError = useCallback(async (e: unknown) => {
    const blob = (e as { response?: { data?: unknown } })?.response?.data;
    if (blob instanceof Blob) {
      try {
        const text = await blob.text();
        try {
          const obj = JSON.parse(text);
          return String(obj?.detail || text);
        } catch {
          return String(text || "预览失败");
        }
      } catch {
        return "预览失败";
      }
    }
    return String((e as { message?: string })?.message || "预览失败");
  }, []);

  const previewVisible = viewMode !== "edit";
  const refreshPreview = () => setPreviewRefreshSeq((seq) => seq + 1);

  const switchViewMode = (next: ViewMode) => {
    if (next !== "edit" && !noteId) {
      showMessage.info("请先保存笔记再预览");
      return;
    }
    setViewMode(next);
  };

  const openPreview = () => {
    if (!previewVisible) switchViewMode(canSplit ? "split" : "preview");
    refreshPreview();
  };

  useEffect(() => {
    if (!noteId || !previewVisible) return;
    const controller = new AbortController();
    let retryTimer: number | undefined;
    const renderSaved = async () => {
      setRenderLoading(true);
      setRenderError("");
      try {
        const blob = await typstNotesApi.compilePdf(noteId, controller.signal);
        const data = new Uint8Array(await blob.arrayBuffer());
        if (!controller.signal.aborted) {
          setPreviewPdfData(data);
          setSavedNote((prev) =>
            prev && prev.id === noteId
              ? { ...prev, compiled_at: new Date().toISOString() }
              : prev,
          );
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if ((error as { response?: { status?: number } })?.response?.status === 429) {
          setRenderError("请求过于频繁，稍后将自动重试");
          retryTimer = window.setTimeout(renderSaved, 1600);
        } else {
          const message = await parseAxiosBlobError(error);
          if (!controller.signal.aborted) setRenderError(message);
        }
      } finally {
        if (!controller.signal.aborted) setRenderLoading(false);
      }
    };
    void renderSaved();
    return () => {
      controller.abort();
      window.clearTimeout(retryTimer);
    };
  }, [noteId, parseAxiosBlobError, previewRefreshSeq, previewVisible]);

  const buildCreatePayload = () => {
    const source = ensureDefaultStyleImport(content);
    return {
      title: title.trim() || "未命名",
      summary,
      category_path: categoryPath,
      published,
      style_key: styleKey || "my_style",
      entry_path: entryPath,
      files: { ...savedNote?.files, [entryPath]: source },
      toc,
      content_typst: source,
    };
  };

  const save = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      if (isCreateMode) {
        const created = await typstNotesApi.create(buildCreatePayload());
        showMessage.success("创建成功");
        onCreated(created);
      } else if (noteId && savedNote) {
        // GitHub may have published a new project after this editor was opened.
        const style = styleKey || "my_style";
        const changes = {
          ...(title !== savedNote.title ? { title: title.trim() || "未命名" } : {}),
          ...(summary !== (savedNote.summary || "") ? { summary } : {}),
          ...(categoryPath !== (savedNote.category_path || "") ? { category_path: categoryPath } : {}),
          ...(published !== Boolean(savedNote.published) ? { published } : {}),
          ...(style !== (savedNote.style_key || "my_style") ? { style_key: style } : {}),
          ...(content !== getSavedContent(savedNote) ? {
            entry_path: entryPath,
            files: { ...savedNote.files, [entryPath]: content },
            content_typst: content,
          } : {}),
        };
        if (Object.keys(changes).length) {
          const updated = await typstNotesApi.update(noteId, changes);
          setSavedNote(updated);
          // Adopt the server values without discarding edits made while saving.
          setTitle((current) => current === title ? updated.title : current);
          setSummary((current) => current === summary ? updated.summary || "" : current);
          setCategoryPath((current) => current === categoryPath ? updated.category_path || "" : current);
          setPublished((current) => current === published ? Boolean(updated.published) : current);
          setStyleKey((current) => current === styleKey ? updated.style_key || "my_style" : current);
          setContent((current) => current === content ? getSavedContent(updated) : current);
          showMessage.success("保存成功");
        }
        if (autoPreview) refreshPreview();
      }
    } catch (e: unknown) {
      showMessage.error(getErrMsg(e, "保存失败"));
    } finally {
      setSubmitting(false);
    }
  };

  const ensureSavedThen = async <T,>(fn: (id: number) => Promise<T>) => {
    if (!noteId && isCreateMode) {
      const created = await typstNotesApi.create(buildCreatePayload());
      onCreated(created);
      return fn(created.id);
    }
    if (!noteId) throw new Error("笔记未创建");
    return fn(noteId);
  };

  const uploadAssets = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setSubmitting(true);
    try {
      const id = await ensureSavedThen(async (id) => {
        const prefix = normalizePath(assetPrefix || "images");
        for (const f of Array.from(fileList)) {
          const p = prefix ? `${prefix}/${f.name}` : f.name;
          await typstNotesApi.uploadAsset(id, { path: p, file: f });
        }
        return id;
      });
      await refreshAssets(id);
      if (autoPreview) refreshPreview();
      showMessage.success("资源上传成功");
    } catch (e: unknown) {
      showMessage.error(getErrMsg(e, "上传失败"));
    } finally {
      setSubmitting(false);
      if (assetInputRef.current) assetInputRef.current.value = "";
    }
  };

  const deleteAsset = async (asset: TypstAssetListItem) => {
    if (!note?.id) return;
    setConfirmState({ message: `确认删除 ${asset.path}？`, onOk: async () => {
      await typstNotesApi.deleteAsset(note.id!, asset.id);
      await refreshAssets();
      if (autoPreview) refreshPreview();
      showMessage.success("已删除");
    }});
  };

  const renderEditor = () => (
    <LineNumberedTextArea
      textareaRef={editorRef}
      value={content}
      onChange={(v) => setContent(v)}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          void save();
        }
      }}
      placeholder="输入 Typst 内容…"
    />
  );

  const jumpToTocItem = (it: TocItem) => {
    const text = String(it?.text || "").trim();
    if (!text) return;
    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`^=+\\s*${escapeRegex(text)}\\s*$`);
    const lines = (String(content) || "").split("\n");
    let offset = 0;
    let foundAt = -1;
    for (const line of lines) {
      if (re.test(line.trim())) {
        foundAt = offset;
        break;
      }
      offset += line.length + 1;
    }
    if (foundAt < 0) {
      offset = 0;
      for (const line of lines) {
        const idx = line.indexOf(text);
        if (idx >= 0) {
          foundAt = offset + idx;
          break;
        }
        offset += line.length + 1;
      }
    }
    const ta: HTMLTextAreaElement | null =
      (editorRef.current as { resizableTextArea?: { textArea?: HTMLTextAreaElement } } | null)?.resizableTextArea?.textArea ?? null;
    if (!ta) return;
    if (foundAt >= 0) {
      ta.focus();
      ta.setSelectionRange(foundAt, foundAt);
    } else {
      showMessage.warning("未在正文中找到对应标题");
    }
    if (viewMode === "preview") {
      void switchViewMode("split");
    }
    setTocOpen(false);
  };

  const isDirty = savedNote
    ? title !== (savedNote.title || "") ||
      summary !== (savedNote.summary || "") ||
      categoryPath !== (savedNote.category_path || "") ||
      published !== Boolean(savedNote.published) ||
      (styleKey || "my_style") !== (savedNote.style_key || "my_style") ||
      content !== getSavedContent(savedNote)
    : Boolean(title.trim() || summary.trim() || categoryPath.trim() || content.trim());

  const lineCount = Math.max(1, (content || "").split("\n").length);

  const compileStatusBadge = (() => {
    if (renderLoading) {
      return (
        <Badge variant="info" className="gap-1 font-normal">
          <Loader2 className="h-3 w-3 animate-spin" />
          编译中
        </Badge>
      );
    }
    if (renderError) {
      return (
        <Badge variant="danger" className="gap-1 font-normal">
          <AlertCircle className="h-3 w-3" />
          编译失败
        </Badge>
      );
    }
    if (savedNote?.compiled_at || previewPdfData) {
      return (
        <Badge variant="success" className="font-normal">
          已编译
        </Badge>
      );
    }
    return (
      <Badge variant="neutral" className="font-normal">
        待编译
      </Badge>
    );
  })();

  const renderPreviewCanvas = () => (
    <div ref={previewScrollRef} className="typst-preview-box">
      {renderLoading ? (
        <div className="flex shrink-0 items-center justify-center gap-2 border-b border-border-secondary bg-surface px-3 py-2 text-xs text-text-secondary">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>正在编译 PDF 预览…</span>
        </div>
      ) : null}
      {renderError ? (
        <div className="p-3">
          <div
            role="alert"
            className="rounded-md border border-[color-mix(in_srgb,var(--ws-color-error)_20%,transparent)] border-l-2 border-l-destructive bg-surface p-3"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Typst 预览失败</span>
            </div>
            <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-[var(--ws-color-workspace-muted)] p-2.5 font-mono text-xs leading-relaxed text-text-secondary">
              {renderError}
            </pre>
          </div>
        </div>
      ) : null}
      {noteId && previewPdfData && !renderLoading ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-secondary bg-surface px-3 py-1.5 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                renderError ? "bg-warning" : "bg-primary",
              )}
            />
            {renderError ? "上一次成功预览" : "预览已保存版本"}
          </span>
          {isDirty ? (
            <span className="text-warning">有未保存改动，保存后刷新预览</span>
          ) : null}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 p-2">
        <PdfCanvasVirtualViewer data={previewPdfData} rootRef={previewScrollRef} />
        {!renderLoading && !renderError && !previewPdfData ? (
          <div className="flex h-full min-h-[16rem] flex-col items-center justify-center px-6 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-border-secondary bg-surface text-text-tertiary">
              <FileText className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-text-secondary">
              {noteId ? "暂无预览" : "请先保存笔记再预览"}
            </p>
            <p className="mt-1 text-xs text-text-tertiary">
              {noteId
                ? "点击下方按钮将当前已保存版本编译为 PDF 预览"
                : "首次保存后将自动生成 Typst 编译预览"}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 gap-1.5 bg-surface"
              onClick={openPreview}
              disabled={!note?.id}
            >
              <RefreshCw className="h-3.5 w-3.5" /> 刷新预览
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      <div className="typst-editor-page">
        <div className={`typst-editor-grid ${sideCollapsed ? "typst-editor-grid-collapsed" : ""}`}>
          <TypstSidebar
            sideCollapsed={sideCollapsed}
            submitting={submitting}
            noteId={note?.id}
            isCreateMode={isCreateMode}
            compiledAt={savedNote?.compiled_at}
            title={title}
            summary={summary}
            categoryPath={categoryPath}
            categoryOptions={categoryOptions}
            published={published}
            styleKey={styleKey}
            styleOptions={styleOptions}
            autoPreview={autoPreview}
            assetPrefix={assetPrefix}
            assets={assets}
            assetSearch={assetSearch}
            onOpenToc={() => setTocOpen(true)}
            onToggleCollapsed={() => setSideCollapsed((v) => !v)}
            onRefreshPreview={openPreview}
            onSave={save}
            onSetTitle={setTitle}
            onSetSummary={setSummary}
            onSetCategoryPath={setCategoryPath}
            onSetPublished={setPublished}
            onSetStyleKey={setStyleKey}
            onOpenStyleEditor={async () => {
              try {
                await refreshStyles();
                setStyleEditingKey(styleKey || "my_style");
                const s = await typstStylesApi.get(styleKey || "my_style");
                setStyleEditing(s);
                setStylesManageOpen(true);
              } catch (e: unknown) {
                showMessage.error(getErrMsg(e, "加载样式失败"));
              }
            }}
            onOpenCategoryManage={() => setCategoryManageOpen(true)}
            onAddCategory={async () => {
              const v = (categoryPath || "").trim();
              if (!v) return;
              try {
                await typstCategoriesApi.create({ path: v });
                await refreshCategories();
                showMessage.success("已添加分类");
              } catch (e: unknown) {
                showMessage.error(getErrMsg(e, "添加失败"));
              }
            }}
            onSetAutoPreview={setAutoPreview}
            onSetAssetPrefix={setAssetPrefix}
            onUploadClick={() => assetInputRef.current?.click()}
            onUploadFiles={(files) => uploadAssets(files)}
            onRefreshAssets={() => refreshAssets()}
            onDeleteAsset={(a) => deleteAsset(a)}
            onSetAssetSearch={setAssetSearch}
            assetInputRef={assetInputRef}
          />

          <div className="typst-editor-main">
            <div className="typst-editor-main-head">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-base">
                  <FileCode2 className="h-3.5 w-3.5 text-primary" />
                  内容
                </span>
                <span className="rounded border border-border-secondary bg-surface px-1.5 py-0.5 font-mono text-xs text-text-secondary">
                  {entryPath}
                </span>
                {compileStatusBadge}
                {isDirty ? (
                  <span className="inline-flex items-center gap-1 text-xs text-warning">
                    <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
                    未保存
                  </span>
                ) : null}
                {sideCollapsed ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 bg-surface px-2 text-xs"
                    onClick={() => setTocOpen(true)}
                  >
                    <List className="h-3.5 w-3.5" />
                    目录
                  </Button>
                ) : null}
              </div>

              <div
                role="group"
                aria-label="视图模式"
                className="inline-flex shrink-0 items-center rounded-md border border-border-secondary bg-surface p-0.5"
              >
                {canSplit ? (
                  <button
                    type="button"
                    aria-pressed={viewMode === "split"}
                    className={cn(
                      "rounded-sm px-2.5 py-0.5 text-xs leading-5 transition-colors",
                      viewMode === "split"
                        ? "bg-primary-soft font-medium text-primary"
                        : "text-text-secondary hover:text-text-base",
                    )}
                    onClick={() => switchViewMode("split")}
                  >
                    分屏
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-pressed={viewMode === "edit"}
                  className={cn(
                    "rounded-sm px-2.5 py-0.5 text-xs leading-5 transition-colors",
                    viewMode === "edit"
                      ? "bg-primary-soft font-medium text-primary"
                      : "text-text-secondary hover:text-text-base",
                  )}
                  onClick={() => switchViewMode("edit")}
                >
                  编辑
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "preview"}
                  className={cn(
                    "rounded-sm px-2.5 py-0.5 text-xs leading-5 transition-colors",
                    viewMode === "preview"
                      ? "bg-primary-soft font-medium text-primary"
                      : "text-text-secondary hover:text-text-base",
                  )}
                  onClick={() => switchViewMode("preview")}
                >
                  预览
                </button>
              </div>
            </div>

            <div className="typst-editor-workspace">
              <div className="typst-editor-content-row">
                {viewMode !== "preview" ? (
                  <div
                    className={cn(
                      "typst-editor-content-col",
                      viewMode === "split" && canSplit ? "shrink-0 grow-0 basis-5/12" : "flex-auto",
                    )}
                  >
                    <div className="typst-editor-panel">{renderEditor()}</div>
                  </div>
                ) : null}
                {viewMode !== "edit" ? (
                  <div
                    className={cn(
                      "typst-editor-content-col",
                      viewMode === "split" && canSplit ? "shrink-0 grow-0 basis-7/12" : "flex-auto",
                    )}
                  >
                    <div className="typst-editor-panel">{renderPreviewCanvas()}</div>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="typst-editor-footer">
              <div className="flex flex-wrap items-center gap-3 text-xs text-text-tertiary">
                <span className="font-mono tabular-nums text-text-secondary">
                  {lineCount} 行 · {content.length} 字
                </span>
                <span className="hidden border-l border-border-secondary pl-3 sm:inline">
                  按{" "}
                  <kbd className="rounded border border-border-secondary bg-[var(--ws-color-workspace-muted)] px-1.5 py-0.5 font-mono text-xs text-text-secondary">
                    Ctrl/⌘ + Enter
                  </kbd>{" "}
                  快捷保存
                </span>
              </div>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={openPreview}
                  disabled={!note?.id || renderLoading}
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", renderLoading && "animate-spin")} /> 刷新预览
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5 min-w-20"
                  disabled={submitting}
                  onClick={save}
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  保存
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <TypstTocDrawer
        open={tocOpen}
        toc={toc}
        onClose={() => setTocOpen(false)}
        onJump={jumpToTocItem}
      />

      <Dialog open={categoryManageOpen} onOpenChange={setCategoryManageOpen}>
        <DialogContent className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="shrink-0 border-b border-border-secondary px-5 py-4 text-left">
            <div className="flex items-center gap-2">
              <FolderTree className="h-4 w-4 text-primary" />
              <DialogTitle className="text-base font-semibold text-text-base">管理分类</DialogTitle>
            </div>
            <DialogDescription className="text-xs text-text-tertiary">
              使用斜杠分隔多级路径（例如：竞赛/CSP/基础），可调整显示排序。
            </DialogDescription>
          </DialogHeader>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-secondary bg-[var(--ws-color-workspace-muted)] px-5 py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 bg-surface"
              onClick={refreshCategories}
            >
              <RefreshCw className="h-3.5 w-3.5" /> 刷新
            </Button>
            <div className="flex flex-1 justify-end gap-2 sm:max-w-md">
              <Input
                value={newCategoryPath}
                onChange={(e) => setNewCategoryPath(e.target.value)}
                placeholder="例如：竞赛/CSP/基础"
                className="h-8 bg-surface text-sm"
              />
              <Button
                type="button"
                size="sm"
                className="shrink-0 gap-1.5"
                onClick={async () => {
                  const v = (newCategoryPath || "").trim();
                  if (!v) return;
                  try {
                    await typstCategoriesApi.create({ path: v });
                    showMessage.success("已添加");
                    await refreshCategories();
                    setNewCategoryPath("");
                    setCategoryDrafts([...(await typstCategoriesApi.list())]);
                  } catch (e: unknown) {
                    showMessage.error(getErrMsg(e, "添加失败"));
                  }
                }}
              >
                <Plus className="h-3.5 w-3.5" /> 添加
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border-secondary px-5 py-2">
            {categoryDrafts.map((c, idx) => (
              <div key={c.id} className="flex items-center gap-2 py-2.5">
                <Input
                  value={c.path}
                  className="h-8 text-sm"
                  onChange={(e) =>
                    setCategoryDrafts((prev) => {
                      const next = [...prev];
                      next[idx] = { ...next[idx], path: e.target.value };
                      return next;
                    })
                  }
                />
                <Input
                  value={String(c.sort_order ?? 0)}
                  onChange={(e) =>
                    setCategoryDrafts((prev) => {
                      const next = [...prev];
                      const n = Number(e.target.value);
                      next[idx] = { ...next[idx], sort_order: Number.isFinite(n) ? n : 0 };
                      return next;
                    })
                  }
                  className="h-8 w-24 shrink-0 tabular-nums text-sm"
                  placeholder="排序"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 gap-1"
                  onClick={async () => {
                    try {
                      await typstCategoriesApi.update(c.id, { path: c.path.trim(), sort_order: c.sort_order });
                      showMessage.success("已保存");
                      await refreshCategories();
                    } catch (e: unknown) {
                      showMessage.error(getErrMsg(e, "保存失败"));
                    }
                  }}
                >
                  <Save className="h-3.5 w-3.5" /> 保存
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 shrink-0 p-0 text-text-tertiary hover:bg-error-soft hover:text-destructive"
                  aria-label={`删除分类 ${c.path || c.id}`}
                  onClick={async () => {
                    try {
                      await typstCategoriesApi.remove(c.id);
                      showMessage.success("已删除");
                      await refreshCategories();
                      setCategoryDrafts((prev) => prev.filter((x) => x.id !== c.id));
                    } catch (e: unknown) {
                      showMessage.error(getErrMsg(e, "删除失败"));
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            {categoryDrafts.length === 0 ? (
              <div className="py-10 text-center text-sm text-text-tertiary">暂无分类</div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={stylesManageOpen} onOpenChange={setStylesManageOpen}>
        <DialogContent className="flex max-h-[88vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="shrink-0 border-b border-border-secondary px-5 py-4 text-left">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-primary" />
              <DialogTitle className="text-base font-semibold text-text-base">编辑样式</DialogTitle>
            </div>
            <DialogDescription className="text-xs text-text-tertiary">
              管理全局 Typst 样式模板源码，保存后可实时重新编译当前笔记预览。
            </DialogDescription>
          </DialogHeader>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border-secondary bg-[var(--ws-color-workspace-muted)] px-5 py-3">
            <Select
              value={styleEditingKey}
              onValueChange={(k) => {
                setStyleEditingKey(k);
                void (async () => {
                  try {
                    const s = await typstStylesApi.get(k);
                    setStyleEditing(s);
                    setStyleDraft({ ...s });
                  } catch (e: unknown) {
                    showMessage.error(getErrMsg(e, "加载失败"));
                  }
                })();
              }}
            >
              <SelectTrigger className="h-8 w-56 bg-surface text-sm">
                <SelectValue placeholder="选择样式" />
              </SelectTrigger>
              <SelectContent>
                {styleList.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {s.key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 bg-surface"
              onClick={async () => {
                await refreshStyles();
                try {
                  const s = await typstStylesApi.get(styleEditingKey);
                  setStyleEditing(s);
                  setStyleDraft({ ...s });
                } catch (e: unknown) {
                  showMessage.error(getErrMsg(e, "加载失败"));
                }
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> 刷新
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 bg-surface"
              onClick={async () => {
                try {
                  const s = await typstStylesApi.seedFromResource(styleEditingKey);
                  setStyleEditing(s);
                  setStyleDraft({ ...s });
                  await refreshStyles();
                  if (autoPreview) refreshPreview();
                  showMessage.success("已从资源重置");
                } catch (e: unknown) {
                  showMessage.error(getErrMsg(e, "重置失败"));
                }
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> 从资源重置
            </Button>
            <div className="flex-1" />
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={async () => {
                if (!styleDraft) return;
                try {
                  const s = await typstStylesApi.update(styleDraft.key, {
                    title: styleDraft.title,
                    sort_order: styleDraft.sort_order,
                    content: styleDraft.content,
                  });
                  setStyleEditing(s);
                  setStyleDraft({ ...s });
                  await refreshStyles();
                  const keys = await publicTypstNotesApi.listStyles();
                  setStyleOptions((keys && keys.length ? keys : ["my_style"]).filter(Boolean));
                  if (autoPreview) refreshPreview();
                  showMessage.success("已保存");
                } catch (e: unknown) {
                  showMessage.error(getErrMsg(e, "保存样式失败"));
                }
              }}
            >
              <Save className="h-3.5 w-3.5" /> 保存
            </Button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
            {styleDraft ? (
              <div className="flex gap-2.5">
                <Input
                  className="h-9 flex-1 text-sm"
                  value={styleDraft.title}
                  onChange={(e) => setStyleDraft((p) => (p ? { ...p, title: e.target.value } : p))}
                  placeholder="标题"
                />
                <Input
                  className="h-9 w-32 shrink-0 tabular-nums text-sm"
                  value={String(styleDraft.sort_order ?? 0)}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setStyleDraft((p) => (p ? { ...p, sort_order: Number.isFinite(n) ? n : 0 } : p));
                  }}
                  placeholder="排序"
                />
              </div>
            ) : null}

            <Textarea
              value={styleDraft?.content || ""}
              onChange={(e) => setStyleDraft((p) => (p ? { ...p, content: e.target.value } : p))}
              rows={18}
              spellCheck={false}
              className="min-h-[20rem] flex-1 font-mono text-xs leading-6"
            />
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => { if (!open) setConfirmState(null); }}
        title="确认操作"
        description={confirmState?.message ?? ""}
        confirmText="确认"
        variant="destructive"
        onConfirm={() => { confirmState?.onOk(); setConfirmState(null); }}
      />
    </>
  );
};

export default TypstNoteEditorInner;
