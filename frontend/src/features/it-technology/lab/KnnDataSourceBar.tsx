import React, { useCallback, useEffect, useRef, useState } from "react";
import { Database, RefreshCw, Upload, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOptionalAuth } from "@hooks/useAuth";
import { knnApi, knnError, type BatchSummary, type FrozenData } from "@/services/knn";
import { showMessage } from "@/lib/toast";
import type { KnnInjectedDataset } from "./types";

interface KnnDataSourceBarProps {
  dataset: KnnInjectedDataset | null;
  onChangeDataset: (next: KnnInjectedDataset | null) => void;
}

function parseFrozenJson(raw: unknown): FrozenData | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.students) || obj.students.length < 4) return null;
  const validStudents: FrozenData["students"] = [];
  for (const item of obj.students) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.label !== "string" || !Array.isArray(row.features)) {
      continue;
    }
    const nums = row.features.map((v) => Number(v));
    if (nums.length < 6 || nums.some((n) => !Number.isFinite(n))) continue;
    validStudents.push({
      id: row.id,
      label: row.label as FrozenData["students"][number]["label"],
      features: nums.slice(0, 6),
    });
  }
  if (validStudents.length < 4) return null;
  return {
    version: Number(obj.version) || 1,
    aId: typeof obj.aId === "string" ? obj.aId : validStudents[0].id,
    students: validStudents,
  };
}

export const KnnDataSourceBar: React.FC<KnnDataSourceBarProps> = ({
  dataset,
  onChangeDataset,
}) => {
  const auth = useOptionalAuth();
  const role = auth?.user?.role_code || "guest";
  const canLoadStaffBatches = Boolean(
    auth?.isAuthenticated &&
      !auth.isLoading &&
      (role === "teacher" || role === "admin" || role === "super_admin"),
  );

  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState<string>("demo");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchFrozenBatches = useCallback(async () => {
    if (!canLoadStaffBatches) return;
    setLoadingList(true);
    try {
      const list = await knnApi.list();
      setBatches(list.filter((b) => Boolean(b.frozen_at)));
    } catch {
      // 教师暂无批次或网络异常时静默保留默认仿真集
      setBatches([]);
    } finally {
      setLoadingList(false);
    }
  }, [canLoadStaffBatches]);

  useEffect(() => {
    if (canLoadStaffBatches) {
      void fetchFrozenBatches();
    } else {
      setBatches([]);
    }
  }, [canLoadStaffBatches, fetchFrozenBatches]);

  const handleSelectBatch = async (val: string) => {
    setSelectedBatchId(val);
    if (val === "demo") {
      onChangeDataset(null);
      return;
    }
    const target = batches.find((b) => b.id === val);
    setLoadingBatch(true);
    try {
      const frozen = await knnApi.frozen(val);
      if (!frozen.students || frozen.students.length < 4) {
        showMessage.warning("该批次样本不足 4 人，已保持内置班级数据");
        return;
      }
      onChangeDataset({
        sourceName: `真实班级：${target?.title || val}（${frozen.students.length}人）`,
        sourceKind: "frozen-api",
        students: frozen.students,
      });
      showMessage.success(`已载入真实班级问卷（${frozen.students.length} 位同学）`);
    } catch (err) {
      showMessage.error(knnError(err));
    } finally {
      setLoadingBatch(false);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseFrozenJson(JSON.parse(text));
      if (!parsed) {
        showMessage.error("JSON 格式不符合课堂冻结数据规范（需含至少 4 名学生的 6 维特征）");
        return;
      }
      setSelectedBatchId("imported");
      onChangeDataset({
        sourceName: `导入课堂 JSON：${file.name.replace(/\.json$/i, "")}（${parsed.students.length}人）`,
        sourceKind: "imported-json",
        students: parsed.students,
      });
      showMessage.success(`已导入 ${parsed.students.length} 位同学的真实问卷数据`);
    } catch {
      showMessage.error("无法读取 JSON 文件，请确认导入的是后台导出的课堂冻结 JSON");
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
      <div className="flex min-w-0 items-center gap-2">
        <Database className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-primary)]" />
        <span className="font-medium text-[var(--ws-color-text)]">班级数据源：</span>
        <span className="truncate font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
          {dataset ? dataset.sourceName : "内置高仿真班级（32人 · 6维问卷）"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {canLoadStaffBatches && (
          <>
            <Select
              value={selectedBatchId === "imported" ? "demo" : selectedBatchId}
              onValueChange={(v) => void handleSelectBatch(v)}
              disabled={loadingBatch || loadingList}
            >
              <SelectTrigger className="h-7 w-48 text-xs">
                <SelectValue placeholder="选择真实已冻结批次" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="demo">内置高仿真班级（32人）</SelectItem>
                {batches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.title}（{b.submitted}人）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => void fetchFrozenBatches()}
              disabled={loadingList}
              title="刷新已冻结班级问卷批次"
            >
              <RefreshCw className={loadingList ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            </Button>
          </>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2.5 text-xs"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="h-3.5 w-3.5" />
          <span>导入课堂 JSON</span>
        </Button>

        {dataset && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => {
              setSelectedBatchId("demo");
              onChangeDataset(null);
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>恢复仿真</span>
          </Button>
        )}
      </div>
    </div>
  );
};
