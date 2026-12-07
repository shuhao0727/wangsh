import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import AnimatedLoginCharacters from "@/components/Auth/AnimatedLoginCharacters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lock, User, Loader2, Eye, EyeOff, Zap } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import useAuth from "@hooks/useAuth";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { resolveLoginDestination } from "@/utils/loginDestination";

const LoginPage: React.FC = () => {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const redirect = useMemo(() => {
    const sp = new URLSearchParams(location.search);
    return resolveLoginDestination(sp.get("redirect"));
  }, [location.search]);

  const requireAdmin = useMemo(() => redirect.startsWith("/admin"), [redirect]);
  const loginSchema = useMemo(
    () =>
      z.object({
        username: z
          .string()
          .trim()
          .min(1, requireAdmin ? "请输入管理员账号" : "请输入用户名"),
        password: z.string().min(1, "请输入密码"),
      }),
    [requireAdmin],
  );

  type LoginFormValues = z.infer<typeof loginSchema>;
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });

  const password = watch("password");
  const finishNavigation = useCallback(() => {
    // This game is served as a separate document, not a platform SPA route.
    if (redirect === "/games/ai-partner/index.html") window.location.replace(redirect);
    else void navigate(redirect, { replace: true });
  }, [navigate, redirect]);

  useEffect(() => {
    if (auth.isLoading) return;
    if (!auth.isLoggedIn()) return;
    if (requireAdmin && !auth.isStaff()) {
      showMessage.warning("当前账号没有管理后台权限");
      void auth.logout();
      return;
    }
    finishNavigation();
  }, [auth, finishNavigation, requireAdmin]);

  const handleLoginResult = async (res: Awaited<ReturnType<typeof auth.login>>) => {
    if (!res.success) {
      showMessage.error(res.error || "登录失败");
      return;
    }
    const role = res.user?.role_code || "";
    const isStaffUser = role === "teacher" || role === "admin" || role === "super_admin";
    if (requireAdmin && !isStaffUser) {
      showMessage.warning("当前账号没有管理后台权限");
      await auth.logout();
      return;
    }
    localStorage.removeItem("ws_guest_mode");
    showMessage.success("登录成功");
    finishNavigation();
  };

  const onFinish = async (values: LoginFormValues) => {
    const res = await auth.login(values.username, values.password);
    await handleLoginResult(res);
  };

  const onDevQuickLogin = async () => {
    const res = await auth.devQuickLogin();
    await handleLoginResult(res);
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:h-screen lg:max-h-screen lg:overflow-hidden lg:grid-cols-2">
      {/* ── Left: Full-bleed Living Woodland Visual Panel (玉露晨光) ── */}
      <div className="login-woodland-panel hidden lg:flex flex-col justify-between p-8 overflow-hidden">
        <div className="login-woodland-grain" aria-hidden="true" />

        {/* Logo floating frosted badge */}
        <div className="relative z-20 pointer-events-none">
          <div className="login-woodland-brand-pill">
            <div
              className="grid h-9 w-9 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] text-sm font-bold text-primary-foreground shadow-sm"
              style={{ background: "var(--ws-brand-mark-bg)" }}
            >
              W
            </div>
            <div className="flex flex-col">
              <span className="text-base font-medium leading-tight text-text-base">WangSh 平台</span>
              <span className="text-xs font-normal text-text-tertiary">高中信息技术教学与智能探索</span>
            </div>
          </div>
        </div>

        {/* Full-bleed 60fps living woodland canvas + bottom caption */}
        <AnimatedLoginCharacters
          isFocused={isFocused}
          isPasswordFocused={isPasswordFocused}
          showPassword={showPassword}
          passwordLength={password.length}
        />
      </div>

      {/* ── Right: Login Form ── */}
      <div className="flex items-center justify-center px-6 py-10 sm:p-8 bg-bg">
        <div className="w-full max-w-sm">
          {/* Mobile compact brand */}
          <div className="mb-6 flex items-center justify-center gap-2.5 lg:hidden">
            <div
              className="grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] text-sm font-bold text-primary-foreground shadow-sm"
              style={{ background: "var(--ws-brand-mark-bg)" }}
            >
              W
            </div>
            <span className="text-base font-medium leading-tight text-text-base">WangSh 平台</span>
          </div>

          {/* Header */}
          <div className="text-center mb-8">
            <h1 className="text-xl font-medium tracking-tight text-text-base">
              {requireAdmin ? "管理员登录" : "登录"}
            </h1>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit(onFinish)} className="space-y-4" autoComplete="off">
            <div className="space-y-2">
              <Label htmlFor="username" className="text-sm font-medium">
                {requireAdmin ? "管理员账号" : "用户名"}
              </Label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
                <Input
                  id="username"
                  className="h-11 pl-9"
                  placeholder={requireAdmin ? "请输入管理员账号" : "请输入用户名"}
                  autoComplete="username"
                  {...register("username", {
                    onBlur: () => setIsFocused(false),
                  })}
                  onFocus={() => setIsFocused(true)}
                />
              </div>
              {errors.username?.message ? (
                <p className="text-xs text-destructive" aria-live="polite">{errors.username.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium">密码</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  className="h-11 pl-9 pr-10"
                  placeholder="请输入密码"
                  autoComplete="current-password"
                  {...register("password", {
                    onBlur: () => setIsPasswordFocused(false),
                  })}
                  onFocus={() => setIsPasswordFocused(true)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "隐藏密码" : "显示密码"}
                  aria-controls="password"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-sm text-text-tertiary transition-colors hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password?.message ? (
                <p className="text-xs text-destructive" aria-live="polite">{errors.password.message}</p>
              ) : null}
            </div>

            <Button
              type="submit"
              className="h-11 w-full text-sm font-medium"
              disabled={auth.isLoading}
            >
              {auth.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              {requireAdmin ? "管理员登录" : "登录"}
            </Button>
          </form>

          {/* Dev quick login (stripped from production builds) */}
          {import.meta.env.DEV && (
            <div className="mt-5 pt-5 border-t border-[var(--ws-color-border-secondary)] space-y-2">
              <Button
                type="button"
                variant="outline"
                className="h-10 w-full text-sm font-medium"
                disabled={auth.isLoading}
                onClick={() => void onDevQuickLogin()}
              >
                {auth.isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Zap className="h-4 w-4 text-[var(--ws-color-primary)]" />
                )}
                开发模式一键登录（管理员）
              </Button>
              <p className="text-center text-xs text-text-tertiary">
                仅本地开发模式显示，走完整登录鉴权流程
              </p>
            </div>
          )}

          {/* Guest mode */}
          {!requireAdmin && (
            <div className="text-center text-sm text-text-secondary mt-6">
              <button
                type="button"
                onClick={() => { localStorage.setItem("ws_guest_mode", "1"); void navigate("/home"); }}
                className="text-text-tertiary hover:text-text-secondary transition-colors underline underline-offset-4"
              >
                访客模式进入
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
