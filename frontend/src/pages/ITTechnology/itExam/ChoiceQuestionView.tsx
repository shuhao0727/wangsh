import React from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import type { ExamQuestionPublic, QuestionGradeResult } from "@/services/it/exam";
import { getChoiceOptions, renderSafeHtml } from "./utils";

interface ChoiceQuestionViewProps {
  question: ExamQuestionPublic;
  selected: string;
  onSelect: (label: string) => void;
  grade?: QuestionGradeResult;
  disabled?: boolean;
  onPreviewImage: (src: string) => void;
}

const ChoiceQuestionView: React.FC<ChoiceQuestionViewProps> = ({
  question,
  selected,
  onSelect,
  grade,
  disabled = false,
  onPreviewImage,
}) => {
  const options = getChoiceOptions(question);
  const correctLabel = grade?.correct_answer ? String(grade.correct_answer).toUpperCase() : "";

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG") {
      const src = (target as HTMLImageElement).src;
      if (src) onPreviewImage(src);
    }
  };

  return (
    <div className="space-y-2" onClick={handleContainerClick}>
      {options.map((opt) => {
        const label = opt.label.toUpperCase();
        const isSelected = selected.toUpperCase() === label;
        const isCorrectOpt = Boolean(grade && correctLabel === label);
        const isWrongPicked = Boolean(grade && isSelected && !grade.is_correct);

        let stateClass = "";
        if (isCorrectOpt) stateClass = " it-exam-option-row-correct";
        else if (isWrongPicked) stateClass = " it-exam-option-row-wrong";
        else if (isSelected) stateClass = " it-exam-option-row-selected";

        const badgeClass = isCorrectOpt
          ? "bg-[var(--ws-color-success)] text-white"
          : isWrongPicked
            ? "bg-[var(--ws-color-error)] text-white"
            : isSelected
              ? "bg-primary text-white"
              : "bg-surface text-text-base";

        return (
          <button
            key={opt.label}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(opt.label)}
            className={"it-exam-option-row" + stateClass}
          >
            <span className={"mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold " + badgeClass}>
              {opt.label}
            </span>
            <div
              className="it-exam-rich-html min-w-0 flex-1 text-sm"
              dangerouslySetInnerHTML={{ __html: renderSafeHtml(opt.text) }}
            />
            {isCorrectOpt && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />}
            {isWrongPicked && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
          </button>
        );
      })}
      {!disabled && (
        <div className="pt-1.5 text-xs text-text-tertiary">
          快捷键：按 <kbd className="rounded bg-[var(--ws-color-workspace-muted)] px-1.5 py-0.5 font-mono text-text-secondary">A</kbd>–<kbd className="rounded bg-[var(--ws-color-workspace-muted)] px-1.5 py-0.5 font-mono text-text-secondary">D</kbd> 选答案，<kbd className="rounded bg-[var(--ws-color-workspace-muted)] px-1.5 py-0.5 font-mono text-text-secondary">←</kbd>/<kbd className="rounded bg-[var(--ws-color-workspace-muted)] px-1.5 py-0.5 font-mono text-text-secondary">→</kbd> 切题
        </div>
      )}
    </div>
  );
};

export default ChoiceQuestionView;
