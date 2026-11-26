import { useState } from "react";
import { Search, X } from "lucide-react";
import { AdminFilterBar } from "@/components/Admin";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { timeText, type BatchDetail } from "@/services/knn";

type Filter = "all" | "submitted" | "missing" | "refill";

const LABEL_PILLS: Record<string, string> = {
  "球类对抗": "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]",
  "力量类": "bg-warning-soft text-warning",
  "耐力类": "bg-success-soft text-success",
  "技巧类": "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]",
};

export function RosterPanel({ batch, busy, onRefill, onHistory }: {
  batch: BatchDetail;
  busy: boolean;
  onRefill: (numbers: string[], allowed: boolean) => Promise<boolean>;
  onHistory: (number: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const rows = batch.rows.filter(row => row.student_no.toLowerCase().includes(search.trim().toLowerCase()) &&
    (filter === "all" || (filter === "submitted" && row.current_revision > 0) ||
      (filter === "missing" && row.current_revision === 0) || (filter === "refill" && row.refill_allowed)));
  const selectable = rows.filter(row => row.current_revision > 0).map(row => row.student_no);
  const selectedNumbers = selected.filter(number => batch.rows.some(row => row.student_no === number && row.current_revision > 0));
  const allSelected = selectable.length > 0 && selectable.every(n => selectedNumbers.includes(n));
  const someSelected = selectedNumbers.length > 0 && !allSelected;
  const toggle = (number: string, checked: boolean) => setSelected(previous => checked ? [...new Set([...previous, number])] : previous.filter(n => n !== number));
  const bulk = async (allowed: boolean) => { if (await onRefill(selectedNumbers, allowed)) setSelected([]); };

  return <section aria-label="学生提交名单" className="flex min-h-0 min-w-0 flex-1 flex-col">
    <AdminFilterBar className="!mb-0 shrink-0 gap-2.5 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-44">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" />
          <Input
            aria-label="搜索学号"
            placeholder="搜索学号"
            value={search}
            onChange={e => { setSearch(e.target.value); setSelected([]); }}
            className={
              search
                ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm"
                : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm"
            }
          />
          {search ? (
            <button
              type="button"
              aria-label="清空学号搜索"
              onClick={() => { setSearch(""); setSelected([]); }}
              className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <Select value={filter} onValueChange={value => { setFilter(value as Filter); setSelected([]); }}>
          <SelectTrigger aria-label="提交状态" className="h-[var(--ws-control-height)] w-32 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">全部学号</SelectItem><SelectItem value="submitted">已提交</SelectItem><SelectItem value="missing">未提交</SelectItem><SelectItem value="refill">可重填</SelectItem></SelectContent>
        </Select>
        <span className="font-mono text-xs text-text-tertiary tabular-nums">{rows.length} 人</span>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {selectedNumbers.length > 0 && <span className="font-mono text-xs text-text-secondary tabular-nums">已选 {selectedNumbers.length} 人</span>}
        <Button variant="outline" className="h-[var(--ws-control-height)]" disabled={busy || !selectedNumbers.length} onClick={() => void bulk(true)}>允许重填</Button>
        <Button variant="ghost" className="h-[var(--ws-control-height)]" disabled={busy || !selectedNumbers.length} onClick={() => void bulk(false)}>撤销重填</Button>
      </div>
    </AdminFilterBar>
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[43.75rem] border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 border-y border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] text-xs text-text-secondary">
          <tr>
            <th className="w-10 px-3.5 py-2.5">
              <Checkbox
                aria-label="全选当前列表已提交学生"
                disabled={busy || !selectable.length}
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={checked => setSelected(checked === true ? selectable : [])}
              />
            </th>
            <th className="px-3 py-2.5 font-semibold">学号</th><th className="px-3 py-2.5 font-semibold">状态</th><th className="px-3 py-2.5 font-semibold">运动意向</th><th className="px-3 py-2.5 font-semibold">提交时间</th><th className="px-3.5 py-2.5 text-right font-semibold">操作</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
          {rows.map(row => <tr key={row.student_no} className="transition-colors hover:bg-[var(--ws-table-row-hover)]">
            <td className="px-3.5 py-2.5">
              <Checkbox
                aria-label={`选择学号 ${row.student_no}`}
                checked={selectedNumbers.includes(row.student_no)}
                disabled={busy || !row.current_revision}
                onCheckedChange={checked => toggle(row.student_no, checked === true)}
              />
            </td>
            <td className="px-3 py-2.5 font-mono font-medium tabular-nums">{row.student_no}</td>
            <td className="px-3 py-2.5">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    row.refill_allowed ? "bg-[var(--ws-color-info)]" : row.answer ? "bg-success" : "bg-[var(--ws-color-border-strong)]"
                  }`}
                  aria-hidden="true"
                />
                <span className={row.refill_allowed ? "font-medium text-primary" : row.answer ? "text-text-base" : "text-text-tertiary"}>
                  {row.refill_allowed ? "可重填" : row.answer ? "已提交" : "未提交"}
                </span>
              </span>
              {row.current_revision > 1 && <span className="ml-2 font-mono text-xs text-text-tertiary tabular-nums">第 {row.current_revision} 次</span>}
            </td>
            <td className="px-3 py-2.5">
              {row.answer?.label ? (
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${LABEL_PILLS[row.answer.label] ?? "bg-[var(--ws-color-surface-2)] text-text-secondary"}`}>
                  {row.answer.label}
                </span>
              ) : (
                <span className="text-text-tertiary">—</span>
              )}
            </td>
            <td className="px-3 py-2.5 font-mono text-xs text-text-tertiary tabular-nums">{row.answer ? timeText(row.answer.submitted_at) : "—"}</td>
            <td className="px-3.5 py-2 text-right">{row.answer ? <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" className="h-[var(--ws-control-height-sm)] text-primary hover:bg-primary-soft hover:text-primary" onClick={() => onHistory(row.student_no)}>查看</Button><Button size="sm" variant="ghost" className="h-[var(--ws-control-height-sm)]" disabled={busy} onClick={() => void onRefill([row.student_no], !row.refill_allowed)}>{row.refill_allowed ? "撤销重填" : "允许重填"}</Button></div> : <span className="text-xs text-text-tertiary">等待填写</span>}</td>
          </tr>)}
          {!rows.length && <tr><td colSpan={6} className="py-12 text-center text-sm text-text-secondary">没有匹配的学号</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
