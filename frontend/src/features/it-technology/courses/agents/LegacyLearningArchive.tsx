/**
 * 智能体学习板块
 *
 * 完整的学习知识体系展示平台，包含：
 * - 学习书 (Book)
 * - 学习地图 (Knowledge Map)
 * - 动手实验 (Experiments)
 * - 工具箱 (Tools)
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { SectionKey, TabKey } from "../shared-types";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminPage } from "@/components/Admin";
import { api } from "@/services/api";
import { useOptionalAuth } from "@hooks/useAuth";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  DIFFICULTY_LABELS,
  RESOURCE_TYPE_CONFIG,
  experimentLevels,
  TOOLS_DATA,
  RESOURCES_DATA,
  AGENT_TOOL_CATEGORY_LABELS,
  type Experiment,
  type ResourceItem,
  type ToolItem,
} from "@/features/it-technology/courses/agents/content";
import { fetchLearningBookContent, filterByKeyword } from "@/features/it-technology/learning/helpers";
import { BookReader } from "@/features/it-technology/learning/BookReader";
import MindMapViewer from "@/features/it-technology/learning/MindMapViewer";
import { AGENTS_BOOK, AGENTS_MINDMAP_NODE_TO_SLUG } from "@/features/it-technology/courses/agents/book";
import mindmapMd from "@/features/it-technology/courses/agents/chapters/mindmap.md?raw";

import {
  ArrowLeft,
  Map,
  FlaskConical,
  Wrench,
  BookOpen,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Star,
  Bot,
  Cpu,
  Layers,
  Puzzle,
  Copy,
  Download,
  BookMarked,
  ClipboardList,
  Monitor,
  Lightbulb,
  Clock,
  Database,
  Target,
} from "lucide-react";

// ────────────────────────────────────────
// 类型定义
// ────────────────────────────────────────

interface NormalizedProgress {
  overall_percent?: number;
  notes: string;
  completedItems: Record<string, boolean>;
  favoriteItems: Record<string, boolean>;
  completedChapters: Record<string, boolean>;
  favoriteChapters: Record<string, boolean>;
}

interface MindmapContentRecord {
  section_key?: string;
  item_key?: string;
  content?: { markdown?: string };
}

const DIFFICULTY_BADGE_VARIANT: Record<string, BadgeProps["variant"]> = {
  beginner: "success",
  intermediate: "warning",
  advanced: "danger",
  expert: "info",
};

interface AgentsLearningContentPayload {
  experiments?: Record<string, Experiment[]>;
  tools?: ToolItem[];
  resources?: ResourceItem[];
  book?: typeof AGENTS_BOOK;
}

// ────────────────────────────────────────
// 难度映射
// ────────────────────────────────────────

const CN_DIFFICULTY_TO_KEY: Record<string, Experiment["difficulty"]> = {
  "初级": "beginner",
  "中级": "intermediate",
  "高级": "advanced",
  "专家": "expert",
};

/** 将 experimentLevels 中的 agent 实验条目映射为标准 Experiment */
function agentItemToExperiment(item: Record<string, unknown>): Experiment {
  const rawDiff = (item.difficulty as string) || "初级";
  return {
    name: (item.name as string) || "",
    difficulty: CN_DIFFICULTY_TO_KEY[rawDiff] || "beginner",
    data: (item.desc as string) || "",
    tools: Array.isArray(item.tools) ? item.tools : [],
    skills: [],
    goal: (item.goal as string) || "",
    estimated_time: (item.estimated_time as string) || "",
    deliverables: (item.desc as string) || "",
    steps: Array.isArray(item.steps) ? item.steps : undefined,
    code: (item.code as string) || undefined,
    expected_output: (item.expected_output as string) || undefined,
    reflection: Array.isArray(item.reflection) ? item.reflection : undefined,
    download_url: undefined,
    data_source: (item.data_source as string) || undefined,
  };
}

/** 从本地 experimentLevels 构建分组实验 */
function buildFallbackExperiments(): Record<string, Experiment[]> {
  const grouped: Record<string, Experiment[]> = {};
  for (const level of experimentLevels) {
    const key = level.badge as string;
    grouped[key] = (level.items || []).map((item: Record<string, unknown>) =>
      agentItemToExperiment(item),
    );
  }
  return grouped;
}

const FALLBACK_EXPERIMENTS = buildFallbackExperiments();

/** 工具类别图标 */
const CATEGORY_ICON_BY_KEY: Record<string, React.ReactNode> = {
  "核心框架": <Layers className="h-4 w-4" />,
  "开发工具": <Wrench className="h-4 w-4" />,
  "MCP生态": <Puzzle className="h-4 w-4" />,
  "向量数据库": <Cpu className="h-4 w-4" />,
  "可观测性": <BarChart3 className="h-4 w-4" />,
};
const MINDMAP_MARKDOWN = mindmapMd;


const DEFAULT_PROGRESS: NormalizedProgress = {
  overall_percent: undefined,
  notes: "",
  completedItems: {},
  favoriteItems: {},
  completedChapters: {},
  favoriteChapters: {},
};

