/**
 * 思维导图编辑器 — 支持模块模式和个人模式
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/Common/ConfirmDialog";
import { showMessage } from "@/lib/toast";
import { ensureContentRuntime } from "@/lib/contentRuntimeLoader";
import {
  AlertCircle,
  ArrowLeft,
  Columns2,
  Edit3,
  Eye,
  GitBranch,
  Loader2,
  Maximize2,
  Save,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface Props {
  /** 个人导图 ID（新模式） */
  mindmapId?: number;
  initialTitle?: string;
  initialMarkdown?: string;
  onBack?: () => void;
  onSaved?: () => void;
}

interface MarkmapInstanceLike {
  destroy?: () => void;
  fit?: () => Promise<void> | void;
  rescale?: (scale: number) => Promise<void> | void;
}

const MODULE_LABELS: Record<string, string> = {
  ml: "机器学习",
  ai: "人工智能",
  agents: "AI 智能体",
};

const MIN_ZOOM = 25;
const MAX_ZOOM = 300;

/** 一键插入的示例导图模板（按模块区分），方便老师立即预览与改稿。 */
const MODULE_SAMPLE_TEMPLATES: Record<string, string> = {
  ml: [
    "# 机器学习核心知识体系",
    "## 数据与特征",
    "- 样本、特征与标签",
    "- 特征工程与数据清洗",
    "## 监督学习",
    "- K 近邻（KNN）",
    "- 决策树与随机森林",
    "- 线性回归",
    "## 无监督学习",
    "- K-Means 聚类",
    "- 主成分分析（PCA）",
    "## 模型评估",
    "- 训练集与测试集划分",
    "- 混淆矩阵与 F1 分数",
  ].join("\n"),
  ai: [
    "# 人工智能探索知识地图",
    "## 感知",
    "- 计算机视觉",
    "- 语音识别",
    "## 表示与推理",
    "- 知识图谱",
    "- 搜索与规划",
    "## 学习",
    "- 监督学习",
    "- 强化学习",
    "## 应用与伦理",
    "- 智能助手",
    "- 数据偏见与算法公平",
  ].join("\n"),
  agents: [
    "# AI 智能体知识地图",
    "## 智能体构成",
    "- 感知模块",
    "- 规划模块",
    "- 行动模块",
    "## 核心能力",
    "- 工具调用",
    "- 记忆与反思",
    "## 协作模式",
    "- 单智能体",
    "- 多智能体协同",
    "## 安全边界",
    "- 权限与审计",
    "- 人工确认",
  ].join("\n"),
};

const buildSampleTemplate = (moduleKey?: string): string =>
  MODULE_SAMPLE_TEMPLATES[moduleKey ?? "ml"] ?? MODULE_SAMPLE_TEMPLATES.ml;

