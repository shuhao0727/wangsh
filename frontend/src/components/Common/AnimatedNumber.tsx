import React, { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/features/woodland/soundFx";

export interface AnimatedNumberProps {
  value: number;
  durationMs?: number;
  decimals?: number;
  formatLocale?: boolean;
  prefix?: string;
  suffix?: string;
  className?: string;
}

/**
 * 轻量级平滑滚变数字组件（cubic ease-out + tabular-nums）。
 * 自动响应 prefers-reduced-motion，在弱动画偏好或非浏览器环境直出终值。
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  durationMs = 520,
  decimals = 0,
  formatLocale = true,
  prefix = "",
  suffix = "",
  className = "",
}) => {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState<number>(safeTarget);
  const currentRef = useRef<number>(safeTarget);

  useEffect(() => {
    const from = currentRef.current;
    const to = safeTarget;
    if (
      from === to ||
      prefersReducedMotion() ||
      typeof window === "undefined" ||
      typeof window.requestAnimationFrame !== "function"
    ) {
      currentRef.current = to;
      setDisplay(to);
      return;
    }

    let rafId = 0;
    const startTs = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (to - from) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = to;
        setDisplay(to);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [safeTarget, durationMs]);

  const formatted = (() => {
    if (decimals > 0) {
      return display.toFixed(decimals);
    }
    const rounded = Math.round(display);
    return formatLocale ? rounded.toLocaleString("zh-CN") : String(rounded);
  })();

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};
