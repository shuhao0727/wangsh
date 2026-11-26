import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import TypstNoteEditor from "./TypstNoteEditor";
import { typstNotesApi } from "@services";
import type { TypstNote } from "@services";

const AdminTypstEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isCreateMode = id === undefined || id === "new";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState<TypstNote | null>(null);
  const noteRef = useRef<TypstNote | null>(null);

  useEffect(() => {
    noteRef.current = note;
  }, [note]);

  const loadNote = useCallback(async (numericId: number) => {
    const current = noteRef.current;
    if (!current || current.id !== numericId) setLoading(true);
    setLoadError(null);
    try {
      const n = await typstNotesApi.get(numericId);
      setNote(n);
    } catch (e: any) {
      const d = e?.response?.data?.detail;
      const msg = typeof d === "string" ? d : (e?.message || "加载笔记失败");
      setLoadError(msg);
      showMessage.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isCreateMode) {
      setLoading(false);
      setLoadError(null);
      setNote(null);
      return;
    }
    if (!id) return;
    const numericId = Number(id);
    if (!Number.isFinite(numericId)) {
      const msg = "笔记 ID 格式错误，无法加载内容";
      setLoadError(msg);
      setLoading(false);
      showMessage.error(msg);
      return;
    }
    void loadNote(numericId);
  }, [id, isCreateMode, loadNote]);

  if (loading) {
    return (
      <div className="flex flex-1 min-h-0 w-full flex-col items-center justify-center gap-2.5 bg-surface text-sm text-text-secondary">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <span>正在加载 Typst 编辑器…</span>
      </div>
    );
  }

  if (loadError) {
    const numericId = Number(id);
    const canRetry = !isCreateMode && Number.isFinite(numericId);
    return (
      <div className="flex flex-1 min-h-0 w-full items-center justify-center bg-[var(--ws-color-workspace-muted)] p-6">
        <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[color-mix(in_srgb,var(--ws-color-error)_20%,transparent)] bg-error-soft text-destructive">
              <AlertCircle className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-text-base">无法加载 Typst 笔记</h2>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">{loadError}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {canRetry ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void loadNote(numericId)}
                    className="gap-1.5"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    重新加载
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void navigate("/admin/informatics")}
                  className="gap-1.5"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  返回笔记列表
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <TypstNoteEditor
      note={note}
      isCreateMode={isCreateMode}
      onCreated={(created) => {
        setNote(created);
        setLoading(false);
        void navigate(`/admin/informatics/editor/${created.id}`, { replace: true });
      }}
      onBack={() => void navigate("/admin/informatics")}
    />
  );
};

export default AdminTypstEditorPage;