const MindMapEditor: React.FC<Props> = ({ mindmapId, initialTitle, initialMarkdown, onBack, onSaved }) => {
  const navigate = useNavigate();
  const { moduleKey } = useParams<{ moduleKey: string }>();
  const isPersonal = mindmapId != null;

  const [title, setTitle] = useState(initialTitle || "");
  const [markdown, setMarkdown] = useState(initialMarkdown || "");
  const [savedTitle, setSavedTitle] = useState(initialTitle || "");
  const [savedMarkdown, setSavedMarkdown] = useState(initialMarkdown || "");
  // 桌面默认进入分栏，编辑源码与预览画布同时可见，避免大面积空白。
  const [viewMode, setViewMode] = useState<"edit" | "split" | "preview">("split");
  const [saving, setSaving] = useState(false);
  const [sampleConfirmOpen, setSampleConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(!isPersonal);
  const [loadError, setLoadError] = useState("");
  const [zoomPercent, setZoomPercent] = useState(100);
  const mmInstanceRef = useRef<MarkmapInstanceLike | null>(null);

  // 模块模式：从 DB 加载
  useEffect(() => {
    if (isPersonal) {
      setLoadError("");
      setLoading(false);
      return;
    }
    const mk = moduleKey ?? "ml";
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    void (async () => {
      try {
        const res = await fetch(`/api/v1/learning/content/${mk}`, {
        });
        if (!res.ok) {
          throw new Error(`加载失败: ${res.status}`);
        }
        const items: unknown = await res.json();
        const mm = (Array.isArray(items) ? items : []).find(
          (d: unknown): d is { section_key?: string; item_key?: string; title?: string; content?: { markdown?: string } } =>
            typeof d === "object" &&
            d !== null &&
            (d as { section_key?: string }).section_key === "mindmap" &&
            (d as { item_key?: string }).item_key === "overview",
        );
        if (!cancelled && mm?.content?.markdown) {
          const loadedMarkdown = mm.content.markdown;
          const loadedTitle = mm.title || "";
          setMarkdown(loadedMarkdown);
          setTitle(loadedTitle);
          setSavedMarkdown(loadedMarkdown);
          setSavedTitle(loadedTitle);
        }
      } catch (error) {
        if (cancelled || (error instanceof DOMException && error.name === "AbortError")) return;
        const message = error instanceof Error ? error.message : "加载失败";
        setLoadError(message);
        showMessage.error(message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [moduleKey, isPersonal]);

  const isDirty = title !== savedTitle || markdown !== savedMarkdown;

  // 有未保存修改时拦截页面刷新/关闭，避免误丢稿。
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);
  const lineCount = useMemo(
    () => (markdown ? markdown.split("\n").length : 0),
    [markdown],
  );
  const charCount = markdown.length;

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const content = { markdown };
      if (isPersonal) {
        const res = await fetch(`/api/v1/learning/mindmaps/${mindmapId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ title, content }),
        });
        if (res.ok) {
          setSavedTitle(title);
          setSavedMarkdown(markdown);
          showMessage.success("保存成功");
          onSaved?.();
        } else {
          showMessage.error(`保存失败: ${res.status}`);
        }
      } else {
        const mk = moduleKey ?? "ml";
        const res = await fetch(`/api/v1/learning/content/${mk}/mindmap/overview`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            title: title || "知识地图",
            summary: "学习地图思维导图",
            content,
            tags: [], difficulty: "", sort_order: 0, enabled: true,
            source_type: "admin", section_key: "mindmap", item_key: "overview",
          }),
        });
        if (res.ok) {
          setSavedTitle(title);
          setSavedMarkdown(markdown);
          showMessage.success("保存成功");
        } else {
          showMessage.error(`保存失败: ${res.status}`);
        }
      }
    } catch (e: unknown) {
      showMessage.error(e instanceof Error ? e.message : "保存失败");
    }
    setSaving(false);
  }, [isPersonal, markdown, mindmapId, moduleKey, onSaved, title]);

  // Ctrl+S / Cmd+S 快捷保存
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!saving) {
          void handleSave();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, saving]);

  const showCanvas = viewMode === "preview" || viewMode === "split";
  const showEditor = viewMode === "edit" || viewMode === "split";

  // Preview with markmap
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showCanvas || !previewRef.current || !markdown) {
      mmInstanceRef.current = null;
      return;
    }
    const container = previewRef.current;
    // 预览/分栏时才拉 markmap，纯编辑首屏不占资源。
    void ensureContentRuntime("markmap").catch(() => undefined);
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let instance: MarkmapInstanceLike | null = null;
    container.innerHTML = "";
    setZoomPercent(100);
    const tryRender = () => {
      if (cancelled) return;
      const m = (
        window as unknown as {
          markmap?: {
            Transformer?: new () => { transform: (md: string) => { root: unknown } };
            Markmap?: { create: (svg: SVGSVGElement, opts: Record<string, unknown>, root: unknown) => MarkmapInstanceLike | null };
          };
        }
      ).markmap;
      if (!m?.Transformer || !m?.Markmap) {
        retryTimer = setTimeout(tryRender, 200);
        return;
      }
      const { root } = new m.Transformer().transform(markdown);
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const bounds = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(bounds.width || container.clientWidth || 1));
      const height = Math.max(
        1,
        Math.round(bounds.height || container.clientHeight || 500),
      );
      svg.setAttribute("width", String(width));
      svg.setAttribute("height", String(height));
      svg.style.width = "100%";
      svg.style.height = "100%";
      container.appendChild(svg);
      instance = m.Markmap.create(svg, {}, root) ?? null;
      mmInstanceRef.current = instance;
    };
    tryRender();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      try {
        instance?.destroy?.();
      } catch {
        // ignore cleanup error from markmap instance
      }
      if (mmInstanceRef.current === instance) {
        mmInstanceRef.current = null;
      }
      container.innerHTML = "";
    };
  }, [showCanvas, markdown]);

  const handleZoom = useCallback((factor: number) => {
    setZoomPercent((prev) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(prev * factor)));
      if (next !== prev) {
        void mmInstanceRef.current?.rescale?.(factor);
      }
      return next;
    });
  }, []);

  const handleFitView = useCallback(() => {
    setZoomPercent(100);
    void mmInstanceRef.current?.fit?.();
  }, []);

  const applySampleTemplate = useCallback(() => {
    setMarkdown(buildSampleTemplate(moduleKey));
    setViewMode((prev) => (prev === "preview" ? "split" : prev));
    showMessage.success("已插入示例导图，可直接修改");
  }, [moduleKey]);

  /** 一键填入当前模块的示例导图，并确保画布可见。 */
  const handleInsertSample = useCallback(() => {
    if (markdown.trim()) {
      setSampleConfirmOpen(true);
      return;
    }
    applySampleTemplate();
  }, [applySampleTemplate, markdown]);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      void navigate(isPersonal ? "/mindmaps" : "/admin/it-technology");
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 bg-[var(--ws-color-surface)] text-sm text-[var(--ws-color-text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--ws-color-primary)]" aria-hidden="true" />
        <span>加载中...</span>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[var(--ws-color-surface)] px-4 text-center text-sm text-[var(--ws-color-text-secondary)]">
        <AlertCircle className="h-8 w-8 text-[var(--ws-color-error)]" aria-hidden="true" />
        <p className="text-sm font-medium text-[var(--ws-color-text)]">{loadError}</p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={handleBack} className="h-8 gap-1.5 text-sm">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.location.reload()} className="h-8 text-sm">
            重新加载
          </Button>
        </div>
      </div>
    );
  }

  const moduleLabel = MODULE_LABELS[moduleKey ?? "ml"] ?? "AI 智能体";

  return (
    <div className="ws-fullscreen-editor-root ws-mindmap-editor flex h-full min-h-0 flex-col bg-[var(--ws-color-bg)]">
      {/* Toolbar */}
      <header className="ws-editor-toolbar flex h-14 shrink-0 items-center gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] max-[720px]:h-auto max-[720px]:min-h-14">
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

        {isPersonal ? (
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-8 max-w-xs min-w-0 flex-1 border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 text-sm font-medium text-[var(--ws-color-text)] focus-visible:bg-[var(--ws-color-surface)]"
            aria-label="导图标题"
            placeholder="导图标题"
          />
        ) : (
          <div className="ws-editor-context flex min-w-0 items-center gap-2 text-sm">
            <span className="inline-flex shrink-0 items-center rounded-md bg-[var(--ws-color-primary-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-primary)]">
              {moduleLabel}
            </span>
            <span className="truncate font-semibold text-[var(--ws-color-text)]">思维导图</span>
          </div>
        )}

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
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              编辑
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={viewMode === "split"}
              onClick={() => setViewMode("split")}
              className={`gap-1.5 rounded-md px-2.5 text-sm ${
                viewMode === "split"
                  ? "bg-[var(--ws-color-surface)] font-medium text-[var(--ws-color-primary)] shadow-sm hover:bg-[var(--ws-color-surface)]"
                  : "text-[var(--ws-color-text-secondary)] hover:bg-transparent hover:text-[var(--ws-color-text)]"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              分栏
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
            size="sm"
            onClick={() => void handleSave()}
            disabled={saving}
            className="gap-1.5 px-3 text-sm"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? "保存中..." : "保存"}
          </Button>
        </div>
      </header>

      {/* Workspace */}
      <div className="ws-learning-split flex min-h-0 flex-1 min-w-0 bg-[var(--ws-color-surface)]">
        {showEditor && (
          <section
            aria-label="Markdown 编辑区"
            className={`flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--ws-color-surface)] ${
              showCanvas ? "border-r border-[var(--ws-color-border-secondary)] max-[720px]:border-r-0 max-[720px]:border-b" : ""
            }`}
          >
            <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 text-xs text-[var(--ws-color-text-secondary)]">
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 font-medium text-[var(--ws-color-text-secondary)]">Markdown 源码</span>
                {!markdown.trim() && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleInsertSample}
                    className="h-6 gap-1 rounded-md px-1.5 text-xs font-medium text-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    插入示例导图
                  </Button>
                )}
              </div>
              <span className="shrink-0 tabular-nums text-[var(--ws-color-text-tertiary)]">
                {lineCount} 行 · {charCount} 字
              </span>
            </div>
            <textarea
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              aria-label="思维导图 Markdown"
              className="ws-editor-textarea min-h-0 flex-1 w-full resize-none border-0 bg-[var(--ws-color-surface)] p-5 font-mono text-sm leading-relaxed text-[var(--ws-color-text)] outline-none placeholder:text-[var(--ws-color-text-tertiary)]"
              placeholder={`# 标题\n## 子主题\n### 细节\n...`}
              spellCheck={false}
            />
          </section>
        )}

        {showCanvas && (
          <section
            aria-label="思维导图画布区"
            className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--ws-color-surface)]"
          >
            <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 text-xs text-[var(--ws-color-text-secondary)]">
              <span className="shrink-0 font-medium text-[var(--ws-color-text-secondary)]">导图画布</span>
              <span className="shrink-0 text-[var(--ws-color-text-tertiary)]">滚轮缩放 · 拖拽平移</span>
            </div>

            {markdown.trim() ? (
              <div className="relative min-h-0 flex-1 bg-[var(--ws-color-surface)]">
                <div ref={previewRef} className="h-full w-full min-h-0" />
                <div
                  role="toolbar"
                  aria-label="画布缩放控件"
                  className="absolute bottom-4 right-4 z-10 flex items-center gap-0.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-1 shadow-sm"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleZoom(0.8)}
                    disabled={zoomPercent <= MIN_ZOOM}
                    aria-label="缩小画布"
                    title="缩小画布"
                    className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-primary)]"
                  >
                    <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <span className="min-w-[3.25rem] select-none text-center text-xs font-medium tabular-nums text-[var(--ws-color-text-secondary)]">
                    {zoomPercent}%
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleZoom(1.25)}
                    disabled={zoomPercent >= MAX_ZOOM}
                    aria-label="放大画布"
                    title="放大画布"
                    className="h-7 w-7 p-0 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-primary)]"
                  >
                    <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[var(--ws-color-border-secondary)]" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleFitView}
                    aria-label="适应视图"
                    title="适应视图"
                    className="h-7 gap-1 px-2 text-xs font-medium text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-primary)]"
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    适应视图
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-[var(--ws-color-surface)] px-6 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ws-color-primary-soft)]">
                  <GitBranch className="h-6 w-6 text-[var(--ws-color-primary)]" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[var(--ws-color-text)]">还没有可预览的导图</p>
                  <p className="text-xs leading-5 text-[var(--ws-color-text-tertiary)]">
                    在左侧用 # 标题层级描述结构，或一键插入示例导图后直接改稿
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleInsertSample}
                  className="gap-1.5 px-3 text-sm"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  插入示例导图
                </Button>
              </div>
            )}
          </section>
        )}
      </div>

      <ConfirmDialog
        open={sampleConfirmOpen}
        onOpenChange={setSampleConfirmOpen}
        title="覆盖现有导图内容？"
        description="当前已有内容，插入示例将覆盖现有 Markdown，确定继续吗？"
        confirmText="覆盖并插入"
        variant="destructive"
        onConfirm={applySampleTemplate}
      />
    </div>
  );
};

export default MindMapEditor;
