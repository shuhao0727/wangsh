import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Compass,
  FileText,
  Loader2,
  Monitor,
  Search,
  Settings2,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { articleApi } from '@/services/wz/articles';
import { publicTypstNotesApi } from '@/services/informatics/publicTypstNotes';
import { useWoodlandPreferences } from '@/features/woodland/preferences';
import {
  ADMIN_ROLES,
  STAFF_ROLES,
  canAccessRoles,
} from '@/components/Auth/roleAccess';
import {
  PERSONAL_PROGRAMS,
  readAllPersonalProgramStatuses,
  type ProgramFlagStatus,
} from '@/features/personal-programs/registry';

interface Entry {
  key: string;
  label: string;
  alias?: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface QuickArticleHit {
  id: number;
  title: string;
  slug: string;
  categoryName?: string;
}

interface QuickNoteHit {
  id: number;
  title: string;
  categoryPath?: string;
}

interface AdminQuickDestination {
  key: string;
  label: string;
  keywords: string;
  teacherAllowed?: boolean;
  superAdminOnly?: boolean;
}

const PROGRAM_KEYWORDS = PERSONAL_PROGRAMS.map(
  p => `${p.name}${p.shortName}${p.code}${p.keywords.join('')}`,
).join('');

const ADMIN_QUICK_DESTINATIONS: readonly AdminQuickDestination[] = [
  { key: '/admin/dashboard', label: '状态概览', keywords: '仪表盘监控健康dashboard', teacherAllowed: true },
  { key: '/admin/users', label: '用户管理', keywords: '账号学生教师角色users' },
  { key: '/admin/articles', label: '文章管理', keywords: '专栏草稿发布分类articles', superAdminOnly: true },
  { key: '/admin/personal-programs', label: '个人程序管理', keywords: `个人程序开关应用personalprograms${PROGRAM_KEYWORDS}`, superAdminOnly: true },
  { key: '/admin/ai-agents', label: 'AI智能体管理', keywords: '模型配置助教agents' },
  { key: '/admin/agent-data', label: '智能体数据', keywords: '对话记录热点问题链讨论agentdata' },
  { key: '/admin/classroom-interaction', label: '课堂互动', keywords: '投票填空随堂classroom' },
  { key: '/admin/classroom-plan', label: '课堂计划', keywords: '步骤编排流程plan' },
  { key: '/admin/assessment', label: '自适应测评', keywords: '题库测评统计assessment' },
  { key: '/admin/it-technology', label: '信息科技管理', keywords: '课程公开课随机点名游戏pythonlab', teacherAllowed: true },
  { key: '/admin/informatics', label: '信息学管理', keywords: 'typst讲义笔记github同步informatics', teacherAllowed: true },
  { key: '/admin/system', label: '系统设置', keywords: '导航开关可见性配置system', superAdminOnly: true },
];

interface CommandItem {
  id: string;
  kind: 'link' | 'action';
  href?: string;
  onRun?: () => void;
}

const IT_QUICK_SHORTCUTS = [
  { label: '安静树', query: '安静树', hint: '静音守护' },
  { label: '随机点名', query: '随机点名', hint: '课堂抽签' },
  { label: 'Python 实验室', query: 'Python', hint: '代码调试' },
  { label: '机器学习', query: '机器学习', hint: 'AI 课程' },
  { label: '思维导图', query: '思维导图', hint: '知识梳理' },
  { label: '模拟考试', query: '模拟考试', hint: '会考练习' },
] as const;

const normalize = (value: string) => value.replace(/\s+/g, '').toLocaleLowerCase();

/** Search visible navigation, live public articles (when visible), and workspace quick actions. */
export function EntrySearch({
  entries,
  roleCode,
  onRetry,
}: {
  entries: readonly Entry[];
  roleCode?: string;
  onRetry?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [articleHits, setArticleHits] = useState<QuickArticleHit[]>([]);
  const [articlesLoading, setArticlesLoading] = useState(false);
  const [noteHits, setNoteHits] = useState<QuickNoteHit[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [programStatuses, setProgramStatuses] = useState<Record<string, ProgramFlagStatus> | null>(null);
  const navigate = useNavigate();
  const prefs = useWoodlandPreferences();
  const listRef = useRef<HTMLElement | null>(null);

  const term = normalize(query);
  const hasItEntry = useMemo(() => entries.some(item => item.key === '/it-technology'), [entries]);
  const hasPersonalProgramsEntry = useMemo(() => entries.some(item => item.key === '/personal-programs'), [entries]);
  const hasArticlesEntry = useMemo(() => entries.some(item => item.key === '/articles'), [entries]);
  const hasInformaticsEntry = useMemo(() => entries.some(item => item.key === '/informatics'), [entries]);
  const hasAdminEntry = useMemo(() => entries.some(item => item.key.startsWith('/admin')), [entries]);
  const isTeacherOnly = roleCode === 'teacher';

  const matches = useMemo(
    () =>
      entries.filter(item =>
        [item.label, item.alias ?? '', item.key].some(value => normalize(value).includes(term)),
      ),
    [entries, term],
  );

  const programMatches = useMemo(() => {
    if (!hasPersonalProgramsEntry || !term) return [];
    return PERSONAL_PROGRAMS.filter(program => {
      const status = programStatuses?.[program.id];
      if (!status || status === 'error') return false;
      if (status === 'disabled') {
        const policy = program.accessPolicy.whenDisabled;
        if (policy === 'hidden') return false;
        const allowed = policy === 'staff_only'
          ? canAccessRoles(roleCode, STAFF_ROLES)
          : canAccessRoles(roleCode, ADMIN_ROLES);
        if (!allowed) return false;
      }
      return normalize(
        `${program.name}${program.shortName}${program.code}${program.route}${program.keywords.join('')}`,
      ).includes(term);
    });
  }, [hasPersonalProgramsEntry, programStatuses, roleCode, term]);

  const adminMatches = useMemo(() => {
    if (!hasAdminEntry || !term) return [];
    return ADMIN_QUICK_DESTINATIONS.filter(dest => {
      if (isTeacherOnly && !dest.teacherAllowed) return false;
      if (dest.superAdminOnly && roleCode !== 'super_admin') return false;
      if (matches.some(m => m.key === dest.key)) return false;
      return normalize(`${dest.label}${dest.keywords}${dest.key}`).includes(term);
    }).map(dest => ({
      ...dest,
      href: isTeacherOnly && dest.key === '/admin/it-technology' ? '/admin/it-technology?view=knn' : dest.key,
    }));
  }, [hasAdminEntry, isTeacherOnly, matches, roleCode, term]);

  const catalog = term && hasItEntry
    ? `/it-technology?${new URLSearchParams({ q: query.trim() })}`
    : undefined;

  const envActions = useMemo(() => {
    const all = [
      {
        id: 'action-sound',
        label: prefs.soundEnabled ? '静音林间提示音' : '开启林间提示音',
        hint: prefs.soundEnabled ? '已开启' : '已静音',
        keywords: '音效声音静音提示音林间soundmuteaudio',
        icon: prefs.soundEnabled ? Volume2 : VolumeX,
        active: prefs.soundEnabled,
        onRun: () => {
          prefs.toggleSound();
        },
      },
      {
        id: 'action-projection',
        label: prefs.projectionMode ? '关闭教室大屏投影模式' : '开启教室大屏投影模式',
        hint: prefs.projectionMode ? '高对比中' : '大屏优化',
        keywords: '投影大屏高对比教室白板projectioncontrast',
        icon: Monitor,
        active: prefs.projectionMode,
        onRun: () => {
          prefs.toggleProjectionMode();
        },
      },
    ];
    if (!term) return all;
    return all.filter(item => normalize(`${item.label}${item.keywords}`).includes(term));
  }, [prefs, term]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'k' ||
        event.isComposing ||
        event.defaultPrevented
      ) {
        return;
      }
      const target = event.target;
      if (
        document.querySelector('[role="dialog"], dialog[open]') ||
        (target instanceof Element &&
          target.closest('input, textarea, [contenteditable="true"], .monaco-editor, .xterm'))
      ) {
        return;
      }
      event.preventDefault();
      setQuery('');
      setActiveIndex(0);
      setOpen(true);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open || !hasArticlesEntry || !query.trim()) {
      setArticleHits([]);
      setArticlesLoading(false);
      return;
    }
    const controller = new AbortController();
    setArticlesLoading(true);
    const timer = window.setTimeout(() => {
      void articleApi
        .listPublicArticles({ page: 1, size: 4, q: query.trim() }, controller.signal)
        .then(res => {
          const rows = Array.isArray(res.data?.articles) ? res.data.articles : [];
          setArticleHits(
            rows
              .filter(item => item && typeof item.slug === 'string' && item.slug.trim())
              .slice(0, 4)
              .map(item => ({
                id: item.id,
                title: item.title || '未命名文章',
                slug: item.slug,
                categoryName: item.category?.name ?? undefined,
              })),
          );
        })
        .catch(() => {
          if (!controller.signal.aborted) setArticleHits([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setArticlesLoading(false);
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [hasArticlesEntry, open, query]);

  useEffect(() => {
    if (!open || !hasInformaticsEntry || !query.trim()) {
      setNoteHits([]);
      setNotesLoading(false);
      return;
    }
    const controller = new AbortController();
    setNotesLoading(true);
    const timer = window.setTimeout(() => {
      void publicTypstNotesApi
        .list({ skip: 0, limit: 4, search: query.trim() }, { signal: controller.signal, silent: true })
        .then(rows => {
          const list = Array.isArray(rows) ? rows : [];
          setNoteHits(
            list
              .filter(item => item && typeof item.id === 'number')
              .slice(0, 4)
              .map(item => ({
                id: item.id,
                title: item.title || '未命名讲义',
                categoryPath: item.category_path || undefined,
              })),
          );
        })
        .catch(() => {
          if (!controller.signal.aborted) setNoteHits([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setNotesLoading(false);
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [hasInformaticsEntry, open, query]);

  useEffect(() => {
    if (!open || !hasPersonalProgramsEntry) return;
    let cancelled = false;
    void readAllPersonalProgramStatuses()
      .then(statuses => {
        if (!cancelled) setProgramStatuses(statuses);
      })
      .catch(() => {
        if (!cancelled) setProgramStatuses({});
      });
    return () => {
      cancelled = true;
    };
  }, [hasPersonalProgramsEntry, open]);

  const showItQuickShortcuts = !term && hasItEntry;

  const flatCommands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [];
    for (const item of matches) {
      items.push({ id: `nav:${item.key}`, kind: 'link', href: item.key });
    }
    for (const program of programMatches) {
      items.push({ id: `program:${program.id}`, kind: 'link', href: program.route });
    }
    for (const dest of adminMatches) {
      items.push({ id: `admin:${dest.key}`, kind: 'link', href: dest.href });
    }
    if (catalog) {
      items.push({ id: 'it-catalog', kind: 'link', href: catalog });
    }
    if (showItQuickShortcuts) {
      for (const sc of IT_QUICK_SHORTCUTS) {
        items.push({
          id: `it-sc:${sc.query}`,
          kind: 'link',
          href: `/it-technology?${new URLSearchParams({ q: sc.query })}`,
        });
      }
    }
    for (const hit of articleHits) {
      items.push({ id: `article:${hit.id}`, kind: 'link', href: `/articles/${hit.slug}` });
    }
    for (const note of noteHits) {
      items.push({ id: `note:${note.id}`, kind: 'link', href: `/informatics/${note.id}` });
    }
    for (const act of envActions) {
      items.push({ id: act.id, kind: 'action', onRun: act.onRun });
    }
    return items;
  }, [adminMatches, articleHits, catalog, envActions, matches, noteHits, programMatches, showItQuickShortcuts]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  const clampedActive = flatCommands.length
    ? Math.min(activeIndex, flatCommands.length - 1)
    : -1;
  const activeId = clampedActive >= 0 ? flatCommands[clampedActive]?.id : undefined;

  const runCommand = (cmd: CommandItem | undefined) => {
    if (!cmd) return;
    if (cmd.kind === 'link' && cmd.href) {
      setOpen(false);
      void navigate(cmd.href);
    } else if (cmd.kind === 'action' && cmd.onRun) {
      cmd.onRun();
    }
  };

  const hasAnyResult =
    matches.length > 0 ||
    programMatches.length > 0 ||
    adminMatches.length > 0 ||
    Boolean(catalog) ||
    showItQuickShortcuts ||
    articleHits.length > 0 ||
    articlesLoading ||
    noteHits.length > 0 ||
    notesLoading ||
    envActions.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next);
        if (next) {
          setQuery('');
          setActiveIndex(0);
        }
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className="entry-search-trigger" aria-label="搜索入口">
          <Search aria-hidden="true" />
          <span>搜索入口</span>
          <kbd>⌘ / Ctrl K</kbd>
        </button>
      </DialogTrigger>
      <DialogContent className="entry-command-dialog gap-3 p-0 overflow-hidden max-w-xl">
        <div className="entry-command-head">
          <div className="entry-command-title-row">
            <DialogTitle className="entry-command-title">搜索入口</DialogTitle>
            <span className="entry-command-pill">
              <Sparkles aria-hidden="true" />
              全局直达
            </span>
          </div>
          <div className="entry-command-input-wrap">
            <Search className="entry-command-input-icon" aria-hidden="true" />
            <Input
              type="search"
              value={query}
              maxLength={100}
              aria-label="搜索导航或学习目录"
              placeholder="输入模块、课程、文章、讲义、后台页面或「投影」「静音」..."
              className="entry-command-input"
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'ArrowDown' && flatCommands.length > 0) {
                  e.preventDefault();
                  setActiveIndex(prev => (prev + 1) % flatCommands.length);
                  return;
                }
                if (e.key === 'ArrowUp' && flatCommands.length > 0) {
                  e.preventDefault();
                  setActiveIndex(prev => (prev - 1 + flatCommands.length) % flatCommands.length);
                  return;
                }
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const chosen = clampedActive >= 0 ? flatCommands[clampedActive] : undefined;
                  if (chosen) {
                    runCommand(chosen);
                  } else {
                    const fallback = matches[0]?.key || catalog;
                    if (fallback) {
                      setOpen(false);
                      void navigate(fallback);
                    }
                  }
                }
              }}
            />
          </div>
        </div>

        <nav ref={listRef} className="entry-results" aria-label="搜索结果">
          {matches.length > 0 && (
            <div className="entry-group">
              <span className="entry-group-label">主导航入口</span>
              <div className={!term && matches.length > 3 ? 'entry-nav-grid' : 'entry-nav-list'}>
                {matches.map(item => {
                  const itemId = `nav:${item.key}`;
                  const EntryIcon = item.icon ?? Compass;
                  return (
                    <Link
                      to={item.key}
                      key={item.key}
                      data-active={activeId === itemId ? 'true' : undefined}
                      onMouseEnter={() => {
                        const idx = flatCommands.findIndex(c => c.id === itemId);
                        if (idx >= 0) setActiveIndex(idx);
                      }}
                      onClick={() => setOpen(false)}
                    >
                      <span className="entry-item-main">
                        <EntryIcon className="entry-item-icon" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      <ArrowUpRight className="entry-item-arrow" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {programMatches.length > 0 && (
            <div className="entry-group">
              <span className="entry-group-label">个人程序</span>
              {programMatches.map(program => {
                const itemId = `program:${program.id}`;
                const ProgramIcon = program.icon;
                return (
                  <Link
                    key={program.id}
                    to={program.route}
                    data-active={activeId === itemId ? 'true' : undefined}
                    onMouseEnter={() => {
                      const idx = flatCommands.findIndex(c => c.id === itemId);
                      if (idx >= 0) setActiveIndex(idx);
                    }}
                    onClick={() => setOpen(false)}
                  >
                    <span className="entry-item-main">
                      <ProgramIcon className="entry-item-icon" aria-hidden="true" />
                      <span className="entry-item-title">{program.name}</span>
                      <span className="entry-item-tag">{program.code}</span>
                    </span>
                    <ArrowUpRight className="entry-item-arrow" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          )}

          {adminMatches.length > 0 && (
            <div className="entry-group">
              <span className="entry-group-label">管理后台工作区</span>
              {adminMatches.map(dest => {
                const itemId = `admin:${dest.key}`;
                return (
                  <Link
                    key={dest.key}
                    to={dest.href}
                    data-active={activeId === itemId ? 'true' : undefined}
                    onMouseEnter={() => {
                      const idx = flatCommands.findIndex(c => c.id === itemId);
                      if (idx >= 0) setActiveIndex(idx);
                    }}
                    onClick={() => setOpen(false)}
                  >
                    <span className="entry-item-main">
                      <Settings2 className="entry-item-icon" aria-hidden="true" />
                      <span className="entry-item-title">{dest.label}</span>
                      <span className="entry-item-tag">管理后台</span>
                    </span>
                    <ArrowUpRight className="entry-item-arrow" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          )}

          {catalog && (
            <div className="entry-group">
              <span className="entry-group-label">信息技术学习目录</span>
              <Link
                to={catalog}
                data-active={activeId === 'it-catalog' ? 'true' : undefined}
                onMouseEnter={() => {
                  const idx = flatCommands.findIndex(c => c.id === 'it-catalog');
                  if (idx >= 0) setActiveIndex(idx);
                }}
                onClick={() => setOpen(false)}
              >
                <span className="entry-item-main">
                  <Search className="entry-item-icon" aria-hidden="true" />
                  <span>在学习目录中查找「{query.trim()}」</span>
                </span>
                <ArrowUpRight className="entry-item-arrow" aria-hidden="true" />
              </Link>
            </div>
          )}

          {showItQuickShortcuts && (
            <div className="entry-group">
              <span className="entry-group-label">常用课堂工具与课程</span>
              <div className="entry-shortcut-grid">
                {IT_QUICK_SHORTCUTS.map(sc => {
                  const itemId = `it-sc:${sc.query}`;
                  const href = `/it-technology?${new URLSearchParams({ q: sc.query })}`;
                  return (
                    <Link
                      key={sc.query}
                      to={href}
                      className="entry-shortcut-chip"
                      data-active={activeId === itemId ? 'true' : undefined}
                      onMouseEnter={() => {
                        const idx = flatCommands.findIndex(c => c.id === itemId);
                        if (idx >= 0) setActiveIndex(idx);
                      }}
                      onClick={() => setOpen(false)}
                    >
                      <span className="entry-shortcut-title">{sc.label}</span>
                      <span className="entry-shortcut-hint">{sc.hint}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {hasArticlesEntry && term.length >= 1 && (articlesLoading || articleHits.length > 0) && (
            <div className="entry-group">
              <span className="entry-group-label">
                站内文章
                {articlesLoading && <Loader2 className="entry-inline-spin" aria-hidden="true" />}
              </span>
              {articleHits.map(hit => {
                const itemId = `article:${hit.id}`;
                return (
                  <Link
                    key={hit.id}
                    to={`/articles/${hit.slug}`}
                    data-active={activeId === itemId ? 'true' : undefined}
                    onMouseEnter={() => {
                      const idx = flatCommands.findIndex(c => c.id === itemId);
                      if (idx >= 0) setActiveIndex(idx);
                    }}
                    onClick={() => setOpen(false)}
                  >
                    <span className="entry-item-main">
                      <FileText className="entry-item-icon" aria-hidden="true" />
                      <span className="entry-item-title">{hit.title}</span>
                      {hit.categoryName && (
                        <span className="entry-item-tag">{hit.categoryName}</span>
                      )}
                    </span>
                    <ArrowUpRight className="entry-item-arrow" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          )}

          {hasInformaticsEntry && term.length >= 1 && (notesLoading || noteHits.length > 0) && (
            <div className="entry-group">
              <span className="entry-group-label">
                信息学讲义
                {notesLoading && <Loader2 className="entry-inline-spin" aria-hidden="true" />}
              </span>
              {noteHits.map(note => {
                const itemId = `note:${note.id}`;
                return (
                  <Link
                    key={note.id}
                    to={`/informatics/${note.id}`}
                    data-active={activeId === itemId ? 'true' : undefined}
                    onMouseEnter={() => {
                      const idx = flatCommands.findIndex(c => c.id === itemId);
                      if (idx >= 0) setActiveIndex(idx);
                    }}
                    onClick={() => setOpen(false)}
                  >
                    <span className="entry-item-main">
                      <BookOpen className="entry-item-icon" aria-hidden="true" />
                      <span className="entry-item-title">{note.title}</span>
                      {note.categoryPath && (
                        <span className="entry-item-tag">{note.categoryPath}</span>
                      )}
                    </span>
                    <ArrowUpRight className="entry-item-arrow" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          )}

          {envActions.length > 0 && (
            <div className="entry-group">
              <span className="entry-group-label">环境与快捷动作</span>
              {envActions.map(act => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    className="entry-action-row"
                    data-active={activeId === act.id ? 'true' : undefined}
                    onMouseEnter={() => {
                      const idx = flatCommands.findIndex(c => c.id === act.id);
                      if (idx >= 0) setActiveIndex(idx);
                    }}
                    onClick={() => act.onRun()}
                  >
                    <span className="entry-item-main">
                      <Icon className="entry-item-icon" aria-hidden="true" />
                      <span>{act.label}</span>
                    </span>
                    <span
                      className={`entry-action-badge ${act.active ? 'entry-action-badge--on' : ''}`}
                    >
                      {act.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {!hasAnyResult && <p role="status">没有匹配的入口</p>}
        </nav>

        <div className="entry-command-foot">
          <div className="entry-command-keys" aria-hidden="true">
            <span><kbd>↑</kbd><kbd>↓</kbd> 切换</span>
            <span><kbd>↵</kbd> 确认</span>
            <span><kbd>Esc</kbd> 关闭</span>
          </div>
          {onRetry && (
            <p role="status" className="m-0 text-xs text-text-secondary">
              部分导航未加载。
              <button type="button" className="ml-1 text-primary underline" onClick={onRetry}>
                重试加载导航
              </button>
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
