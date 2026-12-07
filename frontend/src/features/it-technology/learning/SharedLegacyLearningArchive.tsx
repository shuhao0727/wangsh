/**
 * 课程资料归档公共组件
 *
 * 为 ML / AI / Agents 三个课程模块提供统一的历史资料归档工作台，包含：
 * - 学习书 (Book)
 * - 学习地图 (Knowledge Map)
 * - 动手实验 (Experiments)
 * - 工具箱与学习资源 (Tools & Resources)
 */

import { Fragment, useCallback, useEffect, useMemo, useState, type FC, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Database,
  Download,
  ExternalLink,
  FlaskConical,
  Lightbulb,
  Map as MapIcon,
  Monitor,
  Star,
  Target,
  Wrench,
} from "lucide-react";

import { AdminPage } from "@/components/Admin";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SectionKey, TabKey } from "@/features/it-technology/courses/shared-types";
import { BookReader } from "@/features/it-technology/learning/BookReader";
import { fetchLearningBookContent, filterByKeyword } from "@/features/it-technology/learning/helpers";
import MindMapViewer from "@/features/it-technology/learning/MindMapViewer";
import type { LearningBook } from "@/features/it-technology/learning/types";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import { cn } from "@/lib/utils";
import { useOptionalAuth } from "@hooks/useAuth";
import { api } from "@services";

export interface LegacyArchiveExperiment {
  name: string;
  difficulty: "beginner" | "intermediate" | "advanced" | "expert";
  data: string;
  tools: string[];
  skills?: string[];
  goal: string;
  estimated_time?: string;
  deliverables?: string;
  steps?: string[];
  code?: string;
  expected_output?: string;
  reflection?: string[];
  download_url?: string;
  data_source?: string;
}

export interface LegacyArchiveToolItem {
  name: string;
  description: string;
  category: string;
  url?: string;
  difficulty?: "beginner" | "intermediate" | "advanced" | "expert";
  pip_install?: string;
  related_experiments?: string[];
}

export interface LegacyArchiveResourceItem {
  title: string;
  type: string;
  description: string;
  url: string;
  rating?: number;
}

export interface LegacyLearningArchiveProps {
  embedded?: boolean;
  onBackToClassroom?: () => void;
}

export interface SharedLegacyLearningArchiveConfig {
  moduleKey: "ml" | "ai" | "agents";
  headerTitle: string;
  headerSubtitle: string;
  headerIcon: ReactNode;
  mindmapTitle: string;
  book: LearningBook;
  defaultBookSlug: string;
  defaultMindmapMarkdown: string;
  resolveMindmapSlug: (text: string, bookData: LearningBook) => string | undefined;
  defaultExperiments: Record<string, LegacyArchiveExperiment[]>;
  normalizeExperiments?: (raw: unknown) => Record<string, LegacyArchiveExperiment[]>;
  defaultTools: LegacyArchiveToolItem[];
  defaultResources: LegacyArchiveResourceItem[];
  categoryLabels: Record<string, string>;
  categoryIcons: Record<string, ReactNode>;
  difficultyLabels: Record<string, { label: string }>;
  resourceTypeConfig: Record<string, { label: string; color?: string }>;
  experimentSearchPlaceholder?: string;
  preserveLegacyStages?: boolean;
}

