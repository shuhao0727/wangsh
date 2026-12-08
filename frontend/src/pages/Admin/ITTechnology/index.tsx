import { useNavigate, useSearchParams } from "react-router-dom";
import { showMessage } from "@/lib/toast";
import React, { useState, useEffect, useCallback, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  FlaskConical,
  GitMerge,
  Code,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Cpu,
  Sparkles,
  Bot,
  BookOpen,
  Brain,
  Wrench,
  Gamepad2,
  Shuffle,
  Presentation,
  LockKeyhole,
  FolderKanban,
  ClipboardList,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  ArrowLeft,
  TreePine,
} from "lucide-react";
import { AdminPage } from "@/components/Admin";
import DianmingManager from "./DianmingManager";
import AgentConfigModal from "./components/AgentConfigModal";
import MindMapManager from "./learning/MindMapManager";
import KnnManager from "./KnnManager";
import ITExamManager from "./ITExamManager";
import { featureFlagsApi } from "@/services/system/featureFlags";
import { logger } from "@services/logger";
import useAuth from "@hooks/useAuth";
import { canManageITGameRepo } from "@components/Auth/ITGamesAccess";
import { canAccessRoles, canManageFeatureFlags, IT_TECHNOLOGY_MANAGEMENT_ROLES } from "@components/Auth/roleAccess";

type SubLink = {
  label: string;
  href: string;
  icon: React.ReactNode;
  external?: boolean;
};

type AppConfig = {
  key: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  color: string;
  bg: string;
  category: string;
  hasManager: boolean;
  managerLabel?: string;
  hasFeatureFlag?: boolean;
  frontHref?: string;
  frontNewTab?: boolean;
  actionHref?: string;
  subLinks?: SubLink[];
};

const buildLearningSubLinks = (mod: "ml" | "ai" | "agents"): SubLink[] => [
  { icon: <BookOpen className="h-3.5 w-3.5" />, label: "归档·学习书", href: `/admin/it-technology/learning/${mod}` },
  { icon: <Brain className="h-3.5 w-3.5" />, label: "归档·学习地图", href: `/admin/it-technology/mindmap/${mod}` },
  { icon: <FlaskConical className="h-3.5 w-3.5" />, label: "归档·动手实验", href: `/admin/it-technology/learning/${mod}/experiments` },
  { icon: <Wrench className="h-3.5 w-3.5" />, label: "归档·工具箱", href: `/admin/it-technology/learning/${mod}/tools` },
];

