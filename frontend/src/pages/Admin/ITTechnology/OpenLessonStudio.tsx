/**
 * OpenLessonStudio — 公开课资源包双窗联调与 AI 局部排错工作台
 *
 * 路由: /admin/it-technology/open-lessons/:id/studio
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { AdminPage } from "@/components/Admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import { useEventSource } from "@/hooks/useEventSource";
import {
  OPEN_LESSON_IFRAME_SANDBOX,
  useOpenLessonRelayBridge,
} from "@/pages/ITTechnology/openLessonRelayBridge";
import {
  openLessonsApi,
  type LessonFilesResponse,
  type OpenLessonBindableAgent,
  type OpenLessonItem,
  type RelayBatchItem,
  type RelaySubmissionItem,
  type StudioDebugResponse,
} from "@/services/it/openLessons";

const NONE_VALUE = "__none__";

const extractError = (err: unknown, fallback: string): string => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
  return fallback;
};

const OpenLessonStudio: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const lessonId = Number(id || 0);
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const studentIframeRef = useRef<HTMLIFrameElement | null>(null);
  const teacherIframeRef = useRef<HTMLIFrameElement | null>(null);

  const [lesson, setLesson] = useState<OpenLessonItem | null>(null);
  const [filesInfo, setFilesInfo] = useState<LessonFilesResponse | null>(null);
  const [agents, setAgents] = useState<OpenLessonBindableAgent[]>([]);
  const [batches, setBatches] = useState<RelayBatchItem[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<number | null>(null);
  const [submissions, setSubmissions] = useState<RelaySubmissionItem[]>([]);
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [previewTick, setPreviewTick] = useState(0);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useOpenLessonRelayBridge(studentIframeRef, lesson?.code, "student", previewTick);
  useOpenLessonRelayBridge(teacherIframeRef, lesson?.code, "teacher", previewTick);

  // Batch creation
  const [newBatchLabel, setNewBatchLabel] = useState("");
  const [showNewBatch, setShowNewBatch] = useState(false);

  // Right panel mode
  const [rightTab, setRightTab] = useState<"ai" | "code">("ai");

  // AI Debug state
  const [debugAgentId, setDebugAgentId] = useState<string>("");
  const [instruction, setInstruction] = useState("");
  const [consoleLogs, setConsoleLogs] = useState("");
  const [debugResult, setDebugResult] = useState<StudioDebugResponse | null>(null);

  // Code editor state
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [fileContent, setFileContent] = useState<string>("");
  const [fileLoading, setFileLoading] = useState(false);

  const refreshSubmissions = useCallback(async (code: string) => {
    try {
      const [bData, sData] = await Promise.all([
        openLessonsApi.listBatches(code),
        openLessonsApi.listSubmissions(code),
      ]);
      setBatches(bData.batches);
      setActiveBatchId(bData.active_batch_id);
      setSubmissions(sData.items);
    } catch {
      // ignore
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!lessonId) return;
    setLoading(true);
    try {
      const [catalog, agentList, fInfo] = await Promise.all([
        openLessonsApi.getAdminCatalog(),
        openLessonsApi.listBindableAgents(),
        openLessonsApi.listFiles(lessonId),
      ]);
      const found = catalog.lessons.find((l) => l.id === lessonId) || null;
      setLesson(found);
      setAgents(agentList);
      setFilesInfo(fInfo);
      if (agentList.length > 0) {
        setDebugAgentId((prev) => prev || String(agentList[0].id));
      }
      if (fInfo.student_entry) {
        setSelectedFile((prev) => prev || fInfo.student_entry || "");
      }
      if (found) {
        await refreshSubmissions(found.code);
      }
    } catch (err) {
      showMessage.error(extractError(err, "加载公开课工作台失败"));
    } finally {
      setLoading(false);
    }
  }, [lessonId, refreshSubmissions]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Subscribe to live relay SSE so teacher sees real-time pushes in Studio
  const handleRelayEvent = useCallback(
    (parsed: { type?: string; item?: RelaySubmissionItem; batch_label?: string }) => {
      if (!lesson?.code) return;
      const ts = new Date().toLocaleTimeString();
      if (parsed.type === "submission") {
        setEventLog((prev) => [`[${ts}] 收到提交：${parsed.item?.student_name || "匿名"}`, ...prev].slice(0, 20));
        void refreshSubmissions(lesson.code);
      } else if (parsed.type === "state") {
        setEventLog((prev) => [`[${ts}] 状态已广播更新`, ...prev].slice(0, 20));
      } else if (parsed.type === "cleared") {
        setEventLog((prev) => [`[${ts}] 当前场次数据已清空`, ...prev].slice(0, 20));
        void refreshSubmissions(lesson.code);
      } else if (parsed.type === "batch_changed") {
        setEventLog((prev) => [`[${ts}] 切换场次：${parsed.batch_label || ""}`, ...prev].slice(0, 20));
        void refreshSubmissions(lesson.code);
      }
    },
    [lesson?.code, refreshSubmissions],
  );

  useEventSource<{ type?: string; item?: RelaySubmissionItem; batch_label?: string }>({
    url: lesson?.code
      ? `/api/v1/it/open-lessons/relay/${encodeURIComponent(lesson.code)}/events`
      : null,
    enabled: Boolean(lesson?.code),
    onMessage: handleRelayEvent,
  });

  // Load selected file content when in code tab
  const selectedFileEditable = Boolean(
    selectedFile && filesInfo?.files.some((f) => f.path === selectedFile && f.editable),
  );
  useEffect(() => {
    if (rightTab !== "code" || !selectedFile || !lessonId || !filesInfo?.package_version || !selectedFileEditable) {
      return;
    }
    let active = true;
    setFileLoading(true);
    openLessonsApi
      .readFile(lessonId, selectedFile)
      .then((res) => {
        if (active) setFileContent(res.content);
      })
      .catch((err) => {
        if (active) showMessage.error(extractError(err, "读取源码失败"));
      })
      .finally(() => {
        if (active) setFileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [rightTab, selectedFile, selectedFileEditable, lessonId, filesInfo?.package_version, previewTick]);

  const htmlFiles = useMemo(
    () => (filesInfo?.files || []).filter((f) => f.is_html).map((f) => f.path),
    [filesInfo],
  );
  const editableFiles = useMemo(
    () => (filesInfo?.files || []).filter((f) => f.editable).map((f) => f.path),
    [filesInfo],
  );

  const studentPreviewUrl = useMemo(() => {
    const url = lesson?.hosted_student_url;
    if (!url) return null;
    return `${url}${url.includes("?") ? "&" : "?"}t=${previewTick}`;
  }, [lesson?.hosted_student_url, previewTick]);

  const teacherPreviewUrl = useMemo(() => {
    const url = lesson?.hosted_teacher_url;
    if (!url) return null;
    return `${url}${url.includes("?") ? "&" : "?"}t=${previewTick}`;
  }, [lesson?.hosted_teacher_url, previewTick]);

  const handleUploadZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !lessonId) return;
    setBusy("upload");
    try {
      const res = await openLessonsApi.uploadPackage(lessonId, file);
      setLesson(res.lesson);
      const nextFiles = await openLessonsApi.listFiles(lessonId);
      const editablePaths = nextFiles.files.filter((f) => f.editable).map((f) => f.path);
      setFilesInfo(nextFiles);
      setSelectedFile((prev) =>
        prev && editablePaths.includes(prev)
          ? prev
          : res.lesson.student_entry && editablePaths.includes(res.lesson.student_entry)
            ? res.lesson.student_entry
            : editablePaths[0] || "",
      );
      setDebugResult(null);
      setPreviewTick((t) => t + 1);
      showMessage.success(`资源包上传成功（v${res.lesson.package_version}，共 ${res.files.length} 个文件）`);
    } catch (err) {
      showMessage.error(extractError(err, "上传资源包失败"));
    } finally {
      setBusy(null);
    }
  };

  const handleUpdateConfig = async (patch: Parameters<typeof openLessonsApi.updateLesson>[1], okMsg: string) => {
    if (!lessonId) return;
    setBusy("config");
    try {
      const updated = await openLessonsApi.updateLesson(lessonId, patch);
      setLesson(updated);
      setPreviewTick((t) => t + 1);
      showMessage.success(okMsg);
    } catch (err) {
      showMessage.error(extractError(err, "更新配置失败"));
    } finally {
      setBusy(null);
    }
  };

  const handleCopyPrompt = async () => {
    if (!filesInfo?.relay_prompt) return;
    const ok = await copyTextSafe(filesInfo.relay_prompt);
    if (!ok) {
      showMessage.error("复制失败");
      return;
    }
    setCopiedPrompt(true);
    showMessage.success("已复制中转接口提示词，可直接粘贴给外部 AI 写课件");
    window.setTimeout(() => setCopiedPrompt(false), 1800);
  };

  const handleRunDebugAi = async () => {
    if (!lessonId || !debugAgentId) {
      showMessage.warning("请先选择一个调试智能体");
      return;
    }
    if (!instruction.trim()) {
      showMessage.warning("请填写需要 AI 适配或排查的说明");
      return;
    }
    setBusy("debug-ai");
    try {
      const res = await openLessonsApi.runDebugAi(lessonId, {
        agent_id: Number(debugAgentId),
        instruction: instruction.trim(),
        console_logs: consoleLogs.trim() || undefined,
      });
      setDebugResult(res);
      showMessage.success(`AI 分析完成，生成 ${res.patches.length} 条局部补丁`);
    } catch (err) {
      showMessage.error(extractError(err, "AI 调试调用失败"));
    } finally {
      setBusy(null);
    }
  };

  const handleApplyPatches = async () => {
    if (!lessonId || !debugResult) return;
    const valid = debugResult.patches.filter((p) => p.matched !== false);
    if (!valid.length) {
      showMessage.warning("没有可匹配的补丁可应用");
      return;
    }
    setBusy("apply");
    try {
      const res = await openLessonsApi.applyPatches(lessonId, valid);
      setFilesInfo((prev) => (prev ? { ...prev, backups: res.backups } : prev));
      setPreviewTick((t) => t + 1);
      showMessage.success(`已更新 ${res.updated_files.join("、")}，双窗预览已刷新`);
    } catch (err) {
      showMessage.error(extractError(err, "应用补丁失败"));
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async (target: "prev" | "orig") => {
    if (!lessonId) return;
    setBusy(`restore-${target}`);
    try {
      const res = await openLessonsApi.restoreBackup(lessonId, target);
      setFilesInfo((prev) => (prev ? { ...prev, backups: res.backups } : prev));
      setPreviewTick((t) => t + 1);
      showMessage.success(target === "prev" ? "已还原上一版" : "已还原为最初上传原版");
    } catch (err) {
      showMessage.error(extractError(err, "还原失败"));
    } finally {
      setBusy(null);
    }
  };

  const handleSaveFile = async () => {
    if (!lessonId || !selectedFile) return;
    setBusy("save-file");
    try {
      await openLessonsApi.saveFile(lessonId, selectedFile, fileContent);
      const refreshed = await openLessonsApi.listFiles(lessonId);
      setFilesInfo(refreshed);
      setPreviewTick((t) => t + 1);
      showMessage.success(`已保存 ${selectedFile} 并刷新预览`);
    } catch (err) {
      showMessage.error(extractError(err, "保存文件失败"));
    } finally {
      setBusy(null);
    }
  };

  const handleCreateBatch = async () => {
    if (!lesson) return;
    const label = newBatchLabel.trim() || `课堂场次 ${batches.length + 1}`;
    setBusy("batch");
    try {
      await openLessonsApi.createBatch(lesson.code, label, true);
      setNewBatchLabel("");
      setShowNewBatch(false);
      await refreshSubmissions(lesson.code);
      setPreviewTick((t) => t + 1);
      showMessage.success(`已新开场次「${label}」`);
    } catch (err) {
      showMessage.error(extractError(err, "新开场次失败"));
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <AdminPage>
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-[var(--ws-color-primary)]" />
        </div>
      </AdminPage>
    );
  }

  if (!lesson) {
    return (
      <AdminPage>
        <div className="space-y-3 py-12 text-center">
          <p className="text-sm text-[var(--ws-color-text-secondary)]">未找到对应的公开课</p>
          <Button variant="outline" onClick={() => void navigate("/admin/it-technology/open-lessons")}>
            返回公开课管理
          </Button>
        </div>
      </AdminPage>
    );
  }

  return (
    <AdminPage scrollable>
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={(e) => void handleUploadZip(e)}
      />

      {/* 顶部操作栏 */}
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--ws-color-border-secondary)] pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2"
            onClick={() => void navigate("/admin/it-technology/open-lessons")}
          >
            <ArrowLeft className="h-4 w-4" />
            返回公开课
          </Button>
          <span className="truncate text-sm font-medium text-[var(--ws-color-text)]">
            {lesson.title}
          </span>
          <span className="rounded-sm bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs text-[var(--ws-color-text-secondary)]">
            {lesson.package_version ? `v${lesson.package_version}` : "未上传包"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => void handleCopyPrompt()}
          >
            {copiedPrompt ? <Check className="h-3.5 w-3.5 text-[var(--ws-color-success)]" /> : <Copy className="h-3.5 w-3.5" />}
            复制中转提示词
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={busy === "upload"}
            onClick={() => fileInputRef.current?.click()}
          >
            {busy === "upload" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            上传 / 替换 .zip
          </Button>
          {lesson.hosted_student_url && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => window.open(`/it-technology/open-lesson/${lesson.code}`, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              学生端
            </Button>
          )}
          {lesson.hosted_teacher_url && (
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              onClick={() => window.open(`/it-technology/open-lesson/${lesson.code}/teacher`, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              教师端
            </Button>
          )}
        </div>
      </header>

      {/* 快捷配置条：入口文件 + 绑定课堂 AI 助教 + 场次 */}
      <section className="mb-3 grid grid-cols-1 gap-2.5 rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3 lg:grid-cols-4">
        <div className="space-y-1">
          <div className="text-xs text-[var(--ws-color-text-tertiary)]">学生端入口 HTML</div>
          <Select
            value={lesson.student_entry || NONE_VALUE}
            disabled={!htmlFiles.length || busy === "config"}
            onValueChange={(v) => {
              if (v !== NONE_VALUE) void handleUpdateConfig({ student_entry: v }, "已更新学生端入口");
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="请先上传 .zip" />
            </SelectTrigger>
            <SelectContent>
              {htmlFiles.map((f) => (
                <SelectItem key={f} value={f}>{f}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <div className="text-xs text-[var(--ws-color-text-tertiary)]">教师端入口 HTML（可选）</div>
          <Select
            value={lesson.teacher_entry || NONE_VALUE}
            disabled={!htmlFiles.length || busy === "config"}
            onValueChange={(v) => {
              if (v === NONE_VALUE) {
                void handleUpdateConfig({ clear_teacher_entry: true }, "已清除教师端入口");
              } else {
                void handleUpdateConfig({ teacher_entry: v }, "已更新教师端入口");
              }
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="不配置教师端" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE_VALUE}>不配置教师端</SelectItem>
              {htmlFiles.map((f) => (
                <SelectItem key={f} value={f}>{f}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <div className="text-xs text-[var(--ws-color-text-tertiary)]">课堂 AI 学习助教（集成右侧抽屉）</div>
          <Select
            value={lesson.tutor_agent_id ? String(lesson.tutor_agent_id) : NONE_VALUE}
            disabled={busy === "config"}
            onValueChange={(v) => {
              if (v === NONE_VALUE) {
                void handleUpdateConfig({ clear_tutor_agent: true }, "已解绑课堂 AI 助教");
              } else {
                void handleUpdateConfig({ tutor_agent_id: Number(v) }, "已绑定课堂 AI 助教");
              }
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="不启用 AI 助教" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE_VALUE}>不启用 AI 助教</SelectItem>
              {agents.map((a) => (
                <SelectItem key={a.id} value={String(a.id)}>
                  {a.name}{a.is_active ? "" : "（隐藏）"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-tertiary)]">
            <span>当前场次（共 {submissions.length} 条提交）</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="text-[var(--ws-color-primary)] hover:underline"
                onClick={() => setShowNewBatch((v) => !v)}
              >
                +新开
              </button>
              <button
                type="button"
                className="text-[var(--ws-color-text-secondary)] hover:underline"
                onClick={async () => {
                  try {
                    await openLessonsApi.exportBatchCsv(
                      lesson.code,
                      activeBatchId ?? undefined,
                      `${lesson.title}.csv`,
                    );
                  } catch (err) {
                    showMessage.error(extractError(err, "导出 CSV 失败"));
                  }
                }}
              >
                导出
              </button>
              <button
                type="button"
                className="text-[var(--ws-color-error)] hover:underline"
                onClick={async () => {
                  if (!window.confirm("清空当前场次所有数据？")) return;
                  try {
                    await openLessonsApi.clearSubmissions(lesson.code, activeBatchId ?? undefined);
                    await refreshSubmissions(lesson.code);
                    setPreviewTick((t) => t + 1);
                    showMessage.success("已清空");
                  } catch (err) {
                    showMessage.error(extractError(err, "清空场次数据失败"));
                  }
                }}
              >
                清空
              </button>
            </div>
          </div>
          {showNewBatch ? (
            <div className="flex items-center gap-1">
              <Input
                value={newBatchLabel}
                onChange={(e) => setNewBatchLabel(e.target.value)}
                placeholder="如：高一(2)班"
                className="h-8 text-xs"
              />
              <Button size="sm" className="h-8 text-xs" onClick={() => void handleCreateBatch()}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <Select
              value={activeBatchId ? String(activeBatchId) : ""}
              onValueChange={async (v) => {
                try {
                  await openLessonsApi.activateBatch(lesson.code, Number(v));
                  await refreshSubmissions(lesson.code);
                  setPreviewTick((t) => t + 1);
                } catch (err) {
                  showMessage.error(extractError(err, "切换场次失败"));
                }
              }}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="默认场次" />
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
        </div>
      </section>

      {/* 主工作区：左侧双窗实时联调 + 右侧 AI 局部排错 / 源码微调 */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        {/* 左：双窗预览与实时中转日志 */}
        <div className="flex flex-col gap-3 xl:col-span-8">
          <div className="rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--ws-color-text-secondary)]">
                学生端 / 教师端实时双窗联调
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setPreviewTick((t) => t + 1);
                  void refreshSubmissions(lesson.code);
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                刷新双窗
              </Button>
            </div>

            {!studentPreviewUrl ? (
              <div className="flex h-80 flex-col items-center justify-center gap-3 rounded-[var(--ws-radius-sm)] border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] text-center">
                <Upload className="h-8 w-8 text-[var(--ws-color-text-tertiary)]" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[var(--ws-color-text)]">尚未上传公开课 .zip 资源包</p>
                  <p className="text-xs text-[var(--ws-color-text-tertiary)]">
                    先上传包含 student.html 与 teacher.html 的 .zip 包，即可在这里双窗联调并用 AI 自动适配中转
                  </p>
                </div>
                <Button size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="h-3.5 w-3.5" />
                  立即上传 .zip
                </Button>
              </div>
            ) : (
              <div className={`grid grid-cols-1 gap-2.5 ${teacherPreviewUrl ? "md:grid-cols-2" : ""}`}>
                <div className="flex flex-col overflow-hidden rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)]">
                  <div className="flex items-center justify-between bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs font-medium text-[var(--ws-color-text-secondary)]">
                    <span>学生端：{lesson.student_entry}</span>
                  </div>
                  <iframe
                    ref={studentIframeRef}
                    key={`stu-${previewTick}`}
                    src={studentPreviewUrl}
                    title="学生端预览"
                    sandbox={OPEN_LESSON_IFRAME_SANDBOX}
                    className="h-96 w-full border-0 bg-[var(--ws-color-surface)]"
                  />
                </div>
                {teacherPreviewUrl && (
                  <div className="flex flex-col overflow-hidden rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)]">
                    <div className="flex items-center justify-between bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs font-medium text-[var(--ws-color-text-secondary)]">
                      <span>教师端：{lesson.teacher_entry}</span>
                    </div>
                    <iframe
                      ref={teacherIframeRef}
                      key={`tea-${previewTick}`}
                      src={teacherPreviewUrl}
                      title="教师端预览"
                      sandbox={OPEN_LESSON_IFRAME_SANDBOX}
                      className="h-96 w-full border-0 bg-[var(--ws-color-surface)]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 中转实时日志条 */}
          <div className="rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ws-color-text-secondary)]">
                实时中转动态（最近提交 {submissions.length} 条）
              </span>
              <span className="font-mono text-[var(--ws-color-text-tertiary)]">
                /api/v1/it/open-lessons/relay/{lesson.code}/...
              </span>
            </div>
            {eventLog.length === 0 && submissions.length === 0 ? (
              <p className="text-xs text-[var(--ws-color-text-tertiary)]">
                在上方学生端预览提交数据后，这里会实时显示中转收包情况。
              </p>
            ) : (
              <div className="max-h-28 space-y-1 overflow-y-auto font-mono text-xs text-[var(--ws-color-text-secondary)]">
                {eventLog.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
                {submissions.slice(-3).reverse().map((s) => (
                  <div key={s.id} className="truncate text-[var(--ws-color-text-tertiary)]">
                    #{s.id} {s.student_name || "匿名"}: {JSON.stringify(s.payload)}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 右：AI 适配排错助手 & 源码编辑器 */}
        <div className="flex flex-col rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between border-b border-[var(--ws-color-border-secondary)] pb-2">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant={rightTab === "ai" ? "default" : "ghost"}
                size="sm"
                className="h-7 text-xs"
                onClick={() => setRightTab("ai")}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI 调试适配
              </Button>
              <Button
                type="button"
                variant={rightTab === "code" ? "default" : "ghost"}
                size="sm"
                className="h-7 text-xs"
                onClick={() => setRightTab("code")}
              >
                <Code2 className="h-3.5 w-3.5" />
                源码微调
              </Button>
            </div>
            <div className="flex items-center gap-1">
              {filesInfo?.backups.has_prev && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={busy !== null}
                  onClick={() => void handleRestore("prev")}
                >
                  <RotateCcw className="h-3 w-3" />
                  上一版
                </Button>
              )}
              {filesInfo?.backups.has_orig && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={busy !== null}
                  onClick={() => void handleRestore("orig")}
                >
                  原版
                </Button>
              )}
            </div>
          </div>

          {rightTab === "ai" ? (
            <div className="flex flex-1 flex-col gap-2.5">
              <div className="space-y-1">
                <div className="text-xs text-[var(--ws-color-text-tertiary)]">选择调试智能体</div>
                <Select value={debugAgentId} onValueChange={setDebugAgentId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="请选择代码能力强的智能体" />
                  </SelectTrigger>
                  <SelectContent>
                    {agents.map((a) => (
                      <SelectItem key={a.id} value={String(a.id)}>
                        {a.name}{a.model_name ? ` (${a.model_name})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() =>
                    setInstruction(
                      "检查当前学生端与教师端 HTML，把原本写死的 localhost、局域网 IP 或 localStorage 通信改接到本网站通用中转接口（push / list / state / clear / events），保留原有视觉与交互。",
                    )
                  }
                >
                  <Wand2 className="h-3 w-3" />
                  一键填适配指令
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() =>
                    setInstruction(
                      "学生端提交数据后教师端没有实时显示，请检查两端的字段名、fetch 路径和事件刷新逻辑并给出局部修复补丁。",
                    )
                  }
                >
                  排查未同步
                </Button>
              </div>

              <Textarea
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="告诉 AI 需要改什么，或粘贴遇到的现象（AI 只输出局部精准补丁，不会重写删掉你原来的页面）"
                rows={4}
                className="text-xs"
              />

              <Textarea
                value={consoleLogs}
                onChange={(e) => setConsoleLogs(e.target.value)}
                placeholder="可选：粘贴浏览器控制台报错信息"
                rows={2}
                className="font-mono text-xs"
              />

              <Button
                type="button"
                size="sm"
                className="h-8 w-full text-xs"
                disabled={busy !== null || !lesson.package_version}
                onClick={() => void handleRunDebugAi()}
              >
                {busy === "debug-ai" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    AI 正在分析源码并生成局部补丁…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    AI 分析并生成局部补丁
                  </>
                )}
              </Button>

              {debugResult && (
                <div className="mt-1 space-y-2 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5">
                  <div className="text-xs font-medium text-[var(--ws-color-text)]">
                    诊断结论：{debugResult.summary}
                  </div>
                  {debugResult.patches.length > 0 && (
                    <>
                      <div className="max-h-48 space-y-2 overflow-y-auto">
                        {debugResult.patches.map((p, idx) => (
                          <div
                            key={idx}
                            className="rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2 text-xs"
                          >
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <span className="font-mono font-medium">{p.file}</span>
                              <span
                                className={
                                  p.matched === false
                                    ? "text-[var(--ws-color-error)]"
                                    : "text-[var(--ws-color-success)]"
                                }
                              >
                                {p.matched === false ? "原文未匹配" : "可精确应用"}
                              </span>
                            </div>
                            {p.reason && (
                              <div className="mb-1 text-[var(--ws-color-text-tertiary)]">{p.reason}</div>
                            )}
                            <pre className="max-h-20 overflow-auto rounded bg-[var(--ws-color-surface-2)] p-1.5 font-mono text-xs">
                              {p.replace}
                            </pre>
                          </div>
                        ))}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 w-full text-xs"
                        disabled={busy !== null || !debugResult.patches.some((p) => p.matched !== false)}
                        onClick={() => void handleApplyPatches()}
                      >
                        {busy === "apply" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        应用补丁并刷新双窗
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-2">
              <Select value={selectedFile} onValueChange={setSelectedFile}>
                <SelectTrigger className="h-8 font-mono text-xs">
                  <SelectValue placeholder="选择要查看/微调的文件" />
                </SelectTrigger>
                <SelectContent>
                  {editableFiles.map((f) => (
                    <SelectItem key={f} value={f} className="font-mono text-xs">
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fileLoading ? (
                <div className="flex h-64 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--ws-color-primary)]" />
                </div>
              ) : (
                <Textarea
                  value={fileContent}
                  onChange={(e) => setFileContent(e.target.value)}
                  rows={18}
                  className="flex-1 font-mono text-xs"
                />
              )}
              <Button
                type="button"
                size="sm"
                className="h-8 w-full text-xs"
                disabled={busy !== null || !selectedFile}
                onClick={() => void handleSaveFile()}
              >
                {busy === "save-file" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                保存源码并刷新双窗
              </Button>
            </div>
          )}
        </div>
      </div>
    </AdminPage>
  );
};

export default OpenLessonStudio;
