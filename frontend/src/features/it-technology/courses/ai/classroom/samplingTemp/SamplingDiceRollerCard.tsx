import React, { useMemo, useState } from "react";
import { Dices, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface DiceTokenProb {
  token: string;
  prob: number;
  kept: boolean;
}

interface SamplingDiceRollerCardProps {
  promptPrefix: string;
  temperature: number;
  topK: number;
  topP: number;
  tokens: DiceTokenProb[];
}

function sampleFromDistribution(kept: DiceTokenProb[], r: number): string {
  const sum = kept.reduce((s, t) => s + t.prob, 0) || 1;
  let acc = 0;
  for (const t of kept) {
    acc += t.prob / sum;
    if (r <= acc) return t.token;
  }
  return kept[kept.length - 1]?.token ?? "";
}

export const SamplingDiceRollerCard: React.FC<SamplingDiceRollerCardProps> = ({
  promptPrefix,
  temperature,
  topK,
  topP,
  tokens,
}) => {
  const [rolls, setRolls] = useState<string[]>([]);

  const keptTokens = useMemo(() => {
    const k = tokens.filter((t) => t.kept && t.prob > 0);
    return k.length > 0 ? k : tokens;
  }, [tokens]);

  const rollMany = (count: number) => {
    const out: string[] = [];
    for (let i = 0; i < count; i++) {
      out.push(sampleFromDistribution(keptTokens, Math.random()));
    }
    setRolls((prev) => [...out, ...prev].slice(0, 20));
  };

  const stats = useMemo(() => {
    const freq = new Map<string, number>();
    for (const tok of rolls) {
      freq.set(tok, (freq.get(tok) ?? 0) + 1);
    }
    const sorted = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]);
    return {
      uniqueCount: freq.size,
      total: rolls.length,
      sorted,
    };
  }, [rolls]);

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
            <Dices className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>蒙特卡洛摇骰子采样器（按当前 T={temperature.toFixed(1)} / K={topK} / P={topP.toFixed(2)} 真实抽词）</span>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            不要只看静态概率柱——亲自连抽 10 次，对比低温「复读机」与高温「胡言乱语」的真实抽样多样性！
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" variant="outline" onClick={() => rollMany(1)} className="h-7 gap-1 px-2.5 text-xs">
            <Sparkles className="h-3 w-3" />
            <span>单次抽词</span>
          </Button>
          <Button type="button" size="sm" onClick={() => rollMany(10)} className="h-7 gap-1 px-2.5 text-xs">
            <Dices className="h-3.5 w-3.5" />
            <span>连续采样 10 次</span>
          </Button>
          {rolls.length > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={() => setRolls([])} className="h-7 gap-1 px-2 text-xs">
              <RotateCcw className="h-3 w-3" />
              <span>清空</span>
            </Button>
          )}
        </div>
      </div>

      {rolls.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-3 text-center text-[var(--ws-color-text-secondary)]">
          当前候选池保留 <strong className="font-mono text-[var(--ws-color-text)]">{keptTokens.length}</strong> 个词：
          点击「连续采样 10 次」，亲眼观察同一句「{promptPrefix}____」会抽出多少种不同续写。
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 font-mono">
            <span>累计抽样：{stats.total} 次</span>
            <span className="font-semibold text-[var(--ws-color-primary)]">
              出现不同词：{stats.uniqueCount} 种（多样性 {Math.round((stats.uniqueCount / stats.total) * 100)}%）
            </span>
            {stats.sorted[0] && (
              <span>
                最高频续写：「{stats.sorted[0][0]}」×{stats.sorted[0][1]}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {rolls.map((tok, i) => (
              <span
                key={`${tok}-${i}`}
                className={cn(
                  "rounded-md border px-2 py-1 font-mono text-xs",
                  i === 0
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                )}
              >
                {promptPrefix}
                <strong>{tok}</strong>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