interface NormalizedProgress {
  stages: Record<string, string>;
  notes: string;
  overall_percent?: number;
  hasLegacyStages?: boolean;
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

interface LearningContentPayload {
  experiments?: Record<string, LegacyArchiveExperiment[]>;
  tools?: LegacyArchiveToolItem[];
  resources?: LegacyArchiveResourceItem[];
  book?: LearningBook;
}

const DIFFICULTY_BADGE_VARIANT: Record<string, BadgeProps["variant"]> = {
  beginner: "success",
  intermediate: "warning",
  advanced: "danger",
  expert: "info",
};

const DIFFICULTY_SECTIONS: {
  key: LegacyArchiveExperiment["difficulty"];
  index: number;
  title: string;
  subtitle: string;
  badgeVariant: "success" | "warning" | "danger" | "info";
  indexBgClass: string;
}[] = [
  {
    key: "beginner",
    index: 1,
    title: "入门级实验",
    subtitle: "适合新手",
    badgeVariant: "success",
    indexBgClass: "bg-[var(--ws-color-success)]",
  },
  {
    key: "intermediate",
    index: 2,
    title: "中级实验",
    subtitle: "需要基础",
    badgeVariant: "warning",
    indexBgClass: "bg-[var(--ws-color-warning)]",
  },
  {
    key: "advanced",
    index: 3,
    title: "高级实验",
    subtitle: "需深度学习基础",
    badgeVariant: "danger",
    indexBgClass: "bg-[var(--ws-color-error)]",
  },
  {
    key: "expert",
    index: 4,
    title: "专家实验",
    subtitle: "需工程实践基础",
    badgeVariant: "info",
    indexBgClass: "bg-[var(--ws-color-primary)]",
  },
];

const EXPERIMENT_TAB_CONFIG: { key: SectionKey; label: string; icon: ReactNode }[] = [
  { key: "steps", label: "实验步骤", icon: <ClipboardList className="h-4 w-4" /> },
  { key: "code", label: "实验代码", icon: <Monitor className="h-4 w-4" /> },
  { key: "data", label: "实验数据", icon: <BarChart3 className="h-4 w-4" /> },
  { key: "reflection", label: "思考题", icon: <Lightbulb className="h-4 w-4" /> },
];

const EMPTY_PROGRESS: NormalizedProgress = {
  stages: {
    basics: "pending",
    "core-algorithms": "pending",
    "deep-learning": "pending",
    projects: "pending",
    frontier: "pending",
  },
  notes: "",
  overall_percent: undefined,
  hasLegacyStages: false,
  completedItems: {},
  favoriteItems: {},
  completedChapters: {},
  favoriteChapters: {},
};

const normalizeTab = (tab: string | null): TabKey => {
  if (tab === "book" || tab === "knowledge" || tab === "experiments" || tab === "tools") return tab;
  return "book";
};

const isBooleanRecord = (value: unknown): value is Record<string, boolean> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every((entry) => typeof entry === "boolean");
};

/** 标准化实验数据：DB 扁平格式 {name: Experiment} -> 分组格式 {difficulty: Experiment[]} */
export function normalizeExperimentsMap(
  raw: unknown,
  fallback: Record<string, LegacyArchiveExperiment[]>,
): Record<string, LegacyArchiveExperiment[]> {
  if (!raw || typeof raw !== "object") return fallback;
  const vals = Object.values(raw);
  if (vals.length === 0) return fallback;
  if (Array.isArray(vals[0])) return raw as Record<string, LegacyArchiveExperiment[]>;
  const grouped: Record<string, LegacyArchiveExperiment[]> = {};
  for (const exp of vals as LegacyArchiveExperiment[]) {
    const d = exp.difficulty || "beginner";
    (grouped[d] ??= []).push(exp);
  }
  return grouped;
}

/** 标准化 DB 扁平格式 {name: obj} -> 数组 [...obj] */
function normalizeArray<T>(raw: unknown, fallback: T[]): T[] {
  if (!raw || typeof raw !== "object") return fallback;
  const vals = Object.values(raw);
  if (vals.length === 0) return fallback;
  if (Array.isArray(vals[0])) return vals.flat() as T[];
  return vals as T[];
}

export const SharedLegacyLearningArchive: FC<
  LegacyLearningArchiveProps & { config: SharedLegacyLearningArchiveConfig }
