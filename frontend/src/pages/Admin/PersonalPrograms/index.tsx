import { showMessage } from "@/lib/toast";
import React, { useEffect, useState } from "react";
import { LayoutGrid, ExternalLink, RefreshCw } from "lucide-react";
import { xbkPublicConfigApi } from "@services";
import { AdminPage } from "@/components/Admin";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

const XBK_CAPABILITIES = ["学生选课导入", "统计汇总", "表格导出"] as const;

const AdminPersonalPrograms: React.FC = () => {
  const [xbkEnabled, setXbkEnabled] = useState<boolean | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    void (async () => {
      try {
        const config = await xbkPublicConfigApi.get();
        if (!mounted) return;
        setXbkEnabled(Boolean(config.enabled));
      } catch {
        if (!mounted) return;
        setXbkEnabled(null);
      } finally {
        if (!mounted) return;
        setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadAttempt]);

  const handleToggleXbk = async (nextEnabled: boolean) => {
    if (xbkEnabled === null || loading || saving) return;
    const prev = xbkEnabled;
    setXbkEnabled(nextEnabled);
    setSaving(true);
    try {
      const res = await xbkPublicConfigApi.set(nextEnabled);
      setXbkEnabled(Boolean(res.enabled));
      showMessage.success(res.enabled ? "已开启前台 XBK 入口" : "已关闭前台 XBK 入口");
    } catch (_e) {
      setXbkEnabled(prev);
      showMessage.error("更新失败，请确认已登录管理员账号");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminPage>
      <div className="flex min-w-0 flex-1 flex-col" aria-label="个人程序入口管理">
        {/* C1 去卡片一体化顶部摘要条 */}
        <div className="ws-c1-stat-inline">
          <span className="ws-c1-stat-chip !items-center">
            <span
              className="grid h-6 w-6 place-content-center rounded-sm bg-warning-soft text-warning"
              aria-hidden="true"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </span>
            <span>个人程序</span>
            <strong className="!text-primary">1</strong>
          </span>
          <span className="ws-c1-stat-chip !items-center">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                loading
                  ? "bg-[var(--ws-color-border-strong)]"
                  : xbkEnabled === true
                    ? "bg-success"
                    : xbkEnabled === false
                      ? "bg-[var(--ws-color-border-strong)]"
                      : "bg-warning"
              }`}
              aria-hidden="true"
            />
            <span>前台入口</span>
            <strong
              className={`!font-sans ${
                loading
                  ? "!text-text-secondary"
                  : xbkEnabled === true
                    ? "!text-success"
                    : xbkEnabled === false
                      ? "!text-text-secondary"
                      : "!text-warning"
              }`}
            >
              {loading ? "读取中" : xbkEnabled === true ? "已开启" : xbkEnabled === false ? "已关闭" : "状态未知"}
            </strong>
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height-sm)]"
              disabled={loading}
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              刷新
            </Button>
          </div>
        </div>

        {!loading && xbkEnabled === null && (
          <div
            role="alert"
            className="mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--ws-color-border)] bg-warning-soft px-4 py-2.5 text-sm text-text-base"
          >
            <span>无法读取 XBK 公开设置，入口状态未知。</span>
            <Button
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height-sm)]"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              重试
            </Button>
          </div>
        )}

        {/* 横向工作条目：发丝线直落分区，取消嵌套外框 */}
        <ul className="divide-y divide-[var(--ws-color-border-secondary)] border-b border-[var(--ws-color-border-secondary)]">
          <li className="flex flex-col gap-3.5 px-2 py-4 transition-colors duration-150 hover:bg-[var(--ws-color-hover-bg)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3.5">
              <div
                className="mt-0.5 grid h-9 w-9 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] bg-warning-soft text-warning ring-1 ring-inset ring-[var(--ws-color-border-secondary)]"
                aria-hidden="true"
              >
                <LayoutGrid className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-text-base">校本课 (XBK)</h2>
                  <code className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs text-text-tertiary">
                    /xbk
                  </code>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                  校本课程作业提交与处理系统，面向教务与选课管理场景的独立工作台
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {XBK_CAPABILITIES.map((cap) => (
                    <span
                      key={cap}
                      className="inline-flex h-6 items-center rounded-sm bg-[var(--ws-color-surface-2)] px-2 text-xs text-text-secondary"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 sm:justify-end">
              <div className="flex items-center gap-2">
                <Switch
                  aria-label="校本课 (XBK)启用状态"
                  checked={xbkEnabled === true}
                  disabled={loading || saving || xbkEnabled === null}
                  onCheckedChange={(checked) => void handleToggleXbk(checked)}
                />
                <span
                  className={
                    xbkEnabled === true
                      ? "min-w-[2.5rem] text-xs font-medium text-primary"
                      : "min-w-[2.5rem] text-xs text-text-tertiary"
                  }
                >
                  {xbkEnabled === null ? (loading ? "读取中" : "未知") : xbkEnabled ? "已启用" : "已禁用"}
                </span>
              </div>
              <span
                className="hidden h-4 w-px bg-[var(--ws-color-border-secondary)] sm:block"
                aria-hidden="true"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-[var(--ws-control-height-sm)]"
                onClick={() => window.open("/xbk", "_blank", "noopener,noreferrer")}
              >
                打开
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </li>
        </ul>
      </div>
    </AdminPage>
  );
};

export default AdminPersonalPrograms;