const appConfigs: AppConfig[] = [
  {
    key: "it_python_lab",
    title: "Python 实验室",
    subtitle: "浏览器 Python 编程、可视化单步调试与 AI 助教",
    icon: <Code className="h-4 w-4" />,
    color: "var(--ws-color-success)",
    bg: "var(--ws-color-success-soft)",
    category: "工具与娱乐",
    hasManager: true,
    managerLabel: "智能体配置",
    frontHref: "/it-technology/python-lab",
  },
  {
    key: "it_dianming",
    title: "随机点名",
    subtitle: "按年级与班级维护学生点名名单",
    icon: <Shuffle className="h-4 w-4" />,
    color: "var(--ws-color-primary)",
    bg: "var(--ws-color-primary-soft)",
    category: "工具与娱乐",
    hasManager: true,
    managerLabel: "名单管理",
    frontHref: "/it-technology?view=rollcall",
  },
  {
    key: "it_quiet_tree",
    title: "安静树",
    subtitle: "林间分贝监测、成长小树与静音守护",
    icon: <TreePine className="h-4 w-4" />,
    color: "var(--ws-color-success)",
    bg: "var(--ws-color-success-soft)",
    category: "工具与娱乐",
    hasManager: true,
    managerLabel: "打开工具",
    frontHref: "/it-technology/quiet-tree",
    frontNewTab: true,
    actionHref: "/it-technology/quiet-tree",
  },
  {
    key: "it_game_repo",
    title: "游戏资源",
    subtitle: "课堂教学游戏安装包上传与分类管理",
    icon: <Gamepad2 className="h-4 w-4" />,
    color: "var(--ws-color-violet)",
    bg: "var(--ws-color-violet-soft)",
    category: "工具与娱乐",
    hasManager: true,
    managerLabel: "资源管理",
    frontHref: "/it-technology/games",
  },
  {
    key: "it_mindmap",
    title: "思维导图",
    subtitle: "课程思维导图模板与学生作品管理",
    icon: <GitMerge className="h-4 w-4" />,
    color: "var(--ws-color-warning)",
    bg: "var(--ws-color-warning-soft)",
    category: "工具与娱乐",
    hasManager: true,
    managerLabel: "导图管理",
    frontHref: "/mindmaps",
  },
  {
    key: "it_machine_learning",
    title: "机器学习",
    subtitle: "12 节五步交互课堂与 16 章原资料归档",
    icon: <Cpu className="h-4 w-4" />,
    color: "var(--ws-color-indigo)",
    bg: "var(--ws-color-indigo-soft)",
    category: "AI课程",
    hasManager: false,
    frontHref: "/it-technology/ml",
    frontNewTab: true,
    subLinks: [
      ...buildLearningSubLinks("ml"),
      { icon: <BookOpen className="h-3.5 w-3.5" />, label: "百科编辑器", href: "/admin/it-technology/ml-book-editor" },
    ],
  },
  {
    key: "it_ai_exploration",
    title: "深度学习与大模型",
    subtitle: "10 节五步交互课堂与 18 章原资料归档",
    icon: <Sparkles className="h-4 w-4" />,
    color: "var(--ws-color-primary)",
    bg: "var(--ws-color-primary-soft)",
    category: "AI课程",
    hasManager: false,
    frontHref: "/it-technology/ai",
    frontNewTab: true,
    subLinks: buildLearningSubLinks("ai"),
  },
  {
    key: "it_agent_exploration",
    title: "AI 智能体",
    subtitle: "10 节五步交互课堂与 15 章原资料归档",
    icon: <Bot className="h-4 w-4" />,
    color: "var(--ws-color-violet)",
    bg: "var(--ws-color-violet-soft)",
    category: "AI课程",
    hasManager: false,
    frontHref: "/it-technology/agents",
    frontNewTab: true,
    subLinks: buildLearningSubLinks("agents"),
  },
  {
    key: "it_open_lessons",
    title: "公开课目录与分类管理",
    subtitle: "统一管理 AI、Python、校本课等公开课分类、内置互动课及新增公开课",
    icon: <Presentation className="h-4 w-4" />,
    color: "var(--ws-color-indigo)",
    bg: "var(--ws-color-indigo-soft)",
    category: "公开课",
    hasManager: true,
    managerLabel: "进入管理",
    hasFeatureFlag: false,
    frontHref: "/it-technology?category=lessons",
    subLinks: [
      { icon: <FolderKanban className="h-3.5 w-3.5" />, label: "分类管理", href: "/admin/it-technology/open-lessons?tab=categories" },
      { icon: <ClipboardList className="h-3.5 w-3.5" />, label: "KNN 批次管理", href: "/admin/it-technology?view=knn" },
      { icon: <LockKeyhole className="h-3.5 w-3.5" />, label: "密码锁配置", href: "/admin/games/config" },
      { icon: <Sparkles className="h-3.5 w-3.5" />, label: "AI 同学课堂", href: "/games/ai-partner/index.html", external: true },
    ],
  },
  {
    key: "it_exam_bank",
    title: "会考题库与AI阅卷",
    subtitle: "三大去重母题库、常考知识点与 AI 阅卷配置",
    icon: <BookOpen className="h-4 w-4" />,
    color: "var(--ws-color-primary)",
    bg: "var(--ws-color-primary-soft)",
    category: "信息技术会考",
    hasManager: true,
    managerLabel: "题库配置",
    hasFeatureFlag: false,
    frontHref: "/it-technology/exam",
  },
  {
    key: "it_exam_analytics",
    title: "会考成绩与学情中心",
    subtitle: "按学年班级查看模拟考成绩、掌握度与错题排行",
    icon: <ClipboardList className="h-4 w-4" />,
    color: "var(--ws-color-success)",
    bg: "var(--ws-color-success-soft)",
    category: "信息技术会考",
    hasManager: true,
    managerLabel: "成绩学情",
    hasFeatureFlag: false,
    frontHref: "/it-technology/exam?tab=records",
  },
];

