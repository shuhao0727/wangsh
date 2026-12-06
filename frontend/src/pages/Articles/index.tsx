import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { articleApi, categoryApi } from "@services";
import { logger } from "@services/logger";
import { subscribeArticleUpdated } from "@utils/articleUpdatedEvent";
import { useDebounce } from "@hooks/useDebounce";
import type {
  ArticleWithRelations,
  CategoryWithUsage,
} from "@services";
import EmptyState from "@components/Common/EmptyState";
import articlesEmptyUrl from "@/assets/articles/articles-empty.svg";
import ArticleItem, {
  getCategoryVisual,
  useCategoryToneVersion,
} from "./components/ArticleItem";
import "./Articles.css";

const DEFAULT_PAGE_SIZE = 12;
const PAGE_SIZE_OPTIONS = [12, 24, 48] as const;
const ARTICLE_SKELETON_ROWS = [
  { titleWidth: "w-56 max-w-[58%]", summaryWidth: "w-3/4" },
  { titleWidth: "w-72 max-w-[66%]", summaryWidth: "w-5/6" },
  { titleWidth: "w-48 max-w-[52%]", summaryWidth: "w-2/3" },
  { titleWidth: "w-64 max-w-[62%]", summaryWidth: "w-4/5" },
  { titleWidth: "w-52 max-w-[54%]", summaryWidth: "w-3/5" },
  { titleWidth: "w-60 max-w-[60%]", summaryWidth: "w-3/4" },
  { titleWidth: "w-56 max-w-[56%]", summaryWidth: "w-2/3" },
  { titleWidth: "w-64 max-w-[64%]", summaryWidth: "w-4/5" },
] as const;

