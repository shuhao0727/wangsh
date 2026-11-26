import React from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { ExamQuestionPublic, ExamSubQuestion, QuestionGradeResult } from "@/services/it/exam";
import ExamStemView from "./ExamStemView";
import { getSubQuestions, renderSafeHtml, stripTrailingInlineOptions } from "./utils";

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

function isSubAnswered(val: string | boolean | string[] | undefined): boolean {
  if (typeof val === "boolean") return true;
  if (typeof val === "string") return val.trim().length > 0;
  if (Array.isArray(val)) return val.some((x) => String(x ?? "").trim().length > 0);
  return false;
}

function extractCorrectOptionSet(raw: unknown, isMultiple: boolean): Set<string> {
  const set = new Set<string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const normalized = String(item ?? "").trim().toUpperCase();
      if (normalized) set.add(normalized);
    }
    return set;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().toUpperCase();
    if (!trimmed) return set;
    if (isMultiple) {
      const letters = trimmed.match(/[A-Z]/g);
      if (letters) {
        for (const ch of letters) set.add(ch);
      }
    } else {
      set.add(trimmed);
    }
  }
  return set;
}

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
    <div className="it-exam-comp-grid">
      {/* 左栏（约 35%）：淡雅浅底吸顶情境材料与拓扑图 */}
      <aside className="it-exam-comp-material" aria-label="情境背景材料">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5 text-xs">
          <span className="font-semibold text-primary">情境背景材料</span>
          {question.stem_md.includes("<img") && (
            <span className="text-text-tertiary">点击图片可放大</span>
          )}
        </div>
        <ExamStemView
          stem={question.stem_md}
          questionType={question.question_type}
          onPreviewImage={onPreviewImage}
        />
      </aside>

      {/* 右栏（约 65%）：舒展双层结构子题作答区 */}
      <div
        className="it-exam-comp-subs min-w-0 divide-y divide-[var(--ws-color-border-secondary)]"
        onClick={handleMaterialClick}
      >
        {subs.map((sub) => {
          const sKey = String(sub.sub_number);
          const sVal = value[sKey];
          const sRes = subResultMap.get(sub.sub_number);
          const opts = sub.options || [];
          const cleanedStem = opts.length >= 2 ? stripTrailingInlineOptions(sub.stem, opts) : sub.stem;
          const answered = isSubAnswered(sVal);
          const correctSet = sRes
            ? extractCorrectOptionSet(sRes.correct_answer, sub.type === "multiple")
            : new Set<string>();

          return (
            <section key={sub.sub_number} className="py-6 first:pt-0.5 last:pb-2">
              {/* 第一行：子题元信息头（左：题号 + 题型 + 分值；右：判分结果或作答状态） */}
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="it-exam-sub-index-badge">
                    第 {sub.sub_number} 题
                  </span>
                  <span className="it-exam-sub-type-badge">
                    {TYPE_LABEL[sub.type] || sub.type}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-text-tertiary">
                    {sub.score} 分
                  </span>
                </div>

                {sRes ? (
                  <span
                    className={
                      "inline-flex shrink-0 items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums " +
                      (sRes.is_correct
                        ? "border-[color-mix(in_srgb,var(--ws-color-success)_32%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                        : "border-[color-mix(in_srgb,var(--ws-color-error)_32%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive")
                    }
                  >
                    {sRes.is_correct ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                    {sRes.earned_score} / {sRes.max_score} 分
                  </span>
                ) : (
                  <span
                    className={
                      "shrink-0 text-xs font-medium " +
                      (answered ? "text-primary" : "text-text-tertiary")
                    }
                  >
                    {answered ? "已作答" : "未作答"}
                  </span>
                )}
              </div>

              {/* 第二行：独立占满 100% 宽度的子题题干正文 */}
              <div
                className="it-exam-rich-html it-exam-sub-stem w-full"
                dangerouslySetInnerHTML={{ __html: renderSafeHtml(cleanedStem) }}
              />

              {/* 第三行：子题作答交互区 */}
              <div className="mt-3.5">
                {sub.type === "single" && (
                  <div className="space-y-2.5">
                    {opts.map((opt) => {
                      const label = opt.label.toUpperCase();
                      const selected = String(sVal || "").toUpperCase() === label;
                      const isCorrectOpt = Boolean(sRes && correctSet.has(label));
                      const isWrongPicked = Boolean(sRes && selected && !isCorrectOpt);

                      let rowState = "";
                      let badgeState = "";
                      if (isCorrectOpt) {
                        rowState = " it-exam-option-row-correct";
                        badgeState = " it-exam-option-badge-correct";
                      } else if (isWrongPicked) {
                        rowState = " it-exam-option-row-wrong";
                        badgeState = " it-exam-option-badge-wrong";
                      } else if (selected) {
                        rowState = " it-exam-option-row-selected";
                        badgeState = " it-exam-option-badge-selected";
                      }

                      return (
                        <button
                          key={opt.label}
                          type="button"
                          disabled={disabled}
                          onClick={() => updateSub(sub.sub_number, opt.label)}
                          className={"it-exam-option-row" + rowState}
                        >
                          <span className={"it-exam-option-badge" + badgeState}>
                            {opt.label}
                          </span>
                          <span
                            className="it-exam-rich-html min-w-0 flex-1 text-base"
                            dangerouslySetInnerHTML={{ __html: renderSafeHtml(opt.text) }}
                          />
                          {isCorrectOpt && (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />
                          )}
                          {isWrongPicked && (
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {sub.type === "multiple" && (
                  <div className="space-y-2.5">
                    {opts.map((opt) => {
                      const label = opt.label.toUpperCase();
                      const picked = Array.isArray(sVal) ? sVal : [];
                      const selected = picked.some((x) => x.toUpperCase() === label);
                      const isCorrectOpt = Boolean(sRes && correctSet.has(label));
                      const isWrongPicked = Boolean(sRes && selected && !isCorrectOpt);

                      let rowState = "";
                      let badgeState = "";
                      if (isCorrectOpt) {
                        rowState = " it-exam-option-row-correct";
                        badgeState = " it-exam-option-badge-correct";
                      } else if (isWrongPicked) {
                        rowState = " it-exam-option-row-wrong";
                        badgeState = " it-exam-option-badge-wrong";
                      } else if (selected) {
                        rowState = " it-exam-option-row-selected";
                        badgeState = " it-exam-option-badge-selected";
                      }

                      const toggle = () => {
                        const next = selected
                          ? picked.filter((x) => x.toUpperCase() !== label)
                          : [...picked, opt.label].sort();
                        updateSub(sub.sub_number, next);
                      };

                      return (
                        <button
                          key={opt.label}
                          type="button"
                          disabled={disabled}
                          onClick={toggle}
                          className={"it-exam-option-row" + rowState}
                        >
                          <span
                            className={
                              "it-exam-option-badge it-exam-option-badge-square" + badgeState
                            }
                          >
                            {opt.label}
                          </span>
                          <span
                            className="it-exam-rich-html min-w-0 flex-1 text-base"
                            dangerouslySetInnerHTML={{ __html: renderSafeHtml(opt.text) }}
                          />
                          {isCorrectOpt && (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />
                          )}
                          {isWrongPicked && (
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {sub.type === "judge" && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {[
                      { val: true, label: "正确（√）" },
                      { val: false, label: "错误（×）" },
                    ].map((item) => {
                      const selected = sVal === item.val;
                      const isCorrectOpt = Boolean(sRes && typeof sRes.correct_answer === "boolean" && sRes.correct_answer === item.val);
                      const isWrongPicked = Boolean(sRes && selected && !isCorrectOpt);

                      let btnCls =
                        "border-[var(--ws-color-border)] bg-surface text-text-base hover:border-[var(--ws-color-border-strong)] hover:bg-[var(--ws-color-hover-bg)]";
                      if (isCorrectOpt) {
                        btnCls =
                          "border-[color-mix(in_srgb,var(--ws-color-success)_52%,transparent)] bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-success)]";
                      } else if (isWrongPicked) {
                        btnCls =
                          "border-[color-mix(in_srgb,var(--ws-color-error)_48%,transparent)] bg-[var(--ws-color-error-soft)] font-semibold text-destructive";
                      } else if (selected) {
                        btnCls =
                          "border-primary bg-[var(--ws-color-primary-soft)] font-semibold text-primary";
                      }

                      return (
                        <button
                          key={String(item.val)}
                          type="button"
                          disabled={disabled}
                          onClick={() => updateSub(sub.sub_number, item.val)}
                          className={
                            "inline-flex h-[var(--ws-control-height)] items-center gap-1.5 rounded-sm border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-1 " +
                            btnCls
                          }
                        >
                          <span>{item.label}</span>
                          {isCorrectOpt && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                          {isWrongPicked && <XCircle className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {(sub.type === "fill" || sub.type === "list") && (
                  <div className="space-y-2.5">
                    {(sub.blank_count || 1) > 1 ? (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {Array.from({ length: sub.blank_count || 1 }).map((_, idx) => {
                          const arr = Array.isArray(sVal) ? [...sVal] : [];
                          return (
                            <Input
                              key={idx}
                              disabled={disabled}
                              className="h-[var(--ws-control-height)] border border-[var(--ws-color-border)] bg-surface text-sm text-text-base shadow-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)]"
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
                        className="h-[var(--ws-control-height)] border border-[var(--ws-color-border)] bg-surface text-sm text-text-base shadow-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)]"
                        placeholder={sub.type === "list" ? "请按顺序填写，多个答案用逗号分隔..." : "请输入本题答案..."}
                        value={typeof sVal === "string" ? sVal : Array.isArray(sVal) ? sVal.join(", ") : ""}
                        onChange={(e) => updateSub(sub.sub_number, e.target.value)}
                      />
                    )}
                  </div>
                )}
              </div>

              {sRes && (
                <div className="mt-3.5 space-y-1.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-4 py-3 text-sm text-text-secondary">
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
                  {sRes.explanation && <div className="leading-relaxed">{sRes.explanation}</div>}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};

export default ComprehensiveQuestionView;
