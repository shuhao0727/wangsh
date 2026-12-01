import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Flag,
  Lightbulb,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LABELS, type KnnLabel } from "@/services/knn";
import { cn } from "@/lib/utils";
import {
  DEFAULT_EXPERIMENT_CONFIG,
  DIMENSION_META,
  evaluateLoocv,
  EXPLORE_HINT_CARDS,
  EXPLORE_QUESTION_OPTIONS,
  EXPLORE_RULE_OPTIONS,
  LABEL_META,
  MYSTERY_STUDENTS,
  predictKnnPoint,
} from "./knnData";
import { KnnInteractiveCanvas } from "./KnnInteractiveCanvas";
import type { GroupExploreState, KnnExperimentConfig, KnnStudentSample } from "./types";

interface KnnStepExploreProps {
  samples: KnnStudentSample[];
  onUpdateSample: (id: string, patch: Partial<KnnStudentSample>) => void;
  onAddSample: (sample: KnnStudentSample) => void;
  onDeleteSample: (id: string) => void;
  onResetSamples: () => void;
  onExportCsv: () => void;
  myProfile: [number, number, number, number, number, number];
  onChangeMyProfile: (next: [number, number, number, number, number, number]) => void;
  state: GroupExploreState;
  onChangeState: (next: GroupExploreState) => void;
  projectorMode: boolean;
  onNext: () => void;
}

