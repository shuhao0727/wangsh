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
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-text-base">答题卡</span>
        <span className="text-xs text-text-secondary">
          已答 <strong className="text-primary">{stats.answered}</strong> / {stats.total}
        </span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: progressPct + "%" }} />
      </div>

      <div className="flex items-center gap-1 text-xs">
        {(
          [
            { key: "all", label: "全部" },
            { key: "unanswered", label: "未答(" + (stats.total - stats.answered) + ")" },
            { key: "flagged", label: "存疑(" + stats.flagged + ")" },
          ] as Array<{ key: SheetFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={
              "rounded-md border-0 px-2 py-1 transition-colors " +
              (filter === tab.key
                ? "bg-[var(--ws-color-primary-soft)] font-semibold text-primary"
                : "bg-transparent text-text-secondary hover:bg-surface hover:text-text-base")
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {grouped.map((g) => (
          <div key={g.key} className="space-y-1.5">
            <div className="text-xs font-medium text-text-tertiary">{g.label}</div>
            <div className="grid grid-cols-5 gap-1.5">
              {g.items.map(({ q, idx }) => {
                const answered = isQuestionAnswered(answers[String(q.id)]);
                const grade = grades[q.id];
                const isCurrent = idx === currentIndex;
                const isFlagged = flaggedIds.has(q.id);

                let cls = "bg-surface text-text-secondary hover:bg-[var(--ws-color-surface-2)] hover:text-text-base";
                if (grade && !isMockMode) {
                  cls = grade.is_correct
                    ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)] font-semibold"
                    : "bg-[var(--ws-color-error-soft)] text-destructive font-semibold";
                } else if (answered) {
                  cls = "bg-[var(--ws-color-primary-soft)] text-primary font-semibold";
                }
                if (isCurrent) {
                  cls += " ring-2 ring-primary ring-offset-1";
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onSelectIndex(idx)}
                    aria-label={"第 " + (idx + 1) + " 题"}
                    className={"relative flex h-8 items-center justify-center rounded-md border-0 text-xs transition-all " + cls}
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

      <div className="flex flex-wrap items-center gap-3 border-t border-border-secondary pt-2.5 text-xs text-text-tertiary">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-xs bg-[var(--ws-color-primary-soft)]" />
          已答
        </span>
        {!isMockMode && (
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-[var(--ws-color-success-soft)]" />
            正确
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <Flag className="h-2.5 w-2.5 fill-[var(--ws-color-warning)] text-[var(--ws-color-warning)]" />
          存疑
        </span>
      </div>
    </div>
  );
};

export default ExamAnswerSheet;
