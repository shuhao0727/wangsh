import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  CheckCircle2,
  Circle,
  Clock,
  Star,
  ListTree,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import DOMPurify from "dompurify";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { LearningBook, LearningBookChapter } from "@/features/it-technology/learning/types";
import { ensureContentRuntime } from "@/lib/contentRuntimeLoader";
import "@/features/it-technology/learning/BookReader.css";

interface BookReaderProps {
  embedded?: boolean;
  book: LearningBook;
  activeSlug: string;
  completedChapters: Record<string, boolean>;
  favoriteChapters: Record<string, boolean>;
  onSelectChapter: (slug: string) => void;
  onToggleComplete: (slug: string) => void;
  onToggleFavorite: (slug: string) => void;
}

const difficultyLabel: Record<string, string> = {
  beginner: "入门",
  intermediate: "进阶",
  advanced: "高级",
  expert: "专家",
};

/* ─── Group derivation ─── */

interface ChapterGroup {
  name: string;
  chapters: LearningBookChapter[];
}

const useChapterGroups = (
  chapters: LearningBookChapter[],
): { groups: ChapterGroup[]; standalone: LearningBookChapter[] } => {
  return useMemo(() => {
    const map = new Map<string, LearningBookChapter[]>();
    const standalone: LearningBookChapter[] = [];
    const orderedGroups: ChapterGroup[] = [];
    const seen = new Set<string>();
    chapters.forEach((ch) => {
      if (ch.group) {
        const list = map.get(ch.group) ?? [];
        list.push(ch);
        map.set(ch.group, list);
        if (!seen.has(ch.group)) {
          seen.add(ch.group);
          orderedGroups.push({ name: ch.group, chapters: list });
        }
      } else {
        standalone.push(ch);
      }
    });
    return { groups: orderedGroups, standalone };
  }, [chapters]);
};

/* ─── Extract headings from markdown ─── */

const slugify = (text: string) =>
  text.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9\u4e00-\u9fff\-_]/g, "");

interface TocItem {
  id: string;
  level: 2 | 3;
  text: string;
}

const useHeadings = (markdown: string): TocItem[] => {
  return useMemo(() => {
    const items: TocItem[] = [];
    const numbered = addChineseNumbering(preprocessMath(markdown));
    const lines = numbered.split("\n");
    for (const line of lines) {
      if (line.startsWith("## ")) {
        const text = line.slice(3).trim();
        items.push({ id: slugify(text), level: 2, text });
      } else if (line.startsWith("### ")) {
        const text = line.slice(4).trim();
        items.push({ id: slugify(text), level: 3, text });
      }
    }
    return items;
  }, [markdown]);
};

/* ─── Math preprocessor ─── */

const preprocessMath = (md: string): string => {
  // Inline \(...\) → code span
  let result = md.replace(/\\\(([\s\S]*?)\\\)/g, "`math-inline:$1`");
  // Display \[...\] → fenced math block
  result = result.replace(/\\\[([\s\S]*?)\\\]/g, "```math\n$1\n```");
  // Standalone \begin{align} → open fence, \end{align} → close fence
  result = result.replace(/\\begin\{align\}/g, "```math\n\\begin{align}");
  result = result.replace(/\\end\{align\}/g, "\\end{align}\n```");
  // Cleanup: remove empty/duplicate math fences
  result = result.replace(/```math\s*```/g, "");
  result = result.replace(/```\s*```/g, "");
  return result;
};

/* ─── Chinese numbering ─── */

const CN_H2 = [
  "一",
  "二",
  "三",
  "四",
  "五",
  "六",
  "七",
  "八",
  "九",
  "十",
  "十一",
  "十二",
  "十三",
  "十四",
  "十五",
  "十六",
  "十七",
  "十八",
  "十九",
  "二十",
];
const CN_H3 = CN_H2.map((n) => "（" + n + "）");

