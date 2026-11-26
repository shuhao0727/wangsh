import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ConfirmDialog } from "@/components/Common/ConfirmDialog";
import { showMessage } from "@/lib/toast";
import {
  AlertCircle,
  ArrowLeft,
  Braces,
  Code,
  Eye,
  FileJson,
  GripVertical,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";

type SectionKey = "roadmap" | "knowledge" | "experiments" | "tools" | "resources";

const SECTION_LABELS: Record<SectionKey, string> = {
  roadmap: "学习路线",
  knowledge: "知识体系",
  experiments: "动手实验",
  tools: "工具生态",
  resources: "学习资源",
};

interface TabItem {
  _dbId?: number;
  section_key: string;
  item_key: string;
  title: string;
  content: any;
  sort_order: number;
}

const TabEditorPage: React.FC = () => {
  const navigate = useNavigate();
  const { moduleKey, section } = useParams<{ moduleKey: string; section: string }>();
  const mk = moduleKey ?? "ml";
  const sec = (section ?? "roadmap") as SectionKey;

  const [items, setItems] = useState<TabItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [editJson, setEditJson] = useState("{}");
  const [jsonError, setJsonError] = useState("");
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<"edit" | "preview">("edit");
  const [loadError, setLoadError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<TabItem | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [newItemKey, setNewItemKey] = useState("");
  const [newItemTitle, setNewItemTitle] = useState("");
  const [addItemError, setAddItemError] = useState("");
  const loadRequestRef = useRef(0);
  const scopeGenerationRef = useRef(0);

  // Load data
  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const url = sec === "roadmap"
        ? `/api/v1/learning/content/${mk}?section=${sec}`
        : `/api/v1/learning/content/${mk}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`加载失败: ${res.status}`);
      }
      const data = await res.json();
      const filtered = (Array.isArray(data) ? data : []).filter((d: any) => d.section_key === sec);
      const sorted = filtered.sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      if (requestId !== loadRequestRef.current) return;
      setItems(sorted.map((d: any) => ({
        _dbId: d.id,
        section_key: d.section_key,
        item_key: d.item_key,
        title: d.title,
        content: d.content,
        sort_order: d.sort_order ?? 0,
      })));
      setSelectedIdx(0);
      setEditJson(JSON.stringify(sorted[0]?.content ?? {}, null, 2));
      setJsonError("");
    } catch (error) {
      if (requestId !== loadRequestRef.current) return;
      const message = error instanceof Error ? error.message : "加载失败";
      setItems([]);
      setLoadError(message);
      showMessage.error(message);
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [mk, sec]);

  useEffect(() => {
    scopeGenerationRef.current += 1;
    void load();
    return () => {
      scopeGenerationRef.current += 1;
      loadRequestRef.current += 1;
    };
  }, [load]);

  const selectedItem = items[selectedIdx];

  // Switch item
  const selectItem = (idx: number) => {
    setSelectedIdx(idx);
    setEditJson(JSON.stringify(items[idx]?.content ?? {}, null, 2));
    setJsonError("");
  };

  // Validate JSON
  const handleJsonChange = (val: string) => {
    setEditJson(val);
    try {
      JSON.parse(val);
      setJsonError("");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      setJsonError(detail ? `JSON 格式错误：${detail}` : "JSON 格式错误");
    }
  };

  const formatJson = () => {
    if (jsonError) return;
    try {
      setEditJson(JSON.stringify(JSON.parse(editJson), null, 2));
    } catch {
      setJsonError("JSON 格式错误");
    }
  };

  // Save current item
  const saveItem = useCallback(async () => {
    if (jsonError) {
      showMessage.error("请先修正 JSON 错误");
      return;
    }
    const item = items[selectedIdx];
    if (!item) return;
    const scopeGeneration = scopeGenerationRef.current;
    setSaving(true);
    try {
      const content = JSON.parse(editJson);
      const res = await fetch(`/api/v1/learning/content/${mk}/${sec}/${encodeURIComponent(item.item_key)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: content.name || content.label || content.title || item.item_key,
          summary: content.description || content.data || content.summary || "",
          content,
          tags: [],
          difficulty: content.difficulty || "",
          sort_order: item.sort_order,
          enabled: true,
          source_type: "admin",
          section_key: sec,
          item_key: item.item_key,
        }),
        credentials: "include",
      });
      if (res.ok) {
        showMessage.success("保存成功");
        if (scopeGeneration === scopeGenerationRef.current) {
          await load();
        }
      } else {
        showMessage.error(`保存失败: ${res.status}`);
      }
    } catch (e: any) {
      showMessage.error(`保存失败: ${e.message}`);
    }
    setSaving(false);
  }, [editJson, items, jsonError, load, mk, sec, selectedIdx]);

  // Ctrl+S / Cmd+S 快捷保存
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!saving && !jsonError && selectedItem) {
          void saveItem();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [jsonError, saveItem, saving, selectedItem]);

  // Delete item
  const requestDeleteItem = (idx: number) => {
    const item = items[idx];
    if (!item?._dbId) return;
    setDeleteTarget(item);
  };

  const executeDeleteItem = async (item: TabItem) => {
    const scopeGeneration = scopeGenerationRef.current;
    try {
      const res = await fetch(`/api/v1/learning/content/${mk}/${sec}/${encodeURIComponent(item.item_key)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(`删除失败: ${res.status}`);
      }
      showMessage.success("已删除");
      if (scopeGeneration === scopeGenerationRef.current) {
        await load();
      }
    } catch (error) {
      showMessage.error(error instanceof Error ? error.message : "删除失败");
    }
  };

  // Add new item
  const addItem = () => {
    setNewItemKey("");
    setNewItemTitle("");
    setAddItemError("");
    setAddDialogOpen(true);
  };

  const handleConfirmAddItem = (event: React.FormEvent) => {
    event.preventDefault();
    const key = newItemKey.trim();
    if (!key) {
      setAddItemError("请输入 item_key（英文标识）");
      return;
    }
    if (items.some((it) => it.item_key === key)) {
      setAddItemError(`标识 "${key}" 已存在，请更换`);
      return;
    }
    const title = newItemTitle.trim() || key;
    const newItems = [
      ...items,
      {
        section_key: sec,
        item_key: key,
        title,
        content: { name: title },
        sort_order: items.length,
      },
    ];
    setItems(newItems);
    setSelectedIdx(newItems.length - 1);
    setEditJson(JSON.stringify({ name: title }, null, 2));
    setJsonError("");
    setViewMode("edit");
    setAddDialogOpen(false);
  };

  const sectionLabel = SECTION_LABELS[sec] || sec;
  const moduleLabel = mk === "ml" ? "机器学习" : mk === "ai" ? "人工智能" : "智能体";

  const savedJsonSnapshot = useMemo(
    () => JSON.stringify(selectedItem?.content ?? {}, null, 2),
    [selectedItem],
  );
  const isDirty = Boolean(selectedItem && (!selectedItem._dbId || editJson !== savedJsonSnapshot));

  const lineCount = useMemo(
    () => (editJson ? editJson.split("\n").length : 0),
    [editJson],
  );
  const charCount = editJson.length;

  const previewJson = useMemo(() => {
    if (!selectedItem) return "{}";
    if (!jsonError) {
      try {
        return JSON.stringify(JSON.parse(editJson), null, 2);
      } catch {
        // fall through to saved content
      }
    }
    return savedJsonSnapshot;
  }, [editJson, jsonError, savedJsonSnapshot, selectedItem]);

  return (
    <div className="ws-fullscreen-editor-root ws-tab-editor flex h-full min-h-0 flex-col bg-[var(--ws-color-surface)]">
      {/* Toolbar */}
      <header className="ws-editor-toolbar flex shrink-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate("/admin/it-technology")}
          className="gap-1.5 text-sm text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          返回
        </Button>

        <span
          aria-hidden="true"
          className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]"
        />

        <div className="ws-editor-context flex min-w-0 items-center gap-2 text-sm">
          <span className="inline-flex shrink-0 items-center rounded-md bg-[var(--ws-color-primary-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-primary)]">
            {moduleLabel}
          </span>
          <span className="inline-flex shrink-0 items-center rounded-md bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-text-secondary)]">
            {sectionLabel}
          </span>
          <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
            {items.length} 项
          </span>
        </div>

        {!loading && !loadError && selectedItem && (
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${
              jsonError
                ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                : saving
                  ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                  : isDirty
                    ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                    : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                jsonError
                  ? "bg-[var(--ws-color-error)]"
                  : saving
                    ? "bg-[var(--ws-color-primary)]"
                    : isDirty
                      ? "bg-[var(--ws-color-warning)]"
                      : "bg-[var(--ws-color-success)]"
              }`}
            />
            {jsonError ? "JSON 有误" : saving ? "保存中" : isDirty ? "未保存" : "已保存"}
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
              aria-pressed={viewMode === "edit"}
              onClick={() => setViewMode("edit")}
              className={`gap-1.5 rounded-md px-2.5 text-sm ${
                viewMode === "edit"
                  ? "bg-[var(--ws-color-surface)] font-medium text-[var(--ws-color-primary)] shadow-sm hover:bg-[var(--ws-color-surface)]"
                  : "text-[var(--ws-color-text-secondary)] hover:bg-transparent hover:text-[var(--ws-color-text)]"
              }`}
            >
              <Code className="h-3.5 w-3.5" aria-hidden="true" />
              编辑
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={viewMode === "preview"}
              onClick={() => setViewMode("preview")}
              className={`gap-1.5 rounded-md px-2.5 text-sm ${
                viewMode === "preview"
                  ? "bg-[var(--ws-color-surface)] font-medium text-[var(--ws-color-primary)] shadow-sm hover:bg-[var(--ws-color-surface)]"
                  : "text-[var(--ws-color-text-secondary)] hover:bg-transparent hover:text-[var(--ws-color-text)]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              预览
            </Button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={addItem}
            disabled={loading}
            className="gap-1.5 border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 text-sm text-[var(--ws-color-text)] hover:bg-[var(--ws-color-hover-bg)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            新建
          </Button>

          <Button
            size="sm"
            onClick={() => void saveItem()}
            disabled={saving || !!jsonError || !selectedItem}
            className="gap-1.5 px-3 text-sm"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? "保存中..." : "保存"}
          </Button>
        </div>
      </header>

      {loading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-[var(--ws-color-surface)] px-4 text-sm text-[var(--ws-color-text-secondary)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--ws-color-primary)]" aria-hidden="true" />
          <span>正在加载{sectionLabel}内容...</span>
        </div>
      ) : loadError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-[var(--ws-color-surface)] px-4 text-center text-sm text-[var(--ws-color-text-secondary)]">
          <AlertCircle className="h-8 w-8 text-[var(--ws-color-error)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--ws-color-text)]">{loadError}</p>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/admin/it-technology")}
              className="gap-1.5 text-sm text-[var(--ws-color-text-secondary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              返回
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void load()}
              className="gap-1.5 border-[var(--ws-color-border-secondary)] text-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              重新加载
            </Button>
          </div>
        </div>
      ) : (
        <div className="ws-tab-editor-body flex min-h-0 flex-1 bg-[var(--ws-color-surface)]">
          {/* Item list */}
          <aside
            aria-label="条目列表"
            className="ws-editor-sidebar flex shrink-0 flex-col border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] min-[721px]:w-[17rem] lg:w-[18.5rem]"
          >
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3">
              <span className="text-xs font-medium text-[var(--ws-color-text-secondary)]">
                条目列表
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                  {items.length}
                </span>
                <button
                  type="button"
                  onClick={addItem}
                  aria-label="新建条目"
                  title="新建条目"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ws-color-text-secondary)] transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-primary)]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <ScrollArea className="min-h-0 flex-1">
              {items.length === 0 ? (
                <div className="px-3 py-8 text-center text-xs text-[var(--ws-color-text-tertiary)]">
                  暂无条目
                </div>
              ) : (
                <div className="flex flex-col gap-0.5 p-1.5">
                  {items.map((item, i) => {
                    const isSelected = i === selectedIdx;
                    return (
                      <div
                        key={item.item_key || i}
                        role="button"
                        tabIndex={0}
                        aria-current={isSelected ? "true" : undefined}
                        onClick={() => selectItem(i)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            selectItem(i);
                          }
                        }}
                        className={`group flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ws-color-focus-ring)] ${
                          isSelected
                            ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                        }`}
                      >
                        <GripVertical
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected
                              ? "text-[var(--ws-color-primary)]"
                              : "text-[var(--ws-color-text-tertiary)]"
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className={`truncate text-sm leading-5 ${isSelected ? "font-medium text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text)]"}`}>
                            {item.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span
                              className={`truncate font-mono text-xs ${
                                isSelected
                                  ? "text-[var(--ws-color-primary)]"
                                  : "text-[var(--ws-color-text-tertiary)]"
                              }`}
                            >
                              {item.item_key}
                            </span>
                            {!item._dbId && (
                              <span className="shrink-0 rounded bg-[var(--ws-color-warning-soft)] px-1.5 py-0 text-xs font-medium text-[var(--ws-color-warning)]">
                                新建
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`删除 ${item.title}`}
                          title={item._dbId ? `删除 ${item.title}` : "尚未保存"}
                          disabled={!item._dbId}
                          onClick={(e) => {
                            e.stopPropagation();
                            requestDeleteItem(i);
                          }}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--ws-color-text-tertiary)] transition-colors hover:bg-[var(--ws-color-error-soft)] hover:text-[var(--ws-color-error)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </aside>

          {/* Editor / Preview */}
          <section
            aria-label={viewMode === "preview" ? "JSON 预览区" : "JSON 编辑区"}
            className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--ws-color-surface)]"
          >
            {!selectedItem ? (
              <>
                <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4 text-xs text-[var(--ws-color-text-secondary)]">
                  <span className="font-medium text-[var(--ws-color-text-secondary)]">
                    {sectionLabel} · 配置详情
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                    未选择条目
                  </span>
                </div>
                <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]">
                  <FileJson className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[var(--ws-color-text)]">
                    暂无{sectionLabel}内容
                  </p>
                  <p className="text-xs text-[var(--ws-color-text-tertiary)]">
                    点击下方按钮创建第一条 {sectionLabel} 配置项
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={addItem}
                  className="mt-1 gap-1.5 border-[var(--ws-color-border-secondary)] text-sm"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  新建条目
                </Button>
                </div>
              </>
            ) : (
              <>
                {/* Item meta bar */}
                <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 text-[var(--ws-color-text-tertiary)]">item_key</span>
                    <code className="truncate rounded bg-[var(--ws-color-surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--ws-color-text)] border border-[var(--ws-color-border-secondary)]">
                      {selectedItem.item_key || "—"}
                    </code>
                    <span
                      aria-hidden="true"
                      className="h-3 w-px shrink-0 bg-[var(--ws-color-border-secondary)]"
                    />
                    <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                      #{selectedItem.sort_order}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    {viewMode === "edit" && (
                      <button
                        type="button"
                        onClick={formatJson}
                        disabled={!!jsonError}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-[var(--ws-color-text-secondary)] transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Braces className="h-3.5 w-3.5" aria-hidden="true" />
                        格式化
                      </button>
                    )}
                    <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                      {lineCount} 行 · {charCount} 字符
                    </span>
                  </div>
                </div>

                {/* JSON validation banner */}
                {jsonError && (
                  <div
                    role="alert"
                    className="flex shrink-0 items-center gap-2 border-b border-l-[3px] border-b-[var(--ws-color-border-secondary)] border-l-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] px-4 py-2 text-xs text-[var(--ws-color-error)]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate font-medium">{jsonError}</span>
                  </div>
                )}

                {viewMode === "preview" ? (
                  <div className="min-h-0 flex-1 overflow-auto bg-[var(--ws-color-surface-2)] p-5">
                    <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <pre className="whitespace-pre-wrap break-words font-mono text-sm leading-relaxed text-[var(--ws-color-text)]">
                        {previewJson}
                      </pre>
                    </div>
                  </div>
                ) : (
                  <textarea
                    value={editJson}
                    onChange={(e) => handleJsonChange(e.target.value)}
                    aria-label="内容 JSON"
                    className="ws-editor-textarea min-h-0 flex-1 w-full resize-none border-0 bg-[var(--ws-color-surface)] p-5 font-mono text-sm leading-relaxed text-[var(--ws-color-text)] outline-none placeholder:text-[var(--ws-color-text-tertiary)]"
                    placeholder='{ "name": "项目名称", ... }'
                    spellCheck={false}
                  />
                )}
              </>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="确认删除条目"
        description={`确定要删除条目「${deleteTarget?.title || ""}」吗？此操作不可恢复。`}
        confirmText="删除"
        variant="destructive"
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) void executeDeleteItem(target);
        }}
      />

      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>新建条目</DialogTitle>
            <DialogDescription>
              为「{moduleLabel} · {sectionLabel}」添加一条新内容草稿，保存后将同步到数据库。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmAddItem} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="tab-editor-item-key">英文标识（item_key）</Label>
              <Input
                id="tab-editor-item-key"
                value={newItemKey}
                onChange={(e) => {
                  setNewItemKey(e.target.value);
                  if (addItemError) setAddItemError("");
                }}
                placeholder="例如：prompt-basics"
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tab-editor-item-title">标题（选填，留空默认同标识）</Label>
              <Input
                id="tab-editor-item-title"
                value={newItemTitle}
                onChange={(e) => setNewItemTitle(e.target.value)}
                placeholder="例如：提示词工程基础"
              />
            </div>
            {addItemError && (
              <p className="text-xs text-[var(--ws-color-error)]" role="alert">
                {addItemError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setAddDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" size="sm">
                创建条目
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default TabEditorPage;
