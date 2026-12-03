import React, { useMemo, useState } from "react";
import { RotateCcw, Shuffle, Sparkles, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const BASE_SHAPES: Record<"O" | "X" | "T", number[][]> = {
  O: [
    [0, 0, 1, 1, 1, 1, 0, 0],
    [0, 1, 1, 0, 0, 1, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 1, 0, 0, 1, 1, 0],
    [0, 0, 1, 1, 1, 1, 0, 0],
  ],
  X: [
    [0, 1, 0, 0, 0, 0, 1, 0],
    [0, 1, 1, 0, 0, 1, 1, 0],
    [0, 0, 1, 1, 1, 1, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 1, 1, 1, 1, 0, 0],
    [0, 1, 1, 0, 0, 1, 1, 0],
    [0, 1, 0, 0, 0, 0, 1, 0],
  ],
  T: [
    [0, 1, 1, 1, 1, 1, 1, 0],
    [0, 1, 1, 1, 1, 1, 1, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0],
  ],
};

function cloneGrid(g: number[][]): number[][] {
  return g.map((r) => [...r]);
}

function shiftGridRight(g: number[][]): number[][] {
  return g.map((row) => [0, ...row.slice(0, row.length - 1)]);
}

function evaluatePerturbedGrid(grid: number[][], trueShape: "O" | "X" | "T") {
  const base = BASE_SHAPES[trueShape];
  let totalInk = 0;
  let centerInk = 0;
  let symMatches = 0;
  let diffPixels = 0;
  let topInk = 0;
  let bottomInk = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const v = grid[r][c];
      if (v !== base[r][c]) diffPixels++;
      totalInk += v;
      if (r >= 2 && r <= 5 && c >= 2 && c <= 5) centerInk += v;
      if (v === grid[r][7 - c]) symMatches++;
      if (r < 3) topInk += v;
      if (r >= 5) bottomInk += v;
    }
  }

  const symmetry = symMatches / 64;
  // 人工 6 特征规则极度依赖居中对称与固定位置
  const manualScoreMap: Record<"O" | "X" | "T", number> = {
    O: (centerInk <= 2 ? 0.55 : 0.15) + (symmetry > 0.85 ? 0.35 : -0.25) - diffPixels * 0.045,
    X: (centerInk >= 4 ? 0.55 : 0.15) + (symmetry > 0.85 ? 0.35 : -0.25) - diffPixels * 0.045,
    T: (topInk > bottomInk + 4 ? 0.6 : 0.15) + (symmetry > 0.85 ? 0.3 : -0.25) - diffPixels * 0.045,
  };
  const manualPred = (Object.entries(manualScoreMap).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "O") as
    | "O"
    | "X"
    | "T";
  const manualConf = Math.max(24, Math.min(98, Math.round(52 + manualScoreMap[trueShape] * 48)));

  // 端到端特征通过平移不变最大相关匹配，对位移与少量噪点更鲁棒
  const dlScore = (target: number[][]) => {
    let best = -999;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        let hit = 0;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const rr = r - dr;
            const cc = c - dc;
            const tv = rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? target[rr][cc] : 0;
            hit += grid[r][c] === tv ? 1 : -1;
          }
        }
        if (hit > best) best = hit;
      }
    }
    return best;
  };
  const dlScores: Record<"O" | "X" | "T", number> = {
    O: dlScore(BASE_SHAPES.O),
    X: dlScore(BASE_SHAPES.X),
    T: dlScore(BASE_SHAPES.T),
  };
  const dlPred = (Object.entries(dlScores).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "O") as
    | "O"
    | "X"
    | "T";
  const dlConf = Math.max(35, Math.min(99, Math.round(50 + (dlScores[trueShape] / 64) * 49)));

  return {
    totalInk,
    diffPixels,
    symmetryPct: Math.round(symmetry * 100),
    manualPred,
    manualOk: manualPred === trueShape && manualConf >= 55,
    manualConf,
    dlPred,
    dlOk: dlPred === trueShape,
    dlConf,
  };
}

