import React from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Loader2, ShieldX } from "lucide-react";
import useAuth from "@hooks/useAuth";
import { Button } from "@/components/ui/button";
import { REGISTERED_USER_ROLES, canAccessRoles } from "./roleAccess";

const AuthenticatedGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (auth.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
      </div>
    );
  }

  const here = `${location.pathname}${location.search}${location.hash}`;
  if (!auth.isLoggedIn()) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(here)}`} replace />;
  }

  if (!canAccessRoles(auth.user?.role_code, REGISTERED_USER_ROLES)) {
    const guestMessage = location.pathname.startsWith("/ai-agents")
      ? "访客模式不能使用智能体对话"
      : "访客模式无法访问此页面，请登录正式账号";
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--ws-color-bg)] px-6">
        <div className="text-center">
          <ShieldX className="mx-auto mb-4 h-16 w-16 text-error" />
          <div className="mb-2 text-lg font-medium text-text-base">请登录正式账号</div>
          <div className="mb-6 text-base text-text-secondary">{guestMessage}</div>
          <div className="flex items-center justify-center gap-3">
            <Button variant="outline" onClick={() => void navigate("/home", { replace: true })}>
              返回首页
            </Button>
            <Button
              onClick={async () => {
                await auth.logout();
                void navigate(`/login?redirect=${encodeURIComponent(here)}`, { replace: true });
              }}
            >
              退出并登录
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default AuthenticatedGuard;
