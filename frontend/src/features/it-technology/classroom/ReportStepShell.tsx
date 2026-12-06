import React, { useState } from "react";
import { Award, CheckCircle2, ChevronDown, Copy, Maximize2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { copyTextSafe } from "./clipboard";
import type {
  ClassroomQuizQuestion,
  ClassroomReportDraft,
  LessonCompletionEvidence,
  LessonStepKey,
  ReportMetricCard,
} from "./types";

interface ReportStepShellProps {
  courseBadge: string;
  lessonTitle: string;
  cards: ReportMetricCard[];
  sectionLabels: [string, string, string];
  sectionPlaceholders: [string, string, string];
  draft: ClassroomReportDraft;
  onChangeDraft: (next: ClassroomReportDraft) => void;
  onGenerateAutoDraft: () => ClassroomReportDraft;
  quizQuestions: ClassroomQuizQuestion[];
  quizAnswers: Record<string, string>;
  onSelectQuizAnswer: (qid: string, optionKey: string) => void;
  lessonCompleted: boolean;
  onMarkLessonComplete: (evidence?: LessonCompletionEvidence) => void;
  onJumpStep?: (step: LessonStepKey, subTab?: string) => void;
}

export const ReportStepShell: React.FC<ReportStepShellProps> = ({
  courseBadge,
  lessonTitle,
  cards,
  sectionLabels,
  sectionPlaceholders,
  draft,
  onChangeDraft,
  onGenerateAutoDraft,
  quizQuestions,
  quizAnswers,
  onSelectQuizAnswer,
  lessonCompleted,
  onMarkLessonComplete,
  onJumpStep,
}) => {
  const [presentOpen, setPresentOpen] = useState(false);

  const hasQuiz = quizQuestions.length > 0;
  const quizCorrect = quizQuestions.filter((q) => quizAnswers[q.id] === q.answer).length;

  const handleAutoDraft = () => {
    const next = onGenerateAutoDraft();
    onChangeDraft(next);
    showMessage.success("已回填最新实测数据框架，请结合数据独立写出你们小组的结论！");
  };

  const handleCopyMarkdown = () => {
    const md = [
      `# ${lessonTitle} · 小组汇报`,
      `- **汇报小组**：${draft.groupName || "探究小组"}${draft.members ? `（${draft.members}）` : ""}`,
      "",
      `## 1. ${sectionLabels[0]}`,
      draft.section1 || "（待补充）",
      "",
      `## 2. ${sectionLabels[1]}`,
      draft.section2 || "（待补充）",
      "",
      `## 3. ${sectionLabels[2]}`,
      draft.section3 || "（待补充）",
    ].join("\n");

    void copyTextSafe(md).then((ok) => {
      if (ok) {
        showMessage.success("已复制 Markdown 格式小组汇报稿");
      } else {
        showMessage.warning("当前浏览器限制自动复制，可使用大屏汇报展示或手动全选复制");
      }
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-5">
        <div className="space-y-1">
          <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
            05 · 小组汇报（约 8 分钟）
          </span>
          <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
            整理本课实测数据，独立写出小组结论并上台汇报
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleCopyMarkdown}
            className="h-8 gap-1.5 px-3 text-xs"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>复制汇报稿</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setPresentOpen(true)}
            className="h-8 gap-1.5 px-3.5 text-xs"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>一键大屏汇报</span>
          </Button>
        </div>
      </header>

      {/* 4 项课堂战绩卡片 */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4"
          >
            <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-secondary)]">
              <span>{card.label}</span>
              {card.jumpLabel && card.jumpStep && onJumpStep && (
                <button
                  type="button"
                  onClick={() => onJumpStep(card.jumpStep!, card.jumpSubTab)}
                  className="font-medium text-[var(--ws-color-primary)] hover:underline"
                >
                  {card.jumpLabel}
                </button>
              )}
            </div>
            <div
              className={cn(
                "mt-1 font-mono text-xl font-bold tabular-nums",
                card.highlight ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text)]",
              )}
            >
              {card.value}
            </div>
            <div className="mt-0.5 truncate text-xs text-[var(--ws-color-text-secondary)]">
              {card.sub}
            </div>
          </div>
        ))}
      </section>

      {/* 小组发言提纲 */}
      <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">小组汇报提纲</h3>
            <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
              引用本组实测数据，简明陈述发现与决策理由。
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleAutoDraft}
            className="h-8 gap-1.5 px-3 text-xs"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>回填实测数据框架</span>
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="text-[var(--ws-color-text-secondary)]">小组名称</span>
            <input
              type="text"
              value={draft.groupName}
              onChange={(e) => onChangeDraft({ ...draft, groupName: e.target.value })}
              placeholder="例如：第 2 探究小组"
              className="h-9 w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 text-xs"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[var(--ws-color-text-secondary)]">汇报成员</span>
            <input
              type="text"
              value={draft.members}
              onChange={(e) => onChangeDraft({ ...draft, members: e.target.value })}
              placeholder="例如：张三、李四、王五"
              className="h-9 w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 text-xs"
            />
          </label>
        </div>

        <div className="space-y-3">
          {(
            [
              { key: "section1", label: sectionLabels[0], placeholder: sectionPlaceholders[0] },
              { key: "section2", label: sectionLabels[1], placeholder: sectionPlaceholders[1] },
              { key: "section3", label: sectionLabels[2], placeholder: sectionPlaceholders[2] },
            ] as const
          ).map((item, idx) => (
            <label key={item.key} className="block space-y-1 text-xs">
              <span className="font-medium text-[var(--ws-color-text)]">
                {idx + 1}. {item.label}
              </span>
              <textarea
                rows={2}
                value={draft[item.key]}
                onChange={(e) => onChangeDraft({ ...draft, [item.key]: e.target.value })}
                placeholder={item.placeholder}
                className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5 text-xs leading-relaxed"
              />
            </label>
          ))}
        </div>
      </section>

      {/* 直接完成实验打卡条（不再被 5 题微检验卡住） */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-4">
        <div className="space-y-0.5">
          <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
            实验数据与结论整理完成后，可直接点亮本课进度
          </h3>
          <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
            可点击上方「一键大屏汇报」展示结果，或点击顶部「学生任务单」导出 Word 实验单留档。
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant={lessonCompleted ? "outline" : "default"}
          onClick={() =>
            onMarkLessonComplete({
              quizCorrect,
              quizTotal: quizQuestions.length,
              quizAnswers,
            })
          }
          className="h-9 gap-1.5 px-4 text-xs font-semibold"
        >
          {lessonCompleted ? (
            <>
              <CheckCircle2 className="h-4 w-4 text-[var(--ws-color-success)]" />
              <span>本课已点亮完成</span>
            </>
          ) : (
            <>
              <Award className="h-4 w-4" />
              <span>完成本课并同步进度</span>
            </>
          )}
        </Button>
      </section>

      {/* 可选拓展自测：默认收起，不干扰实验汇报，也不阻塞本课通关 */}
      {hasQuiz && (
        <details className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-3.5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]">
            <span>
              选做自测 · 当堂微检验（{quizQuestions.length} 题 · 已答对 {quizCorrect}/{quizQuestions.length}，默认折叠不计入通关门槛）
            </span>
            <ChevronDown className="h-4 w-4 shrink-0" />
          </summary>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {quizQuestions.map((q, idx) => {
              const chosen = quizAnswers[q.id];
              const isRight = chosen === q.answer;
              return (
                <div
                  key={q.id}
                  className="space-y-2.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-xs"
                >
                  <div className="font-semibold leading-relaxed text-[var(--ws-color-text)]">
                    {idx + 1}. {q.prompt}
                  </div>
                  <div className="space-y-1.5">
                    {q.options.map((opt) => {
                      const selected = chosen === opt.key;
                      const showRight = Boolean(chosen) && opt.key === q.answer;
                      const showWrong = selected && opt.key !== q.answer;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          data-quiz-option
                          data-question-id={q.id}
                          aria-pressed={selected}
                          onClick={() => onSelectQuizAnswer(q.id, opt.key)}
                          className={cn(
                            "flex w-full items-start gap-2 rounded-md border px-3 py-2 text-left transition-colors",
                            showRight
                              ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-text)]"
                              : showWrong
                                ? "border-red-400 bg-red-50 text-red-700"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]",
                          )}
                        >
                          <span className="font-mono font-bold">{opt.key}.</span>
                          <span>{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                  {chosen && (
                    <p
                      className={cn(
                        "m-0 rounded px-2.5 py-1.5 leading-relaxed",
                        isRight ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900",
                      )}
                    >
                      {isRight ? "答对了！" : `正确答案是 ${q.answer}。`}
                      {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      )}

      {/* 大屏汇报弹窗 */}
      <Dialog open={presentOpen} onOpenChange={setPresentOpen}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] max-w-4xl overflow-y-auto bg-[var(--ws-color-surface)] p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-4 pr-8">
            <div>
              <span className="text-xs font-semibold text-[var(--ws-color-primary)]">
                {courseBadge}
              </span>
              <DialogTitle className="mt-1 text-2xl font-bold text-[var(--ws-color-text)]">
                {draft.groupName || "探究小组"} · {lessonTitle}
              </DialogTitle>
            </div>
            {draft.members && (
              <span className="rounded bg-[var(--ws-color-surface-2)] px-3 py-1 text-sm text-[var(--ws-color-text-secondary)]">
                汇报成员：{draft.members}
              </span>
            )}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            {cards.map((c) => (
              <div
                key={c.label}
                className={cn(
                  "rounded-lg p-3.5",
                  c.highlight ? "bg-[var(--ws-color-primary-soft)]" : "bg-[var(--ws-color-surface-2)]",
                )}
              >
                <div
                  className={cn(
                    "text-xs",
                    c.highlight ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text-secondary)]",
                  )}
                >
                  {c.label}
                </div>
                <div
                  className={cn(
                    "mt-1 font-mono text-2xl font-bold tabular-nums",
                    c.highlight ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text)]",
                  )}
                >
                  {c.value}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 space-y-4">
            {(
              [
                { label: `1. ${sectionLabels[0]}`, text: draft.section1 },
                { label: `2. ${sectionLabels[1]}`, text: draft.section2 },
                { label: `3. ${sectionLabels[2]}`, text: draft.section3 },
              ] as const
            ).map((blk) => (
              <div key={blk.label} className="rounded-lg border border-[var(--ws-color-border-secondary)] p-4">
                <div className="text-sm font-semibold text-[var(--ws-color-primary)]">{blk.label}</div>
                <p className="mt-1.5 m-0 text-base leading-relaxed text-[var(--ws-color-text)]">
                  {blk.text || "（发言人现场口述补充）"}
                </p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
