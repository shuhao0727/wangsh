import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bomb,
  CheckCircle2,
  Eraser,
  Move,
  Paintbrush,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Target,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LABELS, type KnnLabel } from "@/services/knn";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../classroom/ClassroomGuidance";
import { MathFormula, MathFormulaCard } from "../../../classroom/MathFormula";
import {
  buildSandboxPreset,
  DEFAULT_EXPERIMENT_CONFIG,
  DIMENSION_META,
  evaluateLoocv,
  LABEL_META,
  MYSTERY_STUDENTS,
  predictKnnPoint,
  type SandboxPresetKind,
} from "./knnData";
import { KnnInteractiveCanvas } from "./KnnInteractiveCanvas";
import type {
  DistanceMetric,
  GameProgress,
  KnnExperimentConfig,
  KnnStudentSample,
  ScalingMode,
  VotingMode,
} from "./types";

interface KnnAdversarialGameProps {
  samples: KnnStudentSample[];
  myProfile: [number, number, number, number, number, number];
  onChangeMyProfile: (next: [number, number, number, number, number, number]) => void;
  progress: GameProgress;
  onUpdateProgress: (patch: Partial<GameProgress>) => void;
  onApplySandboxSamples?: (sandboxSamples: KnnStudentSample[], label: string) => void;
  projectorMode: boolean;
}

type LevelKey = "spy" | "bomb" | "sandbox";
type SpyTargetKey = "A" | "B" | "C" | "me";

const BOMB_MULTIPLIERS = [1, 10, 50, 200, 1000, 2000, 5000];

