import { useEffect, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

interface Entry { key: string; label: string; alias?: string }
const normalize = (value: string) => value.replace(/\s+/g, '').toLocaleLowerCase();

/** Search only the supplied, visible navigation. The IT catalog resolves its own flags. */
export function EntrySearch({ entries, onRetry }: { entries: readonly Entry[]; onRetry?: () => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const term = normalize(query);
  const matches = entries.filter(item => [item.label, item.alias ?? '', item.key].some(value => normalize(value).includes(term)));
  const catalog = term && entries.some(item => item.key === '/it-technology')
    ? `/it-technology?${new URLSearchParams({ q: query.trim() })}` : undefined;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.isComposing || event.defaultPrevented) return;
      const target = event.target;
      if (document.querySelector('[role="dialog"], dialog[open]') || (target instanceof Element && target.closest('input, textarea, [contenteditable="true"], .monaco-editor, .xterm'))) return;
      event.preventDefault();
      setQuery(''); setOpen(true);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) setQuery(''); }}>
    <DialogTrigger asChild>
      <button type="button" className="entry-search-trigger" aria-label="搜索入口"><Search aria-hidden="true" /><span>搜索入口</span><kbd>⌘ / Ctrl K</kbd></button>
    </DialogTrigger>
    <DialogContent className="gap-3">
      <DialogTitle>搜索入口</DialogTitle>
      <Input type="search" value={query} maxLength={100} aria-label="搜索导航或学习目录" placeholder="输入模块、课程或工具名称" onChange={e => setQuery(e.target.value)} onKeyDown={e => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        const path = matches[0]?.key || catalog;
        if (path) { setOpen(false); void navigate(path); }
      }} />
      <nav className="entry-results" aria-label="搜索结果">
        {matches.map(item => <Link to={item.key} key={item.key} onClick={() => setOpen(false)}>{item.label}<ArrowUpRight aria-hidden="true" /></Link>)}
        {catalog && <Link to={catalog} onClick={() => setOpen(false)}>在学习目录中查找「{query.trim()}」<Search aria-hidden="true" /></Link>}
        {!matches.length && !catalog && <p role="status">没有匹配的入口</p>}
      </nav>
      {onRetry && <p role="status" className="text-xs text-text-secondary">部分导航未加载。<button type="button" className="ml-1 text-primary underline" onClick={onRetry}>重试加载导航</button></p>}
    </DialogContent>
  </Dialog>;
}
