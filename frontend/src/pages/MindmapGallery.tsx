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

const MINDMAP_ACCENT_BARS = [
  "bg-[var(--ws-color-primary)]",
  "bg-[var(--ws-color-indigo)]",
  "bg-[var(--ws-color-info)]",
  "bg-[var(--ws-color-violet)]",
  "bg-[var(--ws-color-warning)]",
] as const;

const MINDMAP_ACCENT_COLORS = [
  "var(--ws-color-primary)",
  "var(--ws-color-indigo)",
  "var(--ws-color-info)",
  "var(--ws-color-violet)",
  "var(--ws-color-warning)",
] as const;

interface MiniMindmapPreviewData {
  rootLabel: string;
  branches: Array<{ label: string; children: string[] }>;
  nodeCount: number;
}

const parseMiniMindmap = (markdown: string | undefined, fallbackTitle: string): MiniMindmapPreviewData => {
  if (!markdown) {
    return { rootLabel: fallbackTitle, branches: [], nodeCount: 1 };
  }
  const lines = markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  let rootLabel = fallbackTitle;
  const branches: Array<{ label: string; children: string[] }> = [];
  let nodeCount = 0;

  for (const line of lines) {
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line);
    if (headingMatch) {
      nodeCount += 1;
      const level = headingMatch[1].length;
      const text = headingMatch[2].replace(/[*_`~]/g, "").trim();
      if (level === 1 && rootLabel === fallbackTitle) {
        rootLabel = text || fallbackTitle;
      } else if (level <= 2) {
        branches.push({ label: text, children: [] });
      } else {
        if (branches.length === 0) branches.push({ label: "核心要点", children: [] });
        branches[branches.length - 1].children.push(text);
      }
      continue;
    }
    const bulletMatch = /^[-*+]\s+(.+)$/.exec(line);
    if (bulletMatch) {
      nodeCount += 1;
      const text = bulletMatch[1].replace(/[*_`~]/g, "").trim();
      if (branches.length === 0) {
        branches.push({ label: text, children: [] });
      } else {
        branches[branches.length - 1].children.push(text);
      }
    }
  }

  return {
    rootLabel,
    branches: branches.slice(0, 4),
    nodeCount: Math.max(1, nodeCount),
  };
};

const truncateChip = (text: string, maxLen: number): string =>
  text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;

const MiniMindmapSvg: React.FC<{ data: MiniMindmapPreviewData; accentColor: string }> = ({
  data,
  accentColor,
}) => {
  const branches = data.branches.length
    ? data.branches
    : [{ label: "双击进入完整导图", children: [] }];
  const branchCount = branches.length;
  const rootY = 74;
  const startY = branchCount === 1 ? 74 : 24;
  const stepY = branchCount > 1 ? 100 / (branchCount - 1) : 0;

  return (
    <svg
      className="h-full w-full select-none"
      viewBox="0 0 360 148"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {branches.map((branch, idx) => {
        const by = startY + idx * stepY;
        const leaf = branch.children[0];
        return (
          <g key={`${branch.label}-${idx}`}>
            <path
              d={`M 118 ${rootY} C 146 ${rootY}, 148 ${by}, 174 ${by}`}
              fill="none"
              stroke={accentColor}
              strokeOpacity="0.48"
              strokeWidth="1.8"
            />
            <rect
              x="174"
              y={by - 12}
              width="92"
              height="24"
              rx="6"
              fill="var(--ws-color-surface)"
              stroke={accentColor}
              strokeOpacity="0.34"
              strokeWidth="1.2"
            />
            <text
              x="184"
              y={by + 4}
              fontSize="10.5"
              fontWeight="500"
              fill="var(--ws-color-text)"
            >
              {truncateChip(branch.label, 8)}
            </text>
            {leaf && (
              <>
                <path
                  d={`M 266 ${by} C 276 ${by}, 276 ${by}, 286 ${by}`}
                  fill="none"
                  stroke={accentColor}
                  strokeOpacity="0.32"
                  strokeWidth="1.4"
                />
                <rect
                  x="286"
                  y={by - 10}
                  width="64"
                  height="20"
                  rx="5"
                  fill="var(--ws-color-surface-2)"
                  stroke="var(--ws-color-border-secondary)"
                  strokeWidth="1"
                />
                <text
                  x="293"
                  y={by + 3.5}
                  fontSize="9.5"
                  fill="var(--ws-color-text-secondary)"
                >
                  {truncateChip(leaf, 6)}
                </text>
              </>
            )}
          </g>
        );
      })}
      <rect
        x="10"
        y={rootY - 16}
        width="108"
        height="32"
        rx="8"
        fill={accentColor}
      />
      <text
        x="64"
        y={rootY + 4}
        textAnchor="middle"
        fontSize="11.5"
        fontWeight="600"
        fill="#FFFFFF"
      >
        中心主题
      </text>
    </svg>
  );
};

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

  const renderCard = (item: MindmapItem, isMine: boolean) => {
    const colorIdx = Math.abs(item.id) % MINDMAP_ACCENT_BARS.length;
    const accentBarClass = MINDMAP_ACCENT_BARS[colorIdx];
    const accentColor = MINDMAP_ACCENT_COLORS[colorIdx];
    const previewData = parseMiniMindmap(item.content?.markdown, item.title);
    const nodeCount = previewData.nodeCount;
    return (
      <div
        key={item.id}
        className="ws-spring-card group relative flex min-w-0 flex-col overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] focus-within:border-[var(--ws-color-primary)]"
      >
        <div className={`h-[0.1875rem] w-full shrink-0 opacity-85 ${accentBarClass}`} aria-hidden="true" />
        <div className="relative">
          <button
            type="button"
            aria-label={`预览 ${item.title}`}
            className="ws-dot-grid relative block h-44 w-full overflow-hidden border-b border-[var(--ws-color-border-secondary)] p-2.5 text-left transition-colors hover:bg-[var(--ws-color-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ws-color-primary)]"
            onClick={() => handlePreview(item)}
          >
            <MiniMindmapSvg data={previewData} accentColor={accentColor} />
          </button>
          <span
            className={`pointer-events-none absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-[var(--ws-radius-sm)] border px-2 py-0.5 text-xs font-medium backdrop-blur-sm ${
              isMine
                ? "border-[color-mix(in_srgb,var(--ws-color-primary)_20%,transparent)] bg-[color-mix(in_srgb,var(--ws-color-surface)_95%,transparent)] text-[var(--ws-color-primary)]"
                : "border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface)_95%,transparent)] text-[var(--ws-color-text-secondary)]"
            }`}
          >
            {isMine ? "我的导图" : "公共导图"}
          </span>
          <span className="pointer-events-none absolute bottom-2 left-2.5 inline-flex items-center rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface)_92%,transparent)] px-2 py-0.5 font-mono text-xs text-text-secondary tabular-nums backdrop-blur-sm">
            {nodeCount} 个节点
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
  };

  return (
    <div className="flex h-dvh flex-col overflow-y-auto bg-[var(--ws-color-bg)]">
      <header className="ws-dawn-band sticky top-0 z-[var(--ws-z-sticky)] border-b border-[var(--ws-color-border-secondary)]">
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
  <div className="ws-stagger-grid grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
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
