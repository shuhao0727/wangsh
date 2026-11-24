import { useNavigate, useSearchParams } from "react-router-dom";
import { showMessage } from "@/lib/toast";
import React, { useState, useEffect, useCallback } from "react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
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
  LockKeyhole,
  ClipboardList,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  ArrowLeft,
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
  actionHref?: string;
  subLinks?: SubLink[];
};

const buildLearningSubLinks = (mod: "ml" | "ai" | "agents"): SubLink[] => [
  { icon: <BookOpen className="h-3.5 w-3.5" />, label: "学习书", href: `/admin/it-technology/learning/${mod}` },
  { icon: <Brain className="h-3.5 w-3.5" />, label: "学习地图", href: `/admin/it-technology/mindmap/${mod}` },
  { icon: <FlaskConical className="h-3.5 w-3.5" />, label: "动手实验", href: `/admin/it-technology/learning/${mod}/experiments` },
  { icon: <Wrench className="h-3.5 w-3.5" />, label: "工具箱", href: `/admin/it-technology/learning/${mod}/tools` },
];

const appConfigs: AppConfig[] = [
  {
    key: "it_python_lab",
    title: "Python 实验室",
    subtitle: "在线代码沙箱、DAP 调试与 AI 编程助手",
    icon: <Code className="h-4 w-4" />,
    color: "var(--ws-color-success)",
    bg: "color-mix(in srgb, var(--ws-color-success) 10%, transparent)",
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
    bg: "color-mix(in srgb, var(--ws-color-primary) 10%, transparent)",
    category: "工具与娱乐",
    hasManager: true,
    managerLabel: "名单管理",
    frontHref: "/it-technology?view=rollcall",
  },
  {
    key: "it_game_repo",
    title: "游戏资源",
    subtitle: "课堂教学游戏安装包上传与分类管理",
    icon: <Gamepad2 className="h-4 w-4" />,
    color: "var(--ws-color-purple)",
    bg: "color-mix(in srgb, var(--ws-color-purple) 10%, transparent)",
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
    bg: "color-mix(in srgb, var(--ws-color-warning) 10%, transparent)",
    category: "工具与娱乐",
    hasManager: true,
    managerLabel: "导图管理",
    frontHref: "/mindmaps",
  },
  {
    key: "it_machine_learning",
    title: "机器学习",
    subtitle: "17 章学习书、知识地图、实验与工具箱",
    icon: <Cpu className="h-4 w-4" />,
    color: "var(--ws-color-purple)",
    bg: "color-mix(in srgb, var(--ws-color-purple) 10%, transparent)",
    category: "AI课程",
    hasManager: false,
    frontHref: "/it-technology/ml",
    subLinks: [
      ...buildLearningSubLinks("ml"),
      { icon: <BookOpen className="h-3.5 w-3.5" />, label: "百科编辑器", href: "/admin/it-technology/ml-book-editor" },
    ],
  },
  {
    key: "it_ai_exploration",
    title: "人工智能初步",
    subtitle: "14 章生成式 AI 与提示工程课程内容",
    icon: <Sparkles className="h-4 w-4" />,
    color: "var(--ws-color-primary)",
    bg: "color-mix(in srgb, var(--ws-color-primary) 10%, transparent)",
    category: "AI课程",
    hasManager: false,
    frontHref: "/it-technology/ai",
    subLinks: buildLearningSubLinks("ai"),
  },
  {
    key: "it_agent_exploration",
    title: "智能体初步",
    subtitle: "13 章智能体架构、RAG 与多智能体实验",
    icon: <Bot className="h-4 w-4" />,
    color: "var(--ws-color-accent)",
    bg: "color-mix(in srgb, var(--ws-color-accent) 10%, transparent)",
    category: "AI课程",
    hasManager: false,
    frontHref: "/it-technology/agents",
    subLinks: buildLearningSubLinks("agents"),
  },
  {
    key: "it_knn",
    title: "KNN 运动习惯采集",
    subtitle: "公开课班级批次、名单导入与采集数据导出",
    icon: <ClipboardList className="h-4 w-4" />,
    color: "var(--ws-color-primary)",
    bg: "color-mix(in srgb, var(--ws-color-primary) 10%, transparent)",
    category: "公开课",
    hasManager: true,
    managerLabel: "批次管理",
    hasFeatureFlag: false,
    frontHref: "/games/knn",
  },
  {
    key: "it_ai_partner",
    title: "召唤一名AI同学",
    subtitle: "公开课三维选型互动课堂页面",
    icon: <Sparkles className="h-4 w-4" />,
    color: "var(--ws-color-accent)",
    bg: "color-mix(in srgb, var(--ws-color-accent) 10%, transparent)",
    category: "公开课",
    hasManager: false,
    hasFeatureFlag: false,
    actionHref: "/games/ai-partner/index.html",
    frontHref: "/games/ai-partner/index.html",
    managerLabel: "打开课堂",
  },
  {
    key: "it_game_lock_cracker",
    title: "密码锁破解",
    subtitle: "枚举法公开课，支持自定义三层难度密码池",
    icon: <LockKeyhole className="h-4 w-4" />,
    color: "var(--ws-color-warning)",
    bg: "color-mix(in srgb, var(--ws-color-warning) 10%, transparent)",
    category: "公开课",
    hasManager: true,
    managerLabel: "密码配置",
    hasFeatureFlag: false,
    frontHref: "/games/lock-cracker",
  },
  {
    key: "it_exam_bank",
    title: "会考题库与AI阅卷",
    subtitle: "三大去重题库（选择/操作/综合分析）、常考知识点与 AI 阅卷智能体绑定",
    icon: <BookOpen className="h-4 w-4" />,
    color: "var(--ws-color-primary)",
    bg: "color-mix(in srgb, var(--ws-color-primary) 10%, transparent)",
    category: "信息技术会考",
    hasManager: true,
    managerLabel: "题库与阅卷配置",
    hasFeatureFlag: false,
    frontHref: "/it-technology/exam",
  },
  {
    key: "it_exam_analytics",
    title: "会考成绩与学情中心",
    subtitle: "按学年与班级查看学生模拟考成绩单、知识模块掌握度与高频错题排行",
    icon: <ClipboardList className="h-4 w-4" />,
    color: "var(--ws-color-success)",
    bg: "color-mix(in srgb, var(--ws-color-success) 10%, transparent)",
    category: "信息技术会考",
    hasManager: true,
    managerLabel: "成绩与学情",
    hasFeatureFlag: false,
    frontHref: "/it-technology/exam?tab=records",
  },
];

