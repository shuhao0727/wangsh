import React, { useState, useEffect } from "react";
import { Outlet, useNavigate, useLocation, NavLink } from "react-router-dom";
import {
  Home,
  Bot,
  Code,
  Laptop,
  LayoutGrid,
  FileText,
  PanelsTopLeft,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useWoodlandPreferences } from "@/features/woodland/preferences";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import "./BasicLayout.css";
import { EntrySearch } from './EntrySearch';
import { canAccessRoles, STAFF_ROLES } from '@components/Auth/roleAccess';
import useAuth from "@hooks/useAuth";
import { UserMenu } from "@components/Auth";
import { PageTransitionShell } from "@/components/Common/PageTransitionShell";
import { logger } from "@services/logger";
import { featureFlagsApi } from "@/services/system/featureFlags";
import { NAV_VISIBILITY_ITEMS } from "@/constants/navVisibility";
import { PERSONAL_PROGRAMS } from "@/features/personal-programs/registry";

import { getAuthExpiredReason } from "@/lib/auth-expired";

// 这些页面需要 overflow:hidden + flex-col（子页面自己处理滚动）
const FULL_HEIGHT_PATHS = [
  /^\/home(\/|$)/,
  /^\/ai-agents(\/|$)/,
  /^\/articles(\/|$)/,
  /^\/informatics(\/|$)/,
  /^\/it-technology(\/|$)/,
  /^\/personal-programs(\/|$)/,
  /^\/xbk(\/|$)/,
];

// 导航项配置
const NAV_ITEMS = [
  { key: "/home", icon: Home, label: "首页" },
  { key: "/ai-agents", icon: Bot, label: "AI智能体" },
  { key: "/it-technology", icon: Laptop, label: "信息科技", alias: "信息技术" },
  { key: "/informatics", icon: Code, label: "信息学竞赛" },
  { key: "/personal-programs", icon: LayoutGrid, label: "个人程序", alias: "个人项目" },
  { key: "/articles", icon: FileText, label: "文章" },
];

export interface BasicLayoutOutletContext {
  navFlagVisibility: Record<string, boolean | undefined>;
}

const BasicLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    isLoading,
    isAuthenticated,
    user,
    error,
    getToken,
    isLoggedIn,
  } = useAuth();
  const { soundEnabled, toggleSound } = useWoodlandPreferences();
  const [navVisibleMap, setNavVisibleMap] = useState<Record<string, boolean | undefined>>({});
  const [navAttempt, setNavAttempt] = useState(0);
  const navFailed = Object.values(navVisibleMap).some(value => value === undefined);
  const retryNavigation = () => setNavAttempt(previous => previous + 1);

  const authError = String(error || "").trim();
  const authExpiredBannerReason = authError || getAuthExpiredReason();

  const isFullHeight = FULL_HEIGHT_PATHS.some((re) => re.test(location.pathname));
  const isHomePage = /^\/home(\/|$)/.test(location.pathname);

  useEffect(() => {
    logger.debug("BasicLayout - 认证状态:", {
      isLoading, isAuthenticated, isLoggedIn: isLoggedIn(), user,
      token: getToken() ? "[exists]" : "[null]",
    });
  }, [isLoading, isAuthenticated, user, isLoggedIn, getToken]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const pairs = await Promise.all(
        NAV_VISIBILITY_ITEMS.map(async (it) => {
          try {
            const res = await featureFlagsApi.getPublic(it.flagKey);
            return [it.path, res?.value?.enabled !== false] as const;
          } catch {
            return [it.path, undefined] as const;
          }
        }),
      );
      if (!mounted) return;
      const next: Record<string, boolean | undefined> = {};
      for (const [path, visible] of pairs) next[path] = visible;
      setNavVisibleMap(next);
    })();
    return () => { mounted = false; };
  }, [navAttempt]);

  const visibleNavItems = NAV_ITEMS.filter(it => it.key === "/home" || navVisibleMap[it.key] === true);
  if (isAuthenticated && canAccessRoles(user?.role_code, STAFF_ROLES)) {
    visibleNavItems.push({ key: '/admin/dashboard', icon: PanelsTopLeft, label: '管理后台' });
  }

  const navFlagVisibility = NAV_VISIBILITY_ITEMS.reduce<Record<string, boolean | undefined>>(
    (acc, item) => {
      acc[item.flagKey] = navVisibleMap[item.path];
      return acc;
    },
    {},
  );

  const isNavItemActive = (key: string) => {
    if (location.pathname === key || location.pathname.startsWith(key + "/")) return true;
    if (key === "/personal-programs") {
      return PERSONAL_PROGRAMS.some(
        (program) =>
          location.pathname === program.route ||
          location.pathname.startsWith(`${program.route}/`),
      );
    }
    return false;
  };


  return (
    <div className={cn("basic-layout ws-embedded-controls", isHomePage && "home-page")}>
      {/* 顶部导航栏 — C1 玉露清岚居中悬浮胶囊导航岛 */}
      <header className="top-header">
        <div className="top-header-inner">
          <div className="header-left">
            {/* Logo */}
            <button
              type="button"
              className="logo appearance-none border-0 bg-transparent p-0 text-left"
              onClick={() => void navigate("/home")}
              aria-label="返回首页"
            >
              <div className="logo-icon">W</div>
              <span className="logo-text">WangSh</span>
            </button>
          </div>

          {/* 居中胶囊导航岛 */}
          <nav className="horizontal-menu" aria-label="主导航">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = isNavItemActive(item.key);
              return (
                <NavLink
                  key={item.key}
                  to={item.key}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "nav-item appearance-none border-0",
                    isActive && "nav-item-active"
                  )}
                >
                  <Icon className="nav-icon" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="header-right">
            <EntrySearch
              entries={visibleNavItems}
              roleCode={user?.role_code}
              onRetry={navFailed ? retryNavigation : undefined}
            />
            <button
              type="button"
              className={cn("header-ambience-btn", soundEnabled && "is-active")}
              onClick={toggleSound}
              aria-label={soundEnabled ? "关闭全站林间音效" : "开启全站林间音效"}
              title={soundEnabled ? "林间音效已开启（点击静音）" : "林间音效已静音（点击开启）"}
            >
              {soundEnabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
            </button>
            <UserMenu
              showName={true}
              onMenuClick={(key) => { if (key === "login") void navigate("/login"); }}
            />
          </div>
        </div>
      </header>

      {/* 内容区域 — 统一两种模式并与顶栏严格对齐 */}
      <main
        className={cn("main-content", isFullHeight && "main-content--full-height")}
      >
        {authExpiredBannerReason ? (
          <div className="mx-4 mt-4 flex flex-col gap-3 rounded-xl border border-[color:var(--ws-color-error)]/20 bg-[var(--ws-color-error-soft)] px-4 py-3 text-sm text-[color:var(--ws-color-error)] sm:flex-row sm:items-center sm:justify-between">
            <div className="font-medium">{authExpiredBannerReason}</div>
            {!isLoggedIn() ? (
              <Button
                size="sm"
                variant="outline"
                className="w-full border-[color:var(--ws-color-error)]/30 text-[color:var(--ws-color-error)] hover:bg-[color:var(--ws-color-error)]/5 sm:w-auto"
                onClick={() => navigate("/login")}
              >
                重新登录
              </Button>
            ) : null}
          </div>
        ) : null}
        <PageTransitionShell key={location.pathname} variant="slide-up">
          <Outlet context={{ navFlagVisibility } satisfies BasicLayoutOutletContext} />
        </PageTransitionShell>
      </main>
    </div>
  );
};

export default BasicLayout;