export const KnnAdversarialGame: React.FC<KnnAdversarialGameProps> = ({
  samples,
  myProfile,
  onChangeMyProfile,
  progress,
  onUpdateProgress,
  onApplySandboxSamples,
  projectorMode,
}) => {
  const [level, setLevel] = useState<LevelKey>("spy");

  // ── 关卡 1：卧底偷袭战状态 ──
  const [spyPhase, setSpyPhase] = useState<"attack" | "defense">("attack");
  const [spyTargetKey, setSpyTargetKey] = useState<SpyTargetKey>("A");
  const [spyXDim, setSpyXDim] = useState<number>(0);
  const [spyYDim, setSpyYDim] = useState<number>(2);
  const [spyLabel, setSpyLabel] = useState<KnnLabel>("耐力类");
  const [spies, setSpies] = useState<KnnStudentSample[]>([]);
  const [defenseK, setDefenseK] = useState<number>(1);
  const [defenseVoting, setDefenseVoting] = useState<VotingMode>("uniform");
  const [customTargetPoint, setCustomTargetPoint] = useState<number[] | null>(null);

  const activeTargetInfo = useMemo(() => {
    if (spyTargetKey === "me") {
      const baselinePred = predictKnnPoint(myProfile, samples, {
        ...DEFAULT_EXPERIMENT_CONFIG,
        k: 5,
        xIndex: spyXDim,
        yIndex: spyYDim,
      });
      return {
        name: "我自己",
        trueLabel: baselinePred.predictedLabel,
        features: customTargetPoint ?? myProfile,
        isCustomMe: true,
      };
    }
    const idx = spyTargetKey === "A" ? 0 : spyTargetKey === "B" ? 1 : 2;
    const stu = MYSTERY_STUDENTS[idx];
    return {
      name: `${stu.code} ${stu.name}`,
      trueLabel: stu.trueLabel,
      features: customTargetPoint ?? stu.features,
      isCustomMe: false,
    };
  }, [spyTargetKey, myProfile, samples, spyXDim, spyYDim, customTargetPoint]);

  const spyCombinedSamples = useMemo(() => [...spies, ...samples], [spies, samples]);
  const spyConfig: KnnExperimentConfig = useMemo(
    () => ({
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: spyPhase === "attack" ? 1 : defenseK,
      xIndex: spyXDim,
      yIndex: spyYDim,
      voting: spyPhase === "attack" ? "uniform" : defenseVoting,
    }),
    [spyPhase, defenseK, spyXDim, spyYDim, defenseVoting],
  );
  const spyPrediction = useMemo(
    () => predictKnnPoint(activeTargetInfo.features, spyCombinedSamples, spyConfig),
    [activeTargetInfo.features, spyCombinedSamples, spyConfig],
  );

  const isTargetFooled = spyPrediction.predictedLabel !== activeTargetInfo.trueLabel;

  const handleSelectSpyTarget = (key: SpyTargetKey) => {
    setSpyTargetKey(key);
    setCustomTargetPoint(null);
    // 自动选一个与目标真实标签不同的假标签方便上手
    const targetTrue =
      key === "A"
        ? MYSTERY_STUDENTS[0].trueLabel
        : key === "B"
          ? MYSTERY_STUDENTS[1].trueLabel
          : key === "C"
            ? MYSTERY_STUDENTS[2].trueLabel
            : LABELS.find((l) => l !== activeTargetInfo.trueLabel) ?? "耐力类";
    if (spyLabel === targetTrue) {
      const other = LABELS.find((l) => l !== targetTrue) ?? "耐力类";
      setSpyLabel(other);
    }
  };

  const handlePlaceSpy = (x: number, y: number) => {
    if (spyPhase !== "attack") return;
    if (spies.length >= 5) {
      showMessage.info("最多投放 5 名卧底，可先撤销或清空再放");
      return;
    }
    const baseVec: [number, number, number, number, number, number] = [3, 3, 3, 3, 3, 3];
    baseVec[spyXDim] = x;
    baseVec[spyYDim] = y;
    const newSpy: KnnStudentSample = {
      id: `SPY-${Date.now()}-${spies.length}`,
      name: `卧底#${spies.length + 1}`,
      label: spyLabel,
      features: baseVec,
      isSpy: true,
      note: `玩家投放的「${spyLabel}」卧底`,
    };
    const nextSpies = [...spies, newSpy];
    setSpies(nextSpies);
    const predAfter = predictKnnPoint(
      activeTargetInfo.features,
      [...nextSpies, ...samples],
      { ...DEFAULT_EXPERIMENT_CONFIG, k: 1, xIndex: spyXDim, yIndex: spyYDim },
    );
    if (predAfter.predictedLabel !== activeTargetInfo.trueLabel) {
      onUpdateProgress({ spyAttackWon: true, spyAttackCount: nextSpies.length });
    }
  };

  const handleDefenseUpdate = (nextK: number, nextVoting: VotingMode) => {
    setDefenseK(nextK);
    setDefenseVoting(nextVoting);
    if (spies.length > 0) {
      const predAfter = predictKnnPoint(activeTargetInfo.features, spyCombinedSamples, {
        ...DEFAULT_EXPERIMENT_CONFIG,
        k: nextK,
        xIndex: spyXDim,
        yIndex: spyYDim,
        voting: nextVoting,
      });
      if (predAfter.predictedLabel === activeTargetInfo.trueLabel && nextK > 1) {
        onUpdateProgress({ spyDefenseWon: true, spyDefenseK: nextK });
      }
    }
  };

  // ── 关卡 2：单位炸弹攻防状态 ──
  const [bombDim, setBombDim] = useState<number>(2);
  const [bombFactor, setBombFactor] = useState<number>(1);
  const [bombDefenseSkill, setBombDefenseSkill] = useState<
    "none" | "bigK" | "manhattan" | "minmax" | "zscore"
  >("none");

  const bombBaseAcc = useMemo(
    () =>
      evaluateLoocv(samples, {
        ...DEFAULT_EXPERIMENT_CONFIG,
        k: 5,
        featureScope: "6d",
        scaleTrap: false,
      }).accuracy,
    [samples],
  );

  const bombConfig: KnnExperimentConfig = useMemo(() => {
    const scaleTrap = bombFactor > 1;
    const scaling: ScalingMode =
      bombDefenseSkill === "minmax"
        ? "minmax"
        : bombDefenseSkill === "zscore"
          ? "zscore"
          : "none";
    const xIdx = bombDim === 0 ? 2 : 0;
    return {
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: bombDefenseSkill === "bigK" ? 11 : 5,
      xIndex: xIdx,
      yIndex: bombDim,
      featureScope: "6d",
      metric: bombDefenseSkill === "manhattan" ? "manhattan" : "euclidean",
      scaleTrap,
      scaleTrapDim: bombDim,
      scaleTrapFactor: bombFactor,
      normalize: scaling !== "none",
      scaling,
    };
  }, [bombDim, bombFactor, bombDefenseSkill]);

  const bombEval = useMemo(() => evaluateLoocv(samples, bombConfig), [samples, bombConfig]);
  const bombAcc = bombEval.accuracy;
  const bombMisIds = bombEval.misclassifiedIds;

  const handleSetBombFactor = (f: number, dimOverride?: number) => {
    const nextDim = dimOverride ?? bombDim;
    setBombFactor(f);
    setBombDefenseSkill("none");
    if (f >= 50) {
      const dropAcc = evaluateLoocv(samples, {
        ...DEFAULT_EXPERIMENT_CONFIG,
        k: 5,
        featureScope: "6d",
        scaleTrap: true,
        scaleTrapDim: nextDim,
        scaleTrapFactor: f,
        normalize: false,
        scaling: "none",
      }).accuracy;
      if (dropAcc < bombBaseAcc - 12 || dropAcc < 72) {
        onUpdateProgress({ scaleBombWon: true });
      }
    }
  };

  const handleSelectBombDefense = (
    skill: "none" | "bigK" | "manhattan" | "minmax" | "zscore",
  ) => {
    setBombDefenseSkill(skill);
    if ((skill === "minmax" || skill === "zscore") && bombFactor > 1) {
      onUpdateProgress({ scaleDefenseWon: true });
    }
  };

  // ── 关卡 3：自由造世界（Sandbox World Builder）状态 ──
  const [sandboxPreset, setSandboxPreset] = useState<SandboxPresetKind>("moons");
  const [sandboxSamples, setSandboxSamples] = useState<KnnStudentSample[]>(() =>
    buildSandboxPreset("moons"),
  );
  const [brushLabel, setBrushLabel] = useState<KnnLabel>("球类对抗");
  const [sandboxTool, setSandboxTool] = useState<"paint" | "probe">("paint");
  const [sandboxK, setSandboxK] = useState<number>(3);
  const [sandboxMetric, setSandboxMetric] = useState<DistanceMetric>("euclidean");
  const [sandboxVoting, setSandboxVoting] = useState<VotingMode>("uniform");
  const [sandboxShowBoundary, setSandboxShowBoundary] = useState<boolean>(true);
  const [probePoint, setProbePoint] = useState<[number, number, number, number, number, number]>([
    3.5, 3, 3.5, 3, 3, 3,
  ]);

  const sandboxConfig: KnnExperimentConfig = useMemo(
    () => ({
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: sandboxK,
      xIndex: 0,
      yIndex: 2,
      featureScope: "2d",
      metric: sandboxMetric,
      voting: sandboxVoting,
    }),
    [sandboxK, sandboxMetric, sandboxVoting],
  );

  const sandboxPrediction = useMemo(
    () =>
      sandboxSamples.length > 0
        ? predictKnnPoint(probePoint, sandboxSamples, sandboxConfig)
        : null,
    [probePoint, sandboxSamples, sandboxConfig],
  );

  const sandboxLoocv = useMemo(
    () => (sandboxSamples.length >= 4 ? evaluateLoocv(sandboxSamples, sandboxConfig) : null),
    [sandboxSamples, sandboxConfig],
  );

  const handleSandboxClick = (x: number, y: number) => {
    if (sandboxTool === "probe") {
      setProbePoint([x, 3, y, 3, 3, 3]);
      return;
    }
    const nextPoint: KnnStudentSample = {
      id: `SB-${Date.now()}-${sandboxSamples.length}`,
      name: `点#${sandboxSamples.length + 1}`,
      label: brushLabel,
      features: [
        x,
        Math.max(0, Math.min(7, Math.round((x + y) / 2))),
        y,
        Math.max(0, Math.min(7, Math.round(7 - x))),
        Math.max(0, Math.min(7, Math.round((x * 0.7 + 1)))),
        Math.max(0, Math.min(7, Math.round((y * 0.7 + 1)))),
      ],
    };
    setSandboxSamples((prev) => [...prev, nextPoint]);
    if (!progress.sandboxVisited) {
      onUpdateProgress({ sandboxVisited: true });
    }
  };

  const applyPreset = (preset: SandboxPresetKind) => {
    setSandboxPreset(preset);
    setSandboxSamples(buildSandboxPreset(preset));
    if (!progress.sandboxVisited) {
      onUpdateProgress({ sandboxVisited: true });
    }
  };

  const handleSendSandboxToLab = () => {
    if (sandboxSamples.length < 6) {
      showMessage.warning("请至少画满 6 个点再送入实验室评测！");
      return;
    }
    const presetNames: Record<SandboxPresetKind, string> = {
      moons: "双月自创世界",
      circles: "同心圆自创世界",
      imbalanced: "失衡自创世界",
      checker: "棋盘自创世界",
      empty: "手绘自创世界",
    };
    onApplySandboxSamples?.(sandboxSamples, `${presetNames[sandboxPreset]} (${sandboxSamples.length}点)`);
  };

  return (
    <div className="space-y-4">
      {/* 紧凑关卡切换条（单屏首屏即见完整画布） */}
      <div className="grid gap-2.5 md:grid-cols-3">
        {[
          {
            key: "spy" as LevelKey,
            icon: Swords,
            badge: "关卡 1",
            title: "卧底偷袭与防线",
            done: progress.spyAttackWon && progress.spyDefenseWon,
            desc: "投卧底骗翻 K=1，再用大 K 与投票策略反击",
          },
          {
            key: "bomb" as LevelKey,
            icon: Bomb,
            badge: "关卡 2",
            title: "单位炸弹与拆弹",
            done: progress.scaleBombWon && progress.scaleDefenseWon,
            desc: "任选维度引爆量纲陷阱，用归一化一键拆弹",
          },
          {
            key: "sandbox" as LevelKey,
            icon: Paintbrush,
            badge: "关卡 3",
            title: "自由造世界 & 送实验室",
            done: progress.sandboxVisited,
            desc: "手绘分布看边界变形，一键送入实验室评测",
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = level === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setLevel(item.key);
                if (item.key === "sandbox" && !progress.sandboxVisited) {
                  onUpdateProgress({ sandboxVisited: true });
                }
              }}
              className={cn(
                "flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                active
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
              )}
            >
              <div className="flex w-full items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-primary)]">
                  <Icon className="h-3.5 w-3.5" />
                  <span className="font-mono">{item.badge}</span>
                  <span className="text-[var(--ws-color-text)]">· {item.title}</span>
                </span>
                {item.done && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--ws-color-success)]">
                    <CheckCircle2 className="h-3 w-3" />
                    已通关
                  </span>
                )}
              </div>
              <p className="mt-1 m-0 truncate w-full text-xs text-[var(--ws-color-text-secondary)]">
                {item.desc}
              </p>
            </button>
          );
        })}
      </div>

      {/* ═══════════════════════════════════════════════
          关卡 1：卧底偷袭与防线（支持自选目标 / 自选轴 / 最多 5 卧底 / 投票对比）
         ═══════════════════════════════════════════════ */}
      {level === "spy" && (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            {/* 攻防阶段切换 */}
            <div className="flex gap-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-1">
              <button
                type="button"
                onClick={() => setSpyPhase("attack")}
                className={cn(
                  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors",
                  spyPhase === "attack"
                    ? "bg-[var(--ws-color-surface)] text-red-600 shadow-sm"
                    : "text-[var(--ws-color-text-secondary)]",
                )}
              >
                <Swords className="h-3.5 w-3.5" />
                <span>进攻方：投卧底骗 K=1 {progress.spyAttackWon ? "✓" : ""}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpyPhase("defense");
                  const nextK = defenseK === 1 ? 5 : defenseK;
                  handleDefenseUpdate(nextK, defenseVoting);
                }}
                className={cn(
                  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors",
                  spyPhase === "defense"
                    ? "bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)] shadow-sm"
                    : "text-[var(--ws-color-text-secondary)]",
                )}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>防守方：调 K 筑防线 {progress.spyDefenseWon ? "✓" : ""}</span>
              </button>
            </div>

            {/* 自选攻击目标 & 特征轴 */}
            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                  选择靶标同学
                </span>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { k: "A", label: "A 小陈" },
                      { k: "B", label: "B 小林" },
                      { k: "C", label: "C 小周" },
                      { k: "me", label: "我自己" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.k}
                      type="button"
                      onClick={() => handleSelectSpyTarget(item.k)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                        spyTargetKey === item.k
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex items-center gap-1.5 text-[var(--ws-color-text-secondary)]">
                  <span>横轴</span>
                  <select
                    value={spyXDim}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setSpyXDim(next);
                      if (next === spyYDim) setSpyYDim((next + 1) % 6);
                      setSpies([]);
                    }}
                    className="h-8 flex-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-[var(--ws-color-text)]"
                  >
                    {DIMENSION_META.map((d) => (
                      <option key={d.index} value={d.index}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[var(--ws-color-text-secondary)]">
                  <span>纵轴</span>
                  <select
                    value={spyYDim}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setSpyYDim(next);
                      if (next === spyXDim) setSpyXDim((next + 1) % 6);
                      setSpies([]);
                    }}
                    className="h-8 flex-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-[var(--ws-color-text)]"
                  >
                    {DIMENSION_META.map((d) => (
                      <option key={d.index} value={d.index}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* 攻防控制卡 */}
            {spyPhase === "attack" ? (
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-red-600">
                    <Swords className="h-3.5 w-3.5 shrink-0" />
                    <span>进攻任务：在右图点击空白处投放卧底（{spies.length}/5），骗翻 K=1 AI！</span>
                  </div>
                  <ConceptTipPopover label="为何 K=1 易上当？" title="过拟合噪点与 K 值平滑" align="right">
                    <p className="m-0">
                      当 <MathFormula tex={String.raw`K = 1`} /> 时，模型只听最近 1 个点的意见，极易被 1 个噪声/卧底点篡改决策边界；增大{" "}
                      <MathFormula tex={String.raw`K`} /> 可用多数表决抑制个别异常点。
                    </p>
                  </ConceptTipPopover>
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs text-[var(--ws-color-text-secondary)]">
                    选择卧底的伪装标签：
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {LABELS.map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => setSpyLabel(lbl)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                          spyLabel === lbl
                            ? "border-transparent text-white"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                        )}
                        style={
                          spyLabel === lbl
                            ? { backgroundColor: LABEL_META[lbl].color }
                            : undefined
                        }
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor:
                              spyLabel === lbl ? "#fff" : LABEL_META[lbl].color,
                          }}
                        />
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={spies.length === 0}
                    onClick={() => setSpies((prev) => prev.slice(0, -1))}
                    className="h-8 gap-1 text-xs"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    撤销一个
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={spies.length === 0}
                    onClick={() => setSpies([])}
                    className="h-8 gap-1 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    清空卧底
                  </Button>
                  {isTargetFooled && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setSpyPhase("defense");
                        handleDefenseUpdate(5, defenseVoting);
                      }}
                      className="ml-auto h-8 gap-1 text-xs"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      去防守反击 →
                    </Button>
                  )}
                </div>
                {spies.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-[var(--ws-color-border-secondary)] pt-2.5">
                    {spies.map((sp) => (
                      <span
                        key={sp.id}
                        className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50/70 px-2 py-0.5 text-xs font-mono tabular-nums text-red-700"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: LABEL_META[sp.label].color }}
                        />
                        {sp.name}({sp.features[spyXDim].toFixed(1)},{sp.features[spyYDim].toFixed(1)})
                        <button
                          type="button"
                          onClick={() => setSpies((prev) => prev.filter((item) => item.id !== sp.id))}
                          className="ml-0.5 rounded-full p-0.5 hover:bg-red-200/70"
                          aria-label={`移除${sp.name}`}
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-4">
                <div className="text-xs font-semibold text-[var(--ws-color-primary)]">
                  防守任务：保留场上 {spies.length} 名卧底，调整邻居数 K 与投票方式，使模型恢复正确判定「{activeTargetInfo.trueLabel}」。
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--ws-color-text)]">防线邻居数 K</span>
                    <span className="font-mono text-base font-bold tabular-nums text-[var(--ws-color-primary)]">
                      K = {defenseK}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={1}
                    value={defenseK}
                    onChange={(e) => handleDefenseUpdate(Number(e.target.value), defenseVoting)}
                    className="w-full accent-[var(--ws-color-primary)]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[1, 3, 5, 7, 9, 11].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleDefenseUpdate(k, defenseVoting)}
                        className={cn(
                          "rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums",
                          defenseK === k
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        K={k}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs text-[var(--ws-color-text-secondary)]">
                    对比投票机制（试试看卧底贴得很近时，加权投票会不会被带偏？）：
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { v: "uniform", label: "等权投票（抗贴脸卧底）" },
                        { v: "distance", label: "距离加权（近邻话语权大）" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => handleDefenseUpdate(defenseK, opt.v)}
                        className={cn(
                          "rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors",
                          defenseVoting === opt.v
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 实时战况与投票明细 */}
            <div
              className={cn(
                "rounded-xl border p-4 space-y-2.5",
                isTargetFooled
                  ? "border-red-200 bg-red-50/60"
                  : "border-emerald-200 bg-emerald-50/50",
              )}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--ws-color-text-secondary)]">
                  靶标「{activeTargetInfo.name}」真实类型
                </span>
                <span
                  className="rounded px-2 py-0.5 text-xs font-semibold text-white"
                  style={{ backgroundColor: LABEL_META[activeTargetInfo.trueLabel].color }}
                >
                  {activeTargetInfo.trueLabel}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--ws-color-text-secondary)]">
                  当前 AI（K={spyConfig.k} · {spyConfig.voting === "distance" ? "距离加权" : "等权"}）判断
                </span>
                <span
                  className="rounded px-2 py-0.5 text-xs font-semibold text-white"
                  style={{ backgroundColor: LABEL_META[spyPrediction.predictedLabel].color }}
                >
                  {spyPrediction.predictedLabel} {isTargetFooled ? "· 被骗翻" : "· 已守住"}
                </span>
              </div>
              <div className="border-t border-black/5 pt-2 text-xs text-[var(--ws-color-text-secondary)]">
                最近 {spyPrediction.neighbors.length} 位邻居：
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {spyPrediction.neighbors.slice(0, 7).map((n) => (
                    <span
                      key={n.sample.id}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-0.5 text-xs font-mono tabular-nums"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: LABEL_META[n.sample.label].color }}
                      />
                      {n.sample.name} (d={n.distance.toFixed(1)})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <KnnInteractiveCanvas
              samples={spyCombinedSamples}
              config={spyConfig}
              queryFeatures={activeTargetInfo.features}
              queryLabelText={activeTargetInfo.name}
              prediction={spyPrediction}
              showBoundary
              showNeighbors
              interactiveQuery={spyPhase === "defense"}
              onChangeQueryPoint={(x, y) => {
                const next = [...activeTargetInfo.features];
                next[spyXDim] = x;
                next[spyYDim] = y;
                setCustomTargetPoint(next);
                if (spyTargetKey === "me") {
                  onChangeMyProfile(next as [number, number, number, number, number, number]);
                }
              }}
              onCanvasClickPoint={spyPhase === "attack" ? handlePlaceSpy : undefined}
              customHintText={
                spyPhase === "attack"
                  ? `点击星标附近投放「${spyLabel}」卧底（${spies.length}/5）`
                  : "可拖动星标测试不同位置，观察 K 防线稳不稳"
              }
              projectorMode={projectorMode}
            />
          </div>
        </section>
      )}

      {/* ═══════════════════════════════════════════════
          关卡 2：单位炸弹与拆弹（任意维度 × 动态倍率 × 红叉错判直视）
         ═══════════════════════════════════════════════ */}
      {level === "bomb" && (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
                  <Bomb className="h-3.5 w-3.5" />
                  第 1 步：引爆「量纲单位炸弹」
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                  原基准 {bombBaseAcc.toFixed(1)}%
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs text-[var(--ws-color-text-secondary)]">
                  选择要被恶意放大单位的特征维度：
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {DIMENSION_META.map((d) => (
                    <button
                      key={d.index}
                      type="button"
                      onClick={() => {
                        setBombDim(d.index);
                        if (bombFactor > 1) handleSetBombFactor(bombFactor, d.index);
                      }}
                      className={cn(
                        "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                        bombDim === d.index
                          ? "border-red-500 bg-red-50 text-red-700"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      {d.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ws-color-text-secondary)]">
                    「{DIMENSION_META[bombDim]?.name}」量纲放大倍率
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums text-red-600">
                    ×{bombFactor}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BOMB_MULTIPLIERS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => handleSetBombFactor(f)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors",
                        bombFactor === f
                          ? f > 1
                            ? "border-red-500 bg-red-600 text-white"
                            : "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {f === 1 ? "原样 1×" : `${f}×`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-primary)]">
                  <Wrench className="h-3.5 w-3.5" />
                  第 2 步：选一把拆弹工具，救回全班准确率
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectBombDefense("none")}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-xs font-medium transition-colors",
                    bombDefenseSkill === "none"
                      ? "border-red-300 bg-red-50 text-red-700"
                      : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                  )}
                >
                  裸奔对比
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: "bigK" as const, label: "硬调大 K=11", sub: "加大邻居数有用吗？" },
                  { key: "manhattan" as const, label: "换曼哈顿距离", sub: "去掉平方能救回吗？" },
                  { key: "minmax" as const, label: "Min-Max 归一化", sub: "统一缩放到 [0, 1]" },
                  { key: "zscore" as const, label: "Z-Score 标准化", sub: "均值 0 · 标准差 1" },
                ].map((tool) => (
                  <button
                    key={tool.key}
                    type="button"
                    onClick={() => handleSelectBombDefense(tool.key)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left transition-colors",
                      bombDefenseSkill === tool.key
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface-2)]",
                    )}
                  >
                    <div className="text-xs font-semibold">{tool.label}</div>
                    <div className="text-xs opacity-75">{tool.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 准确率仪表盘 */}
            <MathFormulaCard
              label="拆弹公式 · Min-Max 归一化 & Z-Score 标准化"
              tex={String.raw`x'_{\text{MinMax}} = \frac{x - x_{\min}}{x_{\max} - x_{\min}},\qquad x'_{\text{Z}} = \frac{x - \mu}{\sigma}`}
              plainExplain="单一维度被放大千倍后，其差值平方会彻底淹没其余 5 维；两种预处理都能消除单位量纲差异，让 6 个特征公平参与距离计算。"
              legend={[
                { tex: String.raw`x_{\min}, x_{\max}`, meaning: "该特征列在全班样本中的最小值与最大值" },
                { tex: String.raw`\mu, \sigma`, meaning: "该特征列的样本均值与标准差" },
              ]}
            />

            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-2.5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-[var(--ws-color-text-secondary)]">
                  当前全班 6 维留一法准确率
                </span>
                <span
                  className={cn(
                    "font-mono text-3xl font-bold tabular-nums",
                    bombAcc < 65
                      ? "text-red-600"
                      : bombAcc >= bombBaseAcc - 3
                        ? "text-[var(--ws-color-success)]"
                        : "text-amber-600",
                  )}
                >
                  {bombAcc.toFixed(1)}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(4, Math.min(100, bombAcc))}%`,
                    backgroundColor:
                      bombAcc < 65 ? "#DC2626" : bombAcc >= bombBaseAcc - 3 ? "#086F60" : "#D97706",
                  }}
                />
              </div>
              <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                全班 {bombEval.totalCount} 人中错判{" "}
                <strong className="font-mono text-red-600 tabular-nums">
                  {bombEval.misclassifiedIds.length}
                </strong>{" "}
                人（右图已用红叉 ✕ 标出）。
                {bombFactor > 1 && bombDefenseSkill === "none"
                  ? `「${DIMENSION_META[bombDim]?.name}」被放大 ${bombFactor} 倍后主导了距离计算，其余 5 维差异几乎被淹没——观察哪类预处理能把各维拉回同一尺度？`
                  : bombFactor > 1 && (bombDefenseSkill === "bigK" || bombDefenseSkill === "manhattan")
                    ? `当前仅改用「${bombDefenseSkill === "bigK" ? "增大 K" : "曼哈顿距离"}」仍有 ${bombEval.misclassifiedIds.length} 人错判（${bombAcc.toFixed(1)}%）——为什么换距离或调 K 仍挡不住单一维度的数值碾压？`
                    : bombDefenseSkill === "minmax" || bombDefenseSkill === "zscore"
                      ? `各维度已缩放到可比尺度，错判降至 ${bombEval.misclassifiedIds.length} 人（准确率 ${bombAcc.toFixed(1)}%）。`
                      : "切换左侧放大倍率与预处理方式，观察错判红叉数量与准确率变化。"}
              </p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <KnnInteractiveCanvas
              samples={samples}
              config={bombConfig}
              queryFeatures={myProfile}
              queryLabelText="我自己"
              hideQueryPoint
              showBoundary={false}
              misclassifiedIds={bombMisIds}
              customHintText={`红叉 ✕ = 当前模型错判同学（共 ${bombMisIds.length} 人）`}
              projectorMode={projectorMode}
            />
          </div>
        </section>
      )}

      {/* ═══════════════════════════════════════════════
          关卡 3：自由造世界（手绘点 + 探针拖拽 + 一键送实验室评测）
         ═══════════════════════════════════════════════ */}
      {level === "sandbox" && (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            {/* 预设世界 + 模式切换 */}
            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                  1. 快速模板或白板起手（当前 {sandboxSamples.length} 个点）
                </span>
                {sandboxLoocv && (
                  <span className="rounded-full bg-[var(--ws-color-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-[var(--ws-color-primary)]">
                    LOOCV {sandboxLoocv.accuracy.toFixed(0)}%
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { k: "moons", label: "双月交错" },
                    { k: "circles", label: "同心圆" },
                    { k: "imbalanced", label: "类别失衡" },
                    { k: "checker", label: "棋盘格" },
                    { k: "empty", label: "清空画布" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.k}
                    type="button"
                    onClick={() => applyPreset(p.k)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      sandboxPreset === p.k
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                        : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* 画点 vs 拖星标探针 */}
              <div className="flex gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-1">
                <button
                  type="button"
                  onClick={() => setSandboxTool("paint")}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold",
                    sandboxTool === "paint"
                      ? "bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)] shadow-sm"
                      : "text-[var(--ws-color-text-secondary)]",
                  )}
                >
                  <Paintbrush className="h-3.5 w-3.5" />
                  画笔模式（点击加点）
                </button>
                <button
                  type="button"
                  onClick={() => setSandboxTool("probe")}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold",
                    sandboxTool === "probe"
                      ? "bg-[var(--ws-color-surface)] text-[var(--ws-color-primary)] shadow-sm"
                      : "text-[var(--ws-color-text-secondary)]",
                  )}
                >
                  <Move className="h-3.5 w-3.5" />
                  探针模式（拖星标测分类）
                </button>
              </div>

              {sandboxTool === "paint" && (
                <div className="space-y-1.5">
                  <div className="text-xs text-[var(--ws-color-text-secondary)]">
                    选择画笔类别：
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {LABELS.map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => setBrushLabel(lbl)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium",
                          brushLabel === lbl
                            ? "border-transparent text-white"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text)]",
                        )}
                        style={
                          brushLabel === lbl
                            ? { backgroundColor: LABEL_META[lbl].color }
                            : undefined
                        }
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor:
                              brushLabel === lbl ? "#fff" : LABEL_META[lbl].color,
                          }}
                        />
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={sandboxSamples.length === 0}
                  onClick={() => setSandboxSamples((prev) => prev.slice(0, -1))}
                  className="h-8 gap-1 text-xs"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  撤销一点
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={sandboxSamples.length === 0}
                  onClick={() => setSandboxSamples([])}
                  className="h-8 gap-1 text-xs"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  清空
                </Button>
                <label className="ml-auto inline-flex items-center gap-1.5 text-xs text-[var(--ws-color-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={sandboxShowBoundary}
                    onChange={(e) => setSandboxShowBoundary(e.target.checked)}
                    className="accent-[var(--ws-color-primary)]"
                  />
                  <span>决策色块</span>
                </label>
              </div>
            </div>

            {/* 算法实时参数 */}
            <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ws-color-text)]">
                  2. 实时调参看决策边界变形
                </span>
                <span className="font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                  K = {sandboxK}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                step={1}
                value={sandboxK}
                onChange={(e) => setSandboxK(Number(e.target.value))}
                className="w-full accent-[var(--ws-color-primary)]"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { m: "euclidean", label: "欧氏距离" },
                    { m: "manhattan", label: "曼哈顿 L1" },
                    { m: "chebyshev", label: "切比雪夫 L∞" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.m}
                    type="button"
                    onClick={() => setSandboxMetric(item.m)}
                    className={cn(
                      "rounded-md border px-2 py-1.5 text-xs font-medium",
                      sandboxMetric === item.m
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
                    { v: "distance", label: "距离加权投票" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.v}
                    type="button"
                    onClick={() => setSandboxVoting(item.v)}
                    className={cn(
                      "rounded-md border px-2 py-1.5 text-xs font-medium",
                      sandboxVoting === item.v
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {onApplySandboxSamples && (
                <div className="border-t border-[var(--ws-color-border-secondary)] pt-3">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSendSandboxToLab}
                    className="w-full gap-1.5 text-xs font-semibold"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>把我的自创世界送入真实实验室 & Python 评测</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>

            {sandboxPrediction && (
              <div className="flex items-center justify-between rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4 py-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[var(--ws-color-text-secondary)]">
                  <Target className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                  探针 ({probePoint[0].toFixed(1)}, {probePoint[2].toFixed(1)}) 预测结果
                </span>
                <span
                  className="rounded px-2.5 py-0.5 font-semibold text-white"
                  style={{ backgroundColor: LABEL_META[sandboxPrediction.predictedLabel].color }}
                >
                  {sandboxPrediction.predictedLabel}
                </span>
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            <KnnInteractiveCanvas
              samples={sandboxSamples}
              config={sandboxConfig}
              queryFeatures={probePoint}
              queryLabelText="探针"
              prediction={sandboxPrediction}
              showBoundary={sandboxShowBoundary && sandboxSamples.length >= 2}
              showNeighbors={sandboxTool === "probe"}
              interactiveQuery={sandboxTool === "probe"}
              onChangeQueryPoint={(x, y) => setProbePoint([x, 3, y, 3, 3, 3])}
              onCanvasClickPoint={sandboxTool === "paint" ? handleSandboxClick : undefined}
              customHintText={
                sandboxTool === "paint"
                  ? `点击画布投放「${brushLabel}」样本点`
                  : "拖动星标探针，实时查看最近邻连线与预测分类"
              }
              projectorMode={projectorMode}
            />
          </div>
        </section>
      )}
    </div>
  );
};
