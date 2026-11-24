import React, { useMemo, useState } from "react";
import { Clock, FileText, Play, RotateCcw, Search, Sparkles, Trash2 } from "lucide-react";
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

  return (
    <div className="it-exam-scroll-body">
      {/* 未交卷模拟考断点续考横幅 */}
      {activeMock && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-secondary bg-[var(--ws-color-primary-soft)] px-5 py-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-text-base">
              <RotateCcw className="h-4 w-4 text-primary" />
              <span>检测到未交卷模拟考试：{activeMock.title}</span>
            </div>
            <p className="text-xs text-text-secondary">
              已作答 {activeMock.answered_count} / {activeMock.total_questions} 题 · 已用时 {formatDurationLabel(activeMock.duration_seconds)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="text-text-secondary hover:text-destructive"
              disabled={loading}
              onClick={() => setDiscardTarget(activeMock.attempt_id)}
            >
              <Trash2 className="mr-1 h-3.5 w-3.5" />
              放弃重考
            </Button>
            <Button size="sm" disabled={loading} onClick={() => onResumeMock(activeMock.attempt_id)}>
              <Play className="mr-1.5 h-3.5 w-3.5" />
              继续作答
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* 左栏：标准随机模拟考 */}
        <div className="p-5 lg:col-span-5 lg:border-r lg:border-border-secondary space-y-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ws-color-primary-soft)] px-2.5 py-1 text-xs font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              推荐 · 防重动态组卷
            </div>
            <h2 className="text-base font-bold text-text-base">全真随机模拟考试（100 分标准卷）</h2>
            <p className="text-xs leading-relaxed text-text-secondary">
              按会考 100 分标准动态抽题，支持自动保存与断点续考。
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="it-exam-soft-block p-3">
              <div className="text-text-tertiary">单项选择题</div>
              <div className="mt-1 font-semibold text-text-base">25 题 × 2 分 = 50 分</div>
            </div>
            <div className="it-exam-soft-block p-3">
              <div className="text-text-tertiary">Python 编程填空</div>
              <div className="mt-1 font-semibold text-text-base">2 题 × 10 分 = 20 分</div>
            </div>
            <div className="it-exam-soft-block p-3">
              <div className="text-text-tertiary">Excel / Access 操作</div>
              <div className="mt-1 font-semibold text-text-base">1 题 × 10 分 = 10 分</div>
            </div>
            <div className="it-exam-soft-block p-3">
              <div className="text-text-tertiary">综合分析大题</div>
              <div className="mt-1 font-semibold text-text-base">1 题 × 20 分 = 20 分</div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border-secondary pt-4">
            <div className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
              <Clock className="h-3.5 w-3.5 text-primary" />
              限时 45 分钟 · 自动保存防丢
            </div>
            <Button size="sm" disabled={loading} onClick={onStartRandomMock}>
              <Play className="mr-1.5 h-4 w-4" />
              立即开始模考
            </Button>
          </div>
        </div>

        {/* 右栏：54 套历年真题与汇编卷 */}
        <div className="p-5 lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border-secondary pb-3">
            <div>
              <h2 className="text-sm font-bold text-text-base">历年真题与汇编套卷（共 {papers.length} 套）</h2>
              <p className="text-xs text-text-tertiary">选择套卷立即进入标准考场</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setYearFilter("all")}
                className={
                  "rounded-md border-0 px-2.5 py-1 text-xs transition-colors " +
                  (yearFilter === "all"
                    ? "bg-[var(--ws-color-primary-soft)] font-semibold text-primary"
                    : "bg-transparent text-text-secondary hover:bg-[var(--ws-color-workspace-muted)]")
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
                    "rounded-md border-0 px-2.5 py-1 text-xs transition-colors " +
                    (yearFilter === y
                      ? "bg-[var(--ws-color-primary-soft)] font-semibold text-primary"
                      : "bg-transparent text-text-secondary hover:bg-[var(--ws-color-workspace-muted)]")
                  }
                >
                  {y}
                </button>
              ))}
              <div className="relative w-40">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索套卷编号..."
                  className="h-8 border-0 bg-[var(--ws-color-workspace-muted)] pl-8 text-xs shadow-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            {filteredPapers.map((p) => (
              <div
                key={p.code}
                className="it-exam-flat-row flex items-center justify-between gap-2.5 px-2.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate text-sm font-medium text-text-base">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="truncate">{p.title}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-text-tertiary">
                    {p.question_count} 题 · {p.total_score} 分 · {p.duration_minutes} 分钟
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 shrink-0 px-2.5 text-xs text-primary hover:bg-[var(--ws-color-primary-soft)]"
                  disabled={loading}
                  onClick={() => onStartPaper(p.code)}
                >
                  开考
                </Button>
              </div>
            ))}
            {filteredPapers.length === 0 && (
              <div className="col-span-full py-10 text-center text-xs text-text-tertiary">
                未匹配到符合条件的真题套卷
              </div>
            )}
          </div>
        </div>
      </div>

      <AlertDialog open={discardTarget !== null} onOpenChange={(open) => !open && setDiscardTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>放弃当前未交卷的模拟考试？</AlertDialogTitle>
            <AlertDialogDescription>
              放弃后将清空本次已暂存草稿，你可以重新开启新的随机模考或真题套卷。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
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