// ────────────────────────────────────────
// 工具函数
// ────────────────────────────────────────

/** 标准化实验数据 */
function normalizeExperiments(raw: unknown): Record<string, Experiment[]> {
  if (!raw || typeof raw !== "object") return FALLBACK_EXPERIMENTS;
  // experimentLevels 数组格式 [{level, badge, items: [...]}]
  if (Array.isArray(raw)) return buildFallbackExperimentsFromArray(raw as Record<string, unknown>[]);
  const vals = Object.values(raw);
  if (vals.length === 0) return FALLBACK_EXPERIMENTS;
  // 已是分组格式 {difficulty: Experiment[]}
  if (Array.isArray(vals[0])) return raw as Record<string, Experiment[]>;
  // DB 扁平格式 {name: Experiment} -> 按 difficulty 重新分组
  const grouped: Record<string, Experiment[]> = {};
  for (const exp of vals as Experiment[]) {
    const d = exp.difficulty || "beginner";
    (grouped[d] ??= []).push(exp);
  }
  return grouped;
}

function buildFallbackExperimentsFromArray(arr: Record<string, unknown>[]): Record<string, Experiment[]> {
  const grouped: Record<string, Experiment[]> = {};
  for (const level of arr) {
    const badge = (level.badge as string) || "beginner";
    const items = Array.isArray(level.items) ? level.items : [];
    grouped[badge] = items.map((item: Record<string, unknown>) => agentItemToExperiment(item));
  }
  return grouped;
}

/** 标准化数组数据 */
function normalizeArray<T>(raw: unknown, fallback: T[]): T[] {
  if (!raw || typeof raw !== "object") return fallback;
  const vals = Object.values(raw);
  if (vals.length === 0) return fallback;
  if (Array.isArray(vals[0])) return vals.flat() as T[];
  return vals as T[];
}

const isBooleanRecord = (value: unknown): value is Record<string, boolean> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return Object.values(item).every((entry) => typeof entry === "boolean");
};

// ────────────────────────────────────────
// 主组件
// ────────────────────────────────────────

const normalizeTab = (tab: string | null): TabKey => {
  if (tab === "book" || tab === "knowledge" || tab === "experiments" || tab === "tools") return tab;
  return "book";
};