const parsePageParam = (raw: string | null): number => {
  const parsed = raw ? parseInt(raw, 10) : 1;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

const parseCategoryParam = (raw: string | null): number | null => {
  if (!raw) return null;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const parsePageSizeParam = (raw: string | null): number => {
  const parsed = raw ? parseInt(raw, 10) : DEFAULT_PAGE_SIZE;
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(parsed)
    ? parsed
    : DEFAULT_PAGE_SIZE;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isValidationError = (obj: unknown): boolean => {
  if (!isRecord(obj)) return false;

  const validationErrorKeys = ["type", "loc", "msg", "input", "ctx"];
  const hasValidationErrorKeys = validationErrorKeys.some((key) => key in obj);

  const detail = obj.detail;
  const hasDetailMsg =
    Array.isArray(detail) &&
    detail.length > 0 &&
    isRecord(detail[0]) &&
    Boolean(detail[0].msg);

  const looksLikeValidationError =
    hasValidationErrorKeys ||
    hasDetailMsg ||
    typeof obj.error === "string" ||
    (typeof obj.message === "string" && Boolean(obj.status_code));

  const normalDataKeys = [
    "id",
    "name",
    "title",
    "slug",
    "content",
    "description",
    "created_at",
    "updated_at",
  ];
  const hasNormalDataKeys = normalDataKeys.some((key) => key in obj);

  if (looksLikeValidationError && !hasNormalDataKeys) {
    return true;
  }

  return looksLikeValidationError;
};

const cleanAndValidateDataArray = <T,>(
  data: unknown,
  expectedKeys: string[] = [],
): T[] => {
  if (!data) return [];

  if (isValidationError(data)) {
    logger.warn("检测到验证错误对象，返回空数组:", data);
    return [];
  }

  let array: unknown[] = [];
  if (Array.isArray(data)) {
    array = data;
  } else if (isRecord(data)) {
    if (Array.isArray(data.categories)) array = data.categories;
    else if (Array.isArray(data.articles)) array = data.articles;
    else if (Array.isArray(data.items)) array = data.items;
    else if (Array.isArray(data.data)) array = data.data;
    else if (Array.isArray(data.list)) array = data.list;
  }

  const cleanedArray = array.filter((item) => {
    if (!isRecord(item)) return false;
    if (isValidationError(item)) return false;

    if (expectedKeys.length > 0) {
      return expectedKeys.some((key) => key in item);
    }

    return true;
  });

  return cleanedArray as T[];
};

const ArticlesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQueryKeyword = searchParams.get("q") || "";

  const [articles, setArticles] = useState<ArticleWithRelations[]>([]);
  const [categories, setCategories] = useState<CategoryWithUsage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState(false);
  const [total, setTotal] = useState(0);
  const [allArticlesTotal, setAllArticlesTotal] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(() =>
    parsePageParam(searchParams.get("page")),
  );
  const [pageSize, setPageSize] = useState(() =>
    parsePageSizeParam(searchParams.get("size")),
  );
  const [selectedCategory, setSelectedCategory] = useState<number | null>(() =>
    parseCategoryParam(searchParams.get("category")),
  );
  const [searchKeyword, setSearchKeyword] = useState<string>(initialQueryKeyword);
  const [appliedKeyword, setAppliedKeyword] = useState<string>(() =>
    initialQueryKeyword.trim(),
  );
  const debouncedKeyword = useDebounce(searchKeyword, 450);
  const [refreshKey, setRefreshKey] = useState(0);
  useCategoryToneVersion();

  const refreshTimerRef = useRef<number | null>(null);
  const lastRefreshAtRef = useRef(0);
  const categoriesLoadedRef = useRef(false);
  const lastLoadedQueryKeyRef = useRef<string | null>(null);
  const prevUrlKeywordRef = useRef(initialQueryKeyword);
  const searchParamsRef = useRef(searchParams);
  searchParamsRef.current = searchParams;
  const listScrollRef = useRef<HTMLDivElement | null>(null);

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

  const updateUrlParams = useCallback(
    (
      updates: {
        page?: number;
        size?: number;
        category?: number | null;
        q?: string | null;
      },
      options?: { replace?: boolean },
    ) => {
      const currentParams = searchParamsRef.current;
      const newParams = new URLSearchParams(currentParams);

      if (updates.page !== undefined) {
        if (updates.page <= 1) {
          newParams.delete("page");
        } else {
          newParams.set("page", updates.page.toString());
        }
      }

      if (updates.size !== undefined) {
        if (updates.size === DEFAULT_PAGE_SIZE) {
          newParams.delete("size");
        } else {
          newParams.set("size", updates.size.toString());
        }
      }

      if (updates.category !== undefined) {
        if (updates.category === null) {
          newParams.delete("category");
        } else {
          newParams.set("category", updates.category.toString());
        }
      }

      if (updates.q !== undefined) {
        const trimmed = (updates.q ?? "").trim();
        prevUrlKeywordRef.current = trimmed;
        if (!trimmed) {
          newParams.delete("q");
        } else {
          newParams.set("q", trimmed);
        }
      }

      if (newParams.toString() === currentParams.toString()) return;
      setSearchParams(newParams, options);
    },
    [setSearchParams],
  );

  // 同步浏览器前进/后退或外部 URL 参数变更
  useEffect(() => {
    const urlPage = parsePageParam(searchParams.get("page"));
    const urlCategory = parseCategoryParam(searchParams.get("category"));
    const urlSize = parsePageSizeParam(searchParams.get("size"));
    const urlKeyword = searchParams.get("q") || "";

    setCurrentPage((prev) => (prev === urlPage ? prev : urlPage));
    setSelectedCategory((prev) => (prev === urlCategory ? prev : urlCategory));
    setPageSize((prev) => (prev === urlSize ? prev : urlSize));

    if (urlKeyword !== prevUrlKeywordRef.current) {
      prevUrlKeywordRef.current = urlKeyword;
      setSearchKeyword(urlKeyword);
      setAppliedKeyword(urlKeyword.trim());
    }
  }, [searchParams]);

  // 防抖搜索生效并同步 URL
  useEffect(() => {
    if (debouncedKeyword !== searchKeyword) return;
    const trimmed = debouncedKeyword.trim();
    if (trimmed === appliedKeyword) return;

    setAppliedKeyword(trimmed);
    setCurrentPage(1);
    updateUrlParams({ q: trimmed || null, page: 1 }, { replace: true });
  }, [debouncedKeyword, searchKeyword, appliedKeyword, updateUrlParams]);

  useEffect(() => {
    let isMounted = true;

    const fetchCategories = async () => {
      try {
        if (!categoriesLoadedRef.current) {
          setCategoriesLoading(true);
        }
        setCategoriesError(false);

        const response = await categoryApi.listPublicCategories({
          page: 1,
          size: 50,
          include_usage_count: true,
        });

        if (!isMounted) return;

        const categoriesData = cleanAndValidateDataArray<CategoryWithUsage>(
          response.data,
          ["id", "name"],
        );

        const mappedCategories = categoriesData.map((category) => ({
          id: category.id || 0,
          name: category.name || "未知分类",
          slug: category.slug || "",
          description: category.description || null,
          created_at: category.created_at || new Date().toISOString(),
          updated_at: category.updated_at || new Date().toISOString(),
          article_count: category.article_count || 0,
        }));

        if (isMounted) {
          categoriesLoadedRef.current = true;
          setCategories(mappedCategories);
        }
      } catch (error) {
        logger.error("获取分类失败:", error);
        if (isMounted && !categoriesLoadedRef.current) {
          setCategories([]);
          setCategoriesError(true);
        }
      } finally {
        if (isMounted) {
          setCategoriesLoading(false);
        }
      }
    };

    void fetchCategories();

    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    let isMounted = true;
    let abortController: AbortController | null = null;
    const queryKey = `${currentPage}|${pageSize}|${selectedCategory ?? ""}|${appliedKeyword}`;
    const isSilentRefresh = lastLoadedQueryKeyRef.current === queryKey;

    const fetchArticles = async () => {
      let redirected = false;
      try {
        if (isMounted) {
          if (isSilentRefresh) {
            setRefreshing(true);
          } else {
            setLoading(true);
            setLoadError(null);
            if (listScrollRef.current) {
              listScrollRef.current.scrollTop = 0;
            }
          }
        }

        abortController = new AbortController();

        const response = await articleApi.listPublicArticles(
          {
            page: currentPage,
            size: pageSize,
            category_id: selectedCategory || undefined,
            q: appliedKeyword || undefined,
          },
          abortController.signal,
        );

        if (!isMounted) return;

        const articlesData = cleanAndValidateDataArray<ArticleWithRelations>(
          response.data,
          ["id", "title", "slug"],
        );

        let totalCount = 0;
        if (response.data && typeof response.data === "object") {
          if (
            "total" in response.data &&
            typeof response.data.total === "number"
          ) {
            totalCount = response.data.total;
          } else if (
            "data" in response.data &&
            response.data.data &&
            typeof response.data.data === "object"
          ) {
            const data = response.data.data;
            if (
              data &&
              typeof data === "object" &&
              "total" in data &&
              typeof data.total === "number"
            ) {
              totalCount = data.total;
            }
          }
        }

        if (totalCount === 0) {
          totalCount = articlesData.length;
        }

        // 若 URL 携带的页码超出实际总页数，自动回落至末页
        const computedTotalPages = Math.max(1, Math.ceil(totalCount / pageSize));
        if (totalCount > 0 && articlesData.length === 0 && currentPage > computedTotalPages) {
          redirected = true;
          setCurrentPage(computedTotalPages);
          updateUrlParams({ page: computedTotalPages }, { replace: true });
          return;
        }

        if (isMounted) {
          lastLoadedQueryKeyRef.current = queryKey;
          setLoadError(null);
          setArticles(articlesData);
          setTotal(totalCount);
          if (!selectedCategory && !appliedKeyword) {
            setAllArticlesTotal(totalCount);
          }
        }
      } catch (error: unknown) {
        const errorName =
          isRecord(error) && typeof error.name === "string" ? error.name : "";
        if (errorName === "AbortError" || errorName === "CanceledError") {
          return;
        }
        logger.error("获取文章列表失败:", error);
        if (isMounted && !isSilentRefresh) {
          setArticles([]);
          setTotal(0);
          setLoadError("无法获取文章列表，请检查网络连接后重试");
        }
      } finally {
        if (isMounted && !redirected) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };

    void fetchArticles();

    return () => {
      isMounted = false;
      if (abortController) {
        abortController.abort();
      }
    };
  }, [currentPage, pageSize, selectedCategory, refreshKey, appliedKeyword, updateUrlParams]);

  useEffect(() => {
    const unsub = subscribeArticleUpdated(() => {
      requestRefresh();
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
  }, [requestRefresh]);

  const handlePageChange = useCallback(
    (page: number, nextPageSize?: number) => {
      const resolvedSize = nextPageSize ?? pageSize;
      setCurrentPage(page);
      if (resolvedSize !== pageSize) {
        setPageSize(resolvedSize);
      }
      updateUrlParams({ page, size: resolvedSize });
    },
    [pageSize, updateUrlParams],
  );

  const handlePageButtonClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>, page: number) => {
      event.preventDefault();
      event.stopPropagation();
      handlePageChange(page);
    },
    [handlePageChange],
  );

  const handleCategorySelect = useCallback(
    (categoryId: number | null) => {
      setSelectedCategory(categoryId);
      setCurrentPage(1);
      updateUrlParams({ category: categoryId, page: 1 });
    },
    [updateUrlParams],
  );

  const handleSearchInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearchKeyword(e.target.value);
    },
    [],
  );

  const handleImmediateSearch = useCallback(() => {
    const trimmed = searchKeyword.trim();
    setAppliedKeyword(trimmed);
    setCurrentPage(1);
    updateUrlParams({ q: trimmed || null, page: 1 });
  }, [searchKeyword, updateUrlParams]);

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleImmediateSearch();
      } else if (e.key === "Escape" && searchKeyword) {
        e.preventDefault();
        setSearchKeyword("");
        setAppliedKeyword("");
        setCurrentPage(1);
        updateUrlParams({ q: null, page: 1 }, { replace: true });
      }
    },
    [handleImmediateSearch, searchKeyword, updateUrlParams],
  );

  const handleClearSearch = useCallback(() => {
    setSearchKeyword("");
    setAppliedKeyword("");
    setCurrentPage(1);
    updateUrlParams({ q: null, page: 1 }, { replace: true });
  }, [updateUrlParams]);

  const handleResetFilters = useCallback(() => {
    setSearchKeyword("");
    setAppliedKeyword("");
    setSelectedCategory(null);
    setCurrentPage(1);
    updateUrlParams({ category: null, q: null, page: 1 });
  }, [updateUrlParams]);

  const handleRetry = useCallback(() => {
    setLoadError(null);
    setCategoriesError(false);
    lastLoadedQueryKeyRef.current = null;
    if (refreshTimerRef.current) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
    lastRefreshAtRef.current = Date.now();
    setRefreshKey((k) => k + 1);
  }, []);

  const safeArticles = useMemo(() => {
    return articles.filter((article) => {
      if (!article || typeof article !== "object") return false;
      if (isValidationError(article)) return false;
      return Boolean(article.id && article.title && article.slug);
    });
  }, [articles]);

  const activeCategory = useMemo(
    () => categories.find((item) => item.id === selectedCategory) ?? null,
    [categories, selectedCategory],
  );
  const activeCategoryVisual = activeCategory
    ? getCategoryVisual(activeCategory)
    : null;

  const categoriesArticleSum = useMemo(
    () => categories.reduce((sum, item) => sum + (item.article_count || 0), 0),
    [categories],
  );
  const resolvedAllCount =
    allArticlesTotal ?? (categories.length > 0 ? categoriesArticleSum : null);

  const displayedArticles = safeArticles;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasAppliedFilter = Boolean(selectedCategory !== null || appliedKeyword);
  const showPagination = !loadError && total > 0 && displayedArticles.length > 0;

  return (
    <div className="articles-page">
      <div className="articles-shell">
        <aside className="articles-sidebar" aria-label="文章分类">
          <div className="articles-sidebar-header">
            <div className="articles-sidebar-brand">
              <span className="articles-sidebar-mark" aria-hidden="true">
                <FileText className="h-3.5 w-3.5" />
              </span>
              <h2 className="articles-sidebar-title">文章分类</h2>
            </div>
            {!categoriesLoading && categories.length > 0 ? (
              <span
                className="articles-sidebar-total"
                aria-label={`共 ${categories.length} 个分类`}
              >
                {categories.length} 类
              </span>
            ) : null}
          </div>

          <nav className="articles-sidebar-nav" aria-label="分类导航">
            <button
              type="button"
              data-tone="primary"
              className={`articles-category-item ${!selectedCategory ? "articles-category-item--active" : ""}`}
              aria-current={!selectedCategory ? "page" : undefined}
              onClick={() => handleCategorySelect(null)}
            >
              <span className="articles-category-label">
                <span className="articles-category-glyph" aria-hidden="true">
                  <Layers className="h-3.5 w-3.5" />
                </span>
                <span className="articles-category-name">全部文章</span>
              </span>
              {resolvedAllCount !== null ? (
                <span className="articles-category-count">{resolvedAllCount}</span>
              ) : null}
            </button>

            <div className="articles-category-divider" aria-hidden="true" />

            {categoriesLoading ? (
              <div className="flex flex-row gap-2 md:flex-col">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-24 shrink-0 rounded-sm md:w-full" />
                ))}
              </div>
            ) : categoriesError ? (
              <div className="articles-sidebar-status" role="alert">
                <span>分类加载失败</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-[var(--ws-control-height-sm)] px-2 text-[length:var(--ws-text-xs)] text-[var(--ws-color-primary)]"
                  onClick={handleRetry}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  重试
                </Button>
              </div>
            ) : categories.length > 0 ? (
              categories.map((category) => {
                const active = selectedCategory === category.id;
                const visual = getCategoryVisual(category);
                return (
                  <button
                    type="button"
                    key={category.id}
                    data-tone={visual.tone}
                    title={category.description || category.name}
                    className={`articles-category-item ${active ? "articles-category-item--active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={() => handleCategorySelect(category.id)}
                  >
                    <span className="articles-category-label">
                      <span className="articles-category-glyph" aria-hidden="true">
                        <span
                          className={`articles-category-dot ${visual.dotClassName}`}
                        />
                      </span>
                      <span className="articles-category-name">{category.name}</span>
                    </span>
                    <span className="articles-category-count">
                      {category.article_count || 0}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="articles-sidebar-status">暂无分类</div>
            )}
          </nav>
        </aside>

        <section className="articles-main" aria-label="文章目录">
          <header className="articles-main-header">
            <div className="articles-main-heading">
              {activeCategoryVisual ? (
                <span
                  data-tone={activeCategoryVisual.tone}
                  className={`articles-main-heading-dot ${activeCategoryVisual.dotClassName}`}
                  aria-hidden="true"
                />
              ) : null}
              <h1 className="articles-main-title">
                {activeCategory
                  ? activeCategory.name
                  : selectedCategory !== null
                    ? "分类文章"
                    : "全部文章"}
              </h1>
              {loading && displayedArticles.length === 0 ? (
                <Skeleton className="h-5 w-12 shrink-0 rounded-full" />
              ) : !loadError ? (
                <span
                  className="articles-main-count"
                  data-tone={activeCategoryVisual?.tone}
                  aria-live="polite"
                >
                  {total} 篇
                </span>
              ) : null}
              {selectedCategory !== null ? (
                <span
                  className="articles-filter-pill articles-filter-pill--category"
                  data-tone={activeCategoryVisual?.tone}
                  title={`当前已按分类“${activeCategory?.name || "分类文章"}”筛选`}
                >
                  <span className="articles-filter-pill-text">分类筛选</span>
                  <button
                    type="button"
                    className="articles-filter-pill-clear"
                    aria-label="清除分类筛选"
                    title="返回全部文章"
                    onClick={() => handleCategorySelect(null)}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ) : null}
              {appliedKeyword ? (
                <span
                  className="articles-filter-pill articles-filter-pill--keyword"
                  title={`当前搜索关键词：${appliedKeyword}`}
                >
                  <span className="articles-filter-pill-text">
                    关键词“{appliedKeyword}”
                  </span>
                  <button
                    type="button"
                    className="articles-filter-pill-clear"
                    aria-label={`清除关键词“${appliedKeyword}”`}
                    title="清除关键词"
                    onClick={handleClearSearch}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ) : null}
            </div>

            <div className="articles-main-tools">
              <div className="articles-search-box">
                <Search className="articles-search-icon" aria-hidden="true" />
                <Input
                  className={
                    searchKeyword
                      ? "articles-search-input articles-search-input--has-value"
                      : "articles-search-input"
                  }
                  aria-label="搜索文章"
                  placeholder="搜索标题或内容..."
                  value={searchKeyword}
                  onChange={handleSearchInputChange}
                  onKeyDown={handleSearchKeyDown}
                />
                {searchKeyword ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    title="清空搜索"
                    onClick={handleClearSearch}
                    className="articles-search-clear"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <Button
                variant="outline"
                className="articles-refresh-btn"
                aria-label="刷新文章列表"
                title="刷新文章列表"
                aria-busy={loading || refreshing ? true : undefined}
                onClick={requestRefresh}
                disabled={loading || refreshing}
              >
                <RotateCcw
                  className={`articles-refresh-icon ${loading || refreshing ? "articles-refresh-icon--spinning" : ""}`}
                  aria-hidden="true"
                />
                刷新
              </Button>
            </div>
          </header>

          <div ref={listScrollRef} className="articles-list-scroll">
            {loading ? (
              <div
                className="articles-skeleton-list animate-in fade-in-0 duration-200"
                aria-label="正在加载文章列表"
              >
                {ARTICLE_SKELETON_ROWS.map((row, i) => (
                  <div key={i} className="articles-skeleton-row">
                    <Skeleton className="articles-skeleton-icon" />
                    <div className="articles-skeleton-body">
                      <div className="articles-skeleton-head">
                        <Skeleton className={`articles-skeleton-title ${row.titleWidth}`} />
                        <Skeleton className="articles-skeleton-badge" />
                      </div>
                      <div className="articles-skeleton-foot">
                        <Skeleton className={`articles-skeleton-summary ${row.summaryWidth}`} />
                        <div className="articles-skeleton-aside">
                          <Skeleton className="h-3.5 w-20 rounded-sm" />
                          <Skeleton className="h-3.5 w-12 rounded-sm" />
                          <Skeleton className="h-3.5 w-10 rounded-sm" />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div className="articles-state-panel animate-in fade-in-0 duration-200">
                <EmptyState
                  variant="error"
                  title="文章列表加载失败"
                  description={loadError}
                  action={
                    <Button
                      variant="outline"
                      className="h-[var(--ws-control-height)] text-[length:var(--ws-text-sm)]"
                      onClick={handleRetry}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      重新加载
                    </Button>
                  }
                />
              </div>
            ) : displayedArticles.length === 0 ? (
              <div className="articles-state-panel animate-in fade-in-0 duration-200">
                <div
                  className="articles-empty-state"
                  role="status"
                  aria-live="polite"
                >
                  <img
                    src={articlesEmptyUrl}
                    alt=""
                    aria-hidden="true"
                    className="articles-empty-illustration"
                  />
                  <h2 className="articles-empty-title">
                    {appliedKeyword
                      ? "未找到匹配的文章"
                      : selectedCategory
                        ? "该分类下暂无文章"
                        : "暂无公开文章"}
                  </h2>
                  <p className="articles-empty-desc">
                    {appliedKeyword
                      ? `未找到与“${appliedKeyword}”相关的文章，可尝试更换关键词或清除筛选`
                      : selectedCategory
                        ? `“${activeCategory?.name || "当前分类"}”下暂时还没有已发布的文章`
                        : "当前还没有已发布的文章，发布后将展示在这里"}
                  </p>
                  {hasAppliedFilter ? (
                    <Button
                      variant="outline"
                      className="articles-empty-action"
                      onClick={handleResetFilters}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      清除筛选
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="articles-list">
                {displayedArticles.map((article) => (
                  <ArticleItem key={article.id} article={article} />
                ))}
              </div>
            )}
          </div>

          {showPagination ? (
            <footer className="articles-pagination-bar">
              <span className="articles-pagination-summary">
                共 <strong>{total}</strong> 篇文章
              </span>

              <div className="articles-pagination-controls">
                <Select
                  value={String(pageSize)}
                  disabled={loading}
                  onValueChange={(value) => handlePageChange(1, Number(value))}
                >
                  <SelectTrigger
                    aria-label="每页条数"
                    className="articles-page-size-trigger"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <SelectItem
                        key={size}
                        value={String(size)}
                        className="font-mono text-[length:var(--ws-text-xs)] tabular-nums"
                      >
                        {size} / 页
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <span className="articles-pagination-sep" aria-hidden="true" />

                <div className="articles-pagination-nav">
                  <Button
                    variant="outline"
                    size="sm"
                    className="articles-page-btn"
                    aria-label="上一页"
                    title="上一页"
                    onClick={(event) =>
                      handlePageButtonClick(event, Math.max(1, currentPage - 1))
                    }
                    disabled={loading || currentPage <= 1}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    上一页
                  </Button>
                  <span className="articles-page-indicator" aria-live="polite">
                    <strong className="articles-page-current">{currentPage}</strong>
                    <span className="articles-page-slash" aria-hidden="true">
                      /
                    </span>
                    <span className="articles-page-total">{totalPages}</span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="articles-page-btn"
                    aria-label="下一页"
                    title="下一页"
                    onClick={(event) =>
                      handlePageButtonClick(event, Math.min(totalPages, currentPage + 1))
                    }
                    disabled={loading || currentPage >= totalPages}
                  >
                    下一页
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </footer>
          ) : null}
        </section>
      </div>
    </div>
  );
};

export default ArticlesPage;
