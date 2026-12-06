import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Bot,
  ChevronRight,
  ClipboardList,
  Clock,
  Database,
  FileText,
  Gauge,
  Laptop,
  ListOrdered,
  Lock,
  MessageSquare,
  MessagesSquare,
  RefreshCw,
  Server,
  Settings,
  TriangleAlert,
  UserRoundX,
  Users,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminPage } from "@components/Admin";
import { AnimatedNumber } from "@/components/Common/AnimatedNumber";
import { api, config } from "@services";
import useAuth, { AuthRequestGate } from "@hooks/useAuth";
import {
  canAccessRoles,
  getAdminMenuTarget,
  getAdminMenuWhitelist,
  STAFF_ROLES,
  SUPER_ADMIN_ROLES,
} from "@components/Auth/roleAccess";
import "./Dashboard.css";

interface Health {
  status?: string;
  checks?: { database?: string; redis?: string };
  system?: {
    service?: string;
    timestamp?: string;
    version?: string;
    environment?: string;
    debug_mode?: boolean;
  };
}

interface HttpMetrics {
  total?: number;
  "4xx"?: number;
  "5xx"?: number;
  inflight?: number;
  dur_ms?: { n?: number; p50?: number; p90?: number; p95?: number; max?: number };
}

interface DbPoolMetrics {
  pool_size?: number;
  checked_in?: number;
  checked_out?: number;
  overflow?: number;
  capacity_total?: number;
}

interface Overview {
  timestamp?: string;
  counts?: {
    users?: number;
    articles?: number;
    agents?: number;
    group_sessions?: number;
    group_messages?: number;
  };
  observability?: {
    http?: HttpMetrics;
    db?: DbPoolMetrics;
  };
}

type ActionTone = "primary" | "danger" | "warning" | "info" | "secondary";

type ActionItem = {
  path: string;
  search?: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ "aria-hidden"?: boolean | "true" | "false" }>;
  tone: ActionTone;
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: "超级管理员",
  admin: "管理员",
  teacher: "教师",
};

const coreMeters = [
  { key: "users", label: "用户总数", path: "/admin/users", sub: "管理平台师生账号", icon: Users, accent: "primary" },
  { key: "articles", label: "文章总数", path: "/admin/articles", sub: "维护站点内容与草稿", icon: FileText, accent: "info" },
  { key: "agents", label: "智能体", path: "/admin/ai-agents", sub: "配置模型接入与启停", icon: Bot, accent: "secondary" },
] as const;

const discussionMeters = [
  { key: "group_sessions", label: "讨论场次", path: "/admin/group-discussion", sub: "巡检课堂分组会话", icon: MessagesSquare, accent: "success" },
  { key: "group_messages", label: "讨论消息", path: "/admin/group-discussion", sub: "查看累计课堂发言", icon: MessageSquare, accent: "warning" },
] as const;

const superAdminActions: ActionItem[] = [
  { path: "/admin/users", search: "?is_active=false", label: "停用账号", hint: "核查已停用的用户账号", icon: UserRoundX, tone: "danger" },
  { path: "/admin/articles", search: "?status=draft", label: "文章草稿（按页筛选）", hint: "继续编辑未发布内容", icon: FileText, tone: "warning" },
  { path: "/admin/agent-data", label: "智能体数据", hint: "查看智能体对话记录与调用分析", icon: Database, tone: "info" },
  { path: "/admin/system", label: "导航可见性", hint: "调整前台模块开关与运行观测", icon: Settings, tone: "secondary" },
];

const adminActions: ActionItem[] = [
  superAdminActions[0],
  { path: "/admin/ai-agents", label: "AI 智能体", hint: "管理模型接入与对话配置", icon: Bot, tone: "secondary" },
  superAdminActions[2],
  { path: "/admin/assessment", label: "自适应测评", hint: "维护测评配置与题目统计", icon: ClipboardList, tone: "primary" },
];

