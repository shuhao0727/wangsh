import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/queries/queryKeys";
import { Activity, Compass, Database, Globe, RefreshCw, Server, Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { AdminPage } from "@components/Admin";
import { api } from "@services";
import { featureFlagsApi } from "@/services/system/featureFlags";
import { NAV_VISIBILITY_ITEMS } from "@/constants/navVisibility";
import TypstMetricsPanel from "./TypstMetrics";

interface SystemHealthData {
  status?: string;
  system?: {
    version?: string;
    environment?: string;
  };
}

interface SystemSettingsData {
  security?: {
    jwt_expire_minutes?: number;
    algorithm?: string;
  };
  features?: {
    auto_create_tables?: boolean;
  };
}

interface SystemOverviewData {
  observability?: {
    http?: {
      total?: number;
      "4xx"?: number;
      "5xx"?: number;
      inflight?: number;
      dur_ms?: { n?: number; p50?: number; p90?: number; p95?: number; max?: number };
    };
    db?: {
      pool_size?: number;
      checked_in?: number;
      checked_out?: number;
      overflow?: number;
      capacity_total?: number;
    };
  };
}

const fmtMetric = (value: unknown): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? value.toLocaleString("zh-CN") : value.toFixed(1);
};

const formatHealthStatus = (status: string): string => {
  switch (status) {
    case "healthy":
      return "正常";
    case "degraded":
      return "降级";
    case "unhealthy":
      return "异常";
    default:
      return status;
  }
};

const InfoRow: React.FC<{ label: string; value: React.ReactNode; valueClassName?: string }> = ({
  label,
  value,
  valueClassName,
}) => (
  <div className="flex items-center justify-between gap-3 py-2.5">
    <span className="shrink-0 text-sm text-text-secondary">{label}</span>
    <div className={`min-w-0 text-right ${valueClassName ?? ""}`}>{value}</div>
  </div>
);

const MetricRow: React.FC<{
  label: string;
  value: React.ReactNode;
  tone?: "default" | "primary" | "warning" | "error";
}> = ({ label, value, tone = "default" }) => {
  const toneClass =
    tone === "error"
      ? "text-error"
      : tone === "warning"
        ? "text-warning"
        : tone === "primary"
          ? "text-primary"
          : "text-text-base";

  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-sm text-text-secondary">{label}</span>
      <span className={`font-mono text-sm font-medium tabular-nums ${toneClass}`}>{value}</span>
    </div>
  );
};

