import { useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight, BookOpen, ChevronRight, ClipboardCheck, Laptop, LayoutGrid, Presentation,
  Search, Settings2, Wrench, X, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import EmptyState from '@components/Common/EmptyState';
import { getOpenLessonCategoryTone } from '@/services/it/openLessons';

const GROUPS = [
  { key: 'courses', label: 'AI 课程', icon: BookOpen },
  { key: 'tools', label: '课堂工具', icon: Wrench },
  { key: 'lessons', label: '公开课', icon: Presentation },
  { key: 'exams', label: '会考练习', icon: ClipboardCheck },
] as const;
type Group = (typeof GROUPS)[number]['key'];
type CoverArt = 'waves' | 'rings' | 'network';

export interface DirectoryResource {
  id: string;
  flagKey: string;
  title: string;
  meta: string;
  group: Group;
  icon: LucideIcon;
  href: string | null;
  newTab?: boolean;
  available?: boolean;
  book?: { englishTitle: string; art: CoverArt };
  lessonCategorySlug?: string;
  lessonCategoryName?: string;
  teacherHref?: string;
  hasTutor?: boolean;
}

export interface DirectoryLessonCategory {
  slug: string;
  name: string;
  description?: string | null;
  lesson_count: number;
}

export interface CourseProgress {
  overall: number;
  label?: string;
}

function CourseArtwork({ art }: { art: CoverArt }) {
  return (
    <svg className="it-book-art" aria-hidden="true" viewBox="0 0 120 90" fill="none" stroke="currentColor">
      {art === 'waves' && Array.from({ length: 8 }, (_, i) => (
        <path key={i} d={`M5 ${88 - i * 5} Q44 ${18 + i * 4} 82 ${28 - i * 1.6} T130 ${9 + i * 4}`} />
      ))}
      {art === 'rings' && Array.from({ length: 7 }, (_, i) => (
        <circle key={i} cx={75 + i * 2} cy="45" r={8 + i * 5} />
      ))}
      {art === 'network' && <>
        <path d="M6 51 40 18 73 44 113 17 86 81 36 71 40 18 M36 71 73 44 114 81" />
        {[[6, 51], [40, 18], [73, 44], [113, 17], [36, 71], [114, 81], [86, 81]].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="2.6" fill="currentColor" />
        ))}
      </>}
    </svg>
  );
}

interface EntryProps {
  item: DirectoryResource;
  progress?: CourseProgress;
  groupLabel: string;
  asResult: boolean;
  onRollCall: () => void;
}

