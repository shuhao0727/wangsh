import React, { useEffect, useRef, useState } from 'react';
import { readCssColor } from '@/lib/cssTokens';
import { useWoodlandPreferences } from './preferences';
import { prefersReducedMotion, WoodlandSoundFX } from './soundFx';

export interface CelebrationBurstProps {
  /** Incrementing signal (> 0) that triggers one petal burst & optional chime */
  trigger: number;
  /** Sound style when woodland sound preference is enabled */
  sound?: 'bloom' | 'milestone' | 'none';
  /** Number of petals/sparkles spawned per burst */
  particleCount?: number;
  /** Burst duration in milliseconds */
  durationMs?: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  alpha: number;
  color: string;
  shape: 'petal' | 'leaf' | 'sparkle';
  swayPhase: number;
}

function resolvePalette(): string[] {
  return [
    readCssColor('--ws-color-dawn'),
    readCssColor('--ws-color-leaf'),
    readCssColor('--ws-color-primary'),
    readCssColor('--ws-color-amber-warm'),
    readCssColor('--ws-color-fawn'),
    readCssColor('--ws-color-terracotta'),
  ];
}

/**
 * Lightweight, non-blocking woodland petal celebration overlay.
 * Mounts zero DOM nodes when idle; respects prefers-reduced-motion and global
 * woodland preferences (`soundEnabled`, `animalsEnabled`).
 */
export const CelebrationBurst: React.FC<CelebrationBurstProps> = ({
  trigger,
  sound = 'bloom',
  particleCount = 36,
  durationMs = 2100,
}) => {
  const { soundEnabled, animalsEnabled } = useWoodlandPreferences();
  const [active, setActive] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastTriggerRef = useRef<number>(trigger);
  const soundRef = useRef<WoodlandSoundFX | null>(null);

  useEffect(() => {
    const fx = new WoodlandSoundFX(soundEnabled);
    soundRef.current = fx;
    return () => {
      fx.dispose();
      soundRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    soundRef.current?.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    if (trigger <= 0 || trigger === lastTriggerRef.current) return;
    lastTriggerRef.current = trigger;

    if (soundEnabled && sound !== 'none') {
      if (sound === 'milestone') {
        soundRef.current?.playMilestone();
      } else {
        soundRef.current?.playBloomChime();
      }
    }

    if (!animalsEnabled || prefersReducedMotion()) {
      setActive(false);
      return;
    }

    setActive(true);
    setBurstKey((k) => k + 1);
  }, [trigger, sound, soundEnabled, animalsEnabled]);

  useEffect(() => {
    if (!active) return;

    const canvas = canvasRef.current;
    const ctx = canvas ? canvas.getContext('2d') : null;
    if (!canvas || !ctx) {
      const fallbackTimer = window.setTimeout(() => setActive(false), 120);
      return () => window.clearTimeout(fallbackTimer);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewW = window.innerWidth || 1280;
    const viewH = window.innerHeight || 720;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palette = resolvePalette();
    const shapes: BurstParticle['shape'][] = ['petal', 'petal', 'leaf', 'sparkle'];
    const particles: BurstParticle[] = [];

    const originX = viewW * 0.5;
    const originY = viewH * 0.34;
    const total = Math.max(12, Math.min(64, particleCount));

    for (let i = 0; i < total; i++) {
      const spreadAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.45;
      const speed = 2.6 + Math.random() * 5.6;
      const startJitterX = (Math.random() - 0.5) * Math.min(viewW * 0.36, 320);
      const startJitterY = (Math.random() - 0.5) * 44;
      particles.push({
        x: originX + startJitterX,
        y: originY + startJitterY,
        vx: Math.cos(spreadAngle) * speed,
        vy: Math.sin(spreadAngle) * speed - 1.4,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.14,
        size: 4.5 + Math.random() * 4.5,
        alpha: 0.92,
        color: palette[i % palette.length],
        shape: shapes[i % shapes.length],
        swayPhase: Math.random() * Math.PI * 2,
      });
    }

    let rafId = 0;
    const startTs = performance.now();

    const drawFrame = (now: number) => {
      const elapsed = now - startTs;
      const progress = Math.min(1, elapsed / durationMs);

      ctx.clearRect(0, 0, viewW, viewH);

      for (const p of particles) {
        p.swayPhase += 0.08;
        p.vx *= 0.986;
        p.vy += 0.11;
        p.x += p.vx + Math.sin(p.swayPhase) * 0.55;
        p.y += p.vy;
        p.rot += p.vrot;

        const fade = progress > 0.62 ? Math.max(0, 1 - (progress - 0.62) / 0.38) : 1;
        const currentAlpha = p.alpha * fade;
        if (currentAlpha <= 0.01) continue;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = currentAlpha;
        ctx.fillStyle = p.color;

        if (p.shape === 'petal') {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 0.95, p.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'leaf') {
          ctx.beginPath();
          ctx.moveTo(-p.size, 0);
          ctx.quadraticCurveTo(0, -p.size * 0.72, p.size, 0);
          ctx.quadraticCurveTo(0, p.size * 0.72, -p.size, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          // Four-point warm dawn sparkle
          const r = p.size * 0.85;
          const inner = r * 0.32;
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const rad = k % 2 === 0 ? r : inner;
            const ang = (k * Math.PI) / 4;
            if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
            else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      if (elapsed < durationMs) {
        rafId = window.requestAnimationFrame(drawFrame);
      } else {
        ctx.clearRect(0, 0, viewW, viewH);
        setActive(false);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [active, burstKey, durationMs, particleCount]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="woodland-celebration-burst"
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
    />
  );
};
