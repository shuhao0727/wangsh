import React, { useEffect, useMemo, useState } from "react";
import { Clapperboard, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../../classroom/ClassroomGuidance";
import { MathFormula } from "../../../../classroom/MathFormula";

interface DirectorFrame {
  step: number;
  phase: "Thought" | "Action" | "Observation" | "Final";
  title: string;
  detail: string;
  alert?: boolean;
}

interface ReactDirectorPlayerCardProps {
  maxSteps: number;
  activityName: string;
}

export const ReactDirectorPlayerCard: React.FC<ReactDirectorPlayerCardProps> = ({
  maxSteps,
  activityName,
}) => {
  const [rain, setRain] = useState(true);
  const [gymFull, setGymFull] = useState(true);
  const [busDelay, setBusDelay] = useState(false);
  const [apiFlaky, setApiFlaky] = useState(false);
  const [visibleCount, setVisibleCount] = useState(1);
  const [playing, setPlaying] = useState(false);

  const frames = useMemo<DirectorFrame[]>(() => {
    const out: DirectorFrame[] = [];
    let stepNum = 1;
    const pushLoop = (title: string, action: string, obs: string, alert = false) => {
      out.push({ step: stepNum, phase: "Thought", title, detail: `围绕「${activityName || "校园活动"}」检查当前外部状态与可行性。` });
      out.push({ step: stepNum, phase: "Action", title: action, detail: `调用实时外部工具获取最新现场情报（步数 ${stepNum}/${maxSteps}）。` });
      out.push({ step: stepNum, phase: "Observation", title: obs, detail: alert ? "现场出现冲突，必须立即动态调整原定计划！" : "条件满足，可推进定案。", alert });
      stepNum += 1;
    };

    if (apiFlaky) {
      pushLoop("先查实时天气", "get_weather(campus)", "工具超时 504 · 自动切换备用气象源", true);
    }
    pushLoop(
      "核对天气是否适合户外",
      "get_weather(campus, backup=true)",
      rain ? "观测到暴雨橙色预警，操场积水禁止户外活动" : "天气晴朗微风，户外操场完全可用",
      rain,
    );

    if (rain) {
      pushLoop(
        "户外受阻，查询一号室内备选体育馆",
        "check_venue('校体育馆')",
        gymFull ? "校体育馆已被高三篮球赛占满，需继续找二级备选" : "校体育馆空闲，可容纳全体同学",
        gymFull,
      );
      if (gymFull) {
        pushLoop(
          "体育馆已满，启动二级室内应急预案",
          "check_venue('学术报告厅 B203')",
          "学术报告厅 B203 空闲且音响供电正常，立即锁定场地",
          false,
        );
      }
    }

    if (busDelay) {
      pushLoop(
        "收到校车晚点告警，重排签到与开场时刻",
        "reschedule_timeline(delay_min=20)",
        "已将开场顺延 20 分钟并自动广播通知各班联络员",
        true,
      );
    }

    const totalLoops = stepNum - 1;
    const tripped = totalLoops > maxSteps;
    const kept = tripped ? out.slice(0, maxSteps * 3) : out;
    kept.push({
      step: Math.min(stepNum, maxSteps),
      phase: "Final",
      title: tripped
        ? `MAX_STEPS=${maxSteps} 护栏熔断止损`
        : rain
          ? gymFull
            ? "动态改签定案：学术报告厅 B203"
            : "动态改签定案：校体育馆"
          : "按原计划定案：南区操场",
      detail: tripped
        ? `当前叠加突发事件需要 ${totalLoops} 轮工具循环，超出上限 ${maxSteps} 步，系统主动熔断防死循环烧钱，请转人工或适度放宽步数上限。`
        : busDelay
          ? "已联动重排晚点 20 分钟后的入场时刻表，全体安全无冲突。"
          : "全程依据实时工具观察完成闭环决策，无闭眼硬闯风险。",
      alert: tripped,
    });
    return kept;
  }, [activityName, apiFlaky, busDelay, gymFull, maxSteps, rain]);

  useEffect(() => {
    setVisibleCount(1);
    setPlaying(false);
  }, [rain, gymFull, busDelay, apiFlaky, maxSteps]);

  useEffect(() => {
    if (!playing) return;
    if (visibleCount >= frames.length) {
      setPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setVisibleCount((c) => {
        if (c + 1 >= frames.length) {
          setPlaying(false);
          return frames.length;
        }
        return c + 1;
      });
    }, 650);
    return () => window.clearInterval(timer);
  }, [playing, visibleCount, frames.length]);

  const shown = frames.slice(0, visibleCount);

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
              <Clapperboard className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
              <span>突发事件导演台 + ReAct 单步播放器</span>
            </div>
            <ConceptTipPopover
              label="玩法提示"
              title="如何用导演台做控制变量实验？"
              variant="tip"
            >
              <p className="m-0">
                点击下方意外标签叠加冲突，再按「单步执行下一步」观察{" "}
                <strong>Thought → Action → Observation</strong> 如何逐轮改道。
              </p>
              <p className="m-0 text-[var(--ws-color-text-secondary)]">
                当所需循环轮数超过 <MathFormula tex="\text{MAX\_STEPS}" /> 时，最后一步会触发护栏熔断止损。
              </p>
            </ConceptTipPopover>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            叠加意外标签并逐帧播放，观察动态改签与{" "}
            <MathFormula tex={`t \\le \\text{MAX\\_STEPS} = ${maxSteps}`} /> 护栏的临界交锋。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setPlaying(false);
              setVisibleCount((c) => Math.min(frames.length, c + 1));
            }}
            disabled={visibleCount >= frames.length}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            <SkipForward className="h-3 w-3" />
            <span>单步执行下一步</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (visibleCount >= frames.length) setVisibleCount(1);
              setPlaying((p) => !p);
            }}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{playing ? "暂停播放" : "自动播放轨迹"}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setPlaying(false);
              setVisibleCount(1);
            }}
            className="h-7 gap-1 px-2 text-xs"
          >
            <RotateCcw className="h-3 w-3" />
            <span>重置轨迹</span>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: "rain", label: "突发暴雨预警", checked: rain, toggle: () => setRain((v) => !v) },
          { key: "gym", label: "体育馆被占满", checked: gymFull, toggle: () => setGymFull((v) => !v) },
          { key: "bus", label: "大巴晚点 20 分钟", checked: busDelay, toggle: () => setBusDelay((v) => !v) },
          { key: "api", label: "气象接口首次超时", checked: apiFlaky, toggle: () => setApiFlaky((v) => !v) },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.toggle}
            aria-pressed={item.checked}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
              item.checked
                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
            )}
          >
            {item.checked ? "✓ " : "+ "}
            {item.label}
          </button>
        ))}
        <span className="ml-auto self-center font-mono text-[var(--ws-color-text-tertiary)]">
          已播放 {visibleCount} / {frames.length} 帧
        </span>
      </div>

      <div className="space-y-1.5">
        {shown.map((f, idx) => (
          <div
            key={`${f.step}-${f.phase}-${idx}`}
            className={cn(
              "flex items-start gap-2 rounded-lg border px-3 py-2",
              f.phase === "Final"
                ? f.alert
                  ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                  : "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]"
                : f.alert
                  ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
            )}
          >
            <span className="shrink-0 rounded bg-[var(--ws-color-surface)] px-1.5 py-0.5 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
              {f.phase === "Final" ? "FINAL" : `S${f.step}·${f.phase}`}
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{f.title}</div>
              <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">{f.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