> = ({ embedded = false, onBackToClassroom, config }) => {
  const navigate = useNavigate();
  const [urlSearchParams, setUrlSearchParams] = useSearchParams();
  const auth = useOptionalAuth();
  // 未挂载 AuthProvider 的孤立组件测试中 auth 为 null，仅允许拉取只读内容；写进度需严格登录态。
  const canFetchProtected = auth ? !auth.isLoading && auth.isAuthenticated : true;
  const canSyncProgress = Boolean(auth && !auth.isLoading && auth.isAuthenticated);
  const [activeTabKey, setActiveTabKey] = useState<TabKey>(() => normalizeTab(urlSearchParams.get("tab")));

  const [progress, setProgress] = useState<NormalizedProgress>(EMPTY_PROGRESS);
  const [progressLoading, setProgressLoading] = useState(false);
  const [notesText, setNotesText] = useState("");
  const [experimentKeyword, setExperimentKeyword] = useState("");
  const [experimentDifficulty, setExperimentDifficulty] = useState<
    "all" | LegacyArchiveExperiment["difficulty"]
  >("all");
  const [toolKeyword, setToolKeyword] = useState("");
  const [toolCategory, setToolCategory] = useState("all");
  const [resourceKeyword, setResourceKeyword] = useState("");
  const [resourceType, setResourceType] = useState("all");
  const [mindmapMarkdown, setMindmapMarkdown] = useState(config.defaultMindmapMarkdown);
  const [contentPayload, setContentPayload] = useState<LearningContentPayload | null>(null);
  const [activeBookSlug, setActiveBookSlug] = useState(config.defaultBookSlug);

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

  const loadProgress = useCallback(async () => {
    if (!canFetchProtected) {
      setProgressLoading(false);
      return;
    }
    setProgressLoading(true);
    try {
      const res = await api.get(`/learning/progress/${config.moduleKey}`);
      const payload = res.data?.data;
      if (payload && typeof payload === "object") {
        const p = payload as Record<string, unknown>;
        const serverPercent =
          typeof p.overall_percent === "number"
            ? p.overall_percent
            : typeof p.overall_progress === "number"
              ? p.overall_progress
              : undefined;
        const hasStages = Boolean(config.preserveLegacyStages && "stages" in p);
        setProgress((prev) => ({
          stages: hasStages ? { ...prev.stages, ...((p.stages as Record<string, string>) ?? {}) } : prev.stages,
          notes: (p.notes as string) || "",
          overall_percent: serverPercent ?? prev.overall_percent,
          hasLegacyStages: hasStages,
          completedItems: isBooleanRecord(p.completedItems) ? p.completedItems : {},
          favoriteItems: isBooleanRecord(p.favoriteItems) ? p.favoriteItems : {},
          completedChapters: isBooleanRecord(p.completedChapters) ? p.completedChapters : {},
          favoriteChapters: isBooleanRecord(p.favoriteChapters) ? p.favoriteChapters : {},
        }));
        setNotesText((p.notes as string) || "");
      }
    } catch {
      // 首次访问无数据是正常情况
    } finally {
      setProgressLoading(false);
    }
  }, [canFetchProtected, config.moduleKey, config.preserveLegacyStages]);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  useEffect(() => {
    if (!canFetchProtected) return;
    let mounted = true;
    void fetchLearningBookContent<LearningContentPayload>(config.book).then((payload) => {
      if (mounted && payload) setContentPayload(payload);
    });
    return () => {
      mounted = false;
    };
  }, [canFetchProtected, config.book]);

  useEffect(() => {
    if (!canFetchProtected) return;
    let mounted = true;
    void (async () => {
      try {
        const res = await fetch(`/api/v1/learning/content/${config.moduleKey}`);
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
  }, [canFetchProtected, config.moduleKey]);

  const experimentsData = config.normalizeExperiments
    ? config.normalizeExperiments(contentPayload?.experiments)
    : normalizeExperimentsMap(contentPayload?.experiments, config.defaultExperiments);
  const toolsData = normalizeArray(contentPayload?.tools, config.defaultTools);
  const resourcesData = normalizeArray(contentPayload?.resources, config.defaultResources);
  const bookData = contentPayload?.book ?? config.book;

  const saveProgress = useCallback(async () => {
    if (!canSyncProgress) {
      showMessage.warning("请先登录后再同步云端学习进度");
      return;
    }
    try {
      await api.post(`/learning/progress/${config.moduleKey}`, {
        ...(config.preserveLegacyStages && progress.hasLegacyStages ? { stages: progress.stages } : {}),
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
  }, [
    canSyncProgress,
    config.moduleKey,
    config.preserveLegacyStages,
    progress.hasLegacyStages,
    progress.stages,
    progress.overall_percent,
    progress.completedItems,
    progress.favoriteItems,
    progress.completedChapters,
    progress.favoriteChapters,
    notesText,
  ]);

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

  const handleTabChange = (key: string) => {
    const next = normalizeTab(key);
    setActiveTabKey(next);
    const params = new URLSearchParams(urlSearchParams);
    params.set("tab", next);
    setUrlSearchParams(params, { replace: true });
  };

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
      toolCategory === "all" ? toolsData : toolsData.filter((tool) => tool.category === toolCategory);
    return filterByKeyword(
      byCategory.map((tool) => ({
        ...tool,
        title: tool.name,
        summary: tool.description,
        tags: [config.categoryLabels[tool.category] ?? tool.category],
      })),
      toolKeyword,
    );
  }, [config.categoryLabels, toolCategory, toolKeyword, toolsData]);

  const toolsByCategory = useMemo(
    () =>
      filteredTools.reduce<Record<string, LegacyArchiveToolItem[]>>((acc, tool) => {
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
        tags: [config.resourceTypeConfig[resource.type]?.label ?? resource.type],
      })),
      resourceKeyword,
    );
  }, [config.resourceTypeConfig, resourceKeyword, resourceType, resourcesData]);

  const content = (
    <Tabs
      value={activeTabKey}
      onValueChange={handleTabChange}
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]"
    >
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
            {config.headerIcon}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="m-0 truncate text-sm font-medium text-[var(--ws-color-text)]">
                {config.headerTitle}
              </h1>
              <span className="hidden text-xs text-[var(--ws-color-text-tertiary)] xl:inline">
                {config.headerSubtitle}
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
            <MapIcon className="h-3.5 w-3.5" />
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

      <TabsContent
        value="book"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden outline-none data-[state=inactive]:hidden"
      >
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

      <TabsContent
        value="knowledge"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden p-4 outline-none data-[state=inactive]:hidden sm:p-6"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--ws-color-border-secondary)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <MapIcon className="h-4 w-4 text-[var(--ws-color-primary)]" />
              <span className="text-xs font-medium text-[var(--ws-color-text)]">
                {config.mindmapTitle}
              </span>
            </div>
            <span className="text-xs text-[var(--ws-color-text-tertiary)]">
              点击导图节点可直接跳转至对应教材章节，滚轮缩放 / 拖拽平移画布
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <MindMapViewer
              markdown={mindmapMarkdown}
              onNodeClick={(text: string) => {
                const slug = config.resolveMindmapSlug(text, bookData);
                if (slug) {
                  setActiveBookSlug(slug);
                  handleTabChange("book");
                }
              }}
            />
          </div>
        </div>
      </TabsContent>

      <TabsContent
        value="experiments"
        className="mt-0 min-h-0 flex-1 overflow-y-auto px-4 py-5 outline-none data-[state=inactive]:hidden sm:px-6"
      >
        <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5">
          <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <Input
                value={experimentKeyword}
                onChange={(event) => setExperimentKeyword(event.target.value)}
                placeholder={config.experimentSearchPlaceholder ?? "搜索实验、数据集、工具或技能"}
                className="h-9 flex-1"
              />
              <div className="flex items-center gap-2.5">
                <Select
                  value={experimentDifficulty}
                  onValueChange={(v) => setExperimentDifficulty(v as typeof experimentDifficulty)}
                >
                  <SelectTrigger className="h-9 w-full sm:w-44">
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
                <span className="shrink-0 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs font-medium tabular-nums text-[var(--ws-color-text-secondary)]">
                  匹配 {filteredExperiments.length} 个实验
                </span>
              </div>
            </div>
          </div>

          {filteredExperiments.length === 0 && (
            <div className="rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 text-center text-sm text-[var(--ws-color-text-tertiary)]">
              未找到匹配的实验，请调整关键词或难度筛选。
            </div>
          )}

          {DIFFICULTY_SECTIONS.map((section) => {
            const sectionExperiments = filteredExperiments.filter((exp) => exp.difficulty === section.key);
            if (sectionExperiments.length === 0) return null;
            return (
              <div key={section.key} className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 flex items-center gap-2 text-sm font-medium text-[var(--ws-color-text)]">
                    <span
                      className={cn(
                        "inline-flex h-5 w-5 items-center justify-center rounded text-xs font-medium tabular-nums text-white",
                        section.indexBgClass,
                      )}
                    >
                      {section.index}
                    </span>
                    {section.title}
                    <Badge variant={section.badgeVariant} className="text-xs">
                      {section.subtitle}
                    </Badge>
                  </h3>
                  <span className="text-xs font-medium tabular-nums text-[var(--ws-color-text-tertiary)]">
                    {sectionExperiments.length} 个实验
                  </span>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  {sectionExperiments.map((exp) => (
                    <ExperimentCard
                      key={exp.name}
                      experiment={exp}
                      difficultyLabels={config.difficultyLabels}
                      completed={Boolean(progress.completedItems[`experiment:${exp.name}`])}
                      favorite={Boolean(progress.favoriteItems[`experiment:${exp.name}`])}
                      onToggleCompleted={() => toggleCompletedItem(`experiment:${exp.name}`)}
                      onToggleFavorite={() => toggleFavoriteItem(`experiment:${exp.name}`)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </TabsContent>

      <TabsContent
        value="tools"
        className="mt-0 min-h-0 flex-1 overflow-y-auto px-4 py-5 outline-none data-[state=inactive]:hidden sm:px-6"
      >
        <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5">
          <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <Input
                value={toolKeyword}
                onChange={(event) => setToolKeyword(event.target.value)}
                placeholder="搜索工具名称、用途或类别"
                className="h-9 flex-1"
              />
              <div className="flex items-center gap-2.5">
                <Select value={toolCategory} onValueChange={setToolCategory}>
                  <SelectTrigger className="h-9 w-full sm:w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部类别</SelectItem>
                    {Object.entries(config.categoryLabels).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="shrink-0 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs font-medium tabular-nums text-[var(--ws-color-text-secondary)]">
                  匹配 {filteredTools.length} 个工具
                </span>
              </div>
            </div>
          </div>

          {filteredTools.length === 0 && (
            <div className="rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 text-center text-sm text-[var(--ws-color-text-tertiary)]">
              未找到匹配的工具，请调整关键词或类别筛选。
            </div>
          )}

          {Object.entries(toolsByCategory).map(([category, tools]) => (
            <div key={category} className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="m-0 flex items-center gap-2 text-sm font-medium text-[var(--ws-color-text)]">
                  {config.categoryIcons[category] ?? (
                    <Wrench className="h-4 w-4 text-[var(--ws-color-primary)]" />
                  )}
                  <span>{config.categoryLabels[category] || category}</span>
                </h3>
                <span className="text-xs font-medium tabular-nums text-[var(--ws-color-text-tertiary)]">
                  {tools.length} 个工具
                </span>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {tools.map((tool) => (
                  <div
                    key={tool.name}
                    className="flex flex-col justify-between rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 transition-colors hover:border-[var(--ws-color-primary)]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[var(--ws-color-text)]">{tool.name}</span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {tool.difficulty && (
                            <Badge variant={DIFFICULTY_BADGE_VARIANT[tool.difficulty] ?? "default"} className="text-xs">
                              {config.difficultyLabels[tool.difficulty]?.label ?? tool.difficulty}
                            </Badge>
                          )}
                          {tool.url && (
                            <a
                              href={tool.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-sm p-1 text-[var(--ws-color-text-tertiary)] transition-colors hover:text-[var(--ws-color-primary)]"
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`访问 ${tool.name}`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {tool.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-col gap-2">
                      {tool.pip_install && (
                        <div className="select-all rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs text-[var(--ws-color-text-secondary)]">
                          {tool.pip_install}
                        </div>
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
                            <span className="text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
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

          <div className="mt-2 flex flex-col gap-3.5 border-t border-[var(--ws-color-border-secondary)] pt-5">
            <div className="flex items-center justify-between">
              <h3 className="m-0 flex items-center gap-2 text-sm font-medium text-[var(--ws-color-text)]">
                <BookOpen className="h-4 w-4 text-[var(--ws-color-primary)]" />
                <span>学习资源</span>
              </h3>
              <span className="text-xs font-medium tabular-nums text-[var(--ws-color-text-tertiary)]">
                {filteredResources.length} 个资源
              </span>
            </div>

            <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <Input
                  value={resourceKeyword}
                  onChange={(event) => setResourceKeyword(event.target.value)}
                  placeholder="搜索资源名称、描述或类型"
                  className="h-9 flex-1"
                />
                <Select value={resourceType} onValueChange={setResourceType}>
                  <SelectTrigger className="h-9 w-full sm:w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部类型</SelectItem>
                    {Object.entries(config.resourceTypeConfig).map(([value, itemConfig]) => (
                      <SelectItem key={value} value={value}>
                        {itemConfig.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {filteredResources.length === 0 ? (
              <div className="rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 text-center text-sm text-[var(--ws-color-text-tertiary)]">
                未找到匹配的资源，请调整关键词或类型筛选。
              </div>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredResources.map((resource) => (
                  <ResourceCard
                    key={resource.title}
                    item={resource}
                    resourceTypeConfig={config.resourceTypeConfig}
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

const ExperimentCard: FC<{
  experiment: LegacyArchiveExperiment;
  difficultyLabels: Record<string, { label: string }>;
  completed: boolean;
  favorite: boolean;
  onToggleCompleted: () => void;
  onToggleFavorite: () => void;
}> = ({ experiment, difficultyLabels, completed, favorite, onToggleCompleted, onToggleFavorite }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SectionKey>("steps");
  const diffLabel = difficultyLabels[experiment.difficulty]?.label ?? experiment.difficulty;

  return (
    <Fragment>
      <div
        className={cn(
          "flex cursor-pointer flex-col justify-between rounded-md border bg-[var(--ws-color-surface)] p-4 transition-colors hover:border-[var(--ws-color-primary)]",
          completed ? "border-[var(--ws-color-success)]" : "border-[var(--ws-color-border-secondary)]",
        )}
        onClick={() => {
          setOpen(true);
          setTab("steps");
        }}
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="m-0 text-sm font-medium text-[var(--ws-color-text)]">{experiment.name}</h3>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite();
                }}
                className={cn(
                  "rounded-sm p-1 transition-colors",
                  favorite
                    ? "text-[var(--ws-color-warning)]"
                    : "text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-warning)]",
                )}
                aria-label={favorite ? `取消收藏 ${experiment.name}` : `收藏 ${experiment.name}`}
              >
                <Star className={cn("h-3.5 w-3.5", favorite && "fill-[var(--ws-color-warning)]")} />
              </button>
              <Badge variant={DIFFICULTY_BADGE_VARIANT[experiment.difficulty] ?? "default"} className="text-xs">
                {diffLabel}
              </Badge>
            </div>
          </div>

          <div className="mt-2.5 flex flex-col gap-1.5 text-xs text-[var(--ws-color-text-secondary)]">
            <div className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
              <span className="truncate">{experiment.data}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {experiment.estimated_time && (
                <span className="inline-flex items-center gap-1.5 tabular-nums text-[var(--ws-color-text-tertiary)]">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
                  {experiment.estimated_time}
                </span>
              )}
              <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
                <Target className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
                <span className="truncate">{experiment.goal}</span>
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {experiment.tools.slice(0, 4).map((t) => (
                <span
                  key={t}
                  className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs text-[var(--ws-color-text-secondary)]"
                >
                  {t}
                </span>
              ))}
              {experiment.tools.length > 4 && (
                <span className="text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                  +{experiment.tools.length - 4}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-[var(--ws-color-border-secondary)] pt-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCompleted();
            }}
            className={cn(
              "inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors",
              completed
                ? "bg-[var(--ws-color-success)] text-white"
                : "border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]",
            )}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {completed ? "已完成" : "标记"}
          </button>
          <span className="text-xs font-medium text-[var(--ws-color-primary)]">查看实验详情 →</span>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="flex max-h-[88vh] w-[calc(100vw-2rem)] max-w-3xl flex-col gap-0 overflow-hidden bg-[var(--ws-color-surface)] p-0"
          aria-label={`${experiment.name} - 实验详情`}
        >
          <div className="shrink-0 border-b border-[var(--ws-color-border-secondary)] px-6 pt-5 pb-3.5 pr-12">
            <DialogTitle className="mb-2 text-base font-medium text-[var(--ws-color-text)]">
              {experiment.name}
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ws-color-text-tertiary)]">
              <Badge variant={DIFFICULTY_BADGE_VARIANT[experiment.difficulty] ?? "default"} className="text-xs">
                {diffLabel}
              </Badge>
              {experiment.estimated_time && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-[var(--ws-color-text-tertiary)]" />
                  {experiment.estimated_time}
                </span>
              )}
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

          <div className="flex shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4">
            {EXPERIMENT_TAB_CONFIG.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  "relative -mb-px flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors",
                  tab === t.key
                    ? "border-[var(--ws-color-primary)] text-[var(--ws-color-primary)]"
                    : "border-transparent text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-text-secondary)]",
                )}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-6">
            {tab === "steps" && experiment.steps && (
              <div className="space-y-3">
                <ol className="ml-5 list-decimal space-y-2.5 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                  {experiment.steps.map((s, i) => (
                    <li key={i} className="pl-1">
                      {s}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {tab === "code" && experiment.code && (
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <p className="m-0 text-xs text-[var(--ws-color-text-tertiary)]">
                    可复制到 Jupyter Notebook / Google Colab 运行
                  </p>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--ws-color-text-secondary)] transition-colors hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                    onClick={async () => {
                      const ok = await copyTextSafe(experiment.code || "");
                      if (ok) {
                        showMessage.success("代码已复制到剪贴板");
                      } else {
                        showMessage.error("复制失败");
                      }
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制代码
                  </button>
                </div>
                <pre className="overflow-auto rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-code-bg)] p-4 font-mono text-xs leading-relaxed text-[var(--ws-color-code-text)]">
                  {experiment.code}
                </pre>
              </div>
            )}

            {tab === "data" && (
              <div>
                <div className="mb-4 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4">
                  <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                    {experiment.data_source || experiment.data}
                  </p>
                </div>
                {experiment.download_url ? (
                  <a
                    href={experiment.download_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mb-5 inline-flex items-center gap-2 rounded-md bg-[var(--ws-color-primary)] px-3.5 py-2 text-xs font-medium text-white no-underline transition-opacity hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载数据文件
                    <span className="text-xs opacity-80">
                      {experiment.download_url.endsWith(".csv")
                        ? "(CSV)"
                        : experiment.download_url.endsWith(".data")
                          ? "(DATA)"
                          : ""}
                    </span>
                  </a>
                ) : (
                  <div className="mb-5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4 py-2.5 text-xs text-[var(--ws-color-text-secondary)]">
                    此实验的数据通过内置数据集或代码中的 API 调用加载，无需手动下载。
                  </div>
                )}
                {experiment.expected_output && (
                  <>
                    <h3 className="mb-2 text-sm font-medium text-[var(--ws-color-text)]">预期输出</h3>
                    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4">
                      <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {experiment.expected_output}
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}

            {tab === "reflection" && experiment.reflection && (
              <div>
                <p className="mb-4 text-xs text-[var(--ws-color-text-tertiary)]">
                  动手完成后思考以下问题，加深理解
                </p>
                <ul className="space-y-3.5">
                  {experiment.reflection.map((r, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-xs font-medium tabular-nums text-[var(--ws-color-text-secondary)]">
                        {i + 1}
                      </span>
                      <span className="pt-0.5 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {r}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-6 py-3">
            <Button size="sm" variant={completed ? "secondary" : "outline"} onClick={onToggleCompleted}>
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              {completed ? "已完成" : "标记完成"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              关闭
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Fragment>
  );
};

const ResourceCard: FC<{
  item: LegacyArchiveResourceItem;
  resourceTypeConfig: Record<string, { label: string; color?: string }>;
  favorite: boolean;
  onToggleFavorite: () => void;
}> = ({ item, resourceTypeConfig, favorite, onToggleFavorite }) => {
  const typeConfig = resourceTypeConfig[item.type];

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex flex-col justify-between rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 transition-colors hover:border-[var(--ws-color-primary)]"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-medium text-[var(--ws-color-text)]">{item.title}</span>
              <span className="shrink-0 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-text-secondary)]">
                {typeConfig?.label || item.type}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
              {item.description}
            </p>
          </div>
          <div className="ml-2 flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                onToggleFavorite();
              }}
              className={cn(
                "rounded-sm p-1 transition-colors",
                favorite
                  ? "text-[var(--ws-color-warning)]"
                  : "text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-warning)]",
              )}
              aria-label={favorite ? `取消收藏 ${item.title}` : `收藏 ${item.title}`}
            >
              <Star className={cn("h-3.5 w-3.5", favorite && "fill-[var(--ws-color-warning)]")} />
            </button>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
          </div>
        </div>
      </div>
      {item.rating && (
        <div className="mt-2.5 flex items-center gap-0.5">
          {Array.from({ length: item.rating }).map((_, i) => (
            <Star key={i} className="h-3 w-3 fill-[var(--ws-color-warning)] text-[var(--ws-color-warning)]" />
          ))}
        </div>
      )}
    </a>
  );
};
