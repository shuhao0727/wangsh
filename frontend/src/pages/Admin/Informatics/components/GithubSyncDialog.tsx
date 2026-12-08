import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { GitBranch, Loader2, Play, RefreshCw, ShieldAlert } from "lucide-react";
import { showMessage } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  githubSyncApi,
  type GithubSyncRun,
  type GithubSyncSettings,
  type GithubSyncTarget,
  type GithubSyncTaskStatus,
} from "@services";
import {
  resolveMassDeleteConfirmation,
} from "../massDeleteManifest";

type MassDeleteDetailPayload = {
  message?: string;
  pending_delete_paths?: string[];
  confirm_delete_token?: string;
  run_id?: number;
  repo_owner?: string;
  repo_name?: string;
  branch?: string;
};

type GithubSyncDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSyncCompleted: () => void;
};

function getErrorDetail(err: unknown): { message: string; payload?: MassDeleteDetailPayload } {
  const resData = (err as { response?: { data?: unknown } })?.response?.data as
    | { detail?: unknown }
    | undefined;
  const detail = resData?.detail;
  if (typeof detail === "string" && detail.trim()) {
    return { message: detail };
  }
  if (detail && typeof detail === "object") {
    const rec = detail as MassDeleteDetailPayload;
    return {
      message: rec.message || "同步失败",
      payload: rec,
    };
  }
  const msg = (err as { message?: string })?.message;
  return { message: msg || "请求失败" };
}

