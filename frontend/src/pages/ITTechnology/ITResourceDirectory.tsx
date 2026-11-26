import { useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight, BookOpen, ChevronRight, ClipboardCheck, Laptop, LayoutGrid, Presentation,
  Search, Settings2, Wrench, X, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import EmptyState from '@components/Common/EmptyState';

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
          <ChevronRight className="it-entry-arrow" aria-hidden="true" />
        </>
      ) : item.group === 'lessons' ? (
        <span className="it-lesson-trailing" aria-hidden="true">
          {item.newTab && <span className="it-entry-ext-badge">新窗口</span>}
          <span className="it-lesson-arrow-pill">
            <ArrowUpRight className="it-entry-arrow" aria-hidden="true" />
          </span>
        </span>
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
  return (
    <Link
      {...props}
      to={item.href}
      target={item.newTab ? '_blank' : undefined}
      rel={item.newTab ? 'noopener noreferrer' : undefined}
    >
      {content}
    </Link>
  );
}

interface DirectoryProps {
  resources: DirectoryResource[];
  progress: Record<string, CourseProgress>;
  onRollCall: () => void;
  onManage?: () => void;
  incomplete?: boolean;
}

export default function ITResourceDirectory({ resources, progress, onRollCall, onManage, incomplete }: DirectoryProps) {
  const [params, setParams] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const activeGroup = GROUPS.find(group => group.key === params.get('category'));
  const search = params.get('q') ?? '';
  const needle = search.trim().toLowerCase();
  const groups = GROUPS.map(group => ({ ...group, items: resources.filter(item => item.group === group.key) }));
  const results = groups.flatMap(group => {
    if (activeGroup && group.key !== activeGroup.key) return [];
    return group.items.filter(item =>
      [item.title, item.meta, item.book?.englishTitle, group.label].join(' ').toLowerCase().includes(needle),
    ).map(item => ({ item, groupLabel: group.label }));
  });

  function selectCategory(category?: Group) {
    const next = new URLSearchParams(params);
    if (category) next.set('category', category);
    else next.delete('category');
    next.delete('q');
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
          <small className="it-section-count">{group.items.length} 项</small>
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
            {onManage && resources.length > 0 && (
              <Button variant="outline" className="shrink-0" onClick={onManage}>
                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                前往管理
              </Button>
            )}
          </div>
        </div>
        <div className="it-directory-scroll">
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
                title={needle ? '没有匹配的资源' : '该分类暂无已启用的资源'}
                description={needle ? '可以更换关键词，或查看全部资源。' : '可以查看其他分类的资源。'}
                actionLabel="查看全部资源"
                onAction={() => { selectCategory(); searchRef.current?.focus(); }}
                action={!needle ? (
                  onManage ? (
                    <Button variant="ghost" size="sm" onClick={onManage}>
                      <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                      前往后台配置开关
                    </Button>
                  ) : !incomplete ? (
                    <p className="text-[length:var(--ws-text-xs)] text-[var(--ws-color-text-tertiary)]">
                      如需启用该分类入口，请联系超级管理员在后台开启功能开关
                    </p>
                  ) : undefined
                ) : undefined}
              />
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