const AdminSystem: React.FC = () => {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [settings, setSettings] = useState<SystemSettingsData | null>(null);
  const [overview, setOverview] = useState<SystemOverviewData | null>(null);
  const [failedSections, setFailedSections] = useState<string[]>([]);
  const [tab, setTab] = useState<"system" | "typst">("system");
  const [typstRefreshSignal, setTypstRefreshSignal] = useState(0);
  const [typstLoading, setTypstLoading] = useState(false);
  const [navVisibleMap, setNavVisibleMap] = useState<Record<string, boolean> | null>(null);
  const [navToggleLoading, setNavToggleLoading] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const [healthResult, settingsResult, overviewResult, flagsResult] = await Promise.allSettled([
      api.get("/health"),
      api.get("/system/settings"),
      api.get("/system/overview"),
      featureFlagsApi.list(),
    ]);
    const failed: string[] = [];
    if (healthResult.status === "fulfilled") {
      setHealth(healthResult.value.data as SystemHealthData);
    } else {
      setHealth(null);
      failed.push("服务状态");
    }
    if (settingsResult.status === "fulfilled") {
      setSettings(settingsResult.value.data as SystemSettingsData);
    } else {
      setSettings(null);
      failed.push("安全设置");
    }
    if (overviewResult.status === "fulfilled") {
      setOverview(overviewResult.value.data as SystemOverviewData);
    } else {
      setOverview(null);
      failed.push("观测指标");
    }
    if (flagsResult.status === "fulfilled") {
      const flags = flagsResult.value;
      setNavVisibleMap(
        Object.fromEntries(
          NAV_VISIBILITY_ITEMS.map((item) => [
            item.path,
            flags.find((flag) => flag.key === item.flagKey)?.value?.enabled !== false,
          ]),
        ),
      );
    } else {
      setNavVisibleMap(null);
      failed.push("导航可见性");
    }
    setFailedSections(failed);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleNavToggle = async (item: (typeof NAV_VISIBILITY_ITEMS)[number], checked: boolean) => {
    if (loading || navVisibleMap === null) return;
    setNavToggleLoading((prev) => ({ ...prev, [item.path]: true }));
    try {
      await featureFlagsApi.save({ key: item.flagKey, value: { enabled: checked } });
      setNavVisibleMap((prev) => ({ ...prev, [item.path]: checked }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.personalPrograms.navStatus() });
      showMessage.success(`${item.label}${checked ? "已设为可见" : "已设为隐藏"}`);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { detail?: unknown } }; message?: string };
      const d = err?.response?.data?.detail;
      showMessage.error(typeof d === "string" ? d : (err?.message || "保存失败"));
    } finally {
      setNavToggleLoading((prev) => ({ ...prev, [item.path]: false }));
    }
  };

  const handleRefresh = () => {
    if (tab === "typst") {
      setTypstRefreshSignal((n) => n + 1);
      return;
    }
    void load();
  };

  const activeLoading = tab === "typst" ? typstLoading : loading;

  const visibleNavCount = navVisibleMap
    ? NAV_VISIBILITY_ITEMS.filter((item) => navVisibleMap[item.path]).length
    : null;

  const httpObs = overview?.observability?.http;
  const dbObs = overview?.observability?.db;
  const http4xx = typeof httpObs?.["4xx"] === "number" ? httpObs["4xx"] : null;
  const http5xx = typeof httpObs?.["5xx"] === "number" ? httpObs["5xx"] : null;
  const dbCheckedOut = typeof dbObs?.checked_out === "number" ? dbObs.checked_out : null;
  const dbCapacity =
    typeof dbObs?.capacity_total === "number" && dbObs.capacity_total > 0
      ? dbObs.capacity_total
      : null;
  const dbUsagePct =
    dbCheckedOut !== null && dbCapacity !== null
      ? Math.max(0, Math.min(100, Math.round((dbCheckedOut / dbCapacity) * 100)))
      : null;
  const dbUsageTone =
    dbUsagePct === null
      ? "bg-[var(--ws-color-border)]"
      : dbUsagePct >= 85
        ? "bg-error"
        : dbUsagePct >= 65
          ? "bg-warning"
          : "bg-primary";

  return (
    <AdminPage>
      <div className="flex min-w-0 flex-col gap-5">
        {/* C1 去外框下划线页签栏 */}
        <header className="flex min-h-10 flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)]">
          <Tabs value={tab} onValueChange={(value) => setTab(value as "system" | "typst")}>
            <TabsList aria-label="系统设置分区" className="-mb-px h-10 gap-6">
              <TabsTrigger value="system">系统概览</TabsTrigger>
              <TabsTrigger value="typst">Typst 指标</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex items-center gap-3">
            {health?.system?.version ? (
              <span className="hidden items-center gap-1.5 font-mono text-xs text-text-tertiary tabular-nums sm:inline-flex">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health.status === "healthy"
                      ? "bg-success"
                      : health.status === "degraded"
                        ? "bg-warning"
                        : "bg-error"
                  }`}
                  aria-hidden="true"
                />
                v{health.system.version} · {health.system.environment || "unknown"}
              </span>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="h-[var(--ws-control-height-sm)]"
              onClick={handleRefresh}
              disabled={activeLoading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${activeLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              刷新
            </Button>
          </div>
        </header>

        {tab === "typst" ? (
          <TypstMetricsPanel
            refreshSignal={typstRefreshSignal}
            onLoadingChange={setTypstLoading}
            hideRefresh
          />
        ) : (
          <div className="flex min-w-0 flex-col gap-6">
            {!loading && failedSections.length > 0 && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--ws-color-border)] bg-warning-soft px-3.5 py-2 text-xs text-text-base"
              >
                <span>
                  部分系统信息加载失败（{failedSections.join("、")}），当前仅展示已获取数据。
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => void load()}
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  重试
                </Button>
              </div>
            )}

            {/* 1. 前端导航可见性（去外框发丝线分区） */}
            <section className="min-w-0" aria-label="前端导航可见性">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary" aria-hidden="true">
                    <Compass className="h-3.5 w-3.5" />
                  </span>
                  <h2 className="text-sm font-medium text-text-base">前端导航可见性</h2>
                </div>
                <span className="font-mono text-xs text-text-tertiary tabular-nums">
                  {visibleNavCount !== null
                    ? `可见 ${visibleNavCount} / ${NAV_VISIBILITY_ITEMS.length}`
                    : loading
                      ? "读取中…"
                      : "状态未知"}
                </span>
              </div>

              <div className="ws-stagger-grid grid grid-cols-1 divide-y divide-[var(--ws-color-border-secondary)] border-b border-[var(--ws-color-border-secondary)] sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0 sm:border-b-0 md:grid-cols-3 xl:grid-cols-5 xl:gap-x-0 xl:divide-x xl:divide-y-0 xl:border-b">
                {NAV_VISIBILITY_ITEMS.map((item) => {
                  const known = navVisibleMap !== null;
                  const visible = known ? Boolean(navVisibleMap[item.path]) : false;
                  const dotClass = !known
                    ? loading
                      ? "bg-[var(--ws-color-border-strong)]"
                      : "bg-warning"
                    : visible
                      ? "bg-success"
                      : "bg-[var(--ws-color-border-strong)]";

                  return (
                    <div
                      key={item.path}
                      className="flex min-w-0 items-center justify-between gap-3 px-2 py-3 transition-colors hover:bg-[var(--ws-color-hover-bg)] sm:border-b sm:border-[var(--ws-color-border-secondary)] xl:border-b-0 xl:px-3.5 xl:first:pl-2 xl:last:pr-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-text-base">{item.label}</div>
                        {known ? (
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs">
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
                            <span className={visible ? "font-medium text-success" : "text-text-tertiary"}>
                              {visible ? "可见" : "隐藏"}
                            </span>
                          </div>
                        ) : (
                          <div className="mt-0.5 truncate font-mono text-xs text-text-tertiary">
                            {item.path}
                          </div>
                        )}
                      </div>
                      {known ? (
                        <Switch
                          aria-label={`${item.label}导航可见性`}
                          checked={visible}
                          disabled={loading || !!navToggleLoading[item.path]}
                          onCheckedChange={(checked) => void handleNavToggle(item, checked)}
                        />
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-text-tertiary">
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
                          {loading ? "读取中" : "未知"}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 2. 基本设置 & 安全设置（双栏直落无外框） */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
              <section className="min-w-0" aria-label="基本设置">
                <div className="flex items-center gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
                  <span className="grid h-6 w-6 place-content-center rounded-sm bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]" aria-hidden="true">
                    <Server className="h-3.5 w-3.5" />
                  </span>
                  <h2 className="text-sm font-medium text-text-base">基本设置</h2>
                </div>
                <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                  <InfoRow
                    label="服务状态"
                    value={
                      health?.status ? (
                        <Badge
                          variant={
                            health.status === "healthy"
                              ? "success"
                              : health.status === "degraded"
                                ? "warning"
                                : "danger"
                          }
                          className="gap-1.5"
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              health.status === "healthy"
                                ? "bg-success"
                                : health.status === "degraded"
                                  ? "bg-warning"
                                  : "bg-error"
                            }`}
                            aria-hidden="true"
                          />
                          {formatHealthStatus(health.status)}
                        </Badge>
                      ) : (
                        <Badge variant="neutral">{loading ? "读取中" : "未知"}</Badge>
                      )
                    }
                  />
                  <InfoRow
                    label="后端版本"
                    value={health?.system?.version || "—"}
                    valueClassName="font-mono text-sm tabular-nums text-text-base"
                  />
                  <InfoRow
                    label="运行环境"
                    value={
                      health?.system?.environment ? (
                        <Badge variant="info" className="font-mono font-medium">
                          {health.system.environment}
                        </Badge>
                      ) : (
                        <span className="text-sm text-text-tertiary">{loading ? "读取中" : "—"}</span>
                      )
                    }
                  />
                </div>
              </section>

              <section className="min-w-0" aria-label="安全设置">
                <div className="flex items-center gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
                  <span className="grid h-6 w-6 place-content-center rounded-sm bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]" aria-hidden="true">
                    <Shield className="h-3.5 w-3.5" />
                  </span>
                  <h2 className="text-sm font-medium text-text-base">安全设置</h2>
                </div>
                <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                  <InfoRow
                    label="JWT 过期时间"
                    value={
                      settings?.security?.jwt_expire_minutes != null
                        ? `${settings.security.jwt_expire_minutes} 分钟`
                        : "—"
                    }
                    valueClassName="font-mono text-sm tabular-nums text-text-base"
                  />
                  <InfoRow
                    label="算法"
                    value={
                      settings?.security?.algorithm ? (
                        <code className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs text-text-base">
                          {settings.security.algorithm}
                        </code>
                      ) : (
                        <span className="font-mono text-sm text-text-tertiary">—</span>
                      )
                    }
                  />
                  <InfoRow
                    label="自动建表"
                    value={
                      settings?.features?.auto_create_tables == null ? (
                        <span className="text-sm text-text-tertiary">—</span>
                      ) : settings.features.auto_create_tables ? (
                        <Badge variant="info">开启</Badge>
                      ) : (
                        <Badge variant="neutral">关闭</Badge>
                      )
                    }
                  />
                </div>
              </section>
            </div>

            {/* 3. 运行观测指标（平铺双列 + 发丝线，取消多层套框） */}
            <section className="min-w-0" aria-label="观测指标">
              <div className="mb-3.5 flex items-center gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
                <span className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary" aria-hidden="true">
                  <Activity className="h-3.5 w-3.5" />
                </span>
                <h2 className="text-sm font-medium text-text-base">观测指标</h2>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Globe className="h-4 w-4 text-[var(--ws-color-info)]" aria-hidden="true" />
                      <h3 className="text-sm font-medium text-text-base">HTTP 请求与延迟</h3>
                    </div>
                    <Badge variant="neutral" className="font-mono font-normal tabular-nums">
                      In-flight {fmtMetric(httpObs?.inflight)}
                    </Badge>
                  </div>

                  <div className="grid min-h-[4.375rem] grid-cols-2 items-center divide-x divide-[var(--ws-color-border-secondary)] border-y border-[var(--ws-color-border-secondary)] py-2.5">
                    <div className="pr-4">
                      <div className="text-xs text-text-tertiary">累计请求</div>
                      <div className="mt-0.5 font-mono text-xl font-medium tabular-nums text-text-base">
                        {fmtMetric(httpObs?.total)}
                      </div>
                    </div>
                    <div className="pl-4">
                      <div className="text-xs text-text-tertiary">P95 延迟 (ms)</div>
                      <div className="mt-0.5 font-mono text-xl font-medium tabular-nums text-primary">
                        {fmtMetric(httpObs?.dur_ms?.p95)}
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                    <MetricRow
                      label="4xx 客户端错误"
                      value={fmtMetric(http4xx)}
                      tone={http4xx !== null && http4xx > 0 ? "warning" : "default"}
                    />
                    <MetricRow
                      label="5xx 服务端错误"
                      value={fmtMetric(http5xx)}
                      tone={http5xx !== null && http5xx > 0 ? "error" : "default"}
                    />
                    <MetricRow label="P50 延迟 (ms)" value={fmtMetric(httpObs?.dur_ms?.p50)} />
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Database className="h-4 w-4 text-[var(--ws-color-indigo)]" aria-hidden="true" />
                      <h3 className="text-sm font-medium text-text-base">数据库连接池 (DB Pool)</h3>
                    </div>
                    <Badge
                      variant={
                        dbUsagePct === null
                          ? "neutral"
                          : dbUsagePct >= 85
                            ? "danger"
                            : dbUsagePct >= 65
                              ? "warning"
                              : "info"
                      }
                      className="font-mono font-normal tabular-nums"
                    >
                      占用 {dbUsagePct !== null ? `${dbUsagePct}%` : "—"}
                    </Badge>
                  </div>

                  <div className="flex min-h-[4.375rem] flex-col justify-center border-y border-[var(--ws-color-border-secondary)] py-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-text-tertiary">已借出 / 总容量</span>
                      <span className="font-mono text-base font-medium tabular-nums text-text-base">
                        {fmtMetric(dbObs?.checked_out)}
                        <span className="mx-1 text-xs font-normal text-text-tertiary">/</span>
                        {fmtMetric(dbObs?.capacity_total)}
                      </span>
                    </div>
                    <div
                      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-3)]"
                      role="progressbar"
                      aria-label="数据库连接池占用率"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={dbUsagePct ?? 0}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${dbUsageTone}`}
                        style={{ width: `${dbUsagePct ?? 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                    <MetricRow label="基础池大小 (pool_size)" value={fmtMetric(dbObs?.pool_size)} />
                    <MetricRow label="空闲连接 (checked_in)" value={fmtMetric(dbObs?.checked_in)} />
                    <MetricRow
                      label="溢出连接 (overflow)"
                      value={fmtMetric(dbObs?.overflow)}
                      tone={typeof dbObs?.overflow === "number" && dbObs.overflow > 0 ? "warning" : "default"}
                    />
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </AdminPage>
  );
};

export default AdminSystem;
