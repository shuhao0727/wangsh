/**
 * 文章详情页面 - C1 玉露清岚一体化阅读工作区
 * 有目录时双栏一体（左目录右阅读、等高齐平页头），无目录时单栏全宽居中阅读
 */

import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import DOMPurify from "dompurify";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  User,
  Clock3,
  BookOpen,
  TriangleAlert,
  Copy,
  Check,
  FileText,
  Maximize2,
  Minimize2,
  RotateCcw,
} from "lucide-react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import dayjs from "dayjs";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { articleApi } from "@services";
import type { ArticleWithRelations } from "@services";
import { logger } from "@services/logger";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import { subscribeArticleUpdated } from "@utils/articleUpdatedEvent";
import { toScopedCss } from "@utils/scopedCss";
import EmptyState from "@components/Common/EmptyState";
import {
  getCategoryVisual,
  useCategoryToneVersion,
} from "./components/ArticleItem";
import "../../styles/markdown.css";
import "./Detail.css";

interface TableOfContentsItem {
  id: string;
  text: string;
  level: number;
}

const textToId = (text: string): string => {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .replace(/-+/g, "-");
};

const nodeToText = (node: React.ReactNode): string => {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(nodeToText).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return nodeToText(node.props.children);
  }
  return "";
};

const extractCodeLanguage = (children: React.ReactNode): string | null => {
  const candidates = Array.isArray(children) ? children : [children];
  for (const child of candidates) {
    if (React.isValidElement<{ className?: string }>(child)) {
      const className = child.props.className || "";
      const match = className.match(/language-([a-z0-9_+#.-]+)/i);
      if (match?.[1]) {
        return match[1];
      }
    }
  }
  return null;
};

const markdownHeadingToPlainText = (raw: string): string => {
  const s = String(raw || "");
  return s
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
};

const extractTableOfContents = (content: string): TableOfContentsItem[] => {
  const tocItems: TableOfContentsItem[] = [];
  if (!content) return tocItems;

  const counts = new Map<string, number>();
  const makeId = (title: string) => {
    const base = textToId(title) || "section";
    const next = (counts.get(base) || 0) + 1;
    counts.set(base, next);
    return next === 1 ? base : `${base}-${next}`;
  };

  const lines = content.split("\n");
  let inFence = false;
  for (const line of lines) {
    const trimmed = String(line || "").trim();
    if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const m = String(line || "")
      .replace(/^\s+/, "")
      .match(/^(#{1,4})[ \t]+(.+?)\s*$/);
    if (!m) continue;
    const level = m[1].length;
    const rawTitle = String(m[2] || "").replace(/\s+#+\s*$/, "");
    const titleText = markdownHeadingToPlainText(rawTitle);
    if (!titleText) continue;
    tocItems.push({ id: makeId(titleText), text: titleText, level });
  }

  return tocItems;
};

const extractApiErrorDetail = (err: unknown): string => {
  if (typeof err === "object" && err !== null && "response" in err) {
    const resp = (err as { response?: { data?: { detail?: unknown } } }).response;
    if (typeof resp?.data?.detail === "string" && resp.data.detail.trim()) {
      return resp.data.detail;
    }
  }
  return "获取文章详情失败，请稍后重试";
};

const resolveBackTarget = (state: unknown): string => {
  if (typeof state === "object" && state !== null) {
    const record = state as { from?: unknown; search?: unknown };
    if (typeof record.from === "string" && record.from.startsWith("/articles")) {
      return record.from;
    }
    if (typeof record.search === "string" && record.search.startsWith("?")) {
      return `/articles${record.search}`;
    }
  }
  return "/articles";
};

interface ReadingStats {
  wordCount: number;
  readMinutes: number;
}

const computeReadingStats = (content: string): ReadingStats => {
  if (!content || !content.trim()) {
    return { wordCount: 0, readMinutes: 0 };
  }
  const plain = content
    .replace(/^```[^\n]*$/gm, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_~>`|]/g, " ");

  const cjkMatches = plain.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g);
  const latinMatches = plain.match(/[A-Za-z0-9_]+/g);
  const wordCount = (cjkMatches?.length ?? 0) + (latinMatches?.length ?? 0);
  if (wordCount === 0) {
    return { wordCount: 0, readMinutes: 0 };
  }
  const readMinutes = Math.max(1, Math.ceil(wordCount / 300));
  return { wordCount, readMinutes };
};

interface ArticleCodeBlockProps extends React.HTMLAttributes<HTMLPreElement> {
  children?: React.ReactNode;
}

const ArticleCodeBlock: React.FC<ArticleCodeBlockProps> = ({
  children,
  ...props
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const codeText = useMemo(() => nodeToText(children), [children]);
  const language = useMemo(() => extractCodeLanguage(children), [children]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const ok = await copyTextSafe(codeText);
    if (!ok) {
      showMessage.error("复制失败");
      return;
    }
    setCopied(true);
    showMessage.success("代码已复制到剪贴板");
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1800);
  };

  return (
    <div className="article-code-block">
      <div className="article-code-toolbar">
        <span className="article-code-lang">{language || "代码"}</span>
        <button
          type="button"
          className={`article-code-copy-btn ${copied ? "article-code-copy-btn--copied" : ""}`}
          aria-label={copied ? "已复制代码" : "复制代码"}
          onClick={() => {
            void handleCopy();
          }}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{copied ? "已复制" : "复制"}</span>
        </button>
      </div>
      <pre {...props}>{children}</pre>
    </div>
  );
};

interface ArticleMarkdownContentProps {
  content: string;
  scopeId: string;
  scopedCss: string;
  tocItems: TableOfContentsItem[];
}

const ArticleMarkdownContent: React.FC<ArticleMarkdownContentProps> = React.memo(
  ({ content, scopeId, scopedCss, tocItems }) => {
    const sanitizedStyle = useMemo(
      () =>
        scopedCss
          ? DOMPurify.sanitize(scopedCss, { FORCE_BODY: true })
          : "",
      [scopedCss],
    );

    const counts = new Map<string, number>();
    let tocCursor = 0;

    const resolveHeadingId = (level: number, children: React.ReactNode): string | undefined => {
      const candidate = tocItems[tocCursor];
      if (candidate && candidate.level === level) {
        tocCursor += 1;
        return candidate.id;
      }
      const text = nodeToText(children).trim();
      if (!text) return undefined;
      const base = textToId(text) || "section";
      const next = (counts.get(base) || 0) + 1;
      counts.set(base, next);
      return next === 1 ? base : `${base}-${next}`;
    };

    const markdownComponents: Components = {
      h1: ({ node: _node, ...props }) => {
        const id = resolveHeadingId(1, props.children);
        return (
          <h1 id={id} {...props}>
            {props.children}
          </h1>
        );
      },
      h2: ({ node: _node, ...props }) => {
        const id = resolveHeadingId(2, props.children);
        return (
          <h2 id={id} {...props}>
            {props.children}
          </h2>
        );
      },
      h3: ({ node: _node, ...props }) => {
        const id = resolveHeadingId(3, props.children);
        return (
          <h3 id={id} {...props}>
            {props.children}
          </h3>
        );
      },
      h4: ({ node: _node, ...props }) => {
        const id = resolveHeadingId(4, props.children);
        return (
          <h4 id={id} {...props}>
            {props.children}
          </h4>
        );
      },
      a: ({ node: _node, href, ...props }) => {
        const isHashLink = typeof href === "string" && href.startsWith("#");
        return (
          <a
            href={href}
            target={isHashLink ? undefined : "_blank"}
            rel={isHashLink ? undefined : "noopener noreferrer"}
            {...props}
          >
            {props.children}
          </a>
        );
      },
      img: ({ node: _node, alt, ...props }) => (
        <img
          alt={alt ?? "文章配图"}
          loading="lazy"
          decoding="async"
          {...props}
        />
      ),
      table: ({ node: _node, children, ...props }) => (
        <div className="article-table-wrap">
          <table {...props}>{children}</table>
        </div>
      ),
      pre: ({ node: _node, children, ...props }) => (
        <ArticleCodeBlock {...props}>{children}</ArticleCodeBlock>
      ),
    };

    return (
      <div
        className="article-content ws-markdown"
        data-article-scope={scopeId}
      >
        {sanitizedStyle ? (
          <style dangerouslySetInnerHTML={{ __html: sanitizedStyle }} />
        ) : null}
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[rehypeKatex]}
          components={markdownComponents}
        >
          {content}
        </ReactMarkdown>
      </div>
    );
  },
);

ArticleMarkdownContent.displayName = "ArticleMarkdownContent";

const ArticleDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { slug } = useParams<{ slug: string }>();

  const [article, setArticle] = useState<ArticleWithRelations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTocId, setActiveTocId] = useState<string>("");
  const [focusMode, setFocusMode] = useState(false);
  const [adjacentArticles, setAdjacentArticles] = useState<{
    prev: { title: string; slug: string } | null;
    next: { title: string; slug: string } | null;
  }>({ prev: null, next: null });
  const categoryToneVersion = useCategoryToneVersion();

  const refreshTimerRef = useRef<number | null>(null);
  const lastRefreshAtRef = useRef(0);
  const articleIdRef = useRef<number | null>(null);
  const loadedSlugRef = useRef<string | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const tocNavRef = useRef<HTMLElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const scrollSpyLockUntilRef = useRef(0);

  useEffect(() => {
    articleIdRef.current = article?.id ?? null;
  }, [article]);

  useEffect(() => {
    if (!focusMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFocusMode(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode]);

  useEffect(() => {
    if (!article?.slug) {
      setAdjacentArticles({ prev: null, next: null });
      return;
    }
    const controller = new AbortController();
    void articleApi
      .listPublicArticles(
        { page: 1, size: 50, category_id: article.category?.id },
        controller.signal,
      )
      .then((res) => {
        const list = Array.isArray(res.data?.articles) ? res.data.articles : [];
        const idx = list.findIndex((item) => item.slug === article.slug);
        if (idx < 0) {
          setAdjacentArticles({ prev: null, next: null });
          return;
        }
        const prevItem = idx > 0 ? list[idx - 1] : null;
        const nextItem = idx < list.length - 1 ? list[idx + 1] : null;
        setAdjacentArticles({
          prev: prevItem?.slug
            ? { title: prevItem.title || "上一篇", slug: prevItem.slug }
            : null,
          next: nextItem?.slug
            ? { title: nextItem.title || "下一篇", slug: nextItem.slug }
            : null,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setAdjacentArticles({ prev: null, next: null });
        }
      });
    return () => controller.abort();
  }, [article?.slug, article?.category?.id]);

  const requestRefresh = useCallback(() => {
    const now = Date.now();
    const minInterval = 500;
    const since = now - lastRefreshAtRef.current;
    if (since >= minInterval) {
      lastRefreshAtRef.current = now;
      setRefreshKey((k) => k + 1);
      return;
    }
    if (refreshTimerRef.current) return;
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      lastRefreshAtRef.current = Date.now();
      setRefreshKey((k) => k + 1);
    }, minInterval - since);
  }, []);

  useEffect(() => {
    let isMounted = true;
    const isSilentRefresh = Boolean(slug && loadedSlugRef.current === slug);

    const fetchArticle = async () => {
      if (!slug) {
        if (isMounted) {
          loadedSlugRef.current = null;
          setArticle(null);
          setError("文章标识不存在");
          setLoading(false);
        }
        return;
      }

      try {
        if (isMounted && !isSilentRefresh) {
          setLoading(true);
          setError(null);
        }

        const response = await articleApi.getPublicArticleBySlug(slug);
        const articleData = response.data;

        if (isMounted) {
          loadedSlugRef.current = slug;
          setArticle(articleData);
          setError(null);
          if (!isSilentRefresh && contentScrollRef.current) {
            contentScrollRef.current.scrollTop = 0;
          }
        }
      } catch (err: unknown) {
        logger.error("获取文章详情失败:", err);
        if (isMounted && !isSilentRefresh) {
          loadedSlugRef.current = null;
          setArticle(null);
          setError(extractApiErrorDetail(err));
        }
      } finally {
        if (isMounted && !isSilentRefresh) {
          setLoading(false);
        }
      }
    };

    void fetchArticle();

    return () => {
      isMounted = false;
    };
  }, [slug, refreshKey]);

  useEffect(() => {
    const unsub = subscribeArticleUpdated((payload) => {
      const currentSlug = slug;
      if (!currentSlug) return;
      if (
        payload.oldSlug &&
        payload.newSlug &&
        payload.oldSlug === currentSlug &&
        payload.newSlug !== currentSlug
      ) {
        void navigate(`/articles/${payload.newSlug}`, { replace: true });
        return;
      }

      const currentArticleId = articleIdRef.current;
      if (
        typeof currentArticleId === "number" &&
        payload.articleId === currentArticleId
      ) {
        requestRefresh();
      } else if (payload.slug && payload.slug === currentSlug) {
        requestRefresh();
      } else if (payload.newSlug && payload.newSlug === currentSlug) {
        requestRefresh();
      }
    });

    const onFocus = () => requestRefresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") requestRefresh();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      unsub();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    };
  }, [navigate, requestRefresh, slug]);

  const tableOfContents = useMemo(
    () => extractTableOfContents(article?.content || ""),
    [article?.content],
  );

  const hasToc = tableOfContents.length > 0;

  const minTocLevel = useMemo(
    () =>
      tableOfContents.reduce(
        (min, item) => Math.min(min, item.level),
        4,
      ),
    [tableOfContents],
  );

  useEffect(() => {
    setActiveTocId(tableOfContents[0]?.id ?? "");
  }, [tableOfContents]);

  // 切换文章时重置正文滚动与阅读进度条
  useEffect(() => {
    const container = contentScrollRef.current;
    if (container) {
      container.scrollTop = 0;
    }
    const bar = progressBarRef.current;
    if (bar) {
      bar.style.transform = "scaleX(0)";
      bar.dataset.visible = "false";
    }
  }, [article?.slug]);

  // 顶部 2px 阅读进度条 + 目录滚动联动（scroll-spy）
  useEffect(() => {
    if (loading || !article) return;
    const container = contentScrollRef.current;
    if (!container) return;

    let rafId: number | null = null;

    const updateOnScroll = () => {
      rafId = null;

      // 1. 更新顶部 2px 阅读进度条（直接 DOM 更新，避免滚动重渲染）
      const bar = progressBarRef.current;
      if (bar) {
        const maxScroll = container.scrollHeight - container.clientHeight;
        const ratio =
          maxScroll > 24
            ? Math.min(1, Math.max(0, container.scrollTop / maxScroll))
            : 0;
        bar.style.transform = `scaleX(${ratio})`;
        bar.dataset.visible = ratio > 0.004 ? "true" : "false";
      }

      // 2. 目录高亮同步
      if (!hasToc || Date.now() < scrollSpyLockUntilRef.current) return;

      const containerRect = container.getBoundingClientRect();
      const anchorY = containerRect.top + 88;
      const isNearBottom =
        container.scrollTop + container.clientHeight >=
        container.scrollHeight - 24;

      if (isNearBottom) {
        const lastId = tableOfContents[tableOfContents.length - 1]?.id ?? "";
        setActiveTocId((prev) => (prev === lastId ? prev : lastId));
        return;
      }

      let currentId = tableOfContents[0]?.id ?? "";
      for (const item of tableOfContents) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= anchorY) {
          currentId = item.id;
        } else {
          break;
        }
      }

      setActiveTocId((prev) => (prev === currentId ? prev : currentId));
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateOnScroll);
    };

    scheduleUpdate();
    container.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      container.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [loading, article, hasToc, tableOfContents]);

  // 激活目录项滚入左侧目录可视区（仅滚动目录容器，不牵连主阅读区）
  useEffect(() => {
    if (!activeTocId) return;
    const nav = tocNavRef.current;
    if (!nav) return;
    const activeBtn = Array.from(
      nav.querySelectorAll<HTMLButtonElement>("button[data-toc-id]"),
    ).find((btn) => btn.dataset.tocId === activeTocId);
    if (!activeBtn) return;

    const navRect = nav.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    if (btnRect.top < navRect.top + 12) {
      nav.scrollTop -= navRect.top + 12 - btnRect.top;
    } else if (btnRect.bottom > navRect.bottom - 12) {
      nav.scrollTop += btnRect.bottom - (navRect.bottom - 12);
    }
  }, [activeTocId]);

  const handleBack = useCallback(() => {
    void navigate(resolveBackTarget(location.state));
  }, [location.state, navigate]);

  const handleRetry = useCallback(() => {
    loadedSlugRef.current = null;
    setRefreshKey((k) => k + 1);
  }, []);

  const scrollToTocItem = useCallback((id: string) => {
    setActiveTocId(id);
    scrollSpyLockUntilRef.current = Date.now() + 600;

    const element = document.getElementById(id);
    if (!element) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = prefersReducedMotion ? "auto" : "smooth";

    const container = contentScrollRef.current;
    if (container && container.contains(element)) {
      const containerRect = container.getBoundingClientRect();
      const elementRect = element.getBoundingClientRect();
      const targetTop = Math.max(
        0,
        container.scrollTop + (elementRect.top - containerRect.top) - 20,
      );
      container.scrollTo({ top: targetTop, behavior });
      return;
    }
    element.scrollIntoView({ behavior, block: "start" });
  }, []);

  const categoryVisual = useMemo(
    () => (article?.category ? getCategoryVisual(article.category) : null),
    [article?.category, categoryToneVersion],
  );

  const scopeId = article
    ? article.id
      ? `article-${article.id}`
      : `article-${article.slug}`
    : "";

  const scopedCss = useMemo(() => {
    if (!article) return "";
    const combinedCss = `${article.style?.content || ""}\n${article.custom_css || ""}`;
    return combinedCss.trim()
      ? toScopedCss(combinedCss, `.ws-markdown[data-article-scope="${scopeId}"]`)
      : "";
  }, [article, scopeId]);

  const primaryTimestamp = article?.published_at || article?.created_at || "";
  const createdDate = primaryTimestamp ? dayjs(primaryTimestamp) : null;
  const createdDateValid = Boolean(createdDate?.isValid());
  const updatedDate = article?.updated_at ? dayjs(article.updated_at) : null;
  const updatedDateValid = Boolean(updatedDate?.isValid());
  const updatedHeaderLabel = updatedDateValid
    ? updatedDate!.format("YYYY-MM-DD HH:mm")
    : "";
  const authorName =
    article?.author?.full_name || article?.author?.username || "匿名作者";

  const readingStats = useMemo(
    () => computeReadingStats(article?.content || ""),
    [article?.content],
  );

  const renderTocPanel = () => (
    <>
      <div className="article-toc-header">
        <div className="article-toc-brand">
          <span className="article-toc-mark" aria-hidden="true">
            <BookOpen className="h-3.5 w-3.5" />
          </span>
          <h2 className="article-toc-title">文章目录</h2>
        </div>
        <span
          className="article-toc-count"
          aria-label={`共 ${tableOfContents.length} 节`}
        >
          {tableOfContents.length} 节
        </span>
      </div>

      <nav
        ref={tocNavRef}
        className="article-toc-list"
        aria-label="文章章节导航"
      >
        {tableOfContents.map((item) => {
          const isActive = activeTocId === item.id;
          const normalizedLevel = Math.min(
            Math.max(item.level - minTocLevel + 1, 1),
            4,
          );
          return (
            <button
              type="button"
              key={item.id}
              data-toc-id={item.id}
              data-level={normalizedLevel}
              title={item.text}
              aria-current={isActive ? "location" : undefined}
              onClick={() => scrollToTocItem(item.id)}
              className={`appearance-none article-toc-item ${isActive ? "article-toc-item--active" : ""}`}
            >
              <span className="article-toc-item-label">{item.text}</span>
            </button>
          );
        })}
      </nav>
    </>
  );

  if (loading) {
    return (
      <div className="article-page-wrapper">
        <div
          className="article-detail-shell"
          role="status"
          aria-busy="true"
          aria-label="正在加载文章详情"
        >
          <section className="article-main-pane">
            <header className="article-main-header">
              <div className="article-main-header-inner">
                <div className="article-header-left">
                  <Button
                    variant="ghost"
                    onClick={handleBack}
                    className="article-back-btn"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>返回文章列表</span>
                  </Button>
                </div>
                <div className="article-header-right">
                  <Skeleton className="h-4 w-40 rounded-[var(--ws-radius-sm)]" />
                </div>
              </div>
            </header>

            <div className="article-scroll-area">
              <div className="article-content-wrapper">
                <div className="mb-5 space-y-4">
                  <Skeleton className="h-8 w-2/3 rounded-[var(--ws-radius-sm)]" />
                  <Skeleton className="h-16 w-full rounded-[var(--ws-radius-md)]" />
                </div>
                <div className="article-skeleton-meta">
                  <Skeleton className="h-6 w-20 rounded-[var(--ws-radius-pill)]" />
                  <Skeleton className="h-4 w-24 rounded-[var(--ws-radius-sm)]" />
                  <Skeleton className="h-4 w-24 rounded-[var(--ws-radius-sm)]" />
                  <Skeleton className="h-4 w-20 rounded-[var(--ws-radius-sm)]" />
                </div>
                <div className="space-y-3.5">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-36 w-full rounded-[var(--ws-radius-md)]" />
                  <Skeleton className="h-4 w-10/12" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="article-page-wrapper">
        <div className="article-detail-shell">
          <section className="article-main-pane">
            <header className="article-main-header">
              <div className="article-main-header-inner">
                <div className="article-header-left">
                  <Button
                    variant="ghost"
                    onClick={handleBack}
                    className="article-back-btn"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>返回文章列表</span>
                  </Button>
                </div>
              </div>
            </header>

            <div className="article-state-center">
              <div className="article-error-card">
                <Alert
                  variant="destructive"
                  className="border border-[color-mix(in_srgb,var(--ws-color-error)_20%,transparent)] bg-error-soft"
                >
                  <TriangleAlert className="h-4 w-4" aria-hidden="true" />
                  <AlertTitle>文章加载失败</AlertTitle>
                  <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-[var(--ws-space-2)]">
                    <span>{error}</span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" onClick={handleRetry}>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        重试
                      </Button>
                      <Button onClick={handleBack}>返回文章列表</Button>
                    </div>
                  </AlertDescription>
                </Alert>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  if (!article) {
    return (
      <div className="article-page-wrapper">
        <div className="article-detail-shell">
          <section className="article-main-pane">
            <header className="article-main-header">
              <div className="article-main-header-inner">
                <div className="article-header-left">
                  <Button
                    variant="ghost"
                    onClick={handleBack}
                    className="article-back-btn"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>返回文章列表</span>
                  </Button>
                </div>
              </div>
            </header>

            <div className="article-state-center">
              <EmptyState
                variant="no-data"
                description="文章不存在或已被删除"
                action={<Button onClick={handleBack}>返回文章列表</Button>}
              />
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="article-page-wrapper">
      <div
        className="article-detail-shell"
        data-focus={focusMode ? "true" : undefined}
      >
        {hasToc && !focusMode ? (
          <aside className="article-toc-sidebar" aria-label="文章目录">
            {renderTocPanel()}
          </aside>
        ) : null}

        <section className="article-main-pane" aria-label="文章正文">
          <header className="article-main-header">
            <div className="article-main-header-inner">
              <div className="article-header-left">
                <Button
                  variant="ghost"
                  onClick={handleBack}
                  className="article-back-btn"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>返回文章列表</span>
                </Button>
              </div>

              <div className="article-header-right">
                {readingStats.wordCount > 0 ? (
                  <div
                    className="article-header-stats"
                    aria-label={`约 ${readingStats.readMinutes} 分钟阅读，共 ${readingStats.wordCount} 字`}
                  >
                    <span className="article-header-metric">
                      约{" "}
                      <span className="article-header-metric-num">
                        {readingStats.readMinutes}
                      </span>{" "}
                      分钟
                    </span>
                    <span className="article-header-dot" aria-hidden="true" />
                    <span className="article-header-metric">
                      <span className="article-header-metric-num">
                        {readingStats.wordCount.toLocaleString("zh-CN")}
                      </span>{" "}
                      字
                    </span>
                  </div>
                ) : null}

                {readingStats.wordCount > 0 && updatedHeaderLabel ? (
                  <span className="article-header-sep" aria-hidden="true" />
                ) : null}

                {updatedHeaderLabel ? (
                  <span className="article-header-updated">
                    更新于{" "}
                    <time dateTime={article.updated_at}>
                      {updatedHeaderLabel}
                    </time>
                  </span>
                ) : null}

                <Button
                  type="button"
                  variant={focusMode ? "default" : "outline"}
                  size="sm"
                  aria-pressed={focusMode}
                  onClick={() => setFocusMode((prev) => !prev)}
                  className="article-focus-btn"
                  title={focusMode ? "退出专注阅读 (Esc)" : "隐藏侧栏专注阅读"}
                >
                  {focusMode ? (
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{focusMode ? "退出专注" : "专注阅读"}</span>
                </Button>
              </div>
            </div>

            <div className="article-read-progress" aria-hidden="true">
              <div
                ref={progressBarRef}
                className="article-read-progress-bar"
                data-visible="false"
              />
            </div>
          </header>

          <div ref={contentScrollRef} className="article-scroll-area">
            <article className="article-content-wrapper">
              <header className="article-detail-hero">
                <h1
                  className="article-detail-title"
                  id={textToId(article.title) || undefined}
                >
                  {article.title}
                </h1>

                {article.summary?.trim() ? (
                  <p className="article-detail-summary">{article.summary}</p>
                ) : null}

                <div className="article-meta-row">
                  {article.category && categoryVisual ? (
                    <>
                      <Link
                        to={`/articles?category=${article.category.id}`}
                        data-tone={categoryVisual.tone}
                        className="article-meta-category-link"
                        title={`查看「${article.category.name}」分类文章`}
                      >
                        <span
                          className={`article-category-dot ${categoryVisual.dotClassName}`}
                          aria-hidden="true"
                        />
                        <span className="article-category-label">
                          {article.category.name}
                        </span>
                      </Link>
                      <span className="article-meta-sep" aria-hidden="true" />
                    </>
                  ) : null}

                  <span className="article-meta-item article-meta-author">
                    <User className="article-meta-icon" aria-hidden="true" />
                    <span>{authorName}</span>
                  </span>

                  {createdDateValid ? (
                    <>
                      <span className="article-meta-dot" aria-hidden="true" />
                      <span className="article-meta-item">
                        <Calendar
                          className="article-meta-icon"
                          aria-hidden="true"
                        />
                        <time
                          className="article-meta-date"
                          dateTime={primaryTimestamp}
                          title={createdDate!.format("YYYY年MM月DD日 HH:mm")}
                        >
                          {createdDate!.format("YYYY-MM-DD")}
                        </time>
                      </span>
                    </>
                  ) : null}

                  {createdDateValid ? (
                    <>
                      <span className="article-meta-dot" aria-hidden="true" />
                      <span className="article-meta-item article-meta-relative">
                        <Clock3
                          className="article-meta-icon"
                          aria-hidden="true"
                        />
                        <span>发布于 {createdDate!.fromNow()}</span>
                      </span>
                    </>
                  ) : null}
                </div>
              </header>

              <div className="article-markdown-body">
                {article.content ? (
                  <ArticleMarkdownContent
                    content={article.content}
                    scopeId={scopeId}
                    scopedCss={scopedCss}
                    tocItems={tableOfContents}
                  />
                ) : (
                  <div className="article-empty-content">
                    <span className="article-empty-icon" aria-hidden="true">
                      <FileText className="h-6 w-6" />
                    </span>
                    <h2 className="article-empty-title">文章内容正在建设中</h2>
                    <p className="article-empty-desc">
                      这篇文章的详细内容正在编写中，敬请期待。
                    </p>
                  </div>
                )}
              </div>

              {(adjacentArticles.prev || adjacentArticles.next) && (
                <nav
                  className="article-adjacent-nav"
                  aria-label="上一篇与下一篇文章"
                >
                  {adjacentArticles.prev ? (
                    <Link
                      to={`/articles/${adjacentArticles.prev.slug}`}
                      className="article-adjacent-card ws-spring-card"
                    >
                      <span className="article-adjacent-kicker">
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        上一篇
                      </span>
                      <span className="article-adjacent-title">
                        {adjacentArticles.prev.title}
                      </span>
                    </Link>
                  ) : (
                    <div aria-hidden="true" />
                  )}
                  {adjacentArticles.next ? (
                    <Link
                      to={`/articles/${adjacentArticles.next.slug}`}
                      className="article-adjacent-card article-adjacent-card--next ws-spring-card"
                    >
                      <span className="article-adjacent-kicker">
                        下一篇
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="article-adjacent-title">
                        {adjacentArticles.next.title}
                      </span>
                    </Link>
                  ) : null}
                </nav>
              )}

              <footer className="article-detail-footer">
                <span className="article-footer-updated">
                  {updatedHeaderLabel ? (
                    <>
                      最后更新：
                      <time dateTime={article.updated_at}>
                        {updatedHeaderLabel}
                      </time>
                    </>
                  ) : null}
                </span>

                <Button
                  variant="ghost"
                  onClick={handleBack}
                  className="article-back-btn"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>返回文章列表</span>
                </Button>
              </footer>
            </article>
          </div>
        </section>
      </div>
    </div>
  );
};

export default ArticleDetailPage;
