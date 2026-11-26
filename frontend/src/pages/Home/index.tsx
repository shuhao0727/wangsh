import { ArrowUpRight, Database, Rocket } from "lucide-react";
import heroStudioUrl from "@/assets/home/hero-studio.svg";
import useAuth from "@hooks/useAuth";
import useAppMeta from "@hooks/useAppMeta";
import { config } from "@services/config";
import { DigitNetwork } from "./DigitNetwork";
import { HomeModules } from "./HomeModules";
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

export default function HomePage() {
  const auth = useAuth();
  const { version } = useAppMeta();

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
            <time className="home-hero-date" dateTime={editorialDate.iso}>
              <span className="home-hero-date-dot" aria-hidden="true" />
              <span className="home-hero-date-num">{editorialDate.dateText}</span>
              <span className="home-hero-date-sep" aria-hidden="true">·</span>
              <span className="home-hero-date-day">{editorialDate.weekday}</span>
            </time>
          </div>

          <div className="home-hero-watermark" aria-hidden="true">
            <img src={heroStudioUrl} alt="" className="home-hero-art" />
          </div>
        </header>

        <HomeModules />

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
    </div>
  );
}
