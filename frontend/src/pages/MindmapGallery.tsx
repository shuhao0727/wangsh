/**
 * 公共思维导图广场 + 我的导图
 * 编辑在新标签页打开 Demo，预览独立页面
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { ArrowLeft, Loader2, Globe, BookOpen, Plus, Pencil, Eye, Trash2, Search, X } from "lucide-react";
import { showMessage } from "@/lib/toast";
import {
  isMindmapEditorRuntimeAvailable,
  MINDMAP_EDITOR_UNAVAILABLE_MESSAGE,
} from "@/lib/mindmapRuntime";
import { useOptionalAuth } from "@hooks/useAuth";
import MindMapViewer from "@/features/it-technology/learning/MindMapViewer";
import { markdownToMindMapData } from "@/features/it-technology/learning/mindMapData";

type MindmapItem = {
  id: number; title: string; content: { markdown?: string }; updated_at: string;
};

const API_BASE = "/api/v1/learning/mindmaps";
const TOKEN_KEY = "ws_access_token";

function getToken(): string | null { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY); }
function authHeaders(): Record<string,string> {
  const t = getToken(); return t ? { Authorization: `Bearer ${t}` } : {};
}

const MindmapGallery: React.FC = () => {
  const navigate = useNavigate();
  const auth = useOptionalAuth();
  const canFetchPersonal = auth ? (!auth.isLoading && auth.isAuthenticated) : true;
  const [tab, setTab] = useState("pub");
  const [pubMaps, setPubMaps] = useState<MindmapItem[]>([]);
  const [myMaps, setMyMaps] = useState<MindmapItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [pubError, setPubError] = useState("");
  const [myError, setMyError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const refreshRequestRef = useRef(0);

  const handleBack = useCallback(() => {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    navigate("/it-technology");
  }, [navigate]);

  const fetchPub = useCallback(async () => {
    const res = await fetch(API_BASE, { credentials: "include" });
    if (!res.ok) throw new Error(`Failed to load public mindmaps: ${res.status}`);
    const data = await res.json();
    return (Array.isArray(data) ? data : []) as MindmapItem[];
  }, []);

  const fetchMy = useCallback(async () => {
    if (!canFetchPersonal) return null;
    const res = await fetch(API_BASE + "/my", {
      headers: authHeaders(),
      credentials: "include",
    });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`Failed to load personal mindmaps: ${res.status}`);
    const data = await res.json();
    return (Array.isArray(data) ? data : []) as MindmapItem[];
  }, [canFetchPersonal]);

  const refreshMaps = useCallback(async (showLoading = false) => {
    const requestId = ++refreshRequestRef.current;
    setPubError("");
    setMyError("");
    if (showLoading) setLoading(true);

    try {
      const [publicResult, myResult] = await Promise.allSettled([
        fetchPub(),
        fetchMy(),
      ]);
      if (requestId !== refreshRequestRef.current) return;

      const errors: string[] = [];
      if (publicResult.status === "fulfilled") {
        setPubMaps(publicResult.value);
      } else {
        const message = publicResult.reason instanceof Error
          ? publicResult.reason.message
          : "公共导图加载失败";
        setPubError(message);
        errors.push("公共导图加载失败");
      }
      if (myResult.status === "fulfilled") {
        const personalMaps = myResult.value;
        setAuthenticated(personalMaps !== null);
        setMyMaps(personalMaps ?? []);
      } else {
        const message = myResult.reason instanceof Error
          ? myResult.reason.message
          : "我的导图加载失败";
        setMyError(message);
        errors.push("我的导图加载失败");
      }
      if (errors.length > 0) {
        showMessage.error(errors.join("，"));
      }
    } catch (error) {
      if (
        requestId !== refreshRequestRef.current ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      const message = error instanceof Error ? error.message : "公共导图加载失败";
      setPubError(message);
      showMessage.error("公共导图加载失败");
    } finally {
      if (requestId === refreshRequestRef.current) {
        setLoading(false);
      }
    }
  }, [fetchMy, fetchPub]);

  useEffect(() => {
    void refreshMaps(true);
    return () => {
      refreshRequestRef.current += 1;
    };
  }, [refreshMaps]);

  // 页面聚焦时自动刷新（编辑新标签页返回后）
  useEffect(() => {
    const onFocus = () => { void refreshMaps(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshMaps]);

  const requestCreate = () => {
    if (!isMindmapEditorRuntimeAvailable()) {
      showMessage.warning(MINDMAP_EDITOR_UNAVAILABLE_MESSAGE);
      return;
    }
    setCreateOpen(true);
  };

  // 新建后在新标签页打开编辑
  const handleCreate = async () => {
    if (!isMindmapEditorRuntimeAvailable()) {
      showMessage.warning(MINDMAP_EDITOR_UNAVAILABLE_MESSAGE);
      return;
    }
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const res = await fetch(API_BASE, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ title: newTitle.trim(), content: { markdown: `# ${newTitle.trim()}\n` } }),
      });
      if (res.ok) {
        const item = await res.json();
        // 写入 localStorage 供 Demo 读取
        localStorage.setItem("_wangsh_mindmap_data", JSON.stringify({
          root: { data: { text: newTitle.trim() }, children: [] },
          theme: { template: "classic4", config: {} },
          layout: "logicalStructure", config: {}, view: null,
        }));
        window.open(`/mindmap-demo/index.html?id=${item.id}`, "_blank");
        setCreateOpen(false); setNewTitle("");
        await refreshMaps();
        setTab("my");
      } else if (res.status === 401) {
        setAuthenticated(false);
        showMessage.error("请先登录");
      } else { showMessage.error("创建失败"); }
    } catch { showMessage.error("创建失败"); }
    finally { setCreating(false); }
  };

  const handleEdit = (item: MindmapItem) => {
    if (!isMindmapEditorRuntimeAvailable()) {
      showMessage.warning(MINDMAP_EDITOR_UNAVAILABLE_MESSAGE);
      return;
    }
    // 写入数据到 localStorage
    const title = item.title || "未命名";
    const md = item.content?.markdown || `# ${title}`;
    localStorage.setItem("_wangsh_mindmap_data", JSON.stringify({
      root: markdownToMindMapData(md, title),
      theme: { template: "classic4", config: {} },
      layout: "logicalStructure", config: {}, view: null,
    }));
    window.open(`/mindmap-demo/index.html?id=${item.id}`, "_blank");
  };

  const handlePreview = (item: MindmapItem) => {
    const title = item.title || "未命名";
    const md = item.content?.markdown || `# ${title}`;
    localStorage.setItem("_wangsh_preview_data", JSON.stringify({
      ...item,
      title,
      content: { ...item.content, markdown: md },
    }));
    window.open(`/mindmap-preview?id=${item.id}`, "_blank");
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE}/${id}`, {
        method: "DELETE", headers: authHeaders(), credentials: "include",
      });
      if (res.ok) { showMessage.success("已删除"); await refreshMaps(); }
      else showMessage.error("删除失败");
    } catch { showMessage.error("删除失败"); }
  };

  const needle = search.trim().toLocaleLowerCase();
  const filteredPubMaps = useMemo(
    () => (needle ? pubMaps.filter((m) => m.title.toLocaleLowerCase().includes(needle)) : pubMaps),
    [pubMaps, needle],
  );
  const filteredMyMaps = useMemo(
    () => (needle ? myMaps.filter((m) => m.title.toLocaleLowerCase().includes(needle)) : myMaps),
    [myMaps, needle],
  );

  const renderCard = (item: MindmapItem, isMine: boolean) => (
    <div
      key={item.id}
      className="group relative flex min-w-0 flex-col overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] transition-colors focus-within:border-[var(--ws-color-primary)] hover:border-[color-mix(in_srgb,var(--ws-color-primary)_50%,transparent)]"
    >
      <div className="relative">
        <button
          type="button"
          aria-label={`预览 ${item.title}`}
          className="block h-44 w-full overflow-hidden border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] p-2.5 text-left transition-colors hover:bg-[var(--ws-color-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ws-color-primary)]"
          onClick={() => handlePreview(item)}
        >
          <MindMapViewer compact markdown={item.content?.markdown || `# ${item.title}`} />
        </button>
        <span
          className={`pointer-events-none absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-[var(--ws-radius-sm)] border px-2 py-0.5 text-xs font-medium ${
            isMine
              ? "border-[color-mix(in_srgb,var(--ws-color-primary)_20%,transparent)] bg-[color-mix(in_srgb,var(--ws-color-surface)_95%,transparent)] text-[var(--ws-color-primary)]"
              : "border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface)_95%,transparent)] text-[var(--ws-color-text-secondary)]"
          }`}
        >
          {isMine ? "我的导图" : "公共导图"}
        </span>
      </div>

      <div className="flex min-h-14 items-center justify-between gap-2 px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-sm font-semibold text-text-base">{item.title}</p>
          <p className="mt-0.5 mb-0 font-mono text-xs text-text-tertiary tabular-nums">
            {new Date(item.updated_at).toLocaleDateString("zh-CN")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary)]"
            onClick={() => handlePreview(item)}
            title="预览"
            aria-label={`预览 ${item.title}`}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary)]"
            onClick={() => handleEdit(item)}
            title="编辑（新标签页）"
            aria-label={`编辑 ${item.title}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          {isMine && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive hover:bg-[var(--ws-color-error-soft)] hover:text-destructive focus-visible:ring-2 focus-visible:ring-destructive"
              onClick={() => void handleDelete(item.id)}
              title="删除"
              aria-label={`删除 ${item.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh flex-col overflow-y-auto bg-[var(--ws-color-bg)]">
      <header className="sticky top-0 z-sticky border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2.5 text-text-secondary hover:text-text-base"
              onClick={handleBack}
            >
              <ArrowLeft className="h-4 w-4" />
              返回
            </Button>
            <span className="h-4 border-l border-[var(--ws-color-border-secondary)]" aria-hidden="true" />
            <nav aria-label="面包屑导航" className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="text-text-secondary">信息技术</span>
              <span className="text-text-tertiary" aria-hidden="true">/</span>
              <span className="truncate font-semibold text-text-base">思维导图</span>
            </nav>
            <span className="hidden rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium text-text-secondary sm:inline-flex">
              知识结构工作区
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs text-text-secondary tabular-nums">
              <span>导图广场 {pubMaps.length}</span>
              <span className="text-text-tertiary" aria-hidden="true">·</span>
              <span>我的导图 {myMaps.length}</span>
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-5 sm:px-6 sm:py-6">
        <Tabs value={tab} onValueChange={setTab} className="flex flex-1 flex-col">
          <div className="flex flex-col gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="m-0 text-lg font-semibold text-text-base">思维导图</h1>
                <p className="m-0 text-xs text-text-secondary">知识结构浏览、预览与在线编辑</p>
              </div>
              <TabsList className="mt-2 h-9 w-auto justify-start gap-5 border-b-0">
                <TabsTrigger value="pub" className="gap-1.5 px-1.5 font-mono tabular-nums">
                  <Globe className="h-3.5 w-3.5" />导图广场 ({pubMaps.length})
                </TabsTrigger>
                <TabsTrigger value="my" className="gap-1.5 px-1.5 font-mono tabular-nums">
                  <BookOpen className="h-3.5 w-3.5" />我的导图 ({myMaps.length})
                </TabsTrigger>
              </TabsList>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div className="relative min-w-0 flex-1 sm:w-64">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
                <Input
                  aria-label="搜索思维导图"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索导图标题..."
                  className="h-8 pl-9 pr-8 text-sm [&::-webkit-search-cancel-button]:appearance-none"
                />
                {search ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="清除搜索"
                    onClick={() => setSearch("")}
                    className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 text-text-tertiary hover:text-text-base"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>
              <Button size="sm" className="h-8 gap-1.5" onClick={requestCreate}>
                <Plus className="h-4 w-4" />新建导图
              </Button>
            </div>
          </div>

          <TabsContent value="pub" className="mt-0 min-h-0 flex-1 overflow-auto pt-4 outline-none">
            {loading ? (
              <div className="flex min-h-60 items-center justify-center rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-8">
                <Loader2 className="h-6 w-6 animate-spin text-text-tertiary" />
              </div>
            ) : pubError ? (
              <LoadError message={pubError} onRetry={() => void refreshMaps(true)} />
            ) : pubMaps.length === 0 ? (
              <Empty icon={<Globe className="h-12 w-12" />} text="导图广场暂无内容" />
            ) : filteredPubMaps.length === 0 ? (
              <Empty icon={<Search className="h-12 w-12" />} text="没有匹配的导图" action="清除搜索" onAction={() => setSearch("")} />
            ) : (
              <Grid>{filteredPubMaps.map(m => renderCard(m, false))}</Grid>
            )}
          </TabsContent>

          <TabsContent value="my" className="mt-0 min-h-0 flex-1 overflow-auto pt-4 outline-none">
            {loading ? (
              <div className="flex min-h-60 items-center justify-center rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-8">
                <Loader2 className="h-6 w-6 animate-spin text-text-tertiary" />
              </div>
            ) : myError ? (
              <LoadError message={myError} onRetry={() => void refreshMaps(true)} />
            ) : !authenticated ? (
              <Empty icon={<BookOpen className="h-12 w-12" />} text="登录后查看我的导图" />
            ) : myMaps.length === 0 ? (
              <Empty icon={<BookOpen className="h-12 w-12" />} text="还没有导图" action="创建第一个导图" onAction={requestCreate} />
            ) : filteredMyMaps.length === 0 ? (
              <Empty icon={<Search className="h-12 w-12" />} text="没有匹配的导图" action="清除搜索" onAction={() => setSearch("")} />
            ) : (
              <Grid>{filteredMyMaps.map(m => renderCard(m, true))}</Grid>
            )}
          </TabsContent>
        </Tabs>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>新建思维导图</DialogTitle></DialogHeader>
            <div className="space-y-3 py-2">
              <Label htmlFor="mm-title">导图标题</Label>
              <Input
                id="mm-title"
                placeholder="例如：机器学习知识体系"
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleCreate()}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>取消</Button>
              <Button onClick={handleCreate} disabled={creating || !newTitle.trim()}>
                {creating ? "创建中..." : "创建并编辑"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
};

const Grid: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
);

const LoadError: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-8 text-destructive"
  >
    <p className="m-0 text-sm">{message}</p>
    <Button variant="outline" size="sm" onClick={onRetry}>重新加载</Button>
  </div>
);

const Empty: React.FC<{ icon: React.ReactNode; text: string; action?: string; onAction?: () => void }> = ({ icon, text, action, onAction }) => (
  <div className="flex min-h-60 flex-col items-center justify-center rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-8 text-text-tertiary">
    <span className="[&>svg]:h-8 [&>svg]:w-8">{icon}</span>
    <p className="mt-3 mb-0 text-sm text-text-secondary">{text}</p>
    {action && <Button variant="outline" size="sm" className="mt-3" onClick={onAction}>{action}</Button>}
  </div>
);

export default MindmapGallery;
