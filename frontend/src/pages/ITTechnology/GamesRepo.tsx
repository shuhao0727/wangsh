/**
 * GamesRepo — 游戏资源库页面
 *
 * 路由: /it-technology/games
 * 功能: 浏览游戏资源库、按分类筛选、搜索、排序、查看详情、下载（需登录）
 * 仅展示页：管理操作（上传/编辑/删除）已移至后台
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpDown,
  Gamepad2,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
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
import { useNavigate } from "react-router-dom";
import EmptyState from "@components/Common/EmptyState";
import { GameCard } from "./components/GameCard";
import { GameDetailModal } from "./components/GameDetailModal";
import type { GameResource } from "@services/it/games";
import { useDebounce } from "@hooks/useDebounce";
import {
  useITGameCategoriesQuery,
  useITGamesQuery,
} from "@hooks/queries/useITGamesQuery";
import "./GamesRepo.css";

// 预设分类顺序：与后台 GameUploadModal 保持一致，自定义分类按中文排序追加在后
const PRESET_CATEGORIES = ["益智", "动作", "冒险", "模拟", "策略", "竞速", "工具", "其它"];
const SKELETON_ITEMS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const SKELETON_PILLS = [1, 2, 3, 4, 5] as const;

type GameSortOption =
  | "latest"
  | "downloads"
  | "size_asc"
  | "size_desc"
  | "title_asc";

const SORT_OPTIONS: readonly { value: GameSortOption; label: string }[] = [
  { value: "latest", label: "默认最新" },
  { value: "downloads", label: "最多下载" },
  { value: "size_asc", label: "文件最小" },
  { value: "size_desc", label: "文件最大" },
  { value: "title_asc", label: "名称排序" },
];

type GameCategoryTone =
  | "indigo"
  | "violet"
  | "primary"
  | "info"
  | "warning"
  | "success"
  | "neutral";

const CATEGORY_TONE_MAP: Record<string, GameCategoryTone> = {
  "益智": "indigo",
  "动作": "warning",
  "冒险": "violet",
  "模拟": "info",
  "策略": "primary",
  "竞速": "success",
  "工具": "primary",
  "其它": "neutral",
};

const FALLBACK_TONES: readonly GameCategoryTone[] = [
  "indigo",
  "violet",
  "primary",
  "info",
  "warning",
  "success",
];

const getCategoryTone = (name: string): GameCategoryTone => {
  const preset = CATEGORY_TONE_MAP[name];
  if (preset) return preset;
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_TONES[hash % FALLBACK_TONES.length];
};

const getTimestamp = (iso: string | null | undefined): number => {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const sortGames = (
  items: GameResource[],
  sortBy: GameSortOption,
): GameResource[] => {
  if (sortBy === "latest" || items.length <= 1) {
    return items;
  }
  const sorted = [...items];
  switch (sortBy) {
    case "downloads":
      sorted.sort(
        (a, b) =>
          b.download_count - a.download_count ||
          getTimestamp(b.created_at) - getTimestamp(a.created_at) ||
          a.title.localeCompare(b.title, "zh-CN"),
      );
      break;
    case "size_asc":
      sorted.sort((a, b) => {
        const sizeA = a.file_size > 0 ? a.file_size : Number.MAX_SAFE_INTEGER;
        const sizeB = b.file_size > 0 ? b.file_size : Number.MAX_SAFE_INTEGER;
        return sizeA - sizeB || a.title.localeCompare(b.title, "zh-CN");
      });
      break;
    case "size_desc":
      sorted.sort(
        (a, b) =>
          b.file_size - a.file_size || a.title.localeCompare(b.title, "zh-CN"),
      );
      break;
    case "title_asc":
      sorted.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
      break;
  }
  return sorted;
};

const GamesRepoPage: React.FC = () => {
  const navigate = useNavigate();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  // 300ms 防抖：输入框受控使用 search，API 调用使用 debouncedSearch，避免每次按键都发请求
  const debouncedSearch = useDebounce(search, 300);
  const [category, setCategory] = useState("__all__");
  const [sortBy, setSortBy] = useState<GameSortOption>("latest");
  const [page, setPage] = useState(1);
  const pageSize = 20;

  // 弹窗状态（仅详情）
  const [selectedGame, setSelectedGame] = useState<GameResource | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  // 单页全量无筛选快照下的精确分类计数（多页时不缓存近似值）
  const [unfilteredCounts, setUnfilteredCounts] = useState<{
    total: number;
    byCategory: Record<string, number>;
  } | null>(null);

  const listQuery = useITGamesQuery({
    category: category === "__all__" ? undefined : category,
    search: debouncedSearch || undefined,
    page,
    size: pageSize,
  });
  const categoriesQuery = useITGameCategoriesQuery();
  const games = useMemo(
    () => listQuery.data?.items ?? [],
    [listQuery.data?.items],
  );
  const total = listQuery.data?.total ?? 0;
  const categories = useMemo(
    () => categoriesQuery.data?.categories ?? [],
    [categoriesQuery.data?.categories],
  );
  const loading = listQuery.isLoading || categoriesQuery.isLoading;
  const hasError = listQuery.isError || categoriesQuery.isError;
  const trimmedDebouncedSearch = debouncedSearch.trim();

  useEffect(() => {
    const data = listQuery.data;
    if (category !== "__all__" || trimmedDebouncedSearch || !data) {
      return;
    }
    if (data.items.length === data.total) {
      const byCategory: Record<string, number> = {};
      for (const item of data.items) {
        byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
      }
      const nextKeys = Object.keys(byCategory);
      setUnfilteredCounts((prev) => {
        if (
          prev &&
          prev.total === data.total &&
          Object.keys(prev.byCategory).length === nextKeys.length &&
          nextKeys.every((key) => prev.byCategory[key] === byCategory[key])
        ) {
          return prev;
        }
        return {
          total: data.total,
          byCategory,
        };
      });
    } else {
      setUnfilteredCounts((prev) => (prev === null ? prev : null));
    }
  }, [category, trimmedDebouncedSearch, listQuery.data]);

  const sortedGames = useMemo(
    () => sortGames(games, sortBy),
    [games, sortBy],
  );

  // 分类胶囊：仅展示实际存在的分类（以及当前选中的分类），按预设顺序 + 自定义中文排序
  const quickCategories = useMemo(() => {
    const existingSet = new Set(categories);
    if (category !== "__all__") {
      existingSet.add(category);
    }
    const orderedPresets = PRESET_CATEGORIES.filter((c) => existingSet.has(c));
    const extras = Array.from(existingSet)
      .filter((c) => !PRESET_CATEGORIES.includes(c))
      .sort((a, b) => a.localeCompare(b, "zh-CN"));
    return [...orderedPresets, ...extras];
  }, [categories, category]);

  const handleSelect = (game: GameResource) => {
    setSelectedGame(game);
    setDetailOpen(true);
  };

  const handleCategoryChange = (nextCategory: string) => {
    setCategory(nextCategory);
    setPage(1);
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  };

  const handleSortChange = (nextSort: string) => {
    setSortBy(nextSort as GameSortOption);
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  };

  const handleResetFilters = () => {
    setSearch("");
    setCategory("__all__");
    setSortBy("latest");
    setPage(1);
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  };

  const handleRefresh = () => {
    void listQuery.refetch();
    void categoriesQuery.refetch();
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilter = Boolean(trimmedDebouncedSearch || category !== "__all__");
  const hasActiveControls = Boolean(
    search.trim() || category !== "__all__" || sortBy !== "latest",
  );
  const showCategorySkeleton = categoriesQuery.isLoading && !hasError;
  const showCategoryStrip =
    !hasError &&
    (showCategorySkeleton ||
      quickCategories.length > 0 ||
      Boolean(search.trim() || category !== "__all__"));

  const getPillCount = (catKey: string): number | null => {
    if (loading || hasError) return null;
    if (!trimmedDebouncedSearch && unfilteredCounts) {
      if (catKey === "__all__") {
        return category === "__all__" ? total : unfilteredCounts.total;
      }
      if (category === catKey) {
        return total;
      }
      const cached = unfilteredCounts.byCategory[catKey];
      return typeof cached === "number" ? cached : null;
    }
    if (category === catKey && listQuery.data) {
      return total;
    }
    return null;
  };

  const noResultsDescription = useMemo(() => {
    if (category !== "__all__" && trimmedDebouncedSearch) {
      return `「${category}」分类下未找到包含“${trimmedDebouncedSearch}”的游戏资源`;
    }
    if (trimmedDebouncedSearch) {
      return `未找到包含“${trimmedDebouncedSearch}”的游戏资源，可更换关键词或清空筛选`;
    }
    if (category !== "__all__") {
      return `「${category}」分类下暂无游戏资源`;
    }
    return "未找到匹配的游戏资源";
  }, [category, trimmedDebouncedSearch]);

  const allPillCount = getPillCount("__all__");

  return (
    <div className="it-games-page ws-embedded-controls">
      <section className="it-games-shell" aria-label="游戏资源库工作区">
        {/* 56 单位发丝底线页头 + 32 单位统一基线工具栏 */}
        <header className="it-games-header">
          <div className="it-games-header-left">
            <Button
              variant="ghost"
              className="it-games-back-btn"
              onClick={() => void navigate("/it-technology")}
              aria-label="返回信息技术"
            >
              <ArrowLeft aria-hidden="true" />
              <span className="hidden sm:inline">信息技术</span>
            </Button>
            <span className="it-games-header-sep" aria-hidden="true" />
            <div className="it-games-brand">
              <span className="it-games-brand-mark" aria-hidden="true">
                <Gamepad2 className="it-games-brand-icon" />
              </span>
              <h1 className="it-games-title">游戏资源库</h1>
              {!loading && !hasError ? (
                <span className="it-games-count" aria-live="polite">
                  {total} 项
                </span>
              ) : null}
            </div>
          </div>

          <div className="it-games-header-actions">
            <div className="it-games-search-wrap">
              <Search className="it-games-search-icon" aria-hidden="true" />
              <Input
                className="it-games-search-input"
                value={search}
                placeholder="搜索游戏名称或简介..."
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && search) {
                    setSearch("");
                    setPage(1);
                  }
                }}
                aria-label="搜索游戏名称"
              />
              {search ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="清除搜索"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  className="it-games-search-clear"
                >
                  <X aria-hidden="true" />
                </Button>
              ) : null}
            </div>

            <div className="it-games-toolbar-controls">
              <Select value={sortBy} onValueChange={handleSortChange}>
                <SelectTrigger
                  className="it-games-sort-trigger"
                  aria-label="排序方式"
                >
                  <ArrowUpDown
                    className="it-games-sort-icon"
                    aria-hidden="true"
                  />
                  <SelectValue placeholder="默认最新" />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="icon"
                className="it-games-refresh-btn"
                disabled={listQuery.isFetching}
                onClick={handleRefresh}
                aria-label="刷新游戏资源"
                title="刷新"
              >
                <RefreshCw
                  className={listQuery.isFetching ? "animate-spin" : undefined}
                  aria-hidden="true"
                />
              </Button>
            </div>
          </div>
        </header>

        {/* 发丝分隔分类筛选胶囊栏（唯一分类筛选入口 + 精确数量提示） */}
        {showCategoryStrip ? (
          <div className="it-games-category-bar">
            {showCategorySkeleton ? (
              <div
                className="it-games-category-pills"
                aria-hidden="true"
              >
                {SKELETON_PILLS.map((i) => (
                  <Skeleton key={i} className="h-7 w-16 shrink-0 rounded-full" />
                ))}
              </div>
            ) : (
              <div
                className="it-games-category-pills"
                role="group"
                aria-label="按分类筛选游戏"
              >
                <button
                  type="button"
                  aria-pressed={category === "__all__"}
                  className={
                    category === "__all__"
                      ? "it-game-cat-pill it-game-cat-pill--all it-game-cat-pill--active"
                      : "it-game-cat-pill it-game-cat-pill--all"
                  }
                  onClick={() => handleCategoryChange("__all__")}
                >
                  <span>全部</span>
                  {allPillCount !== null ? (
                    <span className="it-game-cat-pill-count">{allPillCount}</span>
                  ) : null}
                </button>
                {quickCategories.map((c) => {
                  const active = category === c;
                  const tone = getCategoryTone(c);
                  const pillCount = getPillCount(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={active}
                      data-tone={tone}
                      className={
                        active
                          ? "it-game-cat-pill it-game-tone it-game-cat-pill--active"
                          : "it-game-cat-pill it-game-tone"
                      }
                      onClick={() => handleCategoryChange(c)}
                    >
                      <span className="it-game-cat-dot" aria-hidden="true" />
                      <span>{c}</span>
                      {pillCount !== null ? (
                        <span className="it-game-cat-pill-count">
                          {pillCount}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {!showCategorySkeleton && hasActiveControls ? (
              <button
                type="button"
                className="it-games-reset-link"
                onClick={handleResetFilters}
              >
                <RotateCcw className="it-games-reset-icon" aria-hidden="true" />
                <span>重置筛选</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* 主体可滚动内容区 */}
        <div ref={bodyRef} className="it-games-body">
          {loading ? (
            <div
              className="it-games-grid"
              role="status"
              aria-label="正在加载游戏资源"
            >
              {SKELETON_ITEMS.map((i) => (
                <div key={i} className="it-game-card-skeleton">
                  <div className="it-game-card-skeleton-head">
                    <Skeleton className="h-9 w-9 shrink-0 rounded-sm" />
                    <Skeleton className="h-4 flex-1" />
                    <Skeleton className="h-5 w-14 shrink-0 rounded-full" />
                  </div>
                  <div className="it-game-card-skeleton-desc">
                    <Skeleton className="h-3.5 w-full" />
                    <Skeleton className="h-3.5 w-4/5" />
                  </div>
                  <div className="it-game-card-skeleton-foot">
                    <div className="it-game-card-skeleton-meta">
                      <Skeleton className="h-3.5 w-16" />
                      <Skeleton className="h-3.5 w-12" />
                    </div>
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                </div>
              ))}
            </div>
          ) : hasError ? (
            <div className="it-games-state-stage">
              <EmptyState
                variant="error"
                description="游戏资源加载失败"
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRefresh}
                  >
                    <RefreshCw aria-hidden="true" />
                    重试
                  </Button>
                }
              />
            </div>
          ) : sortedGames.length === 0 ? (
            <div className="it-games-state-stage">
              <EmptyState
                variant={hasFilter ? "no-results" : "no-data"}
                title={hasFilter ? "未找到匹配的游戏" : "暂无游戏资源"}
                description={
                  hasFilter
                    ? noResultsDescription
                    : "管理员在后台上传教学游戏资源后，将在此处展示并提供下载。"
                }
                action={
                  hasFilter ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleResetFilters}
                    >
                      <RotateCcw aria-hidden="true" />
                      清空筛选
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="it-games-grid">
              {sortedGames.map((g) => (
                <GameCard key={g.id} game={g} onSelect={handleSelect} />
              ))}
            </div>
          )}
        </div>

        {/* 壳层底部吸底发丝分页条 */}
        {!loading && !hasError && sortedGames.length > 0 && totalPages > 1 ? (
          <footer className="it-games-pagination" aria-label="游戏列表分页">
            <span className="it-games-pagination-summary">
              共 <strong>{total}</strong> 个游戏
            </span>
            <div className="it-games-pagination-controls">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => handlePageChange(page - 1)}
              >
                上一页
              </Button>
              <span className="it-games-pagination-page">
                {page} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => handlePageChange(page + 1)}
              >
                下一页
              </Button>
            </div>
          </footer>
        ) : null}
      </section>

      {/* 游戏详情弹窗 */}
      <GameDetailModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        game={selectedGame}
      />
    </div>
  );
};

export default GamesRepoPage;
