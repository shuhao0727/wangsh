import React from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { ExamQuestionPublic, ExamSubQuestion, QuestionGradeResult } from "@/services/it/exam";
import ExamStemView from "./ExamStemView";
import { getSubQuestions, renderSafeHtml } from "./utils";

interface ComprehensiveQuestionViewProps {
  question: ExamQuestionPublic;
  value: Record<string, string | boolean | string[]>;
  onChange: (next: Record<string, string | boolean | string[]>) => void;
  grade?: QuestionGradeResult;
  disabled?: boolean;
  onPreviewImage: (src: string) => void;
}

const TYPE_LABEL: Record<ExamSubQuestion["type"], string> = {
  single: "单选",
  multiple: "多选",
  judge: "判断",
  fill: "填空",
  list: "排序/枚举",
};

const ComprehensiveQuestionView: React.FC<ComprehensiveQuestionViewProps> = ({
  question,
  value,
  onChange,
  grade,
  disabled = false,
  onPreviewImage,
}) => {
  const subs = getSubQuestions(question);
  const subResultMap = new Map<number, NonNullable<QuestionGradeResult["sub_results"]>[number]>();
  for (const sr of grade?.sub_results || []) {
    subResultMap.set(sr.sub_number, sr);
  }

  const updateSub = (subNum: number, nextVal: string | boolean | string[]) => {
    onChange({ ...value, [String(subNum)]: nextVal });
  };

  const handleMaterialClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG") {
      const src = (target as HTMLImageElement).src;
      if (src) onPreviewImage(src);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* 左栏：情境材料与拓扑图 */}
      <div className="lg:col-span-5 lg:border-r lg:border-border-secondary lg:pr-5">
        <div className="it-exam-sticky-panel space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-primary">情境背景材料</span>
            {question.stem_md.includes("<img") && <span className="text-text-tertiary">点击图片可放大</span>}
          </div>
          <ExamStemView
            stem={question.stem_md}
            questionType={question.question_type}
            onPreviewImage={onPreviewImage}
          />
        </div>
      </div>

      {/* 右栏：无边框分隔线子题列表 */}
      <div className="lg:col-span-7 divide-y divide-border-secondary" onClick={handleMaterialClick}>
        {subs.map((sub) => {
          const sKey = String(sub.sub_number);
          const sVal = value[sKey];
          const sRes = subResultMap.get(sub.sub_number);
          const opts = sub.options || [];

          return (
            <div key={sub.sub_number} className="py-3.5 first:pt-0 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <span className="mt-0.5 shrink-0 rounded bg-[var(--ws-color-primary-soft)] px-1.5 py-0.5 text-xs font-semibold text-primary">
                    第 {sub.sub_number} 题 · {TYPE_LABEL[sub.type] || sub.type} · {sub.score} 分
                  </span>
                  <div
                    className="it-exam-rich-html min-w-0 flex-1 text-sm font-medium text-text-base"
                    dangerouslySetInnerHTML={{ __html: renderSafeHtml(sub.stem) }}
                  />
                </div>
                {sRes && (
                  <span
                    className={
                      "inline-flex shrink-0 items-center gap-1 text-xs font-semibold " +
                      (sRes.is_correct ? "text-[var(--ws-color-success)]" : "text-destructive")
                    }
                  >
                    {sRes.is_correct ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                    {sRes.earned_score}/{sRes.max_score}
                  </span>
                )}
              </div>

              {sub.type === "single" && (
                <div className="space-y-1.5">
                  {opts.map((opt) => {
                    const selected = String(sVal || "").toUpperCase() === opt.label.toUpperCase();
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        disabled={disabled}
                        onClick={() => updateSub(sub.sub_number, opt.label)}
                        className={"it-exam-option-row py-2 " + (selected ? "it-exam-option-row-selected" : "")}
                      >
                        <span
                          className={
                            "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold " +
                            (selected ? "bg-primary text-white" : "bg-surface text-text-base")
                          }
                        >
                          {opt.label}
                        </span>
                        <span
                          className="it-exam-rich-html min-w-0 flex-1 text-sm"
                          dangerouslySetInnerHTML={{ __html: renderSafeHtml(opt.text) }}
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              {sub.type === "multiple" && (
                <div className="space-y-1.5">
                  {opts.map((opt) => {
                    const picked = Array.isArray(sVal) ? sVal : [];
                    const selected = picked.includes(opt.label);
                    const toggle = () => {
                      const next = selected
                        ? picked.filter((x) => x !== opt.label)
                        : [...picked, opt.label].sort();
                      updateSub(sub.sub_number, next);
                    };
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        disabled={disabled}
                        onClick={toggle}
                        className={"it-exam-option-row py-2 " + (selected ? "it-exam-option-row-selected" : "")}
                      >
                        <span
                          className={
                            "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-bold " +
                            (selected ? "bg-primary text-white" : "bg-surface text-text-base")
                          }
                        >
                          {opt.label}
                        </span>
                        <span
                          className="it-exam-rich-html min-w-0 flex-1 text-sm"
                          dangerouslySetInnerHTML={{ __html: renderSafeHtml(opt.text) }}
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              {sub.type === "judge" && (
                <div className="flex items-center gap-2.5">
                  {[
                    { val: true, label: "正确（√）" },
                    { val: false, label: "错误（×）" },
                  ].map((item) => {
                    const selected = sVal === item.val;
                    return (
                      <button
                        key={String(item.val)}
                        type="button"
                        disabled={disabled}
                        onClick={() => updateSub(sub.sub_number, item.val)}
                        className={
                          "rounded-md border-0 px-4 py-1.5 text-sm font-medium transition-colors " +
                          (selected
                            ? "bg-[var(--ws-color-primary-soft)] text-primary font-semibold"
                            : "bg-[var(--ws-color-workspace-muted)] text-text-base hover:bg-[var(--ws-color-surface-2)]")
                        }
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {(sub.type === "fill" || sub.type === "list") && (
                <div className="space-y-2">
                  {(sub.blank_count || 1) > 1 ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {Array.from({ length: sub.blank_count || 1 }).map((_, idx) => {
                        const arr = Array.isArray(sVal) ? [...sVal] : [];
                        return (
                          <Input
                            key={idx}
                            disabled={disabled}
                            className="h-9 border-0 bg-[var(--ws-color-workspace-muted)] text-sm text-text-base shadow-none focus-visible:ring-1 focus-visible:ring-primary"
                            placeholder={"第 " + (idx + 1) + " 空答案..."}
                            value={arr[idx] || ""}
                            onChange={(e) => {
                              const next = Array.from({ length: sub.blank_count || 1 }, (_, i) => arr[i] || "");
                              next[idx] = e.target.value;
                              updateSub(sub.sub_number, next);
                            }}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <Input
                      disabled={disabled}
                      className="h-9 border-0 bg-[var(--ws-color-workspace-muted)] text-sm text-text-base shadow-none focus-visible:ring-1 focus-visible:ring-primary"
                      placeholder={sub.type === "list" ? "请按顺序填写，多个答案用逗号分隔..." : "请输入本题答案..."}
                      value={typeof sVal === "string" ? sVal : Array.isArray(sVal) ? sVal.join(", ") : ""}
                      onChange={(e) => updateSub(sub.sub_number, e.target.value)}
                    />
                  )}
                </div>
              )}

              {sRes && (
                <div className="rounded-md bg-[var(--ws-color-workspace-muted)] px-3 py-2 text-xs text-text-secondary space-y-0.5">
                  <div>
                    <span className="font-semibold text-text-base">参考答案：</span>
                    <code className="it-exam-inline-code">
                      {Array.isArray(sRes.correct_answer)
                        ? sRes.correct_answer.join(" / ")
                        : typeof sRes.correct_answer === "boolean"
                          ? sRes.correct_answer
                            ? "正确"
                            : "错误"
                          : String(sRes.correct_answer ?? "")}
                    </code>
                  </div>
                  {sRes.explanation && <div>{sRes.explanation}</div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ComprehensiveQuestionView;