const addChineseNumbering = (md: string): string => {
  let h2Idx = 0;
  let h3Idx = 0;
  return md
    .split("\n")
    .map((line) => {
      if (line.startsWith("## ")) {
        h2Idx++;
        h3Idx = 0;
        const n = CN_H2[h2Idx - 1] || "";
        let raw = line.slice(3).trim();
        while (/^(?:[一二三四五六七八九十百]+[、.．]|\d+[、.．])\s*/.test(raw)) {
          raw = raw.replace(/^(?:[一二三四五六七八九十百]+[、.．]|\d+[、.．])\s*/, "");
        }
        return `## ${n}、${raw}`;
      }
      if (line.startsWith("### ")) {
        h3Idx++;
        const n = CN_H3[h3Idx - 1] || "";
        let raw = line.slice(4).trim();
        while (/^(?:[（(][一二三四五六七八九十百\d]+[）)]|\d+\.\d+)\s*/.test(raw)) {
          raw = raw.replace(/^(?:[（(][一二三四五六七八九十百\d]+[）)]|\d+\.\d+)\s*/, "");
        }
        return `### ${n} ${raw}`;
      }
      return line;
    })
    .join("\n");
};

/* ─── Mermaid pre component ─── */

let mermaidCounter = 0;

/**
 * 单个 Mermaid 代码块的生命周期完全由 React 自己管：
 *   1. 首屏把 <pre class="mermaid" data-processed="true"> 放进 DOM；
 *      预置 data-processed 是为了阻止 index.html 里 startOnLoad 的全局扫描重复插手。
 *   2. 若 mermaid 已在 window 上，立即调 mermaid.render(id, code) 生成 SVG；
 *   3. 若 mermaid 尚未就绪（CDN 慢网 / 首次进站），订阅 index.html 派发的
 *      "ws:mermaid-ready" 事件，收到后再补渲染一次；
 *   4. 用 renderedCodeRef 记下"哪段源码已经成功写成 SVG"，防 StrictMode 双挂载和
 *      ready 事件重放导致同一块图被渲染两遍。
 */
const MermaidPre: React.FC<{ code: string }> = ({ code }) => {
  const ref = useRef<HTMLPreElement>(null);
  const renderedCodeRef = useRef<string | null>(null);
  const pendingRenderRef = useRef<{ code: string; promise: Promise<{ svg: string }> } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const trimmed = code.trim();
    if (!trimmed) return;
    let cancelled = false;
    renderedCodeRef.current = null;
    if (pendingRenderRef.current && pendingRenderRef.current.code !== trimmed) {
      pendingRenderRef.current = null;
    }
    // 切章时若复用同一个 <pre> 节点，先把上一次写进去的 <svg> 清回纯文本源码。
    el.textContent = trimmed;
    void ensureContentRuntime("mermaid").catch(() => undefined);

    const tryRender = () => {
      if (cancelled || !ref.current || !ref.current.isConnected) return;
      if (renderedCodeRef.current === trimmed) return;
      const m = (window as any).mermaid;
      if (!m?.render) return;
      try {
        // StrictMode 清理/重放时复用同一段源码的在途渲染，避免重复调用 mermaid.render。
        let pending = pendingRenderRef.current;
        if (!pending || pending.code !== trimmed) {
          const id = `mermaid-br-${++mermaidCounter}`;
          pending = { code: trimmed, promise: Promise.resolve(m.render(id, trimmed)) };
          pendingRenderRef.current = pending;
          pending.promise.catch(() => {
            if (pendingRenderRef.current === pending) pendingRenderRef.current = null;
          });
        }
        pending.promise
          .then(({ svg }: { svg: string }) => {
            if (cancelled || !ref.current || !ref.current.isConnected) return;
            ref.current.innerHTML = DOMPurify.sanitize(svg, {
              USE_PROFILES: { svg: true, svgFilters: true },
              ADD_TAGS: ["foreignObject"],
            });
            renderedCodeRef.current = trimmed;
          })
          .catch(() => {
            // 渲染失败保留原始文本，避免空白块。
          });
      } catch {
        // m.render 同步抛错时同样保留源码。
      }
    };

    tryRender();
    if (renderedCodeRef.current === trimmed) return;

    const onReady = () => tryRender();
    window.addEventListener("ws:mermaid-ready", onReady);
    return () => {
      cancelled = true;
      window.removeEventListener("ws:mermaid-ready", onReady);
    };
  }, [code]);

  return (
    <pre ref={ref} className="mermaid" data-processed="true">
      {code.trim()}
    </pre>
  );
};

/* ─── Markdown Content ─── */