function ResourceEntry({ item, progress, groupLabel, asResult, onRollCall }: EntryProps) {
  const { icon: Icon, book } = item;
  const isDisabled = item.available === false;
  const isExternalUrl = Boolean(item.href && /^https?:\/\//i.test(item.href));
  const opensNewTab = Boolean(item.newTab || isExternalUrl);
  const metaId = `it-meta-${item.id}`;
  const progressPercent = progress && progress.overall > 0 ? Math.min(100, Math.round(progress.overall)) : 0;

  const meta = (
    <small id={metaId} title={progress?.label} className={book && !asResult ? 'it-book-meta' : undefined}>
      {item.meta}
      {progressPercent > 0 && (
        <span className="it-progress-inline"> · 已学 {progressPercent}%</span>
      )}
    </small>
  );

  const content = book && !asResult ? (
    <>
      <span className="it-book-cover" data-art={book.art}>
        <CourseArtwork art={book.art} />
        <span className="it-book-cover-copy">
          <i lang="en">{book.englishTitle}</i>
          <strong>{item.title}</strong>
        </span>
      </span>
      <span className="it-book-footer">
        <span className="it-book-footer-row">
          {meta}
          {isDisabled ? (
            <span className="it-entry-disabled-badge">暂未开放</span>
          ) : (
            <span className="it-book-arrow-pill" aria-hidden="true">
              <ArrowUpRight className="it-book-arrow" aria-hidden="true" />
            </span>
          )}
        </span>
        {progressPercent > 0 && (
          <span className="it-progress-track" aria-hidden="true">
            <span className="it-progress-fill" style={{ width: `${progressPercent}%` }} />
          </span>
        )}
      </span>
    </>
  ) : (
    <>
      <span className="it-directory-glyph"><Icon aria-hidden="true" /></span>
      <span className="it-entry-body">
        <strong>{item.title}</strong>
        {meta}
      </span>
      {isDisabled ? (
        <span className="it-entry-disabled-badge">暂未开放</span>
      ) : asResult ? (
        <>
          <span className="it-result-group">{groupLabel}</span>
          {opensNewTab ? (
            <ArrowUpRight className="it-entry-arrow" aria-hidden="true" />
          ) : (
            <ChevronRight className="it-entry-arrow" aria-hidden="true" />
          )}
        </>
      ) : item.group === 'lessons' ? (
        <span className="it-lesson-trailing" aria-hidden="true">
          {item.hasTutor && (
            <span className="rounded-sm bg-[var(--ws-color-primary-soft)] px-1.5 py-0.5 text-xs font-medium text-[var(--ws-color-primary)]">
              AI 助教
            </span>
          )}
          {item.lessonCategoryName && item.lessonCategoryName !== '未分类' && (
            <span
              className="it-lesson-cat-chip"
              style={{
                color: getOpenLessonCategoryTone(item.lessonCategorySlug).fg,
                background: getOpenLessonCategoryTone(item.lessonCategorySlug).bg,
              }}
            >
              {item.lessonCategoryName}
            </span>
          )}
          {item.newTab && <span className="it-entry-ext-badge">新窗口</span>}
          <span className="it-lesson-arrow-pill">
            <ArrowUpRight className="it-entry-arrow" aria-hidden="true" />
          </span>
        </span>
      ) : opensNewTab ? (
        <ArrowUpRight className="it-entry-arrow" aria-hidden="true" />
      ) : (
        <ChevronRight className="it-entry-arrow" aria-hidden="true" />
      )}
    </>
  );

  const props = {
    className: `it-directory-entry it-entry-${asResult ? 'result' : item.group}`,
    'data-group': item.group,
    'data-art': book && !asResult ? book.art : undefined,
    'aria-label': item.title,
    'aria-describedby': metaId,
  };

  if (item.href === null || isDisabled) {
    return (
      <button
        {...props}
        type="button"
        disabled={isDisabled}
        onClick={item.href === null && !isDisabled ? onRollCall : undefined}
      >
        {content}
      </button>
    );
  }
  if (isExternalUrl) {
    return (
      <a
        {...props}
        href={item.href}
        target="_blank"
        rel="noopener noreferrer"
        title="在新标签页打开"
      >
        {content}
      </a>
    );
  }
  const linkNode = (
    <Link
      {...props}
      className={item.teacherHref ? `${props.className} flex-1` : props.className}
      to={item.href}
      target={item.newTab ? '_blank' : undefined}
      rel={item.newTab ? 'noopener noreferrer' : undefined}
      title={item.newTab ? '在新标签页打开' : undefined}
    >
      {content}
    </Link>
  );
  if (!item.teacherHref) return linkNode;
  return (
    <div className="flex items-stretch gap-1.5">
      {linkNode}
      <Link
        to={item.teacherHref}
        target="_blank"
        rel="noopener noreferrer"
        title="在新标签页打开教师端"
        className="flex shrink-0 items-center justify-center rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 text-xs font-medium text-[var(--ws-color-text-secondary)] transition-colors hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)] hover:text-[var(--ws-color-primary)]"
        aria-label={`${item.title} 教师端`}
      >
        教师端
      </Link>
    </div>
  );
}

interface DirectoryProps {
  resources: DirectoryResource[];
  lessonCategories?: DirectoryLessonCategory[];
  progress: Record<string, CourseProgress>;
  onRollCall: () => void;
  onManage?: () => void;
  onManageLessons?: () => void;
  incomplete?: boolean;
}

function LessonCard({ item, showCategory }: { item: DirectoryResource; showCategory: boolean }) {
  const Icon = item.icon;
  const tone = getOpenLessonCategoryTone(item.lessonCategorySlug);
  const metaId = `it-meta-${item.id}`;
  const isExternalUrl = Boolean(item.href && /^https?:\/\//i.test(item.href));
  const style = {
    '--lesson-fg': tone.fg,
    '--lesson-bg': tone.bg,
  } as React.CSSProperties;

  const inner = (
    <>
      <span className="it-lesson-card-icon" aria-hidden="true">
        <Icon />
      </span>
      <span className="it-lesson-card-body">
        <span className="it-lesson-card-title-row">
          <strong className="it-lesson-card-title">{item.title}</strong>
          {showCategory && item.lessonCategoryName && (
            <span
              className="it-lesson-cat-chip"
              style={{ color: tone.fg, background: tone.bg }}
            >
              <span className="it-lesson-cat-dot" style={{ background: tone.fg }} aria-hidden="true" />
              {item.lessonCategoryName}
            </span>
          )}
          {item.hasTutor && (
            <span className="rounded-sm bg-[var(--ws-color-primary-soft)] px-1.5 py-0.5 text-xs font-medium text-[var(--ws-color-primary)]">
              AI 助教
            </span>
          )}
        </span>
        <small id={metaId} className="it-lesson-card-meta">
          {item.meta}
        </small>
      </span>
      <span className="it-lesson-trailing" aria-hidden="true">
        {(item.newTab || isExternalUrl) && (
          <span className="it-entry-ext-badge">{isExternalUrl ? '外链' : '新窗口'}</span>
        )}
        <span className="it-lesson-arrow-pill">
          <ArrowUpRight className="it-entry-arrow" aria-hidden="true" />
        </span>
      </span>
    </>
  );

  if (!item.href) return null;
  const cardNode = isExternalUrl ? (
    <a
      href={item.href}
      target="_blank"
      rel="noopener noreferrer"
      title="在新标签页打开"
      className="it-lesson-card flex-1"
      style={style}
      aria-label={item.title}
      aria-describedby={metaId}
    >
      {inner}
    </a>
  ) : (
    <Link
      to={item.href}
      target={item.newTab ? '_blank' : undefined}
      rel={item.newTab ? 'noopener noreferrer' : undefined}
      title={item.newTab ? '在新标签页打开' : undefined}
      className="it-lesson-card flex-1"
      style={style}
      aria-label={item.title}
      aria-describedby={metaId}
    >
      {inner}
    </Link>
  );

  if (!item.teacherHref) return cardNode;
  return (
    <div className="flex items-stretch gap-1.5">
      {cardNode}
      <Link
        to={item.teacherHref}
        target="_blank"
        rel="noopener noreferrer"
        title="在新标签页打开教师端"
        className="flex shrink-0 items-center justify-center rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 text-xs font-medium text-[var(--ws-color-text-secondary)] transition-colors hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)] hover:text-[var(--ws-color-primary)]"
        aria-label={`${item.title} 教师端`}
      >
        教师端
      </Link>
    </div>
  );
}

export default function ITResourceDirectory({
  resources,
  lessonCategories = [],
  progress,
  onRollCall,
  onManage,
  onManageLessons,
  incomplete,
}: DirectoryProps) {
  const [params, setParams] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const activeGroup = GROUPS.find(group => group.key === params.get('category'));
  const activeLessonCategory = activeGroup?.key === 'lessons' ? (params.get('lessonCategory') || 'all') : 'all';
  const search = params.get('q') ?? '';
  const needle = search.trim().toLowerCase();
  const groups = GROUPS.map(group => ({ ...group, items: resources.filter(item => item.group === group.key) }));
  const lessonItems = groups.find(group => group.key === 'lessons')?.items ?? [];
  const hasUncategorizedLessons = lessonItems.some(item => !item.lessonCategorySlug || item.lessonCategorySlug === '__uncategorized__');
  const effectiveLessonCategories = lessonCategories;
  const activeLessonCategoryMeta = effectiveLessonCategories.find(cat => cat.slug === activeLessonCategory);
  const showLessonCategoryBar =
    activeGroup?.key === 'lessons' && (effectiveLessonCategories.length > 0 || hasUncategorizedLessons);
  const manageAction = activeGroup?.key === 'lessons' && onManageLessons ? onManageLessons : onManage;

  const results = groups.flatMap(group => {
    if (activeGroup && group.key !== activeGroup.key) return [];
    return group.items.filter(item => {
      if (group.key === 'lessons' && activeLessonCategory !== 'all') {
        const slug = item.lessonCategorySlug || '__uncategorized__';
        if (slug !== activeLessonCategory) return false;
      }
      return [item.title, item.meta, item.book?.englishTitle, item.lessonCategoryName, group.label]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    }).map(item => ({ item, groupLabel: item.lessonCategoryName || group.label }));
  });

  function selectCategory(category?: Group) {
    const next = new URLSearchParams(params);
    if (category) next.set('category', category);
    else next.delete('category');
    if (category !== 'lessons') next.delete('lessonCategory');
    next.delete('q');
    setParams(next, { replace: true });
  }

  function selectLessonCategory(slug?: string) {
    const next = new URLSearchParams(params);
    next.set('category', 'lessons');
    if (slug && slug !== 'all') next.set('lessonCategory', slug);
    else next.delete('lessonCategory');
    setParams(next, { replace: true });
  }

  function clearSearch() {
    const next = new URLSearchParams(params);
    next.delete('q');
    setParams(next, { replace: true });
    searchRef.current?.focus();
  }

  function renderGroup(group: (typeof groups)[number]) {
    if (!group.items.length) return null;
    return (
      <section key={group.key} className={`it-directory-section it-section-${group.key}`} aria-labelledby={`it-group-${group.key}`}>
        <header className="it-directory-section-head">
          <div className="it-section-title-wrap">
            <span className="it-section-accent-bar" aria-hidden="true" />
            <h3 id={`it-group-${group.key}`}>{group.label}</h3>
          </div>
          <div className="flex items-center gap-2">
            {group.key === 'lessons' && onManageLessons && (
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={onManageLessons}>
                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                上传课件 / 管理公开课
              </Button>
            )}
            <small className="it-section-count">{group.items.length} 项</small>
          </div>
        </header>
        <div className={`it-directory-${group.key}`}>
          {group.items.map(item => (
            <ResourceEntry key={item.id} item={item} groupLabel={group.label} progress={progress[item.flagKey]} asResult={false} onRollCall={onRollCall} />
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="it-directory">
      <aside className="it-directory-sidebar">
        <div className="it-directory-sidebar-header">
          <div className="it-directory-sidebar-brand">
            <span className="it-directory-sidebar-mark" aria-hidden="true">
              <Laptop className="h-3.5 w-3.5" />
            </span>
            <h1 id="it-directory-title">学习目录</h1>
          </div>
          <span
            className="it-directory-sidebar-total"
            aria-label={`共 ${resources.length} 项资源`}
          >
            {resources.length}
          </span>
        </div>
        <nav aria-labelledby="it-directory-title" className="it-directory-menu">
          <button type="button" aria-pressed={!activeGroup} onClick={() => selectCategory()}>
            <LayoutGrid aria-hidden="true" />
            <span className="it-directory-menu-label">全部资源</span>
            <small>{resources.length}</small>
          </button>
          <div className="it-directory-menu-divider" aria-hidden="true" />
          {groups.map(({ key, label, icon: Icon, items }) => (
            <button
              key={key}
              type="button"
              data-group={key}
              data-empty={items.length === 0 ? 'true' : undefined}
              aria-pressed={activeGroup?.key === key}
              onClick={() => selectCategory(key)}
            >
              <Icon aria-hidden="true" />
              <span className="it-directory-menu-label">{label}</span>
              <small>{items.length}</small>
            </button>
          ))}
        </nav>
      </aside>
      <div className="it-directory-content">
        <div className="it-directory-toolbar">
          <div className="it-directory-heading" data-group={activeGroup?.key}>
            {activeGroup && <span className="it-directory-heading-dot" aria-hidden="true" />}
            <h2>{activeGroup?.label ?? '全部资源'}</h2>
            <small className="it-directory-count" aria-live="polite">{results.length} 个入口</small>
          </div>
          <div className="it-directory-toolbar-actions">
            <div className="it-directory-search" data-has-value={search ? 'true' : undefined}>
              <Search className="it-directory-search-icon" aria-hidden="true" />
              <Input
                ref={searchRef}
                type="search"
                aria-label="在资源中搜索"
                placeholder="搜索课程、工具、题库"
                value={search}
                onKeyDown={event => {
                  if (event.key === 'Escape' && search) {
                    event.preventDefault();
                    clearSearch();
                  }
                }}
                onChange={event => {
                  const next = new URLSearchParams(params);
                  if (event.target.value) next.set('q', event.target.value);
                  else next.delete('q');
                  setParams(next, { replace: true });
                }}
              />
              {search && (
                <button
                  type="button"
                  className="it-directory-search-clear"
                  aria-label="清空搜索"
                  onClick={clearSearch}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            {manageAction && resources.length > 0 && (
              <Button variant="outline" className="shrink-0" onClick={manageAction}>
                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                {activeGroup?.key === 'lessons' && onManageLessons ? '上传课件 / 管理公开课' : '前往管理'}
              </Button>
            )}
          </div>
        </div>
        <div className="it-directory-scroll">
          {showLessonCategoryBar && (
            <div className="it-lesson-cat-bar">
              <div className="it-lesson-cat-pills" role="group" aria-label="公开课分类筛选">
                <button
                  type="button"
                  className="it-lesson-cat-pill"
                  aria-pressed={activeLessonCategory === 'all'}
                  onClick={() => selectLessonCategory('all')}
                >
                  <span>全部</span>
                  <span className="it-lesson-cat-count">{lessonItems.length}</span>
                </button>
                {effectiveLessonCategories.map(cat => {
                  const count = lessonItems.filter(item => item.lessonCategorySlug === cat.slug).length;
                  const tone = getOpenLessonCategoryTone(cat.slug);
                  return (
                    <button
                      key={cat.slug}
                      type="button"
                      className="it-lesson-cat-pill"
                      data-empty={count === 0 ? 'true' : undefined}
                      aria-pressed={activeLessonCategory === cat.slug}
                      onClick={() => selectLessonCategory(cat.slug)}
                    >
                      <span className="it-lesson-cat-dot" style={{ background: tone.fg }} aria-hidden="true" />
                      <span>{cat.name}</span>
                      <span className="it-lesson-cat-count">{count}</span>
                    </button>
                  );
                })}
                {hasUncategorizedLessons && (
                  <button
                    type="button"
                    className="it-lesson-cat-pill"
                    aria-pressed={activeLessonCategory === '__uncategorized__'}
                    onClick={() => selectLessonCategory('__uncategorized__')}
                  >
                    <span>未分类</span>
                    <span className="it-lesson-cat-count">
                      {lessonItems.filter(item => !item.lessonCategorySlug || item.lessonCategorySlug === '__uncategorized__').length}
                    </span>
                  </button>
                )}
              </div>
              {activeLessonCategoryMeta?.description && (
                <p className="it-lesson-cat-desc">{activeLessonCategoryMeta.description}</p>
              )}
            </div>
          )}
          {resources.length === 0 ? (
            <div className="it-directory-empty-wrap">
              <EmptyState
                description={incomplete ? '当前没有已确认开放的入口，部分配置仍未读取。' : '当前暂无已启用的信息技术应用'}
                actionLabel="前往后台开启应用"
                onAction={onManage}
                action={!onManage && !incomplete ? (
                  <p className="text-[length:var(--ws-text-xs)] text-[var(--ws-color-text-tertiary)]">
                    如需使用，请联系超级管理员在后台开启功能开关
                  </p>
                ) : undefined}
              />
            </div>
          ) : results.length === 0 ? (
            <div className="it-directory-empty-wrap">
              <EmptyState
                variant="no-results"
                title={
                  needle
                    ? '没有匹配的资源'
                    : activeGroup?.key === 'lessons' && activeLessonCategory !== 'all'
                      ? '该公开课分类暂未上架课程'
                      : '该分类暂无已启用的资源'
                }
                description={
                  needle
                    ? '可以更换关键词，或查看全部资源。'
                    : activeGroup?.key === 'lessons' && activeLessonCategory !== 'all'
                      ? '可切换其他公开课分类，或在后台新增课程到该分类。'
                      : '可以查看其他分类的资源。'
                }
                actionLabel={activeGroup?.key === 'lessons' && activeLessonCategory !== 'all' ? '查看全部公开课' : '查看全部资源'}
                onAction={() => {
                  if (activeGroup?.key === 'lessons' && activeLessonCategory !== 'all') selectLessonCategory('all');
                  else selectCategory();
                  searchRef.current?.focus();
                }}
                action={!needle ? (
                  manageAction ? (
                    <Button variant="ghost" size="sm" onClick={manageAction}>
                      <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {activeGroup?.key === 'lessons' && onManageLessons ? '前往管理公开课' : '前往后台配置开关'}
                    </Button>
                  ) : !incomplete ? (
                    <p className="text-[length:var(--ws-text-xs)] text-[var(--ws-color-text-tertiary)]">
                      如需启用该分类入口，请联系超级管理员在后台开启功能开关
                    </p>
                  ) : undefined
                ) : undefined}
              />
            </div>
          ) : activeGroup?.key === 'lessons' && activeLessonCategory === 'all' && !needle && effectiveLessonCategories.length > 0 ? (
            <div className="it-lesson-groups">
              {effectiveLessonCategories.map(cat => {
                const items = lessonItems.filter(item => item.lessonCategorySlug === cat.slug);
                if (!items.length) return null;
                const tone = getOpenLessonCategoryTone(cat.slug);
                return (
                  <section key={cat.slug} className="it-directory-section it-section-lessons" aria-labelledby={`it-lesson-cat-${cat.slug}`}>
                    <header className="it-directory-section-head">
                      <div className="it-section-title-wrap">
                        <span className="it-section-accent-bar" style={{ background: tone.fg }} aria-hidden="true" />
                        <h3 id={`it-lesson-cat-${cat.slug}`}>{cat.name}</h3>
                        {cat.description && (
                          <span className="text-xs text-text-tertiary">{cat.description}</span>
                        )}
                      </div>
                      <small className="it-section-count">{items.length} 项</small>
                    </header>
                    <div className="it-lesson-grid">
                      {items.map(item => (
                        <LessonCard key={item.id} item={item} showCategory={false} />
                      ))}
                    </div>
                  </section>
                );
              })}
              {hasUncategorizedLessons && (
                <section className="it-directory-section it-section-lessons" aria-labelledby="it-lesson-cat-uncategorized">
                  <header className="it-directory-section-head">
                    <div className="it-section-title-wrap">
                      <span className="it-section-accent-bar" aria-hidden="true" />
                      <h3 id="it-lesson-cat-uncategorized">未分类</h3>
                    </div>
                    <small className="it-section-count">
                      {lessonItems.filter(item => !item.lessonCategorySlug || item.lessonCategorySlug === '__uncategorized__').length} 项
                    </small>
                  </header>
                  <div className="it-lesson-grid">
                    {lessonItems
                      .filter(item => !item.lessonCategorySlug || item.lessonCategorySlug === '__uncategorized__')
                      .map(item => (
                        <LessonCard key={item.id} item={item} showCategory={false} />
                      ))}
                  </div>
                </section>
              )}
            </div>
          ) : activeGroup?.key === 'lessons' ? (
            <div className="it-lesson-grid">
              {results.map(({ item }) => (
                <LessonCard key={item.id} item={item} showCategory={activeLessonCategory === 'all'} />
              ))}
            </div>
          ) : activeGroup || needle ? (
            <div className="it-directory-results">
              {results.map(({ item, groupLabel }) => (
                <ResourceEntry key={item.id} item={item} groupLabel={groupLabel} progress={progress[item.flagKey]} asResult onRollCall={onRollCall} />
              ))}
            </div>
          ) : (
            <div className="it-directory-sections">{groups.map(renderGroup)}</div>
          )}
        </div>
      </div>
    </div>
  );
}
