import React, { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/features/woodland/soundFx";

export interface GachaponCanvasProps {
  spinning: boolean;
  spinTrigger: number;
  chuteActive: boolean;
  celebrateSignal: number;
  showBackdropHills: boolean;
  disabled?: boolean;
  onMachineClick?: () => void;
  className?: string;
}

const CAPSULE_COLORS: readonly [string, string][] = [
  ["#f6c5b8", "#fff7f2"], // peach
  ["#b5dec6", "#f4fbf6"], // mint
  ["#f7e294", "#fffdf0"], // cream gold
  ["#b6d8f2", "#f3f9ff"], // sky
  ["#d6c4ec", "#faf6ff"], // lavender
  ["#f2b8cb", "#fff5f8"], // sakura
];

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vrot: number;
  pal: readonly [string, string];
}

interface ChuteCapsule {
  y: number;
  rot: number;
  pal: readonly [string, string];
}

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vrot: number;
  col: string;
  life: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function roundRectPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rw: number,
  rh: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r || 0, Math.abs(rw) / 2, Math.abs(rh) / 2));
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + rw, y, x + rw, y + rh, rr);
  c.arcTo(x + rw, y + rh, x, y + rh, rr);
  c.arcTo(x, y + rh, x, y, rr);
  c.arcTo(x, y, x + rw, y, rr);
  c.closePath();
}

function createInitialBalls(): Ball[] {
  return Array.from({ length: 24 }, (_, i) => ({
    x: (Math.random() - 0.5) * 140,
    y: (Math.random() - 0.2) * 100,
    vx: (Math.random() - 0.5) * 40,
    vy: 0,
    r: 17 + (i % 3) * 1.6,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 2,
    pal: CAPSULE_COLORS[i % CAPSULE_COLORS.length],
  }));
}

