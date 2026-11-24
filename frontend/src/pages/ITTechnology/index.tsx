import React, { useState, useEffect, useCallback } from 'react';
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Laptop, RotateCcw, Settings2,
  Volume2, Code, GitBranch, ChevronRight, TriangleAlert,
  Cpu, Sparkles, Network, Gamepad2, ClipboardList, LockKeyhole,
  ClipboardCheck, Layers, Clock
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import RollCallPlayer from './RollCallPlayer';
import ClassSelector from './ClassSelector';
import type { DianmingClass } from '@/services/xxjs/dianming';
import { featureFlagsApi } from '@/services/system/featureFlags';
import { api } from '@services';
import { logger } from '@services/logger';
import useAuth from '@hooks/useAuth';
import { canAccessRoles, IT_TECHNOLOGY_MANAGEMENT_ROLES } from '@components/Auth/roleAccess';
import EmptyState from "@components/Common/EmptyState";
import './ITTechnology.css';

type AppCategory = '工具与娱乐' | 'AI课程' | '公开课' | '信息技术会考';

type AppItem = {
  id: string;
  flagKey: string;
  title: string;
  meta: string;
  category: AppCategory;
  icon: React.ReactNode;
  color: string;
  bg: string;
  action: string;
  available: boolean;
};

const APPS: AppItem[] = [
  {
    id: 'it_python_lab',
    flagKey: 'it_python_lab_enabled',
    title: 'Python 实验室',
    meta: '编程 · DAP 调试',
    category: '工具与娱乐',
    icon: <Code className="h-4 w-4" />,
    color: 'var(--ws-color-success)',
    bg: 'color-mix(in srgb, var(--ws-color-success) 10%, transparent)',
    action: 'python',
    available: true,
  },
  {
    id: 'it_dianming',
    flagKey: 'it_dianming_enabled',
    title: '随机点名',
    meta: '班级随机抽签',
    category: '工具与娱乐',
    icon: <Volume2 className="h-4 w-4" />,
    color: 'var(--ws-color-primary)',
    bg: 'color-mix(in srgb, var(--ws-color-primary) 10%, transparent)',
    action: 'dianming',
    available: true,
  },
  {
    id: 'it_game_repo',
    flagKey: 'it_game_repo_enabled',
    title: '游戏资源',
    meta: '教学游戏下载',
    category: '工具与娱乐',
    icon: <Gamepad2 className="h-4 w-4" />,
    color: 'var(--ws-color-purple)',
    bg: 'color-mix(in srgb, var(--ws-color-purple) 10%, transparent)',
    action: 'games-repo',
    available: true,
  },
  {
    id: 'it_mindmap',
    flagKey: 'it_mindmap_enabled',
    title: '思维导图',
    meta: '知识结构绘制',
    category: '工具与娱乐',
    icon: <GitBranch className="h-4 w-4" />,
    color: 'var(--ws-color-warning)',
    bg: 'color-mix(in srgb, var(--ws-color-warning) 10%, transparent)',
    action: 'mindmap',
    available: true,
  },
  {
    id: 'it_machine_learning',
    flagKey: 'it_machine_learning_enabled',
    title: '机器学习',
    meta: '17 章 · 14 实验',
    category: 'AI课程',
    icon: <Cpu className="h-4 w-4" />,
    color: 'var(--ws-color-purple)',
    bg: 'color-mix(in srgb, var(--ws-color-purple) 10%, transparent)',
    action: 'ml',
    available: true,
  },
  {
    id: 'it_ai_exploration',
    flagKey: 'it_ai_exploration_enabled',
    title: '人工智能初步',
    meta: '14 章 · 提示工程',
    category: 'AI课程',
    icon: <Sparkles className="h-4 w-4" />,
    color: 'var(--ws-color-primary)',
    bg: 'color-mix(in srgb, var(--ws-color-primary) 10%, transparent)',
    action: 'ai',
    available: true,
  },
  {
    id: 'it_agent_exploration',
    flagKey: 'it_agent_exploration_enabled',
    title: '智能体初步',
    meta: '13 章 · 16 实验',
    category: 'AI课程',
    icon: <Network className="h-4 w-4" />,
    color: 'var(--ws-color-accent)',
    bg: 'color-mix(in srgb, var(--ws-color-accent) 10%, transparent)',
    action: 'agents',
    available: true,
  },
  {
    id: 'it_open_knn',
    flagKey: 'it_game_lock_cracker_enabled',
    title: 'KNN 运动习惯采集',
    meta: '运动数据采集',
    category: '公开课',
    icon: <ClipboardList className="h-4 w-4" />,
    color: 'var(--ws-color-primary)',
    bg: 'color-mix(in srgb, var(--ws-color-primary) 10%, transparent)',
    action: 'game-knn',
    available: true,
  },
  {
    id: 'it_open_ai_partner',
    flagKey: 'it_game_lock_cracker_enabled',
    title: '召唤一名AI同学',
    meta: '三维选型课堂',
    category: '公开课',
    icon: <Sparkles className="h-4 w-4" />,
    color: 'var(--ws-color-accent)',
    bg: 'color-mix(in srgb, var(--ws-color-accent) 10%, transparent)',
    action: 'game-ai-partner',
    available: true,
  },
  {
    id: 'it_open_lock_cracker',
    flagKey: 'it_game_lock_cracker_enabled',
    title: '密码锁破解',
    meta: '枚举法实验',
    category: '公开课',
    icon: <LockKeyhole className="h-4 w-4" />,
    color: 'var(--ws-color-warning)',
    bg: 'color-mix(in srgb, var(--ws-color-warning) 10%, transparent)',
    action: 'game-lock-cracker',
    available: true,
  },
  {
    id: 'it_exam_choice',
    flagKey: 'it_exam_enabled',
    title: '选择题库',
    meta: '1,027 题 · 防重抽题与解析',
    category: '信息技术会考',
    icon: <ClipboardCheck className="h-4 w-4" />,
    color: 'var(--ws-color-primary)',
    bg: 'color-mix(in srgb, var(--ws-color-primary) 10%, transparent)',
    action: 'exam-choice',
    available: true,
  },
  {
    id: 'it_exam_operation',
    flagKey: 'it_exam_enabled',
    title: '操作题库',
    meta: '323 题 · Python/Excel/Access',
    category: '信息技术会考',
    icon: <Code className="h-4 w-4" />,
    color: 'var(--ws-color-success)',
    bg: 'color-mix(in srgb, var(--ws-color-success) 10%, transparent)',
    action: 'exam-operation',
    available: true,
  },
  {
    id: 'it_exam_comprehensive',
    flagKey: 'it_exam_enabled',
    title: '综合分析题',
    meta: '91 题 · 情境案例综合分析',
    category: '信息技术会考',
    icon: <Layers className="h-4 w-4" />,
    color: 'var(--ws-color-purple)',
    bg: 'color-mix(in srgb, var(--ws-color-purple) 10%, transparent)',
    action: 'exam-comprehensive',
    available: true,
  },
  {
    id: 'it_exam_mock',
    flagKey: 'it_exam_enabled',
    title: '模拟考试',
    meta: '54 套真题 · 100分标准考场',
    category: '信息技术会考',
    icon: <Clock className="h-4 w-4" />,
    color: 'var(--ws-color-warning)',
    bg: 'color-mix(in srgb, var(--ws-color-warning) 10%, transparent)',
    action: 'exam-mock',
    available: true,
  },
];

