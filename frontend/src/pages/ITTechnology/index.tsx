import { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Laptop, RotateCcw, Settings2, Volume2, Code, GitBranch, ChevronRight, TriangleAlert,
  Cpu, Sparkles, Network, Gamepad2, ClipboardList, LockKeyhole, ClipboardCheck, Layers, Clock, TreePine,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import RollCallPlayer from './RollCallPlayer';
import ClassSelector from './ClassSelector';
import ITResourceDirectory, { type CourseProgress, type DirectoryResource } from './ITResourceDirectory';
import type { DianmingClass } from '@/services/xxjs/dianming';
import { featureFlagsApi } from '@/services/system/featureFlags';
import {
  openLessonsApi,
  resolveOpenLessonIcon,
  type OpenLessonCategory,
} from '@/services/it/openLessons';
import { api } from '@services';
import { logger } from '@services/logger';
import useAuth from '@hooks/useAuth';
import { canAccessRoles, canManageFeatureFlags, IT_TECHNOLOGY_MANAGEMENT_ROLES } from '@components/Auth/roleAccess';
import './ITTechnology.css';

const APPS: DirectoryResource[] = [
  {
    id: 'it_machine_learning', flagKey: 'it_machine_learning_enabled', group: 'courses',
    title: '机器学习', meta: '分类、预测与模型实验', icon: Cpu, href: '/it-technology/ml', newTab: true,
    book: { englishTitle: 'Machine Learning', art: 'waves' },
  },
  {
    id: 'it_ai_exploration', flagKey: 'it_ai_exploration_enabled', group: 'courses',
    title: '深度学习与大模型', meta: '神经网络、扩散与大模型交互课堂', icon: Sparkles, href: '/it-technology/ai', newTab: true,
    book: { englishTitle: 'Deep Learning & LLMs', art: 'rings' },
  },
  {
    id: 'it_agent_exploration', flagKey: 'it_agent_exploration_enabled', group: 'courses',
    title: 'AI 智能体', meta: '工具调用与多智能体协作', icon: Network, href: '/it-technology/agents', newTab: true,
    book: { englishTitle: 'Intelligent Agents', art: 'network' },
  },
  {
    id: 'it_python_lab', flagKey: 'it_python_lab_enabled', group: 'tools',
    title: 'Python 实验室', meta: '在线编程 · 可视化单步调试', icon: Code, href: '/it-technology/python-lab', newTab: true,
  },
  {
    id: 'it_dianming', flagKey: 'it_dianming_enabled', group: 'tools',
    title: '随机点名', meta: '班级随机抽签', icon: Volume2, href: '/it-technology/roll-call', newTab: true,
  },
  {
    id: 'it_quiet_tree', flagKey: 'it_quiet_tree_enabled', group: 'tools',
    title: '安静树', meta: '林间静音守护', icon: TreePine, href: '/it-technology/quiet-tree', newTab: true,
  },
  {
    id: 'it_game_repo', flagKey: 'it_game_repo_enabled', group: 'tools',
    title: '游戏资源', meta: '教学游戏下载', icon: Gamepad2, href: '/it-technology/games',
  },
  {
    id: 'it_mindmap', flagKey: 'it_mindmap_enabled', group: 'tools',
    title: '思维导图', meta: '知识结构绘制', icon: GitBranch, href: '/mindmaps', newTab: true,
  },
  {
    id: 'it_open_knn', flagKey: 'it_game_lock_cracker_enabled', group: 'lessons',
    title: 'KNN 运动习惯采集', meta: '运动数据采集', icon: ClipboardList, href: '/games/knn', newTab: true,
  },
  {
    id: 'it_open_ai_partner', flagKey: 'it_game_lock_cracker_enabled', group: 'lessons',
    title: '召唤一名AI同学', meta: '三维选型课堂', icon: Sparkles, href: '/games/ai-partner/index.html', newTab: true,
  },
  {
    id: 'it_open_lock_cracker', flagKey: 'it_game_lock_cracker_enabled', group: 'lessons',
    title: '密码锁破解', meta: '枚举法实验', icon: LockKeyhole, href: '/games/lock-cracker', newTab: true,
  },
  {
    id: 'it_exam_choice', flagKey: 'it_exam_enabled', group: 'exams',
    title: '选择题库', meta: '防重抽题与解析', icon: ClipboardCheck, href: '/it-technology/exam?tab=choice', newTab: true,
  },
  {
    id: 'it_exam_operation', flagKey: 'it_exam_enabled', group: 'exams',
    title: '操作题库', meta: 'Python / Excel / Access', icon: Code, href: '/it-technology/exam?tab=operation', newTab: true,
  },
  {
    id: 'it_exam_comprehensive', flagKey: 'it_exam_enabled', group: 'exams',
    title: '综合分析题', meta: '情境案例综合分析', icon: Layers, href: '/it-technology/exam?tab=comprehensive', newTab: true,
  },
  {
    id: 'it_exam_mock', flagKey: 'it_exam_enabled', group: 'exams',
    title: '模拟考试', meta: '限时综合练习', icon: Clock, href: '/it-technology/exam?tab=mock', newTab: true,
  },
];

const flagKeys = Array.from(new Set(APPS.map(app => app.flagKey)));
const moduleMap: Record<string, string> = {
  it_machine_learning_enabled: 'ml',
  it_ai_exploration_enabled: 'ai',
  it_agent_exploration_enabled: 'agents',
};

function isHttpNotFoundError(reason: unknown): boolean {
  if (!reason || typeof reason !== 'object') return false;
  const err = reason as { response?: { status?: number }; status?: number };
  return (err.response?.status ?? err.status) === 404;
}

export default function ITTechnologyPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const auth = useAuth();
  const [currentClass, setCurrentClass] = useState<DianmingClass | null>(null);
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [dynamicLessons, setDynamicLessons] = useState<DirectoryResource[] | null>(null);
  const [lessonCategories, setLessonCategories] = useState<OpenLessonCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState(false);
  const flagsRequestId = useRef(0);
  const progressOwner = auth.isAuthenticated ? auth.user?.id : undefined;
  const [progressState, setProgressState] = useState<{ owner: number; values: Record<string, CourseProgress> }>();
  const progressData = progressState && progressState.owner === progressOwner ? progressState.values : {};
  const isRollCallView = params.get('view') === 'rollcall';
  const canManageIT = canAccessRoles(auth.user?.role_code, IT_TECHNOLOGY_MANAGEMENT_ROLES);

  function setRollCallView(open: boolean) {
    setCurrentClass(null);
    const next = new URLSearchParams(params);
    if (open) next.set('view', 'rollcall');
    else next.delete('view');
    setParams(next);
  }

  const loadFlags = useCallback(async () => {
    const requestId = ++flagsRequestId.current;
    setLoading(true);
    setError(null);
    try {
      const [results, openCatalogResult] = await Promise.all([
        Promise.allSettled(flagKeys.map(key => featureFlagsApi.getPublic(key))),
        openLessonsApi.getPublicCatalog().then(
          data => ({ ok: true as const, data }),
          () => ({ ok: false as const }),
        ),
      ]);
      if (requestId !== flagsRequestId.current) return;
      const isLoadFailure = (result: PromiseSettledResult<unknown>) =>
        result.status === 'rejected' && !isHttpNotFoundError(result.reason);
      if (results.every(isLoadFailure)) {
        throw new Error('加载配置失败，请检查网络后重试');
      }
      setPartial(results.some(isLoadFailure));
      const newFlags: Record<string, boolean> = {};
      let quietTreeExplicit = false;
      results.forEach((result, i) => {
        const key = flagKeys[i];
        const enabled = result.status === 'fulfilled' ? result.value?.value?.enabled : undefined;
        if (key === 'it_quiet_tree_enabled' && typeof enabled === 'boolean') {
          quietTreeExplicit = true;
        }
        newFlags[key] = result.status === 'fulfilled' && (key === 'it_exam_enabled' ? enabled !== false : enabled === true);
      });
      if (!quietTreeExplicit && newFlags.it_quiet_tree_enabled === false && newFlags.it_dianming_enabled === true) {
        const qtIdx = flagKeys.indexOf('it_quiet_tree_enabled');
        if (qtIdx >= 0 && results[qtIdx]?.status === 'fulfilled') {
          newFlags.it_quiet_tree_enabled = true;
        }
      }
      setFlags(newFlags);
      if (openCatalogResult.ok && Array.isArray(openCatalogResult.data?.lessons)) {
        setLessonCategories(openCatalogResult.data.categories ?? []);
        setDynamicLessons(
          openCatalogResult.data.lessons.map(lesson => ({
            id: lesson.code,
            flagKey: 'it_game_lock_cracker_enabled',
            group: 'lessons',
            title: lesson.title,
            meta: lesson.subtitle || lesson.category_name || '公开课',
            icon: resolveOpenLessonIcon(lesson.icon_key),
            href: lesson.href,
            newTab: lesson.open_in_new_tab,
            lessonCategorySlug: lesson.category_slug ?? '__uncategorized__',
            lessonCategoryName: lesson.category_name ?? '未分类',
            teacherHref: lesson.hosted_teacher_url
              ? `/it-technology/open-lesson/${lesson.code}/teacher`
              : undefined,
            hasTutor: Boolean(lesson.tutor_agent_id),
          })),
        );
      } else {
        setLessonCategories([]);
        setDynamicLessons(null);
      }
    } catch (err) {
      if (requestId !== flagsRequestId.current) return;
      logger.error(err);
      setError(err instanceof Error ? err.message : '加载配置失败，请检查网络或刷新重试');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadFlags();
    return () => { flagsRequestId.current += 1; };
  }, [loadFlags]);

  useEffect(() => {
    if (progressOwner === undefined) return;
    const enabledCourses = Object.keys(moduleMap).filter(key => flags[key]);
    if (!enabledCourses.length) return;
    let current = true;
    void (async () => {
      const progressResults = await Promise.allSettled(enabledCourses.map(key =>
        api.get<{ overall_percent?: number; overall_progress?: number; total_completed?: number; total_items?: number }>(`/learning/progress/${moduleMap[key]}`),
      ));
      const progress: Record<string, CourseProgress> = {};
      progressResults.forEach((result, i) => {
        const data = result.status === 'fulfilled' ? result.value?.data?.data : undefined;
        const overall = data?.overall_percent ?? data?.overall_progress;
        if (typeof overall === 'number') {
          progress[enabledCourses[i]] = {
            overall,
            label: typeof data?.total_completed === 'number' && typeof data.total_items === 'number'
              ? `已完成 ${data.total_completed}/${data.total_items} 项` : undefined,
          };
        }
      });
      if (current) setProgressState({ owner: progressOwner, values: progress });
    })();
    return () => { current = false; };
  }, [flags, progressOwner]);

  if (isRollCallView && currentClass) {
    return <RollCallPlayer record={currentClass} onBack={() => setCurrentClass(null)} />;
  }

  if (loading) {
    return (
      <div className="it-technology-page it-directory-viewport" role="status" aria-label="正在加载学习目录" aria-busy="true">
        <div className="it-directory-shell">
          {isRollCallView ? (
            <div className="it-rollcall-workspace" aria-hidden="true">
              <div className="it-rollcall-header">
                <div className="it-rollcall-breadcrumb">
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-4 w-4 rounded-full" />
                  <Skeleton className="h-6 w-24" />
                </div>
              </div>
              <div className="it-rollcall-body">
                <div className="it-class-panel">
                  <div className="it-rollcall-hero it-rollcall-hero--skeleton">
                    <div className="it-rollcall-hero-copy">
                      <Skeleton className="h-6 w-36" />
                      <div className="it-rollcall-hero-stats">
                        <Skeleton className="h-7 w-28 rounded-full" />
                        <Skeleton className="h-7 w-32 rounded-full" />
                      </div>
                    </div>
                    <Skeleton className="it-rollcall-hero-art-skeleton rounded-[var(--ws-radius-md)]" />
                  </div>
                  <div className="it-class-section-meta">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <div className="it-class-grid">
                    {[1, 2, 3, 4, 5, 6].map(i => (
                      <div key={i} className="it-class-card it-class-card--skeleton">
                        <div className="it-class-card-head">
                          <Skeleton className="h-11 w-11 shrink-0 rounded-[var(--ws-radius-sm)]" />
                          <div className="min-w-0 flex-1 space-y-2">
                            <Skeleton className="h-4 w-2/3" />
                            <Skeleton className="h-3.5 w-1/2" />
                          </div>
                        </div>
                        <div className="it-class-card-foot">
                          <Skeleton className="h-3.5 w-20" />
                          <Skeleton className="h-3.5 w-16" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="it-directory">
              <aside className="it-directory-sidebar" aria-hidden="true">
                <div className="it-directory-sidebar-header">
                  <div className="it-directory-sidebar-brand">
                    <Skeleton className="h-6 w-6 rounded-[var(--ws-radius-sm)]" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                  <Skeleton className="h-5 w-7 rounded-full" />
                </div>
                <div className="it-directory-menu">
                  <Skeleton className="h-9 w-full rounded-[var(--ws-radius-sm)]" />
                  <div className="it-directory-menu-divider" />
                  {[1, 2, 3, 4].map(i => (
                    <Skeleton key={i} className="h-9 w-full rounded-[var(--ws-radius-sm)]" />
                  ))}
                </div>
              </aside>
              <div className="it-directory-content" aria-hidden="true">
                <div className="it-directory-toolbar">
                  <div className="it-directory-heading">
                    <Skeleton className="h-5 w-24" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <Skeleton className="h-[var(--ws-control-height)] w-60 rounded-[var(--ws-radius-sm)]" />
                </div>
                <div className="it-directory-scroll it-skeleton-section-gap">
                  <div className="space-y-3">
                    <Skeleton className="h-4 w-20" />
                    <div className="it-directory-courses">
                      {[1, 2, 3].map(i => (
                        <div key={i} className="overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)]">
                          <Skeleton className="h-[calc(var(--ws-space-unit)*29)] w-full rounded-none" />
                          <div className="space-y-2 p-3">
                            <Skeleton className="h-3.5 w-3/4" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-3">
                    <Skeleton className="h-4 w-20" />
                    <div className="it-directory-tools">
                      {[1, 2, 3, 4].map(i => (
                        <div key={i} className="it-directory-entry it-entry-tools">
                          <Skeleton className="h-9 w-9 shrink-0 rounded-[var(--ws-radius-sm)]" />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <Skeleton className="h-4 w-24" />
                            <Skeleton className="h-3.5 w-20" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="it-directory-sections">
                    <div className="it-directory-section it-section-lessons">
                      <div className="it-directory-section-head">
                        <Skeleton className="h-4 w-16" />
                      </div>
                      <div className="it-directory-lessons">
                        {[1, 2, 3].map(i => (
                          <div key={i} className="it-directory-entry it-entry-lessons">
                            <Skeleton className="h-9 w-9 shrink-0 rounded-[var(--ws-radius-sm)]" />
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <Skeleton className="h-4 w-32" />
                              <Skeleton className="h-3.5 w-24" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="it-directory-section it-section-exams">
                      <div className="it-directory-section-head">
                        <Skeleton className="h-4 w-20" />
                      </div>
                      <div className="it-directory-exams">
                        {[1, 2, 3, 4].map(i => (
                          <div key={i} className="it-directory-entry it-entry-exams">
                            <Skeleton className="h-9 w-9 shrink-0 rounded-[var(--ws-radius-sm)]" />
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <Skeleton className="h-4 w-24" />
                              <Skeleton className="h-3.5 w-28" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="it-technology-page it-directory-viewport">
        <div className="it-directory-shell">
          <div className="it-state-center">
            <Alert variant="destructive" className="it-state-alert">
              <TriangleAlert className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>加载失败</AlertTitle>
              <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-[var(--ws-space-2)]">
                <span>{error}</span>
                <Button variant="outline" onClick={() => void loadFlags()}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  重试
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="it-technology-page it-directory-viewport">
      <div className="it-directory-shell">
        {partial && (
          <div role="status" className="it-partial-banner">
            <span className="it-partial-banner-text">
              <TriangleAlert className="it-partial-banner-icon" aria-hidden="true" />
              <span>部分入口配置未加载。</span>
            </span>
            <Button variant="outline" size="sm" className="it-partial-banner-action" onClick={() => void loadFlags()}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              重试配置
            </Button>
          </div>
        )}
        {isRollCallView ? (
          <div className="it-rollcall-workspace">
            <header className="it-rollcall-header">
              <nav aria-label="点名导航" className="it-rollcall-breadcrumb">
                <Button variant="ghost" className="it-rollcall-back-btn" onClick={() => setRollCallView(false)}>
                  <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
                  信息技术
                </Button>
                <ChevronRight className="h-3.5 w-3.5 text-text-tertiary" aria-hidden="true" />
                <span className="it-rollcall-current" aria-current="page">
                  <span className="it-rollcall-current-icon" aria-hidden="true">
                    <Volume2 className="h-3.5 w-3.5" />
                  </span>
                  随机点名
                </span>
              </nav>
              {canManageIT && (
                <Button variant="outline" onClick={() => navigate('/admin/it-technology?view=dianming')}>
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                  管理班级名单
                </Button>
              )}
            </header>
            <div className="it-rollcall-body">
              <ClassSelector onSelect={setCurrentClass} />
            </div>
          </div>
        ) : (
          <ITResourceDirectory
            resources={[
              ...APPS.filter(app => app.group !== 'lessons' && flags[app.flagKey]),
              ...(flags.it_game_lock_cracker_enabled
                ? (dynamicLessons
                  ? dynamicLessons.map(item => (canManageIT ? item : { ...item, teacherHref: undefined }))
                  : APPS.filter(app => app.group === 'lessons'))
                : []),
            ]}
            lessonCategories={lessonCategories}
            progress={progressData}
            incomplete={partial}
            onRollCall={() => setRollCallView(true)}
            onManage={canManageFeatureFlags(auth.user?.role_code) && !partial ? () => navigate('/admin/it-technology') : undefined}
            onManageLessons={canManageIT && !partial ? () => navigate('/admin/it-technology/open-lessons') : undefined}
          />
        )}
      </div>
    </div>
  );
}
