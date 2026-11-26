import React from "react";
import { Inbox, Search, ShieldAlert, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

type Variant = "no-data" | "no-results" | "error" | "permission-denied";

interface EmptyStateProps {
  variant?: Variant;
  icon?: React.ReactNode;
  title?: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

const defaults: Record<
  Variant,
  { icon: React.ReactNode; badgeClassName: string; title: string; description: string }
> = {
  "no-data": {
    icon: <Inbox className="h-6 w-6 text-[var(--ws-color-indigo)]" />,
    badgeClassName:
      "bg-[var(--ws-color-indigo-soft)] ring-1 ring-[color-mix(in_srgb,var(--ws-color-indigo)_15%,transparent)]",
    title: "暂无数据",
    description: "当前没有可显示的内容",
  },
  "no-results": {
    icon: <Search className="h-6 w-6 text-[var(--ws-color-info)]" />,
    badgeClassName:
      "bg-[var(--ws-color-info-soft)] ring-1 ring-[color-mix(in_srgb,var(--ws-color-info)_15%,transparent)]",
    title: "未找到结果",
    description: "尝试调整筛选条件或搜索关键词",
  },
  error: {
    icon: <TriangleAlert className="h-6 w-6 text-warning" />,
    badgeClassName: "bg-warning-soft ring-1 ring-[color-mix(in_srgb,var(--ws-color-warning)_20%,transparent)]",
    title: "加载失败",
    description: "请稍后重试或联系管理员",
  },
  "permission-denied": {
    icon: <ShieldAlert className="h-6 w-6 text-error" />,
    badgeClassName: "bg-error-soft ring-1 ring-[color-mix(in_srgb,var(--ws-color-error)_20%,transparent)]",
    title: "权限不足",
    description: "请联系管理员获取访问权限",
  },
};

const EmptyState: React.FC<EmptyStateProps> = ({
  variant = "no-data",
  icon,
  title,
  description,
  action,
  actionLabel,
  onAction,
  className = "",
}) => {
  const d = defaults[variant];
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      aria-live={variant === "error" ? "assertive" : "polite"}
      className={`flex flex-col items-center justify-center py-14 px-6 text-center ${className}`}
    >
      <div
        className={`mb-4 grid h-14 w-14 place-items-center rounded-[var(--ws-radius-lg)] ${d.badgeClassName}`}
      >
        {icon ?? d.icon}
      </div>
      <div className="text-base font-semibold text-text-base mb-1.5">{title ?? d.title}</div>
      <div className="max-w-sm text-xs leading-relaxed text-text-tertiary mb-5">
        {description ?? d.description}
      </div>
      {actionLabel && onAction && (
        <div className="mb-3">
          <Button variant="outline" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
      {action && <div>{action}</div>}
    </div>
  );
};

export default EmptyState;
