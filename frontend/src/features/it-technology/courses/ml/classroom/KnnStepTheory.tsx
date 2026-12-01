import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DEFAULT_EXPERIMENT_CONFIG,
  DIMENSION_META,
  LABEL_META,
  predictKnnPoint,
} from "./knnData";
import { KnnInteractiveCanvas } from "./KnnInteractiveCanvas";
import type {
  DistanceMetric,
  GroupExploreState,
  KnnExperimentConfig,
  KnnStudentSample,
  VotingMode,
} from "./types";

interface KnnStepTheoryProps {
  samples: KnnStudentSample[];
  exploreState: GroupExploreState;
  projectorMode: boolean;
  onNext: () => void;
}

const SLIDES = [
  {
    id: 0,
    num: "01",
    short: "特征与坐标",
    title: "把每位同学变成坐标系里的一个点",
    summary:
      "每项运动天数就是「特征（Feature）」，运动类别就是「标签（Label）」。点击左侧任意圆点查看「6 维问卷 → 2D 坐标」映射，也可在右上角自由切换横纵轴。",
  },
  {
    id: 1,
    num: "02",
    short: "距离尺子",
    title: "对比「欧氏直线」与「曼哈顿街区」两种距离尺子",
    summary:
      "拖动星标实时看两种距离公式的差别：欧氏距离走直线斜边，曼哈顿距离像在城市街区走直角折线。二者都能轻松推广到全部 6 维！",
  },
  {
    id: 2,
    num: "03",
    short: "投票与加权",
    title: "圈出最近的 K 位邻居：等权投票 vs 距离加权",
    summary:
      "当 K 取偶数或站在边界时容易出现平票。试试切换「距离加权投票（越近权重越大）」，观察右侧逐位邻居投票榜如何瞬间打破平局！",
  },
  {
    id: 3,
    num: "04",
    short: "迈向试验场",
    title: "原理只有三步，接下来进试验场亲手「攻破并掌控」它",
    summary:
      "纸上谈兵到此为止。下一步你会亲自当攻击者投卧底骗翻 AI、用单位炸弹测出归一化威力、在自由画布造世界，并用纯 Python 代码接管全班评测！",
  },
] as const;

