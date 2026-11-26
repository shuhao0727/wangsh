import React from "react";
import { User, Bot, Home, LogOut, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import useAuth from "@hooks/useAuth";
import { logger } from "@services/logger";

interface UserMenuProps {
  /** 显示模式：avatar（头像）或 button（按钮） */
  mode?: "avatar" | "button";
  /** 是否显示用户名称 */
  showName?: boolean;
  /** 点击菜单项的回调 */
  onMenuClick?: (key: string) => void;
  /** 自定义样式 */
  style?: React.CSSProperties;
}

/**
 * 模块化用户菜单组件
 * 根据用户角色显示不同的菜单项
 */
const UserMenu: React.FC<UserMenuProps> = ({
  mode = "avatar",
  showName = true,
  onMenuClick,
  style = {},
}) => {
  const navigate = useNavigate();
  const auth = useAuth();

  // 处理菜单点击
  const handleMenuClick = (key: string) => {
    if (onMenuClick) {
      onMenuClick(key);
    }
  };

  // 获取用户显示名称
  const getDisplayName = () => {
    if (!auth.user) return "用户";

    if (auth.user.role_code === "student") {
      return auth.user.full_name || auth.user.student_id || "学生";
    } else {
      return auth.user.username || auth.user.full_name || "管理员";
    }
  };

  // 获取用户角色显示文本
  const getRoleText = () => {
    const role = auth.getUserRole();
    switch (role) {
      case "super_admin":
        return "超级管理员";
      case "admin":
        return "管理员";
      case "teacher":
        return "教师";
      case "student":
        return "学生";
      default:
        return "访客";
    }
  };

  // 获取用户头像语义色（与后台角色色板保持一致，避免高饱和红圈破坏整体观感）
  const getAvatarColor = () => {
    const role = auth.getUserRole();
    switch (role) {
      case "super_admin":
        return "bg-warning-soft text-warning ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-warning)_25%,transparent)]";
      case "admin":
        return "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-indigo)_22%,transparent)]";
      case "teacher":
        return "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-info)_22%,transparent)]";
      case "student":
        return "bg-primary-soft text-primary ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-primary)_20%,transparent)]";
      default:
        return "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-violet)_22%,transparent)]";
    }
  };

  // 获取用户名首字母
  const getInitials = () => {
    const name = getDisplayName();
    return name.charAt(0).toUpperCase();
  };

  // 如果用户未登录，显示登录按钮
  if (!auth.isLoggedIn()) {
    const isGuest = typeof window !== "undefined" && localStorage.getItem("ws_guest_mode") === "1";
    const guestLabel = "访客模式";
    const loginLabel = "登录";
    if (mode === "button") {
      return (
        <Button
          onClick={() => {
            if (onMenuClick) {
              onMenuClick("login");
            }
          }}
          style={style}
        >
          <User className="mr-2 h-4 w-4" />
          {isGuest ? guestLabel : loginLabel}
        </Button>
      );
    }

    // avatar模式下，添加点击事件来触发登录弹窗
    return (
      <div
        className="flex items-center cursor-pointer"
        onClick={(e) => {
          logger.debug("UserMenu - 点击未登录区域");
          e.stopPropagation();
          if (onMenuClick) {
            logger.debug("UserMenu - 调用 onMenuClick('login')");
            onMenuClick("login");
          } else {
            logger.warn("UserMenu - onMenuClick 回调未定义");
          }
        }}
        title={isGuest ? "访客模式" : "点击登录"}
      >
        <Avatar className={`${showName ? "mr-2" : ""} h-8 w-8`}>
          <AvatarFallback className="bg-muted">
            <User className="h-4 w-4 text-muted-foreground" />
          </AvatarFallback>
        </Avatar>
        {showName && <span className="text-[length:var(--ws-text-nav)] text-muted-foreground">{isGuest ? guestLabel : "未登录"}</span>}
      </div>
    );
  }

  // 用户已登录，显示用户菜单
  const displayName = getDisplayName();
  const roleText = getRoleText();
  const userInfo = (
    <div className="flex min-w-0 items-center">
      <Avatar className={`shrink-0 ${showName ? "mr-2" : ""} ${mode === "button" ? "h-6 w-6" : "h-8 w-8"}`}>
        <AvatarFallback className={`${getAvatarColor()} text-xs font-semibold`}>
          {getInitials()}
        </AvatarFallback>
      </Avatar>
      {showName && (
        <div className="flex min-w-0 max-w-[7rem] flex-col leading-tight">
          <span className="truncate text-[length:var(--ws-text-nav)] font-medium" title={displayName}>
            {displayName}
          </span>
          <span className="truncate text-[length:var(--ws-text-xs)] text-muted-foreground">
            {roleText}
          </span>
        </div>
      )}
    </div>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {mode === "button" ? (
          <Button variant="ghost" className="px-2 py-1 h-auto rounded-full" style={style}>
            {userInfo}
          </Button>
        ) : (
          <div className="user-info cursor-pointer" style={style}>{userInfo}</div>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {!auth.isStaff() && auth.isLoggedIn() ? (
          <DropdownMenuItem
            onClick={() => {
              handleMenuClick("/ai-agents");
              void navigate("/ai-agents");
            }}
          >
            <Bot className="mr-2 h-4 w-4" />
            我的AI助手
          </DropdownMenuItem>
        ) : null}

        {auth.isLoggedIn() && (
          <DropdownMenuItem
            onClick={() => {
              handleMenuClick("/privacy");
              void navigate("/privacy");
            }}
          >
            <ShieldCheck className="mr-2 h-4 w-4" />
            隐私与同意
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={() => {
            handleMenuClick("/home");
            void navigate("/home");
          }}
        >
          <Home className="mr-2 h-4 w-4" />
          返回首页
        </DropdownMenuItem>

        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onClick={() => {
            handleMenuClick("logout");
            localStorage.removeItem("ws_guest_mode");
            // Navigate with the local logout, never with its delayed response:
            // that response may belong to an identity replaced by a new login.
            void auth.logout();
            void navigate("/login", { replace: true });
          }}
        >
          <LogOut className="mr-2 h-4 w-4" />
          退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default UserMenu;
