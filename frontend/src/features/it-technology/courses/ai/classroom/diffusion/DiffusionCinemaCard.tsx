import React, { useEffect, useState } from "react";
import { Dices, Film, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DIFFUSION_STYLE_PRESETS,
  pickNextRandomSeed,
  type DiffusionSchedule,
} from "./diffusionEngine";

interface DiffusionCinemaCardProps {
  totalSteps: number;
  selectedFrame: number;
  seed: number;
  onSelectFrame: (frame: number) => void;
  onChangeSeed: (seed: number) => void;
  onApplyStyle: (style: { steps: number; cfgScale: number; schedule: DiffusionSchedule }) => void;
}

export const DiffusionCinemaCard: React.FC<DiffusionCinemaCardProps> = ({
  totalSteps,
  selectedFrame,
  seed,
  onSelectFrame,
  onChangeSeed,
  onApplyStyle,
}) => {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      onSelectFrame(selectedFrame >= totalSteps ? 0 : selectedFrame + 1);
    }, 320);
    return () => window.clearInterval(timer);
  }, [playing, selectedFrame, totalSteps, onSelectFrame]);

  useEffect(() => {
    if (selectedFrame > totalSteps) {
      onSelectFrame(totalSteps);
    }
  }, [selectedFrame, totalSteps, onSelectFrame]);

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
            <Film className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>逐帧去噪放映机 + 趣味风格与随机种子摇号</span>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            点击播放从第 0 步纯雪花噪点一路观察到第 {totalSteps} 步成图，或一键换 Seed / 风格预设体验扩散采样差异。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setPlaying(false);
              onSelectFrame(Math.max(0, selectedFrame - 1));
            }}
            className="h-7 gap-1 px-2 text-xs"
          >
            <SkipBack className="h-3 w-3" />
            <span>上一帧</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (!playing && selectedFrame >= totalSteps) onSelectFrame(0);
              setPlaying((p) => !p);
            }}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{playing ? "暂停去噪动画" : "播放去噪动画"}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setPlaying(false);
              onSelectFrame(Math.min(totalSteps, selectedFrame + 1));
            }}
            className="h-7 gap-1 px-2 text-xs"
          >
            <SkipForward className="h-3 w-3" />
            <span>下一帧</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onChangeSeed(pickNextRandomSeed(seed))}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            <Dices className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>换随机种子（Seed {seed}）</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {DIFFUSION_STYLE_PRESETS.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => {
              setPlaying(false);
              onApplyStyle({ steps: st.steps, cfgScale: st.cfgScale, schedule: st.schedule });
            }}
            className={cn(
              "rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-left transition-colors hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]",
            )}
          >
            <div className="flex items-center justify-between gap-1 font-semibold text-[var(--ws-color-text)]">
              <span>{st.label}</span>
              <span className="rounded bg-[var(--ws-color-surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--ws-color-primary)]">
                {st.tag}
              </span>
            </div>
            <p className="m-0 mt-1 text-[var(--ws-color-text-secondary)]">{st.desc}</p>
          </button>
        ))}
      </div>
    </section>
  );
};
