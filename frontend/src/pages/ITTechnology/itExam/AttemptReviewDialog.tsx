import React, { useMemo, useState } from "react";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { AttemptDetailResponse } from "@/services/it/exam";
import { formatDurationLabel, getSectionLabel, renderSafeHtml } from "./utils";

interface AttemptReviewDialogProps {
  open: boolean;
  loading: boolean;
  detail: AttemptDetailResponse | null;
  onClose: () => void;
  onPreviewImage?: (src: string) => void;
}

function formatAnswerDisplay(val: unknown): string {
  if (val === null || val === undefined || val === "") return "（未作答）";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") return String(val);
  if (Array.isArray(val)) return val.join(" / ");
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("uploaded_filename" in obj) return "已上传文件：" + String(obj.uploaded_filename);
    return Object.entries(obj)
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

  const visibleItems = useMemo(() => {
    const items = detail?.items || [];
    if (!onlyWrong) return items;
    return items.filter((it) => !it.grade?.is_correct);
  }, [detail?.items, onlyWrong]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[86vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-base">
            {detail ? detail.title + " · 逐题复盘" : "答卷逐题复盘"}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-text-secondary">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
            正在加载答卷明细...
          </div>
        ) : detail ? (
          <div className="flex min-h-0 flex-1 flex-col space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-base text-primary">
                  {detail.earned_score} / {detail.total_score} 分
                </span>
                <span className="text-text-secondary">用时 {formatDurationLabel(detail.duration_seconds)}</span>
                {detail.ai_summary && <span className="text-text-secondary">{detail.ai_summary}</span>}
              </div>
              <Button
                size="sm"
                variant={onlyWrong ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => setOnlyWrong((v) => !v)}
              >
                {onlyWrong ? "正在只看错题" : "仅看失分题"}
              </Button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              {visibleItems.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-tertiary">本卷全部满分，没有失分题目！</div>
              ) : (
                visibleItems.map((it) => {
                  const ok = Boolean(it.grade?.is_correct);
                  return (
                    <div
                      key={it.question.id + "-" + it.order}
                      className="rounded-lg border border-border-secondary bg-surface p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-text-base">
                          {ok ? (
                            <CheckCircle2 className="h-4 w-4 text-[var(--ws-color-success)]" />
                          ) : (
                            <XCircle className="h-4 w-4 text-destructive" />
                          )}
                          <span>
                            第 {it.order} 题 · {it.question.title}
                          </span>
                          <span className="rounded bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-normal text-primary">
                            {getSectionLabel(it.question.section_type, it.question.question_type)}
                          </span>
                        </div>
                        <span className={"font-bold " + (ok ? "text-[var(--ws-color-success)]" : "text-destructive")}>
                          {it.grade?.earned_score ?? 0} / {it.question.score} 分
                        </span>
                      </div>

                      <div
                        className="it-exam-rich-html text-xs text-text-secondary"
                        onClick={(e) => {
                          const target = e.target as HTMLElement;
                          if (target.tagName === "IMG" && (target as HTMLImageElement).src && onPreviewImage) {
                            onPreviewImage((target as HTMLImageElement).src);
                          }
                        }}
                        dangerouslySetInnerHTML={{ __html: renderSafeHtml(it.question.stem_md) }}
                      />

                      <div className="rounded-md bg-[var(--ws-color-workspace-muted)] p-2.5 space-y-1">
                        <div>
                          <span className="text-text-tertiary">学生作答：</span>
                          <span className="font-medium text-text-base">{formatAnswerDisplay(it.student_answer)}</span>
                        </div>
                        {it.grade?.feedback && (
                          <div>
                            <span className="text-text-tertiary">判分点评：</span>
                            <span className="text-text-secondary">{it.grade.feedback}</span>
                          </div>
                        )}
                        {it.question.analysis_md && (
                          <div className="border-t border-border-secondary pt-1.5">
                            <span className="text-text-tertiary">标准解析：</span>
                            <div
                              className="it-exam-rich-html mt-0.5 text-text-secondary"
                              dangerouslySetInnerHTML={{ __html: renderSafeHtml(it.question.analysis_md) }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};

export default AttemptReviewDialog;
