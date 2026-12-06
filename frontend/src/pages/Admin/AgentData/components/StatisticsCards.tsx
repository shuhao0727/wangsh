/** 使用概览 — C1 一体化内联统计条（核心数量左侧聚焦 + 耗时与时段指标右侧克制呈现）。 */
import React from "react";
import { BarChart3, Clock3 } from "lucide-react";
import type { StatisticsData } from "@services/znt/types";
import { cn } from "@/lib/utils";

interface StatisticsCardsProps {
  data: StatisticsData;
  loading?: boolean;
  className?: string;
}

type StatField = keyof Pick<
  StatisticsData,
  | "total_usage"
  | "active_students"
  | "active_agents"
  | "avg_response_time"
  | "today_usage"
  | "week_usage"
  | "month_usage"
>;

const primaryItems: readonly {
  label: string;
  field: StatField;
  dotClassName: string;
}[] = [
  { label: "活跃学生", field: "active_students", dotClassName: "bg-success" },
  {
    label: "活跃智能体",
    field: "active_agents",
    dotClassName: "bg-[var(--ws-color-indigo)]",
  },
];

const periodItems: readonly {
  label: string;
  field: StatField;
  dotClassName: string;
}[] = [
  {
    label: "今日使用",
    field: "today_usage",
    dotClassName: "bg-[var(--ws-color-info)]",
  },
  {
    label: "近7天",
    field: "week_usage",
    dotClassName: "bg-[var(--ws-color-violet)]",
  },
  {
    label: "近30天",
    field: "month_usage",
    dotClassName: "bg-[var(--ws-color-text-tertiary)] opacity-70",
  },
];

const formatValue = (field: StatField, value: number) => {
  if (field === "avg_response_time") {
    if (!Number.isFinite(value) || value <= 0) return "—";
    return value < 1000
      ? `${Math.round(value)}ms`
      : `${(value / 1000).toFixed(1)}s`;
  }
  return Number.isFinite(value) ? value.toLocaleString("zh-CN") : "0";
};

const StatisticsCards: React.FC<StatisticsCardsProps> = ({
  data,
  loading = false,
  className,
}) => (
  <dl
    className={cn(
      "ws-c1-stat-inline m-0 flex-none justify-between gap-x-6 gap-y-2 text-sm transition-opacity duration-150",
      loading && "opacity-60",
      className,
    )}
    aria-label="使用概览"
  >
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
      <div className="ws-c1-stat-chip items-center!">
        <span
          className="grid h-6 w-6 shrink-0 place-content-center rounded-sm bg-primary-soft text-primary"
          aria-hidden="true"
        >
          <BarChart3 className="h-3.5 w-3.5" />
        </span>
        <dt className="text-sm text-text-secondary">总使用量</dt>
        <dd className="m-0">
          <strong className="text-primary!">
            {formatValue("total_usage", data.total_usage ?? 0)}
          </strong>
        </dd>
      </div>

      <span
        className="hidden h-3.5 w-px bg-[var(--ws-color-border)] sm:inline-block"
        aria-hidden="true"
      />

      {primaryItems.map((item) => (
        <div key={item.field} className="ws-c1-stat-chip items-center!">
          <span
            className={cn("h-1.5 w-1.5 shrink-0 rounded-full", item.dotClassName)}
            aria-hidden="true"
          />
          <dt className="text-sm text-text-secondary">{item.label}</dt>
          <dd className="m-0">
            <strong>{formatValue(item.field, data[item.field] ?? 0)}</strong>
          </dd>
        </div>
      ))}
    </div>

    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      <div className="ws-c1-stat-chip items-center!">
        <Clock3
          className="h-3.5 w-3.5 shrink-0 text-warning"
          aria-hidden="true"
        />
        <dt className="text-xs text-text-tertiary">平均响应</dt>
        <dd className="m-0">
          <strong className="text-sm! font-semibold! text-text-secondary!">
            {formatValue("avg_response_time", data.avg_response_time ?? 0)}
          </strong>
        </dd>
      </div>

      <span
        className="hidden h-3 w-px bg-[var(--ws-color-border-secondary)] sm:inline-block"
        aria-hidden="true"
      />

      {periodItems.map((item) => (
        <div key={item.field} className="ws-c1-stat-chip items-center!">
          <span
            className={cn("h-1.5 w-1.5 shrink-0 rounded-full", item.dotClassName)}
            aria-hidden="true"
          />
          <dt className="text-xs text-text-tertiary">{item.label}</dt>
          <dd className="m-0">
            <strong className="text-sm! font-semibold! text-text-secondary!">
              {formatValue(item.field, data[item.field] ?? 0)}
            </strong>
          </dd>
        </div>
      ))}
    </div>
  </dl>
);

export default StatisticsCards;
