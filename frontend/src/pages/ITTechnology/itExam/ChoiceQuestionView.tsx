import React, { useMemo } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import type { ExamQuestionPublic, QuestionGradeResult } from "@/services/it/exam";
import ExamStemView from "./ExamStemView";
import { getChoiceOptions, renderSafeHtml, stripTrailingInlineOptions } from "./utils";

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
  const options = useMemo(() => getChoiceOptions(question), [question]);
  const cleanedStem = useMemo(
    () => stripTrailingInlineOptions(question.stem_md, options),
    [question.stem_md, options],
  );
  const correctLabel = grade?.correct_answer ? String(grade.correct_answer).toUpperCase() : "";

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG") {
      const src = (target as HTMLImageElement).src;
      if (src) onPreviewImage(src);
    }
  };

  return (
    <div className="space-y-5">
      <ExamStemView
        stem={cleanedStem}
        questionType={question.question_type}
        onPreviewImage={onPreviewImage}
      />

      <div className="space-y-2.5" onClick={handleContainerClick}>
        {options.map((opt) => {
          const label = opt.label.toUpperCase();
          const isSelected = selected.toUpperCase() === label;
          const isCorrectOpt = Boolean(grade && correctLabel === label);
          const isWrongPicked = Boolean(grade && isSelected && !grade.is_correct);

          let stateClass = "";
          let badgeStateClass = "";
          if (isCorrectOpt) {
            stateClass = " it-exam-option-row-correct ws-choice-correct";
            badgeStateClass = " it-exam-option-badge-correct";
          } else if (isWrongPicked) {
            stateClass = " it-exam-option-row-wrong ws-choice-wrong";
            badgeStateClass = " it-exam-option-badge-wrong";
          } else if (isSelected) {
            stateClass = " it-exam-option-row-selected";
            badgeStateClass = " it-exam-option-badge-selected";
          }

          return (
            <button
              key={opt.label}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(opt.label)}
              className={"it-exam-option-row" + stateClass}
            >
              <span className={"it-exam-option-badge" + badgeStateClass}>
                {opt.label}
              </span>
              <div
                className="it-exam-rich-html min-w-0 flex-1 text-base"
                dangerouslySetInnerHTML={{ __html: renderSafeHtml(opt.text) }}
              />
              {isCorrectOpt && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />}
              {isWrongPicked && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
            </button>
          );
        })}

        {!disabled && (
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 pt-1.5 text-xs text-text-tertiary">
            <span>快捷键：按</span>
            <kbd className="it-exam-kbd">A</kbd>
            <span>–</span>
            <kbd className="it-exam-kbd">D</kbd>
            <span>选答案，</span>
            <kbd className="it-exam-kbd">←</kbd>
            <span>/</span>
            <kbd className="it-exam-kbd">→</kbd>
            <span>切题</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChoiceQuestionView;