const AgentExploration: React.FC<{ embedded?: boolean; onBackToClassroom?: () => void }> = ({ embedded = false, onBackToClassroom }) => {
  const navigate = useNavigate();
  const [urlSearchParams, setUrlSearchParams] = useSearchParams();
  const auth = useOptionalAuth();
  // 未挂载 AuthProvider 的孤立组件测试中 auth 为 null，仅允许拉取只读内容；写进度需严格登录态。
  const canFetchProtected = auth ? (!auth.isLoading && auth.isAuthenticated) : true;
  const canSyncProgress = Boolean(auth && !auth.isLoading && auth.isAuthenticated);
  const [activeTabKey, setActiveTabKey] = useState<TabKey>(normalizeTab(urlSearchParams.get("tab")));

  // 进度状态
  const [progress, setProgress] = useState<NormalizedProgress>(DEFAULT_PROGRESS);
  const [progressLoading, setProgressLoading] = useState(false);
  const [notesText, setNotesText] = useState("");
  const [experimentKeyword, setExperimentKeyword] = useState("");
  const [experimentDifficulty, setExperimentDifficulty] = useState<"all" | Experiment["difficulty"]>("all");
  const [toolKeyword, setToolKeyword] = useState("");
  const [toolCategory, setToolCategory] = useState("all");
  const [resourceKeyword, setResourceKeyword] = useState("");
  const [resourceType, setResourceType] = useState<"all" | ResourceItem["type"]>("all");
  const [mindmapMarkdown, setMindmapMarkdown] = useState(MINDMAP_MARKDOWN);
  const [contentPayload, setContentPayload] = useState<AgentsLearningContentPayload | null>(null);
  const [activeBookSlug, setActiveBookSlug] = useState(AGENTS_BOOK.chapters[0]?.slug ?? "agent-concept");

  // 读取进度
  const loadProgress = useCallback(async () => {
    if (!canFetchProtected) {
      setProgressLoading(false);
      return;
    }
    setProgressLoading(true);
    try {
      const res = await api.get("/learning/progress/agents");
      const rawPayload = res.data?.data;
      if (rawPayload && typeof rawPayload === "object") {
        const payload = rawPayload as Record<string, unknown>;
        const serverPercent =
          typeof payload.overall_percent === "number"
            ? payload.overall_percent
            : typeof payload.overall_progress === "number"
              ? payload.overall_progress
              : undefined;
        setProgress((prev) => ({
          overall_percent: serverPercent ?? prev.overall_percent,
          notes: (payload.notes as string) || "",
          completedItems: isBooleanRecord(payload.completedItems) ? payload.completedItems : {},
          favoriteItems: isBooleanRecord(payload.favoriteItems) ? payload.favoriteItems : {},
          completedChapters: isBooleanRecord(payload.completedChapters) ? payload.completedChapters : {},
          favoriteChapters: isBooleanRecord(payload.favoriteChapters) ? payload.favoriteChapters : {},
        }));
        setNotesText((payload.notes as string) || "");
      }
    } catch {
      // 首次访问无数据是正常情况
    } finally {
      setProgressLoading(false);
    }
  }, [canFetchProtected]);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  useEffect(() => {
    if (!canFetchProtected) return;
    let mounted = true;
    void fetchLearningBookContent<AgentsLearningContentPayload>(AGENTS_BOOK).then((payload) => {
      if (mounted && payload) setContentPayload(payload);
    });
    return () => {
      mounted = false;
    };
  }, [canFetchProtected]);

  const experimentsData = normalizeExperiments(contentPayload?.experiments);
  const toolsData = normalizeArray(contentPayload?.tools, TOOLS_DATA);
  const resourcesData = normalizeArray(contentPayload?.resources, RESOURCES_DATA);
  const bookData = contentPayload?.book ?? AGENTS_BOOK;

  // 从数据库加载思维导图
  useEffect(() => {
    if (!canFetchProtected) return;
    let mounted = true;
    void (async () => {
      try {
        const res = await fetch("/api/v1/learning/content/agents");
        if (!res.ok) return;
        const items = (await res.json()) as MindmapContentRecord[] | null;
        const mindmapItem = Array.isArray(items)
          ? items.find((d) => d.section_key === "mindmap" && d.item_key === "overview")
          : undefined;
        if (mounted && mindmapItem?.content?.markdown) {
          setMindmapMarkdown(mindmapItem.content.markdown);
        }
      } catch {
        if (mounted) showMessage.error("加载失败");
      }
    })();
    return () => {
      mounted = false;
    };
  }, [canFetchProtected]);

  // 保存进度
  const saveProgress = useCallback(async () => {
    if (!canSyncProgress) {
      showMessage.warning("请先登录后再同步云端学习进度");
      return;
    }
    try {
      await api.post("/learning/progress/agents", {
        notes: notesText,
        ...(typeof progress.overall_percent === "number" && progress.overall_percent > 0
          ? { overall_percent: progress.overall_percent }
          : {}),
        completedItems: progress.completedItems,
        favoriteItems: progress.favoriteItems,
        completedChapters: progress.completedChapters,
        favoriteChapters: progress.favoriteChapters,
      });
      showMessage.success("进度已保存");
    } catch {
      showMessage.error("保存失败，请重试");
    }
  }, [canSyncProgress, progress, notesText]);

  const toggleCompletedItem = (itemKey: string) => {
    setProgress((prev) => ({
      ...prev,
      completedItems: { ...prev.completedItems, [itemKey]: !prev.completedItems[itemKey] },
    }));
  };

  const toggleFavoriteItem = (itemKey: string) => {
    setProgress((prev) => ({
      ...prev,
      favoriteItems: { ...prev.favoriteItems, [itemKey]: !prev.favoriteItems[itemKey] },
    }));
  };

  const toggleCompletedChapter = (slug: string) => {
    setProgress((prev) => ({
      ...prev,
      completedChapters: { ...prev.completedChapters, [slug]: !prev.completedChapters[slug] },
    }));
  };

  const toggleFavoriteChapter = (slug: string) => {
    setProgress((prev) => ({
      ...prev,
      favoriteChapters: { ...prev.favoriteChapters, [slug]: !prev.favoriteChapters[slug] },
    }));
  };

  // Tab 切换
  const handleTabChange = (key: string) => {
    const next = normalizeTab(key);
    setActiveTabKey(next);
    const params = new URLSearchParams(urlSearchParams);
    params.set("tab", next);
    setUrlSearchParams(params, { replace: true });
  };

  const canReturnToClassroom =
    Boolean(onBackToClassroom) && !(typeof window !== "undefined" && window.opener && !window.opener.closed);

  const handleBack = useCallback(() => {
    if (window.opener && !window.opener.closed) {
      window.close();
      return;
    }
    if (onBackToClassroom) {
      onBackToClassroom();
      return;
    }
    void navigate("/it-technology");
  }, [navigate, onBackToClassroom]);

  const completedChapterCount = Object.values(progress.completedChapters).filter(Boolean).length;

  const experimentList = useMemo(() => Object.values(experimentsData).flat(), [experimentsData]);
  const filteredExperiments = useMemo(() => {
    const byDifficulty =
      experimentDifficulty === "all"
        ? experimentList
        : experimentList.filter((item) => item.difficulty === experimentDifficulty);
    return filterByKeyword(
      byDifficulty.map((item) => ({
        ...item,
        title: item.name,
        summary: item.data,
        tags: [...(item.tools || []), ...(item.skills || [])],
      })),
      experimentKeyword,
    );
  }, [experimentDifficulty, experimentKeyword, experimentList]);

  const filteredTools = useMemo(() => {
    const byCategory =
      toolCategory === "all"
        ? toolsData
        : toolsData.filter((tool) => tool.category === toolCategory);
    return filterByKeyword(
      byCategory.map((tool) => ({
        ...tool,
        title: tool.name,
        summary: tool.description,
        tags: [(AGENT_TOOL_CATEGORY_LABELS[tool.category] ?? tool.category)],
      })),
      toolKeyword,
    );
  }, [toolCategory, toolKeyword, toolsData]);

  const toolsByCategory = useMemo(
    () =>
      filteredTools.reduce<Record<string, ToolItem[]>>((acc, tool) => {
        if (!acc[tool.category]) acc[tool.category] = [];
        acc[tool.category].push(tool);
        return acc;
      }, {}),
    [filteredTools],
  );

  const filteredResources = useMemo(() => {
    const byType =
      resourceType === "all"
        ? resourcesData
        : resourcesData.filter((resource) => resource.type === resourceType);
    return filterByKeyword(
      byType.map((resource) => ({
        ...resource,
        tags: [RESOURCE_TYPE_CONFIG[resource.type]?.label ?? resource.type],
      })),
      resourceKeyword,
    );
  }, [resourceKeyword, resourceType, resourcesData]);

  const content = (
    <Tabs
      value={activeTabKey}
      onValueChange={handleTabChange}
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]"
    >
      {/* 统一 56px 顶部工具栏 */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-xs font-medium text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]"
            onClick={handleBack}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {canReturnToClassroom ? "返回互动课堂" : "返回"}
          </Button>
          <span className="h-4 w-px bg-[var(--ws-color-border-secondary)]" aria-hidden="true" />
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
            <Bot className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="m-0 truncate text-sm font-semibold text-[var(--ws-color-text)]">AI 智能体 · 课程资料归档</h1>
              <span className="hidden text-xs text-[var(--ws-color-text-secondary)] xl:inline">
                15 章百科学习书 · 知识体系 · 动手实验与工具箱
              </span>
            </div>
          </div>
        </div>

        <TabsList className="ml-2 h-14 shrink-0 gap-1 border-b-0! bg-transparent p-0">
          <TabsTrigger
            value="book"
            className="h-14 gap-1.5 rounded-none border-b-2 border-transparent px-3 text-xs font-medium data-[state=active]:border-[var(--ws-color-primary)] data-[state=active]:text-[var(--ws-color-primary)]"
          >
            <BookMarked className="h-3.5 w-3.5" />
            <span>学习书</span>
          </TabsTrigger>
          <TabsTrigger
            value="knowledge"
            className="h-14 gap-1.5 rounded-none border-b-2 border-transparent px-3 text-xs font-medium data-[state=active]:border-[var(--ws-color-primary)] data-[state=active]:text-[var(--ws-color-primary)]"
          >
            <Map className="h-3.5 w-3.5" />
            <span>学习地图</span>
          </TabsTrigger>
          <TabsTrigger
            value="experiments"
            className="h-14 gap-1.5 rounded-none border-b-2 border-transparent px-3 text-xs font-medium data-[state=active]:border-[var(--ws-color-primary)] data-[state=active]:text-[var(--ws-color-primary)]"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>动手实验</span>
          </TabsTrigger>
          <TabsTrigger
            value="tools"
            className="h-14 gap-1.5 rounded-none border-b-2 border-transparent px-3 text-xs font-medium data-[state=active]:border-[var(--ws-color-primary)] data-[state=active]:text-[var(--ws-color-primary)]"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>工具箱</span>
          </TabsTrigger>
        </TabsList>

        <div className="ml-auto flex items-center gap-2.5">
          <span className="hidden items-center gap-1.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs font-medium tabular-nums text-[var(--ws-color-text-secondary)] md:inline-flex">
            已学 {completedChapterCount}/{bookData.chapters.length} 章
          </span>
          <Button
            size="sm"
            className="h-8 px-3 text-xs font-medium"
            onClick={saveProgress}
            disabled={progressLoading}
          >
            {progressLoading ? "保存中..." : "保存进度"}
          </Button>
        </div>
      </header>

      {/* Tab 1: 学习书 */}
      <TabsContent value="book" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden outline-none data-[state=inactive]:hidden">
        <BookReader
          book={bookData}
          activeSlug={activeBookSlug}
          completedChapters={progress.completedChapters}
          favoriteChapters={progress.favoriteChapters}
          onSelectChapter={setActiveBookSlug}
          onToggleComplete={toggleCompletedChapter}
          onToggleFavorite={toggleFavoriteChapter}
        />
      </TabsContent>

      {/* Tab 2: 学习地图 */}
      <TabsContent value="knowledge" className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden p-4 sm:p-6 outline-none data-[state=inactive]:hidden">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--ws-color-border-secondary)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Map className="h-4 w-4 text-[var(--ws-color-primary)]" />
              <span className="text-xs font-semibold text-[var(--ws-color-text)]">AI 智能体知识体系导图</span>
            </div>
            <span className="text-xs text-[var(--ws-color-text-secondary)]">
              点击导图节点可直接跳转至对应教材章节，滚轮缩放 / 拖拽平移画布
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <MindMapViewer
              markdown={mindmapMarkdown}
              onNodeClick={(text: string) => {
                const slug = AGENTS_MINDMAP_NODE_TO_SLUG[text.trim()];
                if (slug && bookData.chapters.some((ch) => ch.slug === slug)) {
                  setActiveBookSlug(slug);
                  handleTabChange("book");
                }
              }}
            />
          </div>
        </div>
      </TabsContent>

        {/* Tab: 动手实验 */}
        <TabsContent value="experiments" className="mt-0 min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 outline-none data-[state=inactive]:hidden">
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5">
            <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
              <div className="grid gap-2.5 sm:grid-cols-[1fr_180px]">
                <Input
                  value={experimentKeyword}
                  onChange={(event) => setExperimentKeyword(event.target.value)}
                  placeholder="搜索实验、工具或技能"
                  className="h-9 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 text-sm text-[var(--ws-color-text)] placeholder:text-[var(--ws-color-text-tertiary)] focus:border-[var(--ws-color-primary)] focus:outline-none"
                />
                <Select
                  value={experimentDifficulty}
                  onValueChange={(value) =>
                    setExperimentDifficulty(value as typeof experimentDifficulty)
                  }
                >
                  <SelectTrigger className="h-9 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 text-sm text-[var(--ws-color-text)] focus:border-[var(--ws-color-primary)] focus:outline-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部难度</SelectItem>
                    <SelectItem value="beginner">入门</SelectItem>
                    <SelectItem value="intermediate">中级</SelectItem>
                    <SelectItem value="advanced">高级</SelectItem>
                    <SelectItem value="expert">专家</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="mt-2 text-xs text-[var(--ws-color-text-tertiary)]">
                匹配 {filteredExperiments.length} 个实验，可直接标记完成或收藏。
              </p>
            </div>

            {filteredExperiments.length === 0 && (
              <div className="rounded-md border border-dashed border-[var(--ws-color-border-secondary)] p-6 text-center text-sm text-[var(--ws-color-text-tertiary)]">
                未找到匹配的实验，请调整关键词或难度筛选。
              </div>
            )}

            {/* 入门 */}
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[var(--ws-color-success)] text-xs text-white">1</span>
                入门级实验
                <Badge variant="success" className="text-xs">适合新手</Badge>
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredExperiments
                  .filter((exp) => exp.difficulty === "beginner")
                  .map((exp) => (
                    <ExperimentCard
                      key={exp.name}
                      experiment={exp}
                      completed={Boolean(progress.completedItems[`experiment:${exp.name}`])}
                      favorite={Boolean(progress.favoriteItems[`experiment:${exp.name}`])}
                      onToggleCompleted={() => toggleCompletedItem(`experiment:${exp.name}`)}
                      onToggleFavorite={() => toggleFavoriteItem(`experiment:${exp.name}`)}
                    />
                  ))}
              </div>
            </div>

            {/* 中级 */}
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[var(--ws-color-warning)] text-xs text-white">2</span>
                中级实验
                <Badge variant="warning" className="text-xs">需要基础</Badge>
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredExperiments
                  .filter((exp) => exp.difficulty === "intermediate")
                  .map((exp) => (
                    <ExperimentCard
                      key={exp.name}
                      experiment={exp}
                      completed={Boolean(progress.completedItems[`experiment:${exp.name}`])}
                      favorite={Boolean(progress.favoriteItems[`experiment:${exp.name}`])}
                      onToggleCompleted={() => toggleCompletedItem(`experiment:${exp.name}`)}
                      onToggleFavorite={() => toggleFavoriteItem(`experiment:${exp.name}`)}
                    />
                  ))}
              </div>
            </div>

            {/* 高级 */}
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[var(--ws-color-error)] text-xs text-white">3</span>
                高级实验
                <Badge variant="danger" className="text-xs">需深度学习基础</Badge>
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredExperiments
                  .filter((exp) => exp.difficulty === "advanced")
                  .map((exp) => (
                    <ExperimentCard
                      key={exp.name}
                      experiment={exp}
                      completed={Boolean(progress.completedItems[`experiment:${exp.name}`])}
                      favorite={Boolean(progress.favoriteItems[`experiment:${exp.name}`])}
                      onToggleCompleted={() => toggleCompletedItem(`experiment:${exp.name}`)}
                      onToggleFavorite={() => toggleFavoriteItem(`experiment:${exp.name}`)}
                    />
                  ))}
              </div>
            </div>

            {/* 专家 */}
            {filteredExperiments.some((exp) => exp.difficulty === "expert") && (
              <div>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-purple text-xs text-white">4</span>
                  专家实验
                  <Badge variant="info" className="text-xs">需工程实践基础</Badge>
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {filteredExperiments
                    .filter((exp) => exp.difficulty === "expert")
                    .map((exp) => (
                      <ExperimentCard
                        key={exp.name}
                        experiment={exp}
                        completed={Boolean(progress.completedItems[`experiment:${exp.name}`])}
                        favorite={Boolean(progress.favoriteItems[`experiment:${exp.name}`])}
                        onToggleCompleted={() => toggleCompletedItem(`experiment:${exp.name}`)}
                        onToggleFavorite={() => toggleFavoriteItem(`experiment:${exp.name}`)}
                      />
                    ))}
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        {/* Tab: 工具箱 */}
        <TabsContent value="tools" className="mt-0 min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 outline-none data-[state=inactive]:hidden">
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5">
            <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
              <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
                <Input
                  value={toolKeyword}
                  onChange={(event) => setToolKeyword(event.target.value)}
                  placeholder="搜索工具名称、用途或类别"
                  className="h-9 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 text-sm text-[var(--ws-color-text)] placeholder:text-[var(--ws-color-text-tertiary)] focus:border-[var(--ws-color-primary)] focus:outline-none"
                />
                <Select
                  value={toolCategory}
                  onValueChange={(value) => setToolCategory(value)}
                >
                  <SelectTrigger className="h-9 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 text-sm text-[var(--ws-color-text)] focus:border-[var(--ws-color-primary)] focus:outline-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部类别</SelectItem>
                    {Object.entries(AGENT_TOOL_CATEGORY_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="mt-2 text-xs text-[var(--ws-color-text-tertiary)]">匹配 {filteredTools.length} 个工具，支持按类别快速聚焦。</p>
            </div>

            {filteredTools.length === 0 && (
              <div className="rounded-md border border-dashed border-[var(--ws-color-border-secondary)] p-6 text-center text-sm text-[var(--ws-color-text-tertiary)]">
                未找到匹配的工具，请调整关键词或类别筛选。
              </div>
            )}

            {Object.entries(toolsByCategory).map(([category, tools]) => (
              <div key={category} className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
                    {CATEGORY_ICON_BY_KEY[category] ?? <Wrench className="h-4 w-4 text-[var(--ws-color-primary)]" />}
                    <span>{AGENT_TOOL_CATEGORY_LABELS[category] || category}</span>
                  </h3>
                  <span className="font-mono text-xs font-medium tabular-nums text-[var(--ws-color-text-tertiary)]">
                    {tools.length} 个工具
                  </span>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {tools.map((tool) => (
                    <div
                      key={tool.name}
                      className="flex flex-col justify-between gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5 transition-colors hover:border-[var(--ws-color-primary)]"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[var(--ws-color-text)]">{tool.name}</span>
                          <div className="flex items-center gap-1.5">
                            {tool.difficulty && (
                              <Badge variant={DIFFICULTY_BADGE_VARIANT[tool.difficulty] ?? "default"} className="px-1.5 py-0 text-xs">
                                {DIFFICULTY_LABELS[tool.difficulty]?.label}
                              </Badge>
                            )}
                            {tool.url && (
                              <a
                                href={tool.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-primary)]"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                        <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          {tool.description}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        {tool.pip_install && (
                          <p className="m-0 select-all rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1 font-mono text-xs text-[var(--ws-color-text-secondary)]">
                            {tool.pip_install}
                          </p>
                        )}
                        {tool.related_experiments && tool.related_experiments.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {tool.related_experiments.slice(0, 3).map((exp) => (
                              <span
                                key={exp}
                                className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-primary-soft)] px-2 py-0.5 text-xs text-[var(--ws-color-primary)]"
                              >
                                {exp}
                              </span>
                            ))}
                            {tool.related_experiments.length > 3 && (
                              <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                                +{tool.related_experiments.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* ── 学习资源 ── */}
            <div className="mt-6 border-t border-[var(--ws-color-border-secondary)] pt-6">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
                <BookOpen className="h-4 w-4 text-[var(--ws-color-primary)]" />
                学习资源
                <span className="text-xs font-normal text-[var(--ws-color-text-tertiary)]">({filteredResources.length} 个资源)</span>
              </h3>

              <div className="mb-4 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
                <div className="grid gap-2.5 sm:grid-cols-[1fr_180px]">
                  <Input
                    value={resourceKeyword}
                    onChange={(event) => setResourceKeyword(event.target.value)}
                    placeholder="搜索资源名称、描述或类型"
                    className="h-9 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 text-sm text-[var(--ws-color-text)] placeholder:text-[var(--ws-color-text-tertiary)] focus:border-[var(--ws-color-primary)] focus:outline-none"
                  />
                  <Select
                    value={resourceType}
                    onValueChange={(value) => setResourceType(value as typeof resourceType)}
                  >
                    <SelectTrigger className="h-9 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 text-sm text-[var(--ws-color-text)] focus:border-[var(--ws-color-primary)] focus:outline-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部类型</SelectItem>
                      {Object.entries(RESOURCE_TYPE_CONFIG).map(([value, config]) => (
                        <SelectItem key={value} value={value}>{config.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {filteredResources.length === 0 ? (
                <div className="rounded-md border border-dashed border-[var(--ws-color-border-secondary)] p-6 text-center text-sm text-[var(--ws-color-text-tertiary)]">
                  未找到匹配的资源，请调整关键词或类型筛选。
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredResources.map((resource) => (
                    <ResourceCard
                      key={resource.title}
                      item={resource}
                      favorite={Boolean(progress.favoriteItems[`resource:${resource.title}`])}
                      onToggleFavorite={() => toggleFavoriteItem(`resource:${resource.title}`)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </TabsContent>
    </Tabs>
  );

  if (embedded) return content;

  return (
    <AdminPage padding="var(--ws-panel-padding)" scrollable={false}>
      {content}
    </AdminPage>
  );
};

// ────────────────────────────────────────
// 子卡片组件
// ────────────────────────────────────────

const TAB_CONFIG: { key: SectionKey; label: string; icon: React.ReactNode }[] = [
  { key: "steps", label: "实验步骤", icon: <ClipboardList className="h-4 w-4" /> },
  { key: "code", label: "实验代码", icon: <Monitor className="h-4 w-4" /> },
  { key: "data", label: "实验数据", icon: <BarChart3 className="h-4 w-4" /> },
  { key: "reflection", label: "思考题", icon: <Lightbulb className="h-4 w-4" /> },
];

/** 实验卡片 */
const ExperimentCard: React.FC<{
  experiment: Experiment;
  completed: boolean;
  favorite: boolean;
  onToggleCompleted: () => void;
  onToggleFavorite: () => void;
}> = ({ experiment, completed, favorite, onToggleCompleted, onToggleFavorite }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SectionKey>("steps");
  const diff = DIFFICULTY_LABELS[experiment.difficulty];

  return (
    <>
      {/* Compact list card */}
      <div
        className={cn(
          "rounded-md border bg-[var(--ws-color-surface-2)] p-3 transition-colors hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)] cursor-pointer",
          completed ? "border-[var(--ws-color-success)]" : "border-[var(--ws-color-border-secondary)]",
        )}
        onClick={() => {
          setOpen(true);
          setTab("steps");
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-medium text-[var(--ws-color-text)]">{experiment.name}</h3>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite();
              }}
              aria-label={favorite ? `取消收藏 ${experiment.name}` : `收藏 ${experiment.name}`}
              className={cn(
                "rounded-sm p-1 transition-colors",
                favorite ? "text-[var(--ws-color-warning)]" : "text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-warning)]",
              )}
            >
              <Star className={cn("h-3.5 w-3.5", favorite && "fill-[var(--ws-color-warning)]")} />
            </button>
            <Badge variant={DIFFICULTY_BADGE_VARIANT[experiment.difficulty] ?? "default"} className="text-xs">{diff.label}</Badge>
          </div>
        </div>
        <div className="mt-2.5 flex flex-col gap-1.5 text-xs text-[var(--ws-color-text-secondary)]">
          <div className="flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
            <span className="truncate">{experiment.data}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 tabular-nums text-[var(--ws-color-text-tertiary)]">
              <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
              {experiment.estimated_time}
            </span>
            <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
              <Target className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
              <span className="truncate">{experiment.goal}</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {experiment.tools.slice(0, 4).map((t) => (
              <span key={t} className="rounded bg-[var(--ws-color-surface)] px-1.5 py-0.5">{t}</span>
            ))}
            {experiment.tools.length > 4 && <span className="text-[var(--ws-color-text-tertiary)]">+{experiment.tools.length - 4}</span>}
          </div>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCompleted();
            }}
            className={cn(
              "inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium",
              completed ? "bg-[var(--ws-color-success)] text-white" : "bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
            )}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {completed ? "已完成" : "标记"}
          </button>
          <span className="text-xs text-[var(--ws-color-primary)]">点击查看详情 →</span>
        </div>
      </div>

      {/* ── 实验详情弹窗 ── */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="flex max-h-[88vh] w-[calc(100vw-2rem)] max-w-3xl flex-col gap-0 overflow-hidden bg-[var(--ws-color-surface)] p-0"
          aria-label={`${experiment.name} - 实验详情`}
        >
          {/* Header */}
          <div className="shrink-0 border-b border-[var(--ws-color-border-secondary)] px-6 pt-5 pb-3.5 pr-12">
            <DialogTitle className="mb-2 text-base font-semibold text-[var(--ws-color-text)]">
              {experiment.name}
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ws-color-text-tertiary)]">
              <Badge variant={DIFFICULTY_BADGE_VARIANT[experiment.difficulty] ?? "default"} className="text-xs">{diff.label}</Badge>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-[var(--ws-color-text-tertiary)]" />
                {experiment.estimated_time}
              </span>
              <span className="inline-flex items-center gap-1">
                <Database className="h-3.5 w-3.5 text-[var(--ws-color-text-tertiary)]" />
                {experiment.data}
              </span>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--ws-color-text-secondary)]">
              <Target className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
              <span>{experiment.goal}</span>
            </p>
          </div>

          {/* Tab bar */}
          <div className="flex shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4">
              {TAB_CONFIG.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "relative flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px",
                    tab === t.key
                      ? "border-[var(--ws-color-primary)] text-[var(--ws-color-primary)]"
                      : "border-transparent text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-text-secondary)]",
                  )}
                >
                  <span className="text-base">{t.icon}</span>
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab content */}
            <div className="flex-1 min-h-0 overflow-auto p-6 animate-ws-fade-in-up">
              {/* Steps */}
              {tab === "steps" && experiment.steps && (
                <div className="space-y-3">
                  <ol className="space-y-3 ml-5 list-decimal text-sm text-[var(--ws-color-text-secondary)] leading-relaxed">
                    {experiment.steps.map((s, i) => (
                      <li key={i} className="pl-1">{s}</li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Code */}
              {tab === "code" && experiment.code && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs text-[var(--ws-color-text-tertiary)]">可复制到 Jupyter Notebook / Google Colab 运行</p>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)] hover:bg-accent transition-colors"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(experiment.code || "");
                          showMessage.success("代码已复制到剪贴板");
                        } catch {
                          showMessage.error("复制失败");
                        }
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />复制代码
                    </button>
                  </div>
                  <pre className="overflow-auto rounded-md bg-[var(--ws-color-code-bg)] p-5 text-sm leading-relaxed text-[var(--ws-color-code-text)]">
                    {experiment.code}
                  </pre>
                </div>
              )}

              {/* Data */}
              {tab === "data" && (
                <div>
                  <div className="rounded-md border border-border bg-[var(--ws-color-surface-2)] p-5 mb-4">
                    <p className="text-sm text-[var(--ws-color-text-secondary)] leading-relaxed">
                      {experiment.data_source || experiment.data}
                    </p>
                  </div>
                  {experiment.download_url ? (
                    <a
                      href={experiment.download_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-md bg-[var(--ws-color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity no-underline mb-5"
                    >
                      <Download className="h-4 w-4" />
                      下载数据文件
                    </a>
                  ) : (
                    <div className="mb-5 rounded-md bg-[var(--ws-color-surface-2)] px-4 py-2.5 text-sm text-[var(--ws-color-text-secondary)]">
                      此实验的数据通过代码中的 API 调用或内置数据集加载，无需手动下载。
                    </div>
                  )}
                  {experiment.expected_output && (
                    <>
                      <h3 className="text-sm font-semibold mb-2.5">预期输出</h3>
                      <div className="rounded-md border border-border bg-[var(--ws-color-surface-2)] p-4">
                        <p className="text-sm text-[var(--ws-color-text-secondary)] leading-relaxed">{experiment.expected_output}</p>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Reflection */}
              {tab === "reflection" && experiment.reflection && (
                <div>
                  <p className="text-xs text-[var(--ws-color-text-tertiary)] mb-4">动手完成后思考以下问题，加深理解</p>
                  <ul className="space-y-4">
                    {experiment.reflection.map((r, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--ws-color-surface-2)] text-xs font-bold text-[var(--ws-color-text-tertiary)]">
                          {i + 1}
                        </span>
                        <span className="text-sm text-[var(--ws-color-text-secondary)] leading-relaxed pt-0.5">{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

          {/* Footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-6 py-3">
            <Button size="sm" variant={completed ? "secondary" : "outline"} onClick={onToggleCompleted}>
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              {completed ? "已完成" : "标记完成"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>关闭</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

/** 资源卡片 */
const ResourceCard: React.FC<{
  item: ResourceItem;
  favorite: boolean;
  onToggleFavorite: () => void;
}> = ({ item, favorite, onToggleFavorite }) => {
  const config = RESOURCE_TYPE_CONFIG[item.type];

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="block rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 transition-colors hover:border-[var(--ws-color-primary)]"
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium text-[var(--ws-color-text)]">{item.title}</span>
            <span
              className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-white"
              style={{ backgroundColor: config?.color || "var(--ws-color-primary)" }}
            >
              {config?.label || item.type}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--ws-color-text-tertiary)]">{item.description}</p>
        </div>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            onToggleFavorite();
          }}
          className={cn(
            "ml-2 rounded-sm p-1",
            favorite ? "text-[var(--ws-color-warning)]" : "text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-warning)]",
          )}
          aria-label={favorite ? `取消收藏 ${item.title}` : `收藏 ${item.title}`}
        >
          <Star className={cn("h-3 w-3", favorite && "fill-[var(--ws-color-warning)]")} />
        </button>
        <ExternalLink className="ml-1 h-3 w-3 shrink-0 text-[var(--ws-color-text-tertiary)]" />
      </div>
      {item.rating && (
        <div className="mt-1.5 flex items-center gap-0.5">
          {Array.from({ length: item.rating }).map((_, i) => (
            <Star key={i} className="h-3 w-3 fill-[var(--ws-color-warning)] text-[var(--ws-color-warning)]" />
          ))}
        </div>
      )}
    </a>
  );
};

export default AgentExploration;