const CATEGORIES: AppCategory[] = ['工具与娱乐', 'AI课程', '公开课', '信息技术会考'];

const ITTechnologyPage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const auth = useAuth();
  const [currentClass, setCurrentClass] = useState<DianmingClass | null>(null);
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [progressData, setProgressData] = useState<Record<string, { overall: number; label: string }>>({});

  const isRollCallView = params.get('view') === 'rollcall';
  const canManageIT = canAccessRoles(auth.user?.role_code, IT_TECHNOLOGY_MANAGEMENT_ROLES);

  const openRollCallSelector = useCallback(() => {
    setCurrentClass(null);
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('view', 'rollcall');
      return next;
    });
  }, [setParams]);

  const closeRollCall = useCallback(() => {
    setCurrentClass(null);
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('view');
      return next;
    });
  }, [setParams]);

  const loadFlags = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const keys = Array.from(new Set(APPS.map((app) => app.flagKey)));
      const results = await Promise.allSettled(keys.map((key) => featureFlagsApi.getPublic(key)));
      const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failures.length === results.length) {
        throw new Error('加载配置失败，请检查网络后重试');
      }
      const newFlags: Record<string, boolean> = {};
      results.forEach((res, i) => {
        const k = keys[i];
        const value = res.status === 'fulfilled' ? (res.value as any)?.value : undefined;
        newFlags[k] = k === 'it_exam_enabled' ? value?.enabled !== false : value?.enabled === true;
      });
      setFlags(newFlags);

      // Fetch learning progress for enabled modules
      const moduleMap: Record<string, string> = {
        it_machine_learning_enabled: 'ml',
        it_ai_exploration_enabled: 'ai',
        it_agent_exploration_enabled: 'agents',
      };
      const enabledLearningKeys = Object.keys(moduleMap).filter((k) => newFlags[k]);
      if (enabledLearningKeys.length > 0) {
        const progressResults = await Promise.allSettled(
          enabledLearningKeys.map((key) =>
            api.get(`/learning/progress/${moduleMap[key]}`).catch(() => null),
          ),
        );
        const newProgress: Record<string, { overall: number; label: string }> = {};
        progressResults.forEach((result, i) => {
          const data = (result.status === 'fulfilled' ? result.value?.data?.data : undefined) as
            | { overall_progress?: number; total_completed?: number; total_items?: number }
            | undefined;
          if (data && data.overall_progress !== undefined) {
            newProgress[enabledLearningKeys[i]] = {
              overall: data.overall_progress ?? 0,
              label: `已完成 ${data.total_completed ?? 0}/${data.total_items ?? '?'} 项`,
            };
          }
        });
        setProgressData(newProgress);
      }
    } catch (e: any) {
      logger.error(e);
      setError(e?.message || '加载配置失败，请检查网络或刷新重试');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFlags();
  }, [loadFlags]);

  const handleSelectClass = (record: DianmingClass) => {
    setCurrentClass(record);
  };

  const renderBreadcrumb = () => {
    const crumbs = [
      {
        key: "it-root",
        label: "信息技术",
        onClick: closeRollCall,
        icon: <Laptop className="h-4 w-4" />,
      },
      {
        key: "dianming",
        label: "随机点名",
        onClick: currentClass ? () => setCurrentClass(null) : undefined,
      },
      ...(currentClass ? [{ key: "class", label: `${currentClass.year}级 ${currentClass.class_name}` }] : []),
    ];

    return (
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 text-sm text-text-secondary">
          {crumbs.map((item, idx) => (
            <React.Fragment key={item.key}>
              {idx > 0 ? <ChevronRight className="h-4 w-4 text-text-tertiary" /> : null}
              {item.onClick ? (
                <button
                  type="button"
                  onClick={item.onClick}
                  className="appearance-none border-0 bg-transparent inline-flex items-center gap-1 rounded-sm px-[var(--ws-space-1)] py-[calc(var(--ws-space-1)/2)] text-sm text-text-secondary transition-colors hover:bg-primary-soft hover:text-primary cursor-pointer"
                >
                  {item.icon}
                  {item.label}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-text-base">
                  {item.icon}
                  {item.label}
                </span>
              )}
            </React.Fragment>
          ))}
        </div>
        {canManageIT && (
          <Button variant="outline" size="sm" onClick={() => navigate('/admin/it-technology?view=dianming')}>
            <Settings2 className="h-3.5 w-3.5" />
            管理班级名单
          </Button>
        )}
      </div>
    );
  };

  if (isRollCallView && currentClass) {
    return (
      <RollCallPlayer
        record={currentClass}
        onBack={() => {
          setCurrentClass(null);
        }}
      />
    );
  }

  if (loading) {
    return (
      <div
        className="it-technology-page flex min-h-0 w-full flex-1 flex-col mx-auto py-[var(--ws-space-2)] pb-[var(--ws-space-3)]"
        style={{ maxWidth: "var(--ws-shell-max-width)" }}
      >
        <div className="it-tech-canvas flex-1 min-h-0 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="flex h-16 items-center gap-3 rounded-lg bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="it-technology-page w-full flex-1 mx-auto px-[var(--ws-space-3)] py-[var(--ws-space-4)] md:px-[var(--ws-space-4)]"
        style={{ maxWidth: "var(--ws-shell-max-width)" }}
      >
        <Alert variant="destructive" className="border border-destructive/20 bg-destructive/5">
          <TriangleAlert className="h-4 w-4" />
          <AlertTitle>加载失败</AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-[var(--ws-space-2)]">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadFlags()}>
              <RotateCcw className="h-4 w-4" />
              重试
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const visibleApps = APPS.filter((app) => flags[app.flagKey]);

  const handleOpenApp = (action: string) => {
    if (action === 'dianming') openRollCallSelector();
    if (action === 'python') void navigate('/it-technology/python-lab');
    if (action === 'ml') void navigate('/it-technology/ml');
    if (action === 'ai') void navigate('/it-technology/ai');
    if (action === 'agents') void navigate('/it-technology/agents');
    if (action === 'game-knn') void navigate('/games/knn');
    if (action === 'game-ai-partner') window.open('/games/ai-partner/index.html', '_blank', 'noopener,noreferrer');
    if (action === 'game-lock-cracker') void navigate('/games/lock-cracker');
    if (action === 'games-repo') void navigate('/it-technology/games');
    if (action === 'mindmap') void navigate('/mindmaps');
    if (action === 'exam-choice') void navigate('/it-technology/exam?tab=choice');
    if (action === 'exam-operation') void navigate('/it-technology/exam?tab=operation');
    if (action === 'exam-comprehensive') void navigate('/it-technology/exam?tab=comprehensive');
    if (action === 'exam-mock') void navigate('/it-technology/exam?tab=mock');
  };

  const renderCard = (app: AppItem) => {
    const progress = progressData[app.flagKey];
    const hasProgress = progress !== undefined && progress.overall > 0;
    const metaText = hasProgress ? `${app.meta} · 已学 ${Math.round(progress.overall)}%` : app.meta;

    return (
      <button
        key={app.id}
        type="button"
        disabled={!app.available}
        aria-label={app.title}
        onClick={() => handleOpenApp(app.action)}
        style={{ "--app-color": app.color, "--app-bg": app.bg } as React.CSSProperties}
        className="it-compact-tile group appearance-none text-left"
      >
        <span className="it-compact-tile__icon" aria-hidden="true">
          {app.icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-text-base">
            {app.title}
          </span>
          <span className="mt-0.5 block truncate text-xs text-text-tertiary">
            {metaText}
          </span>
        </span>
        <ChevronRight className="it-compact-tile__arrow h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" />
      </button>
    );
  };

  return (
    <div
      className="it-technology-page flex min-h-0 w-full flex-1 flex-col mx-auto py-[var(--ws-space-2)] pb-[var(--ws-space-3)]"
      style={{ maxWidth: "var(--ws-shell-max-width)" }}
    >
      <div className="it-tech-canvas flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4 sm:px-6">
        {!isRollCallView ? (
          visibleApps.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-12">
              <EmptyState
                description="当前暂无已启用的信息技术应用"
                action={
                  canManageIT ? (
                    <Button size="sm" onClick={() => navigate('/admin/it-technology')}>
                      <Settings2 className="h-3.5 w-3.5" />
                      前往后台开启应用
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-border-secondary">
              {CATEGORIES.map((category, idx) => {
                const items = visibleApps.filter((app) => app.category === category);
                if (items.length === 0) return null;
                return (
                  <section key={category} className="py-4 first:pt-1 last:pb-2 space-y-2.5" aria-labelledby={`it-cat-${idx}`}>
                    <div className="flex items-center justify-between px-1">
                      <h2 id={`it-cat-${idx}`} className="text-xs font-semibold tracking-wide text-text-secondary">
                        {category}
                      </h2>
                      <span className="text-xs text-text-tertiary">{items.length} 项</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                      {items.map(renderCard)}
                    </div>
                  </section>
                );
              })}
            </div>
          )
        ) : (
          <div className="flex flex-1 flex-col">
            {renderBreadcrumb()}
            <div className="flex-1 border-t border-[var(--ws-color-border-secondary)] py-[var(--ws-space-3)]">
              <ClassSelector onSelect={handleSelectClass} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ITTechnologyPage;
