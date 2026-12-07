import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ClipboardList, Copy, Download, ExternalLink, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import useAuth from "@/hooks/useAuth";
import { useKnnBatches, useKnnDetail } from "@/hooks/queries/useKnnQuery";
import { queryKeys } from "@/hooks/queries/queryKeys";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import { downloadKnn, knnApi, knnError, PHASE_LABELS, timeText, type BatchConfig, type BatchDetail, type BatchSummary, type FrozenData } from "@/services/knn";
import { BatchEditor } from "./BatchEditor";
import { FreezeDialog, HistoryDialog } from "./DataDialogs";
import { RosterPanel } from "./RosterPanel";
import { ConfirmDialog } from "@/components/Common/ConfirmDialog";
import EmptyState from "@/components/Common/EmptyState";

export default function KnnManager({ onBack, backLabel = "IT 应用" }: { onBack: () => void; backLabel?: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const batches = useKnnBatches(user?.id);
  const id = params.get("batch") ?? "";
  const detail = useKnnDetail(user?.id, id);
  const [editor, setEditor] = useState<"new" | "edit" | null>(null);
  const [freezing, setFreezing] = useState(false);
  const [history, setHistory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // 待删除的批次：草稿/待开始/已结束可删，采集中不可删。
  const [removing, setRemoving] = useState<BatchSummary | null>(null);
  const batch = detail.data;

  const selectBatch = (next: string) => setParams(previous => {
    const updated = new URLSearchParams(previous);
    updated.set("view", "knn"); updated.set("batch", next);
    return updated;
  }, { replace: true });
  const openList = () => setParams(previous => {
    const updated = new URLSearchParams(previous);
    updated.set("view", "knn"); updated.delete("batch");
    return updated;
  }, { replace: true });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.knn.staff(user?.id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.knn.publicList() }),
    ]);
  };
  const accept = async (data: BatchDetail) => {
    queryClient.setQueryData(queryKeys.knn.detail(user?.id, data.id), data);
    await refresh();
  };
  const save = async (body: BatchConfig) => {
    const saved = editor === "edit" && batch ? await knnApi.update(batch.id, body) : await knnApi.create(body);
    selectBatch(saved.id);
    await accept(saved);
    showMessage.success(editor === "edit" ? "批次已更新" : "采集草稿已创建");
  };
  const operate = async (operation: () => Promise<unknown>, success: string) => {
    setBusy(true); setError("");
    try { await operation(); showMessage.success(success); return true; }
    catch (reason) { setError(knnError(reason)); return false; }
    finally { setBusy(false); }
  };
  const changeState = (action: "start" | "schedule" | "close") => {
    if (!batch) return;
    void operate(async () => accept(await knnApi.state(batch.id, action)), action === "close" ? "本次收集已结束" : action === "start" ? "已开始收集" : "已按设置时间开放");
  };
  const refill = (numbers: string[], allowed: boolean) => operate(async () => {
    if (!batch) return;
    await accept(await knnApi.refill(batch.id, numbers, allowed));
  }, allowed ? `已允许 ${numbers.length} 人重填一次` : "已撤销重填权限");
  const downloadFrozen = (data: FrozenData) => downloadKnn(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }), `knn-${id}.json`);
  const freeze = async (studentNo?: string) => {
    if (!batch) return;
    const data = await knnApi.freeze(batch.id, studentNo);
    await refresh(); downloadFrozen(data); showMessage.success("课堂数据已冻结");
  };
  const remove = async () => {
    if (!removing) return;
    const target = removing;
    const done = await operate(async () => {
      await knnApi.remove(target.id);
      if (id === target.id) openList();
      await refresh();
    }, "批次已删除");
    if (done) setRemoving(null);
  };
  const copyLink = async () => {
    const ok = await copyTextSafe(`${window.location.origin}/games/knn/${id}`);
    if (ok) {
      showMessage.success("学生填写链接已复制");
    } else {
      showMessage.warning("复制失败，请打开学生入口后复制地址栏链接。");
    }
  };

  const formatShortTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return timeText(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const openCount = (batches.data ?? []).filter((b) => b.phase === "open").length;
  const totalSubmitted = (batches.data ?? []).reduce((sum, b) => sum + (b.submitted || 0), 0);

  return <div className="ws-embedded-controls flex h-full min-h-0 min-w-0 flex-1 flex-col text-text-base">
    <header className="mb-3.5 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="sm"
          className="h-[var(--ws-control-height-sm)] px-2 text-text-secondary hover:text-text-base"
          onClick={id ? openList : onBack}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {id ? "返回批次列表" : backLabel}
        </Button>
        <span className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" aria-hidden="true" />
        <h2 className="truncate text-sm font-medium text-text-base">KNN 运动习惯采集</h2>
      </div>
      {!id && (
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="h-[var(--ws-control-height-sm)]">
            <Link to="/games/knn" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />打开前台学生页
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-[var(--ws-control-height-sm)]"
            disabled={busy || batches.isFetching}
            onClick={() => void refresh()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${batches.isFetching ? "animate-spin" : ""}`} aria-hidden="true" />刷新
          </Button>
          <Button size="sm" className="h-[var(--ws-control-height-sm)]" onClick={() => setEditor("new")} disabled={busy}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />新建批次
          </Button>
        </div>
      )}
    </header>
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
    {batches.isPending ? (
      <div role="status" className="flex flex-1 items-center justify-center gap-2 py-14 text-sm text-text-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
        正在读取采集批次…
      </div>
    ) : batches.isError ?
      <div role="alert" className="space-y-3 py-12 text-center"><p className="text-sm text-error">{knnError(batches.error)}</p><Button variant="outline" size="sm" onClick={() => void batches.refetch()}>重试</Button></div> :
      !batches.data.length ? <div className="flex flex-1 items-center justify-center py-16"><EmptyState description="还没有采集批次" action={<Button variant="outline" size="sm" onClick={() => setEditor("new")}>创建第一个批次</Button>} /></div> : !id ?
        <>
          <div className="ws-c1-stat-inline shrink-0">
            <span className="ws-c1-stat-chip items-center!">
              <span className="grid h-6 w-6 place-content-center rounded-sm bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]" aria-hidden="true">
                <ClipboardList className="h-3.5 w-3.5" />
              </span>
              <span>采集批次</span>
              <strong className="text-primary!">{batches.data.length}</strong>
            </span>
            <span className="ws-c1-stat-chip items-center!">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
              <span>收集中</span>
              <strong>{openCount}</strong>
            </span>
            <span className="ws-c1-stat-chip items-center!">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-indigo)]" aria-hidden="true" />
              <span>累计提交</span>
              <strong>{totalSubmitted}</strong>
            </span>
          </div>
          <BatchList
            batches={batches.data}
            busy={busy}
            formatTime={formatShortTime}
            onOpen={selectBatch}
            onExport={item => void operate(async () => downloadKnn(await knnApi.csv(item.id), `knn-${item.id}.csv`), "CSV 已导出")}
            onRemove={setRemoving}
          />
        </> : <>
        {detail.isPending ? (
          <div role="status" className="flex flex-1 items-center justify-center gap-2 py-14 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            正在读取名单…
          </div>
        ) : detail.isError ?
          <div role="alert" className="space-y-3 py-12 text-center"><p className="text-sm text-error">{knnError(detail.error)}</p><Button variant="outline" size="sm" onClick={() => void detail.refetch()}>重试</Button></div> : batch &&
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex shrink-0 flex-wrap items-start justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-medium text-text-base">{batch.title}</h3>
                  <Badge variant={batch.phase === "open" ? "success" : batch.phase === "scheduled" ? "info" : batch.phase === "draft" ? "warning" : "neutral"} className="gap-1.5">
                    {batch.phase === "open" ? <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" /> : null}
                    {PHASE_LABELS[batch.phase]}
                  </Badge>
                </div>
                <p className="mt-1 font-mono text-xs leading-5 text-text-tertiary tabular-nums">
                  {timeText(batch.starts_at)} — {timeText(batch.ends_at)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" className="h-[var(--ws-control-height-sm)]" disabled={busy} onClick={() => setEditor("edit")}>编辑设置</Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-[var(--ws-control-height-sm)] text-destructive hover:bg-error-soft hover:text-destructive"
                  disabled={busy || batch.phase === "open"}
                  title={batch.phase === "open" ? "采集中不能删除，请先结束收集" : undefined}
                  onClick={() => setRemoving(batch)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />删除批次
                </Button>
                {batch.phase !== "open" && (
                  <Button size="sm" variant="outline" className="h-[var(--ws-control-height-sm)]" disabled={busy} onClick={() => changeState("schedule")}>
                    {batch.state === "closed" ? "按时间重新开放" : "按时开放"}
                  </Button>
                )}
                {batch.phase !== "open" ? (
                  <Button size="sm" className="h-[var(--ws-control-height-sm)]" disabled={busy} onClick={() => changeState("start")}>立即开始</Button>
                ) : (
                  <Button size="sm" variant="outline" className="h-[var(--ws-control-height-sm)]" disabled={busy} onClick={() => changeState("close")}>结束收集</Button>
                )}
              </div>
            </div>
            <div className="ws-c1-stat-inline mb-0! shrink-0 py-3!">
              <span className="ws-c1-stat-chip items-center!">
                <span>应填</span>
                <strong>{batch.expected}</strong>
              </span>
              <span className="ws-c1-stat-chip items-center!">
                <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                <span>已填</span>
                <strong className="text-primary!">{batch.submitted}</strong>
              </span>
              <span className="ws-c1-stat-chip items-center!">
                <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
                <span>未填</span>
                <strong>{batch.missing}</strong>
              </span>
              <span className="ws-c1-stat-chip items-center!">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-info)]" aria-hidden="true" />
                <span>待重填</span>
                <strong>{batch.pending_refill}</strong>
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <Button variant="ghost" size="sm" className="h-[var(--ws-control-height-sm)]" onClick={() => void copyLink()}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />复制填写链接
                </Button>
                <Button asChild variant="ghost" size="sm" className="h-[var(--ws-control-height-sm)]">
                  <Link to={`/games/knn/${id}`} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />学生入口
                  </Link>
                </Button>
              </div>
            </div>
            {error && <div role="alert" className="mt-3 flex shrink-0 items-start justify-between gap-3 rounded-sm border border-[var(--ws-color-error-light)] bg-error-soft px-4 py-2.5 text-sm text-error"><p>{error}</p><Button variant="ghost" size="sm" className="h-[var(--ws-control-height-sm)]" onClick={() => setError("")}>收起</Button></div>}
            {batch.missing > 0 && <details className="shrink-0 border-b border-[var(--ws-color-border-secondary)] py-3"><summary className="cursor-pointer text-sm text-text-secondary">未提交学号 · <span className="font-mono tabular-nums">{batch.missing}</span> 人</summary><div className="mt-2.5 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">{batch.rows.filter(row => !row.current_revision).map(row => <span key={row.student_no} className="min-w-8 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-center font-mono text-xs text-text-secondary tabular-nums">{row.student_no}</span>)}</div></details>}
            <RosterPanel key={batch.id} batch={batch} busy={busy} onRefill={refill} onHistory={setHistory} />
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] pt-3">
              <span className="font-mono text-xs text-text-secondary tabular-nums">{batch.frozen_at ? `课堂数据已冻结 · ${formatShortTime(batch.frozen_at)}` : "课堂数据尚未冻结"}</span>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" className="h-[var(--ws-control-height-sm)]" disabled={busy} onClick={() => void operate(async () => downloadKnn(await knnApi.csv(id), `knn-${id}.csv`), "CSV 已导出")}><Download className="h-3.5 w-3.5" aria-hidden="true" />导出 CSV</Button>
                {batch.frozen_at ? <Button size="sm" variant="outline" className="h-[var(--ws-control-height-sm)]" disabled={busy} onClick={() => void operate(async () => downloadFrozen(await knnApi.frozen(id)), "课堂 JSON 已下载")}>下载课堂 JSON</Button> : <Button size="sm" variant="outline" className="h-[var(--ws-control-height-sm)]" disabled={busy || batch.submitted < 4} title={batch.submitted < 4 ? "至少收集 4 份答案后可冻结" : undefined} onClick={() => setFreezing(true)}>冻结课堂数据</Button>}
              </div>
            </div>
          </div>}
      </>}
    </div>
    {editor && <BatchEditor key={editor === "edit" ? batch?.id : "new"} batch={editor === "edit" ? batch : undefined} onClose={() => setEditor(null)} onSave={save} />}
    {freezing && batch && <FreezeDialog batch={batch} onClose={() => setFreezing(false)} onFreeze={freeze} />}
    <ConfirmDialog
      open={Boolean(removing)}
      onOpenChange={next => { if (!next) setRemoving(null); }}
      title="删除采集批次"
      description={removing ? `将删除「${removing.title}」及其 ${removing.submitted} 份提交记录，且无法恢复。建议先导出 CSV 再删除。` : ""}
      confirmText="确认删除"
      variant="destructive"
      loading={busy}
      onConfirm={remove}
    />
    {history && batch && <HistoryDialog key={`${batch.id}-${history}`} batchId={batch.id} studentNo={history} onClose={() => setHistory("")} />}
  </div>;
}

/** 历次采集批次列表：每行可进入详情或直接导出素材。 */
function formatTimeRange(startIso: string, endIso: string, formatTime: (iso: string) => string): string {
  const start = formatTime(startIso);
  const end = formatTime(endIso);
  const yearPrefix = start.slice(0, 5);
  const compactEnd = yearPrefix.endsWith("-") && end.startsWith(yearPrefix) ? end.slice(5) : end;
  return `${start} ~ ${compactEnd}`;
}

function BatchList({ batches, busy, formatTime, onOpen, onExport, onRemove }: {
  batches: BatchSummary[]; busy: boolean;
  formatTime: (iso: string) => string;
  onOpen: (id: string) => void; onExport: (item: BatchSummary) => void;
  onRemove: (item: BatchSummary) => void;
}) {
  return <div className="min-h-0 flex-1 overflow-auto">
    <table className="w-full min-w-[52rem] border-collapse text-left text-sm">
      <thead className="sticky top-0 z-10 border-y border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] text-xs text-text-secondary">
        <tr>
          <th className="px-3.5 py-2.5 font-medium">批次</th>
          <th className="w-24 whitespace-nowrap px-3.5 py-2.5 font-medium">状态</th>
          <th className="w-40 whitespace-nowrap px-3.5 py-2.5 font-medium">完成进度</th>
          <th className="w-[15rem] whitespace-nowrap px-3.5 py-2.5 font-medium">采集时间</th>
          <th className="w-[15.5rem] whitespace-nowrap px-3.5 py-2.5 text-right font-medium">操作</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
        {batches.map(item => {
          const pct = item.expected > 0 ? Math.min(100, Math.round((item.submitted / item.expected) * 100)) : 0;
          const fullRange = `${formatTime(item.starts_at)} ~ ${formatTime(item.ends_at)}`;
          return <tr key={item.id} className="transition-colors hover:bg-[var(--ws-table-row-hover)]">
            <td className="px-3.5 py-2.5">
              <button type="button" onClick={() => onOpen(item.id)} className="text-left font-medium text-text-base transition-colors hover:text-primary">{item.title}</button>
            </td>
            <td className="whitespace-nowrap px-3.5 py-2.5">
              <Badge variant={item.phase === "open" ? "success" : item.phase === "scheduled" ? "info" : item.phase === "draft" ? "warning" : "neutral"} className="gap-1.5">
                {item.phase === "open" ? <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" /> : null}
                {PHASE_LABELS[item.phase]}
              </Badge>
            </td>
            <td className="whitespace-nowrap px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="min-w-[3.75rem] font-mono text-xs tabular-nums">
                  <strong className="font-medium text-primary">{item.submitted}</strong>
                  <span className="text-text-tertiary"> / {item.expected}</span>
                </span>
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--ws-color-surface-3)]" aria-hidden="true">
                  <div
                    className={`h-full rounded-full transition-all ${pct >= 75 ? "bg-success" : pct > 0 ? "bg-primary" : "bg-transparent"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </td>
            <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-text-tertiary tabular-nums" title={fullRange}>
              {formatTimeRange(item.starts_at, item.ends_at, formatTime)}
            </td>
            <td className="whitespace-nowrap px-3.5 py-2.5">
              <div className="flex flex-nowrap items-center justify-end gap-1">
                <Button variant="ghost" size="sm" className="h-[var(--ws-control-height-sm)] whitespace-nowrap px-2 text-primary hover:bg-primary-soft hover:text-primary" onClick={() => onOpen(item.id)}>查看详情</Button>
                <Button variant="ghost" size="sm" className="h-[var(--ws-control-height-sm)] whitespace-nowrap px-2 text-text-secondary hover:text-text-base" disabled={busy || item.submitted === 0} title={item.submitted === 0 ? "该批次还没有提交记录" : undefined} onClick={() => onExport(item)}>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />导出 CSV
                </Button>
                <Button variant="ghost" size="sm" className="h-[var(--ws-control-height-sm)] whitespace-nowrap px-2 text-text-secondary hover:bg-error-soft hover:text-destructive" disabled={busy || item.phase === "open"} title={item.phase === "open" ? "采集中不能删除，请先结束收集" : undefined} onClick={() => onRemove(item)}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />删除
                </Button>
              </div>
            </td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}
