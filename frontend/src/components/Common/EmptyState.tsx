import React from "react";
import { Button } from "@/components/ui/button";
import {
  HedgehogAlertIllustration,
  OwlGuardIllustration,
  SproutSeedlingIllustration,
  SquirrelHollowIllustration,
} from "@/features/woodland/WoodlandIllustrations";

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
  { illustration: React.ReactNode; title: string; description: string }
> = {
  "no-data": {
    illustration: <SproutSeedlingIllustration className="h-16 w-16" />,
    title: "暂无数据",
    description: "当前没有可显示的内容",
  },
  "no-results": {
    illustration: <SquirrelHollowIllustration className="h-16 w-16" />,
    title: "未找到结果",
    description: "尝试调整筛选条件或搜索关键词",
  },
  error: {
    illustration: <HedgehogAlertIllustration className="h-16 w-16" />,
    title: "加载失败",
    description: "请稍后重试或联系管理员",
  },
  "permission-denied": {
    illustration: <OwlGuardIllustration className="h-16 w-16" />,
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
      {icon ? (
        <div className="mb-4 grid h-14 w-14 place-items-center rounded-[var(--ws-radius-lg)] bg-[var(--ws-color-dawn)] ring-1 ring-[var(--ws-color-border-secondary)]">
          {icon}
        </div>
      ) : (
        <div className="mb-4 grid place-items-center">{d.illustration}</div>
      )}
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
