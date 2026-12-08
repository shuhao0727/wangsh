import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import type { BasicLayoutOutletContext } from "@layouts/BasicLayout";
import { ArrowUpRight, Database, Rocket, Sparkles } from "lucide-react";
import useAuth from "@hooks/useAuth";
import useAppMeta from "@hooks/useAppMeta";
import { config } from "@services/config";
import { HomeMorningSproutIcon } from "@/features/woodland/WoodlandIllustrations";
import { CelebrationBurst } from "@/features/woodland/CelebrationBurst";
import { useWoodlandPreferences } from "@/features/woodland/preferences";
import { WoodlandSoundFX } from "@/features/woodland/soundFx";
import { DigitNetwork } from "./DigitNetwork";
import { HomeModules } from "./HomeModules";
import { readStorageJson } from "@utils/safeStorage";
import "./Home.css";

const roleNames: Record<string, string> = {
  super_admin: "超级管理员",
  admin: "管理员",
  teacher: "教师",
  student: "学生",
  guest: "访客",
};

const roleTones: Record<string, string> = {
  super_admin: "violet",
  admin: "indigo",
  teacher: "primary",
  student: "info",
  guest: "neutral",
};

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

function greeting(hour: number) {
  if (hour < 6) return "夜深了，注意休息";
  if (hour < 11) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function formatEditorialDate(date: Date) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return {
    iso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    dateText: `${month} 月 ${day} 日`,
    weekday: WEEKDAYS[date.getDay()],
  };
}

interface DewGrowthSummary {
  stageIndex: 0 | 1 | 2 | 3;
  stageName: string;
  stageLabel: string;
  completedLessons: number;
  nextThreshold: number;
  progressPercent: number;
}

const DEW_STAGES = [
  { key: "seed", label: "种子", min: 0 },
  { key: "sprout", label: "嫩芽", min: 1 },
  { key: "leaf", label: "展叶", min: 3 },
  { key: "bloom", label: "绽放", min: 7 },
] as const;

function readLearningDewSummary(): DewGrowthSummary {
  let completedLessons = 0;
  const keys = [
    "it_tech_classroom_progress_ml_v1",
    "it_tech_classroom_progress_ai_v1",
    "it_tech_classroom_progress_agents_v1",
  ];
  for (const key of keys) {
    const parsed = readStorageJson<unknown>(key, null);
    if (Array.isArray(parsed)) {
      completedLessons += parsed.length;
    } else if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      if (Array.isArray(record.completed)) {
        completedLessons += record.completed.length;
      } else {
        completedLessons += Object.values(record).filter(Boolean).length;
      }
    }
  }

  if (completedLessons >= 7) {
    return {
      stageIndex: 3,
      stageName: "绽放",
      stageLabel: "绽放 · 满园春色",
      completedLessons,
      nextThreshold: 7,
      progressPercent: 100,
    };
  }
  if (completedLessons >= 3) {
    return {
      stageIndex: 2,
      stageName: "展叶",
      stageLabel: "展叶 · 稳步精进",
      completedLessons,
      nextThreshold: 7,
      progressPercent: Math.round((completedLessons / 7) * 100),
    };
  }
  if (completedLessons >= 1) {
    return {
      stageIndex: 1,
      stageName: "嫩芽",
      stageLabel: "嫩芽 · 初探新知",
      completedLessons,
      nextThreshold: 3,
      progressPercent: Math.round((completedLessons / 3) * 100),
    };
  }
  return {
    stageIndex: 0,
    stageName: "种子",
    stageLabel: "种子 · 蓄力启程",
    completedLessons: 0,
    nextThreshold: 1,
    progressPercent: 16,
  };
}

