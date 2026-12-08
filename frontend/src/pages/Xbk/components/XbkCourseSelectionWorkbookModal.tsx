import { showMessage } from "@/lib/toast";
import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import {
  xbkDataApi,
  type XbkCourseSelectionWorkbookConfirmResponse,
  type XbkCourseSelectionWorkbookPreviewResponse,
} from "@services";
import { extractXbkStructuredError, type XbkStructuredError } from "../utils/error";

type Filters = { year?: string; term?: string; [key: string]: unknown };
type Preview = XbkCourseSelectionWorkbookPreviewResponse;
type Result = XbkCourseSelectionWorkbookConfirmResponse;
type DisplayError = XbkStructuredError;

const MAX_WORKBOOK_BYTES = 12 * 1024 * 1024;
const errorInfo = extractXbkStructuredError;

const formatSuggestionText = (raw: unknown): string => {
  if (!raw || typeof raw !== "object") return String(raw ?? "");
  const s = raw as Record<string, unknown>;
  const code = typeof s.course_code === "string" ? s.course_code : "";
  const name = typeof s.course_name === "string" ? s.course_name : "";
  const remaining = typeof s.remaining === "number" ? `（余 ${s.remaining}）` : "";
  return [code, name].filter(Boolean).join(" ") + remaining;
};

const issueText = (issue: unknown, index: number) => {
  if (typeof issue === "string") return issue;
  if (!issue || typeof issue !== "object") return `问题 ${index + 1}`;
  const i = issue as Record<string, unknown>;
  const details =
    i.details && typeof i.details === "object"
      ? (i.details as Record<string, unknown>)
      : null;
  const parts = [
    typeof i.sheet === "string" ? `工作表 ${i.sheet}` : null,
    typeof i.row === "number" ? `第 ${i.row} 行` : null,
    typeof i.class_name === "string" ? `班级 ${i.class_name}` : null,
    typeof i.student_no === "string" ? `学号 ${i.student_no}` : null,
    typeof i.course_code === "string" ? `课程 ${i.course_code}` : null,
    Array.isArray(i.course_codes) && i.course_codes.length > 0
      ? `涉及课程 ${i.course_codes.join(" / ")}`
      : null,
    typeof i.message === "string" ? i.message : null,
    typeof i.reason === "string" ? i.reason : null,
    Array.isArray(i.errors) ? i.errors.join("；") : null,
  ];
  if (details) {
    if (
      typeof details.class_name === "string" &&
      typeof details.used === "number" &&
      typeof details.quota === "number"
    ) {
      parts.push(
        `${details.grade ? `${String(details.grade)} ` : ""}${details.class_name} 已占 ${details.used} / 限额 ${details.quota}`,
      );
    }
    if (Array.isArray(details.suggestions) && details.suggestions.length > 0) {
      parts.push(
        `推荐余量课程：${details.suggestions.map(formatSuggestionText).filter(Boolean).join("、")}`,
      );
    }
    if (
      typeof details.current_course === "string" ||
      typeof details.expected_course === "string"
    ) {
      parts.push(
        `基线原值 ${String(details.expected_course ?? "未选")} → 当前库中 ${String(details.current_course ?? "未选")}`,
      );
    }
  }
  const filtered = parts.filter(Boolean);
  return filtered.length ? filtered.join(" · ") : JSON.stringify(i);
};

const actionText = (value: string) =>
  ({
    select: "选择 / 调整",
    set_unselected: "取消选课",
    insert: "新增选课",
    update: "调整课程",
    delete: "取消选课",
    no_change: "不变",
  })[value] || value;

const resultText = (r: Result) =>
  r.status === "applied"
    ? {
        title: "选课变更已应用",
        body: `本次应用 ${r.changed} 项变更，其中新增 ${r.inserted} 项、更新 ${r.updated} 项。`,
      }
    : r.status === "already_applied"
      ? {
          title: "该工作簿已应用",
          body: "服务器确认目标状态已经完整生效，无需重复提交。",
        }
      : r.status === "no_changes"
        ? {
            title: "没有需要应用的变更",
            body: "工作簿与当前状态一致，未写入任何数据。",
          }
        : {
            title: "工作簿处理完成",
            body: `服务器返回状态：${r.status}`,
          };

