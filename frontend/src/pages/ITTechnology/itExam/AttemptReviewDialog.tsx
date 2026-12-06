import React, { useEffect, useMemo, useState } from "react";
import { SproutSeedlingIllustration } from "@/features/woodland/WoodlandIllustrations";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { AttemptDetailResponse } from "@/services/it/exam";
import ExamStemView from "./ExamStemView";
import { formatDurationLabel, formatExamTimestamp, getChoiceOptions, getSectionLabel, renderSafeHtml } from "./utils";

interface AttemptReviewDialogProps {
  open: boolean;
  loading: boolean;
  detail: AttemptDetailResponse | null;
  onClose: () => void;
  onPreviewImage?: (src: string) => void;
}

function formatAnswerDisplay(val: unknown): string {
  if (val === null || val === undefined || val === "") return "（未作答）";
  if (typeof val === "boolean") return val ? "正确" : "错误";
  if (typeof val === "string" || typeof val === "number") return String(val);
  if (Array.isArray(val)) return val.length > 0 ? val.join(" / ") : "（未作答）";
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("uploaded_filename" in obj) return "已上传文件：" + String(obj.uploaded_filename);
    const entries = Object.entries(obj);
    if (entries.length === 0) return "（未作答）";
    return entries
      .map(([k, v]) => k + ": " + (Array.isArray(v) ? v.join(" / ") : String(v ?? "")))
      .join("；");
  }
  return String(val);
}

