import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Grid,
  LineChart,
  ListChecks,
  Map as MapIcon,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LABELS, type KnnLabel } from "@/services/knn";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  DEFAULT_EXPERIMENT_CONFIG,
  DIMENSION_META,
  evaluateLoocv,
  LABEL_META,
  MYSTERY_STUDENTS,
  predictKnnPoint,
  scanKCurve,
  type KScanEntry,
} from "./knnData";
import { KnnInteractiveCanvas } from "./KnnInteractiveCanvas";
import { ConceptTipPopover } from "../../../classroom/ClassroomGuidance";
import { LabLogCompareStrip, type LabCompareItem } from "../../../classroom/LabLogCompareStrip";
import { MathFormula } from "../../../classroom/MathFormula";
import type {
  DistanceMetric,
  GameProgress,
  KnnExperimentConfig,
  KnnStudentSample,
  LabLogEntry,
  ScalingMode,
  VotingMode,
} from "./types";

interface KnnRealLabProps {
  samples: KnnStudentSample[];
  myProfile: [number, number, number, number, number, number];
  onChangeMyProfile: (next: [number, number, number, number, number, number]) => void;
  onAddSample?: (sample: KnnStudentSample) => void;
  progress: GameProgress;
  onAddLog: (entry: LabLogEntry) => void;
  onDeleteLog: (id: string) => void;
  projectorMode?: boolean;
  force2d?: boolean;
}

type DiagTab = "map" | "confusion" | "kscan" | "logs";

