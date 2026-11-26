import React, { useMemo, useState } from "react";
import { Clock, FileText, Play, RotateCcw, Search, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { ActiveMockSummary, PaperSummaryItem } from "@/services/it/exam";
import { formatDurationLabel } from "./utils";

interface MockExamHubProps {
  papers: PaperSummaryItem[];
  activeMock?: ActiveMockSummary | null;
  loading: boolean;
  onStartRandomMock: () => void;
  onStartPaper: (paperCode: string) => void;
  onResumeMock: (attemptId: number) => void;
  onDiscardMock: (attemptId: number) => void;
}

const STANDARD_MOCK_SECTIONS = [
  {
    label: "单项选择题",
    formula: "25 题 × 2 分",
    points: "50 分",
    dotVar: "var(--ws-color-primary)",
  },
  {
    label: "Python 编程填空",
    formula: "2 题 × 10 分",
    points: "20 分",
    dotVar: "var(--ws-color-indigo)",
  },
  {
    label: "Excel / Access 操作",
    formula: "1 题 × 10 分",
    points: "10 分",
    dotVar: "var(--ws-color-info)",
  },
  {
    label: "综合分析大题",
    formula: "1 题 × 20 分",
    points: "20 分",
    dotVar: "var(--ws-color-violet)",
  },
] as const;

const MockExamHub: React.FC<MockExamHubProps> = ({
  papers,
  activeMock,
  loading,
  onStartRandomMock,
  onStartPaper,
  onResumeMock,
  onDiscardMock,
}) => {
  const [search, setSearch] = useState("");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [discardTarget, setDiscardTarget] = useState<number | null>(null);

  const years = useMemo(() => {
    const set = new Set<string>();
    papers.forEach((p) => {
      if (p.year_label) set.add(p.year_label);
    });
    return Array.from(set).sort().reverse();
  }, [papers]);

  const filteredPapers = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return papers.filter((p) => {
      if (yearFilter !== "all" && p.year_label !== yearFilter) return false;
      if (!kw) return true;
      return p.title.toLowerCase().includes(kw) || p.code.toLowerCase().includes(kw);
    });
  }, [papers, search, yearFilter]);

  const activeProgressPct = activeMock && activeMock.total_questions > 0
    ? Math.min(100, Math.round((activeMock.answered_count / activeMock.total_questions) * 100))
    : 0;

  const hasActiveFilter = yearFilter !== "all" || search.trim().length > 0;

  return (
    <div className="it-exam-scroll-body">
      {/* 未交卷模拟考断点续考横幅 */}
      {activeMock && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-primary-soft)] px-6 py-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text-base">
              <span className="inline-flex items-center gap-1 rounded-sm border border-[color-mix(in_srgb,var(--ws-color-primary)_30%,transparent)] bg-surface px-2 py-0.5 text-xs font-medium text-primary">
                <RotateCcw className="h-3 w-3" />
                进行中
              </span>
              <span className="truncate">未交卷模拟考试：{activeMock.title}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-xs tabular-nums text-text-secondary">
              <span>
                已作答 {activeMock.answered_count} / {activeMock.total_questions} 题（{activeProgressPct}%）
              </span>
              <span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ws-color-primary)_18%,transparent)] sm:inline-block">
                <span
                  className="block h-full rounded-full bg-primary transition-[width]"
                  style={{ width: activeProgressPct + "%" }}
                />
              </span>
              <span>已用时 {formatDurationLabel(activeMock.duration_seconds)}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-[var(--ws-control-height)] border-[var(--ws-color-border)] bg-surface px-3 text-xs text-text-secondary shadow-none hover:border-[color-mix(in_srgb,var(--ws-color-error)_36%,transparent)] hover:bg-[var(--ws-color-error-soft)] hover:text-destructive"
              disabled={loading}
              onClick={() => setDiscardTarget(activeMock.attempt_id)}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              放弃重考
            </Button>
            <Button
              size="sm"
              className="h-[var(--ws-control-height)] px-4 text-xs shadow-none"
              disabled={loading}
              onClick={() => onResumeMock(activeMock.attempt_id)}
            >
              <Play className="mr-1.5 h-3.5 w-3.5" />
              继续作答
            </Button>
          </div>
        </div>
      )}

      <div className="grid min-h-full grid-cols-1 lg:grid-cols-12">
        {/* 左栏：标准随机模拟考（吸顶随屏，确保主 CTA 首屏即见） */}
        <section className="flex flex-col gap-6 p-6 lg:col-span-5 lg:sticky lg:top-0 lg:self-start lg:p-7">
          <div className="space-y-6">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--ws-color-primary)_26%,transparent)] bg-[var(--ws-color-primary-soft)] px-2.5 py-1 text-xs font-medium text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                  推荐 · 防重动态组卷
                </span>
                <span className="inline-flex items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                  标准 100 分卷
                </span>
              </div>
              <h2 className="text-xl font-semibold tracking-tight text-text-base">
                全真随机模拟考试
              </h2>
              <p className="text-xs leading-relaxed text-text-secondary">
                严格按照高中信息技术会考 100 分结构实时防重抽题，支持云端自动保存草稿与断点续考。
              </p>
            </div>

            {/* 卷面结构 4 宫格 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {STANDARD_MOCK_SECTIONS.map((sec) => (
                <div
                  key={sec.label}
                  className="it-exam-soft-block flex flex-col justify-between gap-2.5 p-4"
                >
                  <div className="flex items-center gap-2 text-xs font-medium text-text-secondary">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: sec.dotVar }}
                    />
                    <span className="truncate">{sec.label}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                    <span className="text-xs text-text-tertiary">{sec.formula}</span>
                    <span className="text-sm font-semibold text-text-base">{sec.points}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* 规格汇总对齐条 */}
            <div className="grid grid-cols-3 divide-x divide-[var(--ws-color-border-secondary)] rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
              <div className="px-3.5 py-3">
                <div className="text-xs text-text-tertiary">总题量</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-text-base">
                  29 题
                </div>
              </div>
              <div className="px-3.5 py-3">
                <div className="text-xs text-text-tertiary">试卷满分</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-primary">
                  100 分
                </div>
              </div>
              <div className="px-3.5 py-3">
                <div className="text-xs text-text-tertiary">标准时长</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-text-base">
                  45 分钟
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] pt-5">
            <div className="inline-flex items-center gap-1.5 text-xs tabular-nums text-text-secondary">
              <Clock className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span>倒计时监考 · 自动保存防丢</span>
            </div>
            <Button
              size="sm"
              className="h-[var(--ws-control-height)] px-4 text-xs shadow-none"
              disabled={loading}
              onClick={onStartRandomMock}
            >
              <Play className="mr-1.5 h-3.5 w-3.5" />
              立即开始模考
            </Button>
          </div>
        </section>

        {/* 右栏：历年真题与汇编套卷 */}
        <section className="space-y-5 border-t border-[var(--ws-color-border-secondary)] p-6 pb-10 lg:col-span-7 lg:border-t-0 lg:border-l lg:p-7 lg:pb-12">
          <div className="space-y-3.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-text-base">
                    历年真题与汇编套卷
                  </h2>
                  <span className="inline-flex items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                    {hasActiveFilter
                      ? filteredPapers.length + " / " + papers.length + " 套"
                      : "共 " + papers.length + " 套"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-text-tertiary">
                  按年份筛选或搜索编号，选择任一套卷立即进入标准考场
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按年份筛选套卷">
                <button
                  type="button"
                  onClick={() => setYearFilter("all")}
                  className={
                    "it-exam-filter-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-1" +
                    (yearFilter === "all" ? " it-exam-filter-pill-active" : "")
                  }
                >
                  全部
                </button>
                {years.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setYearFilter(y)}
                    className={
                      "it-exam-filter-pill font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-1" +
                      (yearFilter === y ? " it-exam-filter-pill-active" : "")
                    }
                  >
                    {y}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索套卷名称或编号..."
                  aria-label="搜索套卷名称或编号"
                  className="h-[var(--ws-control-height)] border border-[var(--ws-color-border)] bg-surface pl-8 pr-7 text-xs shadow-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-[var(--ws-color-focus-ring)]"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="清空套卷搜索"
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-sm text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {filteredPapers.length > 0 ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {filteredPapers.map((p) => {
                const isActivePaper = Boolean(activeMock && activeMock.paper_code === p.code);
                return (
                  <article
                    key={p.code}
                    className={
                      "flex flex-col justify-between gap-4 rounded-md border p-4 transition-colors " +
                      (isActivePaper
                        ? "border-[color-mix(in_srgb,var(--ws-color-primary)_36%,transparent)] bg-[color-mix(in_srgb,var(--ws-color-primary-soft)_42%,var(--ws-color-surface))]"
                        : "border-[var(--ws-color-border-secondary)] bg-surface hover:border-[color-mix(in_srgb,var(--ws-color-primary)_38%,var(--ws-color-border))] hover:bg-[color-mix(in_srgb,var(--ws-color-primary-soft)_20%,var(--ws-color-surface))]")
                    }
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {p.year_label && (
                            <span className="inline-flex shrink-0 items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                              {p.year_label}
                            </span>
                          )}
                          <span className="truncate font-mono text-xs text-text-tertiary" title={p.code}>
                            {p.code}
                          </span>
                        </div>
                        {isActivePaper && (
                          <span className="inline-flex shrink-0 items-center rounded-sm border border-[color-mix(in_srgb,var(--ws-color-primary)_30%,transparent)] bg-surface px-1.5 py-0.5 text-xs font-medium text-primary">
                            进行中
                          </span>
                        )}
                      </div>

                      <div className="flex items-start gap-2">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <h3
                          className="line-clamp-2 text-sm font-semibold leading-snug text-text-base"
                          title={p.title}
                        >
                          {p.title}
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] pt-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs tabular-nums text-text-secondary">
                        <span>{p.question_count} 题</span>
                        <span aria-hidden="true" className="text-text-tertiary">·</span>
                        <span>{p.total_score} 分</span>
                        <span aria-hidden="true" className="text-text-tertiary">·</span>
                        <span>{p.duration_minutes} 分钟</span>
                      </div>
                      <Button
                        size="sm"
                        variant={isActivePaper ? "default" : "outline"}
                        className={
                          "h-[var(--ws-control-height-sm)] shrink-0 px-3 text-xs shadow-none " +
                          (isActivePaper
                            ? ""
                            : "border-[var(--ws-color-border)] bg-surface text-primary hover:border-[color-mix(in_srgb,var(--ws-color-primary)_44%,var(--ws-color-border))] hover:bg-[var(--ws-color-primary-soft)] hover:text-primary")
                        }
                        disabled={loading}
                        onClick={() =>
                          isActivePaper && activeMock ? onResumeMock(activeMock.attempt_id) : onStartPaper(p.code)
                        }
                      >
                        {isActivePaper ? "继续作答" : "开考"}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-md border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_36%,var(--ws-color-surface))] px-6 py-12 text-center">
              <div className="text-xs text-text-tertiary">未匹配到符合条件的真题套卷</div>
              {hasActiveFilter && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-[var(--ws-control-height-sm)] px-3 text-xs shadow-none"
                  onClick={() => {
                    setYearFilter("all");
                    setSearch("");
                  }}
                >
                  重置筛选条件
                </Button>
              )}
            </div>
          )}
        </section>
      </div>

      <AlertDialog open={discardTarget !== null} onOpenChange={(open) => !open && setDiscardTarget(null)}>
        <AlertDialogContent className="gap-4 border border-[var(--ws-color-border-secondary)] bg-surface p-6">
          <AlertDialogHeader>
            <AlertDialogTitle>放弃当前未交卷的模拟考试？</AlertDialogTitle>
            <AlertDialogDescription>
              放弃后将清空本次已暂存草稿，你可以重新开启新的随机模考或真题套卷。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 pt-2 sm:space-x-0">
            <AlertDialogCancel className="h-[var(--ws-control-height)] shadow-none">取消</AlertDialogCancel>
            <AlertDialogAction
              className="h-[var(--ws-control-height)] bg-none bg-destructive text-destructive-foreground shadow-none hover:bg-[var(--ws-color-error-dark)]"
              onClick={() => {
                if (discardTarget !== null) {
                  onDiscardMock(discardTarget);
                }
                setDiscardTarget(null);
              }}
            >
              确认放弃
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default MockExamHub;
