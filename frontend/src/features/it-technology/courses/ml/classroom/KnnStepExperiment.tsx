import React, { useState } from "react";
import { ArrowRight, Code2, FlaskConical, Gamepad2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../classroom/ClassroomGuidance";
import { KnnAdversarialGame } from "./KnnAdversarialGame";
import { KnnPythonArena } from "./KnnPythonArena";
import { KnnRealLab } from "./KnnRealLab";
import { countStep4Achievements } from "./knnProgress";
import type { GameProgress, KnnStudentSample, LabLogEntry } from "./types";

interface KnnStepExperimentProps {
  samples: KnnStudentSample[];
  myProfile: [number, number, number, number, number, number];
  onChangeMyProfile: (next: [number, number, number, number, number, number]) => void;
  onAddSample: (sample: KnnStudentSample) => void;
  onApplySandboxSamples: (sandboxSamples: KnnStudentSample[], label: string) => void;
  progress: GameProgress;
  onUpdateProgress: (patch: Partial<GameProgress>) => void;
  onAddLabLog: (entry: LabLogEntry) => void;
  onDeleteLabLog: (id: string) => void;
  onPassPythonLevel: (level: number) => void;
  projectorMode: boolean;
  onNext: () => void;
  sandboxActive?: boolean;
  pythonSamples?: KnnStudentSample[];
  mode?: ModeKey;
  onChangeMode?: (next: ModeKey) => void;
}

type ModeKey = "game" | "lab" | "python";

export const KnnStepExperiment: React.FC<KnnStepExperimentProps> = ({
  samples,
  myProfile,
  onChangeMyProfile,
  onAddSample,
  onApplySandboxSamples,
  progress,
  onUpdateProgress,
  onAddLabLog,
  onDeleteLabLog,
  onPassPythonLevel,
  projectorMode,
  onNext,
  sandboxActive = false,
  pythonSamples,
  mode: controlledMode,
  onChangeMode,
}) => {
  const [internalMode, setInternalMode] = useState<ModeKey>("game");
  const mode = controlledMode ?? internalMode;
  const setMode = (next: ModeKey) => {
    setInternalMode(next);
    onChangeMode?.(next);
  };
  const achieved = countStep4Achievements(progress);

  const modes: {
    key: ModeKey;
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    sub: string;
  }[] = [
    {
      key: "game",
      icon: Gamepad2,
      label: "骗过 AI 大作战 & 自由画布",
      sub: "自选靶标投卧底 · 任意维度单位炸弹 · 自由造世界",
    },
    {
      key: "lab",
      icon: FlaskConical,
      label: "真实科学探究实验室",
      sub: "在线测自己 · 2D 错判红叉 · 4×4 混淆矩阵 · K 曲线",
    },
    {
      key: "python",
      icon: Code2,
      label: `真 Python 代码接管（${progress.passedPythonLevels.length}/3 关 + 自由场）`,
      sub: "浏览器 Python 跑全班留一法 & 开放编程",
    },
  ];

  const handleBridgeSandbox = (sandboxSamples: KnnStudentSample[], label: string) => {
    onApplySandboxSamples(sandboxSamples, label);
    setMode("lab");
  };

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 pb-10">
      {/* 环节 4 顶导学 + 三大模块切换 */}
      <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
              04 · 试验探究（约 12 分钟 · 已点亮 {achieved} / 5 项探究成就）
            </span>
            <h2
              className={`mt-1 m-0 font-semibold text-[var(--ws-color-text)] ${
                projectorMode ? "text-3xl" : "text-2xl"
              }`}
            >
              动态实验平台：攻防破局、真实误差实验室与开放 Python 试验场
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ConceptTipPopover label="实验三步走" title="试验探究操作引导" variant="tip" align="right">
              <p className="m-0">
                1. <strong>骗过 AI 大作战</strong>：点画布投卧底骗翻 K=1 → 放大某维单位引爆量纲陷阱 → 选归一化一键拆弹。
              </p>
              <p className="m-0">
                2. <strong>真实实验室</strong>：每次只改 1 个超参数并「记入台账」，对照 Δ 变化与 4×4 混淆矩阵。
              </p>
              <p className="m-0">
                3. <strong>浏览器 Python</strong>：手写欧氏距离、距离加权与 Min-Max 归一化跑全班评测。
              </p>
            </ConceptTipPopover>
            <Button
              type="button"
              size="sm"
              onClick={onNext}
              className="h-9 gap-1.5 px-4 text-xs font-semibold"
            >
              <span>汇总成果进 ⑤ 小组汇报</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="grid gap-2.5 md:grid-cols-3">
          {modes.map((m) => {
            const Icon = m.icon;
            const active = mode === m.key;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setMode(m.key)}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                  active
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white shadow-sm"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface-2)]",
                )}
              >
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                    active
                      ? "bg-black/15 text-white"
                      : "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{m.label}</span>
                  <span
                    className={cn(
                      "block truncate text-xs",
                      active ? "text-white/80" : "text-[var(--ws-color-text-tertiary)]",
                    )}
                  >
                    {m.sub}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </header>

      {/* 3 个独立专注舞台，一次只呈现一个 */}
      {mode === "game" && (
        <KnnAdversarialGame
          samples={samples}
          myProfile={myProfile}
          onChangeMyProfile={onChangeMyProfile}
          progress={progress}
          onUpdateProgress={onUpdateProgress}
          onApplySandboxSamples={handleBridgeSandbox}
          projectorMode={projectorMode}
        />
      )}

      {mode === "lab" && (
        <KnnRealLab
          samples={samples}
          myProfile={myProfile}
          onChangeMyProfile={onChangeMyProfile}
          onAddSample={onAddSample}
          progress={progress}
          onAddLog={onAddLabLog}
          onDeleteLog={onDeleteLabLog}
          projectorMode={projectorMode}
          force2d={sandboxActive}
        />
      )}

      {mode === "python" && (
        <KnnPythonArena
          samples={pythonSamples ?? samples}
          myProfile={myProfile}
          passedLevels={progress.passedPythonLevels}
          onPassLevel={onPassPythonLevel}
          dataNote={
            sandboxActive
              ? "自创世界按 2D 评分；Python 关卡固定使用班级 6D 数据，避免与自创 2D 世界混用口径。"
              : undefined
          }
        />
      )}
    </div>
  );
};
