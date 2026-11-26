import React, { useMemo, useState } from "react";
import { Flag } from "lucide-react";
import type { ExamAnswerValue, ExamQuestionPublic, QuestionGradeResult } from "@/services/it/exam";
import { isQuestionAnswered } from "./utils";

interface ExamAnswerSheetProps {
  questions: ExamQuestionPublic[];
  currentIndex: number;
  answers: Record<string, ExamAnswerValue>;
  grades: Record<number, QuestionGradeResult>;
  flaggedIds: Set<number>;
  isMockMode: boolean;
  onSelectIndex: (idx: number) => void;
}

type SheetFilter = "all" | "unanswered" | "flagged";

const SECTION_TITLES: Record<string, string> = {
  choice: "选择题",
  operation: "操作题",
  comprehensive: "综合分析",
};

const ExamAnswerSheet: React.FC<ExamAnswerSheetProps> = ({
  questions,
  currentIndex,
  answers,
  grades,
  flaggedIds,
  isMockMode,
  onSelectIndex,
}) => {
  const [filter, setFilter] = useState<SheetFilter>("all");

  const stats = useMemo(() => {
    let answered = 0;
    let flagged = 0;
    for (const q of questions) {
      if (isQuestionAnswered(answers[String(q.id)])) answered += 1;
      if (flaggedIds.has(q.id)) flagged += 1;
    }
    return { answered, total: questions.length, flagged };
  }, [questions, answers, flaggedIds]);

  const grouped = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: Array<{ q: ExamQuestionPublic; idx: number }> }> = [];
    const byKey = new Map<string, Array<{ q: ExamQuestionPublic; idx: number }>>();
    questions.forEach((q, idx) => {
      const answered = isQuestionAnswered(answers[String(q.id)]);
      if (filter === "unanswered" && answered) return;
      if (filter === "flagged" && !flaggedIds.has(q.id)) return;
      const key = q.section_type || "choice";
      if (!byKey.has(key)) {
        const list: Array<{ q: ExamQuestionPublic; idx: number }> = [];
        byKey.set(key, list);
        groups.push({ key, label: SECTION_TITLES[key] || key, items: list });
      }
      byKey.get(key)!.push({ q, idx });
    });
    return groups;
  }, [questions, answers, flaggedIds, filter]);

  const progressPct = stats.total > 0 ? Math.round((stats.answered / stats.total) * 100) : 0;

  return (
    <div className="space-y-3.5">
      {/* 标题与进度统计 */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-text-base">答题卡</span>
          <span className="font-mono text-xs tabular-nums text-text-secondary">
            已答 <strong className="font-semibold text-primary">{stats.answered}</strong> / {stats.total}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-3)]">
          <div
            className="h-full rounded-full bg-[image:var(--ws-kpi-bar-grad)] transition-all duration-200"
            style={{ width: progressPct + "%" }}
          />
        </div>
      </div>

      {/* 紧凑三态过滤胶囊（适配 220px 精炼答题卡栏，零换行） */}
      <div
        role="tablist"
        aria-label="答题卡筛选"
        className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-0.5 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5 text-xs"
      >
        {(
          [
            { key: "all", label: "全部" },
            { key: "unanswered", label: "未答(" + (stats.total - stats.answered) + ")" },
            { key: "flagged", label: "存疑(" + stats.flagged + ")" },
          ] as Array<{ key: SheetFilter; label: string }>
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.key)}
              className={
                "flex h-[var(--ws-control-height-sm)] items-center justify-center whitespace-nowrap rounded-sm border px-1.5 font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] " +
                (active
                  ? "border-[var(--ws-color-border-secondary)] bg-surface font-semibold text-primary"
                  : "border-transparent bg-transparent text-text-secondary hover:text-text-base")
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 分板块题号矩阵 */}
      <div className="space-y-3.5">
        {grouped.map((g) => (
          <div key={g.key} className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-text-tertiary">
              <span>{g.label}</span>
              <span className="font-mono tabular-nums">{g.items.length} 题</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {g.items.map(({ q, idx }) => {
                const answered = isQuestionAnswered(answers[String(q.id)]);
                const grade = grades[q.id];
                const isCurrent = idx === currentIndex;
                const isFlagged = flaggedIds.has(q.id);

                let cls =
                  "border-[var(--ws-color-border)] bg-surface text-text-secondary hover:border-[var(--ws-color-border-strong)] hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base";
                if (grade && !isMockMode) {
                  cls = grade.is_correct
                    ? "border-[color-mix(in_srgb,var(--ws-color-success)_36%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)] font-semibold"
                    : "border-[color-mix(in_srgb,var(--ws-color-error)_36%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive font-semibold";
                } else if (answered) {
                  cls =
                    "border-[color-mix(in_srgb,var(--ws-color-primary)_32%,transparent)] bg-[var(--ws-color-primary-soft)] text-primary font-semibold";
                }
                if (isCurrent) {
                  cls += " ring-2 ring-primary ring-offset-1 ring-offset-surface";
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onSelectIndex(idx)}
                    aria-label={"第 " + (idx + 1) + " 题"}
                    aria-current={isCurrent ? "step" : undefined}
                    className={
                      "relative flex h-[var(--ws-control-height)] items-center justify-center rounded-sm border font-mono text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-surface " +
                      cls
                    }
                  >
                    {idx + 1}
                    {isFlagged && (
                      <Flag className="absolute right-0.5 top-0.5 h-2.5 w-2.5 fill-[var(--ws-color-warning)] text-[var(--ws-color-warning)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {grouped.length === 0 && (
          <div className="py-6 text-center text-xs text-text-tertiary">当前筛选下暂无题目</div>
        )}
      </div>

      {/* 紧凑图例 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3 text-xs text-text-tertiary">
        <span className="inline-flex items-center gap-1.5">
          <span className="it-exam-legend-swatch border border-primary bg-surface" />
          当前
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="it-exam-legend-swatch border border-[color-mix(in_srgb,var(--ws-color-primary)_32%,transparent)] bg-[var(--ws-color-primary-soft)]" />
          已答
        </span>
        {!isMockMode && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="it-exam-legend-swatch border border-[color-mix(in_srgb,var(--ws-color-success)_36%,transparent)] bg-[var(--ws-color-success-soft)]" />
              正确
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="it-exam-legend-swatch border border-[color-mix(in_srgb,var(--ws-color-error)_36%,transparent)] bg-[var(--ws-color-error-soft)]" />
              错题
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5">
          <Flag className="h-3 w-3 fill-[var(--ws-color-warning)] text-[var(--ws-color-warning)]" />
          存疑
        </span>
      </div>
    </div>
  );
};

export default ExamAnswerSheet;
