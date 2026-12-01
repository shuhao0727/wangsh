import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Flame,
  Gamepad2,
  RotateCcw,
  Trophy,
  User,
  Users,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LABELS, type KnnLabel } from "@/services/knn";
import { cn } from "@/lib/utils";
import {
  DEFAULT_EXPERIMENT_CONFIG,
  DIMENSION_META,
  LABEL_META,
  MYSTERY_STUDENTS,
  predictKnnPoint,
} from "./knnData";
import type { KnnStudentSample, PkGameResult } from "./types";

interface KnnStepIntroProps {
  samples: KnnStudentSample[];
  sourceLabel: string;
  pkResult: PkGameResult;
  onFinishPk: (res: PkGameResult) => void;
  projectorMode: boolean;
  onNext: () => void;
}

interface PkRound {
  student: KnnStudentSample;
  aiGuess: KnnLabel;
  humanGuess: KnnLabel | null;
}

function pickFiveRounds(samples: KnnStudentSample[], seed: number, aiK = 5): PkRound[] {
  // 优先从正常样本中按类别均匀抽取 5 位（兼容真实班级任意大小数据）
  const clean = samples.filter((s) => !s.isOutlier);
  const pool = clean.length >= 5 ? clean : samples;
  if (pool.length === 0) return [];

  const picked: KnnStudentSample[] = [];
  const usedIds = new Set<string>();

  // 每类先抽 1 位保证覆盖面
  for (let i = 0; i < LABELS.length && picked.length < 5; i += 1) {
    const label = LABELS[(i + seed) % LABELS.length];
    const candidates = pool.filter((s) => s.label === label && !usedIds.has(s.id));
    if (candidates.length > 0) {
      const chosen = candidates[(seed * 3 + i) % candidates.length];
      picked.push(chosen);
      usedIds.add(chosen.id);
    }
  }
  // 补齐第 5 位
  for (let i = 0; i < pool.length && picked.length < 5; i += 1) {
    const cand = pool[(i + seed * 5) % pool.length];
    if (!usedIds.has(cand.id)) {
      picked.push(cand);
      usedIds.add(cand.id);
    }
  }

  return picked.map((student) => {
    const pred = predictKnnPoint(
      student.features,
      samples,
      { ...DEFAULT_EXPERIMENT_CONFIG, k: aiK, featureScope: "6d" },
      student.id,
    );
    return {
      student,
      aiGuess: pred.predictedLabel,
      humanGuess: null,
    };
  });
}

