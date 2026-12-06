import React, { useMemo, useState } from "react";
import { CheckCircle2, Dices, ListChecks, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";

interface VoteBallot {
  pathId: number;
  answer: number;
  reasoning: string;
  correct: boolean;
}

export const CotLiveVoterCard: React.FC = () => {
  const [totalYuan, setTotalYuan] = useState(110);
  const [diffYuan, setDiffYuan] = useState(100);
  const [revealedSteps, setRevealedSteps] = useState(1);
  const [ballots, setBallots] = useState<VoteBallot[]>([]);

  const exactBall = useMemo(() => Number(((totalYuan - diffYuan) / 2).toFixed(2)), [totalYuan, diffYuan]);
  const intuitionTrap = useMemo(() => Number((totalYuan - diffYuan).toFixed(2)), [totalYuan, diffYuan]);

  const cotSteps = useMemo(
    () => [
      `步骤 1（设未知数）：设羽毛球价格为 x 元，则球拍价格为 (x + ${diffYuan}) 元。`,
      `步骤 2（列总价方程）：x + (x + ${diffYuan}) = ${totalYuan}，即 2x = ${totalYuan - diffYuan}。`,
      `步骤 3（验算核对）：解得 x = ${exactBall} 元；球拍 = ${(exactBall + diffYuan).toFixed(2)} 元，合计 ${(exactBall * 2 + diffYuan).toFixed(2)} 元，验算无误！`,
    ],
    [diffYuan, exactBall, totalYuan],
  );

  const castFiveVotes = () => {
    const wrongAlt = Number((exactBall + 2).toFixed(2));
    // 5 条独立思维链：大多数正确，1~2 条模拟偶发计算抖动，真实展现多数投票纠错
    const templates: Array<{ ans: number; note: string }> = [
      { ans: exactBall, note: `列方程 2x=${totalYuan - diffYuan} → x=${exactBall}` },
      { ans: exactBall, note: `代入验算 ${exactBall}+${(exactBall + diffYuan).toFixed(1)}=${totalYuan}` },
      { ans: intuitionTrap, note: `中途跳步直觉相减 ${totalYuan}-${diffYuan}=${intuitionTrap}（未除 2）` },
      { ans: exactBall, note: `设差价拆半 (${totalYuan}-${diffYuan})/2=${exactBall}` },
      { ans: Math.random() < 0.45 ? wrongAlt : exactBall, note: "多步推导路径 #5 独立复算" },
    ];
    setBallots(
      templates.map((t, idx) => ({
        pathId: idx + 1,
        answer: t.ans,
        reasoning: t.note,
        correct: Math.abs(t.ans - exactBall) < 0.01,
      })),
    );
  };

  const winner = useMemo(() => {
    if (ballots.length === 0) return null;
    const counts = new Map<number, number>();
    for (const b of ballots) counts.set(b.answer, (counts.get(b.answer) ?? 0) + 1);
    const [ans, votes] = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
    return { ans, votes, correct: Math.abs(ans - exactBall) < 0.01 };
  }, [ballots, exactBall]);

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
            <ListChecks className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>自己出题 + 5 路自洽投票实时开票器</span>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            自定义球拍题金额，对比直觉快答（{intuitionTrap} 元）与 CoT + 5 路多数投票纠错效果。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setRevealedSteps((s) => (s >= 3 ? 1 : s + 1))}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            <Sparkles className="h-3 w-3" />
            <span>{revealedSteps >= 3 ? "收起草稿步骤" : `逐步揭开 CoT（${revealedSteps}/3）`}</span>
          </Button>
          <Button type="button" size="sm" onClick={castFiveVotes} className="h-7 gap-1 px-2.5 text-xs">
            <Dices className="h-3.5 w-3.5" />
            <span>实时开票 5 路投票</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-12">
        <div className="space-y-2.5 md:col-span-5">
          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 leading-relaxed text-[var(--ws-color-text)]">
            <strong>自编考题：</strong>体育器材室买一副羽毛球拍和一个球共花{" "}
            <strong className="font-mono text-[var(--ws-color-primary)]">{totalYuan}</strong> 元，球拍比球贵{" "}
            <strong className="font-mono text-[var(--ws-color-primary)]">{diffYuan}</strong> 元，请问一个羽毛球多少钱？
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[var(--ws-color-text-secondary)]">总价：{totalYuan} 元</span>
              <input
                type="range"
                aria-label="自编题总价滑块"
                min={60}
                max={300}
                step={10}
                value={totalYuan}
                onChange={(e) => {
                  const nextTotal = Number(e.target.value);
                  setTotalYuan(nextTotal);
                  if (diffYuan >= nextTotal) setDiffYuan(Math.max(10, nextTotal - 20));
                  setBallots([]);
                }}
                className="w-full"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--ws-color-text-secondary)]">差价：{diffYuan} 元</span>
              <input
                type="range"
                aria-label="自编题差价滑块"
                min={10}
                max={Math.max(20, totalYuan - 10)}
                step={10}
                value={diffYuan}
                onChange={(e) => {
                  setDiffYuan(Number(e.target.value));
                  setBallots([]);
                }}
                className="w-full"
              />
            </label>
          </div>
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
            快思考直觉陷阱答案：<strong className="font-mono">{intuitionTrap} 元</strong>（直接相减，忘了验算差价）
          </div>
        </div>

        <div className="space-y-2.5 md:col-span-7">
          <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--ws-color-text)]">CoT 思维链外部草稿纸</span>
              <MathFormula
                tex={String.raw`x + (x + ${diffYuan}) = ${totalYuan} \implies x = \frac{${totalYuan} - ${diffYuan}}{2} = ${exactBall}`}
                className="text-xs text-[var(--ws-color-primary)]"
              />
            </div>
            {cotSteps.slice(0, revealedSteps).map((line) => (
              <div key={line} className="rounded bg-[var(--ws-color-surface)] px-2.5 py-1.5 text-[var(--ws-color-text)]">
                {line}
              </div>
            ))}
          </div>

          {ballots.length > 0 && winner && (
            <div className="space-y-2 rounded-lg border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--ws-color-primary)]">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    多数投票胜出：{winner.ans} 元（{winner.votes}/5 票，{winner.correct ? "精准纠错 ✓" : "待加路径"}）
                  </span>
                </span>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-5">
                {ballots.map((b) => (
                  <div
                    key={b.pathId}
                    className={cn(
                      "rounded border px-2 py-1.5 font-mono text-xs",
                      b.correct
                        ? "border-[var(--ws-color-success)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]"
                        : "border-red-300 bg-red-50 text-red-800",
                    )}
                    title={b.reasoning}
                  >
                    <div className="text-[var(--ws-color-text-tertiary)]">路径 #{b.pathId}</div>
                    <div className="font-bold">{b.answer} 元</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