const appGroups = ["工具与娱乐", "AI课程", "公开课", "信息技术会考"];
const OPEN_COURSE_FLAG_KEY = "it_game_lock_cracker";
const EXAM_FLAG_KEY = "it_exam";
const flaggedApps = [
  ...appConfigs.filter((app) => app.hasFeatureFlag !== false),
  { key: OPEN_COURSE_FLAG_KEY, title: "公开课" },
  { key: EXAM_FLAG_KEY, title: "信息技术会考" },
];

const AdminITTechnology: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const auth = useAuth();
  const [agentConfigVisible, setAgentConfigVisible] = useState(false);
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [flagLoadError, setFlagLoadError] = useState("");
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [bulkEnabling, setBulkEnabling] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const canToggleFlags = canManageFeatureFlags(auth.user?.role_code);
  const canManageApps = canAccessRoles(auth.user?.role_code, IT_TECHNOLOGY_MANAGEMENT_ROLES);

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

  const loadFlags = useCallback(async () => {
    if (!canManageApps) return;
    setFlagLoadError("");
    try {
      const newFlags: Record<string, boolean> = {};
      if (canToggleFlags) {
        const results = await featureFlagsApi.list();
        const byKey = new Map(results.map((flag) => [flag.key, flag]));
        flaggedApps.forEach((app) => {
          const flagKey = `${app.key}_enabled`;
          newFlags[flagKey] = byKey.get(flagKey)?.value?.enabled === true;
        });
      } else {
        const results = await Promise.allSettled(
          flaggedApps.map((app) => featureFlagsApi.getPublic(`${app.key}_enabled`)),
        );
        let failedCount = 0;
        results.forEach((result, index) => {
          if (result.status === "fulfilled") {
            newFlags[result.value.key] = result.value.value?.enabled === true;
          } else {
            failedCount += 1;
            logger.error(
              `Failed to fetch feature flag ${flaggedApps[index].key}_enabled`,
              result.reason,
            );
          }
        });
        if (failedCount > 0) {
          setFlagLoadError(
            failedCount === results.length
              ? "功能开关加载失败，请刷新页面后重试。"
              : "部分功能开关加载失败，未加载的应用状态暂不可用。",
          );
        }
      }
      setFlags((previous) => ({ ...previous, ...newFlags }));
    } catch (error) {
      logger.error("Failed to fetch feature flags", error);
      setFlagLoadError("功能开关加载失败，请刷新页面后重试。");
    }
  }, [canManageApps, canToggleFlags]);

  useEffect(() => {
    void loadFlags();
  }, [loadFlags]);

  const handleToggle = async (key: string, checked: boolean) => {
    if (!canToggleFlags) return;
    setLoading((prev) => ({ ...prev, [key]: true }));
    try {
      await featureFlagsApi.save({
        key: `${key}_enabled`,
        value: { enabled: checked },
      });
      setFlags((prev) => ({ ...prev, [`${key}_enabled`]: checked }));
      showMessage.success(`${checked ? "已启用" : "已禁用"}应用`);
    } catch (_error) {
      showMessage.error("操作失败");
    } finally {
      setLoading((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleEnableAll = async () => {
    if (!canToggleFlags || bulkEnabling) return;
    const disabledApps = flaggedApps.filter((app) => flags[`${app.key}_enabled`] !== true);
    if (disabledApps.length === 0) {
      showMessage.info("全部前台入口均已开启");
      return;
    }
    setBulkEnabling(true);
    try {
      await Promise.all(
        disabledApps.map((app) =>
          featureFlagsApi.save({
            key: `${app.key}_enabled`,
            value: { enabled: true },
          }),
        ),
      );
      setFlags((prev) => {
        const next = { ...prev };
        disabledApps.forEach((app) => {
          next[`${app.key}_enabled`] = true;
        });
        return next;
      });
      showMessage.success(`已开启全部 ${flaggedApps.length} 个前台应用入口`);
    } catch (_error) {
      showMessage.error("批量开启失败，请重试");
      void loadFlags();
    } finally {
      setBulkEnabling(false);
    }
  };

  if (activeView === "exam-bank" || activeView === "exam-analytics") {
    return (
      <AdminPage padding="var(--ws-panel-padding)" maxWidth={1320}>
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-border-secondary pb-3 shrink-0">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={clearSubView}>
              <ArrowLeft className="h-4 w-4" />
              返回 IT 应用管理
            </Button>
            <span className="h-4 border-l border-border-secondary" aria-hidden="true" />
            <h1 className="text-base font-semibold text-text-base">
              信息技术会考 · {activeView === "exam-analytics" ? "学生成绩与学情中心" : "题库与 AI 阅卷配置"}
            </h1>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/it-technology/exam")}>
            <ExternalLink className="h-3.5 w-3.5" />
            打开前台会考系统
          </Button>
        </div>
        <ITExamManager initialTab={activeView === "exam-analytics" ? "analytics" : "bank"} />
      </AdminPage>
    );
  }

  if (activeView === "knn") {
    return (
      <AdminPage padding="var(--ws-panel-padding)" maxWidth={1320}>
        <KnnManager
          backLabel={canManageApps ? "IT 应用" : "管理首页"}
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
      <AdminPage padding="var(--ws-panel-padding)" scrollable={false}>
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-border-secondary pb-3 shrink-0">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={clearSubView}>
              <ArrowLeft className="h-4 w-4" />
              返回 IT 应用管理
            </Button>
            <span className="h-4 border-l border-border-secondary" aria-hidden="true" />
            <h1 className="text-base font-semibold text-text-base">随机点名 · 班级名单管理</h1>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/it-technology?view=rollcall")}>
            <ExternalLink className="h-3.5 w-3.5" />
            打开前台点名
          </Button>
        </div>
        <div className="flex-1 min-h-0">
          <DianmingManager />
        </div>
      </AdminPage>
    );
  }

  if (activeView === "mindmap") {
    return (
      <AdminPage padding="var(--ws-panel-padding)" scrollable={false}>
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-border-secondary pb-3 shrink-0">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={clearSubView}>
              <ArrowLeft className="h-4 w-4" />
              返回 IT 应用管理
            </Button>
            <span className="h-4 border-l border-border-secondary" aria-hidden="true" />
            <h1 className="text-base font-semibold text-text-base">思维导图 · 导图管理</h1>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/mindmaps")}>
            <ExternalLink className="h-3.5 w-3.5" />
            打开导图广场
          </Button>
        </div>
        <div className="flex-1 min-h-0">
          <MindMapManager />
        </div>
      </AdminPage>
    );
  }

  if (activeView === "ml" || activeView === "ai" || activeView === "agents") {
    const mod = activeView;
    const label =
      mod === "ml" ? "机器学习" : mod === "ai" ? "人工智能初步" : "智能体初步";
    const links = buildLearningSubLinks(mod);
    return (
      <AdminPage padding="var(--ws-panel-padding)" scrollable={true} maxWidth={1320}>
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-border-secondary pb-3">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={clearSubView}>
              <ArrowLeft className="h-4 w-4" />
              返回 IT 应用管理
            </Button>
            <span className="h-4 border-l border-border-secondary" aria-hidden="true" />
            <h1 className="text-base font-semibold text-text-base">{label} · 内容管理</h1>
          </div>
          <div className="flex items-center gap-2">
            {mod === "ml" && (
              <Button size="sm" onClick={() => navigate("/admin/it-technology/ml-book-editor")}>
                <BookOpen className="h-3.5 w-3.5" />
                打开百科学习书编辑器
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => navigate(`/it-technology/${mod}`)}>
              <ExternalLink className="h-3.5 w-3.5" />
              打开前台课程
            </Button>
          </div>
        </div>
        <div className="ws-it-admin-manager-links">
          {links.map((l) => (
            <button
              key={l.href}
              type="button"
              onClick={() => navigate(l.href)}
              className="ws-it-admin-manager-link flex items-center justify-between gap-3 rounded-lg border-0 bg-[var(--ws-color-workspace-muted)] p-4 text-left transition-colors hover:bg-primary-soft"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary-soft text-primary">
                  {l.icon}
                </span>
                <span className="text-sm font-medium text-text-base">{l.label}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-text-tertiary" />
            </button>
          ))}
        </div>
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
    if (key === "it_python_lab") setAgentConfigVisible(true);
    if (key === "it_machine_learning") void navigate("/admin/it-technology/ml-book-editor");
    if (key === "it_ai_exploration") openSubView("ai");
    if (key === "it_agent_exploration") openSubView("agents");
    if (key === "it_mindmap") openSubView("mindmap");
    if (key === "it_game_lock_cracker") void navigate("/admin/games/config");
    if (key === "it_game_repo") void navigate("/admin/it-technology/games");
    if (key === "it_exam_bank") openSubView("exam-bank");
    if (key === "it_exam_analytics") openSubView("exam-analytics");
  };

  const knownFlagCount = flaggedApps.filter((app) =>
    Object.prototype.hasOwnProperty.call(flags, `${app.key}_enabled`),
  ).length;
  const enabledFlagCount = flaggedApps.filter((app) => flags[`${app.key}_enabled`] === true).length;

  return (
    <AdminPage padding="var(--ws-panel-padding)">
      <div className="ws-it-app-catalog">
        <header className="ws-it-catalog-heading flex-wrap">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1>应用管理</h1>
            <Badge variant="secondary" className="font-normal text-xs">
              前台已启用 {enabledFlagCount}/{flaggedApps.length}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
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
            {canToggleFlags && knownFlagCount > 0 && enabledFlagCount < flaggedApps.length && (
              <Button
                variant="outline"
                size="sm"
                disabled={bulkEnabling}
                onClick={() => void handleEnableAll()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {bulkEnabling ? "开启中..." : "一键全开"}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => navigate("/it-technology")}>
              <ExternalLink className="h-3.5 w-3.5" />
              前台页
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void loadFlags()} aria-label="刷新应用状态">
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        {flagLoadError && (
          <div role="alert" className="rounded-md border border-destructive/20 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">
            {flagLoadError}
          </div>
        )}

        {appGroups.map((group, index) => {
          const groupApps = appConfigs.filter((app) => app.category === group);
          const isOpenCourseGroup = group === "公开课";
          const isExamGroup = group === "信息技术会考";
          const groupMasterKey = isOpenCourseGroup ? OPEN_COURSE_FLAG_KEY : isExamGroup ? EXAM_FLAG_KEY : null;
          const groupFlaggedApps = groupApps.filter((app) => app.hasFeatureFlag !== false);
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
                  className="ws-it-group-toggle"
                >
                  <span className="flex items-center gap-2">
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-text-tertiary" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-text-tertiary" aria-hidden="true" />
                    )}
                    <span id={`it-group-${index}`} className="text-sm font-semibold text-text-base">
                      {group}
                    </span>
                    <span className="rounded bg-[var(--ws-color-workspace-muted)] px-1.5 py-0.5 text-xs font-normal text-text-tertiary">
                      {groupApps.length} 项
                    </span>
                  </span>
                  <span className="text-xs text-text-tertiary">
                    {!groupMasterKey && groupFlaggedApps.length > 0 && `已启用 ${groupEnabledCount}/${groupFlaggedApps.length} · `}
                    {isCollapsed ? "展开" : "收起"}
                  </span>
                </button>

                {groupMasterKey && (
                  <div className="ws-it-group-master-switch">
                    <span className="text-xs text-text-secondary">{isExamGroup ? "会考前台总开关" : "公开课前台总开关"}</span>
                    {canToggleFlags && (
                      <Switch
                        className="ws-it-entry-switch"
                        aria-label={isExamGroup ? "信息技术会考前台入口" : "公开课前台入口"}
                        checked={masterEnabled}
                        disabled={!masterKnown || !!loading[groupMasterKey]}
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
                      {masterKnown ? (masterEnabled ? "已启用" : "已禁用") : "未获取"}
                    </span>
                  </div>
                )}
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
                      (app.key !== "it_game_repo" || canManageITGameRepo(auth.user?.role_code));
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
                                <h3 id={`${app.key}-title`} className="truncate text-sm font-semibold text-text-base">
                                  {app.title}
                                </h3>
                                {app.frontHref && (
                                  <a
                                    href={app.frontHref}
                                    target={app.frontHref.endsWith(".html") ? "_blank" : undefined}
                                    rel={app.frontHref.endsWith(".html") ? "noopener noreferrer" : undefined}
                                    onClick={(e) => {
                                      if (!app.frontHref?.endsWith(".html")) {
                                        e.preventDefault();
                                        void navigate(app.frontHref!);
                                      }
                                    }}
                                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-text-tertiary transition-colors hover:bg-primary-soft hover:text-primary no-underline"
                                    title={`前往前台：${app.title}`}
                                    aria-label={`前往前台：${app.title}`}
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )}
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
                                    disabled={!stateKnown || !!loading[app.key]}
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
                                  {stateKnown ? (enabled ? "已启用" : "已禁用") : "未获取"}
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
                                <ChevronRight aria-hidden="true" />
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
                                onClick={() => navigate(sub.href)}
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
        <AgentConfigModal visible={agentConfigVisible} onClose={() => setAgentConfigVisible(false)} />
      </div>
    </AdminPage>
  );
};

export default AdminITTechnology;
