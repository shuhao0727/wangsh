import React, { useEffect, useState } from "react";
import {
  CheckSquare,
  FileDown,
  FileText,
  Loader2,
  Sparkles,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  hasLiveWorksheetProgress,
  type LessonWorksheetLiveData,
  type LessonWorksheetTemplate,
  type WorksheetDownloadMode,
} from "./worksheetTypes";

interface WorksheetPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: LessonWorksheetTemplate;
  liveData?: LessonWorksheetLiveData;
}

export const WorksheetPreviewDialog: React.FC<WorksheetPreviewDialogProps> = ({
  open,
  onOpenChange,
  template,
  liveData,
}) => {
  const [mode, setMode] = useState<WorksheetDownloadMode>(() =>
    hasLiveWorksheetProgress(liveData) ? "filled" : "blank",
  );
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(hasLiveWorksheetProgress(liveData) ? "filled" : "blank");
    }
  }, [open, liveData]);

  const hasProgress = hasLiveWorksheetProgress(liveData);
  const passedSet = new Set(mode === "filled" && liveData ? liveData.passedPythonLevels : []);
  const quizTotal = liveData?.quizTotal ?? 5;
  const quizAnswered = liveData?.quizAnswered ?? 0;
  const quizCorrect = liveData?.quizCorrect ?? 0;

  const progressSummaryText = hasProgress
    ? quizTotal > 0
      ? `已同步：Python ${liveData?.passedPythonLevels.length ?? 0}/3 关 · 微检验 ${quizAnswered}/${quizTotal} 题`
      : `已同步：本组实验数据与课堂汇报记录`
    : "尚未填写草稿，仍可带入当前实测记录";

  const handleDownloadDocx = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { downloadLessonWorksheetDocx } = await import("./worksheetDocx");
      const filename = downloadLessonWorksheetDocx(template, mode, liveData);
      showMessage.success(`已生成并下载 Word 任务单：${filename}`);
    } catch {
      showMessage.error("生成 Word 任务单失败，请稍后重试");
    } finally {
      setDownloading(false);
    }
  };

  const todayDisplay = mode === "filled" ? new Date().toISOString().slice(0, 10) : "";
  const draftValues = [
    mode === "filled" ? liveData?.draft.section1.trim() ?? "" : "",
    mode === "filled" ? liveData?.draft.section2.trim() ?? "" : "",
    mode === "filled" ? liveData?.draft.section3.trim() ?? "" : "",
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-4xl flex-col gap-0 overflow-hidden bg-[var(--ws-color-surface)] p-0">
        {/* 顶部固定标题与模式切换/下载条 */}
        <div className="shrink-0 space-y-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-4">
          <div className="pr-10">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--ws-color-primary)]">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span>
                {template.courseTitle} · 第 {template.lessonNumber} 课 · 学生学习任务单（A4 可打印 / WPS 直接填写）
              </span>
            </div>
            <DialogTitle className="mt-1 text-lg font-bold text-[var(--ws-color-text)]">
              {template.lessonTitle}
            </DialogTitle>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="选择任务单版本"
                className="inline-flex rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={mode === "blank"}
                  onClick={() => setMode("blank")}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                    mode === "blank"
                      ? "bg-[var(--ws-color-surface)] font-semibold text-[var(--ws-color-primary)] shadow-sm"
                      : "text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                  )}
                >
                  空白任务单
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "filled"}
                  onClick={() => setMode("filled")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                    mode === "filled"
                      ? "bg-[var(--ws-color-surface)] font-semibold text-[var(--ws-color-primary)] shadow-sm"
                      : "text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                  )}
                >
                  <Sparkles className="h-3 w-3" />
                  <span>带本堂实验记录版</span>
                </button>
              </div>

              <span className="rounded-md bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)]">
                {progressSummaryText}
              </span>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={downloading}
              onClick={() => void handleDownloadDocx()}
              className="h-9 gap-1.5 px-4 text-xs font-semibold"
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5" />
              )}
              <span>{downloading ? "正在生成 Word..." : "下载 Word (.docx)"}</span>
            </Button>
          </div>
        </div>

        {/* 可滚动 A4 任务单预览纸张 */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--ws-color-bg)] p-4 sm:p-6">
          <div className="mx-auto max-w-3xl space-y-6 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 shadow-sm sm:p-8">
            {/* 文档头 */}
            <div className="space-y-2 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ws-color-primary)]">
                <span className="font-mono font-semibold">
                  {template.courseTitle} · 第 {template.lessonNumber} 课（{template.durationMinutes} 分钟）
                </span>
                <span className="rounded bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-semibold">
                  {mode === "filled" ? "本堂实验记录版" : "空白任务单"}
                </span>
              </div>
              <h2 className="m-0 text-xl font-bold text-[var(--ws-color-text)]">
                学生学习任务单：{template.lessonTitle}
              </h2>
            </div>

            {/* 班级小组信息表 */}
            <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4">
                <div className="border-b border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 font-semibold text-[var(--ws-color-text-secondary)]">
                  班 级
                </div>
                <div className="border-b border-[var(--ws-color-border-secondary)] px-3 py-2 text-[var(--ws-color-text)] sm:border-r">
                  {" "}
                </div>
                <div className="border-b border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 font-semibold text-[var(--ws-color-text-secondary)]">
                  小组名称
                </div>
                <div className="border-b border-[var(--ws-color-border-secondary)] px-3 py-2 font-medium text-[var(--ws-color-text)]">
                  {mode === "filled" ? liveData?.draft.groupName.trim() || "" : ""}
                </div>
                <div className="border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 font-semibold text-[var(--ws-color-text-secondary)]">
                  小组成员
                </div>
                <div className="border-[var(--ws-color-border-secondary)] px-3 py-2 text-[var(--ws-color-text)] sm:border-r">
                  {mode === "filled" ? liveData?.draft.members.trim() || "" : ""}
                </div>
                <div className="border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 font-semibold text-[var(--ws-color-text-secondary)]">
                  日 期
                </div>
                <div className="px-3 py-2 font-mono text-[var(--ws-color-text)]">{todayDisplay}</div>
              </div>
            </div>

            {/* 学习目标 */}
            <div className="rounded-md border border-[var(--ws-color-border-secondary)] border-l-4 border-l-[var(--ws-color-primary)] bg-[var(--ws-color-surface-2)] px-4 py-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
              <span className="font-semibold text-[var(--ws-color-primary)]">本课核心认知目标：</span>
              {template.coreGoal}
            </div>

            {/* 任务一 */}
            <section className="space-y-2">
              <h3 className="m-0 border-b border-[var(--ws-color-primary)] pb-1 text-sm font-bold text-[var(--ws-color-primary)]">
                任务一 · {template.step1Intro.title}
              </h3>
              <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text)]">
                {template.step1Intro.prompt}
              </p>
              <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                填写提示：{template.step1Intro.recordHint}
              </p>
              <div className="min-h-14 rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] px-3 py-2 text-xs text-[var(--ws-color-text-tertiary)]">
                我的课前猜想与对比记录：
              </div>
            </section>

            {/* 任务二 */}
            <section className="space-y-2.5">
              <h3 className="m-0 border-b border-[var(--ws-color-primary)] pb-1 text-sm font-bold text-[var(--ws-color-primary)]">
                任务二 · {template.step2Explore.title}
              </h3>
              <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text)]">
                {template.step2Explore.guide}
              </p>
              <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                表 1：{template.step2Explore.table.title}
              </div>
              <div className="overflow-x-auto rounded-md border border-[var(--ws-color-border-secondary)]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
                      {template.step2Explore.table.columns.map((col) => (
                        <th
                          key={col}
                          className="border-b border-r border-[var(--ws-color-border-secondary)] px-3 py-2 font-semibold last:border-r-0"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {template.step2Explore.table.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-[var(--ws-color-border-secondary)] last:border-b-0">
                        {template.step2Explore.table.columns.map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className={cn(
                              "border-r border-[var(--ws-color-border-secondary)] px-3 py-2.5 align-middle last:border-r-0",
                              cIdx === 0 && row[cIdx]?.trim()
                                ? "font-medium text-[var(--ws-color-text)]"
                                : "text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {row[cIdx] ?? ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {template.step2Explore.table.note && (
                <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                  说明：{template.step2Explore.table.note}
                </p>
              )}
            </section>

            {/* 任务三 */}
            <section className="space-y-3">
              <h3 className="m-0 border-b border-[var(--ws-color-primary)] pb-1 text-sm font-bold text-[var(--ws-color-primary)]">
                任务三 · {template.step3Theory.title}
              </h3>
              {template.step3Theory.prompts.map((item, idx) => (
                <div key={item.label} className="space-y-1.5 text-xs">
                  <div className="font-semibold text-[var(--ws-color-text)]">
                    {idx + 1}. {item.label}
                  </div>
                  {item.hint && (
                    <div className="text-[var(--ws-color-text-secondary)]">提示：{item.hint}</div>
                  )}
                  <div className="min-h-12 rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] px-3 py-2" />
                </div>
              ))}
            </section>

            {/* 任务四 */}
            <section className="space-y-3">
              <h3 className="m-0 border-b border-[var(--ws-color-primary)] pb-1 text-sm font-bold text-[var(--ws-color-primary)]">
                任务四 · {template.step4Experiment.title}
              </h3>
              <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text)]">
                {template.step4Experiment.guide}
              </p>

              {template.step4Experiment.table && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                    表 2：{template.step4Experiment.table.title}
                  </div>
                  <div className="overflow-x-auto rounded-md border border-[var(--ws-color-border-secondary)]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
                          {template.step4Experiment.table.columns.map((col) => (
                            <th
                              key={col}
                              className="border-b border-r border-[var(--ws-color-border-secondary)] px-3 py-2 font-semibold last:border-r-0"
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {template.step4Experiment.table.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="border-b border-[var(--ws-color-border-secondary)] last:border-b-0"
                          >
                            {template.step4Experiment.table!.columns.map((_, cIdx) => (
                              <td
                                key={cIdx}
                                className="border-r border-[var(--ws-color-border-secondary)] px-3 py-2.5 last:border-r-0"
                              >
                                {row[cIdx] ?? ""}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {template.step4Experiment.table.note && (
                    <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                      说明：{template.step4Experiment.table.note}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1 text-xs">
                <div className="font-semibold text-[var(--ws-color-text)]">
                  实验关键发现：{template.step4Experiment.discoveryPrompt}
                </div>
                <div className="min-h-14 rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] px-3 py-2" />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                  Python 真代码接管通关记录：
                </div>
                <div className="overflow-x-auto rounded-md border border-[var(--ws-color-border-secondary)]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
                        <th className="border-b border-r border-[var(--ws-color-border-secondary)] px-3 py-2 font-semibold">
                          关卡
                        </th>
                        <th className="border-b border-r border-[var(--ws-color-border-secondary)] px-3 py-2 font-semibold">
                          纯 Python 核心任务
                        </th>
                        <th className="border-b border-[var(--ws-color-border-secondary)] px-3 py-2 font-semibold">
                          完成状态
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {template.step4Experiment.pythonLevels.map((lv) => {
                        const passed = passedSet.has(lv.level);
                        return (
                          <tr
                            key={lv.level}
                            className="border-b border-[var(--ws-color-border-secondary)] last:border-b-0"
                          >
                            <td className="border-r border-[var(--ws-color-border-secondary)] px-3 py-2 font-mono font-semibold text-[var(--ws-color-text)]">
                              第 {lv.level} 关
                            </td>
                            <td className="border-r border-[var(--ws-color-border-secondary)] px-3 py-2 text-[var(--ws-color-text-secondary)]">
                              {lv.title}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1.5 font-medium",
                                  mode === "filled" && passed
                                    ? "text-[var(--ws-color-success)]"
                                    : "text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                {mode === "filled" && passed ? (
                                  <>
                                    <CheckSquare className="h-3.5 w-3.5" />
                                    <span>已通过挑战</span>
                                  </>
                                ) : (
                                  <>
                                    <Square className="h-3.5 w-3.5" />
                                    <span>{mode === "filled" ? "未完成" : "已完成（简记结果）："}</span>
                                  </>
                                )}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <div className="font-semibold text-[var(--ws-color-text)]">
                  沙盒自主改参实验：{template.step4Experiment.sandboxPrompt}
                </div>
                <div className="min-h-12 rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] px-3 py-2" />
              </div>
            </section>

            {/* 任务五 */}
            <section className="space-y-3">
              <h3 className="m-0 border-b border-[var(--ws-color-primary)] pb-1 text-sm font-bold text-[var(--ws-color-primary)]">
                任务五 · {template.step5Report.title}
              </h3>

              {mode === "filled" && liveData && liveData.cards.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--ws-color-primary)]">
                    系统自动带入的本堂实验战绩摘要：
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {liveData.cards.slice(0, 4).map((card) => (
                      <div
                        key={card.label}
                        className={cn(
                          "rounded-md border border-[var(--ws-color-border-secondary)] p-2.5 text-xs",
                          card.highlight
                            ? "bg-[var(--ws-color-primary-soft)]"
                            : "bg-[var(--ws-color-surface-2)]",
                        )}
                      >
                        <div className="text-[var(--ws-color-text-secondary)]">{card.label}</div>
                        <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--ws-color-text)]">
                          {card.value}
                        </div>
                        <div className="mt-0.5 truncate text-[var(--ws-color-text-secondary)]">
                          {card.sub}
                        </div>
                      </div>
                    ))}
                  </div>
                  {liveData.extraRecords && liveData.extraRecords.length > 0 && (
                    <div className="text-xs text-[var(--ws-color-text-secondary)]">
                      附加记录：
                      {liveData.extraRecords.map((r) => `${r.label}：${r.value}`).join(" ｜ ")}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                  小组汇报发言提纲：
                </div>
                <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] text-xs">
                  {template.step5Report.sectionLabels.map((label, idx) => (
                    <div
                      key={label}
                      className="grid border-b border-[var(--ws-color-border-secondary)] last:border-b-0 sm:grid-cols-3"
                    >
                      <div className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2.5 font-semibold text-[var(--ws-color-text)] sm:border-b-0 sm:border-r">
                        {idx + 1}. {label}
                      </div>
                      <div className="min-h-14 whitespace-pre-wrap px-3 py-2.5 leading-relaxed text-[var(--ws-color-text-secondary)] sm:col-span-2">
                        {draftValues[idx] || (
                          <span className="text-[var(--ws-color-text-tertiary)]">
                            （课堂记录 / 汇报口述要点填写区）
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] text-xs">
                {quizTotal > 0 && (
                  <div className="grid border-b border-[var(--ws-color-border-secondary)] sm:grid-cols-3">
                    <div className="bg-[var(--ws-color-surface-2)] px-3 py-2 font-semibold text-[var(--ws-color-text)] sm:border-r sm:border-[var(--ws-color-border-secondary)]">
                      当堂微检验战绩
                    </div>
                    <div className="px-3 py-2 font-medium text-[var(--ws-color-text)] sm:col-span-2">
                      {mode === "filled" && quizAnswered > 0
                        ? `答对 ${quizCorrect} / ${quizTotal} 题（已作答 ${quizAnswered} 题）`
                        : `____ / ${quizTotal} 题（请简记一道最易错题的关键原因）`}
                    </div>
                  </div>
                )}
                <div className="grid border-b border-[var(--ws-color-border-secondary)] sm:grid-cols-3">
                  <div className="bg-[var(--ws-color-surface-2)] px-3 py-2 font-semibold text-[var(--ws-color-text)] sm:border-r sm:border-[var(--ws-color-border-secondary)]">
                    课堂收获与疑问
                  </div>
                  <div className="min-h-12 px-3 py-2 text-[var(--ws-color-text-secondary)] sm:col-span-2">
                    {template.step5Report.reflectionPrompt}
                  </div>
                </div>
                <div className="grid sm:grid-cols-3">
                  <div className="bg-[var(--ws-color-surface-2)] px-3 py-2 font-semibold text-[var(--ws-color-text)] sm:border-r sm:border-[var(--ws-color-border-secondary)]">
                    组内分工与星级互评
                  </div>
                  <div className="px-3 py-2 text-[var(--ws-color-text-secondary)] sm:col-span-2">
                    本组得分（请勾选）： ☆ ☆ ☆ ☆ ☆ ｜ 互评亮点记录：
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