const teachingActions: ActionItem[] = [
  { path: "/admin/classroom-plan", label: "课堂计划", hint: "编排并推进课堂互动步骤", icon: ListOrdered, tone: "info" },
  { path: "/admin/group-discussion", label: "小组讨论", hint: "巡检课堂分组会话与记录", icon: MessagesSquare, tone: "primary" },
  { path: "/admin/classroom-interaction", label: "课堂互动", hint: "发起课堂投票与实时问答", icon: Zap, tone: "warning" },
  { path: "/admin/it-technology", label: "KNN 演示", hint: "管理免登录课堂采样批次", icon: Laptop, tone: "secondary" },
];

function formatCount(value: unknown): string {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value.toLocaleString("zh-CN")
    : "未报告";
}

function isSafeNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseTimestamp(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

function checkLabel(value: string | undefined, healthy: string, unhealthy: string) {
  if (value !== "healthy" && value !== "unhealthy") {
    return <span className="admin-check-unknown">未报告</span>;
  }
  return (
    <span className="admin-check-pill" data-status={value}>
      {value === "healthy" ? healthy : unhealthy}
    </span>
  );
}

function DashboardStatus({ role }: { role: string }) {
  const canViewOverview = canAccessRoles(role, SUPER_ADMIN_ROLES);
  // undefined is pending, null is a failed request. A partial response retains its reported fields.
  const [health, setHealth] = useState<Health | null>();
  const [overview, setOverview] = useState<Overview | null>();
  const gate = useRef(new AuthRequestGate()).current;

  const loadAll = useCallback(async () => {
    const request = gate.begin();
    setHealth(undefined);
    setOverview(undefined);
    const load = async <T,>(path: string, update: (value: T | null) => void) => {
      try {
        const { data } = await api.client.get<T>(path, { signal: request.signal });
        if (gate.isCurrent(request)) update(data ?? null);
      } catch {
        if (gate.isCurrent(request)) update(null);
      }
    };
    try {
      await Promise.all([
        load<Health>("/health", setHealth),
        canViewOverview && load<Overview>("/system/overview", setOverview),
      ]);
    } finally {
      gate.release(request);
    }
  }, [canViewOverview, gate]);

  useEffect(() => {
    void loadAll();
    return () => gate.cancel();
  }, [loadAll, gate]);

  const status = health?.status;
  const titles: Record<string, string> = {
    healthy: "系统运行正常",
    degraded: "部分服务降级",
    unhealthy: "系统存在异常",
  };
  const healthTone =
    health === undefined
      ? "pending"
      : health === null
        ? "failed"
        : status && Object.hasOwn(titles, status)
          ? status
          : "unknown";

  const title =
    health === undefined
      ? "正在检查服务状态…"
      : health === null
        ? "健康检查请求失败"
        : status && Object.hasOwn(titles, status)
          ? titles[status]
          : "服务状态未报告";

  const isRefreshing = health === undefined || (canViewOverview && overview === undefined);
  const timestamp = health?.system?.timestamp;
  const checkedAt = parseTimestamp(timestamp);
  const snapshotAt = parseTimestamp(overview?.timestamp);

  const whitelist = getAdminMenuWhitelist(role);
  const actions = (
    role === "teacher" ? teachingActions : role === "admin" ? adminActions : superAdminActions
  ).filter((action) => !whitelist || whitelist.has(action.path));

  const hasDiscussionCounts =
    overview != null &&
    (overview.counts?.group_sessions !== undefined || overview.counts?.group_messages !== undefined);

  const activeMeters = hasDiscussionCounts ? [...coreMeters, ...discussionMeters] : [...coreMeters];

  const httpMetrics = overview?.observability?.http;
  const dbMetrics = overview?.observability?.db;
  const hasObservability = Boolean(canViewOverview && overview && (httpMetrics || dbMetrics));
  const telemetryCount = Number(Boolean(httpMetrics)) + Number(Boolean(dbMetrics));

  const durSamples = httpMetrics?.dur_ms?.n;
  const latencyRows =
    httpMetrics?.dur_ms && durSamples !== 0
      ? [
          { label: "P50", value: httpMetrics.dur_ms.p50, tone: "primary" },
          { label: "P90", value: httpMetrics.dur_ms.p90, tone: "info" },
          { label: "P95", value: httpMetrics.dur_ms.p95, tone: "warning" },
          { label: "Max", value: httpMetrics.dur_ms.max, tone: "secondary" },
        ].filter((item): item is { label: string; value: number; tone: string } => isSafeNonNegative(item.value))
      : [];
  const latencyScaleMax = Math.max(1, ...latencyRows.map((item) => item.value));

  const dbCapacity =
    isSafeNonNegative(dbMetrics?.capacity_total) && dbMetrics.capacity_total > 0
      ? dbMetrics.capacity_total
      : 0;
  const dbCheckedOut = isSafeNonNegative(dbMetrics?.checked_out) ? dbMetrics.checked_out : 0;
  const dbOverflow = isSafeNonNegative(dbMetrics?.overflow) ? dbMetrics.overflow : 0;
  const dbUsagePct =
    dbCapacity > 0 ? Math.min(100, Math.round(((dbCheckedOut + dbOverflow) / dbCapacity) * 100)) : 0;

  const hasHealthChecks = Boolean(health?.checks?.database || health?.checks?.redis || health?.system?.version);
  const canOpenSystem = !whitelist || whitelist.has("/admin/system");

  const getMeterSubtitle = (key: (typeof activeMeters)[number]["key"], fallback: string) => {
    if (key === "group_sessions" && overview?.counts) {
      const sessions = overview.counts.group_sessions;
      const messages = overview.counts.group_messages;
      if (isSafeNonNegative(sessions) && sessions > 0 && isSafeNonNegative(messages)) {
        return `场均 ${Math.round(messages / sessions)} 条讨论消息`;
      }
    }
    return fallback;
  };

  return (
    <AdminPage>
      <div className="admin-overview">
        {/* C1 顶部健康状态条 */}
        <section
          className="admin-health"
          data-status={healthTone}
          aria-label="服务状态"
        >
          <div className="admin-health__lead">
            <span className="admin-health__pulse" aria-hidden="true">
              <span className="admin-health__pulse-dot" />
            </span>
            <div className="admin-health__copy" role="status">
              <div className="admin-health__headline">
                <h2>{title}</h2>
                {health?.system?.version && (
                  <span className="admin-health__ver">v{health.system.version}</span>
                )}
              </div>
              {health === undefined ? (
                <p className="admin-health__sub">正在连接后端与核心组件探针…</p>
              ) : health === null ? (
                <p className="admin-health__sub">无法获取服务健康状态，请点击右侧刷新重试。</p>
              ) : hasHealthChecks ? (
                <div className="admin-health__summary" aria-label="核心组件状态摘要">
                  <span className="admin-health__chip" data-status={health.checks?.database ?? "unknown"}>
                    <i className="admin-health__chip-dot" aria-hidden="true" />
                    数据库
                  </span>
                  <span className="admin-health__chip" data-status={health.checks?.redis ?? "unknown"}>
                    <i className="admin-health__chip-dot" aria-hidden="true" />
                    Redis
                  </span>
                  {health.system?.environment && (
                    <span className="admin-health__env">{health.system.environment}</span>
                  )}
                </div>
              ) : (
                <p className="admin-health__sub">已收到健康探针响应，暂未返回组件状态明细。</p>
              )}
            </div>
          </div>

          <div className="admin-health__meta">
            {checkedAt ? (
              <span className="admin-health__time" title="最近一次健康检查时间">
                <Clock aria-hidden="true" />
                <time dateTime={timestamp}>{checkedAt.toLocaleString("zh-CN")}</time>
              </span>
            ) : health === undefined ? (
              <span className="admin-health__time admin-health__time--muted">同步探针中…</span>
            ) : null}

            <Button
              variant="outline"
              size="sm"
              onClick={loadAll}
              aria-busy={isRefreshing}
              className="admin-health__refresh text-sm"
            >
              <RefreshCw
                className={isRefreshing ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
                aria-hidden="true"
              />
              刷新
            </Button>
          </div>
        </section>

        {/* C1 统一柔玉凹槽 KPI 指标带 */}
        {!canViewOverview ? (
          <div className="admin-overview__banner" role="note">
            <span className="admin-overview__banner-lead">
              <Lock aria-hidden="true" />
              <span>仅超级管理员可查看系统统计。</span>
            </span>
            <small>当前可查看实时服务健康检查与授权模块常用操作。</small>
          </div>
        ) : overview === undefined ? (
          <section className="admin-kpi-strip admin-kpi-strip--loading" aria-label="系统统计加载中">
            <div className="admin-kpi-strip__status" role="status">
              <span className="admin-kpi-strip__status-dot" aria-hidden="true" />
              <span>正在加载系统统计…</span>
            </div>
            <div className="admin-kpi-skeletons" aria-hidden="true">
              {coreMeters.map((item) => (
                <div key={item.key} className="admin-kpi-skeleton">
                  <span className="admin-kpi-skeleton__bar admin-kpi-skeleton__bar--sm" />
                  <span className="admin-kpi-skeleton__bar admin-kpi-skeleton__bar--lg" />
                  <span className="admin-kpi-skeleton__bar admin-kpi-skeleton__bar--md" />
                </div>
              ))}
            </div>
          </section>
        ) : overview === null ? (
          <div className="admin-overview__banner admin-overview__banner--error" role="alert">
            <span className="admin-overview__banner-lead">
              <TriangleAlert aria-hidden="true" />
              <span>系统统计请求失败</span>
            </span>
            <Button variant="outline" size="sm" onClick={loadAll} className="admin-overview__retry text-sm">
              重试
            </Button>
          </div>
        ) : (
          <section
            className="admin-kpi-strip"
            data-columns={activeMeters.length}
            aria-label="系统统计"
          >
            {activeMeters.map(({ key, label, path, sub, icon: Icon, accent }) => {
              const count = overview.counts?.[key];
              const formatted = formatCount(count);
              const isUnreported = formatted === "未报告";
              const canOpen = !whitelist || whitelist.has(path);
              const subtitle = getMeterSubtitle(key, sub);
              const cellBody = (
                <>
                  <span className="admin-kpi-cell__head">
                    <span className="admin-kpi-cell__icon" data-accent={accent}>
                      <Icon aria-hidden="true" />
                    </span>
                    <span className="admin-kpi-cell__label">{label}</span>
                    {canOpen && <ArrowUpRight className="admin-kpi-cell__arrow" aria-hidden="true" />}
                  </span>
                  <strong
                    className="admin-kpi-cell__value"
                    data-unreported={isUnreported || undefined}
                  >
                    {!isUnreported && typeof count === "number" ? (
                      <AnimatedNumber value={count} />
                    ) : (
                      formatted
                    )}
                  </strong>
                  <span className="admin-kpi-cell__sub">{subtitle}</span>
                </>
              );

              return canOpen ? (
                <Link
                  key={key}
                  to={getAdminMenuTarget(role, path)}
                  className="admin-kpi-cell"
                  data-accent={accent}
                >
                  {cellBody}
                </Link>
              ) : (
                <div key={key} className="admin-kpi-cell admin-kpi-cell--static" data-accent={accent}>
                  {cellBody}
                </div>
              );
            })}
          </section>
        )}

        {/* 非对称双栏主体工作区 (1.48fr / 1fr)：左列优先展示实时运行观测，下方紧凑排布服务规格 */}
        <div className="admin-workspace-grid">
          <div className="admin-workspace-col">
            {/* 左列 1：运行观测 / 遥测指标（核心视觉重心前置） */}
            {hasObservability && (
              <section className="admin-section" aria-label="运行观测">
                <header className="admin-section__head">
                  <div className="admin-section__title">
                    <Gauge aria-hidden="true" />
                    <h2>运行观测</h2>
                  </div>
                  {canOpenSystem && (
                    <Link to="/admin/system" className="admin-section__link">
                      系统设置与 Typst 指标
                      <ArrowUpRight aria-hidden="true" />
                    </Link>
                  )}
                </header>

                <div className="admin-telemetry-grid" data-count={telemetryCount}>
                  {httpMetrics && (
                    <div className="admin-telemetry-well">
                      <div className="admin-telemetry-well__head">
                        <h3>API 请求与耗时</h3>
                        <span className="admin-telemetry-well__chip">
                          处理中 {formatCount(httpMetrics.inflight)}
                        </span>
                      </div>

                      <div className="admin-telemetry-kpis">
                        <div className="admin-telemetry-kpi">
                          <span>累计请求</span>
                          <strong>
                            {typeof httpMetrics.total === "number" && Number.isSafeInteger(httpMetrics.total) && httpMetrics.total >= 0 ? (
                              <AnimatedNumber value={httpMetrics.total} />
                            ) : (
                              formatCount(httpMetrics.total)
                            )}
                          </strong>
                        </div>
                        <div className="admin-telemetry-kpi">
                          <span>4xx 响应</span>
                          <strong data-warn={Boolean(httpMetrics["4xx"] && httpMetrics["4xx"] > 0)}>
                            {formatCount(httpMetrics["4xx"])}
                          </strong>
                        </div>
                        <div className="admin-telemetry-kpi">
                          <span>5xx 响应</span>
                          <strong data-alert={Boolean(httpMetrics["5xx"] && httpMetrics["5xx"] > 0)}>
                            {formatCount(httpMetrics["5xx"])}
                          </strong>
                        </div>
                      </div>

                      {latencyRows.length > 0 ? (
                        <div className="admin-latency-bars" aria-label="接口响应耗时分布">
                          <div className="admin-latency-bars__meta">
                            <span>响应耗时分位</span>
                            {isSafeNonNegative(durSamples) && durSamples > 0 && (
                              <span>{durSamples.toLocaleString("zh-CN")} 次采样</span>
                            )}
                          </div>
                          {latencyRows.length >= 2 && (() => {
                            const svgW = 240;
                            const svgH = 44;
                            const padX = 12;
                            const padY = 7;
                            const pts = latencyRows.map((r, i) => {
                              const x =
                                padX +
                                (i / Math.max(1, latencyRows.length - 1)) * (svgW - padX * 2);
                              const norm = Math.min(1, Math.max(0.06, r.value / latencyScaleMax));
                              const y = svgH - padY - norm * (svgH - padY * 2);
                              return { x, y, label: r.label, value: r.value };
                            });
                            const lineD = pts
                              .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                              .join(" ");
                            const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)} ${(svgH - 2).toFixed(1)} L${pts[0].x.toFixed(1)} ${(svgH - 2).toFixed(1)} Z`;
                            return (
                              <svg
                                className="admin-latency-sparkline"
                                viewBox={`0 0 ${svgW} ${svgH}`}
                                preserveAspectRatio="none"
                                aria-hidden="true"
                              >
                                <defs>
                                  <linearGradient id="ws-latency-area" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="var(--ws-color-primary)" stopOpacity="0.26" />
                                    <stop offset="100%" stopColor="var(--ws-color-primary)" stopOpacity="0.02" />
                                  </linearGradient>
                                  <linearGradient id="ws-latency-stroke" x1="0" y1="0" x2="1" y2="0">
                                    <stop offset="0%" stopColor="var(--ws-color-primary)" />
                                    <stop offset="65%" stopColor="var(--ws-color-info)" />
                                    <stop offset="100%" stopColor="var(--ws-color-warning)" />
                                  </linearGradient>
                                </defs>
                                <path d={areaD} fill="url(#ws-latency-area)" />
                                <path
                                  d={lineD}
                                  fill="none"
                                  stroke="url(#ws-latency-stroke)"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                                {pts.map((p) => (
                                  <circle
                                    key={p.label}
                                    cx={p.x}
                                    cy={p.y}
                                    r="2.8"
                                    fill="var(--ws-color-surface)"
                                    stroke="var(--ws-color-primary)"
                                    strokeWidth="1.6"
                                  />
                                ))}
                              </svg>
                            );
                          })()}
                          {latencyRows.map((row) => (
                            <div key={row.label} className="admin-latency-row">
                              <span className="admin-latency-row__label">{row.label}</span>
                              <div className="admin-latency-row__track">
                                <span
                                  className="admin-latency-row__fill"
                                  data-tone={row.tone}
                                  style={{
                                    width: `${Math.max(4, Math.round((row.value / latencyScaleMax) * 100))}%`,
                                  }}
                                />
                              </div>
                              <span className="admin-latency-row__val">{row.value} ms</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="admin-telemetry-well__hint">暂无接口响应耗时采样。</p>
                      )}
                    </div>
                  )}

                  {dbMetrics && (
                    <div className="admin-telemetry-well">
                      <div className="admin-telemetry-well__head">
                        <h3>数据库连接池</h3>
                        <span className="admin-telemetry-well__chip">
                          {dbCapacity > 0 ? `${dbUsagePct}% 占用` : "未报告"}
                        </span>
                      </div>

                      <div className="admin-pool-visual">
                        <div className="admin-pool-ring" aria-hidden="true">
                          <svg viewBox="0 0 44 44" className="admin-pool-ring__svg">
                            <circle
                              cx="22"
                              cy="22"
                              r="17"
                              fill="none"
                              stroke="var(--ws-color-surface-2)"
                              strokeWidth="4.5"
                            />
                            <circle
                              cx="22"
                              cy="22"
                              r="17"
                              fill="none"
                              stroke={dbUsagePct >= 80 ? "var(--ws-color-warning)" : "var(--ws-color-primary)"}
                              strokeWidth="4.5"
                              strokeLinecap="round"
                              strokeDasharray={`${(2 * Math.PI * 17).toFixed(1)}`}
                              strokeDashoffset={`${(2 * Math.PI * 17 * (1 - dbUsagePct / 100)).toFixed(1)}`}
                              transform="rotate(-90 22 22)"
                            />
                          </svg>
                          <span className="admin-pool-ring__val">{dbUsagePct}%</span>
                        </div>
                        <div className="admin-pool-meter" aria-label="连接池使用率">
                          <div className="admin-pool-meter__bar">
                            <span
                              className="admin-pool-meter__active"
                              style={{
                                width: `${dbCapacity > 0 ? Math.min(100, Math.round((dbCheckedOut / dbCapacity) * 100)) : 0}%`,
                              }}
                            />
                            {dbOverflow > 0 && dbCapacity > 0 && (
                              <span
                                className="admin-pool-meter__overflow"
                                style={{
                                  width: `${Math.min(100, Math.round((dbOverflow / dbCapacity) * 100))}%`,
                                }}
                              />
                            )}
                          </div>
                          <div className="admin-pool-meter__caption">
                            <span>已签出 {formatCount(dbMetrics.checked_out)}</span>
                            <span>总容量 {formatCount(dbMetrics.capacity_total)}</span>
                          </div>
                        </div>
                      </div>

                      <dl className="admin-pool-stats">
                        <div>
                          <dt>基础池</dt>
                          <dd>{formatCount(dbMetrics.pool_size)}</dd>
                        </div>
                        <div>
                          <dt>空闲连接</dt>
                          <dd>{formatCount(dbMetrics.checked_in)}</dd>
                        </div>
                        <div>
                          <dt>使用中</dt>
                          <dd>{formatCount(dbMetrics.checked_out)}</dd>
                        </div>
                        <div>
                          <dt>溢出连接</dt>
                          <dd>{formatCount(dbMetrics.overflow)}</dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* 左列 2：服务与数据库状态（紧凑双列规格表，不占满屏高度） */}
            <section className="admin-section" aria-label="服务与数据库状态">
              <header className="admin-section__head">
                <div className="admin-section__title">
                  <Server aria-hidden="true" />
                  <h2>服务与数据库状态</h2>
                </div>
                <span className="admin-section__badge">{config.apiUrl}</span>
              </header>

              {health ? (
                <dl className="admin-kv-list admin-kv-list--compact">
                  <div className="admin-kv-row">
                    <dt>数据库连接</dt>
                    <dd>{checkLabel(health.checks?.database, "已连接", "连接异常")}</dd>
                  </div>
                  <div className="admin-kv-row">
                    <dt>Redis 缓存</dt>
                    <dd>{checkLabel(health.checks?.redis, "在线", "离线")}</dd>
                  </div>
                  <div className="admin-kv-row">
                    <dt>后端版本</dt>
                    <dd className="admin-kv-row__mono">
                      {health.system?.version || <span className="admin-check-unknown">未报告</span>}
                    </dd>
                  </div>
                  <div className="admin-kv-row">
                    <dt>运行环境</dt>
                    <dd className="admin-kv-row__mono">
                      {health.system?.environment || <span className="admin-check-unknown">未报告</span>}
                    </dd>
                  </div>
                </dl>
              ) : health === undefined ? (
                <div className="admin-kv-loading" role="status">
                  <p>等待检查结果…</p>
                  <div className="admin-kv-skeletons" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              ) : (
                <div className="admin-section__empty">
                  <p>暂时无法获取服务详情。</p>
                  <Button variant="outline" size="sm" className="text-sm" onClick={loadAll}>
                    重新检查
                  </Button>
                </div>
              )}
            </section>
          </div>

          <div className="admin-workspace-col">
            {/* 右列 1：高频常用操作（取代冗余的 10 张工作区直达卡片） */}
            <section className="admin-section" aria-label="常用操作">
              <header className="admin-section__head">
                <div className="admin-section__title">
                  <Zap aria-hidden="true" />
                  <h2>常用操作</h2>
                </div>
                <span className="admin-section__count">{actions.length} 项</span>
              </header>

              <div className="admin-actions-list">
                {actions.map((action) => (
                  <Link
                    key={`${action.path}${action.search ?? ""}`}
                    aria-label={action.label}
                    to={getAdminMenuTarget(role, action.path) + (action.search ?? "")}
                    className="admin-action-row"
                  >
                    <span className="admin-action-row__icon" data-tone={action.tone}>
                      <action.icon aria-hidden="true" />
                    </span>
                    <span className="admin-action-row__body">
                      <strong>{action.label}</strong>
                      <small>{action.hint}</small>
                    </span>
                    <ChevronRight className="admin-action-row__chevron" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>

            {/* 右列 2：轻量会话与环境摘要 */}
            <section className="admin-context-well" aria-label="运行环境摘要">
              <h2 className="admin-context-well__title">当前会话与环境</h2>
              <dl className="admin-context-dl">
                <div>
                  <dt>当前角色</dt>
                  <dd>
                    <span className="admin-context-role-pill" data-role={role}>
                      {ROLE_LABELS[role] ?? role}
                    </span>
                  </dd>
                </div>
                {health?.system?.service && (
                  <div>
                    <dt>服务标识</dt>
                    <dd className="admin-context-dl__mono">{health.system.service}</dd>
                  </div>
                )}
                {typeof health?.system?.debug_mode === "boolean" && (
                  <div>
                    <dt>调试模式</dt>
                    <dd>{health.system.debug_mode ? "已开启" : "已关闭"}</dd>
                  </div>
                )}
                {canViewOverview && snapshotAt && (
                  <div>
                    <dt>统计快照</dt>
                    <dd className="admin-context-dl__mono">
                      <time dateTime={overview?.timestamp}>
                        {snapshotAt.toLocaleTimeString("zh-CN")}
                      </time>
                    </dd>
                  </div>
                )}
              </dl>
              <p className="admin-context-well__note">
                全部授权工作区均可直接从左侧导航栏进入。
              </p>
            </section>
          </div>
        </div>
      </div>
    </AdminPage>
  );
}

const AdminDashboard: React.FC = () => {
  const { user, isAuthenticated, isLoading } = useAuth();
  if (isLoading || !isAuthenticated || !user) {
    return (
      <AdminPage>
        <div className="admin-overview__guard" role="status">
          {isLoading ? "正在确认登录状态…" : "请登录后查看系统状态。"}
        </div>
      </AdminPage>
    );
  }
  if (!canAccessRoles(user.role_code, STAFF_ROLES)) {
    return (
      <AdminPage>
        <div className="admin-overview__guard" role="alert">
          需要教职工权限
        </div>
      </AdminPage>
    );
  }
  return <DashboardStatus key={JSON.stringify([user.id, user.role_code])} role={user.role_code} />;
};

export default AdminDashboard;