export const KnnStepExplore: React.FC<KnnStepExploreProps> = ({
  samples,
  onUpdateSample,
  onAddSample,
  onDeleteSample,
  onResetSamples,
  onExportCsv,
  myProfile,
  onChangeMyProfile,
  state,
  onChangeState,
  projectorMode,
  onNext,
}) => {
  // 2.1 动态数据工作台状态
  const [tableFilter, setTableFilter] = useState<KnnLabel | "全部">("全部");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [sortDim, setSortDim] = useState<number>(0);
  const [addingRow, setAddingRow] = useState(false);
  const [newName, setNewName] = useState("新同学");
  const [newLabel, setNewLabel] = useState<KnnLabel>("球类对抗");
  const [newFeatures, setNewFeatures] = useState<[number, number, number, number, number, number]>([
    4, 3, 3, 2, 4, 4,
  ]);

  // 2.2 动态分布探索状态（支持小陈/小林/小周/输入我自己/自由拖动）
  const [targetMode, setTargetMode] = useState<"A" | "B" | "C" | "me">("me");
  const [xIndex, setXIndex] = useState(0);
  const [yIndex, setYIndex] = useState(2);
  const [showRuler, setShowRuler] = useState(true);
  const [selectedSample, setSelectedSample] = useState<KnnStudentSample | null>(null);
  const [showHints, setShowHints] = useState(false);

  const activeQueryFeatures = useMemo(() => {
    if (targetMode === "A") return MYSTERY_STUDENTS[0].features;
    if (targetMode === "B") return MYSTERY_STUDENTS[1].features;
    if (targetMode === "C") return MYSTERY_STUDENTS[2].features;
    return myProfile;
  }, [targetMode, myProfile]);

  const activeQueryName =
    targetMode === "A"
      ? "A 小陈"
      : targetMode === "B"
        ? "B 小林"
        : targetMode === "C"
          ? "C 小周"
          : "我自己";

  const exploreConfig: KnnExperimentConfig = useMemo(
    () => ({
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: 5,
      xIndex,
      yIndex,
      featureScope: "2d",
      metric: "euclidean",
      scaleTrap: false,
      normalize: false,
      excludeOutliers: false,
    }),
    [xIndex, yIndex],
  );

  const rulerPrediction = useMemo(
    () => (showRuler ? predictKnnPoint(activeQueryFeatures, samples, exploreConfig) : null),
    [showRuler, activeQueryFeatures, samples, exploreConfig],
  );

  const axisClarityScore = useMemo(
    () => Math.round(evaluateLoocv(samples, exploreConfig).accuracy),
    [samples, exploreConfig],
  );
  const currentAxisPairName = `${DIMENSION_META[xIndex]?.name} × ${DIMENSION_META[yIndex]?.name}`;

  const recordBestAxis = (nextX: number, nextY: number) => {
    const score = Math.round(
      evaluateLoocv(samples, { ...exploreConfig, xIndex: nextX, yIndex: nextY }).accuracy,
    );
    if (score > (state.bestAxisScore ?? 0)) {
      onChangeState({
        ...state,
        bestAxisScore: score,
        bestAxisPair: `${DIMENSION_META[nextX]?.name} × ${DIMENSION_META[nextY]?.name}`,
      });
    }
  };

  const filteredTableSamples = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    const base = samples.filter((s) => {
      if (tableFilter !== "全部" && s.label !== tableFilter) return false;
      if (kw && !s.name.toLowerCase().includes(kw) && !s.label.includes(kw)) return false;
      return true;
    });
    return [...base].sort((a, b) => b.features[sortDim] - a.features[sortDim]);
  }, [samples, tableFilter, searchKeyword, sortDim]);

  const totalOutliers = useMemo(() => samples.filter((s) => s.isOutlier).length, [samples]);
  const hitOutliers = useMemo(
    () => state.flaggedIds.filter((id) => samples.find((s) => s.id === id)?.isOutlier).length,
    [state.flaggedIds, samples],
  );

  const handleConfirmAdd = () => {
    const cleanName = newName.trim() || `自建${samples.length + 1}`;
    onAddSample({
      id: `USR-${Date.now()}`,
      name: cleanName,
      label: newLabel,
      features: [...newFeatures] as [number, number, number, number, number, number],
      note: "学生在平台上动态新增的样本",
    });
    setAddingRow(false);
    setNewName(`自建${samples.length + 2}`);
  };

  const handleDragMyPoint = (x: number, y: number) => {
    const next = [...myProfile] as [number, number, number, number, number, number];
    next[xIndex] = Math.round(x);
    next[yIndex] = Math.round(y);
    onChangeMyProfile(next);
    setTargetMode("me");
  };

  const toggleFlag = (id: string) => {
    const exists = state.flaggedIds.includes(id);
    onChangeState({
      ...state,
      flaggedIds: exists ? state.flaggedIds.filter((x) => x !== id) : [...state.flaggedIds, id],
    });
  };

  const toggleFeatureChoice = (idx: number) => {
    const exists = state.selectedFeatures.includes(idx);
    onChangeState({
      ...state,
      selectedFeatures: exists
        ? state.selectedFeatures.filter((i) => i !== idx)
        : [...state.selectedFeatures, idx].slice(-2),
    });
  };

  const allPredicted = MYSTERY_STUDENTS.every((m) => Boolean(state.predictions[m.id]));
  const correctGuessCount = MYSTERY_STUDENTS.filter(
    (m) => state.predictions[m.id] === m.trueLabel,
  ).length;

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-10 pb-10">
      <header className="space-y-2 border-b border-[var(--ws-color-border-secondary)] pb-5">
        <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
          02 · 小组探究（约 8 分钟 · 动态数据平台）
        </span>
        <h2
          className={`m-0 font-semibold text-[var(--ws-color-text)] ${
            projectorMode ? "text-3xl" : "text-2xl"
          }`}
        >
          亲手翻改班级数据、把「你自己」放进坐标图，看看人群是怎么分开的
        </h2>
        <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
          这不是静态展示表——你可以<strong>直接修改表格里的数值或类别、添加自己进训练集、或者动态输入自己的 6 项运动天数</strong>，改动会实时联动整节课的所有实验和 Python 代码！
        </p>
      </header>

      {/* ── 2.1 动态班级数据工作台 ── */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="m-0 text-base font-semibold text-[var(--ws-color-text)]">
              探究 2.1 · 动态班级档案工作台（可直接增删改数据，全课实时同步）
            </h3>
            <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
              点击任意同学的类别或天数可直接修改；找到自相矛盾的乱填卷可点「标疑」或直接修正/删除，看看数据清洗怎么立刻影响分布！
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {totalOutliers > 0 && (
              <span className="rounded-md bg-[var(--ws-color-primary-soft)] px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-[var(--ws-color-primary)]">
                侦探标疑 {hitOutliers}/{totalOutliers}
              </span>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => setAddingRow((v) => !v)}
              className="h-8 gap-1 px-3 text-xs"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>新增同学数据</span>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onExportCsv} className="h-8 gap-1 px-2.5 text-xs">
              <Download className="h-3.5 w-3.5" />
              <span>导出 CSV</span>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onResetSamples} className="h-8 gap-1 px-2.5 text-xs">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>恢复初始</span>
            </Button>
          </div>
        </div>

        {/* 新增同学动态表单 */}
        {addingRow && (
          <div className="space-y-3 rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-4 text-xs">
            <div className="font-semibold text-[var(--ws-color-primary)]">
              动态录入新同学（可填你自己或故意造一条极端测试数据加入班级！）
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-8">
              <label className="flex flex-col gap-1">
                <span className="text-[var(--ws-color-text-secondary)]">姓名/编号</span>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="h-8 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[var(--ws-color-text-secondary)]">运动类别</span>
                <select
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value as KnnLabel)}
                  className="h-8 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
                >
                  {LABELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              {DIMENSION_META.map((d) => (
                <label key={d.index} className="flex flex-col gap-1">
                  <span className="truncate text-[var(--ws-color-text-secondary)]">{d.name.slice(0, 2)}(0~7)</span>
                  <input
                    type="number"
                    min={0}
                    max={7}
                    value={newFeatures[d.index]}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(7, Number(e.target.value) || 0));
                      const next = [...newFeatures] as [number, number, number, number, number, number];
                      next[d.index] = v;
                      setNewFeatures(next);
                    }}
                    className="h-8 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 font-mono text-xs tabular-nums"
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setAddingRow(false)} className="h-7 text-xs">
                取消
              </Button>
              <Button type="button" size="sm" onClick={handleConfirmAdd} className="h-7 gap-1 text-xs">
                <Plus className="h-3.5 w-3.5" />
                <span>确认加入班级数据</span>
              </Button>
            </div>
          </div>
        )}

        {/* 筛选 + 搜索条 */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["全部", ...LABELS] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTableFilter(cat)}
                className={cn(
                  "rounded-md border px-2.5 py-1 font-medium transition-colors",
                  tableFilter === cat
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--ws-color-text-tertiary)]" />
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="搜索学号或类别..."
              className="h-8 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] pl-8 pr-3 text-xs"
            />
          </div>
        </div>

        {/* 可直接编辑的班级样本表 */}
        <div className="max-h-[340px] overflow-auto rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]">
              <tr className="border-b border-[var(--ws-color-border-secondary)]">
                <th className="px-3 py-2.5 font-semibold">同学</th>
                <th className="px-3 py-2.5 font-semibold">类别（可改）</th>
                {DIMENSION_META.map((d) => (
                  <th key={d.index} className="px-2 py-2.5 text-center font-semibold">
                    <button
                      type="button"
                      onClick={() => setSortDim(d.index)}
                      className={cn(
                        "hover:text-[var(--ws-color-primary)]",
                        sortDim === d.index && "text-[var(--ws-color-primary)] underline underline-offset-4",
                      )}
                    >
                      {d.name.slice(0, 2)}
                    </button>
                  </th>
                ))}
                <th className="px-3 py-2.5 text-right font-semibold">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ws-color-border-secondary)] font-mono tabular-nums">
              {filteredTableSamples.map((s) => {
                const flagged = state.flaggedIds.includes(s.id);
                return (
                  <tr
                    key={s.id}
                    className={cn(
                      "transition-colors hover:bg-[var(--ws-color-surface-2)]",
                      flagged && s.isOutlier && "bg-amber-50/70",
                    )}
                  >
                    <td className="px-3 py-1.5 font-sans font-medium text-[var(--ws-color-text)]">
                      {s.name}
                    </td>
                    <td className="px-3 py-1.5 font-sans">
                      <select
                        value={s.label}
                        aria-label={`修改${s.name}运动类别`}
                        onChange={(e) => onUpdateSample(s.id, { label: e.target.value as KnnLabel })}
                        className="h-7 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-1.5 text-xs font-medium"
                        style={{ color: LABEL_META[s.label].color }}
                      >
                        {LABELS.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    {s.features.map((v, idx) => (
                      <td key={idx} className="px-1.5 py-1.5 text-center">
                        <input
                          type="number"
                          min={0}
                          max={7}
                          value={v}
                          aria-label={`${s.name}${DIMENSION_META[idx].name}`}
                          onChange={(e) => {
                            const nextVal = Math.max(0, Math.min(7, Number(e.target.value) || 0));
                            const nextFeats = [...s.features] as [number, number, number, number, number, number];
                            nextFeats[idx] = nextVal;
                            onUpdateSample(s.id, { features: nextFeats });
                          }}
                          className={cn(
                            "h-7 w-12 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-center font-mono text-xs transition-colors hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)] focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none",
                            v >= 6
                              ? "font-bold text-[var(--ws-color-primary)]"
                              : "text-[var(--ws-color-text)]",
                          )}
                        />
                      </td>
                    ))}
                    <td className="px-3 py-1.5 text-right font-sans">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleFlag(s.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs",
                            flagged
                              ? s.isOutlier
                                ? "border-amber-400 bg-amber-100 font-medium text-amber-900"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]"
                              : "border-transparent text-[var(--ws-color-text-tertiary)] hover:border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          <Flag className="h-3 w-3" />
                          <span>{flagged ? (s.isOutlier ? "找对了" : "正常") : "标疑"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSample(s.id)}
                          disabled={samples.length <= 5}
                          className="rounded p-1 text-[var(--ws-color-text-tertiary)] hover:text-red-600 disabled:opacity-30"
                          title="删除该同学样本"
                          aria-label={`删除${s.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── 2.2 动态分布探索台（把「我自己」放进全班分布图！） ── */}
      <section className="space-y-4 border-t border-[var(--ws-color-border-secondary)] pt-8">
        <div className="space-y-1">
          <h3 className="m-0 text-base font-semibold text-[var(--ws-color-text)]">
            探究 2.2 · 把「你自己」或转学生放进二维图，比比哪对特征轴分得最开
          </h3>
          <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
            <strong>动手操作：</strong>调整右侧你自己的 6 项运动天数（或直接拖动图上星标），同时切换 X/Y 轴，看「分群清晰度评分」怎么跳动、离你最近的 5 位同学是谁！
          </p>
        </div>

        {/* 切换定位对象 + X/Y 轴 + 清晰度评分 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-[var(--ws-color-text-secondary)]">图上星标：</span>
            {(
              [
                { k: "me", l: "★ 我自己（可调）" },
                { k: "A", l: "A 小陈" },
                { k: "B", l: "B 小林" },
                { k: "C", l: "C 小周" },
              ] as const
            ).map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setTargetMode(t.k)}
                className={cn(
                  "rounded-md border px-2.5 py-1 font-medium transition-colors",
                  targetMode === t.k
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                    : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                )}
              >
                {t.l}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={xIndex}
              onChange={(e) => {
                const v = Number(e.target.value);
                const nextY = v === yIndex ? (xIndex !== v ? xIndex : (v + 1) % 6) : yIndex;
                setXIndex(v);
                if (nextY !== yIndex) setYIndex(nextY);
                recordBestAxis(v, nextY);
              }}
              aria-label="选择横轴特征"
              className="h-8 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
            >
              {DIMENSION_META.map((d) => (
                <option key={d.index} value={d.index}>
                  横轴：{d.name}
                </option>
              ))}
            </select>
            <select
              value={yIndex}
              onChange={(e) => {
                const v = Number(e.target.value);
                const nextX = v === xIndex ? (yIndex !== v ? yIndex : (v + 1) % 6) : xIndex;
                setYIndex(v);
                if (nextX !== xIndex) setXIndex(nextX);
                recordBestAxis(nextX, v);
              }}
              aria-label="选择纵轴特征"
              className="h-8 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
            >
              {DIMENSION_META.map((d) => (
                <option key={d.index} value={d.index}>
                  纵轴：{d.name}
                </option>
              ))}
            </select>
            <label className="inline-flex cursor-pointer items-center gap-1.5 pl-1 text-[var(--ws-color-text-secondary)]">
              <input
                type="checkbox"
                checked={showRuler}
                onChange={(e) => setShowRuler(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--ws-color-primary)]"
              />
              <span>连出最近 5 人</span>
            </label>
          </div>
        </div>

        {/* 实时特征清晰度评分条 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-[var(--ws-color-text)]">
              视角「{currentAxisPairName}」分群清晰度：
            </span>
            <span className="rounded bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-mono text-sm font-bold tabular-nums text-[var(--ws-color-primary)]">
              {axisClarityScore} 分
            </span>
            <span className="text-[var(--ws-color-text-secondary)]">
              {axisClarityScore >= 75
                ? "分群很清晰！还能试出更高分吗？"
                : "部分人群重叠，试试切换其他特征轴！"}
            </span>
          </div>
          {state.bestAxisPair && (
            <span className="font-mono text-xs tabular-nums text-[var(--ws-color-primary)]">
              小组纪录：{state.bestAxisPair}（{state.bestAxisScore}分）
            </span>
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-8">
            <KnnInteractiveCanvas
              samples={samples}
              config={exploreConfig}
              queryFeatures={activeQueryFeatures}
              queryLabelText={activeQueryName}
              prediction={rulerPrediction}
              interactiveQuery
              onChangeQueryPoint={handleDragMyPoint}
              showBoundary={false}
              showNeighbors={showRuler}
              selectedSampleId={selectedSample?.id ?? null}
              onSelectSample={setSelectedSample}
              projectorMode={projectorMode}
            />
          </div>

          {/* 右侧：动态输入「我自己」6 维天数 + 实时最近 5 邻居明细 */}
          <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs lg:col-span-4">
            <div className="font-semibold text-[var(--ws-color-text)]">
              {targetMode === "me"
                ? "输入你自己的 7 天运动记录（实时定位）"
                : `正在查看：${activeQueryName} 的 6 项记录`}
            </div>
            <div className="space-y-2.5">
              {DIMENSION_META.map((d) => {
                const val = activeQueryFeatures[d.index];
                return (
                  <div key={d.index} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[var(--ws-color-text-secondary)]">{d.name}</span>
                      <span className="font-mono font-bold tabular-nums text-[var(--ws-color-text)]">
                        {val} 天
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={7}
                      step={1}
                      value={val}
                      onChange={(e) => {
                        const next = [...myProfile] as [number, number, number, number, number, number];
                        next[d.index] = Number(e.target.value);
                        onChangeMyProfile(next);
                        setTargetMode("me");
                      }}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </div>
                );
              })}
            </div>

            {rulerPrediction && (
              <div className="border-t border-[var(--ws-color-border-secondary)] pt-3">
                <div className="mb-1.5 font-semibold text-[var(--ws-color-text)]">
                  当前视角下离「{activeQueryName}」最近的 5 位同学：
                </div>
                <div className="space-y-1">
                  {rulerPrediction.neighbors.map((n) => (
                    <div
                      key={n.sample.id}
                      className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono tabular-nums"
                    >
                      <span className="font-sans font-medium text-[var(--ws-color-text)]">
                        {n.rank}. {n.sample.name}
                      </span>
                      <span className="flex items-center gap-2">
                        <span
                          className="rounded px-1.5 py-0.5 font-sans text-xs font-medium text-white"
                          style={{ backgroundColor: LABEL_META[n.sample.label].color }}
                        >
                          {LABEL_META[n.sample.label].shortName}
                        </span>
                        <span className="text-[var(--ws-color-text-tertiary)]">
                          d={n.distance.toFixed(1)}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 折叠线索卡 */}
        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
          <button
            type="button"
            onClick={() => setShowHints((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]"
          >
            <span className="inline-flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-[var(--ws-color-primary)]" />
              <span>需要启发？点此翻看 3 张「思路线索卡」</span>
            </span>
            {showHints ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
          {showHints && (
            <div className="grid gap-3 border-t border-[var(--ws-color-border-secondary)] p-4 md:grid-cols-3">
              {EXPLORE_HINT_CARDS.map((card) => (
                <div key={card.id} className="rounded-md bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed">
                  <div className="font-semibold text-[var(--ws-color-primary)]">{card.tag}</div>
                  <div className="mt-1 font-semibold text-[var(--ws-color-text)]">{card.title}</div>
                  <p className="mt-1.5 m-0 text-[var(--ws-color-text-secondary)]">{card.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── 2.3 开放式小组记录（可自由输入，不再锁死下拉框） ── */}
      <section className="space-y-5 border-t border-[var(--ws-color-border-secondary)] pt-8">
        <div className="space-y-1">
          <h3 className="m-0 text-base font-semibold text-[var(--ws-color-text)]">
            探究 2.3 · 写下小组自己的判断规则与疑问
          </h3>
          <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
            先为 3 位转学生做判断，再用自己的话总结规律和疑问（也可点击下方灵感标签快速参考）。
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {MYSTERY_STUDENTS.map((m) => {
            const picked = state.predictions[m.id] || "";
            const isRight = state.revealedCheck && picked === m.trueLabel;
            const isWrong = state.revealedCheck && picked !== "" && picked !== m.trueLabel;
            return (
              <div
                key={m.id}
                className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4"
              >
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    {m.code} · {m.name.replace("转学生 · ", "")}
                  </span>
                  {isRight && (
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-success)]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      猜中
                    </span>
                  )}
                  {isWrong && <span className="font-medium text-amber-700">真实：{m.trueLabel}</span>}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {LABELS.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        onChangeState({
                          ...state,
                          predictions: { ...state.predictions, [m.id]: label },
                        })
                      }
                      className={cn(
                        "rounded border py-1.5 text-xs font-medium transition-colors",
                        picked === label
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {LABEL_META[label].shortName}
                    </button>
                  ))}
                </div>
                {state.revealedCheck && (
                  <p className="mt-2 m-0 text-xs leading-snug text-[var(--ws-color-text-secondary)]">
                    {m.hint}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!allPredicted}
            onClick={() => onChangeState({ ...state, revealedCheck: true })}
            className="h-8 text-xs"
          >
            {state.revealedCheck
              ? `已核对：小组猜中 ${correctGuessCount} / 3 人`
              : allPredicted
                ? "核对 3 位转学生真实类别"
                : "选完 3 位同学预测后可核对"}
          </Button>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[var(--ws-color-text-secondary)]">最有效特征（选 2 项）：</span>
            {DIMENSION_META.map((d) => {
              const active = state.selectedFeatures.includes(d.index);
              return (
                <button
                  key={d.index}
                  type="button"
                  onClick={() => toggleFeatureChoice(d.index)}
                  className={cn(
                    "rounded border px-2 py-0.5 text-xs font-medium",
                    active
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                  )}
                >
                  {d.name.slice(0, 2)}
                </button>
              );
            })}
          </div>
        </div>

        {/* 开放式自由输入（带灵感胶囊） */}
        <div className="grid gap-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 md:grid-cols-2">
          <div className="space-y-2 text-xs">
            <label className="font-semibold text-[var(--ws-color-text)]">
              小组发明的判断方法（自由输入，或点下方胶囊参考）
            </label>
            <textarea
              rows={2}
              value={state.ruleIdea}
              onChange={(e) => onChangeState({ ...state, ruleIdea: e.target.value })}
              placeholder="用你们自己的话写下：拿到一个新同学的数据，怎么一步步判断他的运动类别？"
              className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5 text-xs leading-relaxed"
            />
            <div className="flex flex-wrap gap-1.5">
              {EXPLORE_RULE_OPTIONS.slice(0, 3).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChangeState({ ...state, ruleIdea: opt })}
                  className="rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-0.5 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                >
                  + {opt.slice(0, 14)}...
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <label className="font-semibold text-[var(--ws-color-text)]">
              探索中遇到最想解决的疑问（自由输入，带进理论讲解）
            </label>
            <textarea
              rows={2}
              value={state.customQuestion || state.selectedQuestion}
              onChange={(e) =>
                onChangeState({ ...state, customQuestion: e.target.value, selectedQuestion: "" })
              }
              placeholder="比如：平票怎么判？6 项特征怎么一起算距离？乱填的数据怎么办？"
              className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5 text-xs leading-relaxed"
            />
            <div className="flex flex-wrap gap-1.5">
              {EXPLORE_QUESTION_OPTIONS.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() =>
                    onChangeState({ ...state, customQuestion: q, selectedQuestion: q })
                  }
                  className="rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-0.5 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                >
                  + {q.slice(0, 14)}...
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="button" onClick={onNext} className="h-10 gap-1.5 px-5 text-sm font-semibold">
            <span>带着小组发现与疑问，进入 ③ 理论讲解</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </section>
    </div>
  );
};
