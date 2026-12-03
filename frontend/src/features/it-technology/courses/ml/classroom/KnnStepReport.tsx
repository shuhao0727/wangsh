import React, { useMemo, useState } from "react";
import { Award, CheckCircle2, Copy, Maximize2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "../../../classroom/clipboard";
import { cn } from "@/lib/utils";
import { KNN_QUIZ_QUESTIONS, MYSTERY_STUDENTS } from "./knnData";
import { countStep4Achievements } from "./knnProgress";
import type { GameProgress, GroupExploreState, GroupReportDraft, LessonStepKey } from "./types";
import type { LessonCompletionEvidence } from "../../../classroom/types";

interface KnnStepReportProps {
  sourceLabel: string;
  exploreState: GroupExploreState;
  flaggedOutlierHitCount?: number;
  totalOutlierCount?: number;
  progress: GameProgress;
  reportDraft: GroupReportDraft;
  onChangeReportDraft: (next: GroupReportDraft) => void;
  quizAnswers: Record<string, string>;
  onSelectQuizAnswer: (questionId: string, optionKey: string) => void;
  lessonCompleted: boolean;
  onMarkLessonComplete: (evidence?: LessonCompletionEvidence) => void;
  onJumpStep?: (step: LessonStepKey, subTab?: string) => void;
}

export const KnnStepReport: React.FC<KnnStepReportProps> = ({
  sourceLabel,
  exploreState,
  flaggedOutlierHitCount,
  totalOutlierCount,
  progress,
  reportDraft,
  onChangeReportDraft,
  quizAnswers,
  onSelectQuizAnswer,
  lessonCompleted,
  onMarkLessonComplete,
  onJumpStep,
}) => {
  const [presentOpen, setPresentOpen] = useState(false);

  const achievedCount = useMemo(() => countStep4Achievements(progress), [progress]);
  const guessCorrect = MYSTERY_STUDENTS.filter(
    (m) => exploreState.predictions[m.id] === m.trueLabel,
  ).length;

  const quizCorrectCount = KNN_QUIZ_QUESTIONS.filter(
    (q) => quizAnswers[q.id] === q.answer,
  ).length;
  const quizAllAnswered = KNN_QUIZ_QUESTIONS.every((q) => Boolean(quizAnswers[q.id]));

  const flaggedTotal = exploreState.flaggedIds.length;
  const outlierPhrase =
    flaggedOutlierHitCount !== undefined && totalOutlierCount !== undefined && totalOutlierCount > 0
      ? flaggedOutlierHitCount > 0 || flaggedTotal > 0
        ? `标疑排查出 ${flaggedOutlierHitCount}/${totalOutlierCount} 条异常问卷、`
        : ""
      : flaggedTotal > 0
        ? `标疑排查 ${flaggedTotal} 条可疑问卷、`
        : "";

  const handleAutoDraft = () => {
    const pkLine = progress.pk.played
      ? `人机盲测 PK 人类 ${progress.pk.humanScore} : ${progress.pk.aiScore} AI；`
      : "尚未完成热身 PK；";
    const axisLine = exploreState.bestAxisPair
      ? `探索到最佳二维特征轴「${exploreState.bestAxisPair}」（分群清晰度 ${exploreState.bestAxisScore} 分）；`
      : "尚未记录最佳二维特征轴；";
    const ruleLine = exploreState.ruleIdea.trim()
      ? `\n【小组探究记录】${exploreState.ruleIdea.trim()}`
      : "";

    const expParts: string[] = [
      progress.spyAttackWon || progress.spyDefenseWon
        ? `卧底攻防：投放 ${progress.spyAttackCount ?? "若干"} 名卧底${
            progress.spyAttackWon ? "（已攻破 K=1）" : ""
          }，防线 ${progress.spyDefenseWon ? `K=${progress.spyDefenseK ?? 5} 守住` : "待防守"}`
        : "卧底攻防待完成",
      progress.scaleBombWon || progress.scaleDefenseWon
        ? `量纲炸弹：${progress.scaleBombWon ? "已触发准确率骤降" : "未触发"} / ${
            progress.scaleDefenseWon ? "已通过归一化恢复" : "待拆弹"
          }`
        : "量纲攻防待完成",
      progress.bestLabAcc !== undefined
        ? `真实实验室已记录 ${progress.labLogs.length} 组对照，最高 LOOCV ${progress.bestLabAcc.toFixed(1)}%（${progress.bestLabSummary}）`
        : `真实实验室已记录 ${progress.labLogs.length} 组对照`,
      `离线 Python 挑战通过 ${progress.passedPythonLevels.length}/3 关`,
    ];

    onChangeReportDraft({
      ...reportDraft,
      guessReflection: `【实测数据】数据源：${sourceLabel}；${pkLine}${axisLine}${outlierPhrase}转学生猜中 ${guessCorrect}/3 人。${ruleLine}\n【我们的结论】：（请结合上述数据写 1～2 句你们发现的规律：哪些特征最有助于区分运动类型？异常样本带来了什么干扰？）`,
      experimentFinding: `【实测数据】${expParts.join("；")}。\n【我们的结论】：（请结合上述攻防与台账 Δ 对比写 1～2 句：邻居数 K、特征选择与单位量纲里，哪一项最容易让 KNN 翻车？为什么？）`,
      realWorldAdvice:
        reportDraft.realWorldAdvice.trim() ||
        `【实测数据】数据源：${sourceLabel}；已保存 ${progress.labLogs.length} 组对照台账，完成 ${achievedCount}/5 项探究成就。\n【我们的结论】：（请结合本课实测写 1～2 句：如果将 KNN 用在校园社团或生活问卷分类，数据预处理与参数校验最应优先守住哪两条底线？）`,
    });
    showMessage.success("已回填最新实测数据框架，请结合数据独立写出你们小组的结论！");
  };

  const handleCopyMarkdown = () => {
    const md = [
      "# 《K 近邻（KNN）：猜猜新同学是哪类运动达人》小组汇报",
      `- **汇报小组**：${reportDraft.groupName || "探究小组"}${reportDraft.members ? `（${reportDraft.members}）` : ""}`,
      `- **数据源**：${sourceLabel}`,
      "",
      "## 1. 热身 PK 与小组探究发现",
      reportDraft.guessReflection || "（待补充）",
      "",
      "## 2. 攻防游戏、实验室与代码验证规律",
      reportDraft.experimentFinding || "（待补充）",
      "",
      "## 3. 真实校园应用避坑建议",
      reportDraft.realWorldAdvice || "（待补充）",
    ].join("\n");
    void copyTextSafe(md).then((ok) => {
      if (ok) {
        showMessage.success("已复制 Markdown 格式小组汇报稿");
      } else {
        showMessage.warning("当前浏览器限制自动复制，请使用大屏展示或手动复制");
      }
    });
  };

  const canComplete = quizAllAnswered;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-9 pb-10">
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
          <Button type="button" size="sm" variant="outline" onClick={handleCopyMarkdown} className="h-8 gap-1.5 px-3 text-xs">
            <Copy className="h-3.5 w-3.5" />
            <span>复制汇报稿</span>
          </Button>
          <Button type="button" size="sm" onClick={() => setPresentOpen(true)} className="h-8 gap-1.5 px-3.5 text-xs">
            <Maximize2 className="h-3.5 w-3.5" />
            <span>一键大屏汇报</span>
          </Button>
        </div>
      </header>

      {/* 自动汇总 4 项战绩与实验证据 */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-tertiary)]">
            <span>① 人机盲测 PK 战绩</span>
            {!progress.pk.played && onJumpStep && (
              <button
                type="button"
                onClick={() => onJumpStep("intro")}
                className="font-medium text-[var(--ws-color-primary)] hover:underline"
              >
                去打一局 →
              </button>
            )}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--ws-color-text)]">
            {progress.pk.played
              ? `人 ${progress.pk.humanScore} : ${progress.pk.aiScore} AI`
              : "未打热身赛"}
          </div>
          <div className="mt-0.5 text-xs text-[var(--ws-color-text-secondary)]">
            {exploreState.bestAxisPair
              ? `最佳视角：${exploreState.bestAxisPair}`
              : flaggedTotal > 0 && flaggedOutlierHitCount !== undefined && totalOutlierCount !== undefined
                ? `侦探标疑 ${flaggedOutlierHitCount}/${totalOutlierCount} 异常`
                : sourceLabel}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
          <div className="text-xs text-[var(--ws-color-text-tertiary)]">④ 骗过 AI 攻防通关</div>
          <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
            {progress.spyAttackWon && progress.spyDefenseWon ? "卧底战✓ " : ""}
            {progress.scaleBombWon && progress.scaleDefenseWon ? "量纲战✓ " : ""}
            {progress.sandboxVisited ? "造世界✓" : ""}
            {!progress.spyAttackWon && !progress.scaleBombWon && !progress.sandboxVisited && "待挑战"}
          </div>
          <div className="mt-0.5 text-xs text-[var(--ws-color-text-secondary)]">
            {progress.spyDefenseK ? `防守成功 K=${progress.spyDefenseK}` : "支持自由造画布探索"}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-tertiary)]">
            <span>④ 真实实验室最高分</span>
            {progress.bestLabAcc === undefined && onJumpStep && (
              <button
                type="button"
                onClick={() => onJumpStep("experiment", "lab")}
                className="font-medium text-[var(--ws-color-primary)] hover:underline"
              >
                去做实验 →
              </button>
            )}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--ws-color-primary)]">
            {progress.bestLabAcc !== undefined ? `${progress.bestLabAcc.toFixed(1)}%` : "未记台账"}
          </div>
          <div className="mt-0.5 truncate text-xs text-[var(--ws-color-text-secondary)]">
            {progress.bestLabSummary || `已保存 ${progress.labLogs.length} 条实验对照`}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-tertiary)]">
            <span>④ 真 Python 代码接管</span>
            {progress.passedPythonLevels.length === 0 && onJumpStep && (
              <button
                type="button"
                onClick={() => onJumpStep("experiment", "python")}
                className="font-medium text-[var(--ws-color-primary)] hover:underline"
              >
                去写代码 →
              </button>
            )}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--ws-color-text)]">
            {progress.passedPythonLevels.length} / 3 关
          </div>
          <div className="mt-0.5 text-xs text-[var(--ws-color-text-secondary)]">
            离线 Pyodide 全班真跑验证
          </div>
        </div>
      </section>

      {/* 小组发言提纲 */}
      <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
          <div className="space-y-0.5">
            <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">小组实证汇报提纲</h3>
            <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
              只回填你们真实跑出的数据框架，核心规律与结论请用自己的话写清。
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={handleAutoDraft} className="h-8 gap-1.5 px-3 text-xs">
            <Wand2 className="h-3.5 w-3.5" />
            <span>回填实测数据框架</span>
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-[var(--ws-color-text-secondary)]">小组名称</span>
            <input
              type="text"
              value={reportDraft.groupName}
              onChange={(e) => onChangeReportDraft({ ...reportDraft, groupName: e.target.value })}
              placeholder="例如：第 3 小组"
              className="h-9 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 text-xs"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-[var(--ws-color-text-secondary)]">汇报成员</span>
            <input
              type="text"
              value={reportDraft.members}
              onChange={(e) => onChangeReportDraft({ ...reportDraft, members: e.target.value })}
              placeholder="例如：张三、李四、王五"
              className="h-9 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 text-xs"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-[var(--ws-color-text)]">① 热身 PK 与探究回顾</span>
          <textarea
            rows={2}
            value={reportDraft.guessReflection}
            onChange={(e) => onChangeReportDraft({ ...reportDraft, guessReflection: e.target.value })}
            placeholder="简述人机盲测感受、翻查数据的发现..."
            className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5 text-xs leading-relaxed"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-[var(--ws-color-text)]">② 攻防游戏、实验室与 Python 评测收获</span>
          <textarea
            rows={2}
            value={reportDraft.experimentFinding}
            onChange={(e) => onChangeReportDraft({ ...reportDraft, experimentFinding: e.target.value })}
            placeholder="你们是怎么把 AI 骗翻的？实验室里什么配置最高分？"
            className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5 text-xs leading-relaxed"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-[var(--ws-color-text)]">③ 真实校园应用避坑建议</span>
          <textarea
            rows={2}
            value={reportDraft.realWorldAdvice}
            onChange={(e) => onChangeReportDraft({ ...reportDraft, realWorldAdvice: e.target.value })}
            placeholder="例如：清理异常卷、统一特征量纲、用混淆矩阵排查误判..."
            className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5 text-xs leading-relaxed"
          />
        </label>
      </section>

      {/* 当堂微检验 */}
      <section className="space-y-4 border-t border-[var(--ws-color-border-secondary)] pt-6">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
            当堂微检验（5 题 · 检验核心概念掌握）
          </h3>
          {quizAllAnswered && (
            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ws-color-primary)]">
              答对 {quizCorrectCount} / {KNN_QUIZ_QUESTIONS.length}
            </span>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {KNN_QUIZ_QUESTIONS.map((q, qIdx) => {
            const picked = quizAnswers[q.id];
            const isCorrect = picked === q.answer;
            return (
              <div
                key={q.id}
                className="flex flex-col gap-2.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4"
              >
                <div className="text-xs font-semibold leading-relaxed text-[var(--ws-color-text)]">
                  {qIdx + 1}. {q.stem}
                </div>
                <div className="space-y-1.5">
                  {q.options.map((opt) => {
                    const selected = picked === opt.key;
                    const showRight = Boolean(picked) && opt.key === q.answer;
                    const showWrong = selected && !isCorrect;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => onSelectQuizAnswer(q.id, opt.key)}
                        className={cn(
                          "flex w-full items-start gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors",
                          showRight
                            ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]"
                            : showWrong
                              ? "border-red-300 bg-red-50 text-red-800"
                              : selected
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        <span className="font-mono font-bold">{opt.key}.</span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
                {picked && (
                  <div className="rounded bg-[var(--ws-color-surface-2)] px-2.5 py-2 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                    <strong className={isCorrect ? "text-[var(--ws-color-success)]" : "text-amber-700"}>
                      {isCorrect ? "回答正确！" : `正确答案：${q.answer}。`}
                    </strong>
                    {q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="text-xs text-[var(--ws-color-text-secondary)]">
            {lessonCompleted
              ? "第 1 课已点亮完成并同步进度！"
              : canComplete
                ? "你们已完成课堂探究与检验，点击右侧按钮点亮本课。"
                : `完成上方全部 ${KNN_QUIZ_QUESTIONS.length} 道微检验即可点亮本课；答错可修改，不要求一次全对。`}
          </span>
          <Button
            type="button"
            disabled={!canComplete && !lessonCompleted}
            onClick={() =>
              onMarkLessonComplete({
                quizCorrect: quizCorrectCount,
                quizTotal: KNN_QUIZ_QUESTIONS.length,
                quizAnswers,
              })
            }
            variant={lessonCompleted ? "secondary" : "default"}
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
        </div>
      </section>

      {/* 大屏汇报弹窗 */}
      <Dialog open={presentOpen} onOpenChange={setPresentOpen}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] max-w-4xl overflow-y-auto bg-[var(--ws-color-surface)] p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-4 pr-8">
            <div>
              <span className="text-xs font-semibold text-[var(--ws-color-primary)]">
                高中信息技术选修 · 机器学习课堂小组汇报
              </span>
              <DialogTitle className="mt-1 text-2xl font-bold text-[var(--ws-color-text)]">
                {reportDraft.groupName || "探究小组"} · 《K 近邻（KNN）运动习惯预测》
              </DialogTitle>
            </div>
            {reportDraft.members && (
              <span className="rounded bg-[var(--ws-color-surface-2)] px-3 py-1 text-sm text-[var(--ws-color-text-secondary)]">
                汇报成员：{reportDraft.members}
              </span>
            )}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3.5">
              <div className="text-xs text-[var(--ws-color-text-tertiary)]">人机 PK 赛</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
                {progress.pk.played ? `${progress.pk.humanScore}:${progress.pk.aiScore}` : "—"}
              </div>
            </div>
            <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-3.5">
              <div className="text-xs text-[var(--ws-color-primary)]">实验室最高分</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ws-color-primary)]">
                {progress.bestLabAcc !== undefined ? `${progress.bestLabAcc.toFixed(1)}%` : "—"}
              </div>
            </div>
            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3.5">
              <div className="text-xs text-[var(--ws-color-text-tertiary)]">Python 接管</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
                {progress.passedPythonLevels.length}/3 关
              </div>
            </div>
            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3.5">
              <div className="text-xs text-[var(--ws-color-text-tertiary)]">探究成就</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">{achievedCount}/5</div>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div className="rounded-lg border border-[var(--ws-color-border-secondary)] p-4">
              <div className="text-sm font-semibold text-[var(--ws-color-primary)]">1. 热身 PK 与探究发现</div>
              <p className="mt-1.5 m-0 text-base leading-relaxed text-[var(--ws-color-text)]">
                {reportDraft.guessReflection || "（发言人现场口述补充）"}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--ws-color-border-secondary)] p-4">
              <div className="text-sm font-semibold text-[var(--ws-color-primary)]">2. 攻防游戏、实验室与代码规律</div>
              <p className="mt-1.5 m-0 text-base leading-relaxed text-[var(--ws-color-text)]">
                {reportDraft.experimentFinding || "（发言人现场口述补充）"}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--ws-color-border-secondary)] p-4">
              <div className="text-sm font-semibold text-[var(--ws-color-primary)]">3. 真实校园应用避坑建议</div>
              <p className="mt-1.5 m-0 text-base leading-relaxed text-[var(--ws-color-text)]">
                {reportDraft.realWorldAdvice || "（发言人现场补充）"}
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
