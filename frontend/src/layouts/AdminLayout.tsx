import { showMessage } from "@/lib/toast";
import React, { useMemo, useState } from "react";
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
  ArrowUpRight,
  Bot,
  ChevronDown,
  ClipboardCheck,
  Code2,
  Database,
  FileText,
  Laptop,
  LayoutDashboard,
  LayoutGrid,
  ListOrdered,
  LogOut,
  Menu,
  Monitor,
  PanelLeftClose,
  Settings,
  User,
  Users,
  Zap,
} from "lucide-react";
import { OwlGuardIllustration } from "@/features/woodland/WoodlandIllustrations";
import useAuth from "@hooks/useAuth";
import useAppMeta from "@hooks/useAppMeta";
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
};

type AdminMenuSection = {
  label: string;
  items: AdminMenuItem[];
};

const adminMenuSections: AdminMenuSection[] = [
  {
    label: "AI 与平台",
    items: [
      { key: "/admin/ai-agents", icon: <Bot className="h-4 w-4" />, label: "AI智能体" },
      { key: "/admin/agent-data", icon: <Database className="h-4 w-4" />, label: "智能体数据" },
      { key: "/admin/users", icon: <Users className="h-4 w-4" />, label: "用户管理" },
    ],
  },
  {
    label: "学科与资源",
    items: [
      { key: "/admin/it-technology", icon: <Laptop className="h-4 w-4" />, label: "信息科技" },
      { key: "/admin/informatics", icon: <Code2 className="h-4 w-4" />, label: "信息学竞赛" },
      { key: "/admin/articles", icon: <FileText className="h-4 w-4" />, label: "文章管理" },
      { key: "/admin/personal-programs", icon: <LayoutGrid className="h-4 w-4" />, label: "个人程序" },
    ],
  },
  {
    label: "课堂教学",
    items: [
      { key: "/admin/classroom-plan", icon: <ListOrdered className="h-4 w-4" />, label: "课堂计划" },
      { key: "/admin/classroom-interaction", icon: <Zap className="h-4 w-4" />, label: "课堂互动" },
      { key: "/admin/group-discussion", icon: <Monitor className="h-4 w-4" />, label: "小组讨论" },
      { key: "/admin/assessment", icon: <ClipboardCheck className="h-4 w-4" />, label: "自适应测评" },
    ],
  },
  {
    label: "平台概览",
    items: [
      { key: "/admin/dashboard", icon: <LayoutDashboard className="h-4 w-4" />, label: "状态概览" },
      { key: "/admin/system", icon: <Settings className="h-4 w-4" />, label: "系统设置" },
    ],
  },
];

const AdminLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const { version } = useAppMeta();

  const listSearch = useSearchParams();
  const path = location.pathname;
  const selectedKey = path === "/admin" || path === "/admin/" ? "/admin/dashboard" : path;
  const matches = (key: string) => selectedKey === key || selectedKey.startsWith(`${key}/`);

  const menuWhitelist = useMemo(
    () => getAdminMenuWhitelist(auth.user?.role_code),
    [auth.user?.role_code],
  );

  const sections = useMemo(() => {
    if (!menuWhitelist) return adminMenuSections;
    return adminMenuSections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => menuWhitelist.has(item.key)),
      }))
      .filter((section) => section.items.length > 0);
  }, [menuWhitelist]);

  const currentItem = sections.flatMap((section) => section.items).find((item) => matches(item.key));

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
  const sidebarWidth = collapsed ? sidebarCollapsedWidth : sidebarExpandedWidth;

  const menuButton = (item: AdminMenuItem) => (
    <button key={item.key} type="button" className="admin-nav-item"
      onClick={() => {
        void navigate(getAdminMenuTarget(auth.user?.role_code, item.key, path === item.key ? location.search : ""));
      }}
      aria-current={matches(item.key) ? "page" : undefined} title={collapsed ? item.label : undefined}>
      {item.icon}<span className={collapsed ? "sr-only" : "truncate"}>{item.label}</span>
    </button>
  );

  return (
    <div className="admin-layout ws-embedded-controls">
      <aside role="navigation" aria-label="管理导航" id="admin-navigation"
        className="admin-sidebar fixed inset-y-0 left-0 z-[var(--ws-z-header)]"
        data-compact={collapsed}
        style={{ width: sidebarWidth, transform: "translateX(0)", boxShadow: "none" }}>
        <Link className="admin-sidebar__brand" to="/admin/dashboard" aria-label="返回管理后台首页">
          <span className="admin-sidebar__mark">W</span>
          {!collapsed && <span><strong>WangSh</strong><small>管理后台</small></span>}
        </Link>
        <div className="admin-sidebar__scroll">
          {sections.map(section => (
            <section key={section.label} className="admin-sidebar__group" aria-label={section.label}>
              {!collapsed && <h2>{section.label}</h2>}
              {section.items.map(menuButton)}
            </section>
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
            onClick={() => setCollapsed(value => !value)}>
            {collapsed ? <Menu className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}{!collapsed && "收起"}
          </Button>
        </div>
      </aside>
      <div className="admin-stage flex h-full min-h-0 min-w-0 flex-col" style={{ marginLeft: sidebarWidth }}>
        <div className="admin-canvas">
          <header className="admin-topbar">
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
              <PageTransitionShell key={location.pathname} variant="slide-up"><Outlet context={listSearch} /></PageTransitionShell>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-4">
                <OwlGuardIllustration className="h-20 w-20" />
                <h3 className="text-lg font-medium text-text-base">需要教职工权限</h3>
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