const GithubSyncDialog: FC<GithubSyncDialogProps> = ({
  open,
  onOpenChange,
  onSyncCompleted,
}) => {
  const [settings, setSettings] = useState<GithubSyncSettings | null>(null);
  const [repoUrl, setRepoUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const [token, setToken] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [intervalHoursInput, setIntervalHoursInput] = useState("48");
  const [forceRecompile, setForceRecompile] = useState(false);

  const [runs, setRuns] = useState<GithubSyncRun[]>([]);
  const [lastRun, setLastRun] = useState<GithubSyncRun | null>(null);
  const [taskStatus, setTaskStatus] = useState<GithubSyncTaskStatus | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [actionError, setActionError] = useState("");

  const pollTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const openRef = useRef(open);
  openRef.current = open;

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  const loadDialogData = useCallback(async () => {
    setLoading(true);
    setActionError("");
    try {
      const [cfg, runList] = await Promise.all([
        githubSyncApi.getSettings(),
        githubSyncApi.listRuns(8),
      ]);
      if (!mountedRef.current) return;
      setSettings(cfg);
      setRepoUrl(cfg.repo_url || "");
      setBranch(cfg.branch || "main");
      setToken("");
      setEnabled(Boolean(cfg.enabled));
      setIntervalHoursInput(String(Math.min(720, Math.max(1, Number(cfg.interval_hours) || 48))));
      setRuns(runList);
      setLastRun(runList[0] ?? null);
    } catch (err) {
      if (!mountedRef.current) return;
      setActionError(getErrorDetail(err).message);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadDialogData();
    } else {
      stopPolling();
      setSyncing(false);
    }
  }, [loadDialogData, open, stopPolling]);

  const hasUnsavedSourceChanges = useMemo(
    () =>
      Boolean(
        (settings &&
          (repoUrl.trim() !== (settings.repo_url || "").trim() ||
            (branch.trim() || "main") !== (settings.branch || "main"))) ||
          token.trim(),
      ),
    [branch, repoUrl, settings, token],
  );

  const massDeleteState = useMemo(
    () =>
      resolveMassDeleteConfirmation({
        lastRun,
        syncSettings: settings,
        syncForm: { repo_url: repoUrl, branch },
        syncTaskStatus: taskStatus,
      }),
    [branch, lastRun, repoUrl, settings, taskStatus],
  );

  const handleSave = async (): Promise<boolean> => {
    if (!repoUrl.trim()) {
      const msg = "请先输入 GitHub 仓库地址";
      setActionError(msg);
      showMessage.warning(msg);
      return false;
    }
    setSaving(true);
    setActionError("");
    const parsedHours = Number.parseInt(intervalHoursInput, 10);
    const clampedHours = Number.isFinite(parsedHours) ? Math.min(720, Math.max(1, parsedHours)) : 48;
    setIntervalHoursInput(String(clampedHours));
    try {
      const next = await githubSyncApi.saveSettings({
        repo_url: repoUrl.trim(),
        branch: branch.trim() || "main",
        token: token.trim() ? token.trim() : undefined,
        enabled,
        interval_hours: clampedHours,
        delete_mode: settings?.delete_mode || "unpublish",
      });
      setSettings(next);
      setRepoUrl(next.repo_url || "");
      setBranch(next.branch || "main");
      setToken("");
      showMessage.success("GitHub 同步配置已保存");
      return true;
    } catch (err) {
      const msg = getErrorDetail(err).message;
      setActionError(msg);
      showMessage.error(msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!repoUrl.trim()) {
      const msg = "请先输入 GitHub 仓库地址";
      setActionError(msg);
      showMessage.warning(msg);
      return;
    }
    if (!token.trim() && !settings?.token_configured) {
      const msg = "请先输入 Access Token 或先保存过 Token";
      setActionError(msg);
      showMessage.warning(msg);
      return;
    }
    setTesting(true);
    setActionError("");
    try {
      const res = await githubSyncApi.testConnection({
        repo_url: repoUrl.trim(),
        branch: branch.trim() || "main",
        token: token.trim() || "__use_saved_token__",
      });
      setSettings((prev) =>
        prev
          ? {
              ...prev,
              last_test_status: "success",
              last_test_message: res.message || "连接成功",
              last_test_at: new Date().toISOString(),
            }
          : prev,
      );
      showMessage.success(res.message || "GitHub 连接成功");
    } catch (err) {
      const msg = getErrorDetail(err).message;
      setActionError(msg);
      showMessage.error(msg);
    } finally {
      setTesting(false);
    }
  };

  const pollTask = useCallback(
    (taskId: string) => {
      const step = async () => {
        if (!mountedRef.current || !openRef.current) return;
        try {
          const st = await githubSyncApi.getTaskStatus(taskId);
          if (!mountedRef.current || !openRef.current) return;
          setTaskStatus(st);
          if (!st.ready) {
            pollTimerRef.current = window.setTimeout(() => void step(), 1200);
            return;
          }
          setSyncing(false);
          const refreshedRuns = await githubSyncApi.listRuns(8);
          if (!mountedRef.current || !openRef.current) return;
          setRuns(refreshedRuns);
          const matchedRun =
            (st.run_id ? refreshedRuns.find((r) => r.id === st.run_id) : null) ??
            refreshedRuns[0] ??
            null;
          setLastRun(
            matchedRun
              ? {
                  ...matchedRun,
                  pending_delete_paths:
                    matchedRun.pending_delete_paths ?? st.pending_delete_paths,
                  confirm_delete_token:
                    matchedRun.confirm_delete_token ?? st.confirm_delete_token,
                }
              : null,
          );
          if (st.successful) {
            showMessage.success("GitHub 讲义同步完成");
            onSyncCompleted();
          } else {
            const msg = st.error || "同步存在未完成项，请查看记录";
            setActionError(msg);
            showMessage.warning(msg);
          }
        } catch (err) {
          if (!mountedRef.current || !openRef.current) return;
          setSyncing(false);
          setActionError(getErrorDetail(err).message);
        }
      };
      void step();
    },
    [onSyncCompleted],
  );

  const runTrigger = async (opts: {
    dryRun?: boolean;
    confirmDeletePaths?: string[];
    confirmDeleteToken?: string;
    confirmDeleteRunId?: number;
    expectedTarget?: GithubSyncTarget;
  }) => {
    stopPolling();
    setSyncing(true);
    setActionError("");
    setTaskStatus(null);
    try {
      const defaultTarget: GithubSyncTarget | undefined =
        settings?.repo_owner && settings?.repo_name
          ? {
              repo_owner: settings.repo_owner,
              repo_name: settings.repo_name,
              branch: settings.branch || "main",
            }
          : undefined;
      const effectiveTarget = opts.expectedTarget ?? defaultTarget;
      const allowMassDelete = Boolean(opts.confirmDeletePaths?.length);
      const run = await githubSyncApi.trigger(
        Boolean(opts.dryRun),
        forceRecompile,
        allowMassDelete,
        opts.confirmDeletePaths,
        opts.confirmDeleteToken,
        effectiveTarget,
        opts.confirmDeleteRunId,
      );
      const taskId =
        run.task_id ||
        (typeof run.status === "string" && run.status.startsWith("queued:")
          ? run.status.split("queued:")[1]
          : "");
      if (taskId) {
        pollTask(taskId);
        return;
      }
      setSyncing(false);
      setLastRun(run);
      const runList = await githubSyncApi.listRuns(8);
      if (!mountedRef.current) return;
      setRuns(runList);
      if (opts.dryRun) {
        showMessage.success(
          `预检完成：新增 ${run.created_count}，更新 ${run.updated_count}，待删 ${run.deleted_count}`,
        );
      } else if (run.status === "success") {
        showMessage.success(
          `同步完成：新增 ${run.created_count}，更新 ${run.updated_count}，删除 ${run.deleted_count}`,
        );
        onSyncCompleted();
      } else {
        const msg = run.error_summary || "同步结束，请查看失败摘要";
        setActionError(msg);
        showMessage.warning(msg);
      }
    } catch (err) {
      setSyncing(false);
      const { message, payload } = getErrorDetail(err);
      setActionError(message);
      if (payload?.pending_delete_paths && payload.run_id) {
        setLastRun({
          id: payload.run_id,
          trigger_type: "manual",
          status: "failed",
          repo_owner: payload.repo_owner || settings?.repo_owner || "",
          repo_name: payload.repo_name || settings?.repo_name || "",
          branch: payload.branch || settings?.branch || "main",
          created_count: 0,
          updated_count: 0,
          deleted_count: 0,
          skipped_count: 0,
          error_summary: payload.message,
          pending_delete_paths: payload.pending_delete_paths,
          confirm_delete_token: payload.confirm_delete_token,
          started_at: new Date().toISOString(),
        });
      }
      void githubSyncApi
        .listRuns(8)
        .then((list) => {
          if (mountedRef.current) setRuns(list);
        })
        .catch(() => {});
      showMessage.error(message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-primary" />
            GitHub 仓库同步控制台
          </DialogTitle>
          <DialogDescription>
            从只读 GitHub 仓库拉取 Typst 讲义与配图并自动编译 PDF（定时任务由 Celery Beat 统一调度）。
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8 text-sm text-text-secondary">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            正在读取同步配置…
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="gh-repo-url">仓库地址</Label>
                <Input
                  id="gh-repo-url"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/2-My-notes"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="gh-branch">同步分支</Label>
                <Input
                  id="gh-branch"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="gh-token">
                  Access Token（{settings?.token_configured ? `已配置 ${settings.token_masked}` : "未配置"}）
                </Label>
                <Input
                  id="gh-token"
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="留空则保持已保存的加密 Token"
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-border-secondary px-3 py-2">
                <div>
                  <div className="text-sm font-medium text-text-base">启用后台定时同步</div>
                  <div className="text-xs text-text-secondary">由 Celery Beat 按间隔拉取仓库</div>
                </div>
                <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="启用定时同步" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="gh-interval">定时间隔（小时）</Label>
                <Input
                  id="gh-interval"
                  type="number"
                  min={1}
                  max={720}
                  value={intervalHoursInput}
                  onChange={(e) => setIntervalHoursInput(e.target.value)}
                  onBlur={() => {
                    const parsed = Number.parseInt(intervalHoursInput, 10);
                    const nextVal = Number.isFinite(parsed) ? Math.min(720, Math.max(1, parsed)) : 48;
                    setIntervalHoursInput(String(nextVal));
                  }}
                />
              </div>
            </div>

            {hasUnsavedSourceChanges ? (
              <div className="rounded-sm border border-border-secondary bg-surface-2 px-3 py-2 text-xs text-text-secondary">
                仓库地址、分支或 Token 有未保存修改，请先点击「保存配置」再执行预览或同步。
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-secondary pt-3">
              <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
                <Checkbox
                  checked={forceRecompile}
                  onCheckedChange={(v) => setForceRecompile(Boolean(v))}
                />
                <span>强制全量重编 PDF（更新字体/模板后勾选）</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleTest} disabled={testing || syncing}>
                  {testing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  测试连接
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleSave} disabled={saving || syncing}>
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  保存配置
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void runTrigger({ dryRun: true })}
                  disabled={syncing || hasUnsavedSourceChanges}
                >
                  预览变更
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void runTrigger({ dryRun: false })}
                  disabled={syncing || hasUnsavedSourceChanges}
                >
                  {syncing ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  立即同步
                </Button>
              </div>
            </div>

            {taskStatus && !taskStatus.ready ? (
              <div className="rounded-md border border-border-secondary bg-surface-2 p-3 text-sm space-y-1">
                <div className="flex items-center justify-between font-medium">
                  <span>{taskStatus.progress_phase || "正在同步"}</span>
                  <span>{taskStatus.progress_percent}%</span>
                </div>
                {taskStatus.progress_current ? (
                  <div className="text-xs text-text-secondary truncate">{taskStatus.progress_current}</div>
                ) : null}
              </div>
            ) : null}

            {actionError ? (
              <div className="rounded-md border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-3 text-xs text-text-base whitespace-pre-wrap">
                {actionError}
              </div>
            ) : null}

            {massDeleteState.pendingDeletePaths && massDeleteState.pendingDeletePaths.length > 0 ? (
              <div className="rounded-md border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-sm font-medium text-text-base">
                  <ShieldAlert className="h-4 w-4 text-[var(--ws-color-warning)]" />
                  检测到超过半数讲义待删除，需二次确认（{massDeleteState.pendingDeletePaths.length} 篇
                  {massDeleteState.targetLabel ? ` · 目标 ${massDeleteState.targetLabel}` : ""}
                  {massDeleteState.runId ? ` · 运行 #${massDeleteState.runId}` : ""}）
                </div>
                <ul className="max-h-32 overflow-y-auto text-xs text-text-secondary list-disc pl-4 space-y-0.5 font-mono">
                  {massDeleteState.pendingDeletePaths.map((p: string) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                {!massDeleteState.targetMatched ? (
                  <div className="text-xs text-text-secondary">
                    当前待删清单的目标仓库/分支或运行记录与当前配置及表单不一致，请先保存配置并重新同步生成最新待删清单。
                  </div>
                ) : !massDeleteState.pendingDeleteToken ? (
                  <div className="text-xs text-text-secondary">
                    当前待删清单缺少确认令牌，请重新同步生成最新待删清单。
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={syncing || hasUnsavedSourceChanges || !massDeleteState.canConfirm}
                  onClick={() =>
                    void runTrigger({
                      dryRun: false,
                      confirmDeletePaths: massDeleteState.pendingDeletePaths,
                      confirmDeleteToken: massDeleteState.pendingDeleteToken,
                      confirmDeleteRunId: massDeleteState.runId,
                      expectedTarget: massDeleteState.runTarget,
                    })
                  }
                >
                  确认执行删除并重新同步
                </Button>
              </div>
            ) : null}

            <div className="space-y-2 border-t border-border-secondary pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">最近同步记录</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => void loadDialogData()} disabled={loading}>
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
              {runs.length === 0 ? (
                <div className="text-xs text-text-tertiary py-2">暂无同步记录</div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {runs.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border-secondary px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge variant={r.status === "success" ? "default" : r.status === "running" ? "secondary" : "destructive"}>
                          {r.status}
                        </Badge>
                        <span className="text-text-base">
                          +{r.created_count} / ~{r.updated_count} / -{r.deleted_count} / 略{r.skipped_count}
                        </span>
                      </div>
                      <span className="text-text-tertiary">
                        {new Date(r.started_at).toLocaleString("zh-CN")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default GithubSyncDialog;