export const MlToDlPerturbBenchCard: React.FC = () => {
  const [shape, setShape] = useState<"O" | "X" | "T">("O");
  const [grid, setGrid] = useState<number[][]>(() => cloneGrid(BASE_SHAPES.O));

  const switchShape = (next: "O" | "X" | "T") => {
    setShape(next);
    setGrid(cloneGrid(BASE_SHAPES[next]));
  };

  const toggleCell = (r: number, c: number) => {
    setGrid((prev) =>
      prev.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? (v ? 0 : 1) : v)) : row)),
    );
  };

  const addSaltNoise = () => {
    setGrid((prev) => {
      const next = cloneGrid(prev);
      const coords = [
        [0, 0],
        [0, 7],
        [3, 0],
        [6, 7],
        [7, 1],
        [2, 7],
      ];
      for (const [r, c] of coords) next[r][c] = next[r][c] ? 0 : 1;
      return next;
    });
  };

  const evalRes = useMemo(() => evaluatePerturbedGrid(grid, shape), [grid, shape]);

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
            <Wrench className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>亲手搞破坏：像素扰动工坊（手工特征 vs 端到端特征抗压对比）</span>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            直接点击格子加噪/缺角，或点击「右移 1 格」「加椒盐噪点」，亲眼看传统人工对称特征何时先破防。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["O", "X", "T"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => switchShape(s)}
              className={cn(
                "rounded-md border px-2.5 py-1 font-mono text-xs font-semibold transition-colors",
                shape === s
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
              )}
            >
              标准图 {s}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-12">
        <div className="space-y-2 md:col-span-5">
          <div className="grid max-w-56 touch-none select-none grid-cols-8 gap-0.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-1.5">
            {grid.map((row, r) =>
              row.map((val, c) => (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  aria-label={`扰动像素 ${r},${c}`}
                  onClick={() => toggleCell(r, c)}
                  className={cn(
                    "aspect-square rounded-sm border border-[var(--ws-color-border-secondary)] transition-colors",
                    val ? "bg-[var(--ws-color-primary)]" : "bg-[var(--ws-color-surface)]",
                  )}
                />
              )),
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setGrid((prev) => shiftGridRight(prev))}
              className="h-7 px-2.5 text-xs"
            >
              向右平移 1 格
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={addSaltNoise}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <Shuffle className="h-3 w-3" />
              <span>加椒盐噪点</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setGrid(cloneGrid(BASE_SHAPES[shape]))}
              className="h-7 gap-1 px-2 text-xs"
            >
              <RotateCcw className="h-3 w-3" />
              <span>还原原图</span>
            </Button>
          </div>
        </div>

        <div className="space-y-2.5 md:col-span-7">
          <div className="flex flex-wrap gap-3 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 font-mono text-xs text-[var(--ws-color-text-secondary)]">
            <span>真实图形：{shape}</span>
            <span>左右对称度：{evalRes.symmetryPct}%</span>
            <span>已扰动像素：{evalRes.diffPixels} 格</span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div
              className={cn(
                "rounded-lg border p-3",
                evalRes.manualOk
                  ? "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]"
                  : "border-red-300 bg-red-50",
              )}
            >
              <div className="font-semibold text-[var(--ws-color-text)]">人工 6 特征模型</div>
              <div className="mt-1 flex items-baseline justify-between font-mono">
                <span className="text-base font-bold">预测：{evalRes.manualPred}</span>
                <span className={evalRes.manualOk ? "text-[var(--ws-color-success)]" : "text-red-700"}>
                  {evalRes.manualOk ? "命中" : "破防"} · {evalRes.manualConf}%
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--ws-color-surface)]">
                <div
                  className={cn(
                    "h-full transition-all",
                    evalRes.manualOk ? "bg-[var(--ws-color-primary)]" : "bg-red-500",
                  )}
                  style={{ width: `${evalRes.manualConf}%` }}
                />
              </div>
            </div>

            <div
              className={cn(
                "rounded-lg border p-3",
                evalRes.dlOk
                  ? "border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)]"
                  : "border-amber-300 bg-amber-50",
              )}
            >
              <div className="inline-flex items-center gap-1 font-semibold text-[var(--ws-color-primary)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>端到端局部特征网络</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between font-mono">
                <span className="text-base font-bold text-[var(--ws-color-text)]">
                  预测：{evalRes.dlPred}
                </span>
                <span className={evalRes.dlOk ? "text-[var(--ws-color-success)]" : "text-amber-700"}>
                  {evalRes.dlOk ? "稳健命中" : "也受干扰"} · {evalRes.dlConf}%
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--ws-color-surface)]">
                <div
                  className="h-full bg-[var(--ws-color-primary)] transition-all"
                  style={{ width: `${evalRes.dlConf}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
