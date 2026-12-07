import React, { useState } from "react";
import { FastForward, Play, RotateCcw, Sliders } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MathFormula } from "../../../../classroom/MathFormula";

interface StepRow {
  step: number;
  yHat: number;
  loss: number;
  gradW1: number;
  gradW2: number;
  w1: number;
  w2: number;
}

function actFn(kind: "relu" | "sigmoid" | "tanh", z: number): { y: number; dy: number } {
  if (kind === "relu") {
    return z > 0 ? { y: z, dy: 1 } : { y: 0, dy: 0 };
  }
  if (kind === "tanh") {
    const t = Math.tanh(z);
    return { y: t, dy: 1 - t * t };
  }
  const s = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
  return { y: s, dy: s * (1 - s) };
}

export const BackpropStepperCard: React.FC = () => {
  const [x1, setX1] = useState(1.2);
  const [x2, setX2] = useState(-0.6);
  const [target, setTarget] = useState(0.9);
  const [lr, setLr] = useState(0.4);
  const [act, setAct] = useState<"relu" | "sigmoid" | "tanh">("sigmoid");
  const [weights, setWeights] = useState({ w1: 0.25, w2: -0.35, b: 0.0 });
  const [history, setHistory] = useState<StepRow[]>([]);

  const runSteps = (count: number) => {
    let { w1, w2, b } = weights;
    const nextRows: StepRow[] = [];
    const baseStep = history.length;

    for (let i = 1; i <= count; i++) {
      const z = w1 * x1 + w2 * x2 + b;
      const { y: yHat, dy } = actFn(act, z);
      const err = yHat - target;
      const loss = 0.5 * err * err;
      const dLossDz = err * dy;
      const gradW1 = dLossDz * x1;
      const gradW2 = dLossDz * x2;
      w1 = Number((w1 - lr * gradW1).toFixed(4));
      w2 = Number((w2 - lr * gradW2).toFixed(4));
      b = Number((b - lr * dLossDz).toFixed(4));
      nextRows.push({
        step: baseStep + i,
        yHat,
        loss,
        gradW1,
        gradW2,
        w1,
        w2,
      });
    }
    setWeights({ w1, w2, b });
    setHistory((prev) => [...prev, ...nextRows].slice(-8));
  };

  const resetSandbox = () => {
    setWeights({ w1: 0.25, w2: -0.35, b: 0.0 });
    setHistory([]);
  };

  const zNow = weights.w1 * x1 + weights.w2 * x2 + weights.b;
  const nowOut = actFn(act, zNow);
  const nowLoss = 0.5 * (nowOut.y - target) ** 2;

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-medium text-[var(--ws-color-text)]">
            <Sliders className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>慢动作单步反向传播沙盒（手调输入与激活，逐轮追责更新权重）</span>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            调输入与学习率，单步或连跑 10 步观察{" "}
            <MathFormula tex={String.raw`\frac{\partial L}{\partial w_i} = (\hat{y}-y)\,f'(z)\,x_i`} />{" "}
            如何拉低 Loss（试试 ReLU 负区锁死）。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" onClick={() => runSteps(1)} className="h-7 gap-1 px-2.5 text-xs">
            <Play className="h-3 w-3" />
            <span>单步前向→追责→更新</span>
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => runSteps(10)} className="h-7 gap-1 px-2.5 text-xs">
            <FastForward className="h-3 w-3" />
            <span>连跑 10 步</span>
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={resetSandbox} className="h-7 gap-1 px-2 text-xs">
            <RotateCcw className="h-3 w-3" />
            <span>重置权重</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="space-y-1">
          <span className="text-[var(--ws-color-text-secondary)]">输入 x1 = {x1.toFixed(1)}</span>
          <input type="range" min={-2} max={2} step={0.2} value={x1} onChange={(e) => setX1(Number(e.target.value))} className="w-full" />
        </label>
        <label className="space-y-1">
          <span className="text-[var(--ws-color-text-secondary)]">输入 x2 = {x2.toFixed(1)}</span>
          <input type="range" min={-2} max={2} step={0.2} value={x2} onChange={(e) => setX2(Number(e.target.value))} className="w-full" />
        </label>
        <label className="space-y-1">
          <span className="text-[var(--ws-color-text-secondary)]">目标 y = {target.toFixed(1)}</span>
          <input type="range" min={0} max={1} step={0.1} value={target} onChange={(e) => setTarget(Number(e.target.value))} className="w-full" />
        </label>
        <label className="space-y-1">
          <span className="text-[var(--ws-color-text-secondary)]">学习率 lr = {lr.toFixed(2)}</span>
          <input type="range" min={0.05} max={1.2} step={0.05} value={lr} onChange={(e) => setLr(Number(e.target.value))} className="w-full" />
        </label>
        <label className="space-y-1">
          <span className="text-[var(--ws-color-text-secondary)]">激活函数</span>
          <select
            aria-label="慢动作沙盒激活函数"
            value={act}
            onChange={(e) => setAct(e.target.value as "relu" | "sigmoid" | "tanh")}
            className="h-7 w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 text-xs"
          >
            <option value="sigmoid">Sigmoid</option>
            <option value="relu">ReLU</option>
            <option value="tanh">Tanh</option>
          </select>
        </label>
      </div>

      <div className="grid gap-2 sm:grid-cols-4 font-mono">
        <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2">
          <div className="text-[var(--ws-color-text-tertiary)]">当前预测 ŷ</div>
          <div className="mt-0.5 text-sm font-medium text-[var(--ws-color-text)]">{nowOut.y.toFixed(4)}</div>
        </div>
        <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2">
          <div className="text-[var(--ws-color-text-tertiary)]">当前 Loss</div>
          <div className="mt-0.5 text-sm font-medium text-[var(--ws-color-primary)]">{nowLoss.toFixed(4)}</div>
        </div>
        <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2">
          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
            局部导数 <MathFormula tex="f'(z)" />
          </div>
          <div className="mt-0.5 text-sm font-medium text-[var(--ws-color-text)]">{nowOut.dy.toFixed(4)}</div>
        </div>
        <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2">
          <div className="text-[var(--ws-color-text-tertiary)]">当前权重 (w1, w2)</div>
          <div className="mt-0.5 text-sm font-medium text-[var(--ws-color-text)]">
            ({weights.w1.toFixed(2)}, {weights.w2.toFixed(2)})
          </div>
        </div>
      </div>

      {history.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-[var(--ws-color-border-secondary)]">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead className="bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]">
              <tr>
                <th className="px-2.5 py-1.5">步数</th>
                <th className="px-2.5 py-1.5">预测 ŷ</th>
                <th className="px-2.5 py-1.5">Loss</th>
                <th className="px-2.5 py-1.5">
                  <MathFormula tex={String.raw`\frac{\partial L}{\partial w_1}`} />
                </th>
                <th className="px-2.5 py-1.5">更新后 w1</th>
                <th className="px-2.5 py-1.5">更新后 w2</th>
              </tr>
            </thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.step} className="border-t border-[var(--ws-color-border-secondary)]">
                  <td className="px-2.5 py-1">#{r.step}</td>
                  <td className="px-2.5 py-1">{r.yHat.toFixed(4)}</td>
                  <td className="px-2.5 py-1 font-medium text-[var(--ws-color-primary)]">{r.loss.toFixed(4)}</td>
                  <td className="px-2.5 py-1">{r.gradW1.toFixed(4)}</td>
                  <td className="px-2.5 py-1">{r.w1.toFixed(3)}</td>
                  <td className="px-2.5 py-1">{r.w2.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
