/**
 * Interactive lesson and game launcher.
 */
import React, { useState } from "react";
import { ArrowLeft, ArrowUpRight, ClipboardList, Lock, Search, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface GameItem {
  id: string;
  title: string;
  desc: string;
  category: string;
  meta: string;
  icon: React.ReactNode;
  iconColor: string;
  iconBg: string;
  href: string;
}

const GAMES: GameItem[] = [
  {
    id: "knn",
    title: "KNN 运动习惯采集",
    desc: "填写运动习惯与运动意向，为课堂 KNN 实验准备数据",
    category: "数据采集",
    meta: "KNN 分类实验",
    icon: <ClipboardList className="h-5 w-5" />,
    iconColor: "var(--ws-color-primary)",
    iconBg: "var(--ws-color-primary-soft)",
    href: "/games/knn",
  },
  {
    id: "ai-partner",
    title: "召唤一名AI同学",
    desc: "通过三维选型课堂，体验 AI 同学的选择与协作",
    category: "AI 协作",
    meta: "三维选型课堂",
    icon: <Sparkles className="h-5 w-5" />,
    iconColor: "var(--ws-color-indigo)",
    iconBg: "var(--ws-color-indigo-soft)",
    href: "/games/ai-partner/index.html",
  },
  {
    id: "lock-cracker",
    title: "密码锁破解",
    desc: "理解枚举法，系统地尝试所有可能的密码组合",
    category: "算法探究",
    meta: "枚举法实践",
    icon: <Lock className="h-5 w-5" />,
    iconColor: "var(--ws-color-warning)",
    iconBg: "var(--ws-color-warning-soft)",
    href: "/games/lock-cracker",
  },
];

const GamesPage: React.FC = () => {
  const [search, setSearch] = useState("");
  const needle = search.trim().toLocaleLowerCase();
  const games = GAMES.filter((game) =>
    `${game.title} ${game.desc} ${game.category} ${game.meta}`.toLocaleLowerCase().includes(needle),
  );

  return (
    <div className="flex h-dvh flex-col overflow-x-hidden overflow-y-auto bg-bg text-text-base">
      <header className="sticky top-0 z-sticky shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:h-16 sm:flex-nowrap sm:px-6 sm:py-0">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="default"
              asChild
              className="h-[var(--ws-control-height)] shrink-0 gap-1.5 px-2.5 text-sm text-text-secondary hover:text-text-base"
            >
              <a href="/">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>返回首页</span>
              </a>
            </Button>
            <span
              className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]"
              aria-hidden="true"
            />
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="m-0 truncate text-base font-semibold text-text-base">互动课程</h1>
              <span
                aria-live="polite"
                className="shrink-0 rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs font-medium text-text-secondary tabular-nums"
              >
                {needle ? `${games.length} / ${GAMES.length}` : GAMES.length} 项
              </span>
            </div>
          </div>

          <div className="relative w-full min-w-0 sm:w-72">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
            />
            <Input
              aria-label="搜索互动课程"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索课程名称或内容"
              className="h-[var(--ws-control-height)] pl-8 pr-8 text-sm [&::-webkit-search-cancel-button]:appearance-none"
            />
            {search && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="清除搜索"
                onClick={() => setSearch("")}
                className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 text-text-tertiary hover:text-text-base"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-5 sm:px-6 sm:py-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
          <p className="m-0 text-sm text-text-secondary">
            课堂算法实验与交互式探究练习，选择课程即可进入体验
          </p>
          <span className="text-xs text-text-tertiary">公开课 · 新标签页打开</span>
        </div>

        {games.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {games.map((game) => (
              <a
                key={game.id}
                href={game.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex flex-col justify-between gap-4 rounded-md border border-[var(--ws-color-border-secondary)] bg-surface p-4 transition-colors hover:border-[var(--ws-color-border-strong)] hover:bg-[var(--ws-color-workspace-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm"
                    style={{
                      color: game.iconColor,
                      backgroundColor: game.iconBg,
                    }}
                  >
                    {game.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-base font-semibold text-text-base transition-colors group-hover:text-primary">
                        {game.title}
                      </span>
                    </div>
                    <span className="mt-1.5 block text-sm leading-relaxed text-text-secondary">
                      {game.desc}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-[var(--ws-color-border-secondary)] pt-3 text-xs text-text-tertiary">
                  <span className="truncate">
                    {game.category} · {game.meta}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-medium text-text-secondary transition-colors group-hover:text-primary">
                    进入实验
                    <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  </span>
                </div>
              </a>
            ))}
          </div>
        ) : (
          <div
            className="flex flex-col items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] bg-surface px-4 py-12 text-center"
            role="status"
          >
            <span
              aria-hidden="true"
              className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ws-color-surface-2)] text-text-tertiary"
            >
              <Search className="h-4 w-4" />
            </span>
            <p className="m-0 text-sm font-medium text-text-base">
              没有匹配「{search.trim()}」的互动课程
            </p>
            <p className="mt-1 mb-0 text-xs text-text-secondary">
              可尝试更换关键词，或清除搜索查看全部课程
            </p>
            <Button
              variant="outline"
              size="default"
              className="mt-4 h-[var(--ws-control-height)]"
              onClick={() => setSearch("")}
            >
              清除搜索
            </Button>
          </div>
        )}
      </main>
    </div>
  );
};

export default GamesPage;