const formatExpiresAt = (iso: string | undefined): string | null => {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
};

export function XbkCourseSelectionWorkbookModal({
  open,
  onCancel,
  onSuccess,
  filters,
}: {
  open: boolean;
  onCancel: () => void;
  onSuccess: () => void;
  filters: Filters;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<DisplayError | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [context, setContext] = useState<{
    file: File;
    year: string;
    term: string;
    token: string;
  } | null>(null);
  const generation = useRef(0);
  const previewRun = useRef(0);
  const confirmRun = useRef(0);
  const previewLock = useRef(false);
  const confirmLock = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  const year = filters.year?.trim() || "";
  const term = filters.term?.trim() || "";
  const hasPeriod = Boolean(year && term);
  const current = Boolean(
    preview &&
      context &&
      file === context.file &&
      year === context.year &&
      term === context.term &&
      preview.preview_token === context.token,
  );

  const invalidate = () => {
    generation.current++;
    previewRun.current++;
    confirmRun.current++;
    previewLock.current = false;
    confirmLock.current = false;
  };

  const clear = () => {
    setFile(null);
    setPreview(null);
    setContext(null);
    setResult(null);
    setError(null);
    setPreviewing(false);
    setConfirming(false);
    if (input.current) input.current.value = "";
  };

  useEffect(() => {
    invalidate();
    clear();
  }, [open, year, term]);

  const close = () => {
    invalidate();
    clear();
    onCancel();
  };

  const runPreview = async (next: File) => {
    if (!open) return;
    if (!hasPeriod) {
      const e = { message: "请先选择具体的学年和学期", issues: [] };
      setError(e);
      showMessage.warning(e.message);
      return;
    }
    if (!next.name.toLowerCase().endsWith(".xlsx")) {
      const e = { message: "学生选课工作簿仅支持 .xlsx 文件", issues: [] };
      setError(e);
      showMessage.warning(e.message);
      return;
    }
    if (next.size === 0) {
      const e = { message: "工作簿文件为空，请重新选择", issues: [] };
      setError(e);
      showMessage.warning(e.message);
      return;
    }
    if (next.size > MAX_WORKBOOK_BYTES) {
      const e = { message: "工作簿文件不能超过 12 MiB", issues: [] };
      setError(e);
      showMessage.warning(e.message);
      return;
    }
    const run = ++previewRun.current;
    const gen = generation.current;
    previewLock.current = true;
    setPreviewing(true);
    setError(null);
    setContext(null);
    try {
      const p = await xbkDataApi.previewCourseSelectionWorkbook({
        file: next,
        year,
        term,
      });
      if (gen !== generation.current || run !== previewRun.current || !open) return;
      setPreview(p);
      setContext({ file: next, year, term, token: p.preview_token });
    } catch (e) {
      if (gen !== generation.current || run !== previewRun.current || !open) return;
      const d = errorInfo(e, "预览失败，请检查工作簿内容、登录状态或网络后重试");
      setError(d);
      showMessage.error(d.message);
    } finally {
      if (gen === generation.current && run === previewRun.current) {
        previewLock.current = false;
        setPreviewing(false);
      }
    }
  };

  const change = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.files?.[0] || null;
    e.target.value = "";
    if (!next) return;
    if (!next.name.toLowerCase().endsWith(".xlsx")) {
      const msg = { message: "学生选课工作簿仅支持 .xlsx 文件", issues: [] };
      setError(msg);
      showMessage.warning(msg.message);
      return;
    }
    if (next.size === 0 || next.size > MAX_WORKBOOK_BYTES) {
      const msg = {
        message: next.size === 0 ? "工作簿文件为空，请重新选择" : "工作簿文件不能超过 12 MiB",
        issues: [],
      };
      setError(msg);
      showMessage.warning(msg.message);
      return;
    }
    previewRun.current++;
    confirmRun.current++;
    previewLock.current = false;
    confirmLock.current = false;
    setFile(next);
    setPreview(null);
    setContext(null);
    setResult(null);
    setError(null);
    setPreviewing(false);
    setConfirming(false);
    void runPreview(next);
  };

  const confirm = async () => {
    if (confirmLock.current || previewLock.current || !open) return;
    if (!file || !preview || !context || !current) {
      const e = { message: "工作簿或筛选条件已变化，请重新预览后再确认", issues: [] };
      setError(e);
      showMessage.warning(e.message);
      return;
    }
    const run = ++confirmRun.current;
    const gen = generation.current;
    const p = preview;
    const c = context;
    confirmLock.current = true;
    setConfirming(true);
    setError(null);
    try {
      const r = await xbkDataApi.confirmCourseSelectionWorkbook({
        file: c.file,
        year: c.year,
        term: c.term,
        preview_token: c.token,
      });
      if (
        gen !== generation.current ||
        run !== confirmRun.current ||
        !open ||
        preview !== p ||
        context !== c
      ) {
        return;
      }
      setResult(r);
      showMessage.success(resultText(r).title);
      onSuccess();
    } catch (e) {
      if (
        gen !== generation.current ||
        run !== confirmRun.current ||
        !open ||
        preview !== p ||
        context !== c
      ) {
        return;
      }
      // 确认失败时废除旧预检令牌，强迫重新预检再确认
      setContext(null);
      const d = errorInfo(e, "确认失败，服务器未应用任何变更，请重新预览");
      setError(d);
      showMessage.error(d.message);
    } finally {
      if (gen === generation.current && run === confirmRun.current) {
        confirmLock.current = false;
        setConfirming(false);
      }
    }
  };

  const copy = result ? resultText(result) : null;
  const expiresHint = formatExpiresAt(preview?.expires_at);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !previewing && !confirming && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>导入学生选课工作簿</DialogTitle>
          <DialogDescription>
            上传当前学年、学期导出的 .xlsx 学生选课表；核对预览后再整批确认。适合按班级整册调整选课，单条数据请用“导入学生 / 课程 / 选课”。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface-2 p-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
              <div>
                <div className="text-xs text-text-tertiary">学年</div>
                <div className="mt-1 flex h-[var(--ws-control-height)] items-center text-sm font-medium">
                  {year || "未选择"}
                </div>
              </div>
              <div>
                <div className="text-xs text-text-tertiary">学期</div>
                <div className="mt-1 flex h-[var(--ws-control-height)] items-center text-sm font-medium">
                  {term || "未选择"}
                </div>
              </div>
            </div>
            <div className="mt-3">
              <label htmlFor="xbk-r3-file" className="text-xs text-text-tertiary">
                学生选课工作簿
              </label>
              <Input
                ref={input}
                id="xbk-r3-file"
                className="mt-1 h-[var(--ws-control-height)]"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={previewing || confirming}
                onChange={change}
              />
            </div>
            <p className="mt-2 text-xs text-text-tertiary">
              学年与学期取自左侧筛选栏；若导出时带了年级或班级筛选，工作簿将仅校准对应范围名册。
            </p>
          </div>
          <div className="ws-modal-hint break-words leading-relaxed">
            <p>• 支持从本页“导出 → 学生选课表”生成的 .xlsx（全校及按年级/班级范围导出均可回导）。</p>
            <p>• 必须先选择具体学年和学期，“全部学年 / 全部学期”不能用于工作簿预览和确认。</p>
            <p>• 工作簿按目标状态整批写入并校验年级适用范围，范围外选课会被拒绝。</p>
            <p>• 预览只读，确认后才写入；确认后不能再撤销，需要回退请重新导出并修改。</p>
          </div>
          {!hasPeriod && (
            <Alert variant="warning">
              <AlertTitle>请选择具体的学年和学期</AlertTitle>
              <AlertDescription>“全部学年”或“全部学期”不能用于工作簿预览和确认。</AlertDescription>
            </Alert>
          )}
          {file && (
            <div className="flex items-center gap-2 text-sm text-text-secondary">
              <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{file.name}</span>
              {previewing && <span>正在预览…</span>}
            </div>
          )}
          {error && (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{error.message}</AlertTitle>
              <AlertDescription>
                {error.code && <div>错误代码：{error.code}</div>}
                {error.issues.length > 0 && (
                  <ul className="mt-2 max-h-56 list-disc space-y-1 overflow-y-auto pl-5">
                    {error.issues.map((x, i) => (
                      <li key={i}>{issueText(x, i)}</li>
                    ))}
                  </ul>
                )}
              </AlertDescription>
            </Alert>
          )}
          {preview && (
            <section className="space-y-3" aria-labelledby="xbk-r3-preview">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id="xbk-r3-preview" className="text-sm font-medium">
                    变更预览
                  </h3>
                  {(preview.scope_grade || preview.scope_class) && (
                    <span className="rounded-sm bg-surface-2 px-2 py-0.5 text-xs text-text-secondary">
                      范围：{[preview.scope_grade || "全部年级", preview.scope_class || "全部班级"].join(" · ")}
                    </span>
                  )}
                  {expiresHint && (
                    <span className="text-xs text-text-tertiary">
                      预览有效期至 {expiresHint}
                    </span>
                  )}
                </div>
                <div className="flex gap-2 font-mono tabular-nums text-sm">
                  <span className="rounded-md bg-primary-soft px-2 py-1 text-primary">
                    变更 {preview.changed}
                  </span>
                  <span className="rounded-md bg-surface-2 px-2 py-1">不变 {preview.unchanged}</span>
                  <span className="rounded-md bg-surface-2 px-2 py-1">总计 {preview.total_rows}</span>
                </div>
              </div>
              {preview.changed_rows.length ? (
                <div className="max-h-80 overflow-auto rounded-lg border border-border">
                  <table className="w-full min-w-[52rem] text-left text-sm">
                    <thead className="sticky top-0 bg-surface-2">
                      <tr>
                        {["年级", "班级", "学生", "原课程", "目标课程", "动作"].map((x) => (
                          <th key={x} className="px-3 py-2 font-medium">
                            {x}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.changed_rows.map((r) => (
                        <tr key={`${r.sheet}-${r.row}-${r.student_no}`} className="border-t border-border">
                          <td className="px-3 py-2 whitespace-nowrap">{r.grade || "—"}</td>
                          <td className="px-3 py-2">
                            {r.class_name || "未填班级"}
                            <div className="text-xs text-text-tertiary">工作表 {r.sheet}</div>
                          </td>
                          <td className="px-3 py-2">
                            <div>{r.name}</div>
                            <div className="font-mono tabular-nums text-xs text-text-tertiary">
                              {r.student_no}
                            </div>
                          </td>
                          <td className="px-3 py-2">{r.baseline_course || "未选"}</td>
                          <td className="px-3 py-2">{r.target_course || "未选"}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{actionText(r.action)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-lg border border-border bg-surface-2 p-4 text-sm">
                  没有选课变化，仍可由服务器确认当前状态。
                </div>
              )}
              {preview.notice && (
                <Alert>
                  <AlertTitle>服务器提示</AlertTitle>
                  <AlertDescription>{preview.notice}</AlertDescription>
                </Alert>
              )}
            </section>
          )}
          {copy && (
            <Alert>
              <AlertTitle>{copy.title}</AlertTitle>
              <AlertDescription>{copy.body}</AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter className="border-t border-[var(--ws-color-border-secondary)] pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={previewing || confirming}
            onClick={close}
          >
            {result ? "完成" : "取消"}
          </Button>
          {file && !previewing && !confirming && !result && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasPeriod}
              onClick={() => void runPreview(file)}
            >
              重新预览
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={confirm}
            disabled={!current || previewing || confirming || Boolean(result)}
          >
            {confirming ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                正在确认…
              </>
            ) : (
              "确认应用"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
