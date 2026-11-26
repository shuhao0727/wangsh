import React from "react";
import { AlertTriangle, Bot, Cloud, Cpu, Zap } from "lucide-react";
import type { AgentStatisticsData } from "@services/znt/types";
import { cn } from "@/lib/utils";

interface StatisticsCardsProps {
  data: AgentStatisticsData;
  loading?: boolean;
  className?: string;
}

const StatisticsCards: React.FC<StatisticsCardsProps> = ({
  data,
  loading = false,
  className,
}) => {
  const { total, generalCount, difyCount, activeCount } = data;
  const totalValue = total ?? data.total_agents ?? 0;
  const activeValue = activeCount ?? data.active_agents ?? 0;
  const inactiveValue = Math.max(0, totalValue - activeValue);
  const otherTypeCount = Math.max(0, totalValue - (generalCount ?? 0) - (difyCount ?? 0));
  const apiErrors = data.api_errors ?? 0;

  return (
    <dl
      className={cn(
        "ws-c1-stat-inline m-0 justify-between text-sm transition-opacity duration-150",
        loading && "opacity-60",
        className,
      )}
      aria-label="智能体统计概览"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="ws-c1-stat-chip !items-center">
          <span
            className="grid h-6 w-6 place-content-center rounded-sm bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]"
            aria-hidden="true"
          >
            <Bot className="h-3.5 w-3.5" />
          </span>
          <dt className="text-sm text-text-secondary">智能体总数</dt>
          <dd className="m-0">
            <strong className="!text-[var(--ws-color-indigo)]">{totalValue.toLocaleString("zh-CN")}</strong>
          </dd>
        </div>

        <span
          className="hidden h-3.5 w-px bg-[var(--ws-color-border)] sm:inline-block"
          aria-hidden="true"
        />

        <div className="ws-c1-stat-chip !items-center">
          <span
            className="h-2 w-2 rounded-full bg-success"
            aria-hidden="true"
          />
          <dt className="text-sm text-text-secondary">启用中</dt>
          <dd className="m-0">
            <strong>{activeValue.toLocaleString("zh-CN")}</strong>
          </dd>
        </div>

        {inactiveValue > 0 ? (
          <div className="ws-c1-stat-chip !items-center">
            <span
              className="h-2 w-2 rounded-full bg-text-tertiary opacity-60"
              aria-hidden="true"
            />
            <dt className="text-sm text-text-tertiary">已停用</dt>
            <dd className="m-0">
              <strong className="!text-text-secondary">{inactiveValue.toLocaleString("zh-CN")}</strong>
            </dd>
          </div>
        ) : null}

        {apiErrors > 0 ? (
          <div className="ws-c1-stat-chip !items-center">
            <AlertTriangle
              className="h-3.5 w-3.5 text-warning"
              aria-hidden="true"
            />
            <dt className="text-sm text-warning">接口异常</dt>
            <dd className="m-0">
              <strong className="!text-warning">{apiErrors.toLocaleString("zh-CN")}</strong>
            </dd>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="ws-c1-stat-chip !items-center">
          <Zap className="h-3.5 w-3.5 text-[var(--ws-color-info)]" aria-hidden="true" />
          <dt className="text-sm text-text-secondary">通用型</dt>
          <dd className="m-0">
            <strong>{(generalCount ?? 0).toLocaleString("zh-CN")}</strong>
          </dd>
        </div>

        {otherTypeCount > 0 ? (
          <div className="ws-c1-stat-chip !items-center">
            <Cpu className="h-3.5 w-3.5 text-[var(--ws-color-indigo)]" aria-hidden="true" />
            <dt className="text-sm text-text-secondary">OpenAI / 其他</dt>
            <dd className="m-0">
              <strong>{otherTypeCount.toLocaleString("zh-CN")}</strong>
            </dd>
          </div>
        ) : null}

        <div className="ws-c1-stat-chip !items-center">
          <Cloud className="h-3.5 w-3.5 text-[var(--ws-color-violet)]" aria-hidden="true" />
          <dt className="text-sm text-text-secondary">Dify</dt>
          <dd className="m-0">
            <strong>{(difyCount ?? 0).toLocaleString("zh-CN")}</strong>
          </dd>
        </div>
      </div>
    </dl>
  );
};

export default StatisticsCards;