const MarkdownBody: React.FC<{ markdown: string }> = ({ markdown }) => {
  // 订阅 KaTeX / highlight.js 的晚到事件：慢网下脚本可能晚于首屏挂载，到了之后重渲一次即可。
  const [, bumpRuntimeTick] = useState(0);
  useEffect(() => {
    // 首次进入教材才按需拉取 KaTeX / highlight.js，首屏 HTML 不再预拉。
    const ready = () => Boolean((window as any).katex && (window as any).hljs);
    if (ready()) return;
    const rerender = () => bumpRuntimeTick((n) => n + 1);
    void Promise.all([
      ensureContentRuntime("katex"),
      ensureContentRuntime("highlight"),
    ])
      .then(() => rerender())
      .catch(() => undefined);
    window.addEventListener("ws:content-runtime-ready", rerender);
    return () => {
      window.removeEventListener("ws:content-runtime-ready", rerender);
    };
  }, []);

  const processed = useMemo(
    () => addChineseNumbering(preprocessMath(markdown)),
    [markdown],
  );
  const katex = (window as any).katex;
  const hljsLib = (window as any).hljs;

  return (
    <article className="br-article">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => {
            const text = String(children ?? "");
            return (
              <h2 id={slugify(text)} className="scroll-mt-20">
                {children}
              </h2>
            );
          },
          h3: ({ children }) => {
            const text = String(children ?? "");
            return (
              <h3 id={slugify(text)} className="scroll-mt-20">
                {children}
              </h3>
            );
          },
          code: ({ className, children }) => {
            const text = Array.isArray(children)
              ? children.join("")
              : String(children ?? "");
            const clean = text.replace(/\n$/, "");
            if (clean.startsWith("math-inline:")) {
              const latex = clean.slice(12);
              if (katex) {
                try {
                  const html = katex.renderToString(latex, {
                    throwOnError: false,
                    displayMode: false,
                    trust: true,
                  });
                  return (
                    <span
                      className="math-inline"
                      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}
                    />
                  );
                } catch {}
              }
              return <span className="math-inline">{latex}</span>;
            }
            if (className === "language-math") {
              if (katex) {
                try {
                  const html = katex.renderToString(clean, {
                    throwOnError: false,
                    displayMode: true,
                    trust: true,
                  });
                  return (
                    <div
                      className="math-block"
                      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}
                    />
                  );
                } catch {}
              }
              return <div className="math-block">{clean}</div>;
            }
            return <>{children}</>;
          },
          pre: ({ children }) => {
            const codeEl = children as any;
            const lang = codeEl?.props?.className?.replace("language-", "") || "";
            const codeText = codeEl?.props?.children || String(children ?? "");
            if (lang === "mermaid") return <MermaidPre code={codeText} />;
            if (lang === "math") {
              const tex = codeText
                .replace(/^```math\n?/, "")
                .replace(/\n?```$/, "");
              if (katex) {
                try {
                  const html = katex.renderToString(tex, {
                    throwOnError: false,
                    displayMode: true,
                    trust: true,
                  });
                  return (
                    <div
                      className="math-block"
                      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}
                    />
                  );
                } catch {}
              }
              return <div className="math-block">{tex}</div>;
            }
            if (hljsLib && lang) {
              try {
                const highlighted = hljsLib.highlight(codeText, {
                  language: lang,
                  ignoreIllegals: true,
                }).value;
                return (
                  <pre>
                    <code
                      className={`hljs language-${lang}`}
                      dangerouslySetInnerHTML={{
                        __html: DOMPurify.sanitize(highlighted),
                      }}
                    />
                  </pre>
                );
              } catch {}
            }
            return (
              <pre>
                <code className={lang ? `language-${lang}` : undefined}>
                  {codeText}
                </code>
              </pre>
            );
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </article>
  );
};

/* ─── Left Sidebar (chapters / page TOC tab switching) ─── */

type SidebarTab = "chapters" | "toc";