export const KnnStepIntro: React.FC<KnnStepIntroProps> = ({
  samples,
  sourceLabel,
  pkResult,
  onFinishPk,
  projectorMode,
  onNext,
}) => {
  const [seed, setSeed] = useState(0);
  const [aiK, setAiK] = useState<1 | 5 | 11>(5);
  const [rounds, setRounds] = useState<PkRound[]>(() => pickFiveRounds(samples, 0, 5));
  const [roundIdx, setRoundIdx] = useState(0);
  const [showMysteryPreview, setShowMysteryPreview] = useState(false);

  // 数据源或 AI 参数变化时自动刷新 5 题（完美兼容真实班级数据）
  useEffect(() => {
    setRounds(pickFiveRounds(samples, seed, aiK));
    setRoundIdx(0);
  }, [samples, seed, aiK]);

  const currentRound = rounds[roundIdx] ?? null;
  const answeredCount = rounds.filter((r) => r.humanGuess !== null).length;
  const isFinished = rounds.length > 0 && answeredCount === rounds.length;

  const humanScore = rounds.filter((r) => r.humanGuess === r.student.label).length;
  const aiScore = rounds.filter(
    (r) => r.humanGuess !== null && r.aiGuess === r.student.label,
  ).length;

  // 当前连胜数
  const streak = useMemo(() => {
    let s = 0;
    for (let i = answeredCount - 1; i >= 0; i -= 1) {
      if (rounds[i]?.humanGuess === rounds[i]?.student.label) s += 1;
      else break;
    }
    return s;
  }, [rounds, answeredCount]);

  const handleChoose = useCallback(
    (label: KnnLabel) => {
      if (!currentRound || currentRound.humanGuess !== null) return;
      const nextRounds = rounds.map((r, idx) =>
        idx === roundIdx ? { ...r, humanGuess: label } : r,
      );
      setRounds(nextRounds);
      const nextAnswered = nextRounds.filter((r) => r.humanGuess !== null).length;
      if (nextAnswered === nextRounds.length) {
        const h = nextRounds.filter((r) => r.humanGuess === r.student.label).length;
        const a = nextRounds.filter((r) => r.aiGuess === r.student.label).length;
        onFinishPk({ played: true, humanScore: h, aiScore: a, totalRounds: nextRounds.length });
      }
    },
    [currentRound, rounds, roundIdx, onFinishPk],
  );

  const handleNextRound = useCallback(() => {
    if (roundIdx < rounds.length - 1) {
      setRoundIdx((i) => i + 1);
    }
  }, [roundIdx, rounds.length]);

  const handleRestart = () => {
    setSeed((s) => s + 1);
  };

  // 支持键盘 1/2/3/4 快速作答 + Enter 下一题
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (["1", "2", "3", "4"].includes(e.key) && currentRound && currentRound.humanGuess === null) {
        const label = LABELS[Number(e.key) - 1];
        if (label) handleChoose(label);
      } else if (e.key === "Enter" && currentRound && currentRound.humanGuess !== null && !isFinished) {
        handleNextRound();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentRound, isFinished, handleChoose, handleNextRound]);

  const counts = LABELS.map((label) => ({
    label,
    count: samples.filter((s) => s.label === label).length,
  }));

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-8 pb-10">
      {/* 1. 开篇引导 */}
      <section className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>01 · 情景引入（约 4 分钟 · 人机盲测热身赛）</span>
          </span>
          <a
            href="/games/knn"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-primary)]"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            <span>打开班级问卷采集页</span>
            <ExternalLink className="h-3 w-3 opacity-70" />
          </a>
        </div>

        <h2
          className={`m-0 font-semibold tracking-tight text-[var(--ws-color-text)] ${
            projectorMode ? "text-3xl leading-snug" : "text-2xl leading-snug"
          }`}
        >
          先来打一局 60 秒人机盲测 PK：你能只看 6 个数字，猜得比神秘 AI 更准吗？
        </h2>
        <p
          className={`m-0 leading-relaxed text-[var(--ws-color-text-secondary)] ${
            projectorMode ? "text-lg" : "text-[15px]"
          }`}
        >
          下面随机抽出 5 位匿名同学过去 7 天的 6 项运动天数。你和旁边的「神秘 AI」同时猜他们属于哪类运动达人——打完 5 题，我们今天就来拆穿它的底层秘密，再亲手设陷阱把它骗翻！
        </p>

        {/* 数据源概况 */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-[var(--ws-color-text-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
            <Users className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>{sourceLabel}</span>
            <span className="font-mono font-normal tabular-nums text-[var(--ws-color-text-tertiary)]">
              （共 {samples.length} 人）
            </span>
          </span>
          {counts.map(({ label, count }) => (
            <span key={label} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: LABEL_META[label].color }}
              />
              <span className="font-sans">{label}</span>
              <strong className="text-[var(--ws-color-text)]">{count}</strong>
            </span>
          ))}
        </div>
      </section>

      {/* 2. 核心热身游戏：人类直觉 vs 神秘 AI */}
      <section className="overflow-hidden rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        {/* 顶比分栏 */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-6 py-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
                <User className="h-5 w-5" />
              </span>
              <div>
                <div className="text-xs text-[var(--ws-color-text-tertiary)]">人类直觉</div>
                <div className="font-mono text-2xl font-bold leading-none tabular-nums text-[var(--ws-color-text)]">
                  {humanScore}
                </div>
              </div>
            </div>

            <span className="font-mono text-sm font-bold text-[var(--ws-color-text-tertiary)]">VS</span>

            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Bot className="h-5 w-5" />
              </span>
              <div>
                <div className="text-xs text-[var(--ws-color-text-tertiary)]">神秘 AI</div>
                <div className="font-mono text-2xl font-bold leading-none tabular-nums text-indigo-600">
                  {aiScore}
                </div>
              </div>
            </div>

            {streak >= 2 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                <Flame className="h-3.5 w-3.5" />
                <span>{streak} 连胜！</span>
              </span>
            )}
          </div>

          {/* 5 题进度圆点 + 重开 */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              {rounds.map((r, idx) => {
                const answered = r.humanGuess !== null;
                const right = r.humanGuess === r.student.label;
                return (
                  <span
                    key={r.student.id}
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums transition-colors",
                      idx === roundIdx && !isFinished
                        ? "border-2 border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : answered
                          ? right
                            ? "bg-[var(--ws-color-success)] text-white"
                            : "bg-red-500 text-white"
                          : "bg-[var(--ws-color-surface)] text-[var(--ws-color-text-tertiary)]",
                    )}
                  >
                    {idx + 1}
                  </span>
                );
              })}
            </div>
            <div className="hidden items-center gap-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-0.5 text-xs sm:inline-flex">
              <span className="px-1.5 text-[var(--ws-color-text-tertiary)]">AI对手</span>
              {([1, 5, 11] as const).map((kVal) => (
                <button
                  key={kVal}
                  type="button"
                  onClick={() => setAiK(kVal)}
                  className={cn(
                    "rounded px-1.5 py-0.5 font-mono text-xs tabular-nums transition-colors",
                    aiK === kVal
                      ? "bg-[var(--ws-color-primary)] font-semibold text-white"
                      : "text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                  )}
                >
                  K={kVal}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>换 5 位重玩</span>
            </button>
          </div>
        </div>

        {/* 游戏主区域 */}
        <div className="p-6">
          {!isFinished && currentRound ? (
            <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
              {/* 左侧：匿名同学 6 项运动条形档案 */}
              <div className="space-y-4 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--ws-color-primary)]">
                      第 {roundIdx + 1} / {rounds.length} 位匿名同学
                    </span>
                    <span className="text-sm font-semibold text-[var(--ws-color-text)]">
                      档案编号 {currentRound.student.name}
                    </span>
                  </div>
                  <span className="text-xs text-[var(--ws-color-text-tertiary)]">
                    过去 7 天参与天数（0~7 天）
                  </span>
                </div>

                <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-5">
                  {DIMENSION_META.map((dim) => {
                    const val = currentRound.student.features[dim.index];
                    return (
                      <div key={dim.index} className="grid grid-cols-12 items-center gap-3 text-sm">
                        <div className="col-span-4">
                          <span className="font-medium text-[var(--ws-color-text)]">{dim.name}</span>
                          <span className="ml-1.5 hidden text-xs text-[var(--ws-color-text-tertiary)] sm:inline">
                            {dim.examples.split("、")[0]}
                          </span>
                        </div>
                        <div className="col-span-6 h-2.5 overflow-hidden rounded-full bg-[var(--ws-color-surface)]">
                          <div
                            className="h-full rounded-full bg-[var(--ws-color-primary)] transition-all duration-300"
                            style={{ width: `${(val / 7) * 100}%` }}
                          />
                        </div>
                        <span className="col-span-2 text-right font-mono text-sm font-bold tabular-nums text-[var(--ws-color-text)]">
                          {val} 天
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 右侧：抢答区 + 亮牌结果 */}
              <div className="flex flex-col gap-4 lg:col-span-5">
                <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                  凭直觉抢答：这位同学属于哪类运动达人？（可按键盘 1~4）
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {LABELS.map((label, idx) => {
                    const picked = currentRound.humanGuess === label;
                    const revealed = currentRound.humanGuess !== null;
                    const isTrue = label === currentRound.student.label;
                    const meta = LABEL_META[label];
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={revealed}
                        onClick={() => handleChoose(label)}
                        className={cn(
                          "flex flex-col items-start gap-1 rounded-lg border p-4 text-left transition-all",
                          revealed && isTrue
                            ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                            : revealed && picked && !isTrue
                              ? "border-red-300 bg-red-50"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]",
                        )}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                            键 {idx + 1}
                          </span>
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                        </div>
                        <span className="text-base font-semibold text-[var(--ws-color-text)]">
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* 本题亮牌结果 */}
                {currentRound.humanGuess !== null && (
                  <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
                        {currentRound.humanGuess === currentRound.student.label ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-[var(--ws-color-success)]" />
                            <span>你猜对了！</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-4 w-4 text-red-600" />
                            <span>差点！真实是「{currentRound.student.label}」</span>
                          </>
                        )}
                      </span>
                      <span className="text-xs font-medium text-indigo-700">
                        神秘 AI 选了：{currentRound.aiGuess}（
                        {currentRound.aiGuess === currentRound.student.label ? "猜中" : "失手"}）
                      </span>
                    </div>

                    <Button
                      type="button"
                      onClick={handleNextRound}
                      className="h-9 w-full gap-1.5 text-xs font-semibold"
                    >
                      <span>下一位同学（按 Enter）</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* 5 题结束战报 */
            <div className="flex flex-col items-center gap-5 py-4 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
                <Trophy className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="m-0 text-xl font-bold text-[var(--ws-color-text)]">
                  {humanScore > aiScore
                    ? `人类逆袭获胜！你 ${humanScore} : ${aiScore} 战胜了神秘 AI`
                    : humanScore === aiScore
                      ? `势均力敌！你和神秘 AI 打成 ${humanScore} : ${aiScore} 平手`
                      : `神秘 AI 获胜（${aiScore} : ${humanScore}）——它 0.1 毫秒就算完了全班数据！`}
                </h3>
                <p className="m-0 max-w-2xl text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                  悬念来了：这个 AI 根本不认识你们班任何一个人，也没写过一行死板的 <code className="font-mono">if-else</code> 规则，它是怎么仅靠 6 个数字猜得这么准的？
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button type="button" variant="outline" onClick={handleRestart} className="h-10 gap-1.5 px-4 text-sm">
                  <RotateCcw className="h-4 w-4" />
                  <span>不服！换 5 位再打一局</span>
                </Button>
                <Button type="button" onClick={onNext} className="h-10 gap-2 px-6 text-sm font-semibold">
                  <span>进入 ② 小组探究，去拆穿它的秘密</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. 可折叠：今日待预测的 3 位神秘转学生档案（供下一环节小组探究用） */}
      <section className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[var(--ws-color-text)]">
              本课实战任务：还有 3 位新转来的同学（小陈、小林、小周）等待我们分类
            </div>
            <p className="mt-0.5 m-0 text-xs text-[var(--ws-color-text-secondary)]">
              {pkResult.played
                ? `热身赛已完成（人类 ${pkResult.humanScore} : ${pkResult.aiScore} AI），可以直接进入小组探究！`
                : "也可以跳过热身赛，直接先看 3 位转学生档案或进入小组探究。"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowMysteryPreview((v) => !v)}
              className="h-8 text-xs"
            >
              {showMysteryPreview ? "收起 3 位转学生档案" : "预览 3 位转学生档案"}
            </Button>
            <Button type="button" size="sm" onClick={onNext} className="h-8 gap-1 px-3.5 text-xs">
              <span>进入 ② 小组探究</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {showMysteryPreview && (
          <div className="mt-4 grid gap-4 border-t border-[var(--ws-color-border-secondary)] pt-4 md:grid-cols-3">
            {MYSTERY_STUDENTS.map((stu) => (
              <div
                key={stu.id}
                className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[var(--ws-color-text)]">
                    {stu.code} · {stu.name}
                  </span>
                  <span className="text-xs font-medium text-amber-700">类别未知 ?</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                  {stu.profile}
                </p>
                <div className="mt-3 grid grid-cols-3 gap-1.5 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                  {DIMENSION_META.map((d) => (
                    <span key={d.index}>
                      {d.name.slice(0, 2)}:{stu.features[d.index]}天
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