const appGroups = ["工具与娱乐", "AI课程", "公开课", "信息技术会考"];
const OPEN_COURSE_FLAG_KEY = "it_game_lock_cracker";
const EXAM_FLAG_KEY = "it_exam";
type ExamTab = "bank" | "knowledge" | "analytics" | "ai";
const EXAM_TAB_TITLES: Record<ExamTab, string> = {
  bank: "题库与白名单管理",
  knowledge: "常考知识点维护",
  analytics: "学生成绩与学情中心",
  ai: "AI 阅卷配置",
};
const flaggedApps = [
  ...appConfigs.filter((app) => app.hasFeatureFlag !== false),
  { key: OPEN_COURSE_FLAG_KEY, title: "公开课" },
  { key: EXAM_FLAG_KEY, title: "信息技术会考" },
];

const AdminITTechnology: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const auth = useAuth();
  const canToggleFlags = canManageFeatureFlags(auth.user?.role_code);
  const canManageApps = canAccessRoles(auth.user?.role_code, IT_TECHNOLOGY_MANAGEMENT_ROLES);
  const [agentConfigVisible, setAgentConfigVisible] = useState(false);
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [flagsLoading, setFlagsLoading] = useState<boolean>(canManageApps);
  const [flagsRefreshing, setFlagsRefreshing] = useState(false);
  const hasLoadedFlagsRef = useRef(false);
  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const isReadingFlagsRef = useRef(false);
  const savingKeysRef = useRef<Set<string>>(new Set());
  const bulkEnablingRef = useRef(false);
  const [flagLoadError, setFlagLoadError] = useState("");
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [bulkEnabling, setBulkEnabling] = useState(false);
  const isReadingFlags = flagsLoading || flagsRefreshing;
  const hasSavingFlag = Object.values(loading).some(Boolean);
  const isSavingAny = bulkEnabling || hasSavingFlag;
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [examTab, setExamTab] = useState<ExamTab>(() =>
    params.get("view") === "exam-analytics" ? "analytics" : "bank",
  );

  const toggleGroup = useCallback((group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  }, []);

  const allGroupsCollapsed = appGroups.every((g) => collapsedGroups[g]);

  const toggleAllGroups = useCallback(() => {
    setCollapsedGroups((prev) => {
      const collapseAll = !appGroups.every((g) => prev[g]);
      const next: Record<string, boolean> = {};
      appGroups.forEach((g) => {
        next[g] = collapseAll;
      });
      return next;
    });
  }, []);

  const activeView = params.get("view") || "dashboard";

  useEffect(() => {
    if (activeView === "exam-analytics") {
      setExamTab("analytics");
    } else if (activeView === "exam-bank") {
      setExamTab("bank");
    }
  }, [activeView]);

  const handleExamTabChange = useCallback(
    (nextTab: ExamTab) => {
      setExamTab(nextTab);
      if (nextTab === "bank" || nextTab === "analytics") {
        const targetView = nextTab === "analytics" ? "exam-analytics" : "exam-bank";
        if (activeView !== targetView) {
          setParams(
            (previous) => {
              const next = new URLSearchParams(previous);
              next.set("view", targetView);
              next.delete("batch");
              return next;
            },
            { replace: true },
          );
        }
      }
    },
    [activeView, setParams],
  );

  const clearSubView = useCallback(() => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("view");
      next.delete("batch");
      return next;
    });
  }, [setParams]);

  const openSubView = useCallback(
    (viewName: string) => {
      setParams((previous) => {
        const next = new URLSearchParams(previous);
        next.set("view", viewName);
        if (viewName !== "knn") next.delete("batch");
        return next;
      });
    },
    [setParams],
  );

  const loadFlags = useCallback(
    async (isRefresh = false) => {
      if (!canManageApps) {
        loadSeqRef.current += 1;
        isReadingFlagsRef.current = false;
        hasLoadedFlagsRef.current = false;
        setFlags({});
        setFlagLoadError("");
        setFlagsLoading(false);
        setFlagsRefreshing(false);
        return;
      }
      if (isRefresh && (isReadingFlagsRef.current || bulkEnablingRef.current || savingKeysRef.current.size > 0)) {
        return;
      }
      const seq = ++loadSeqRef.current;
      isReadingFlagsRef.current = true;
      if (isRefresh || hasLoadedFlagsRef.current) {
        setFlagsRefreshing(true);
      } else {
        setFlagsLoading(true);
      }
      setFlagLoadError("");
      try {
        const newFlags: Record<string, boolean> = {};
        if (canToggleFlags) {
          const results = await featureFlagsApi.list();
          if (!mountedRef.current || seq !== loadSeqRef.current) return;
          const byKey = new Map(results.map((flag) => [flag.key, flag]));
          flaggedApps.forEach((app) => {
            const flagKey = `${app.key}_enabled`;
            const storedEnabled = byKey.get(flagKey)?.value?.enabled;
            newFlags[flagKey] = storedEnabled === true;
          });
          if (byKey.get("it_quiet_tree_enabled")?.value?.enabled === undefined) {
            newFlags.it_quiet_tree_enabled = newFlags.it_dianming_enabled === true;
          }
        } else {
          const results = await Promise.allSettled(
            flaggedApps.map((app) => featureFlagsApi.getPublic(`${app.key}_enabled`)),
          );
          if (!mountedRef.current || seq !== loadSeqRef.current) return;
          let failedCount = 0;
          let quietTreeExplicit = false;
          results.forEach((result, index) => {
            if (result.status === "fulfilled") {
              const enabledVal = result.value.value?.enabled;
              if (result.value.key === "it_quiet_tree_enabled" && typeof enabledVal === "boolean") {
                quietTreeExplicit = true;
              }
              newFlags[result.value.key] = enabledVal === true;
            } else {
              failedCount += 1;
              logger.error(
                `Failed to fetch feature flag ${flaggedApps[index].key}_enabled`,
                result.reason,
              );
            }
          });
          if (
            !quietTreeExplicit &&
            Object.prototype.hasOwnProperty.call(newFlags, "it_quiet_tree_enabled") &&
            Object.prototype.hasOwnProperty.call(newFlags, "it_dianming_enabled")
          ) {
            newFlags.it_quiet_tree_enabled = newFlags.it_dianming_enabled;
          }
          if (failedCount > 0) {
            setFlagLoadError(
              failedCount === results.length
                ? "功能开关加载失败，请刷新页面后重试。"
                : "部分功能开关加载失败，未加载的应用状态暂不可用。",
            );
          }
        }
        setFlags(newFlags);
      } catch (error) {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        logger.error("Failed to fetch feature flags", error);
        setFlags({});
        setFlagLoadError("功能开关加载失败，请刷新页面后重试。");
      } finally {
        if (mountedRef.current && seq === loadSeqRef.current) {
          hasLoadedFlagsRef.current = true;
          isReadingFlagsRef.current = false;
          setFlagsLoading(false);
          setFlagsRefreshing(false);
        }
      }
    },
    [canManageApps, canToggleFlags],
  );

  useEffect(() => {
    mountedRef.current = true;
    void loadFlags(false);
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
      isReadingFlagsRef.current = false;
    };
  }, [loadFlags]);

  const handleToggle = async (key: string, checked: boolean) => {
    if (!canToggleFlags || isReadingFlagsRef.current || bulkEnablingRef.current || savingKeysRef.current.has(key)) {
      return;
    }
    loadSeqRef.current += 1;
    savingKeysRef.current.add(key);
    setLoading((prev) => ({ ...prev, [key]: true }));
    try {
      await featureFlagsApi.save({
        key: `${key}_enabled`,
        value: { enabled: checked },
      });
      if (!mountedRef.current) return;
      setFlags((prev) => ({ ...prev, [`${key}_enabled`]: checked }));
      showMessage.success(`${checked ? "已启用" : "已禁用"}应用`);
    } catch (_error) {
      if (mountedRef.current) {
        showMessage.error("操作失败");
      }
    } finally {
      savingKeysRef.current.delete(key);
      if (mountedRef.current) {
        setLoading((prev) => ({ ...prev, [key]: false }));
      }
    }
  };

  const handleEnableAll = async () => {
    if (!canToggleFlags || isReadingFlagsRef.current || bulkEnablingRef.current || savingKeysRef.current.size > 0) {
      return;
    }
    const disabledApps = flaggedApps.filter((app) => flags[`${app.key}_enabled`] !== true);
    if (disabledApps.length === 0) {
      showMessage.info("全部前台入口均已开启");
      return;
    }
    loadSeqRef.current += 1;
    bulkEnablingRef.current = true;
    setBulkEnabling(true);
    let shouldReload = false;
    try {
      const results = await Promise.allSettled(
        disabledApps.map((app) =>
          featureFlagsApi.save({
            key: `${app.key}_enabled`,
            value: { enabled: true },
          }),
        ),
      );
      if (!mountedRef.current) return;
      const succeededKeys: string[] = [];
      let failedCount = 0;
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          succeededKeys.push(`${disabledApps[index].key}_enabled`);
        } else {
          failedCount += 1;
        }
      });
      if (succeededKeys.length > 0) {
        setFlags((prev) => {
          const next = { ...prev };
          succeededKeys.forEach((flagKey) => {
            next[flagKey] = true;
          });
          return next;
        });
      }
      if (failedCount > 0) {
        showMessage.error("批量开启失败，请重试");
        shouldReload = true;
      } else {
        showMessage.success(`已开启全部 ${flaggedApps.length} 个前台应用入口`);
      }
    } finally {
      bulkEnablingRef.current = false;
      if (mountedRef.current) {
        setBulkEnabling(false);
      }
    }
    if (shouldReload && mountedRef.current) {
      void loadFlags(true);
    }
  };

  const renderSubViewHeader = (title: string, actions?: React.ReactNode) => (
    <header className="mb-3.5 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="sm"
          className="h-[var(--ws-control-height-sm)] px-2 text-text-secondary hover:text-text-base"
          onClick={clearSubView}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          返回 IT 应用管理
        </Button>
        <span className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" aria-hidden="true" />
        <h2 className="truncate text-sm font-medium text-text-base">{title}</h2>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );

  if (activeView === "exam-bank" || activeView === "exam-analytics") {
    return (
      <AdminPage scrollable={false}>
        {renderSubViewHeader(
          `信息技术会考 · ${EXAM_TAB_TITLES[examTab]}`,
          <Button
            variant="outline"
            size="sm"
            className="h-[var(--ws-control-height-sm)]"
            onClick={() => navigate("/it-technology/exam")}
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            打开前台会考系统
          </Button>,
        )}
        <div className="flex min-h-0 flex-1 flex-col">
          <ITExamManager
            initialTab={activeView === "exam-analytics" ? "analytics" : "bank"}
            onTabChange={handleExamTabChange}
          />
        </div>
      </AdminPage>
    );
  }

  if (activeView === "knn") {
    return (
      <AdminPage scrollable={false}>
        <KnnManager
          backLabel={canManageApps ? "返回 IT 应用管理" : "管理首页"}
          onBack={() => {
            if (!canManageApps) {
              void navigate("/admin/dashboard");
              return;
            }
            clearSubView();
          }}
        />
      </AdminPage>
    );
  }

  if (activeView === "dianming") {
    return (
      <AdminPage scrollable={false}>
        {renderSubViewHeader(
          "随机点名 · 班级名单管理",
          <Button
            variant="outline"
            size="sm"
            className="h-[var(--ws-control-height-sm)]"
            onClick={() => navigate("/it-technology?view=rollcall")}
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            打开前台点名
          </Button>,
        )}
        <div className="flex flex-1 min-h-0 flex-col">
          <DianmingManager />
        </div>
      </AdminPage>
    );
  }

  if (activeView === "mindmap") {
    return (
      <AdminPage scrollable={false}>
        {renderSubViewHeader(
          "思维导图 · 导图管理",
          <Button
            variant="outline"
            size="sm"
            className="h-[var(--ws-control-height-sm)]"
            onClick={() => navigate("/mindmaps")}
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            打开导图广场
          </Button>,
        )}
        <div className="flex flex-1 min-h-0 flex-col">
          <MindMapManager embedded />
        </div>
      </AdminPage>
    );
  }

  if (activeView === "ml" || activeView === "ai" || activeView === "agents") {
    const mod = activeView;
    const label =
      mod === "ml" ? "机器学习" : mod === "ai" ? "深度学习与大模型" : "AI 智能体";
    const links = buildLearningSubLinks(mod);
    return (
      <AdminPage scrollable={true}>
        {renderSubViewHeader(
          `${label} · 内容管理`,
          <>
            {mod === "ml" && (
              <Button
                size="sm"
                className="h-[var(--ws-control-height-sm)]"
                onClick={() => navigate("/admin/it-technology/ml-book-editor")}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                打开百科学习书编辑器
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height-sm)]"
              onClick={() => navigate(`/it-technology/${mod}`)}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              打开前台课程
            </Button>
          </>,
        )}
        <section aria-label={`${label}内容入口`}>
          <ul className="divide-y divide-[var(--ws-color-border-secondary)] border-b border-[var(--ws-color-border-secondary)]">
            {links.map((l) => (
              <li key={l.href}>
                <button
                  type="button"
                  onClick={() => navigate(l.href)}
                  className="flex w-full items-center justify-between gap-3 px-2 py-3.5 text-left transition-colors hover:bg-[var(--ws-color-hover-bg)]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-content-center rounded-sm bg-primary-soft text-primary ring-1 ring-inset ring-[var(--ws-color-border-secondary)]">
                      {l.icon}
                    </span>
                    <span className="truncate text-sm font-medium text-text-base">{l.label}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </AdminPage>
    );
  }

  const openManager = (key: string) => {
    if (key === "it_knn") {
      openSubView("knn");
      return;
    }
    const app = appConfigs.find((item) => item.key === key);
    if (app?.actionHref) {
      window.open(app.actionHref, "_blank", "noopener,noreferrer");
      return;
    }
    if (key === "it_dianming") openSubView("dianming");
    if (key === "it_python_lab") {
      if (!canToggleFlags) return;
      setAgentConfigVisible(true);
    }
    if (key === "it_machine_learning") void navigate("/admin/it-technology/ml-book-editor");
    if (key === "it_ai_exploration") openSubView("ai");
    if (key === "it_agent_exploration") openSubView("agents");
    if (key === "it_mindmap") openSubView("mindmap");
    if (key === "it_open_lessons") void navigate("/admin/it-technology/open-lessons");
    if (key === "it_game_lock_cracker") void navigate("/admin/games/config");
    if (key === "it_game_repo") void navigate("/admin/it-technology/games");
    if (key === "it_exam_bank") {
      setExamTab("bank");
      openSubView("exam-bank");
    }
    if (key === "it_exam_analytics") {
      setExamTab("analytics");
      openSubView("exam-analytics");
    }
  };

  const knownFlagCount = flaggedApps.filter((app) =>
    Object.prototype.hasOwnProperty.call(flags, `${app.key}_enabled`),
  ).length;
  const enabledFlagCount = flaggedApps.filter((app) => flags[`${app.key}_enabled`] === true).length;

  return (
    <AdminPage>
      <div className="ws-it-app-catalog">
        <header className="ws-c1-stat-inline mb-1!">
          <h2 className="sr-only">应用管理</h2>
          <span className="ws-c1-stat-chip items-center!">
            <span
              className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary"
              aria-hidden="true"
            >
              <Cpu className="h-3.5 w-3.5" />
            </span>
            <span>应用总数</span>
            <strong className="text-primary!">{appConfigs.length}</strong>
          </span>
          <span className="ws-c1-stat-chip items-center!">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                !flagsLoading &&
                knownFlagCount === flaggedApps.length &&
                enabledFlagCount === flaggedApps.length &&
                flaggedApps.length > 0
                  ? "bg-success"
                  : "bg-[var(--ws-color-info)]"
              }`}
              aria-hidden="true"
            />
            <span>前台已启用</span>
            <strong>
              {flagsLoading || (knownFlagCount === 0 && flagsRefreshing)
                ? "读取中"
                : knownFlagCount === 0
                  ? "未获取"
                  : knownFlagCount < flaggedApps.length
                    ? `${enabledFlagCount}/${flaggedApps.length}（${flaggedApps.length - knownFlagCount} 项未获取）`
                    : `${enabledFlagCount}/${flaggedApps.length}`}
            </strong>
          </span>
          <span className="ws-c1-stat-chip items-center!">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-violet)]" aria-hidden="true" />
            <span>分组</span>
            <strong>{appGroups.length}</strong>
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height-sm)]"
              onClick={toggleAllGroups}
              aria-label={allGroupsCollapsed ? "全部展开" : "全部折叠"}
            >
              {allGroupsCollapsed ? (
                <>
                  <ChevronsUpDown className="h-3.5 w-3.5" />
                  全部展开
                </>
              ) : (
                <>
                  <ChevronsDownUp className="h-3.5 w-3.5" />
                  全部折叠
                </>
              )}
            </Button>
            {canToggleFlags && !flagsLoading && knownFlagCount > 0 && enabledFlagCount < flaggedApps.length && (
              <Button
                variant="outline"
                size="sm"
                className="h-[var(--ws-control-height-sm)]"
                disabled={isReadingFlags || isSavingAny}
                onClick={() => void handleEnableAll()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {bulkEnabling ? "开启中..." : "一键全开"}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:text-primary"
              disabled={isReadingFlags || isSavingAny}
              onClick={() => void loadFlags(true)}
              aria-label="刷新应用状态"
              title="刷新应用状态"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isReadingFlags ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </Button>
          </div>
        </header>

        {flagLoadError && (
          <div
            role="alert"
            className="rounded-sm border border-[var(--ws-color-error-light)] bg-error-soft px-4 py-2.5 text-sm text-destructive"
          >
            {flagLoadError}
          </div>
        )}

        {appGroups.map((group, index) => {
          const groupApps = appConfigs.filter((app) => app.category === group);
          const isOpenCourseGroup = group === "公开课";
          const isExamGroup = group === "信息技术会考";
          const groupMasterKey = isOpenCourseGroup ? OPEN_COURSE_FLAG_KEY : isExamGroup ? EXAM_FLAG_KEY : null;
          const groupFlaggedApps = groupApps.filter((app) => app.hasFeatureFlag !== false);
          const groupKnownCount = groupFlaggedApps.filter((app) =>
            Object.prototype.hasOwnProperty.call(flags, `${app.key}_enabled`),
          ).length;
          const groupEnabledCount = groupFlaggedApps.filter((app) => flags[`${app.key}_enabled`] === true).length;
          const masterFlagName = groupMasterKey ? `${groupMasterKey}_enabled` : "";
          const masterKnown = groupMasterKey ? Object.prototype.hasOwnProperty.call(flags, masterFlagName) : false;
          const masterEnabled = groupMasterKey ? flags[masterFlagName] === true : false;
          const isCollapsed = !!collapsedGroups[group];

          return (
            <section key={group} aria-labelledby={`it-group-${index}`} className="ws-it-group-section">
              <div className={`ws-it-group-header ${!isCollapsed ? "ws-it-group-header-expanded" : ""}`}>
                <button
                  type="button"
                  onClick={() => toggleGroup(group)}
                  aria-expanded={!isCollapsed}
                  aria-controls={`it-group-panel-${index}`}
                  className="ws-it-group-toggle group"
                >
                  <span className="flex items-center gap-2">
                    {isCollapsed ? (
                      <ChevronRight className="h-3.5 w-3.5 text-text-tertiary" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 text-text-tertiary" aria-hidden="true" />
                    )}
                    <span id={`it-group-${index}`} className="text-sm font-medium text-text-secondary">
                      {group}
                    </span>
                    <span className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs font-normal text-text-tertiary tabular-nums">
                      {groupApps.length} 项
                    </span>
                    <span
                      className="text-xs font-normal text-text-tertiary transition-colors group-hover:text-text-secondary"
                      aria-hidden="true"
                    >
                      {isCollapsed ? "展开" : "收起"}
                    </span>
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-3 pr-1.5">
                  {groupMasterKey ? (
                    <div className="ws-it-group-master-switch border-r-0! pr-0!">
                      <span className="text-xs text-text-secondary">{isExamGroup ? "会考前台总开关" : "公开课前台总开关"}</span>
                      {canToggleFlags && (
                        <Switch
                          className="ws-it-entry-switch"
                          aria-label={isExamGroup ? "信息技术会考前台入口" : "公开课前台入口"}
                          checked={masterEnabled}
                          disabled={!masterKnown || isReadingFlags || bulkEnabling || !!loading[groupMasterKey]}
                          onCheckedChange={(checked) => void handleToggle(groupMasterKey, checked)}
                        />
                      )}
                      <span
                        className={
                          masterKnown
                            ? masterEnabled
                              ? "text-xs font-medium text-primary"
                              : "text-xs text-text-tertiary"
                            : "text-xs text-text-secondary"
                        }
                      >
                        {masterKnown
                          ? masterEnabled
                            ? "已启用"
                            : "已禁用"
                          : isReadingFlags
                            ? "读取中"
                            : "未获取"}
                      </span>
                    </div>
                  ) : groupFlaggedApps.length > 0 ? (
                    <span className="font-mono text-xs text-text-tertiary tabular-nums">
                      {flagsLoading || (groupKnownCount === 0 && flagsRefreshing)
                        ? "读取中"
                        : groupKnownCount === 0
                          ? "未获取"
                          : groupKnownCount < groupFlaggedApps.length
                            ? `已启用 ${groupEnabledCount}/${groupFlaggedApps.length}（${groupFlaggedApps.length - groupKnownCount} 项未获取）`
                            : `已启用 ${groupEnabledCount}/${groupFlaggedApps.length}`}
                    </span>
                  ) : null}
                </div>
              </div>

              {!isCollapsed && (
                <ul id={`it-group-panel-${index}`} className="ws-it-list-panel" aria-label={group}>
                  {groupApps.map((app) => {
                    const flagKey = `${app.key}_enabled`;
                    const stateKnown = groupMasterKey
                      ? masterKnown
                      : Object.prototype.hasOwnProperty.call(flags, flagKey);
                    const enabled = groupMasterKey ? masterEnabled : flags[flagKey] === true;
                    const showManagerAction =
                      (app.hasManager || !!app.actionHref) &&
                      (app.key !== "it_game_repo" || canManageITGameRepo(auth.user?.role_code)) &&
                      (app.key !== "it_python_lab" || canToggleFlags);
                    const managerAriaLabel =
                      app.key === "it_knn"
                        ? "KNN 运动习惯采集管理"
                        : `${app.title}${app.managerLabel || "管理"}`;

                    return (
                      <li
                        key={app.key}
                        style={{ "--app-color": app.color, "--app-bg": app.bg } as React.CSSProperties}
                        className={`ws-it-list-row ${stateKnown && !enabled ? "ws-it-list-row-disabled" : ""}`}
                        aria-labelledby={`${app.key}-title`}
                      >
                        <div className="ws-it-card-top">
                          <div className="ws-it-row-main">
                            <span className="ws-it-tile-symbol" aria-hidden="true">
                              {app.icon}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <h3
                                  id={`${app.key}-title`}
                                  className="truncate text-sm font-medium leading-snug text-text-base"
                                >
                                  {app.title}
                                </h3>
                                {app.frontHref && (() => {
                                  const openInNewTab = Boolean(app.frontNewTab || app.frontHref.endsWith(".html"));
                                  return (
                                    <a
                                      href={app.frontHref}
                                      target={openInNewTab ? "_blank" : undefined}
                                      rel={openInNewTab ? "noopener noreferrer" : undefined}
                                      onClick={(e) => {
                                        if (!openInNewTab) {
                                          e.preventDefault();
                                          void navigate(app.frontHref!);
                                        }
                                      }}
                                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-text-tertiary transition-colors hover:bg-primary-soft hover:text-primary no-underline"
                                      title={`前往前台：${app.title}`}
                                      aria-label={`前往前台：${app.title}`}
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                    </a>
                                  );
                                })()}
                              </div>
                              <p className="mt-0.5 truncate text-xs text-text-tertiary">
                                {app.subtitle}
                              </p>
                            </div>
                          </div>

                          <div className="ws-it-row-actions">
                            {!isOpenCourseGroup && app.hasFeatureFlag !== false && (
                              <div className="ws-it-row-switch">
                                {canToggleFlags && (
                                  <Switch
                                    className="ws-it-entry-switch"
                                    aria-label={`${app.title}前台入口`}
                                    checked={enabled}
                                    disabled={!stateKnown || isReadingFlags || bulkEnabling || !!loading[app.key]}
                                    onCheckedChange={(checked) => void handleToggle(app.key, checked)}
                                  />
                                )}
                                <span
                                  className={
                                    stateKnown
                                      ? enabled
                                        ? "text-xs font-medium text-primary"
                                        : "text-xs text-text-tertiary"
                                      : "text-xs text-text-secondary"
                                  }
                                >
                                  {stateKnown
                                    ? enabled
                                      ? "已启用"
                                      : "已禁用"
                                    : isReadingFlags
                                      ? "读取中"
                                      : "未获取"}
                                </span>
                              </div>
                            )}

                            {showManagerAction && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="ws-it-tile-action"
                                aria-label={managerAriaLabel}
                                onClick={() => openManager(app.key)}
                              >
                                <span>{app.managerLabel || "管理"}</span>
                                {app.actionHref ? (
                                  <ExternalLink aria-hidden="true" />
                                ) : (
                                  <ChevronRight aria-hidden="true" />
                                )}
                              </Button>
                            )}
                          </div>
                        </div>

                        {app.subLinks && app.subLinks.length > 0 && (
                          <div className="ws-it-card-subbar">
                            {app.subLinks.map((sub) => (
                              <button
                                key={sub.href}
                                type="button"
                                onClick={() => {
                                  if (sub.external) window.open(sub.href, "_blank", "noopener,noreferrer");
                                  else void navigate(sub.href);
                                }}
                                className="ws-it-tile-sublink"
                              >
                                {sub.icon}
                                <span>{sub.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
        {canToggleFlags && (
          <AgentConfigModal visible={agentConfigVisible} onClose={() => setAgentConfigVisible(false)} />
        )}
      </div>
    </AdminPage>
  );
};

export default AdminITTechnology;