function DewStageGlyph({ stageIndex }: { stageIndex: 0 | 1 | 2 | 3 }) {
  if (stageIndex === 0) {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 4.5C8.8 8 7.5 11.4 7.5 14.2a4.5 4.5 0 0 0 9 0C16.5 11.4 15.2 8 12 4.5Z"
          fill="color-mix(in srgb, var(--ws-color-primary) 26%, var(--ws-color-surface))"
          stroke="var(--ws-color-primary)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M12 10.5v5.5"
          stroke="var(--ws-color-primary)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (stageIndex === 1) {
    return <HomeMorningSproutIcon className="h-4 w-4" />;
  }
  if (stageIndex === 2) {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 20V9"
          stroke="var(--ws-color-primary)"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M12 14c-4.5-.6-7-3.4-6.4-7.2 3.8-.4 6.2 2 6.4 7.2Z"
          fill="color-mix(in srgb, var(--ws-color-success) 48%, var(--ws-color-surface))"
          stroke="var(--ws-color-primary)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M12 11.5c4.2-.8 6.8-3.4 6.3-6.8-3.5-.3-5.9 2-6.3 6.8Z"
          fill="color-mix(in srgb, var(--ws-color-primary) 72%, var(--ws-color-surface))"
          stroke="var(--ws-color-primary)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="11" r="2.6" fill="var(--ws-dawn-amber)" />
      <path
        d="M12 4.5c1.5 1.8 1.5 3.6 0 4.8-1.5-1.2-1.5-3 0-4.8Zm5.6 3.5c-.6 2.2-2.1 3.2-3.9 2.6.4-1.8 1.8-2.9 3.9-2.6ZM6.4 8c2.1-.3 3.5.8 3.9 2.6-1.8.6-3.3-.4-3.9-2.6Zm9.2 6.4c-1.8.4-3.1-.5-3.4-2.1 1.7-.4 3.1.4 3.4 2.1Zm-7.2 0c.3-1.7 1.7-2.5 3.4-2.1-.3 1.6-1.6 2.5-3.4 2.1Z"
        fill="color-mix(in srgb, var(--ws-color-primary) 78%, var(--ws-color-surface))"
      />
      <path
        d="M12 14v6"
        stroke="var(--ws-color-primary)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function HomePage() {
  const auth = useAuth();
  const outletContext = useOutletContext<BasicLayoutOutletContext | null>();
  const { version } = useAppMeta();
  const { soundEnabled, animalsEnabled } = useWoodlandPreferences();
  const [charmBurst, setCharmBurst] = useState(0);
  const [dewPopoverOpen, setDewPopoverOpen] = useState(false);
  const soundRef = useRef<WoodlandSoundFX | null>(null);
  const dewAnchorRef = useRef<HTMLDivElement | null>(null);
  const [dewSummary, setDewSummary] = useState<DewGrowthSummary>(() => readLearningDewSummary());

  useEffect(() => {
    const fx = new WoodlandSoundFX(soundEnabled);
    soundRef.current = fx;
    return () => {
      fx.dispose();
      soundRef.current = null;
    };
  }, [soundEnabled]);

  useEffect(() => {
    if (!dewPopoverOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (dewAnchorRef.current && !dewAnchorRef.current.contains(event.target as Node)) {
        setDewPopoverOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDewPopoverOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [dewPopoverOpen]);

  const handleMorningCharm = () => {
    setCharmBurst((c) => c + 1);
    setDewSummary(readLearningDewSummary());
    setDewPopoverOpen((prev) => !prev);
    if (soundEnabled) soundRef.current?.playBirdChirp();
  };

  const now = new Date();
  const hour = now.getHours();
  const editorialDate = formatEditorialDate(now);
  const roleCode = auth.user?.role_code;
  const role = roleCode ? roleNames[roleCode] : undefined;
  const roleTone = roleCode ? (roleTones[roleCode] ?? "neutral") : "neutral";
  const displayVersion = String(version ?? "").trim();
  const hasVersion = Boolean(displayVersion) && displayVersion !== "–";

  const links = [
    { title: "Dify AI", href: config.difyUrl.trim(), icon: Rocket },
    { title: "NAS", href: config.nasUrl.trim(), icon: Database },
  ].filter(link => Boolean(link.href));

  const visibleFlags = outletContext?.navFlagVisibility
    ? Object.fromEntries(
        Object.entries(outletContext.navFlagVisibility).filter(
          (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
        ),
      )
    : undefined;

  return (
    <div className="learning-home">
      <div className="learning-home-inner">
        <header className="home-hero">
          <div className="home-hero-copy">
            <div className="home-hero-heading">
              <h1 className="home-intro-title">
                {auth.isLoggedIn() ? (
                  <>
                    {greeting(hour)}，{auth.getDisplayName() || role || "同学"}
                  </>
                ) : (
                  !auth.isLoading ? "欢迎来学习，访客" : "WangSh"
                )}
              </h1>
              {auth.isLoggedIn() && role && (
                <span className="home-role-tag" data-tone={roleTone}>
                  {role}
                </span>
              )}
            </div>
            <p className="home-hero-sub">算法推演、编程实践与智能探索</p>
          </div>

          <div className="home-hero-aside">
            {animalsEnabled && (
              <div ref={dewAnchorRef} className="home-dew-anchor">
                <button
                  type="button"
                  className="home-dawn-charm"
                  onClick={handleMorningCharm}
                  aria-label="今日学习晨露成长徽章"
                  aria-expanded={dewPopoverOpen}
                  title={`今日学习晨露 · ${dewSummary.stageLabel}`}
                >
                  <DewStageGlyph stageIndex={dewSummary.stageIndex} />
                  <span className="home-dawn-stage-text">{dewSummary.stageName}</span>
                  {charmBurst > 0 && (
                    <span key={charmBurst} className="home-dawn-spark" aria-hidden="true">
                      ✦
                    </span>
                  )}
                </button>
                {dewPopoverOpen && (
                  <div
                    className="home-dew-popover"
                    role="dialog"
                    aria-label="今日学习晨露成长详情"
                  >
                    <div className="home-dew-popover-head">
                      <span className="home-dew-badge">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        今日学习晨露
                      </span>
                      <span className="home-dew-count">
                        已学 {dewSummary.completedLessons} 节
                      </span>
                    </div>
                    <p className="home-dew-stage-title">{dewSummary.stageLabel}</p>
                    <div className="home-dew-bar" aria-hidden="true">
                      <div
                        className="home-dew-bar-fill"
                        style={{ width: `${dewSummary.progressPercent}%` }}
                      />
                    </div>
                    <div className="home-dew-steps" aria-hidden="true">
                      {DEW_STAGES.map((st, idx) => (
                        <span
                          key={st.key}
                          className={`home-dew-step ${
                            idx <= dewSummary.stageIndex ? "home-dew-step--reached" : ""
                          }`}
                        >
                          <span className="home-dew-step-dot" />
                          {st.label}
                        </span>
                      ))}
                    </div>
                    <Link
                      to="/it-technology"
                      className="home-dew-cta"
                      onClick={() => setDewPopoverOpen(false)}
                    >
                      <span>继续探索互动课程</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>
            )}
            <time className="home-hero-date" dateTime={editorialDate.iso}>
              <span className="home-hero-date-num">{editorialDate.dateText}</span>
              <span className="home-hero-date-sep" aria-hidden="true">·</span>
              <span className="home-hero-date-day">{editorialDate.weekday}</span>
            </time>
          </div>
        </header>

        <HomeModules visibleFlags={visibleFlags} />

        <DigitNetwork />

        {(links.length > 0 || hasVersion) && (
          <footer className="home-footer">
            <div className="home-footer-links">
              {links.map(({ title, href, icon: Icon }) => (
                <a
                  key={title}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="home-ext-link"
                >
                  <Icon className="home-ext-icon" aria-hidden="true" />
                  <span>{title}</span>
                  <ArrowUpRight className="home-ext-arrow" aria-hidden="true" />
                </a>
              ))}
            </div>
            {hasVersion && <span className="home-version">v{displayVersion}</span>}
          </footer>
        )}
      </div>
      <CelebrationBurst trigger={charmBurst} sound="none" particleCount={18} durationMs={1400} />
    </div>
  );
}