export const KnnStepTheory: React.FC<KnnStepTheoryProps> = ({
  samples,
  exploreState,
  projectorMode,
  onNext,
}) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [xIndex, setXIndex] = useState(0);
  const [yIndex, setYIndex] = useState(2);
  const [queryPoint, setQueryPoint] = useState<[number, number]>([4.2, 3.6]);
  const [demoMetric, setDemoMetric] = useState<DistanceMetric>("euclidean");
  const [demoK, setDemoK] = useState<number>(4);
  const [demoVoting, setDemoVoting] = useState<VotingMode>("uniform");
  const [focusedSample, setFocusedSample] = useState<KnnStudentSample | null>(samples[0] ?? null);

  const groupQuestion = exploreState.customQuestion.trim() || exploreState.selectedQuestion;
  const slide = SLIDES[slideIdx];

  const queryFeatures = useMemo(() => {
    const arr = [3, 3, 3, 3, 3, 3];
    arr[xIndex] = queryPoint[0];
    arr[yIndex] = queryPoint[1];
    return arr;
  }, [queryPoint, xIndex, yIndex]);

  const activeConfig: KnnExperimentConfig = useMemo(
    () => ({
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: slideIdx === 2 ? demoK : slideIdx === 1 ? 1 : 5,
      xIndex,
      yIndex,
      metric: slideIdx === 1 ? demoMetric : "euclidean",
      voting: slideIdx === 2 ? demoVoting : "uniform",
    }),
    [slideIdx, demoK, xIndex, yIndex, demoMetric, demoVoting],
  );

  const prediction = useMemo(
    () => predictKnnPoint(queryFeatures, samples, activeConfig),
    [queryFeatures, samples, activeConfig],
  );
  const nearest = prediction.neighbors[0] ?? null;

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-7 pb-10">
      <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
            03 · 理论讲解（约 8 分钟 · 可交互动态图解）
          </span>
          {slideIdx < 3 && (
            <div className="flex items-center gap-2 text-xs">
              <select
                value={xIndex}
                aria-label="选择理论图解横轴"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  const nextY = v === yIndex ? (xIndex !== v ? xIndex : (v + 1) % 6) : yIndex;
                  setXIndex(v);
                  if (nextY !== yIndex) setYIndex(nextY);
                }}
                className="h-7 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
              >
                {DIMENSION_META.map((d) => (
                  <option key={d.index} value={d.index}>
                    X：{d.name}
                  </option>
                ))}
              </select>
              <select
                value={yIndex}
                aria-label="选择理论图解纵轴"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  const nextX = v === xIndex ? (yIndex !== v ? yIndex : (v + 1) % 6) : xIndex;
                  setYIndex(v);
                  if (nextX !== xIndex) setXIndex(nextX);
                }}
                className="h-7 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
              >
                {DIMENSION_META.map((d) => (
                  <option key={d.index} value={d.index}>
                    Y：{d.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {groupQuestion && (
          <div className="flex items-center gap-2 rounded-md bg-[var(--ws-color-primary-soft)] px-3.5 py-2 text-xs text-[var(--ws-color-text)]">
            <MessageCircleQuestion className="h-4 w-4 shrink-0 text-[var(--ws-color-primary)]" />
            <span>
              <strong className="text-[var(--ws-color-primary)]">回应你们小组的疑问：</strong>「
              {groupQuestion}」
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
          {SLIDES.map((item) => {
            const active = item.id === slideIdx;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSlideIdx(item.id)}
                className={cn(
                  "flex items-center gap-2 rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors",
                  active
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
                )}
              >
                <span className="font-mono font-bold tabular-nums">{item.num}</span>
                <span>{item.short}</span>
              </button>
            );
          })}
        </div>
      </header>

      <section className="space-y-2">
        <h2
          className={`m-0 font-semibold text-[var(--ws-color-text)] ${
            projectorMode ? "text-3xl" : "text-2xl"
          }`}
        >
          {slide.num} · {slide.title}
        </h2>
        <p
          className={`m-0 leading-relaxed text-[var(--ws-color-text-secondary)] ${
            projectorMode ? "text-base" : "text-sm"
          }`}
        >
          {slide.summary}
        </p>
      </section>

      {slideIdx < 3 ? (
        <section className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-8">
            <KnnInteractiveCanvas
              samples={samples}
              config={activeConfig}
              queryFeatures={queryFeatures}
              queryLabelText={slideIdx === 0 ? "新同学位置" : "拖动我实时算"}
              prediction={prediction}
              interactiveQuery={slideIdx === 1 || slideIdx === 2}
              onChangeQueryPoint={(x, y) => setQueryPoint([x, y])}
              showBoundary={false}
              showNeighbors={slideIdx >= 1}
              showDistanceTriangle={slideIdx === 1 && demoMetric === "euclidean"}
              selectedSampleId={slideIdx === 0 ? focusedSample?.id ?? null : null}
              onSelectSample={setFocusedSample}
              projectorMode={projectorMode}
            />
          </div>

          <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-4">
            {slideIdx === 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    问卷数据 → 空间坐标映射卡
                  </span>
                  <span className="text-xs text-[var(--ws-color-text-tertiary)]">
                    点左图圆点切换
                  </span>
                </div>
                {focusedSample ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-[var(--ws-color-text)]">
                          {focusedSample.name}
                        </span>
                        <span
                          className="rounded px-2 py-0.5 text-xs font-semibold text-white"
                          style={{ backgroundColor: LABEL_META[focusedSample.label].color }}
                        >
                          标签：{focusedSample.label}
                        </span>
                      </div>
                      <div className="font-mono text-xs font-semibold tabular-nums text-[var(--ws-color-primary)]">
                        当前 2D 投影 = ({focusedSample.features[xIndex]}, {focusedSample.features[yIndex]})
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-medium text-[var(--ws-color-text-tertiary)]">
                        6 维特征向量（高亮为当前画布横/纵轴）：
                      </div>
                      {DIMENSION_META.map((dim) => {
                        const val = focusedSample.features[dim.index];
                        const isAxis = dim.index === xIndex || dim.index === yIndex;
                        return (
                          <div key={dim.index} className="space-y-0.5">
                            <div className="flex items-center justify-between text-xs">
                              <span
                                className={cn(
                                  isAxis
                                    ? "font-semibold text-[var(--ws-color-primary)]"
                                    : "text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                {dim.name}
                                {dim.index === xIndex ? " (X)" : dim.index === yIndex ? " (Y)" : ""}
                              </span>
                              <span className="font-mono font-semibold tabular-nums">
                                {val} 天
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${(val / 7) * 100}%`,
                                  backgroundColor: isAxis ? "var(--ws-color-primary)" : "#94A3B8",
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="text-[var(--ws-color-text-tertiary)]">请点击左侧画布上的圆点</div>
                )}
              </div>
            )}

            {slideIdx === 1 && nearest && (
              <div className="space-y-3">
                <div className="font-semibold text-[var(--ws-color-text)]">切换距离尺子对比</div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { k: "euclidean", l: "欧氏距离（直线）" },
                      { k: "manhattan", l: "曼哈顿（街区折线）" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.k}
                      type="button"
                      onClick={() => setDemoMetric(m.k)}
                      className={cn(
                        "rounded-md border py-2 font-medium",
                        demoMetric === m.k
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {m.l}
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 font-mono tabular-nums">
                  <div className="font-sans font-semibold text-[var(--ws-color-text)]">
                    到最近同学 {nearest.sample.name} 的实时算式：
                  </div>
                  <div className="text-[var(--ws-color-text-secondary)]">
                    Δx = |{queryPoint[0].toFixed(1)} − {nearest.sample.features[xIndex]}| ={" "}
                    {Math.abs(queryPoint[0] - nearest.sample.features[xIndex]).toFixed(1)}
                  </div>
                  <div className="text-[var(--ws-color-text-secondary)]">
                    Δy = |{queryPoint[1].toFixed(1)} − {nearest.sample.features[yIndex]}| ={" "}
                    {Math.abs(queryPoint[1] - nearest.sample.features[yIndex]).toFixed(1)}
                  </div>
                  <div className="border-t border-[var(--ws-color-border-secondary)] pt-2 text-sm font-bold text-[var(--ws-color-primary)]">
                    {demoMetric === "euclidean"
                      ? `d = √(Δx² + Δy²) = ${nearest.distance.toFixed(2)}`
                      : `d = Δx + Δy = ${nearest.distance.toFixed(2)}`}
                  </div>
                </div>

                {/* 同一点的 3 种距离尺子实时对比 */}
                {(() => {
                  const dx = Math.abs(queryPoint[0] - nearest.sample.features[xIndex]);
                  const dy = Math.abs(queryPoint[1] - nearest.sample.features[yIndex]);
                  const l2 = Math.hypot(dx, dy);
                  const l1 = dx + dy;
                  const linf = Math.max(dx, dy);
                  return (
                    <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] p-3">
                      <div className="text-xs font-semibold text-[var(--ws-color-text-secondary)]">
                        同一对点的 3 把距离尺子实时对照
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums">
                        <div className="rounded bg-[var(--ws-color-surface-2)] p-2 text-center">
                          <div className="font-sans text-xs text-[var(--ws-color-text-tertiary)]">欧氏 L2</div>
                          <div className="mt-0.5 text-sm font-bold text-[var(--ws-color-primary)]">{l2.toFixed(2)}</div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface-2)] p-2 text-center">
                          <div className="font-sans text-xs text-[var(--ws-color-text-tertiary)]">曼哈顿 L1</div>
                          <div className="mt-0.5 text-sm font-bold text-indigo-600">{l1.toFixed(2)}</div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface-2)] p-2 text-center">
                          <div className="font-sans text-xs text-[var(--ws-color-text-tertiary)]">切比雪夫</div>
                          <div className="mt-0.5 text-sm font-bold text-amber-700">{linf.toFixed(2)}</div>
                        </div>
                      </div>
                      <p className="m-0 pt-1 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                        规律：恒有 <strong>切比雪夫 ≤ 欧氏 ≤ 曼哈顿</strong>；拖动左侧星标可实时验证！
                      </p>
                    </div>
                  );
                })()}
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                  <span>实时调 K 与投票方式</span>
                  <span
                    className="rounded px-2 py-0.5 text-white"
                    style={{ backgroundColor: LABEL_META[prediction.predictedLabel].color }}
                  >
                    胜出：{prediction.predictedLabel}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5, 7].map((kv) => (
                    <button
                      key={kv}
                      type="button"
                      onClick={() => setDemoK(kv)}
                      className={cn(
                        "rounded border px-2.5 py-1 font-mono font-semibold tabular-nums",
                        demoK === kv
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      K={kv}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { k: "uniform", l: "等权（每人1票）" },
                      { k: "distance", l: "距离加权（近者更重）" },
                    ] as const
                  ).map((v) => (
                    <button
                      key={v.k}
                      type="button"
                      onClick={() => setDemoVoting(v.k)}
                      className={cn(
                        "rounded border py-1.5 font-medium",
                        demoVoting === v.k
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {v.l}
                    </button>
                  ))}
                </div>

                {prediction.isTie && (
                  <div className="rounded bg-amber-50 px-2.5 py-1.5 font-medium text-amber-800">
                    出现平票！试试改奇数 K 或切「距离加权」打破僵局。
                  </div>
                )}

                <div className="space-y-1 border-t border-[var(--ws-color-border-secondary)] pt-2">
                  <div className="font-semibold text-[var(--ws-color-text-secondary)]">
                    逐位邻居投票明细：
                  </div>
                  {prediction.neighbors.map((n) => (
                    <div
                      key={n.sample.id}
                      className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono tabular-nums"
                    >
                      <span className="font-sans text-[var(--ws-color-text)]">
                        #{n.rank} {n.sample.name}
                      </span>
                      <span className="flex items-center gap-2">
                        <span
                          className="rounded px-1.5 py-0.5 font-sans text-xs text-white"
                          style={{ backgroundColor: LABEL_META[n.sample.label].color }}
                        >
                          {LABEL_META[n.sample.label].shortName}
                        </span>
                        <span className="text-[var(--ws-color-text-tertiary)]">
                          d={n.distance.toFixed(1)} · 权{n.weight.toFixed(2)}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="grid gap-4 sm:grid-cols-3">
          {[
            {
              no: "玩法 A",
              title: "🎮 骗过 AI 大作战 & 自由造世界",
              desc: "投卧底骗翻 K=1、用可调维度和倍率的单位炸弹炸崩 AI、在自由画布自创数据集并一键送进实验室评测！",
            },
            {
              no: "玩法 B",
              title: "🔬 真实科学探究实验室",
              desc: "输入自己在线预测 + 2D 错判红叉图 + 4×4 混淆矩阵 + K 曲线双对比 + 完整实验台账！",
            },
            {
              no: "玩法 C",
              title: "💻 真 Python 代码接管 + 自由试验场",
              desc: "3 关全班留一法真跑评测 + 完全开放的 Python 自由试验场，直接用代码玩转当前动态班级数据！",
            },
          ].map((item) => (
            <div
              key={item.no}
              className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5"
            >
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                {item.no}
              </span>
              <h3 className="mt-1 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                {item.title}
              </h3>
              <p className="mt-1.5 m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                {item.desc}
              </p>
            </div>
          ))}
        </section>
      )}

      <footer className="flex items-center justify-between border-t border-[var(--ws-color-border-secondary)] pt-4">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={slideIdx === 0}
          onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
          className="h-9 gap-1.5 px-3.5 text-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>上一页</span>
        </Button>

        {slideIdx < SLIDES.length - 1 ? (
          <Button
            type="button"
            size="sm"
            onClick={() => setSlideIdx((i) => Math.min(SLIDES.length - 1, i + 1))}
            className="h-9 gap-1.5 px-4 text-xs"
          >
            <span>下一页</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button type="button" onClick={onNext} className="h-9 gap-1.5 px-5 text-xs font-semibold">
            <span>进入 ④ 试验探究平台</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </footer>
    </div>
  );
};
