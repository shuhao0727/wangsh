import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Monitor,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { showMessage } from "@/lib/toast";
import { useWoodlandPreferences } from "@/features/woodland/preferences";
import {
  openLessonsApi,
  type PublicOpenLessonDetail,
  type RelayBatchItem,
} from "@/services/it/openLessons";
import { OPEN_LESSON_IFRAME_SANDBOX, useOpenLessonRelayBridge } from "./openLessonRelayBridge";

const OpenLessonTeacherView: React.FC = () => {
  const { code = "" } = useParams<{ code: string }>();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const { projectionMode, toggleProjection } = useWoodlandPreferences();
  const [detail, setDetail] = useState<PublicOpenLessonDetail | null>(null);
  const [batches, setBatches] = useState<RelayBatchItem[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [frameKey, setFrameKey] = useState(0);
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [busy, setBusy] = useState(false);

  useOpenLessonRelayBridge(iframeRef, detail?.code || code, "teacher", frameKey);

  const loadBatches = useCallback(async (lessonCode: string) => {
    try {
      const data = await openLessonsApi.listBatches(lessonCode);
      setBatches(data.batches);
      setActiveBatchId(data.active_batch_id);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    openLessonsApi
      .getPublicDetail(code)
      .then(async (data) => {
        if (!active) return;
        setDetail(data);
        document.title = `${data.title}（教师端） - WangSh`;
        await loadBatches(data.code);
      })
      .catch((err) => {
        if (!active) return;
        const msg =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          "无法加载教师端页面";
        setError(msg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code, loadBatches]);

  const handleSwitchBatch = async (val: string) => {
    const id = Number(val);
    if (!detail || !id) return;
    setBusy(true);
    try {
      await openLessonsApi.activateBatch(detail.code, id);
      await loadBatches(detail.code);
      setFrameKey((k) => k + 1);
      showMessage.success("已切换当前活跃场次");
    } catch {
      showMessage.error("切换场次失败");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBatch = async () => {
    if (!detail) return;
    const label = newLabel.trim() || `课堂场次 ${batches.length + 1}`;
    setBusy(true);
    try {
      await openLessonsApi.createBatch(detail.code, label, true);
      setNewLabel("");
      setCreatingBatch(false);
      await loadBatches(detail.code);
      setFrameKey((k) => k + 1);
      showMessage.success(`已新开场次「${label}」，学生提交将自动进入新场次`);
    } catch {
      showMessage.error("新建场次失败");
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (!detail) return;
    if (!window.confirm("确定清空当前场次的全部学生提交数据吗？")) return;
    setBusy(true);
    try {
      const res = await openLessonsApi.clearSubmissions(detail.code, activeBatchId ?? undefined);
      await loadBatches(detail.code);
      setFrameKey((k) => k + 1);
      showMessage.success(`已清空 ${res.deleted_count} 条记录`);
    } catch {
      showMessage.error("清空失败");
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (!detail) return;
    try {
      await openLessonsApi.exportBatchCsv(
        detail.code,
        activeBatchId ?? undefined,
        `${detail.title}_数据.csv`,
      );
    } catch {
      showMessage.error("导出 CSV 失败");
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[var(--ws-color-bg)]">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--ws-color-primary)]" />
      </div>
    );
  }

  if (error || !detail || !detail.hosted_teacher_url) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[var(--ws-color-bg)] p-6 text-center">
        <TriangleAlert className="h-10 w-10 text-[var(--ws-color-warning)]" />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-[var(--ws-color-text)]">未找到教师端页面</h1>
          <p className="text-sm text-[var(--ws-color-text-secondary)]">
            {error || "请先在公开课后台上传包含教师端 HTML 的资源包"}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/admin/it-technology/open-lessons">
            <ArrowLeft className="h-4 w-4" />
            前往公开课管理
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      {!toolbarCollapsed ? (
        <header className="ws-dawn-band flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-3 py-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-[var(--ws-color-text)]">
              {detail.title} · 教师端
            </span>
            {batches.length > 0 && activeBatchId !== null && (
              <Select
                value={String(activeBatchId)}
                onValueChange={(v) => void handleSwitchBatch(v)}
                disabled={busy}
              >
                <SelectTrigger className="h-8 w-44 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {batches.map((b) => (
                    <SelectItem key={b.id} value={String(b.id)}>
                      {b.label}（{b.submission_count} 条）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {creatingBatch ? (
              <div className="flex items-center gap-1.5">
                <Input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="如：高一(2)班"
                  className="h-8 w-36 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleCreateBatch();
                  }}
                />
                <Button size="sm" className="h-8 text-xs" disabled={busy} onClick={() => void handleCreateBatch()}>
                  创建
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs"
                  onClick={() => setCreatingBatch(false)}
                >
                  取消
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => setCreatingBatch(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                新开一场
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={projectionMode ? "default" : "outline"}
              className="h-8 text-xs"
              aria-pressed={projectionMode}
              onClick={toggleProjection}
              title={projectionMode ? "关闭教室投影高对比模式" : "开启教室大屏投影高对比模式"}
            >
              <Monitor className="h-3.5 w-3.5" />
              投影模式
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => {
                void loadBatches(detail.code);
                setFrameKey((k) => k + 1);
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
            <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => void handleExport()}>
              <Download className="h-3.5 w-3.5" />
              导出
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs text-[var(--ws-color-error)]"
              disabled={busy}
              onClick={() => void handleClear()}
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空本场
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => setToolbarCollapsed(true)}
              title="收起顶栏（投影全屏）"
            >
              <ChevronUp className="h-4 w-4" />
            </Button>
          </div>
        </header>
      ) : (
        <button
          type="button"
          onClick={() => setToolbarCollapsed(false)}
          className="fixed top-2 right-3 z-30 inline-flex items-center gap-1 rounded-full border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)] shadow-sm hover:text-[var(--ws-color-text)]"
        >
          <ChevronDown className="h-3.5 w-3.5" />
          场次控制
        </button>
      )}

      <div className="min-h-0 flex-1">
        <iframe
          ref={iframeRef}
          key={frameKey}
          src={detail.hosted_teacher_url}
          title={`${detail.title} 教师端`}
          sandbox={OPEN_LESSON_IFRAME_SANDBOX}
          className="h-full w-full border-0 bg-[var(--ws-color-surface)]"
        />
      </div>
    </div>
  );
};

export default OpenLessonTeacherView;