const ChapterSidebar: React.FC<{
  book: LearningBook;
  groups: ChapterGroup[];
  standalone: LearningBookChapter[];
  activeSlug: string;
  completedChapters: Record<string, boolean>;
  completedCount: number;
  progress: number;
  tocItems: TocItem[];
  activeHeading: string;
  onSelectChapter: (slug: string) => void;
  onTocClick: (id: string) => void;
}> = ({
  book,
  groups,
  standalone,
  activeSlug,
  completedChapters,
  completedCount,
  progress,
  tocItems,
  activeHeading,
  onSelectChapter,
  onTocClick,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [tab, setTab] = useState<SidebarTab>("chapters");

  useEffect(() => {
    const activeGroup = groups.find((g) =>
      g.chapters.some((c) => c.slug === activeSlug),
    );
    if (activeGroup && collapsed[activeGroup.name]) {
      setCollapsed((prev) => {
        const next = { ...prev };
        delete next[activeGroup.name];
        return next;
      });
    }
  }, [activeSlug, collapsed, groups]);

  const toggleGroup = (name: string) =>
    setCollapsed((prev) => ({ ...prev, [name]: !prev[name] }));
  const groupCompleted = (group: ChapterGroup) =>
    group.chapters.filter((c) => completedChapters[c.slug]).length;

  return (
    <div className="flex h-full flex-col bg-[var(--ws-color-surface)]">
      {/* Tab bar */}
      <div className="flex h-10 shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]">
        <button
          type="button"
          onClick={() => setTab("chapters")}
          className={`flex-1 border-b-2 text-xs font-medium transition-colors ${
            tab === "chapters"
              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)]"
              : "border-transparent text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-text-secondary)]"
          }`}
        >
          章节目录
        </button>
        <button
          type="button"
          onClick={() => setTab("toc")}
          className={`flex-1 border-b-2 text-xs font-medium transition-colors ${
            tab === "toc"
              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)]"
              : "border-transparent text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-text-secondary)]"
          }`}
        >
          内容大纲
        </button>
      </div>

      {/* Chapter progress summary strip */}
      {tab === "chapters" && book.chapters.length > 0 && (
        <div className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-2">
          <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-tertiary)]">
            <span>学习进度</span>
            <span className="font-medium tabular-nums text-[var(--ws-color-text-secondary)]">
              {completedCount}/{book.chapters.length} 章 · {progress}%
            </span>
          </div>
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
            <div
              className="h-full rounded-full bg-[var(--ws-color-primary)] transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Tab content */}
      <ScrollArea className="flex-1">
        {tab === "chapters" ? (
          <div className="space-y-1 p-2">
            {groups.map((group) => {
              const isOpen = !collapsed[group.name];
              const done = groupCompleted(group);
              return (
                <div key={group.name} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.name)}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs font-semibold text-[var(--ws-color-text-secondary)] transition-colors hover:bg-[var(--ws-color-hover-bg)]"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-text-tertiary)]" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{group.name}</span>
                    <span className="shrink-0 text-xs font-normal tabular-nums text-[var(--ws-color-text-tertiary)]">
                      {done}/{group.chapters.length}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="space-y-0.5 pl-2">
                      {group.chapters.map((ch) => {
                        const isActive = ch.slug === activeSlug;
                        const isDone = Boolean(completedChapters[ch.slug]);
                        return (
                          <button
                            key={ch.slug}
                            type="button"
                            onClick={() => onSelectChapter(ch.slug)}
                            className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                              isActive
                                ? "bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                            }`}
                          >
                            {isDone ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-success)]" />
                            ) : (
                              <Circle
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  isActive
                                    ? "text-[var(--ws-color-primary)]"
                                    : "text-[var(--ws-color-text-tertiary)]"
                                }`}
                              />
                            )}
                            <span className="min-w-0 flex-1 truncate">{ch.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            {standalone.map((ch) => {
              const isActive = ch.slug === activeSlug;
              const isDone = Boolean(completedChapters[ch.slug]);
              return (
                <button
                  key={ch.slug}
                  type="button"
                  onClick={() => onSelectChapter(ch.slug)}
                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                    isActive
                      ? "bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-success)]" />
                  ) : (
                    <Circle
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive
                          ? "text-[var(--ws-color-primary)]"
                          : "text-[var(--ws-color-text-tertiary)]"
                      }`}
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate">{ch.title}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-0.5 p-2">
            {tocItems.length === 0 ? (
              <p className="px-2 py-4 text-xs text-[var(--ws-color-text-tertiary)]">
                本章暂无二级/三级标题大纲
              </p>
            ) : (
              tocItems.map((item) => {
                const isActive = item.id === activeHeading;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTocClick(item.id)}
                    className={`block w-full truncate rounded-md py-1.5 pr-2 text-left text-xs transition-colors ${
                      item.level === 2 ? "pl-2.5" : "pl-5"
                    } ${
                      isActive
                        ? "bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                        : "text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)] hover:text-[var(--ws-color-text)]"
                    }`}
                  >
                    {item.text}
                  </button>
                );
              })
            )}
          </div>
        )}
      </ScrollArea>
    </div>
  );
};

/* ══════════════════════════════════════════════
   Main BookReader
   ══════════════════════════════════════════════ */

export const BookReader: React.FC<BookReaderProps> = ({
  embedded = false,
  book,
  activeSlug,
  completedChapters,
  favoriteChapters,
  onSelectChapter,
  onToggleComplete,
  onToggleFavorite,
}) => {
  const activeIndex = useMemo(() => {
    const idx = book.chapters.findIndex((c) => c.slug === activeSlug);
    return idx >= 0 ? idx : 0;
  }, [activeSlug, book.chapters]);

  const activeChapter = book.chapters[activeIndex];
  const prevChapter = activeIndex > 0 ? book.chapters[activeIndex - 1] : null;
  const nextChapter =
    activeIndex < book.chapters.length - 1 ? book.chapters[activeIndex + 1] : null;

  const { groups, standalone } = useChapterGroups(book.chapters);
  const tocItems = useHeadings(activeChapter?.markdown ?? "");
  const completedCount = book.chapters.filter((c) => completedChapters[c.slug]).length;
  const progress =
    book.chapters.length > 0
      ? Math.round((completedCount / book.chapters.length) * 100)
      : 0;

  // Sidebar resize
  const [sidebarW, setSidebarW] = useState(264);
  const dragging = useRef(false);
  const startDragX = useRef(0);
  const startW = useRef(264);
  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      dragging.current = true;
      startDragX.current = e.clientX;
      startW.current = sidebarW;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [sidebarW],
  );
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      const delta = e.clientX - startDragX.current;
      setSidebarW(Math.max(216, Math.min(440, startW.current + delta)));
    };
    const onUp = () => {
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  // Scroll tracking
  const mainRef = useRef<HTMLElement>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [activeHeading, setActiveHeading] = useState("");
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const handler = () => {
      setShowScrollTop(el.scrollTop > 400);
      if (tocItems.length === 0) return;
      let current = tocItems[0]?.id ?? "";
      for (const item of tocItems) {
        const h = el.querySelector<HTMLElement>(`[id="${item.id}"]`);
        if (h && h.getBoundingClientRect().top < 140) current = item.id;
      }
      setActiveHeading(current);
    };
    el.addEventListener("scroll", handler, { passive: true });
    handler();
    return () => el.removeEventListener("scroll", handler);
  }, [tocItems]);

  // Reset scroll to top on chapter change
  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [activeChapter?.slug]);

  const scrollToTop = () => {
    const startY = 0;
    mainRef.current?.scrollTo?.({ top: startY, behavior: "smooth" });
  };
  const scrollToHeading = useCallback((id: string) => {
    const el = mainRef.current?.querySelector<HTMLElement>(`[id="${id}"]`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // Mobile sheet
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const handleSelectChapter = useCallback(
    (slug: string) => {
      onSelectChapter(slug);
      setMobileNavOpen(false);
    },
    [onSelectChapter],
  );

  if (!activeChapter) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{book.title}</CardTitle>
          <CardDescription>
            暂无章节内容，请在后台配置 Markdown 学习书章节。
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const isCompleted = Boolean(completedChapters[activeChapter.slug]);
  const isFavorited = Boolean(favoriteChapters[activeChapter.slug]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--ws-color-surface)] lg:flex-row">
      {/* Desktop sidebar */}
      {!embedded && (
        <aside
          className="hidden border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] lg:flex lg:min-h-0 lg:shrink-0 lg:flex-col"
          style={{ width: sidebarW }}
        >
          <ChapterSidebar
            book={book}
            groups={groups}
            standalone={standalone}
            activeSlug={activeSlug}
            completedChapters={completedChapters}
            completedCount={completedCount}
            progress={progress}
            tocItems={tocItems}
            activeHeading={activeHeading}
            onSelectChapter={handleSelectChapter}
            onTocClick={scrollToHeading}
          />
        </aside>
      )}

      {/* Resize handle */}
      {!embedded && (
        <div
          aria-hidden="true"
          className="hidden w-1.5 shrink-0 cursor-col-resize transition-colors hover:bg-[var(--ws-color-primary-soft)] active:bg-[var(--ws-color-primary-soft)] lg:block"
          onMouseDown={onMouseDown}
        />
      )}

      {/* Main content */}
      <main ref={mainRef} className="min-w-0 flex-1 overflow-auto bg-[var(--ws-color-surface)]">
        <div
          className={`br-reading-column ${
            embedded ? "px-5 py-4 lg:px-7 lg:py-5" : "px-6 py-6 lg:px-12 lg:py-8"
          }`}
        >
          {/* Chapter metadata and quick action bar */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ws-color-text-tertiary)]">
              <span className="inline-flex items-center rounded-md bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-medium tabular-nums text-[var(--ws-color-text-secondary)]">
                第 {activeIndex + 1} / {book.chapters.length} 章
              </span>
              {activeChapter.group && (
                <span className="inline-flex items-center rounded-md bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-medium text-[var(--ws-color-primary)]">
                  {activeChapter.group}
                </span>
              )}
              {activeChapter.difficulty && difficultyLabel[activeChapter.difficulty] && (
                <Badge variant="outline" className="text-xs font-normal">
                  {difficultyLabel[activeChapter.difficulty]}
                </Badge>
              )}
              {activeChapter.estimatedMinutes > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  约 {activeChapter.estimatedMinutes} 分钟
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleFavorite(activeChapter.slug)}
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  isFavorited
                    ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)]"
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    isFavorited ? "fill-[var(--ws-color-warning)]" : ""
                  }`}
                  aria-hidden="true"
                />
                {isFavorited ? "已收藏" : "收藏本章"}
              </button>
              <button
                type="button"
                onClick={() => onToggleComplete(activeChapter.slug)}
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  isCompleted
                    ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft,var(--ws-color-primary-soft))] text-[var(--ws-color-success)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-hover-bg)]"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {isCompleted ? "已完成本章" : "标记已学"}
              </button>
            </div>
          </div>

          <MarkdownBody markdown={activeChapter.markdown} />

          {/* Prev / Next chapter footer */}
          {book.chapters.length > 1 && (
            <nav
              aria-label="章节切换"
              className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] pt-5"
            >
              {prevChapter ? (
                <button
                  type="button"
                  onClick={() => handleSelectChapter(prevChapter.slug)}
                  className="inline-flex min-w-0 max-w-xs items-center gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-left text-xs transition-colors hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--ws-color-text-tertiary)]" />
                  <span className="min-w-0">
                    <span className="block text-[var(--ws-color-text-tertiary)]">上一章</span>
                    <span className="block truncate font-medium text-[var(--ws-color-text)]">
                      {prevChapter.title}
                    </span>
                  </span>
                </button>
              ) : (
                <span />
              )}

              {nextChapter ? (
                <button
                  type="button"
                  onClick={() => handleSelectChapter(nextChapter.slug)}
                  className="ml-auto inline-flex min-w-0 max-w-xs items-center gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-right text-xs transition-colors hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]"
                >
                  <span className="min-w-0">
                    <span className="block text-[var(--ws-color-text-tertiary)]">下一章</span>
                    <span className="block truncate font-medium text-[var(--ws-color-text)]">
                      {nextChapter.title}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ws-color-text-tertiary)]" />
                </button>
              ) : (
                <span />
              )}
            </nav>
          )}

          <div className="h-12" />
        </div>

        {/* Back to top */}
        <button
          type="button"
          onClick={scrollToTop}
          className={`fixed bottom-8 right-8 z-10 hidden rounded-md bg-[var(--ws-color-primary)] p-2.5 text-white shadow-sm transition-all duration-300 lg:block ${
            showScrollTop
              ? "translate-y-0 opacity-100"
              : "pointer-events-none translate-y-4 opacity-0"
          }`}
          aria-label="回到顶部"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      </main>

      {/* Mobile reader actions stay outside the article flow. */}
      {!embedded && (
        <div className="flex shrink-0 items-center justify-end gap-1 border-t border-[var(--ws-color-border-secondary)] px-3 py-1.5 lg:hidden">
          {showScrollTop && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 rounded-md"
              onClick={scrollToTop}
              aria-label="回到顶部"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
          )}
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetTrigger asChild>
              <Button size="sm" variant="ghost" className="h-8 gap-1.5 rounded-md">
                <ListTree className="h-4 w-4" />
                目录
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col p-0">
              <SheetTitle className="sr-only">学习目录</SheetTitle>
              <SheetDescription className="sr-only">
                按章节或内容大纲选择阅读位置。
              </SheetDescription>
              <ChapterSidebar
                book={book}
                groups={groups}
                standalone={standalone}
                activeSlug={activeSlug}
                completedChapters={completedChapters}
                completedCount={completedCount}
                progress={progress}
                tocItems={tocItems}
                activeHeading={activeHeading}
                onSelectChapter={handleSelectChapter}
                onTocClick={scrollToHeading}
              />
            </SheetContent>
          </Sheet>
        </div>
      )}
    </div>
  );
};
