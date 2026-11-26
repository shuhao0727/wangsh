import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Activity, RefreshCw, Loader2, Gauge, Timer, Trash2 } from "lucide-react";
import { systemMetricsApi } from "@services";
import type { TypstMetricsResponse } from "@/services/system/typstMetrics";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";

interface TypstMetricsPanelProps {
  refreshSignal?: number;
  onLoadingChange?: (loading: boolean) => void;
  hideRefresh?: boolean;
}

interface CleanupPreviewState {
  scanned: number;
  removed: number;
  retentionDays?: number;
}

const fmtCount = (value: unknown): string =>
  typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("zh-CN") : "—";

const fmtMs = (value: unknown): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? value.toLocaleString("zh-CN") : value.toFixed(1);
};

const getErrorMessage = (e: unknown, fallback: string): string => {
  const err = e as { response?: { data?: { detail?: unknown } }; message?: string };
  const detail = err?.response?.data?.detail;
  return typeof detail === "string" ? detail : (err?.message || fallback);
};

const MetricLine: React.FC<{
  label: string;
  value: string;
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

const TypstMetricsPanel: React.FC<TypstMetricsPanelProps> = ({
  refreshSignal = 0,
  onLoadingChange,
  hideRefresh = false,
}) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<TypstMetricsResponse | null>(null);
  const [previewingCleanup, setPreviewingCleanup] = useState(false);
  const [executingCleanup, setExecutingCleanup] = useState(false);
  const [cleanupPreview, setCleanupPreview] = useState<CleanupPreviewState | null>(null);
  const lastSignalRef = useRef(refreshSignal);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await systemMetricsApi.typstMetrics();
      setData(res);
    } catch (e: unknown) {
      const msg = getErrorMessage(e, "加载 Typst 指标失败");
      setLoadError(msg);
      showMessage.error(msg);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (refreshSignal !== lastSignalRef.current) {
      lastSignalRef.current = refreshSignal;
      void load();
    }
  }, [refreshSignal, load]);

  useEffect(() => {
    onLoadingChange?.(loading);
  }, [loading, onLoadingChange]);

  const handleCleanupPreview = async () => {
    setPreviewingCleanup(true);
    try {
      const res = await systemMetricsApi.typstPdfCleanup({ dry_run: true });
      const scanned = Number(res?.scanned ?? 0);
      const removed = Number(res?.removed ?? 0);
      const retentionDays =
        typeof res?.retention_days === "number" ? res.retention_days : undefined;

      if (removed <= 0) {
        showMessage.info(`已扫描 ${scanned} 个 PDF，暂无过期无引用文件，无需清理`);
        return;
      }

      setCleanupPreview({ scanned, removed, retentionDays });
    } catch (e: unknown) {
      showMessage.error(getErrorMessage(e, "预演扫描失败"));
    } finally {
      setPreviewingCleanup(false);
    }
  };

  const handleCleanupExecute = async () => {
    const preview = cleanupPreview;
    if (!preview) return;
    setExecutingCleanup(true);
    try {
      const res = await systemMetricsApi.typstPdfCleanup({ dry_run: false });
      const scanned = Number(res?.scanned ?? preview.scanned);
      const removed = Number(res?.removed ?? preview.removed);
      const errorCount = Array.isArray(res?.errors) ? res.errors.length : 0;

      if (errorCount > 0) {
        showMessage.warning(
          `已扫描 ${scanned} 个 PDF，清理 ${removed} 个过期文件，另有 ${errorCount} 个删除失败`,
        );
      } else {
        showMessage.success(
          `清理完成：已扫描 ${scanned} 个，清理 ${removed} 个过期无引用 PDF`,
        );
      }
    } catch (e: unknown) {
      showMessage.error(getErrorMessage(e, "清理过期 PDF 失败"));
    } finally {
      setExecutingCleanup(false);
      setCleanupPreview(null);
    }
  };

  const counts = data?.typst_compile?.counts;
  const dur = data?.typst_compile?.dur_ms;
  const waited = data?.typst_compile?.waited_ms;
  const q = data?.typst_compile?.queue_length;
  const rawHitRate = data?.typst_compile?.cache_hit_rate_recent;
  const hitRatePct =
    typeof rawHitRate === "number" && Number.isFinite(rawHitRate)
      ? Math.max(0, Math.min(100, Math.round(rawHitRate * 100)))
      : null;
  const http429 = data?.http?.["429_total"];

  const statusTag = useMemo(() => {
    if (!data) {
      return <Badge variant="neutral">{loading ? "读取中" : loadError ? "加载失败" : "暂无数据"}</Badge>;
    }
    const fail = Number(counts?.fail || 0);
    const ql = Number(q?.typst || 0) + Number(q?.celery || 0);
    if (fail > 0) return <Badge variant="danger">有失败</Badge>;
    if (ql > 0) return <Badge variant="warning">排队中</Badge>;
    return <Badge variant="success">正常</Badge>;
  }, [data, loading, loadError, counts?.fail, q?.typst, q?.celery]);

  const hitBarTone =
    hitRatePct === null
      ? "bg-[var(--ws-color-border)]"
      : hitRatePct >= 70
        ? "bg-success"
        : hitRatePct >= 40
          ? "bg-primary"
          : "bg-warning";

  const cleanupBusy = previewingCleanup || executingCleanup;

  return (
    <>
      <div className="flex min-w-0 flex-col">
        <div className="ws-c1-stat-inline">
          <span className="ws-c1-stat-chip">
            <span className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary" aria-hidden="true">
              <Gauge className="h-3.5 w-3.5" />
            </span>
            <span className="font-medium text-text-base">Typst 编译观测</span>
            {statusTag}
          </span>
          {typeof data?.typst_compile?.sample_size === "number" && (
            <span className="ws-c1-stat-chip">
              <span>采样窗口</span>
              <strong>{data.typst_compile.sample_size.toLocaleString("zh-CN")}</strong>
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-[var(--ws-control-height-sm)]"
              disabled={cleanupBusy}
              onClick={() => void handleCleanupPreview()}
            >
              {cleanupBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              清理过期 PDF
            </Button>
            {!hideRefresh && (
              <Button
                size="sm"
                variant="outline"
                className="h-[var(--ws-control-height-sm)]"
                disabled={loading}
                onClick={() => void load()}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                刷新
              </Button>
            )}
          </div>
        </div>

        {data === null ? (
          loading ? (
            <div className="flex min-h-[14rem] flex-col items-center justify-center gap-2.5 py-10 text-sm text-text-tertiary">
              <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
              <span>正在加载 Typst 编译指标…</span>
            </div>
          ) : (
            <div
              role="alert"
              className="flex min-h-[14rem] flex-col items-center justify-center gap-3 py-10 text-center"
            >
              <p className="text-sm text-text-secondary">
                {loadError || "暂无 Typst 编译指标数据"}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-[var(--ws-control-height-sm)]"
                onClick={() => void load()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                重试
              </Button>
            </div>
          )
        ) : (
          <div className="mt-2 flex min-w-0 flex-col gap-5">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
              <section className="flex min-w-0 flex-col gap-3" aria-label="计数与命中率">
                <div className="flex items-center justify-between border-b border-[var(--ws-color-border-secondary)] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-text-base">计数与命中率</h2>
                  </div>
                  <span className="text-xs text-text-tertiary">累计统计</span>
                </div>

                <div className="grid min-h-[4.375rem] grid-cols-1 gap-4 border-b border-[var(--ws-color-border-secondary)] pb-3.5 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-[var(--ws-color-border-secondary)]">
                  <div className="sm:pr-4">
                    <div className="text-xs text-text-tertiary">总编译次数</div>
                    <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text-base">
                      {fmtCount(counts?.total)}
                    </div>
                  </div>
                  <div className="sm:pl-4">
                    <div className="text-xs text-text-tertiary">近期命中率</div>
                    <div className="mt-1 flex items-center gap-3">
                      <span className="font-mono text-2xl font-semibold tabular-nums text-primary">
                        {hitRatePct !== null ? `${hitRatePct}%` : "—"}
                      </span>
                      <div
                        className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--ws-color-surface-3)]"
                        role="progressbar"
                        aria-label="近期缓存命中率"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={hitRatePct ?? 0}
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${hitBarTone}`}
                          style={{ width: `${hitRatePct ?? 0}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                  <MetricLine label="缓存命中" value={fmtCount(counts?.hit)} tone="primary" />
                  <MetricLine label="缓存未命中" value={fmtCount(counts?.miss)} />
                  <MetricLine
                    label="编译失败"
                    value={fmtCount(counts?.fail)}
                    tone={typeof counts?.fail === "number" && counts.fail > 0 ? "error" : "default"}
                  />
                  <MetricLine
                    label="429 限流次数"
                    value={fmtCount(http429)}
                    tone={typeof http429 === "number" && http429 > 0 ? "warning" : "default"}
                  />
                  <MetricLine
                    label="队列 (typst)"
                    value={fmtCount(q?.typst)}
                    tone={typeof q?.typst === "number" && q.typst > 0 ? "warning" : "default"}
                  />
                  <MetricLine
                    label="队列 (celery)"
                    value={fmtCount(q?.celery)}
                    tone={typeof q?.celery === "number" && q.celery > 0 ? "warning" : "default"}
                  />
                </div>
              </section>

              <section className="flex min-w-0 flex-col gap-3" aria-label="耗时分布">
                <div className="flex items-center justify-between border-b border-[var(--ws-color-border-secondary)] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Timer className="h-4 w-4 text-[var(--ws-color-info)]" aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-text-base">耗时分布</h2>
                  </div>
                  <span className="font-mono text-xs text-text-tertiary tabular-nums">
                    样本 {fmtCount(dur?.n)} · 单位 ms
                  </span>
                </div>

                <div className="grid min-h-[4.375rem] grid-cols-2 divide-x divide-[var(--ws-color-border-secondary)] border-b border-[var(--ws-color-border-secondary)] pb-3.5">
                  <div className="pr-4">
                    <div className="text-xs text-text-tertiary">编译 P95 (ms)</div>
                    <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-primary">
                      {fmtMs(dur?.p95)}
                    </div>
                  </div>
                  <div className="pl-4">
                    <div className="text-xs text-text-tertiary">等待 P95 (ms)</div>
                    <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text-base">
                      {fmtMs(waited?.p95)}
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                  <MetricLine label="编译 P50 (ms)" value={fmtMs(dur?.p50)} />
                  <MetricLine label="编译 P90 (ms)" value={fmtMs(dur?.p90)} />
                  <MetricLine label="编译最大耗时 (ms)" value={fmtMs(dur?.max)} />
                  <MetricLine label="等待 P50 (ms)" value={fmtMs(waited?.p50)} />
                  <MetricLine label="等待 P90 (ms)" value={fmtMs(waited?.p90)} />
                  <MetricLine label="等待最大耗时 (ms)" value={fmtMs(waited?.max)} />
                </div>
              </section>
            </div>

            <p className="border-t border-[var(--ws-color-border-secondary)] pt-3 text-xs leading-relaxed text-text-tertiary">
              提示：等待时间高通常意味着并发受限或队列积压；命中率低且耗时高意味着需要优化缓存或资源引用。
            </p>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={cleanupPreview !== null}
        onOpenChange={(open) => {
          if (!open && !executingCleanup) setCleanupPreview(null);
        }}
        title="确认清理过期 PDF"
        description={
          cleanupPreview
            ? `已扫描 ${cleanupPreview.scanned} 个 PDF，发现 ${cleanupPreview.removed} 个${
                cleanupPreview.retentionDays != null
                  ? `超过 ${cleanupPreview.retentionDays} 天且`
                  : ""
              }未被任何笔记引用的过期文件。确认执行永久清理吗？`
            : ""
        }
        confirmText="确认清理"
        variant="destructive"
        loading={executingCleanup}
        onConfirm={handleCleanupExecute}
      />
    </>
  );
};

export default TypstMetricsPanel;