function drawCapsule(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  pal: readonly [string, string],
): void {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  // Colored lower hemisphere
  c.fillStyle = pal[0];
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI);
  c.closePath();
  c.fill();
  // Frosted cream top hemisphere
  c.fillStyle = pal[1];
  c.beginPath();
  c.arc(0, 0, r, Math.PI, Math.PI * 2);
  c.closePath();
  c.fill();
  // Center seam + crisp outline + glossy highlight
  c.strokeStyle = "rgba(72, 86, 74, 0.34)";
  c.lineWidth = 1.1;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.moveTo(-r, 0);
  c.lineTo(r, 0);
  c.stroke();
  c.fillStyle = "rgba(255,255,255,0.68)";
  c.beginPath();
  c.ellipse(-r * 0.32, -r * 0.38, r * 0.28, r * 0.14, -0.5, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function getMachineGeometry(w: number, h: number) {
  const cx = w * 0.5;
  const domeCy = h * 0.42;
  const s = clamp(Math.min(w / 960, h / 660), 0.58, 1.18);
  return { cx, domeCy, s };
}

function isPointOnMachine(clientX: number, clientY: number, rect: DOMRect, w: number, h: number): boolean {
  const { cx, domeCy, s } = getMachineGeometry(w, h);
  const lx = (clientX - rect.left - cx) / s;
  const ly = (clientY - rect.top - domeCy) / s;
  const inDome = Math.hypot(lx, ly) <= 122;
  const inLid = Math.abs(lx) <= 50 && ly >= -142 && ly <= -100;
  const inPedestal = Math.abs(lx) <= 108 && ly >= 82 && ly <= 224;
  return inDome || inLid || inPedestal;
}

export const GachaponCanvas: React.FC<GachaponCanvasProps> = ({
  spinning,
  spinTrigger,
  chuteActive,
  celebrateSignal,
  showBackdropHills,
  disabled = false,
  onMachineClick,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveringMachine, setHoveringMachine] = useState(false);

  const sizeRef = useRef({ w: 1280, h: 720 });
  const ballsRef = useRef<Ball[]>(createInitialBalls());
  const chuteCapsuleRef = useRef<ChuteCapsule | null>(null);
  const petalsRef = useRef<Petal[]>([]);
  const timeRef = useRef(0);
  const spinTimerRef = useRef(0);
  const dialAngleRef = useRef(0);

  const spinningRef = useRef(spinning);
  const showHillsRef = useRef(showBackdropHills);
  const drawFrameRef = useRef<((dt: number) => void) | null>(null);

  useEffect(() => {
    spinningRef.current = spinning;
    if (!spinning) {
      spinTimerRef.current = 0;
    }
  }, [spinning]);

  useEffect(() => {
    showHillsRef.current = showBackdropHills;
    if (prefersReducedMotion()) {
      drawFrameRef.current?.(0);
    }
  }, [showBackdropHills]);

  useEffect(() => {
    if (spinTrigger <= 0) return;
    spinTimerRef.current = 1.45;
    for (const b of ballsRef.current) {
      b.vx = (Math.random() - 0.5) * 440;
      b.vy = -260 - Math.random() * 240;
      b.vrot = (Math.random() - 0.5) * 14;
    }
    if (prefersReducedMotion()) {
      dialAngleRef.current += Math.PI * 0.5;
      drawFrameRef.current?.(0);
    }
  }, [spinTrigger]);

  useEffect(() => {
    if (chuteActive) {
      chuteCapsuleRef.current = {
        y: prefersReducedMotion() ? 18 : 0,
        rot: 0,
        pal: CAPSULE_COLORS[Math.floor(Math.random() * CAPSULE_COLORS.length)],
      };
    } else {
      chuteCapsuleRef.current = null;
    }
    if (prefersReducedMotion()) {
      drawFrameRef.current?.(0);
    }
  }, [chuteActive]);

  useEffect(() => {
    if (celebrateSignal <= 0) return;
    if (prefersReducedMotion()) {
      drawFrameRef.current?.(0);
      return;
    }
    const { w, h } = sizeRef.current;
    for (let i = 0; i < 36; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const sp = 90 + Math.random() * 220;
      petalsRef.current.push({
        x: w * 0.5,
        y: h * 0.52,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 90,
        r: 4 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 6,
        col: CAPSULE_COLORS[i % CAPSULE_COLORS.length][0],
        life: 1.0,
      });
    }
  }, [celebrateSignal]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const reduced = prefersReducedMotion();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, rect.width || window.innerWidth || 1280);
      const h = Math.max(360, rect.height || window.innerHeight || 720);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { w, h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        resize();
        if (reduced) drawFrameRef.current?.(0);
      });
      ro.observe(canvas);
    } else {
      window.addEventListener("resize", resize);
    }

    const stepPhysics = (dt: number) => {
      const domeR = 114;
      const gravity = 520;
      const balls = ballsRef.current;

      if (spinningRef.current) {
        spinTimerRef.current = Math.max(0, spinTimerRef.current - dt);
        dialAngleRef.current += dt * 7.2;
        if (spinTimerRef.current > 0.45) {
          for (const b of balls) {
            b.vx += Math.sin(timeRef.current * 14 + b.r) * 180 * dt;
            b.vy -= 140 * dt;
          }
        }
      }

      for (let i = 0; i < balls.length; i += 1) {
        const b = balls[i];
        b.vy += gravity * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += b.vrot * dt;
        b.vx *= 0.992;
        b.vy *= 0.992;
        b.vrot *= 0.985;

        const dist = Math.hypot(b.x, b.y);
        const maxD = domeR - b.r;
        if (dist > maxD && dist > 0.01) {
          const nx = b.x / dist;
          const ny = b.y / dist;
          b.x = nx * maxD;
          b.y = ny * maxD;
          const vn = b.vx * nx + b.vy * ny;
          if (vn > 0) {
            b.vx -= 1.55 * vn * nx;
            b.vy -= 1.55 * vn * ny;
          }
        }
      }

      for (let i = 0; i < balls.length; i += 1) {
        for (let j = i + 1; j < balls.length; j += 1) {
          const a = balls[i];
          const b = balls[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minD = a.r + b.r;
          if (dist < minD && dist > 0.01) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minD - dist) * 0.5;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              const imp = -0.78 * vn;
              a.vx -= imp * nx;
              a.vy -= imp * ny;
              b.vx += imp * nx;
              b.vy += imp * ny;
            }
          }
        }
      }
    };

    const drawFrame = (dt: number) => {
      const effectiveDt = reduced ? 0 : dt;
      timeRef.current += effectiveDt;
      if (effectiveDt > 0) {
        stepPhysics(effectiveDt);
      } else if (reduced && ballsRef.current[0]?.vy === 0) {
        // Settle capsules near dome bottom once when animations are reduced
        for (let step = 0; step < 30; step += 1) {
          stepPhysics(0.03);
        }
      }

      const { w, h } = sizeRef.current;
      const { cx, domeCy, s } = getMachineGeometry(w, h);

      ctx.clearRect(0, 0, w, h);

      // Soft rolling green meadow hills when Woodland MeadowCanvas is turned off
      if (showHillsRef.current) {
        ctx.beginPath();
        ctx.moveTo(0, h * 0.76);
        ctx.bezierCurveTo(w * 0.28, h * 0.68, w * 0.72, h * 0.7, w, h * 0.75);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        const hg = ctx.createLinearGradient(0, h * 0.69, 0, h);
        hg.addColorStop(0, "#a6cf8b");
        hg.addColorStop(1, "#6aa060");
        ctx.fillStyle = hg;
        ctx.fill();
      }

      // Center Botanical Gachapon Machine
      ctx.save();
      ctx.translate(cx, domeCy);
      ctx.scale(s, s);

      // Ground shadow under pedestal
      ctx.fillStyle = "rgba(42, 68, 46, 0.22)";
      ctx.beginPath();
      ctx.ellipse(0, 224, 118, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sage-Green Wooden Gachapon Body Pedestal
      const bodyGrad = ctx.createLinearGradient(-95, 76, 95, 220);
      bodyGrad.addColorStop(0, "#6db286");
      bodyGrad.addColorStop(0.5, "#4b9268");
      bodyGrad.addColorStop(1, "#367550");
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = "rgba(46, 74, 54, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-76, 86);
      ctx.lineTo(76, 86);
      ctx.quadraticCurveTo(96, 86, 98, 120);
      ctx.lineTo(106, 206);
      ctx.quadraticCurveTo(106, 222, 86, 222);
      ctx.lineTo(-86, 222);
      ctx.quadraticCurveTo(-106, 222, -106, 206);
      ctx.lineTo(-98, 120);
      ctx.quadraticCurveTo(-96, 86, -76, 86);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cream decorative center plate
      ctx.fillStyle = "#f8f6ec";
      roundRectPath(ctx, -62, 108, 124, 96, 16);
      ctx.fill();

      // Brass-and-Wood Twist Dial (spins during draw)
      ctx.save();
      ctx.translate(0, 146);
      ctx.fillStyle = "#e5c678";
      ctx.strokeStyle = "#9a7a36";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(dialAngleRef.current);
      ctx.fillStyle = "#b98f42";
      roundRectPath(ctx, -20, -6, 40, 12, 6);
      ctx.fill();
      ctx.restore();

      // Prize Chute Opening
      ctx.fillStyle = "#384c3e";
      roundRectPath(ctx, -28, 182, 56, 26, 10);
      ctx.fill();
      const chuteCap = chuteCapsuleRef.current;
      if (chuteCap) {
        chuteCap.y = Math.min(18, chuteCap.y + effectiveDt * 90);
        drawCapsule(ctx, 0, 184 + chuteCap.y, 16, chuteCap.y * 0.2, chuteCap.pal);
      }

      // Crystal Glass Dome Interior & Physics Capsules
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 118, 0, Math.PI * 2);
      ctx.clip();
      const domeBg = ctx.createRadialGradient(-30, -38, 14, 0, 0, 122);
      domeBg.addColorStop(0, "rgba(255, 255, 255, 0.92)");
      domeBg.addColorStop(0.7, "rgba(235, 245, 238, 0.72)");
      domeBg.addColorStop(1, "rgba(196, 218, 204, 0.58)");
      ctx.fillStyle = domeBg;
      ctx.fillRect(-124, -124, 248, 248);

      for (const b of ballsRef.current) {
        drawCapsule(ctx, b.x, b.y, b.r, b.rot, b.pal);
      }
      ctx.restore();

      // Glass Dome Outer Rim + Specular Crescent Reflection
      ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 118, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(84, 112, 92, 0.30)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 120, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, 102, Math.PI * 1.12, Math.PI * 1.38);
      ctx.stroke();

      // Decorative Leaf-Crowned Dome Lid
      ctx.fillStyle = "#529a6f";
      ctx.beginPath();
      ctx.ellipse(0, -116, 48, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7ac292";
      ctx.beginPath();
      ctx.ellipse(-10, -134, 14, 7, -0.5, 0, Math.PI * 2);
      ctx.ellipse(10, -134, 14, 7, 0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Petal Confetti Burst on Winner Reveal
      const petals = petalsRef.current;
      for (let i = petals.length - 1; i >= 0; i -= 1) {
        const p = petals[i];
        p.vy += 260 * effectiveDt;
        p.x += p.vx * effectiveDt;
        p.y += p.vy * effectiveDt;
        p.rot += p.vrot * effectiveDt;
        p.life -= effectiveDt * 0.72;
        if (p.life <= 0) {
          petals.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = clamp(p.life, 0, 1);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.col;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    drawFrameRef.current = drawFrame;

    if (reduced) {
      drawFrame(0);
      return () => {
        drawFrameRef.current = null;
        if (ro) ro.disconnect();
        else window.removeEventListener("resize", resize);
      };
    }

    let rafId = 0;
    let lastTs = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      drawFrame(dt);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      drawFrameRef.current = null;
      window.cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", resize);
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (disabled || spinning) {
      if (hoveringMachine) setHoveringMachine(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const { w, h } = sizeRef.current;
    const hit = isPointOnMachine(e.clientX, e.clientY, rect, w, h);
    if (hit !== hoveringMachine) setHoveringMachine(hit);
  };

  const handleMouseLeave = () => {
    if (hoveringMachine) setHoveringMachine(false);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (disabled || spinning) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const { w, h } = sizeRef.current;
    if (isPointOnMachine(e.clientX, e.clientY, rect, w, h)) {
      onMachineClick?.();
    }
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="gachapon-canvas"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      className={className}
      style={{ cursor: !disabled && !spinning && hoveringMachine ? "pointer" : "default" }}
      aria-hidden="true"
    />
  );
};

export default GachaponCanvas;