const DualKScanChart: React.FC<{
  data: KScanEntry[];
  activeK: number;
  onSelectK: (k: number) => void;
}> = ({ data, activeK, onSelectK }) => {
  const W = 560;
  const H = 228;
  const padT = 24;
  const padR = 24;
  const padB = 38;
  const padL = 48;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const xOf = (k: number) => padL + ((k - 1) / 18) * plotW;
  const yOf = (acc: number) =>
    padT + plotH - ((Math.max(20, Math.min(100, acc)) - 20) / 80) * plotH;

  const uPts = data.map((d) => `${xOf(d.k)},${yOf(d.uniformAcc)}`).join(" ");
  const dPts = data.map((d) => `${xOf(d.k)},${yOf(d.distanceAcc)}`).join(" ");

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          K=1～19 全程留一法扫描（点击圆点可直接切到该 K 值）
        </span>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[var(--ws-color-text-secondary)]">
            <span className="h-0.5 w-4 bg-[#086F60]" />
            等权投票
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--ws-color-text-secondary)]">
            <span className="h-0.5 w-4 bg-[#4F46E5]" />
            距离加权
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      >
        <rect x={padL} y={padT} width={plotW} height={plotH} fill="#FAFCFC" stroke="#E5ECEB" />
        {[20, 40, 60, 80, 100].map((v) => {
          const y = yOf(v);
          return (
            <g key={v}>
              <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#EEF3F2" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={12}
                fill="#64748B"
                className="font-mono"
              >
                {v}%
              </text>
            </g>
          );
        })}

        {/* 当前 K 竖标线 */}
        <line
          x1={xOf(activeK)}
          y1={padT}
          x2={xOf(activeK)}
          y2={padT + plotH}
          stroke="#086F60"
          strokeDasharray="4 3"
          strokeWidth={1.4}
          opacity={0.7}
        />

        <polyline fill="none" stroke="#086F60" strokeWidth={2.2} points={uPts} />
        <polyline
          fill="none"
          stroke="#4F46E5"
          strokeWidth={2.2}
          strokeDasharray="5 3"
          points={dPts}
        />

        {data.map((d) => {
          const cx = xOf(d.k);
          const isCur = d.k === activeK;
          return (
            <g
              key={d.k}
              onClick={() => onSelectK(d.k)}
              className="cursor-pointer"
            >
              <circle
                cx={cx}
                cy={yOf(d.uniformAcc)}
                r={isCur ? 5.5 : 3.5}
                fill={isCur ? "#086F60" : "#FFFFFF"}
                stroke="#086F60"
                strokeWidth={2}
              >
                <title>K={d.k} 等权: {d.uniformAcc.toFixed(1)}%</title>
              </circle>
              <circle
                cx={cx}
                cy={yOf(d.distanceAcc)}
                r={isCur ? 5 : 3.2}
                fill={isCur ? "#4F46E5" : "#FFFFFF"}
                stroke="#4F46E5"
                strokeWidth={1.8}
              >
                <title>K={d.k} 加权: {d.distanceAcc.toFixed(1)}%</title>
              </circle>
              {(d.k === 1 || d.k % 2 === 1) && (
                <text
                  x={cx}
                  y={H - 12}
                  textAnchor="middle"
                  fontSize={12}
                  fill={isCur ? "#086F60" : "#64748B"}
                  fontWeight={isCur ? 700 : 400}
                  className="font-mono"
                >
                  {d.k}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const KnnRealLab: React.FC<KnnRealLabProps> = ({
  samples,
  myProfile,
  onChangeMyProfile,
  onAddSample,
  progress,
  onAddLog,
  onDeleteLog,
  projectorMode = false,
  force2d = false,
}) => {
  const [config, setConfig] = useState<KnnExperimentConfig>({
    ...DEFAULT_EXPERIMENT_CONFIG,
    k: 5,
    featureScope: force2d ? "2d" : "6d",
    selectedDims: force2d ? [0, 2] : [0, 1, 2, 3, 4, 5],
    metric: "euclidean",
    voting: "uniform",
    scaleTrap: false,
    scaleTrapDim: 2,
    scaleTrapFactor: 2000,
    normalize: false,
    scaling: "none",
    excludeOutliers: false,
    excludedIds: [],
  });

  const [diagTab, setDiagTab] = useState<DiagTab>("map");
  const [showBoundary, setShowBoundary] = useState(true);
  const [selectedSample, setSelectedSample] = useState<KnnStudentSample | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ trueIdx: number; predIdx: number } | null>(
    null,
  );
  const [logNote, setLogNote] = useState("");
  const [showLivePredictor, setShowLivePredictor] = useState(false);
  const [addMeLabel, setAddMeLabel] = useState<KnnLabel>("球类对抗");
  const [addMeName, setAddMeName] = useState("我自己");

  const loocv = useMemo(() => evaluateLoocv(samples, config), [samples, config]);
  const kScan = useMemo(() => scanKCurve(samples, config), [samples, config]);
  const misIds = loocv.misclassifiedIds;

  // 当前实验室配置实时预测「我自己」
  const myPrediction = useMemo(
    () => predictKnnPoint(myProfile, samples, config),
    [myProfile, samples, config],
  );

  useEffect(() => {
    if (!force2d) return;
    setConfig((prev) => ({
      ...prev,
      featureScope: "2d",
      selectedDims: [0, 2],
    }));
  }, [force2d, samples]);

  const outlierCount = useMemo(() => samples.filter((s) => s.isOutlier).length, [samples]);
  const manualExcluded = config.excludedIds ?? [];

  const toggleManualExclude = (id: string) => {
    setConfig((prev) => {
      const cur = prev.excludedIds ?? [];
      const exists = cur.includes(id);
      return {
        ...prev,
        excludedIds: exists ? cur.filter((x) => x !== id) : [...cur, id],
      };
    });
  };

  const toggleCustomDim = (dimIdx: number) => {
    setConfig((prev) => {
      const cur = prev.selectedDims ?? [0, 1, 2, 3, 4, 5];
      const exists = cur.includes(dimIdx);
      if (exists && cur.length <= 1) {
        showMessage.info("至少保留 1 个特征维度");
        return prev;
      }
      const next = exists ? cur.filter((x) => x !== dimIdx) : [...cur, dimIdx].sort();
      return {
        ...prev,
        featureScope: "custom",
        selectedDims: next,
      };
    });
  };

  const buildConfigSummary = (cfg: KnnExperimentConfig) => {
    const scopeText =
      cfg.featureScope === "2d"
        ? `2D(${DIMENSION_META[cfg.xIndex]?.name}×${DIMENSION_META[cfg.yIndex]?.name})`
        : cfg.featureScope === "custom"
          ? `自选${cfg.selectedDims?.length ?? 6}维`
          : "6D全特征";
    const metricText =
      cfg.metric === "manhattan" ? "曼哈顿" : cfg.metric === "chebyshev" ? "切比雪夫" : "欧氏";
    const voteText = cfg.voting === "distance" ? "加权" : "等权";
    const scaleText =
      cfg.scaling === "zscore"
        ? "Z-Score"
        : cfg.scaling === "minmax" || cfg.normalize
          ? "Min-Max"
          : "无缩放";
    const trapText = cfg.scaleTrap
      ? ` · 陷阱(${DIMENSION_META[cfg.scaleTrapDim ?? 2]?.name}×${cfg.scaleTrapFactor ?? 2000})`
      : "";
    const cleanText = cfg.excludeOutliers ? " · 去异常" : "";
    return `K=${cfg.k} · ${scopeText} · ${metricText} · ${voteText} · ${scaleText}${trapText}${cleanText}`;
  };

  const handleSaveLog = () => {
    const summary = logNote.trim()
      ? `[${logNote.trim()}] ${buildConfigSummary(config)}`
      : buildConfigSummary(config);
    const entry: LabLogEntry = {
      id: `LOG-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary,
      accuracy: loocv.accuracy,
      correctCount: loocv.correctCount,
      totalCount: loocv.totalCount,
      config: { ...config, selectedDims: config.selectedDims ? [...config.selectedDims] : undefined, excludedIds: [...manualExcluded] },
    };
    onAddLog(entry);
    setLogNote("");
    showMessage.success(`已记录实验快照：${loocv.accuracy.toFixed(1)}%`);
  };

  const handleAddMeToDataset = () => {
    if (!onAddSample) return;
    onAddSample({
      id: `ME-${Date.now()}`,
      name: addMeName.trim() || "我自己",
      label: addMeLabel,
      features: [...myProfile] as [number, number, number, number, number, number],
      note: "实验室在线录入",
    });
    showMessage.success(`已将「${addMeName.trim() || "我自己"}」加入当前数据集，全班评测已实时刷新！`);
  };

  const filteredMisclassified = useMemo(() => {
    if (!selectedCell) return loocv.misclassifiedDetails;
    const tLabel = LABELS[selectedCell.trueIdx];
    const pLabel = LABELS[selectedCell.predIdx];
    return loocv.misclassifiedDetails.filter(
      (m) => m.sample.label === tLabel && m.predictedLabel === pLabel,
    );
  }, [loocv.misclassifiedDetails, selectedCell]);

  const bestKInfo = useMemo(() => {
    let best = { k: 1, mode: "等权", acc: 0 };
    for (const row of kScan) {
      if (row.uniformAcc > best.acc) best = { k: row.k, mode: "等权", acc: row.uniformAcc };
      if (row.distanceAcc > best.acc) best = { k: row.k, mode: "距离加权", acc: row.distanceAcc };
    }
    return best;
  }, [kScan]);

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      progress.labLogs.map((log) => ({
        id: log.id,
        label: log.summary,
        metrics: [
          { label: "留一法准确率", value: log.accuracy, unit: "%", decimals: 1, higherBetter: true },
          {
            label: "错判人数",
            value: log.totalCount - log.correctCount,
            unit: "人",
            decimals: 0,
            higherBetter: false,
          },
          { label: "命中人数", value: log.correctCount, unit: "人", decimals: 0, higherBetter: true },
          { label: "邻居数 K", value: log.config.k, decimals: 0 },
        ],
      })),
    [progress.labLogs],
  );

  return (
    <div className="space-y-5">
      {force2d && (
        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--ws-color-text)]">
          当前载入的是自创 2D 世界：实验室固定按 x/y 两个维度评分，避免把 2D 画布与班级 6 维档案混在一起比较。
        </div>
      )}
      {/* 顶部：在线预测「我自己 / 任意新同学」实时体验条 */}
      <section className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] overflow-hidden">
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 bg-[var(--ws-color-surface-2)] px-4 py-2.5",
            showLivePredictor && "border-b border-[var(--ws-color-border-secondary)]",
          )}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span className="font-semibold text-[var(--ws-color-text)]">
              实时在线预测台
            </span>
            <span className="hidden font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)] sm:inline">
              我的 6 维画像 [{myProfile.join(", ")}]
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--ws-color-text-secondary)]">当前模型预测：</span>
            <span
              className="rounded px-2 py-0.5 text-xs font-semibold text-white"
              style={{ backgroundColor: LABEL_META[myPrediction.predictedLabel].color }}
            >
              {myPrediction.predictedLabel}
            </span>
            <button
              type="button"
              onClick={() => setShowLivePredictor((v) => !v)}
              className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ws-color-primary)] hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)] transition-colors"
            >
              {showLivePredictor ? "收起滑块" : "展开调 6 项 / 加入训练集"}
            </button>
          </div>
        </div>

        {showLivePredictor && (
          <div className="grid gap-4 p-4 lg:grid-cols-12 lg:items-center">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3 lg:col-span-8">
              {DIMENSION_META.map((dim) => (
                <div key={dim.index} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--ws-color-text-secondary)]">{dim.name}</span>
                    <span className="font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                      {myProfile[dim.index]} 天
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={7}
                    step={1}
                    value={myProfile[dim.index]}
                    onChange={(e) => {
                      const next = [...myProfile] as [number, number, number, number, number, number];
                      next[dim.index] = Number(e.target.value);
                      onChangeMyProfile(next);
                    }}
                    className="w-full accent-[var(--ws-color-primary)]"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2.5 border-t border-[var(--ws-color-border-secondary)] pt-3 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[var(--ws-color-text-tertiary)]">快速填入：</span>
                {MYSTERY_STUDENTS.map((m) => (
                  <button
                    key={m.code}
                    type="button"
                    onClick={() => onChangeMyProfile([...m.features])}
                    className="rounded border border-[var(--ws-color-border-secondary)] px-2 py-0.5 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                  >
                    {m.code} {m.name}
                  </button>
                ))}
              </div>
              <div className="text-xs text-[var(--ws-color-text-secondary)]">
                最近邻：
                {myPrediction.neighbors.slice(0, 3).map((n) => (
                  <span key={n.sample.id} className="ml-1.5 font-mono text-xs tabular-nums">
                    {n.sample.name}({LABEL_META[n.sample.label].shortName}, d={n.distance.toFixed(1)})
                  </span>
                ))}
              </div>
              {onAddSample && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={addMeName}
                    onChange={(e) => setAddMeName(e.target.value)}
                    placeholder="姓名"
                    className="h-8 w-20 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
                  />
                  <select
                    value={addMeLabel}
                    onChange={(e) => setAddMeLabel(e.target.value as KnnLabel)}
                    className="h-8 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
                  >
                    {LABELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddMeToDataset}
                    className="h-8 gap-1 text-xs"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    加入训练集
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 主体：左控制台 + 右四视图诊断台 */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* 左侧实验参数控制台 */}
        <aside className="space-y-4 lg:col-span-4">
          {/* 实时 LOOCV 大指标卡 */}
          <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-[var(--ws-color-text-tertiary)]">
                  <span>留一法交叉验证（LOOCV）</span>
                  <ConceptTipPopover label="原理" title="留一法交叉验证（LOOCV）" align="left">
                    <p className="m-0">
                      轮流把 1 位同学藏起来当考题，用其余 <MathFormula tex={String.raw`N - 1`} /> 人预测他，再求全班平均命中率：
                    </p>
                    <MathFormula
                      display
                      tex={String.raw`\text{Acc} = \frac{1}{N}\sum_{i=1}^{N}\mathbb{I}\!\left(\hat{y}^{(-i)} = y_i\right)`}
                    />
                    <p className="m-0">不偷看自己的答案，才能测出真实泛化能力。</p>
                  </ConceptTipPopover>
                </div>
                <div className="mt-0.5 font-mono text-3xl font-bold tabular-nums text-[var(--ws-color-primary)]">
                  {loocv.accuracy.toFixed(1)}%
                </div>
              </div>
              <div className="text-right font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                <div>
                  答对 {loocv.correctCount} / {loocv.totalCount}
                </div>
                <div className="text-red-600">错判 {loocv.misclassifiedIds.length} 人</div>
              </div>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={logNote}
                onChange={(e) => setLogNote(e.target.value)}
                placeholder="实验备注（如：加归一化）"
                className="h-8 flex-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
              />
              <Button
                type="button"
                size="sm"
                onClick={handleSaveLog}
                className="h-8 shrink-0 gap-1 px-3 text-xs"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                记入台账
              </Button>
            </div>
          </div>

          {/* 参数控制面板 */}
          <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-4 text-xs">
            {/* K 滑块 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--ws-color-text)]">邻居数 K</span>
                <span className="font-mono text-sm font-bold tabular-nums text-[var(--ws-color-primary)]">
                  K = {config.k}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={19}
                step={1}
                value={config.k}
                onChange={(e) => setConfig((c) => ({ ...c, k: Number(e.target.value) }))}
                className="w-full accent-[var(--ws-color-primary)]"
              />
            </div>

            {/* 特征维度 */}
            <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
              <div className="font-semibold text-[var(--ws-color-text)]">参与计算的特征维度</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { k: "6d", label: "6D 全部" },
                    { k: "2d", label: "仅 2D 轴" },
                    { k: "custom", label: "自选子集" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.k}
                    type="button"
                    disabled={force2d && s.k !== "2d"}
                    onClick={() => setConfig((c) => ({ ...c, featureScope: s.k }))}
                    className={cn(
                      "rounded-md border px-2 py-1.5 font-medium",
                      config.featureScope === s.k
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      force2d && s.k !== "2d" && "cursor-not-allowed opacity-50",
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {config.featureScope === "custom" && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {DIMENSION_META.map((d) => {
                    const active = (config.selectedDims ?? [0, 1, 2, 3, 4, 5]).includes(d.index);
                    return (
                      <button
                        key={d.index}
                        type="button"
                        onClick={() => toggleCustomDim(d.index)}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                          active
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-tertiary)]",
                        )}
                      >
                        {d.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 距离度量 + 投票 */}
            <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
              <div className="font-semibold text-[var(--ws-color-text)]">距离公式与投票权重</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { m: "euclidean", label: "欧氏 L2" },
                    { m: "manhattan", label: "曼哈顿 L1" },
                    { m: "chebyshev", label: "切比雪夫 L∞" },
                  ] as { m: DistanceMetric; label: string }[]
                ).map((item) => (
                  <button
                    key={item.m}
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, metric: item.m }))}
                    className={cn(
                      "rounded-md border px-2 py-1.5 font-medium",
                      config.metric === item.m
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { v: "uniform", label: "等权投票" },
                    { v: "distance", label: "距离加权" },
                  ] as { v: VotingMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.v}
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, voting: item.v }))}
                    className={cn(
                      "rounded-md border px-2 py-1.5 font-medium",
                      (config.voting ?? "uniform") === item.v
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-md bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-center">
                <MathFormula
                  tex={
                    config.metric === "euclidean"
                      ? String.raw`d_2 = \sqrt{\sum_j (x_j - x'_j)^2}`
                      : config.metric === "manhattan"
                        ? String.raw`d_1 = \sum_j |x_j - x'_j|`
                        : String.raw`d_\infty = \max_j |x_j - x'_j|`
                  }
                />
                <MathFormula
                  tex={
                    (config.voting ?? "uniform") === "distance"
                      ? String.raw`w_i = \frac{1}{d_i + \varepsilon}`
                      : String.raw`w_i = 1`
                  }
                />
              </div>
            </div>

            {/* 数据预处理：量纲陷阱 + 缩放 + 去异常 */}
            <div className="space-y-2.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
              <div className="font-semibold text-[var(--ws-color-text)]">数据预处理与清洗</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { s: "none", label: "不缩放" },
                    { s: "minmax", label: "Min-Max" },
                    { s: "zscore", label: "Z-Score" },
                  ] as { s: ScalingMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.s}
                    type="button"
                    onClick={() =>
                      setConfig((c) => ({
                        ...c,
                        scaling: item.s,
                        normalize: item.s !== "none",
                      }))
                    }
                    className={cn(
                      "rounded-md border px-2 py-1.5 font-medium",
                      (config.scaling ?? "none") === item.s
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center justify-between rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 py-2">
                <span className="text-[var(--ws-color-text)]">模拟量纲陷阱（单位放大）</span>
                <input
                  type="checkbox"
                  checked={config.scaleTrap}
                  onChange={(e) => setConfig((c) => ({ ...c, scaleTrap: e.target.checked }))}
                  className="accent-red-600"
                />
              </label>

              {config.scaleTrap && (
                <div className="flex items-center gap-2 rounded-md bg-red-50/70 p-2">
                  <select
                    value={config.scaleTrapDim ?? 2}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, scaleTrapDim: Number(e.target.value) }))
                    }
                    className="h-7 flex-1 rounded border border-red-200 bg-[var(--ws-color-surface)] px-1.5 text-xs"
                  >
                    {DIMENSION_META.map((d) => (
                      <option key={d.index} value={d.index}>
                        放大「{d.name}」
                      </option>
                    ))}
                  </select>
                  <select
                    value={config.scaleTrapFactor ?? 2000}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, scaleTrapFactor: Number(e.target.value) }))
                    }
                    className="h-7 rounded border border-red-200 bg-[var(--ws-color-surface)] px-1.5 font-mono text-xs"
                  >
                    {[50, 200, 1000, 2000, 5000].map((f) => (
                      <option key={f} value={f}>
                        ×{f}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <label className="flex items-center justify-between rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 py-2">
                <span className="text-[var(--ws-color-text)]">
                  自动剔除标注异常点（{outlierCount} 人）
                </span>
                <input
                  type="checkbox"
                  checked={config.excludeOutliers}
                  onChange={(e) => setConfig((c) => ({ ...c, excludeOutliers: e.target.checked }))}
                  className="accent-[var(--ws-color-primary)]"
                />
              </label>

              {manualExcluded.length > 0 && (
                <div className="flex items-center justify-between rounded-md bg-amber-50 px-2.5 py-1.5 text-amber-800">
                  <span>已手动剔除 {manualExcluded.length} 位同学</span>
                  <button
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, excludedIds: [] }))}
                    className="underline hover:no-underline"
                  >
                    全部恢复
                  </button>
                </div>
              )}
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setConfig({
                  ...DEFAULT_EXPERIMENT_CONFIG,
                  k: 5,
                  featureScope: force2d ? "2d" : "6d",
                  selectedDims: force2d ? [0, 2] : [0, 1, 2, 3, 4, 5],
                  scaling: "none",
                  excludedIds: [],
                })
              }
              className="h-8 w-full gap-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重置为默认基准配置
            </Button>
          </div>
        </aside>

        {/* 右侧 4 视图诊断区 */}
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap gap-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
            {(
              [
                { key: "map", icon: MapIcon, label: `2D 错判图 (${misIds.length}错)` },
                { key: "confusion", icon: Grid, label: "4×4 混淆矩阵与错判解剖" },
                { key: "kscan", icon: LineChart, label: "K 曲线双对比" },
                { key: "logs", icon: ListChecks, label: `实验台账 (${progress.labLogs.length})` },
              ] as { key: DiagTab; icon: React.ComponentType<{ className?: string }>; label: string }[]
            ).map((t) => {
              const Icon = t.icon;
              const active = diagTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setDiagTab(t.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                    active
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* 视图 1：2D 错判红叉图 + 可选轴 + 点击样本查看/剔除 */}
          {diagTab === "map" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[var(--ws-color-text-secondary)]">投影轴：</span>
                  <select
                    value={config.xIndex}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setConfig((c) => ({
                        ...c,
                        xIndex: next,
                        yIndex: next === c.yIndex ? (next + 1) % 6 : c.yIndex,
                      }));
                    }}
                    className="h-8 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
                  >
                    {DIMENSION_META.map((d) => (
                      <option key={d.index} value={d.index}>
                        横：{d.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={config.yIndex}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setConfig((c) => ({
                        ...c,
                        yIndex: next,
                        xIndex: next === c.xIndex ? (next + 1) % 6 : c.xIndex,
                      }));
                    }}
                    className="h-8 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs"
                  >
                    {DIMENSION_META.map((d) => (
                      <option key={d.index} value={d.index}>
                        纵：{d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="inline-flex items-center gap-1.5 text-[var(--ws-color-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={showBoundary}
                    onChange={(e) => setShowBoundary(e.target.checked)}
                    className="accent-[var(--ws-color-primary)]"
                  />
                  <span>显示 2D 决策色块</span>
                </label>
              </div>

              <KnnInteractiveCanvas
                samples={samples.filter((s) => {
                  if (config.excludeOutliers && s.isOutlier) return false;
                  if (manualExcluded.includes(s.id)) return false;
                  return true;
                })}
                config={config}
                queryFeatures={myProfile}
                queryLabelText="我自己"
                prediction={myPrediction}
                interactiveQuery
                onChangeQueryPoint={(x, y) => {
                  const next = [...myProfile] as [number, number, number, number, number, number];
                  next[config.xIndex] = Math.round(x);
                  next[config.yIndex] = Math.round(y);
                  onChangeMyProfile(next);
                }}
                showBoundary={showBoundary}
                showNeighbors
                highlightOutliers
                misclassifiedIds={misIds}
                selectedSampleId={selectedSample?.id ?? null}
                onSelectSample={setSelectedSample}
                customHintText={`红叉 ✕ = 错判样本（${misIds.length} 人）· 可拖动星标或点击圆点`}
                projectorMode={projectorMode}
              />

              {selectedSample && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--ws-color-text)]">
                        {selectedSample.name}
                      </span>
                      <span
                        className="rounded px-2 py-0.5 text-xs font-semibold text-white"
                        style={{ backgroundColor: LABEL_META[selectedSample.label].color }}
                      >
                        真实：{selectedSample.label}
                      </span>
                      {misIds.includes(selectedSample.id) && (
                        <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                          当前配置下被错判
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                      {DIMENSION_META.map(
                        (d) => `${d.name}:${selectedSample.features[d.index]}`,
                      ).join(" · ")}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      toggleManualExclude(selectedSample.id);
                      setSelectedSample(null);
                    }}
                    className="h-8 text-xs"
                  >
                    临时剔除该样本重测
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* 视图 2：4×4 混淆矩阵 + 错判样本解剖 */}
          {diagTab === "confusion" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    4×4 混淆矩阵（行 = 真实类别，列 = AI 预测；点击非对角格子可筛选对应错判）
                  </span>
                  {selectedCell && (
                    <button
                      type="button"
                      onClick={() => setSelectedCell(null)}
                      className="text-[var(--ws-color-primary)] underline"
                    >
                      显示全部错判 ({loocv.misclassifiedDetails.length})
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-center text-xs">
                    <thead>
                      <tr>
                        <th className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2 text-left text-[var(--ws-color-text-secondary)]">
                          真实 \ 预测
                        </th>
                        {LABELS.map((l) => (
                          <th
                            key={l}
                            className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2 font-semibold"
                            style={{ color: LABEL_META[l].color }}
                          >
                            {LABEL_META[l].shortName}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {LABELS.map((rowLabel, rIdx) => (
                        <tr key={rowLabel}>
                          <td
                            className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-2 text-left font-semibold"
                            style={{ color: LABEL_META[rowLabel].color }}
                          >
                            {LABEL_META[rowLabel].shortName}
                          </td>
                          {LABELS.map((colLabel, cIdx) => {
                            const val = loocv.confusionMatrix[rowLabel]?.[colLabel] ?? 0;
                            const isDiag = rIdx === cIdx;
                            const isSelected =
                              selectedCell?.trueIdx === rIdx && selectedCell?.predIdx === cIdx;
                            return (
                              <td
                                key={colLabel}
                                onClick={() => {
                                  if (!isDiag && val > 0) {
                                    setSelectedCell(
                                      isSelected ? null : { trueIdx: rIdx, predIdx: cIdx },
                                    );
                                  }
                                }}
                                className={cn(
                                  "border border-[var(--ws-color-border-secondary)] p-2.5 font-mono text-sm font-bold tabular-nums transition-colors",
                                  isDiag
                                    ? "bg-emerald-50/70 text-[var(--ws-color-success)]"
                                    : val > 0
                                      ? "cursor-pointer bg-red-50/80 text-red-600 hover:bg-red-100"
                                      : "text-[var(--ws-color-text-tertiary)]",
                                  isSelected && "ring-2 ring-inset ring-red-500",
                                )}
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 错判样本解剖 */}
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    错判样本解剖（共 {filteredMisclassified.length} 人）
                  </span>
                  <span className="text-[var(--ws-color-text-tertiary)]">
                    看看是谁把 AI 带偏了，点右侧按钮可临时剔除复测
                  </span>
                </div>

                {filteredMisclassified.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-lg bg-emerald-50/70 p-4 text-xs font-medium text-[var(--ws-color-success)]">
                    <CheckCircle2 className="h-4 w-4" />
                    当前筛选下 0 人错判，全班完美命中！
                  </div>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {filteredMisclassified.map((m) => (
                      <div
                        key={m.sample.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[var(--ws-color-text)]">
                              {m.sample.name}
                            </span>
                            {m.sample.isOutlier && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">
                                <AlertTriangle className="h-3 w-3" />
                                标注异常
                              </span>
                            )}
                            <span className="text-[var(--ws-color-text-secondary)]">
                              真：<strong style={{ color: LABEL_META[m.sample.label].color }}>{m.sample.label}</strong>
                              {" → "}AI 误判：<strong className="text-red-600">{m.predictedLabel}</strong>
                            </span>
                          </div>
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                            拉票邻居：
                            {m.neighbors.slice(0, 5).map((n) => (
                              <span key={n.sample.id} className="ml-1.5 font-mono tabular-nums">
                                {n.sample.name}({LABEL_META[n.sample.label].shortName}, d={n.distance.toFixed(1)})
                              </span>
                            ))}
                          </div>
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => toggleManualExclude(m.sample.id)}
                          className="h-7 shrink-0 px-2.5 text-xs"
                        >
                          剔除复测
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 视图 3：K 曲线双线对比 */}
          {diagTab === "kscan" && (
            <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
              <DualKScanChart
                data={kScan}
                activeK={config.k}
                onSelectK={(k) => setConfig((c) => ({ ...c, k }))}
              />
              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-3">
                  <div className="text-[var(--ws-color-primary)]">当前最优甜点</div>
                  <div className="mt-1 font-mono text-base font-bold tabular-nums text-[var(--ws-color-primary)]">
                    K={bestKInfo.k} ({bestKInfo.mode}) · {bestKInfo.acc.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                  <div className="text-[var(--ws-color-text-tertiary)]">K 过小（如 K=1）</div>
                  <div className="mt-1 text-[var(--ws-color-text-secondary)]">
                    容易被单个噪声/异常点带偏（过拟合、边界锯齿化）
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                  <div className="text-[var(--ws-color-text-tertiary)]">K 过大（如 K=19）</div>
                  <div className="mt-1 text-[var(--ws-color-text-secondary)]">
                    跨界拉进外班同学，小众类别被多数派淹没（欠拟合）
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 视图 4：实验对比台账 */}
          {diagTab === "logs" && (
            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ws-color-text)]">
                  小组科学实验记录台账（点「加载」可瞬间回放任意一组参数）
                </span>
                {progress.bestLabAcc !== undefined && (
                  <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
                    历史最高：{progress.bestLabAcc.toFixed(1)}%
                  </span>
                )}
              </div>

              {progress.labLogs.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--ws-color-border-secondary)] p-6 text-center text-xs text-[var(--ws-color-text-tertiary)]">
                  还没有实验记录。调好左侧参数后点击「记入台账」，即可自动汇总到 ⑤ 小组汇报！
                </div>
              ) : (
                <div className="space-y-3">
                  <LabLogCompareStrip
                    items={labCompareItems}
                    emptyHint="只改变 1 项参数（如邻居数 K、距离公式、量纲陷阱或归一化）后再点击「记入台账」，即可自动计算两组实验的指标 Δ 变化。"
                  />
                  <div className="space-y-2">
                    {progress.labLogs.map((log, idx) => {
                      const prevAcc = progress.labLogs[idx + 1]?.accuracy;
                      const delta = prevAcc !== undefined ? log.accuracy - prevAcc : null;
                      return (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-medium text-[var(--ws-color-text)]">
                              {log.summary}
                            </div>
                            <div className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                              {log.timestamp} · 答对 {log.correctCount}/{log.totalCount}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="font-mono text-base font-bold tabular-nums text-[var(--ws-color-primary)]">
                              {log.accuracy.toFixed(1)}%
                            </span>
                            {delta !== null && Math.abs(delta) >= 0.05 && (
                              <span
                                className={cn(
                                  "rounded px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums",
                                  delta > 0
                                    ? "bg-emerald-100 text-emerald-700"
                                    : "bg-red-100 text-red-700",
                                )}
                              >
                                {delta > 0 ? "+" : ""}
                                {delta.toFixed(1)}%
                              </span>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setConfig(log.config);
                                showMessage.info("已恢复该次实验参数配置");
                              }}
                              className="h-7 px-2 text-xs"
                            >
                              加载
                            </Button>
                            <button
                              type="button"
                              onClick={() => onDeleteLog(log.id)}
                              className="rounded p-1 text-[var(--ws-color-text-tertiary)] hover:bg-red-50 hover:text-red-600"
                              title="删除记录"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
