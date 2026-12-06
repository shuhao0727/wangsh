import React from "react";
import { CheckCircle2, ChevronDown, Clock, Loader2, UserCheck, XCircle } from "lucide-react";
import EmptyState from "@components/Common/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AnswerDetailResponse, SessionResultResponse } from "@services/assessment";
import {
  formatDateTime,
  formatDuration,
  parseAnswerOptions,
  questionTypeLabelMap,
  type StudentDialogMeta,
} from "./statisticsHelpers";
import { StatusTag } from "./SessionStatusTag";

interface StudentAnswerDetailDialogProps {
  open: boolean;
  onClose: () => void;
  pageTitle: string;
  studentMeta: StudentDialogMeta | null;
  data: SessionResultResponse | undefined;
  isFetching: boolean;
  isError: boolean;
  onRetry: () => void;
  detailAnswers: AnswerDetailResponse[];
  visibleDetailAnswers: AnswerDetailResponse[];
  detailCorrectCount: number;
  detailWrongCount: number;
  detailOnlyWrong: boolean;
  onToggleOnlyWrong: () => void;
  expandedAnswerIds: number[];
  allVisibleExpanded: boolean;
  onToggleAllVisible: () => void;
  onToggleAnswerExpand: (answerId: number) => void;
}

export const StudentAnswerDetailDialog: React.FC<StudentAnswerDetailDialogProps> = ({
  open,
  onClose,
  pageTitle,
  studentMeta,
  data,
  isFetching,
  isError,
  onRetry,
  detailAnswers,
  visibleDetailAnswers,
  detailCorrectCount,
  detailWrongCount,
  detailOnlyWrong,
  onToggleOnlyWrong,
  expandedAnswerIds,
  allVisibleExpanded,
  onToggleAllVisible,
  onToggleAnswerExpand,
}) => (
  <Dialog
    open={open}
    onOpenChange={(next) => {
      if (!next) onClose();
    }}
  >
    <DialogContent className="flex max-h-[86vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
      <DialogHeader className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-6 py-4 pr-12 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="text-base font-semibold text-text-base">
            答题详情
          </DialogTitle>
          {studentMeta?.userName ? (
            <Badge variant="primary" className="gap-1 font-medium">
              <UserCheck className="h-3 w-3" />
              {studentMeta.userName}
            </Badge>
          ) : null}
          {studentMeta?.className ? (
            <Badge variant="neutral" className="font-normal">
              {studentMeta.className}
            </Badge>
          ) : null}
          {data ? <StatusTag status={data.status} /> : null}
        </div>
        <DialogDescription className="mt-1 text-xs text-text-tertiary">
          {data?.config_title || pageTitle}
        </DialogDescription>
      </DialogHeader>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        {isFetching && !data ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-text-tertiary">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <span>正在加载作答详情…</span>
          </div>
        ) : isError && !data ? (
          <div className="py-12 text-center text-sm text-text-tertiary">
            <p className="m-0">加载作答详情失败</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
              重试
            </Button>
          </div>
        ) : data ? (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
              <dl className="grid grid-cols-2 gap-px bg-[var(--ws-color-border-secondary)] sm:grid-cols-4">
                <div className="bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                  <dt className="text-xs text-text-tertiary">作答得分</dt>
                  <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-text-base">
                    {data.earned_score ?? "—"}
                    <span className="text-xs font-normal text-text-tertiary">
                      {" "}
                      / {data.total_score} 分
                    </span>
                  </dd>
                </div>
                <div className="bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                  <dt className="text-xs text-text-tertiary">对错统计</dt>
                  <dd className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 font-mono text-xs tabular-nums">
                    <span className="whitespace-nowrap font-semibold text-success">
                      对 {detailCorrectCount}
                    </span>
                    <span className="text-text-tertiary">/</span>
                    <span className="whitespace-nowrap font-semibold text-destructive">
                      错 {detailWrongCount}
                    </span>
                    <span className="whitespace-nowrap text-text-tertiary">
                      共 {detailAnswers.length} 题
                    </span>
                  </dd>
                </div>
                <div className="bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                  <dt className="flex items-center gap-1 text-xs text-text-tertiary">
                    <Clock className="h-3 w-3" />
                    作答用时
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-medium tabular-nums text-text-base">
                    {formatDuration(data.started_at, data.submitted_at)}
                  </dd>
                </div>
                <div className="bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
                  <dt className="text-xs text-text-tertiary">提交时间</dt>
                  <dd className="mt-1 whitespace-nowrap font-mono text-xs font-medium tabular-nums text-text-secondary">
                    {formatDateTime(data.submitted_at)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-text-secondary">
                  作答明细
                </span>
                {detailWrongCount > 0 ? (
                  <button
                    type="button"
                    onClick={onToggleOnlyWrong}
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                      detailOnlyWrong
                        ? "border-destructive bg-error-soft text-destructive"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-secondary hover:text-text-base"
                    }`}
                  >
                    仅看错题（{detailWrongCount}）
                  </button>
                ) : null}
              </div>
              {visibleDetailAnswers.length > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs text-text-secondary hover:text-text-base"
                  onClick={onToggleAllVisible}
                >
                  {allVisibleExpanded ? "全部收起" : "全部展开"}
                </Button>
              ) : null}
            </div>

            {visibleDetailAnswers.length === 0 ? (
              <EmptyState description="当前条件下暂无题目记录" />
            ) : (
              <div className="space-y-2.5">
                {visibleDetailAnswers.map((answer: AnswerDetailResponse) => {
                  const originalIndex = detailAnswers.findIndex(
                    (item) => item.id === answer.id,
                  );
                  const isExpanded = expandedAnswerIds.includes(answer.id);
                  const parsedOptions = parseAnswerOptions(answer.options);
                  const accentClass =
                    answer.is_correct === true
                      ? "border-l-success"
                      : answer.is_correct === false
                        ? "border-l-destructive"
                        : "border-l-[var(--ws-color-border-strong)]";

                  return (
                    <article
                      key={answer.id}
                      className={`overflow-hidden rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] border-l-2 bg-[var(--ws-color-surface)] ${accentClass}`}
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => onToggleAnswerExpand(answer.id)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--ws-color-hover-bg)]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-text-base">
                            第 {originalIndex + 1} 题
                          </span>
                          <Badge variant="neutral" className="shrink-0 font-normal">
                            {questionTypeLabelMap[answer.question_type] ?? answer.question_type}
                          </Badge>
                          {answer.is_correct === true ? (
                            <Badge variant="success" className="shrink-0 gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              正确
                            </Badge>
                          ) : answer.is_correct === false ? (
                            <Badge variant="danger" className="shrink-0 gap-1">
                              <XCircle className="h-3 w-3" />
                              错误
                            </Badge>
                          ) : (
                            <Badge variant="warning" className="shrink-0">
                              待评
                            </Badge>
                          )}
                          {!isExpanded ? (
                            <span className="min-w-0 truncate text-xs text-text-tertiary">
                              {answer.content}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {answer.earned_score != null ? (
                            <span className="font-mono text-xs font-medium tabular-nums text-text-secondary">
                              {answer.earned_score}/{answer.max_score} 分
                            </span>
                          ) : null}
                          <ChevronDown
                            className={`h-4 w-4 text-text-tertiary transition-transform ${isExpanded ? "rotate-180" : ""}`}
                          />
                        </div>
                      </button>

                      {isExpanded ? (
                        <div className="space-y-3 border-t border-[var(--ws-color-border-secondary)] px-4 py-3 text-sm">
                          <div>
                            <div className="mb-1 text-xs font-medium text-text-tertiary">
                              题干内容
                            </div>
                            <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-base">
                              {answer.content}
                            </div>
                          </div>

                          {answer.options ? (
                            <div>
                              <div className="mb-1.5 text-xs font-medium text-text-tertiary">
                                题目选项
                              </div>
                              {parsedOptions && parsedOptions.length > 0 ? (
                                <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                  {parsedOptions.map((opt, optIdx) => (
                                    <li
                                      key={opt.key ?? String(optIdx)}
                                      className="flex items-start gap-2 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs leading-relaxed text-text-secondary"
                                    >
                                      {opt.key ? (
                                        <span className="shrink-0 font-mono font-semibold text-text-base">
                                          {opt.key}.
                                        </span>
                                      ) : null}
                                      <span className="min-w-0 whitespace-pre-wrap break-words">
                                        {opt.text}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <div className="whitespace-pre-wrap break-words rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs leading-relaxed text-text-secondary">
                                  {answer.options}
                                </div>
                              )}
                            </div>
                          ) : null}

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <div
                              className={`rounded-[var(--ws-radius-sm)] border px-3 py-2 ${
                                answer.is_correct === false
                                  ? "border-[color-mix(in_srgb,var(--ws-color-error)_24%,transparent)] bg-error-soft"
                                  : answer.is_correct === true
                                    ? "border-[color-mix(in_srgb,var(--ws-color-success)_24%,transparent)] bg-success-soft"
                                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]"
                              }`}
                            >
                              <div className="mb-1 text-xs font-medium text-text-tertiary">
                                学生答案
                              </div>
                              <div className="whitespace-pre-wrap break-words font-mono text-sm leading-relaxed text-text-base">
                                {answer.student_answer || "（未作答）"}
                              </div>
                            </div>

                            <div className="rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2">
                              <div className="mb-1 text-xs font-medium text-text-tertiary">
                                正确答案
                              </div>
                              <div className="whitespace-pre-wrap break-words font-mono text-sm leading-relaxed text-text-base">
                                {answer.correct_answer || "—"}
                              </div>
                            </div>
                          </div>

                          {answer.explanation ? (
                            <div className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs leading-relaxed text-text-secondary">
                              <span className="font-semibold text-text-base">题目解析：</span>
                              <span className="whitespace-pre-wrap break-words">
                                {answer.explanation}
                              </span>
                            </div>
                          ) : null}

                          {answer.ai_feedback ? (
                            <div className="rounded-[var(--ws-radius-sm)] border-l-2 border-l-primary bg-primary-soft px-3 py-2 text-xs leading-relaxed text-text-base">
                              <span className="font-semibold text-primary">AI 批改反馈：</span>
                              <span className="whitespace-pre-wrap break-words">
                                {answer.ai_feedback}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </DialogContent>
  </Dialog>
);