const AttemptReviewDialog: React.FC<AttemptReviewDialogProps> = ({
  open,
  loading,
  detail,
  onClose,
  onPreviewImage,
}) => {
  const [onlyWrong, setOnlyWrong] = useState(false);

  useEffect(() => {
    setOnlyWrong(false);
  }, [open, detail?.attempt_id]);

  const allItems = useMemo(() => detail?.items || [], [detail?.items]);
  const wrongCount = useMemo(() => allItems.filter((it) => !it.grade?.is_correct).length, [allItems]);

  const visibleItems = useMemo(() => {
    if (!onlyWrong) return allItems;
    return allItems.filter((it) => !it.grade?.is_correct);
  }, [allItems, onlyWrong]);

  const scorePct =
    detail && detail.total_score > 0
      ? Math.round((detail.earned_score * 100) / detail.total_score)
      : 0;

  const handleImagePreview = (src: string) => {
    if (onPreviewImage) onPreviewImage(src);
  };

  const handleRichHtmlClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG" && (target as HTMLImageElement).src && onPreviewImage) {
      onPreviewImage((target as HTMLImageElement).src);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[86vh] max-w-4xl flex-col gap-0 overflow-hidden border border-[var(--ws-color-border-secondary)] bg-surface p-0">
        {/* 顶栏：通栏发丝线分隔，消除套娃外框 */}
        <DialogHeader className="shrink-0 border-b border-[var(--ws-color-border-secondary)] px-6 py-4 pr-12 text-left">
          <DialogTitle className="text-lg font-semibold tracking-tight text-text-base">
            {detail ? detail.title + " · 逐题复盘" : "答卷逐题复盘"}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex flex-1 items-center justify-center py-20 text-xs text-text-secondary">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
            正在加载答卷明细...
          </div>
        ) : detail ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* 通栏成绩汇总与筛选条 */}
            <div className="shrink-0 space-y-2 border-b border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_48%,var(--ws-color-surface))] px-6 py-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                    <span className="text-lg font-bold leading-none text-primary">
                      {detail.earned_score}
                    </span>
                    <span className="text-text-tertiary">/ {detail.total_score} 分</span>
                  </div>
                  <span className="inline-flex items-center rounded-sm border border-[color-mix(in_srgb,var(--ws-color-primary)_26%,transparent)] bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-mono font-semibold tabular-nums text-primary">
                    得分率 {scorePct}%
                  </span>
                  <span className="font-mono tabular-nums text-text-secondary">
                    用时 {formatDurationLabel(detail.duration_seconds)}
                  </span>
                  {detail.submitted_at && (
                    <span
                      className="font-mono tabular-nums text-text-secondary"
                      title={
                        detail.started_at
                          ? `开考：${formatExamTimestamp(detail.started_at)} / 交卷：${formatExamTimestamp(detail.submitted_at)}`
                          : undefined
                      }
                    >
                      交卷 {formatExamTimestamp(detail.submitted_at)}
                    </span>
                  )}
                  <span className="font-mono tabular-nums text-text-tertiary">
                    共 {allItems.length} 题 · 失分 {wrongCount} 题
                  </span>
                </div>

                <div className="flex items-center gap-1.5" role="group" aria-label="复盘题目筛选">
                  <button
                    type="button"
                    onClick={() => setOnlyWrong(false)}
                    className={
                      "it-exam-filter-pill h-[var(--ws-control-height-sm)] font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-1" +
                      (!onlyWrong ? " it-exam-filter-pill-active" : "")
                    }
                  >
                    全部（{allItems.length}）
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyWrong(true)}
                    className={
                      "it-exam-filter-pill h-[var(--ws-control-height-sm)] font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-1" +
                      (onlyWrong ? " it-exam-filter-pill-active" : "")
                    }
                  >
                    仅看失分（{wrongCount}）
                  </button>
                </div>
              </div>
              {detail.ai_summary && (
                <p className="leading-relaxed text-text-secondary">{detail.ai_summary}</p>
              )}
            </div>

            {/* 逐题复盘正文区（无卡片外框套娃，纯发丝线分层） */}
            <div className="min-h-0 flex-1 overflow-y-auto px-6">
              {visibleItems.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-14 text-center text-sm text-text-tertiary">
                  <SproutSeedlingIllustration className="h-16 w-20" />
                  <span>本卷全部满分，没有失分题目！</span>
                </div>
              ) : (
                <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                  {visibleItems.map((it) => {
                    const ok = Boolean(it.grade?.is_correct);
                    const earned = it.grade?.earned_score ?? 0;
                    const isPartial = !ok && earned > 0;
                    const choiceOpts =
                      it.question.section_type === "choice" ? getChoiceOptions(it.question) : [];
                    const studentChoiceLabel =
                      typeof it.student_answer === "string"
                        ? it.student_answer.trim().toUpperCase()
                        : "";
                    const correctChoiceLabel =
                      it.grade?.correct_answer !== undefined && it.grade?.correct_answer !== null
                        ? String(it.grade.correct_answer).trim().toUpperCase()
                        : "";

                    const hasSubDetails = Boolean(
                      (it.grade?.blank_results && it.grade.blank_results.length > 0) ||
                        (it.grade?.step_results && it.grade.step_results.length > 0) ||
                        (it.grade?.sub_results && it.grade.sub_results.length > 0),
                    );

                    const scoreBadgeClass = ok
                      ? "border-[color-mix(in_srgb,var(--ws-color-success)_30%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                      : isPartial
                        ? "border-[color-mix(in_srgb,var(--ws-color-warning)_30%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                        : "border-[color-mix(in_srgb,var(--ws-color-error)_30%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive";

                    const feedbackBorderClass = ok
                      ? "border-l-[var(--ws-color-success)]"
                      : isPartial
                        ? "border-l-[var(--ws-color-warning)]"
                        : "border-l-[var(--ws-color-error)]";

                    return (
                      <article key={it.question.id + "-" + it.order} className="space-y-4 py-6">
                        {/* 层级 1：题头与得分 */}
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            {ok ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />
                            ) : (
                              <XCircle className="h-4 w-4 shrink-0 text-destructive" />
                            )}
                            <span className="font-mono text-xs font-semibold tabular-nums text-primary">
                              第 {it.order} 题
                            </span>
                            <h3 className="text-sm font-semibold leading-snug text-text-base">
                              {it.question.title}
                            </h3>
                            <span className="inline-flex items-center rounded-sm bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs text-text-secondary">
                              {getSectionLabel(it.question.section_type, it.question.question_type)}
                            </span>
                            {it.question.knowledge_tag && (
                              <span className="text-xs text-text-tertiary">{it.question.knowledge_tag}</span>
                            )}
                          </div>
                          <span
                            className={
                              "shrink-0 rounded-sm border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums " +
                              scoreBadgeClass
                            }
                          >
                            {earned} / {it.question.score} 分
                          </span>
                        </div>

                        {/* 层级 2：题干与选项 */}
                        <div className="space-y-3 pl-0 sm:pl-6">
                          <ExamStemView
                            stem={it.question.stem_md}
                            questionType={it.question.question_type}
                            options={choiceOpts.length >= 2 ? choiceOpts : undefined}
                            onPreviewImage={handleImagePreview}
                          />

                          {choiceOpts.length >= 2 && (
                            <ul className="space-y-1.5" onClick={handleRichHtmlClick}>
                              {choiceOpts.map((opt) => {
                                const label = opt.label.toUpperCase();
                                const isCorrectOpt = Boolean(correctChoiceLabel && correctChoiceLabel === label);
                                const isPickedWrong = Boolean(
                                  studentChoiceLabel === label && !isCorrectOpt && !ok,
                                );
                                const isPicked = studentChoiceLabel === label;

                                const rowClass = isCorrectOpt
                                  ? "bg-[var(--ws-color-success-soft)] text-text-base"
                                  : isPickedWrong
                                    ? "bg-[var(--ws-color-error-soft)] text-text-base"
                                    : "bg-[color-mix(in_srgb,var(--ws-color-surface-2)_44%,var(--ws-color-surface))] text-text-secondary";

                                const badgeClass = isCorrectOpt
                                  ? "bg-[var(--ws-color-success)] text-primary-foreground"
                                  : isPickedWrong
                                    ? "bg-destructive text-destructive-foreground"
                                    : "bg-surface text-text-secondary border border-[var(--ws-color-border)]";

                                return (
                                  <li
                                    key={opt.label}
                                    className={
                                      "flex items-start justify-between gap-3 rounded-md px-3.5 py-2.5 text-sm " +
                                      rowClass
                                    }
                                  >
                                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                      <span
                                        className={
                                          "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold " +
                                          badgeClass
                                        }
                                      >
                                        {opt.label}
                                      </span>
                                      <div
                                        className="it-exam-rich-html min-w-0 flex-1 leading-relaxed"
                                        dangerouslySetInnerHTML={{ __html: renderSafeHtml(opt.text) }}
                                      />
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5 text-xs font-medium">
                                      {isPicked && (
                                        <span className={isCorrectOpt ? "text-[var(--ws-color-success)]" : "text-destructive"}>
                                          你的选择
                                        </span>
                                      )}
                                      {isCorrectOpt && !isPicked && (
                                        <span className="text-[var(--ws-color-success)]">正确答案</span>
                                      )}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>

                        {/* 层级 3：作答对比、细分得分与解析（左侧细色条柔和区，零嵌套四边框） */}
                        <div className="pl-0 sm:pl-6">
                          <div
                            className={
                              "space-y-3 rounded-r-md border-l-2 bg-[color-mix(in_srgb,var(--ws-color-surface-2)_50%,var(--ws-color-surface))] px-4 py-3.5 text-xs " +
                              feedbackBorderClass
                            }
                          >
                            {!hasSubDetails && (
                              <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                                <div className="space-y-0.5">
                                  <div className="text-text-tertiary">学生作答</div>
                                  <div className="font-mono text-sm font-medium text-text-base break-words">
                                    {formatAnswerDisplay(it.student_answer)}
                                  </div>
                                </div>
                                {it.grade?.correct_answer !== undefined && it.grade?.correct_answer !== null && (
                                  <div className="space-y-0.5">
                                    <div className="text-text-tertiary">参考答案</div>
                                    <div className="font-mono text-sm font-medium text-[var(--ws-color-success)] break-words">
                                      {formatAnswerDisplay(it.grade.correct_answer)}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Python 填空逐空复盘 */}
                            {it.grade?.blank_results && it.grade.blank_results.length > 0 && (
                              <ul className="divide-y divide-[var(--ws-color-border-secondary)]">
                                {it.grade.blank_results.map((br) => (
                                  <li
                                    key={br.index}
                                    className="flex flex-wrap items-start justify-between gap-2 py-2 first:pt-0 last:pb-0"
                                  >
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono font-semibold text-primary">
                                          空位 {br.label || br.index}
                                        </span>
                                        <span className="text-text-tertiary">作答：</span>
                                        <code className="it-exam-inline-code">
                                          {br.student_value || "（未填）"}
                                        </code>
                                        {!br.is_correct && br.expected_values?.length > 0 && (
                                          <>
                                            <span className="text-text-tertiary">参考：</span>
                                            <code className="it-exam-inline-code">
                                              {br.expected_values.join(" / ")}
                                            </code>
                                          </>
                                        )}
                                      </div>
                                      {br.comment && (
                                        <div className="leading-relaxed text-text-secondary">{br.comment}</div>
                                      )}
                                    </div>
                                    <span
                                      className={
                                        "shrink-0 font-mono font-semibold tabular-nums " +
                                        (br.is_correct ? "text-[var(--ws-color-success)]" : "text-destructive")
                                      }
                                    >
                                      {br.earned_score} / {br.max_score} 分
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}

                            {/* Office 实操逐步骤复盘 */}
                            {it.grade?.step_results && it.grade.step_results.length > 0 && (
                              <div className="space-y-2">
                                <div className="text-text-secondary">
                                  <span className="text-text-tertiary">提交文件：</span>
                                  <span className="font-mono font-medium text-text-base">
                                    {formatAnswerDisplay(it.student_answer)}
                                  </span>
                                </div>
                                <ul className="divide-y divide-[var(--ws-color-border-secondary)] border-t border-[var(--ws-color-border-secondary)] pt-2">
                                  {it.grade.step_results.map((st) => (
                                    <li
                                      key={st.index}
                                      className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0"
                                    >
                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="font-medium text-text-base">
                                          <span className="mr-1.5 font-mono tabular-nums text-text-tertiary">
                                            步骤 {st.index}
                                          </span>
                                          {st.desc}
                                        </div>
                                        {st.comment && (
                                          <div className="leading-relaxed text-text-secondary">{st.comment}</div>
                                        )}
                                      </div>
                                      <span
                                        className={
                                          "shrink-0 font-mono font-semibold tabular-nums " +
                                          (st.is_correct ? "text-[var(--ws-color-success)]" : "text-destructive")
                                        }
                                      >
                                        {st.earned_score} / {st.max_score} 分
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {/* 综合大题逐小题复盘 */}
                            {it.grade?.sub_results && it.grade.sub_results.length > 0 && (
                              <ul className="divide-y divide-[var(--ws-color-border-secondary)]">
                                {it.grade.sub_results.map((sr) => (
                                  <li
                                    key={sr.sub_number}
                                    className="flex flex-wrap items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                                  >
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                        <span className="font-mono font-semibold tabular-nums text-primary">
                                          第 {sr.sub_number} 小题
                                        </span>
                                        <span>
                                          <span className="text-text-tertiary">作答：</span>
                                          <span className="font-mono font-medium text-text-base">
                                            {formatAnswerDisplay(sr.student_answer)}
                                          </span>
                                        </span>
                                        {!sr.is_correct && sr.correct_answer !== undefined && sr.correct_answer !== null && (
                                          <span>
                                            <span className="text-text-tertiary">参考：</span>
                                            <span className="font-mono font-medium text-[var(--ws-color-success)]">
                                              {formatAnswerDisplay(sr.correct_answer)}
                                            </span>
                                          </span>
                                        )}
                                      </div>
                                      {sr.explanation && (
                                        <div className="leading-relaxed text-text-secondary">
                                          {sr.explanation}
                                        </div>
                                      )}
                                    </div>
                                    <span
                                      className={
                                        "shrink-0 font-mono font-semibold tabular-nums " +
                                        (sr.is_correct ? "text-[var(--ws-color-success)]" : "text-destructive")
                                      }
                                    >
                                      {sr.earned_score} / {sr.max_score} 分
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}

                            {it.grade?.feedback && (
                              <div className="leading-relaxed text-text-secondary">
                                <span className="font-medium text-text-tertiary">判分点评：</span>
                                {it.grade.feedback}
                              </div>
                            )}

                            {it.question.analysis_md && (
                              <div className="space-y-1 border-t border-[var(--ws-color-border-secondary)] pt-2.5">
                                <div className="font-medium text-text-tertiary">标准解析</div>
                                <div
                                  className="it-exam-rich-html text-sm leading-[1.8] text-text-secondary"
                                  onClick={handleRichHtmlClick}
                                  dangerouslySetInnerHTML={{ __html: renderSafeHtml(it.question.analysis_md) }}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : null}

        <DialogFooter className="shrink-0 flex-row items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-surface px-6 py-3.5 sm:justify-between">
          <span className="font-mono text-xs tabular-nums text-text-tertiary">
            {detail ? "当前显示 " + visibleItems.length + " / " + allItems.length + " 题" : ""}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-[var(--ws-control-height)] px-4 text-xs shadow-none"
            onClick={onClose}
          >
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AttemptReviewDialog;
