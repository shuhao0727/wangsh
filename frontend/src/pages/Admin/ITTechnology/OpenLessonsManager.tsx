/**
 * OpenLessonsManager — 信息科技公开课后台管理页
 *
 * 路由: /admin/it-technology/open-lessons
 * 职责: 统一管理公开课分类（增删改排序/启停）与公开课目录（内置互动课 + 自定义站内/外链课）
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ExternalLink,
  FolderPlus,
  Loader2,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AdminFilterBar, AdminPage } from "@/components/Admin";
import { ConfirmDialog } from "@/components/Common/ConfirmDialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { showMessage } from "@/lib/toast";
import {
  getOpenLessonCategoryTone,
  OPEN_LESSON_ICON_OPTIONS,
  openLessonsApi,
  resolveOpenLessonIcon,
  type OpenLessonBindableAgent,
  type OpenLessonCategory,
  type OpenLessonItem,
} from "@/services/it/openLessons";

type ActiveTab = "lessons" | "categories";
const UNCAT_VALUE = "__none__";
const NO_AGENT_VALUE = "__no_agent__";

const extractError = (err: unknown, fallback: string): string => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
  return fallback;
};

const OpenLessonsManager: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: ActiveTab = searchParams.get("tab") === "categories" ? "categories" : "lessons";

  const [categories, setCategories] = useState<OpenLessonCategory[]>([]);
  const [lessons, setLessons] = useState<OpenLessonItem[]>([]);
  const [bindableAgents, setBindableAgents] = useState<OpenLessonBindableAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filterCatId, setFilterCatId] = useState<string>("all");
  const [keyword, setKeyword] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Category dialog
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<OpenLessonCategory | null>(null);
  const [catForm, setCatForm] = useState({
    name: "",
    slug: "",
    description: "",
    sort_order: 10,
    is_active: true,
  });

  // Lesson dialog
  const [lessonDialogOpen, setLessonDialogOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<OpenLessonItem | null>(null);
  const [pendingZipFile, setPendingZipFile] = useState<File | null>(null);
  const [lessonForm, setLessonForm] = useState({
    title: "",
    subtitle: "",
    category_id: UNCAT_VALUE,
    lesson_type: "link" as "link" | "package",
    href: "",
    open_in_new_tab: false,
    icon_key: "presentation",
    tutor_agent_id: NO_AGENT_VALUE,
    sort_order: 10,
    is_enabled: true,
  });

  // Confirm delete dialog
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: "category"; item: OpenLessonCategory } | { kind: "lesson"; item: OpenLessonItem } | null
  >(null);

  const setActiveTab = (tab: ActiveTab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === "categories") next.set("tab", "categories");
    else next.delete("tab");
    setSearchParams(next, { replace: true });
  };

  const loadCatalog = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    try {
      const [data, agents] = await Promise.all([
        openLessonsApi.getAdminCatalog(),
        openLessonsApi.listBindableAgents().catch(() => [] as OpenLessonBindableAgent[]),
      ]);
      setCategories(data.categories);
      setLessons(data.lessons);
      setBindableAgents(agents);
    } catch (err) {
      showMessage.error(extractError(err, "公开课目录加载失败"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog(true);
  }, [loadCatalog]);

  const uncategorizedCount = useMemo(
    () => lessons.filter((item) => item.category_id == null).length,
    [lessons],
  );
  const enabledCount = useMemo(() => lessons.filter((item) => item.is_enabled).length, [lessons]);
  const disabledCount = lessons.length - enabledCount;
  const builtinCount = useMemo(() => lessons.filter((item) => item.is_builtin).length, [lessons]);

  const filteredLessons = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return lessons.filter((item) => {
      if (filterCatId === "uncategorized" && item.category_id != null) return false;
      if (filterCatId !== "all" && filterCatId !== "uncategorized") {
        if (String(item.category_id ?? "") !== filterCatId) return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.subtitle || "").toLowerCase().includes(q) ||
        (item.category_name || "").toLowerCase().includes(q) ||
        item.href.toLowerCase().includes(q)
      );
    });
  }, [lessons, filterCatId, keyword]);

  // ── Category CRUD ──
  const openCreateCategory = () => {
    setEditingCat(null);
    const nextSort = categories.length ? Math.max(...categories.map((c) => c.sort_order)) + 10 : 10;
    setCatForm({ name: "", slug: "", description: "", sort_order: nextSort, is_active: true });
    setCatDialogOpen(true);
  };

  const openEditCategory = (cat: OpenLessonCategory) => {
    setEditingCat(cat);
    setCatForm({
      name: cat.name,
      slug: cat.slug,
      description: cat.description || "",
      sort_order: cat.sort_order,
      is_active: cat.is_active,
    });
    setCatDialogOpen(true);
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.name.trim()) {
      showMessage.warning("请输入分类名称");
      return;
    }
    setBusyId("save-cat");
    try {
      const payload = {
        name: catForm.name.trim(),
        slug: catForm.slug.trim() || undefined,
        description: catForm.description.trim() || null,
        sort_order: Number(catForm.sort_order) || 0,
        is_active: catForm.is_active,
      };
      if (editingCat) {
        await openLessonsApi.updateCategory(editingCat.id, payload);
        showMessage.success("分类已更新");
      } else {
        await openLessonsApi.createCategory(payload);
        showMessage.success("分类已创建");
      }
      setCatDialogOpen(false);
      await loadCatalog(false);
    } catch (err) {
      showMessage.error(extractError(err, "保存分类失败"));
    } finally {
      setBusyId(null);
    }
  };

  const toggleCategoryActive = async (cat: OpenLessonCategory, checked: boolean) => {
    setBusyId(`cat-${cat.id}`);
    try {
      await openLessonsApi.updateCategory(cat.id, { is_active: checked });
      setCategories((prev) =>
        prev.map((item) => (item.id === cat.id ? { ...item, is_active: checked } : item)),
      );
      showMessage.success(`分类「${cat.name}」已${checked ? "启用" : "停用"}`);
    } catch (err) {
      showMessage.error(extractError(err, "更新分类状态失败"));
    } finally {
      setBusyId(null);
    }
  };

  const moveCategory = async (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const current = categories[index];
    const neighbor = categories[targetIndex];
    const nextCurrentOrder = neighbor.sort_order === current.sort_order
      ? current.sort_order + delta
      : neighbor.sort_order;
    const nextNeighborOrder = current.sort_order;
    setBusyId(`move-cat-${current.id}`);
    try {
      await Promise.all([
        openLessonsApi.updateCategory(current.id, { sort_order: nextCurrentOrder }),
        openLessonsApi.updateCategory(neighbor.id, { sort_order: nextNeighborOrder }),
      ]);
      await loadCatalog(false);
    } catch (err) {
      showMessage.error(extractError(err, "调整排序失败"));
    } finally {
      setBusyId(null);
    }
  };

  // ── Lesson CRUD ──
  const openCreateLesson = () => {
    setEditingLesson(null);
    const nextSort = lessons.length ? Math.max(...lessons.map((l) => l.sort_order)) + 10 : 10;
    const defaultCat =
      filterCatId !== "all" && filterCatId !== "uncategorized"
        ? filterCatId
        : categories[0]
          ? String(categories[0].id)
          : UNCAT_VALUE;
    setPendingZipFile(null);
    setLessonForm({
      title: "",
      subtitle: "",
      category_id: defaultCat,
      lesson_type: "package",
      href: "",
      open_in_new_tab: true,
      icon_key: "presentation",
      tutor_agent_id: NO_AGENT_VALUE,
      sort_order: nextSort,
      is_enabled: true,
    });
    setLessonDialogOpen(true);
  };

  const openEditLesson = (lesson: OpenLessonItem) => {
    setEditingLesson(lesson);
    setPendingZipFile(null);
    setLessonForm({
      title: lesson.title,
      subtitle: lesson.subtitle || "",
      category_id: lesson.category_id != null ? String(lesson.category_id) : UNCAT_VALUE,
      lesson_type: lesson.lesson_type === "package" ? "package" : "link",
      href: lesson.href,
      open_in_new_tab: lesson.open_in_new_tab,
      icon_key: lesson.icon_key || "presentation",
      tutor_agent_id: lesson.tutor_agent_id != null ? String(lesson.tutor_agent_id) : NO_AGENT_VALUE,
      sort_order: lesson.sort_order,
      is_enabled: lesson.is_enabled,
    });
    setLessonDialogOpen(true);
  };

  const saveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonForm.title.trim()) {
      showMessage.warning("请输入公开课名称");
      return;
    }
    const isPackage = lessonForm.lesson_type === "package";
    if (!editingLesson?.is_builtin && !isPackage && !lessonForm.href.trim()) {
      showMessage.warning("请输入公开课链接（站内路径或 http(s):// 地址）");
      return;
    }
    setBusyId("save-lesson");
    try {
      const parsedCatId = lessonForm.category_id !== UNCAT_VALUE ? Number(lessonForm.category_id) : null;
      const parsedAgentId = lessonForm.tutor_agent_id !== NO_AGENT_VALUE ? Number(lessonForm.tutor_agent_id) : null;
      let targetLessonId: number;
      let createdId: number | null = null;
      if (editingLesson) {
        await openLessonsApi.updateLesson(editingLesson.id, {
          title: lessonForm.title.trim(),
          subtitle: lessonForm.subtitle.trim() || null,
          category_id: parsedCatId,
          clear_category: parsedCatId === null,
          href: editingLesson.is_builtin || isPackage ? undefined : lessonForm.href.trim(),
          open_in_new_tab: lessonForm.open_in_new_tab,
          icon_key: lessonForm.icon_key,
          tutor_agent_id: parsedAgentId,
          clear_tutor_agent: parsedAgentId === null,
          sort_order: Number(lessonForm.sort_order) || 0,
          is_enabled: lessonForm.is_enabled,
        });
        targetLessonId = editingLesson.id;
      } else {
        const created = await openLessonsApi.createLesson({
          title: lessonForm.title.trim(),
          subtitle: lessonForm.subtitle.trim() || null,
          category_id: parsedCatId,
          lesson_type: lessonForm.lesson_type,
          href: isPackage ? undefined : lessonForm.href.trim(),
          open_in_new_tab: isPackage ? true : lessonForm.open_in_new_tab,
          icon_key: lessonForm.icon_key,
          tutor_agent_id: parsedAgentId,
          sort_order: Number(lessonForm.sort_order) || 0,
          is_enabled: lessonForm.is_enabled,
        });
        createdId = created.id;
        targetLessonId = created.id;
      }
      if (isPackage && pendingZipFile) {
        try {
          await openLessonsApi.uploadPackage(targetLessonId, pendingZipFile);
        } catch (uploadErr) {
          if (createdId !== null) {
            await openLessonsApi.deleteLesson(createdId).catch(() => {});
          }
          throw uploadErr;
        }
        showMessage.success(editingLesson ? "公开课与课件包已更新" : "公开课已创建并上传课件包");
      } else {
        showMessage.success(editingLesson ? "公开课已更新" : "公开课已新增");
      }
      setLessonDialogOpen(false);
      setPendingZipFile(null);
      await loadCatalog(false);
    } catch (err) {
      showMessage.error(extractError(err, "保存公开课失败"));
    } finally {
      setBusyId(null);
    }
  };

  const toggleLessonEnabled = async (lesson: OpenLessonItem, checked: boolean) => {
    setBusyId(`lesson-${lesson.id}`);
    try {
      await openLessonsApi.updateLesson(lesson.id, { is_enabled: checked });
      setLessons((prev) =>
        prev.map((item) => (item.id === lesson.id ? { ...item, is_enabled: checked } : item)),
      );
      showMessage.success(`「${lesson.title}」已${checked ? "启用" : "停用"}`);
    } catch (err) {
      showMessage.error(extractError(err, "更新状态失败"));
    } finally {
      setBusyId(null);
    }
  };

  const moveLesson = async (list: OpenLessonItem[], index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= list.length) return;
    const current = list[index];
    const neighbor = list[targetIndex];
    const nextCurrentOrder = neighbor.sort_order === current.sort_order
      ? current.sort_order + delta
      : neighbor.sort_order;
    const nextNeighborOrder = current.sort_order;
    setBusyId(`move-lesson-${current.id}`);
    try {
      await Promise.all([
        openLessonsApi.updateLesson(current.id, { sort_order: nextCurrentOrder }),
        openLessonsApi.updateLesson(neighbor.id, { sort_order: nextNeighborOrder }),
      ]);
      await loadCatalog(false);
    } catch (err) {
      showMessage.error(extractError(err, "调整排序失败"));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId("confirm-delete");
    try {
      if (deleteTarget.kind === "category") {
        await openLessonsApi.deleteCategory(deleteTarget.item.id);
        if (filterCatId === String(deleteTarget.item.id)) setFilterCatId("all");
        showMessage.success(`分类「${deleteTarget.item.name}」已删除`);
      } else {
        await openLessonsApi.deleteLesson(deleteTarget.item.id);
        showMessage.success(`公开课「${deleteTarget.item.title}」已删除`);
      }
      await loadCatalog(false);
    } catch (err) {
      showMessage.error(extractError(err, "删除失败"));
    } finally {
      setBusyId(null);
      setDeleteTarget(null);
    }
  };

  const openLessonManager = (lesson: OpenLessonItem) => {
    if (!lesson.manager_href) return;
    if (lesson.manager_href.startsWith("/games/ai-partner") || /^https?:\/\//i.test(lesson.manager_href)) {
      window.open(lesson.manager_href, "_blank", "noopener,noreferrer");
      return;
    }
    void navigate(lesson.manager_href);
  };

  const canReorderLessons = !keyword.trim();

  return (
    <AdminPage scrollable>
      {/* 统一子视图返回头条，与 GamesManager / KnnManager 保持一致 */}
      <header className="mb-3.5 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-[var(--ws-control-height-sm)] px-2 text-text-secondary hover:text-text-base"
            onClick={() => void navigate("/admin/it-technology")}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回信息科技应用管理
          </Button>
          <span className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" aria-hidden="true" />
          <h2 className="m-0 truncate text-sm font-medium text-text-base">公开课 · 目录与分类管理</h2>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-[var(--ws-control-height-sm)]"
          onClick={() => window.open("/it-technology?category=lessons", "_blank", "noopener,noreferrer")}
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          打开前台公开课
        </Button>
      </header>

      {/* C1 去卡片一体化顶部摘要条 */}
      <div className="ws-c1-stat-inline">
        <span className="ws-c1-stat-chip items-center!">
          <span
            className="grid h-6 w-6 place-content-center rounded-sm bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]"
            aria-hidden="true"
          >
            <Presentation className="h-3.5 w-3.5" />
          </span>
          <span>公开课总数</span>
          <strong className="text-primary! font-mono tabular-nums">{lessons.length}</strong>
        </span>
        <span className="ws-c1-stat-chip items-center!">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          <span>已启用</span>
          <strong className="font-mono tabular-nums">{enabledCount}</strong>
        </span>
        <span className="ws-c1-stat-chip items-center!">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-border-strong)]" aria-hidden="true" />
          <span>已停用</span>
          <strong className="font-mono tabular-nums">{disabledCount}</strong>
        </span>
        <span className="ws-c1-stat-chip items-center!">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-violet)]" aria-hidden="true" />
          <span>内置互动</span>
          <strong className="font-mono tabular-nums">{builtinCount}</strong>
        </span>
        <div className="ml-auto hidden text-xs text-text-tertiary sm:block">
          <span className="font-mono tabular-nums">共 {categories.length} 个分类</span>
        </div>
      </div>

      {/* 顶部筛选与主操作条 */}
      <AdminFilterBar className="mb-3 w-full justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <div
            className="inline-flex h-[var(--ws-control-height)] items-center rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5"
            role="tablist"
            aria-label="管理视图切换"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "lessons"}
              onClick={() => setActiveTab("lessons")}
              className={`h-full rounded-[calc(var(--ws-radius-sm)-2px)] px-3 text-sm font-medium transition-colors ${
                activeTab === "lessons"
                  ? "bg-[var(--ws-color-surface)] text-text-base shadow-xs"
                  : "text-text-secondary hover:text-text-base"
              }`}
            >
              公开课目录 <span className="ml-1 font-mono text-xs text-text-tertiary tabular-nums">{lessons.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "categories"}
              onClick={() => setActiveTab("categories")}
              className={`h-full rounded-[calc(var(--ws-radius-sm)-2px)] px-3 text-sm font-medium transition-colors ${
                activeTab === "categories"
                  ? "bg-[var(--ws-color-surface)] text-text-base shadow-xs"
                  : "text-text-secondary hover:text-text-base"
              }`}
            >
              分类管理 <span className="ml-1 font-mono text-xs text-text-tertiary tabular-nums">{categories.length}</span>
            </button>
          </div>

          {activeTab === "lessons" && (
            <div className="relative min-w-44 max-w-[19rem] flex-[1_1_14rem]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary"
                aria-hidden="true"
              />
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索公开课名称、简介或链接..."
                aria-label="搜索公开课"
                className={`h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm ${
                  keyword ? "pr-8" : ""
                }`}
              />
              {keyword && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setKeyword("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm text-text-tertiary hover:text-text-base"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-[var(--ws-control-height)] text-text-secondary"
            onClick={() => void loadCatalog(false)}
            disabled={loading || refreshing}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            刷新
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-[var(--ws-control-height)]"
            onClick={openCreateCategory}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            新建分类
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-[var(--ws-control-height)]"
            onClick={openCreateLesson}
          >
            <Upload className="h-3.5 w-3.5" />
            上传双端课件 / 新增公开课
          </Button>
        </div>
      </AdminFilterBar>

      {/* 主工作区：去卡片一体化发丝线列表 */}
      {activeTab === "lessons" ? (
        <div className="space-y-2.5">
          {/* 二级分类胶囊栏（克制多色圆点） */}
          <div
            className="flex flex-wrap items-center gap-1.5 border-b border-[var(--ws-color-border-secondary)] pb-3"
            role="group"
            aria-label="按分类筛选公开课"
          >
            <button
              type="button"
              aria-pressed={filterCatId === "all"}
              onClick={() => setFilterCatId("all")}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                filterCatId === "all"
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-primary"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
              }`}
            >
              <span>全部</span>
              <span className="font-mono tabular-nums opacity-80">{lessons.length}</span>
            </button>
            {categories.map((cat) => {
              const tone = getOpenLessonCategoryTone(cat.slug);
              const active = filterCatId === String(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilterCatId(String(cat.id))}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                    active
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-primary"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ background: tone.fg }}
                    aria-hidden="true"
                  />
                  <span>{cat.name}</span>
                  <span className="font-mono tabular-nums opacity-80">{cat.lesson_count}</span>
                  {!cat.is_active && <span className="text-text-tertiary">· 停用</span>}
                </button>
              );
            })}
            {uncategorizedCount > 0 && (
              <button
                type="button"
                aria-pressed={filterCatId === "uncategorized"}
                onClick={() => setFilterCatId("uncategorized")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                  filterCatId === "uncategorized"
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-primary"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                }`}
              >
                <span>未分类</span>
                <span className="font-mono tabular-nums opacity-80">{uncategorizedCount}</span>
              </button>
            )}
          </div>

          {loading ? (
            <div className="space-y-2 py-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 border-b border-[var(--ws-color-border-secondary)] py-3">
                  <Skeleton className="h-9 w-9 rounded-[var(--ws-radius-sm)]" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3.5 w-72" />
                  </div>
                  <Skeleton className="h-7 w-24" />
                </div>
              ))}
            </div>
          ) : filteredLessons.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <p className="m-0 text-sm text-text-secondary">
                {keyword.trim() ? "没有匹配的公开课" : "当前分类下暂无公开课"}
              </p>
              <div className="flex items-center gap-2">
                {keyword.trim() ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setKeyword("")}>
                    清空搜索
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="sm" onClick={openCreateLesson}>
                    <Plus className="h-3.5 w-3.5" />
                    在此分类新增公开课
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[var(--ws-color-border-secondary)]">
              {/* 轻表头行 */}
              <div className="hidden items-center justify-between gap-3 bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs font-medium text-text-secondary md:flex">
                <span className="flex-1">公开课与访问路径</span>
                <span className="w-28 text-left">所属分类</span>
                <span className="w-24 text-center">排序</span>
                <span className="w-72 text-right">操作与前台状态</span>
              </div>

              {filteredLessons.map((lesson, idx) => {
                const Icon = resolveOpenLessonIcon(lesson.icon_key);
                const tone = getOpenLessonCategoryTone(lesson.category_slug);
                const isExternal = /^https?:\/\//i.test(lesson.href);
                return (
                  <div
                    key={lesson.id}
                    className={`flex flex-wrap items-center justify-between gap-3 px-3 py-3 transition-colors hover:bg-[var(--ws-color-hover-bg)] ${
                      !lesson.is_enabled ? "opacity-65" : ""
                    }`}
                  >
                    {/* 图标 + 标题 + 路径 */}
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span
                        className="grid h-9 w-9 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] shadow-[inset_0_0_0_1px_var(--ws-color-border-secondary)]"
                        style={{ color: tone.fg, background: tone.bg }}
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-text-base">
                            {lesson.title}
                          </span>
                          {lesson.is_builtin && (
                            <span className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-xs font-medium text-text-secondary">
                              内置互动
                            </span>
                          )}
                          {lesson.lesson_type === "package" && (
                            <span className="rounded-sm bg-[var(--ws-color-primary-soft)] px-1.5 py-0.5 text-xs font-medium text-primary">
                              课件包{lesson.package_version ? ` v${lesson.package_version}` : "（待上传）"}
                            </span>
                          )}
                          {lesson.tutor_agent_name && (
                            <span className="inline-flex items-center gap-1 rounded-sm bg-[var(--ws-color-indigo-soft)] px-1.5 py-0.5 text-xs font-medium text-[var(--ws-color-indigo)]">
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                              {lesson.tutor_agent_name}
                            </span>
                          )}
                          {(lesson.open_in_new_tab || isExternal) && (
                            <span className="rounded-sm border border-[var(--ws-color-border-secondary)] px-1.5 py-0.5 text-xs text-text-tertiary">
                              {isExternal ? "外链" : "新窗口"}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-tertiary">
                          {lesson.subtitle && <span className="truncate">{lesson.subtitle}</span>}
                          <span className="truncate font-mono text-text-tertiary">{lesson.href}</span>
                        </div>
                      </div>
                    </div>

                    {/* 所属分类 */}
                    <div className="w-auto shrink-0 md:w-28">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
                        style={{ color: tone.fg, background: tone.bg }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: tone.fg }}
                          aria-hidden="true"
                        />
                        {lesson.category_name || "未分类"}
                      </span>
                    </div>

                    {/* 排序快捷调整 */}
                    <div className="flex items-center justify-center gap-0.5 md:w-24">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-text-tertiary hover:text-text-base"
                        disabled={!canReorderLessons || idx === 0 || busyId === `move-lesson-${lesson.id}`}
                        onClick={() => void moveLesson(filteredLessons, idx, -1)}
                        aria-label={`上移${lesson.title}`}
                        title="上移"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-7 text-center font-mono text-xs text-text-tertiary tabular-nums">
                        {lesson.sort_order}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-text-tertiary hover:text-text-base"
                        disabled={
                          !canReorderLessons ||
                          idx === filteredLessons.length - 1 ||
                          busyId === `move-lesson-${lesson.id}`
                        }
                        onClick={() => void moveLesson(filteredLessons, idx, 1)}
                        aria-label={`下移${lesson.title}`}
                        title="下移"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    {/* 操作与启停 */}
                    <div className="flex shrink-0 items-center justify-end gap-1.5 md:w-72">
                      {lesson.manager_href && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 shrink-0 whitespace-nowrap px-2.5 text-xs"
                          onClick={() => openLessonManager(lesson)}
                        >
                          <Settings className="h-3.5 w-3.5" />
                          {lesson.manager_label || "管理"}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 shrink-0 whitespace-nowrap px-2 text-xs text-text-secondary hover:text-text-base"
                        onClick={() => openEditLesson(lesson)}
                        aria-label={`编辑${lesson.title}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        编辑
                      </Button>
                      {!lesson.is_builtin && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0 text-text-tertiary hover:text-destructive"
                          onClick={() => setDeleteTarget({ kind: "lesson", item: lesson })}
                          aria-label={`删除${lesson.title}`}
                          title="删除公开课"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <div className="ml-1 flex shrink-0 items-center gap-1.5 border-l border-[var(--ws-color-border-secondary)] pl-2.5">
                        <Switch
                          className="ws-it-entry-switch"
                          aria-label={`启用${lesson.title}`}
                          checked={lesson.is_enabled}
                          disabled={busyId === `lesson-${lesson.id}`}
                          onCheckedChange={(checked) => void toggleLessonEnabled(lesson, checked)}
                        />
                        <span
                          className={`whitespace-nowrap text-xs ${
                            lesson.is_enabled ? "font-medium text-primary" : "text-text-tertiary"
                          }`}
                        >
                          {lesson.is_enabled ? "启用" : "停用"}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* 分类管理视图 */
        <div className="divide-y divide-[var(--ws-color-border-secondary)]">
          <div className="hidden items-center justify-between bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs font-medium text-text-secondary md:flex">
            <span className="flex-1">分类名称与简介</span>
            <span className="w-24 text-center">课程数</span>
            <span className="w-24 text-center">排序</span>
            <span className="w-56 text-right">操作与前台显示</span>
          </div>

          {categories.length === 0 ? (
            <div className="py-12 text-center text-sm text-text-tertiary">
              暂无分类，点击右上角「新建分类」创建。
            </div>
          ) : (
            categories.map((cat, idx) => {
              const tone = getOpenLessonCategoryTone(cat.slug);
              return (
                <div
                  key={cat.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-3 py-3 transition-colors hover:bg-[var(--ws-color-hover-bg)] ${
                    !cat.is_active ? "opacity-65" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
                        style={{ color: tone.fg, background: tone.bg }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: tone.fg }}
                          aria-hidden="true"
                        />
                        {cat.name}
                      </span>
                      <span className="font-mono text-xs text-text-tertiary">/{cat.slug}</span>
                    </div>
                    {cat.description && (
                      <p className="m-0 mt-1 text-xs text-text-tertiary">{cat.description}</p>
                    )}
                  </div>

                  <div className="text-center font-mono text-xs text-text-secondary tabular-nums md:w-24">
                    {cat.lesson_count} 门
                  </div>

                  <div className="flex items-center justify-center gap-0.5 md:w-24">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-text-tertiary hover:text-text-base"
                      disabled={idx === 0 || busyId === `move-cat-${cat.id}`}
                      onClick={() => void moveCategory(idx, -1)}
                      aria-label={`上移分类${cat.name}`}
                      title="上移"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <span className="w-7 text-center font-mono text-xs text-text-tertiary tabular-nums">
                      {cat.sort_order}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-text-tertiary hover:text-text-base"
                      disabled={idx === categories.length - 1 || busyId === `move-cat-${cat.id}`}
                      onClick={() => void moveCategory(idx, 1)}
                      aria-label={`下移分类${cat.name}`}
                      title="下移"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-1.5 md:w-56">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-text-secondary hover:text-text-base"
                      onClick={() => openEditCategory(cat)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      编辑
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-text-tertiary hover:text-destructive"
                      onClick={() => setDeleteTarget({ kind: "category", item: cat })}
                      aria-label={`删除分类${cat.name}`}
                      title="删除分类"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                    <div className="ml-1 flex shrink-0 items-center gap-1.5 border-l border-[var(--ws-color-border-secondary)] pl-2.5">
                      <Switch
                        className="ws-it-entry-switch"
                        aria-label={`启用分类${cat.name}`}
                        checked={cat.is_active}
                        disabled={busyId === `cat-${cat.id}`}
                        onCheckedChange={(checked) => void toggleCategoryActive(cat, checked)}
                      />
                      <span
                        className={`whitespace-nowrap text-xs ${
                          cat.is_active ? "font-medium text-primary" : "text-text-tertiary"
                        }`}
                      >
                        {cat.is_active ? "显示" : "隐藏"}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 分类新建/编辑弹窗 */}
      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingCat ? "编辑公开课分类" : "新建公开课分类"}</DialogTitle>
            <DialogDescription>
              用于在前台公开课页面按主题分组展示，如 AI、Python、校本课等。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void saveCategory(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cat-name">分类名称</Label>
              <Input
                id="cat-name"
                value={catForm.name}
                onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="例如：AI、Python、校本课"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cat-slug">URL 标识（选填）</Label>
                <Input
                  id="cat-slug"
                  value={catForm.slug}
                  onChange={(e) => setCatForm((f) => ({ ...f, slug: e.target.value }))}
                  placeholder="留空自动生成"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cat-sort">排序（越小越靠前）</Label>
                <Input
                  id="cat-sort"
                  type="number"
                  value={catForm.sort_order}
                  onChange={(e) => setCatForm((f) => ({ ...f, sort_order: Number(e.target.value) }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cat-desc">分类简介（选填）</Label>
              <Input
                id="cat-desc"
                value={catForm.description}
                onChange={(e) => setCatForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="一句话概括该分类的课程方向"
              />
            </div>
            <div className="flex items-center justify-between rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3 py-2.5">
              <div>
                <Label htmlFor="cat-active" className="text-sm font-medium">前台显示该分类</Label>
                <p className="m-0 text-xs text-text-tertiary">停用后该分类及其下课程在前台隐藏</p>
              </div>
              <Switch
                id="cat-active"
                checked={catForm.is_active}
                onCheckedChange={(checked) => setCatForm((f) => ({ ...f, is_active: checked }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCatDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={busyId === "save-cat"}>
                {busyId === "save-cat" && <Loader2 className="h-4 w-4 animate-spin" />}
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 公开课新建/编辑弹窗 */}
      <Dialog open={lessonDialogOpen} onOpenChange={setLessonDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingLesson ? "编辑公开课" : "新增公开课"}</DialogTitle>
            <DialogDescription>
              支持直接上传双端 HTML 课件包（.zip，零部署即传即用）或配置站内/外部链接。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void saveLesson(e)} className="space-y-4">
            {!editingLesson && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLessonForm((f) => ({ ...f, lesson_type: "package", open_in_new_tab: true }))}
                  className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--ws-radius-sm)] border px-3 py-2 text-xs font-medium transition-colors ${
                    lessonForm.lesson_type === "package"
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-primary"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary"
                  }`}
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  双端课件包 (.zip)
                </button>
                <button
                  type="button"
                  onClick={() => setLessonForm((f) => ({ ...f, lesson_type: "link" }))}
                  className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--ws-radius-sm)] border px-3 py-2 text-xs font-medium transition-colors ${
                    lessonForm.lesson_type === "link"
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-primary"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary"
                  }`}
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  站内 / 外部链接
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lesson-title">公开课名称</Label>
                <Input
                  id="lesson-title"
                  value={lessonForm.title}
                  onChange={(e) => setLessonForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="例如：图像识别体验课"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lesson-category">所属分类</Label>
                <Select
                  value={lessonForm.category_id}
                  onValueChange={(value) => setLessonForm((f) => ({ ...f, category_id: value }))}
                >
                  <SelectTrigger id="lesson-category" className="h-9 text-sm">
                    <SelectValue placeholder="选择分类" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNCAT_VALUE}>未分类</SelectItem>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={String(cat.id)}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="lesson-subtitle">简短说明</Label>
              <Input
                id="lesson-subtitle"
                value={lessonForm.subtitle}
                onChange={(e) => setLessonForm((f) => ({ ...f, subtitle: e.target.value }))}
                placeholder="显示在公开课卡片上的简短描述"
              />
            </div>

            {lessonForm.lesson_type === "package" ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="lesson-zip">课件资源包（.zip，含 student.html / teacher.html）</Label>
                  <input
                    id="lesson-zip"
                    type="file"
                    accept=".zip"
                    className="sr-only"
                    onChange={(e) => setPendingZipFile(e.target.files?.[0] || null)}
                  />
                  <div className="flex items-center justify-between gap-2 rounded-[var(--ws-radius-sm)] border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 py-2 transition-colors hover:border-[var(--ws-color-primary)]">
                    <label
                      htmlFor="lesson-zip"
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs text-text-secondary"
                    >
                      <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-2.5 font-medium text-text-base">
                        <Upload className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        选择文件
                      </span>
                      <span className="truncate font-mono text-xs text-text-secondary">
                        {pendingZipFile
                          ? `${pendingZipFile.name} (${Math.max(1, Math.round(pendingZipFile.size / 1024))} KB)`
                          : "未选择文件 · 请选择 .zip 压缩包"}
                      </span>
                    </label>
                    {pendingZipFile && (
                      <button
                        type="button"
                        aria-label="清除已选压缩包"
                        onClick={() => setPendingZipFile(null)}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-text-tertiary hover:bg-[var(--ws-color-surface-2)] hover:text-text-base"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="m-0 text-xs text-text-tertiary">
                    {editingLesson?.package_version
                      ? `当前已上传 v${editingLesson.package_version}（学生端：${editingLesson.student_entry || "未设"}）；重新选择 .zip 可热覆盖更新，也可前往「联调工作台」双窗调试。`
                      : "上传后立即生效，免打包免重启；保存后可进入「联调工作台」使用 AI 适配排错。"}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lesson-tutor">课堂 AI 学习助教（选填，集成在学生页右侧）</Label>
                  <Select
                    value={lessonForm.tutor_agent_id}
                    onValueChange={(value) => setLessonForm((f) => ({ ...f, tutor_agent_id: value }))}
                  >
                    <SelectTrigger id="lesson-tutor" className="h-9 text-sm">
                      <SelectValue placeholder="不绑定学习助教" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_AGENT_VALUE}>不绑定学习助教</SelectItem>
                      {bindableAgents.map((agent) => (
                        <SelectItem key={agent.id} value={String(agent.id)}>
                          {agent.name}{agent.is_active ? "" : "（隐藏）"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="lesson-href">访问链接</Label>
                <Input
                  id="lesson-href"
                  value={lessonForm.href}
                  disabled={!!editingLesson?.is_builtin}
                  onChange={(e) => setLessonForm((f) => ({ ...f, href: e.target.value }))}
                  placeholder="/games/xxx 或 https://example.com/lesson"
                  required={!editingLesson?.is_builtin}
                />
                {editingLesson?.is_builtin && (
                  <p className="m-0 text-xs text-text-tertiary">内置互动课的站内路径固定，不可修改</p>
                )}
              </div>
            )}

            {/* 可视化图标选择器 */}
            <div className="space-y-1.5">
              <Label>课程图标</Label>
              <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="课程图标">
                {OPEN_LESSON_ICON_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const selected = lessonForm.icon_key === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setLessonForm((f) => ({ ...f, icon_key: opt.key }))}
                      className={`flex flex-col items-center gap-1 rounded-[var(--ws-radius-sm)] border px-2 py-2 text-xs transition-colors ${
                        selected
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-medium text-primary"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:bg-[var(--ws-color-hover-bg)]"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span className="truncate max-w-full">{opt.label.split(" / ")[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Label htmlFor="lesson-sort" className="text-xs whitespace-nowrap">排序值</Label>
                <Input
                  id="lesson-sort"
                  type="number"
                  className="h-8 w-20 bg-[var(--ws-color-surface)] text-sm font-mono tabular-nums"
                  value={lessonForm.sort_order}
                  onChange={(e) => setLessonForm((f) => ({ ...f, sort_order: Number(e.target.value) }))}
                />
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="lesson-newtab"
                  checked={lessonForm.open_in_new_tab}
                  onCheckedChange={(checked) =>
                    setLessonForm((f) => ({ ...f, open_in_new_tab: checked }))
                  }
                />
                <Label htmlFor="lesson-newtab" className="text-xs whitespace-nowrap">新窗口打开</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="lesson-enabled"
                  checked={lessonForm.is_enabled}
                  onCheckedChange={(checked) =>
                    setLessonForm((f) => ({ ...f, is_enabled: checked }))
                  }
                />
                <Label htmlFor="lesson-enabled" className="text-xs whitespace-nowrap">前台启用</Label>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLessonDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={busyId === "save-lesson"}>
                {busyId === "save-lesson" && <Loader2 className="h-4 w-4 animate-spin" />}
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 删除确认弹窗 */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={deleteTarget?.kind === "category" ? "删除公开课分类" : "删除公开课"}
        description={
          deleteTarget?.kind === "category"
            ? deleteTarget.item.lesson_count > 0
              ? `确定删除分类「${deleteTarget.item.name}」吗？该分类下的 ${deleteTarget.item.lesson_count} 门公开课不会被删除，将自动归入「未分类」。`
              : `确定删除分类「${deleteTarget.item.name}」吗？`
            : deleteTarget
              ? `确定删除公开课「${deleteTarget.item.title}」吗？删除后前台将不再显示该入口。`
              : ""
        }
        confirmText="确认删除"
        variant="destructive"
        loading={busyId === "confirm-delete"}
        onConfirm={handleConfirmDelete}
      />
    </AdminPage>
  );
};

export default OpenLessonsManager;
