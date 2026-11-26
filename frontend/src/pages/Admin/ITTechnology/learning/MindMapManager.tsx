/**
 * 思维导图管理器 — 我的导图 + 导图广场
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import EmptyState from "@components/Common/EmptyState";
import { Loader2, Plus, Pencil, Eye, Trash2, Globe, ArrowLeft, BookOpen, Search, X, RefreshCw } from "lucide-react";
import { showMessage } from "@/lib/toast";
import {
  isMindmapEditorRuntimeAvailable,
  MINDMAP_EDITOR_UNAVAILABLE_MESSAGE,
} from "@/lib/mindmapRuntime";
import MindMapViewer from "@/features/it-technology/learning/MindMapViewer";
import MindMapEditorLib from "./MindMapEditorLib";

type MindmapItem = {
  id: number;
  title: string;
  content: { markdown?: string };
  owner_id: number | null;
  created_at: string;
  updated_at: string;
  module_key: string;
};

const API_BASE = "/api/v1/learning/mindmaps";

type MindMapManagerProps = {
  embedded?: boolean;
};

const MindMapManager: React.FC<MindMapManagerProps> = ({ embedded = false }) => {
  const runtimeAvailable = isMindmapEditorRuntimeAvailable();
  const [tab, setTab] = useState("my");
  const [keyword, setKeyword] = useState("");
  const [myMaps, setMyMaps] = useState<MindmapItem[]>([]);
  const [pubMaps, setPubMaps] = useState<MindmapItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // 新建弹窗
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);

  // 编辑
  const [editing, setEditing] = useState<MindmapItem | null>(null);

  // 删除确认
  const [deleteTarget, setDeleteTarget] = useState<MindmapItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  const fetchMy = useCallback(async () => {
    const res = await fetch(API_BASE + "/my", { credentials: "include" });
    if (!res.ok) throw new Error(`Failed to load personal mindmaps: ${res.status}`);
    setMyMaps(await res.json());
  }, []);

  const fetchPub = useCallback(async () => {
    const res = await fetch(API_BASE, { credentials: "include" });
    if (!res.ok) throw new Error(`Failed to load public mindmaps: ${res.status}`);
    setPubMaps(await res.json());
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      await Promise.all([fetchMy(), fetchPub()]);
    } catch {
      setLoadError(true);
      showMessage.error("加载思维导图失败");
    } finally {
      setLoading(false);
    }
  }, [fetchMy, fetchPub]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const requestCreate = () => {
    if (!runtimeAvailable) {
      showMessage.warning(MINDMAP_EDITOR_UNAVAILABLE_MESSAGE);
      return;
    }
    setCreateOpen(true);
  };

  const handleCreate = async () => {
    if (creating) return;
    if (!runtimeAvailable) {
      showMessage.warning(MINDMAP_EDITOR_UNAVAILABLE_MESSAGE);
      return;
    }
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const res = await fetch(API_BASE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ title: newTitle.trim(), content: { markdown: `# ${newTitle.trim()}\n` } }),
      });
      if (res.ok) {
        showMessage.success("创建成功");
        setCreateOpen(false);
        setNewTitle("");
        const item = await res.json();
        setEditing(item);
        await fetchMy();
      } else {
        showMessage.error("创建失败");
      }
    } catch {
      showMessage.error("创建失败");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      const res = await fetch(`${API_BASE}/${id}`, { method: "DELETE", credentials: "include" });
      if (res.ok) {
        showMessage.success("已删除");
        setDeleteTarget(null);
        await Promise.all([fetchMy(), fetchPub()]);
      } else {
        showMessage.error("删除失败");
      }
    } catch {
      showMessage.error("删除失败");
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const handlePublish = async (item: MindmapItem) => {
    try {
      const res = await fetch(`${API_BASE}/${item.id}/publish`, {
        method: "PATCH",
        credentials: "include",
      });
      if (res.ok) {
        showMessage.success(item.owner_id === null ? "已取消发布" : "已发布到广场");
        await Promise.all([fetchMy(), fetchPub()]);
      } else {
        showMessage.error("操作失败");
      }
    } catch {
      showMessage.error("操作失败");
    }
  };

  const handleSaved = async () => {
    setEditing(null);
    await Promise.all([fetchMy(), fetchPub()]);
  };

  const openMindmap = (item: MindmapItem) => {
    setEditing(item);
  };

  // 全屏编辑模式
  if (editing) {
    return (
      <MindMapEditorLib
        mindmapId={editing.id}
        initialTitle={editing.title}
        initialMarkdown={editing.content?.markdown || ""}
        onBack={handleSaved}
        onSaved={handleSaved}
      />
    );
  }

  const formatMapDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const countNodes = (md?: string) => {
    if (!md) return 1;
    const matches = md.match(/^#{1,6}\s+.+/gm);
    return matches ? matches.length : 1;
  };

  const kw = keyword.trim().toLowerCase();
  const filteredMyMaps = kw ? myMaps.filter((m) => m.title.toLowerCase().includes(kw)) : myMaps;
  const filteredPubMaps = kw ? pubMaps.filter((m) => m.title.toLowerCase().includes(kw)) : pubMaps;

  const renderCard = (item: MindmapItem, isMine: boolean) => {
    const nodeCount = countNodes(item.content?.markdown);
    return (
      <div
        key={item.id}
        className="group relative flex flex-col rounded-sm border border-[var(--ws-color-border-secondary)] bg-surface transition-colors duration-150 hover:border-[var(--ws-color-border-strong)] hover:bg-[var(--ws-color-hover-bg)]"
      >
        {/* 缩略预览 */}
        <div
          className="relative h-40 w-full cursor-pointer overflow-hidden rounded-t-sm border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2"
          onClick={() => openMindmap(item)}
        >
          <MindMapViewer markdown={item.content?.markdown || `# ${item.title}`} compact />
          <span className="pointer-events-none absolute right-2 top-2 rounded-sm bg-surface px-1.5 py-0.5 font-mono text-xs text-text-tertiary ring-1 ring-inset ring-[var(--ws-color-border-secondary)] tabular-nums">
            {nodeCount} 节点
          </span>
        </div>

        {/* 底部信息 */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => openMindmap(item)}
              className="block w-full truncate text-left text-sm font-medium text-text-base transition-colors hover:text-primary"
              title={item.title}
            >
              {item.title}
            </button>
            <p className="mt-0.5 font-mono text-xs text-text-tertiary tabular-nums">
              {formatMapDate(item.updated_at)}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 opacity-85 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            {isMine && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
                  onClick={() => openMindmap(item)}
                  title={runtimeAvailable ? "编辑" : "预览"}
                  aria-label={runtimeAvailable ? `编辑 ${item.title}` : `预览 ${item.title}`}
                >
                  {runtimeAvailable
                    ? <Pencil className="h-3.5 w-3.5" />
                    : <Eye className="h-3.5 w-3.5" />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-error-soft hover:text-destructive"
                  onClick={() => setDeleteTarget(item)}
                  title="删除"
                  aria-label={`删除 ${item.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
            {!isMine && (
              <Button
                variant="ghost"
                size="sm"
                className="h-[var(--ws-control-height-sm)] px-2 text-xs text-text-secondary hover:bg-primary-soft hover:text-primary"
                onClick={() => handlePublish(item)}
                title="从导图广场取消发布"
                aria-label={`取消发布 ${item.title}`}
              >
                <Globe className="h-3.5 w-3.5" />
                撤回
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-transparent">
      {/* 独立访问时显示头部；嵌入 IT 应用子视图时避免重复标题条 */}
      {!embedded && (
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--ws-color-border-secondary)] px-4 py-2.5">
          <Button
            variant="ghost"
            size="sm"
            className="h-[var(--ws-control-height-sm)] gap-1 px-2 text-text-secondary hover:text-text-base"
            onClick={() => window.history.back()}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />返回
          </Button>
          <span className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-text-base">思维导图管理</h2>
          <div className="ml-auto">
            <Button className="h-[var(--ws-control-height)] gap-1.5 text-sm" onClick={requestCreate}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />新建导图
            </Button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <Tabs value={tab} onValueChange={setTab} className="flex flex-1 min-h-0 flex-col overflow-hidden">
        <div className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] ${embedded ? "pb-0" : "px-4 pt-2"}`}>
          <TabsList className="h-10 gap-5 !border-b-0">
            <TabsTrigger value="my" className="gap-1.5">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>我的导图</span>
              <span className="font-mono text-xs text-text-tertiary tabular-nums">({myMaps.length})</span>
            </TabsTrigger>
            <TabsTrigger value="pub" className="gap-1.5">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>导图广场</span>
              <span className="font-mono text-xs text-text-tertiary tabular-nums">({pubMaps.length})</span>
            </TabsTrigger>
          </TabsList>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <div className="relative w-52 sm:w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary"
                aria-hidden="true"
              />
              <Input
                aria-label="搜索思维导图"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索导图标题..."
                className={
                  keyword
                    ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm"
                    : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm"
                }
              />
              {keyword ? (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setKeyword("")}
                  className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-[var(--ws-control-height)] gap-1.5 text-sm"
              onClick={() => void loadAll()}
              disabled={loading}
              aria-label="刷新思维导图"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              刷新
            </Button>
            {embedded && (
              <Button
                type="button"
                className="h-[var(--ws-control-height)] gap-1.5 text-sm"
                onClick={requestCreate}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />新建导图
              </Button>
            )}
          </div>
        </div>

        <TabsContent value="my" className={`flex-1 overflow-auto pt-4 outline-none ${embedded ? "pb-2" : "px-4 pb-4"}`}>
          {loading ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-text-tertiary" />
            </div>
          ) : loadError ? (
            <EmptyState
              variant="error"
              description="加载个人导图失败，请稍后重试"
              action={
                <Button variant="outline" size="sm" onClick={() => void loadAll()}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  重试
                </Button>
              }
            />
          ) : filteredMyMaps.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center text-text-tertiary">
              <BookOpen className="mb-2 h-7 w-7" />
              <p className="text-sm">{kw ? "没有匹配的个人导图" : "还没有导图，点击右上角「新建导图」开始创作"}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredMyMaps.map((m) => renderCard(m, true))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="pub" className={`flex-1 overflow-auto pt-4 outline-none ${embedded ? "pb-2" : "px-4 pb-4"}`}>
          {loading ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-text-tertiary" />
            </div>
          ) : loadError ? (
            <EmptyState
              variant="error"
              description="加载导图广场失败，请稍后重试"
              action={
                <Button variant="outline" size="sm" onClick={() => void loadAll()}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  重试
                </Button>
              }
            />
          ) : filteredPubMaps.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center text-text-tertiary">
              <Globe className="mb-2 h-7 w-7" />
              <p className="text-sm">{kw ? "没有匹配的广场导图" : "导图广场暂无内容"}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredPubMaps.map((m) => renderCard(m, false))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* 新建弹窗 */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>新建思维导图</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label htmlFor="mm-title">导图标题</Label>
            <Input
              id="mm-title"
              placeholder="例如：机器学习知识体系"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !creating && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleCreate();
                }
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              取消
            </Button>
            <Button onClick={() => void handleCreate()} disabled={creating || !newTitle.trim()}>
              {creating ? "创建中..." : "创建并编辑"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认 */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deletingRef.current) setDeleteTarget(null);
        }}
        title="确认删除"
        description={deleteTarget ? `确定要删除「${deleteTarget.title}」吗？此操作不可撤销。` : ""}
        confirmText="删除"
        variant="destructive"
        loading={deleting}
        onConfirm={async () => {
          if (deleteTarget) {
            await handleDelete(deleteTarget.id);
          }
        }}
      />
    </div>
  );
};

export default MindMapManager;
