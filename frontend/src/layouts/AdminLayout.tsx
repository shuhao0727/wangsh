import { showMessage } from "@/lib/toast";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AppWindow,
  ArrowUpRight,
  Bot,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Code2,
  Database,
  FileText,
  Laptop,
  LayoutDashboard,
  ListOrdered,
  Lock,
  LogOut,
  Menu,
  Monitor,
  PanelLeftClose,
  Settings,
  User,
  Users,
  Zap,
} from "lucide-react";
import useAuth from "@hooks/useAuth";
import useAppMeta from "@hooks/useAppMeta";
import { useBreakpoint } from "@hooks/useBreakpoint";
import { PageTransitionShell } from "@/components/Common/PageTransitionShell";
import {
  canAccessAdminProfile,
  getAdminMenuTarget,
  getAdminMenuWhitelist,
} from "@/components/Auth/roleAccess";

import "./AdminLayout.css";

type AdminMenuItem = {
  key: string;
  icon: React.ReactNode;
  label: string;
  children?: AdminMenuItem[];
};

const adminMenuItems: AdminMenuItem[] = [
  {
    key: "/admin/dashboard",
    icon: <LayoutDashboard className="h-4 w-4" />,
    label: "状态概览",
  },
  {
    key: "/admin/agents",
    icon: <Bot className="h-4 w-4" />,
    label: "智能体",
    children: [
      { key: "/admin/ai-agents", icon: <Bot className="h-4 w-4" />, label: "AI智能体" },
      { key: "/admin/users", icon: <Users className="h-4 w-4" />, label: "用户管理" },
      { key: "/admin/agent-data", icon: <Database className="h-4 w-4" />, label: "智能体数据" },
      { key: "/admin/group-discussion", icon: <Monitor className="h-4 w-4" />, label: "小组讨论" },
      { key: "/admin/assessment", icon: <ClipboardCheck className="h-4 w-4" />, label: "自适应测评" },
      { key: "/admin/classroom-interaction", icon: <Zap className="h-4 w-4" />, label: "课堂互动" },
      { key: "/admin/classroom-plan", icon: <ListOrdered className="h-4 w-4" />, label: "课堂计划" },
    ],
  },
  { key: "/admin/informatics", icon: <Code2 className="h-4 w-4" />, label: "信息学竞赛" },
  { key: "/admin/it-technology", icon: <Laptop className="h-4 w-4" />, label: "信息技术" },
  { key: "/admin/personal-programs", icon: <AppWindow className="h-4 w-4" />, label: "个人程序" },
  { key: "/admin/articles", icon: <FileText className="h-4 w-4" />, label: "文章管理" },
  { key: "/admin/system", icon: <Settings className="h-4 w-4" />, label: "系统设置" },
];

const AdminLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useAuth();
  const screens = useBreakpoint();
  const isMobile = !screens.md;

  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const collapsed = isMobile ? !drawerOpen : desktopCollapsed;
  const { version } = useAppMeta();

  const listSearch = useSearchParams();
  const navTrigger = useRef<HTMLButtonElement>(null);
  const brand = useRef<HTMLAnchorElement>(null);
  const restoreTriggerFocus = useRef(false);
  const path = location.pathname;
  const selectedKey = path === "/admin" || path === "/admin/" ? "/admin/dashboard" : path;
  const matches = (key: string) => selectedKey === key || selectedKey.startsWith(`${key}/`);
  const inAgentGroup = adminMenuItems.some(item => item.children?.some(child => matches(child.key)));
  const [agentsOpen, setAgentsOpen] = useState(true);

  useEffect(() => {
    if (inAgentGroup) setAgentsOpen(true);
  }, [inAgentGroup]);

  useEffect(() => {
    if (!isMobile) setDrawerOpen(false);
    else if (drawerOpen) brand.current?.focus();
    else if (restoreTriggerFocus.current) {
      navTrigger.current?.focus();
      restoreTriggerFocus.current = false;
    }
  }, [isMobile, drawerOpen]);

  function closeDrawer() {
    restoreTriggerFocus.current = true;
    setDrawerOpen(false);
  }

  const menuWhitelist = useMemo(
    () => getAdminMenuWhitelist(auth.user?.role_code),
    [auth.user?.role_code],
  );

  const visibleMenuItems = useMemo(() => {
    if (!menuWhitelist) return adminMenuItems;
    return adminMenuItems
      .map((item) => {
        if (item.children) {
          const filtered = item.children.filter((c) => menuWhitelist.has(c.key));
          if (filtered.length === 0) return null;
          return { ...item, children: filtered };
        }
        return menuWhitelist.has(item.key) ? item : null;
      })
      .filter((item): item is AdminMenuItem => item !== null);
  }, [menuWhitelist]);

  const sections = [
    { label: "平台概况", items: visibleMenuItems.filter(item => item.key === "/admin/dashboard") },
    { label: "教学与应用", items: visibleMenuItems.filter(item => !["/admin/dashboard", "/admin/articles", "/admin/system"].includes(item.key)) },
    { label: "内容与配置", items: visibleMenuItems.filter(item => ["/admin/articles", "/admin/system"].includes(item.key)) },
  ];
  const currentItem = visibleMenuItems.flatMap(item => item.children ?? [item]).find(item => matches(item.key));

  const ROLE_LABELS: Record<string, string> = { super_admin: "超级管理员", admin: "管理员", teacher: "教师", student: "学生用户" };
  const roleLabel = ROLE_LABELS[auth.user?.role_code || ""] || "访客";
  const showAdminProfile = canAccessAdminProfile(auth.user?.role_code);

  const renderUserDropdownItems = () => (
    <>
      {showAdminProfile ? (
        <>
          <DropdownMenuItem onClick={() => void navigate("/admin/users")}>
            <User className="mr-2 h-4 w-4" />
            管理员资料
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      ) : null}
      <DropdownMenuItem
        className="text-destructive focus:text-destructive"
        onClick={async () => {
          await auth.logout();
          showMessage.success("已退出登录");
          window.location.href = "/login";
        }}
      >
        <LogOut className="mr-2 h-4 w-4" />
        退出登录
      </DropdownMenuItem>
    </>
  );

  const sidebarExpandedWidth = "var(--ws-sidebar-width)";
  const sidebarCollapsedWidth = "var(--ws-sidebar-collapsed-width)";
  const sidebarWidth = isMobile ? sidebarExpandedWidth : collapsed ? sidebarCollapsedWidth : sidebarExpandedWidth;
  const contentMarginLeft = isMobile ? 0 : collapsed ? sidebarCollapsedWidth : sidebarExpandedWidth;

  const menuButton = (item: AdminMenuItem) => (
    <button key={item.key} type="button" className="admin-nav-item"
      onClick={() => {
        void navigate(getAdminMenuTarget(auth.user?.role_code, item.key, path === item.key ? location.search : ""));
        if (isMobile) closeDrawer();
      }}
      aria-current={matches(item.key) ? "page" : undefined} title={collapsed ? item.label : undefined}>
      {item.icon}<span className={collapsed ? "sr-only" : "truncate"}>{item.label}</span>
    </button>
  );

  return (
    <div className="admin-layout ws-embedded-controls">
      {isMobile && drawerOpen && <div className="fixed inset-0 z-[var(--ws-z-overlay)] bg-[var(--ws-color-overlay)]" onClick={closeDrawer} />}
      <aside role="navigation" aria-label="管理导航" id="admin-navigation"
        inert={isMobile && !drawerOpen}
        onKeyDown={event => { if (isMobile && event.key === "Escape") closeDrawer(); }}
        className={cn("admin-sidebar fixed inset-y-0 left-0", isMobile ? "z-[var(--ws-z-floating-panel)]" : "z-[var(--ws-z-header)]")}
        data-compact={!isMobile && collapsed}
        style={{ width: sidebarWidth, transform: isMobile && collapsed ? "translateX(-100%)" : "translateX(0)", boxShadow: isMobile ? "var(--ws-shadow-xl)" : "none" }}>
        <Link ref={brand} className="admin-sidebar__brand" to="/admin/dashboard" aria-label="返回管理后台首页" onClick={() => { if (isMobile) closeDrawer(); }}>
          <span className="admin-sidebar__mark">W</span>
          {!collapsed && <span><strong>WangSh</strong><small>管理后台</small></span>}
        </Link>
        <div className="admin-sidebar__scroll">
          {sections.filter(section => section.items.length).map(section => (
            <div key={section.label} className="admin-sidebar__group">
              {!collapsed && <h2>{section.label}</h2>}
              {section.items.map(item => !item.children ? menuButton(item) : (
                <React.Fragment key={item.key}>
                  <button type="button" className="admin-nav-item" data-active={inAgentGroup}
                    aria-label={item.label} title={collapsed ? item.label : undefined}
                    aria-expanded={!collapsed && agentsOpen} aria-controls="agents-submenu"
                    onClick={() => {
                      if (collapsed) { setDesktopCollapsed(false); setAgentsOpen(true); }
                      else setAgentsOpen(open => !open);
                    }}>
                    {item.icon}{!collapsed && <><span className="flex-1">{item.label}</span>{agentsOpen ? <ChevronDown /> : <ChevronRight />}</>}
                  </button>
                  <div id="agents-submenu" role="group" aria-label="智能体子菜单" hidden={collapsed || !agentsOpen}>
                    {item.children.map(menuButton)}
                  </div>
                </React.Fragment>
              ))}
            </div>
          ))}
        </div>
        <div className="admin-sidebar__footer">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="admin-sidebar__account" aria-label={`账号菜单，${auth.user?.full_name || auth.user?.username || roleLabel}`}>
                <Avatar className="h-8 w-8 shrink-0"><AvatarFallback className="bg-primary-soft text-primary"><User className="h-4 w-4" /></AvatarFallback></Avatar>
                {!collapsed && <><span className="min-w-0 flex-1"><strong className="block truncate">{auth.user?.full_name || auth.user?.username || roleLabel}</strong><small>{roleLabel}</small></span><ChevronDown className="h-4 w-4" /></>}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" sideOffset={8}>{renderUserDropdownItems()}</DropdownMenuContent>
          </DropdownMenu>
          <Button variant="ghost" className="w-full text-xs text-text-secondary" aria-label={collapsed ? "展开侧栏" : "折叠侧栏"}
            onClick={() => isMobile ? closeDrawer() : setDesktopCollapsed(value => !value)}>
            {collapsed ? <Menu className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}{!collapsed && "收起"}
          </Button>
        </div>
      </aside>
      <div className="admin-stage flex h-full min-h-0 min-w-0 flex-col" style={{ marginLeft: contentMarginLeft }} inert={isMobile && drawerOpen}>
        <div className="admin-canvas">
          <header className="admin-topbar">
            {isMobile && <Button ref={navTrigger} variant="ghost" size="icon" onClick={() => setDrawerOpen(true)} aria-label="展开侧栏" aria-controls="admin-navigation" aria-expanded={drawerOpen}><Menu className="h-4 w-4" /></Button>}
            <div className="admin-topbar__title">
              <span className="admin-topbar__eyebrow">管理控制台</span>
              <h1>{currentItem?.label || "管理后台"}</h1>
            </div>
            <div className="admin-topbar__meta">
              {version && version !== "–" && <small className="admin-topbar__version" aria-label={`前端版本 ${version}`}>v{version}</small>}
              <Link className="admin-topbar__home" to="/home">返回前台 <ArrowUpRight aria-hidden="true" /></Link>
            </div>
          </header>
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {auth.isLoggedIn() && auth.isStaff() ? (
              <PageTransitionShell variant="fade"><Outlet key={location.pathname} context={listSearch} /></PageTransitionShell>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-4">
                <Lock className="h-12 w-12 text-text-tertiary" />
                <h3 className="text-xl font-semibold">需要教职工权限</h3>
                <Button onClick={() => navigate("/login")}>管理员登录</Button>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};

export default AdminLayout;
