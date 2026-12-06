import React, { useEffect, useRef } from "react";
import { useWoodlandPreferences } from "@/features/woodland/preferences";
import { WoodlandSoundFX, prefersReducedMotion } from "@/features/woodland/soundFx";
import { LoginWoodlandRenderer, type LoginWoodlandMood } from "./LoginWoodlandCanvas";
import "./AnimatedLoginCharacters.css";

interface Props {
  isFocused?: boolean;
  isPasswordFocused?: boolean;
  showPassword?: boolean;
  passwordLength?: number;
}

/**
 * 登录页全出血 60fps 活态林间小动物画布
 * 小鹿漫步吃草、小红狐跳跃甩尾、小兔蹦跳扬尘、小刺猬摇摆散步、树洞松鼠探头、小鸟歌唱与蝴蝶飞舞；
 * 聚焦密码框时自动进入“礼貌回避”态（刺猬卷球、狐狸掩眼、松鼠躲进树洞、小鹿转头），点击任意处可放花瓣彩蛋。
 */
const AnimatedLoginCharacters: React.FC<Props> = ({
  isFocused = false,
  isPasswordFocused = false,
  showPassword = false,
  passwordLength = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<LoginWoodlandRenderer | null>(null);
  const soundRef = useRef<WoodlandSoundFX | null>(null);
  const { soundEnabled } = useWoodlandPreferences();

  const isShowingPassword = passwordLength > 0 && showPassword;
  const isPrivacy = (passwordLength > 0 && !showPassword) || (isPasswordFocused && !showPassword);
  const mood: LoginWoodlandMood = isPrivacy
    ? "privacy"
    : isShowingPassword
      ? "peeking"
      : isFocused
        ? "watching"
        : "idle";

  const stateRef = useRef({
    mood,
    pointerNx: 0.5,
    pointerNy: 0.5,
    pointerActive: false,
  });

  useEffect(() => {
    stateRef.current.mood = mood;
  }, [mood]);

  useEffect(() => {
    soundRef.current?.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: LoginWoodlandRenderer;
    try {
      renderer = new LoginWoodlandRenderer(canvas);
    } catch {
      return;
    }
    rendererRef.current = renderer;
    const fx = new WoodlandSoundFX(soundEnabled);
    soundRef.current = fx;

    const reduced = prefersReducedMotion();
    const handleResize = () => renderer.resize();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(handleResize);
      ro.observe(canvas);
    } else {
      window.addEventListener("resize", handleResize);
    }

    if (reduced) {
      renderer.render(0, { ...stateRef.current, reducedMotion: true });
      return () => {
        if (ro) ro.disconnect();
        else window.removeEventListener("resize", handleResize);
        fx.dispose();
      };
    }

    let rafId = 0;
    let lastTs = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      renderer.render(dt, { ...stateRef.current, reducedMotion: false });
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", handleResize);
      fx.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    stateRef.current.pointerNx = (e.clientX - rect.left) / rect.width;
    stateRef.current.pointerNy = (e.clientY - rect.top) / rect.height;
    stateRef.current.pointerActive = true;
  };

  const handleMouseLeave = () => {
    stateRef.current.pointerActive = false;
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    rendererRef.current?.triggerDelight(e.clientX, e.clientY);
    soundRef.current?.playBirdChirp();
  };

  const captionText =
    mood === "privacy"
      ? "输入密码中 · 小刺猬已卷成球，小红狐与小鹿正礼貌回避"
      : mood === "peeking"
        ? "密码可见 · 小狐狸正悄悄转过头去"
        : mood === "watching"
          ? "林间小伙伴们停下脚步，正好奇地看着你输入账号…"
          : "玉露林间 · 轻点小树或小动物可放花瓣互动";

  return (
    <>
      <div className="login-woodland-canvas-layer">
        <canvas
          ref={canvasRef}
          className="login-woodland-canvas"
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onClick={handleClick}
          aria-label="玉露林间活态生态画布，轻点可与小动物互动"
          title="轻点小树或小动物可互动"
        />
      </div>

      <div className="relative z-20 pointer-events-none flex justify-start">
        <div className="login-woodland-chip" data-mood={mood}>
          <span className="login-woodland-dot" aria-hidden="true" />
          <span>{captionText}</span>
        </div>
      </div>
    </>
  );
};

export default AnimatedLoginCharacters;
