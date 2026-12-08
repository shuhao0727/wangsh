import React, { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import {
  xbkDataApi,
  type XbkBatchSelectionResponse,
  type XbkBatchTransferResponse,
  type XbkPeriodCloneResponse,
} from "@services";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { showMessage } from "@/lib/toast";
import {
  formatAcademicYear,
  getCurrentAcademicYear,
  isValidAcademicYear,
  normalizeAcademicYear,
} from "../academicYear";
import { XBK_GRADES } from "../grades";
import type { XbkFilterState } from "../types";
import { extractXbkErrorMessage } from "../utils/error";

export type XbkBatchModalMode = "selection" | "transfer" | "clone";

interface XbkBatchOpsModalProps {
  open: boolean;
  mode: XbkBatchModalMode;
  onCancel: () => void;
  onSuccess: () => void | Promise<void>;
  filters: XbkFilterState;
  initialStudentNos?: string[];
  classes?: string[];
  termOptions?: string[];
}

const EMPTY_STRING_LIST: string[] = [];

function parseStudentNos(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,，;；]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export const XbkBatchOpsModal: React.FC<XbkBatchOpsModalProps> = ({
  open,
  mode,
  onCancel,
  onSuccess,
  filters,
  initialStudentNos = EMPTY_STRING_LIST,
  classes = EMPTY_STRING_LIST,
  termOptions = ["上学期", "下学期"],
}) => {
  const [studentText, setStudentText] = useState("");
  const [selectionAction, setSelectionAction] = useState<
    "assign" | "swap" | "reassign_course" | "auto_assign"
  >("assign");
  const [targetCourseCode, setTargetCourseCode] = useState("");
  const [sourceCourseCode, setSourceCourseCode] = useState("");

  const [targetClassName, setTargetClassName] = useState("");
  const [targetGrade, setTargetGrade] = useState<string>("");
  const [conflictPolicy, setConflictPolicy] = useState<"reject" | "unselect">(
    "reject",
  );

  const [targetYear, setTargetYear] = useState(getCurrentAcademicYear());
  const [targetTerm, setTargetTerm] = useState(filters.term || "上学期");
  const [includeStudents, setIncludeStudents] = useState(true);
  const [includeCourses, setIncludeCourses] = useState(true);
  const [promoteGrade, setPromoteGrade] = useState(true);
  const [cloneConflictPolicy, setCloneConflictPolicy] = useState<
    "skip" | "overwrite"
  >("skip");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectionPreview, setSelectionPreview] =
    useState<XbkBatchSelectionResponse | null>(null);
  const [transferPreview, setTransferPreview] =
    useState<XbkBatchTransferResponse | null>(null);
  const [clonePreview, setClonePreview] =
    useState<XbkPeriodCloneResponse | null>(null);

  const resetSessionRef = useRef<string | null>(null);
  const submitLock = useRef(false);

  useEffect(() => {
    if (!open) {
      resetSessionRef.current = null;
      submitLock.current = false;
      return;
    }
    if (resetSessionRef.current === mode) return;
    resetSessionRef.current = mode;
    setStudentText(initialStudentNos.join(", "));
    setSelectionAction("assign");
    setConflictPolicy("reject");
    setCloneConflictPolicy("skip");
    setIncludeStudents(true);
    setIncludeCourses(true);
    setError(null);
    setSelectionPreview(null);
    setTransferPreview(null);
    setClonePreview(null);
    setTargetCourseCode("");
    setSourceCourseCode("");
    setTargetClassName(classes[0] || "");
    setTargetGrade(filters.grade || "");

    const srcYear = filters.year?.trim();
    if (srcYear && filters.term === "上学期") {
      setTargetYear(srcYear);
      setTargetTerm("下学期");
      setPromoteGrade(false);
    } else {
      const normalized = srcYear ? normalizeAcademicYear(srcYear) : undefined;
      const startNum = normalized ? Number(normalized.slice(0, 4)) : Number(getCurrentAcademicYear().slice(0, 4));
      setTargetYear(formatAcademicYear(startNum + 1));
      setTargetTerm("上学期");
      setPromoteGrade(true);
    }
  }, [classes, filters.grade, filters.term, filters.year, initialStudentNos, mode, open]);

  useEffect(() => {
    if (!open) return;
    setSelectionPreview(null);
    setTransferPreview(null);
    setClonePreview(null);
    setError(null);
  }, [open, filters.year, filters.term, filters.grade, filters.class_name]);

  const year = filters.year?.trim() || "";
  const term = filters.term?.trim() || "";
  const hasPeriod = Boolean(year && term);

  const clearPreviews = () => {
    setSelectionPreview(null);
    setTransferPreview(null);
    setClonePreview(null);
    setError(null);
  };

  const runSelectionOp = async (dryRun: boolean) => {
    if (!hasPeriod) {
      setError("请先在筛选栏选择具体学年和学期");
      return;
    }
    const studentNos =
      selectionAction === "auto_assign" ? [] : parseStudentNos(studentText);
    const dstCode = targetCourseCode.trim();
    const srcCode = sourceCourseCode.trim();
    if (
      (selectionAction === "assign" || selectionAction === "swap") &&
      studentNos.length === 0
    ) {
      setError("请输入至少一名学号");
      return;
    }
    if (selectionAction === "swap" && studentNos.length !== 2) {
      setError("对调课程须恰好填写两名学生的学号");
      return;
    }
    if (selectionAction === "assign" && !dstCode) {
      setError("请输入目标课程代码（退选可填 未选）");
      return;
    }
    if (selectionAction === "reassign_course") {
      if (!srcCode) {
        setError("请输入原课程代码");
        return;
      }
      if (srcCode === "未选") {
        setError("原课程代码不能为「未选」");
        return;
      }
      if (!dstCode) {
        setError("请输入目标课程代码");
        return;
      }
      if (srcCode === dstCode) {
        setError("原课程与目标课程不能相同");
        return;
      }
    }
    if (submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const res = await xbkDataApi.batchSelections({
        year,
        term,
        action: selectionAction,
        student_nos: studentNos,
        target_course_code: dstCode || undefined,
        source_course_code: srcCode || undefined,
        grade: filters.grade,
        class_name: filters.class_name,
        dry_run: dryRun,
      });
      if (dryRun) {
        setSelectionPreview(res);
      } else {
        showMessage.success(`批量选课完成：共影响 ${res.affected} 条记录`);
        await onSuccess();
      }
    } catch (e) {
      setError(extractXbkErrorMessage(e, "批量选课执行失败"));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const runTransferOp = async (dryRun: boolean) => {
    if (!hasPeriod) {
      setError("请先在筛选栏选择具体学年和学期");
      return;
    }
    const studentNos = parseStudentNos(studentText);
    if (studentNos.length === 0) {
      setError("请填写要转班的学生学号");
      return;
    }
    if (!targetClassName.trim()) {
      setError("请输入或选择目标班级");
      return;
    }
    if (submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const res = await xbkDataApi.batchTransferStudents({
        year,
        term,
        student_nos: studentNos,
        target_class_name: targetClassName.trim(),
        target_grade: targetGrade || undefined,
        on_capacity_conflict: conflictPolicy,
        dry_run: dryRun,
      });
      if (dryRun) {
        setTransferPreview(res);
      } else {
        showMessage.success(
          `批量转班完成：移动 ${res.moved} 人${res.unselected > 0 ? `，退选 ${res.unselected} 人` : ""}`,
        );
        await onSuccess();
      }
    } catch (e) {
      setError(extractXbkErrorMessage(e, "批量转班执行失败"));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const runCloneOp = async (dryRun: boolean) => {
    if (!hasPeriod) {
      setError("请先在筛选栏选择源学年和学期");
      return;
    }
    const trimmedTargetYear = targetYear.trim();
    const trimmedTargetTerm = targetTerm.trim();
    if (!trimmedTargetYear || !trimmedTargetTerm) {
      setError("请填写目标学年与学期");
      return;
    }
    if (!isValidAcademicYear(trimmedTargetYear)) {
      setError("目标学年格式应为 YYYY-YYYY（如 2027-2028）");
      return;
    }
    if (!includeStudents && !includeCourses) {
      setError("请至少勾选复制学生名册或课程目录");
      return;
    }
    if (
      normalizeAcademicYear(trimmedTargetYear) === normalizeAcademicYear(year) &&
      trimmedTargetTerm === term
    ) {
      setError("目标学年学期不能与来源周期相同");
      return;
    }
    if (submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const res = await xbkDataApi.clonePeriod({
        source_year: year,
        source_term: term,
        target_year: trimmedTargetYear,
        target_term: trimmedTargetTerm,
        include_students: includeStudents,
        include_courses: includeCourses,
        promote_grade: promoteGrade,
        conflict_policy: cloneConflictPolicy,
        dry_run: dryRun,
      });
      if (dryRun) {
        setClonePreview(res);
      } else {
        const studentPart = `新增 ${res.students_copied} 人${res.students_overwritten > 0 ? ` / 覆盖 ${res.students_overwritten} 人` : ""}`;
        const coursePart = `新增 ${res.courses_copied} 门${res.courses_overwritten > 0 ? ` / 覆盖 ${res.courses_overwritten} 门` : ""}`;
        showMessage.success(`学期复制完成：学生 ${studentPart}，课程 ${coursePart}`);
        await onSuccess();
      }
    } catch (e) {
      setError(extractXbkErrorMessage(e, "学期复制失败"));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const handleAction = (dryRun: boolean) => {
    if (mode === "selection") void runSelectionOp(dryRun);
    else if (mode === "transfer") void runTransferOp(dryRun);
    else void runCloneOp(dryRun);
  };

  const title =
    mode === "selection"
      ? "批量选课 / 对调 / 自动分配"
      : mode === "transfer"
        ? "批量转班与容量校验"
        : "新学期复制与升年级";

  const hasExecutableChanges =
    mode === "selection"
      ? Boolean(selectionPreview && selectionPreview.affected > 0)
      : mode === "transfer"
        ? Boolean(transferPreview && transferPreview.moved > 0)
        : Boolean(
            clonePreview &&
              clonePreview.students_copied +
                clonePreview.students_overwritten +
                clonePreview.courses_copied +
                clonePreview.courses_overwritten >
                0,
          );

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !submitting && onCancel()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === "clone" ? (
              <>
                来源周期：{year || "未选学年"} · {term || "未选学期"}
                （按全校整学期复制，不受年级/班级筛选限制）
              </>
            ) : (
              <>
                当前来源周期：{year || "未选学年"} · {term || "未选学期"}
                {filters.grade ? ` · ${filters.grade}` : ""}
                {filters.class_name ? ` · ${filters.class_name}` : ""}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {!hasPeriod && (
            <Alert variant="warning">
              <AlertTitle>请选择具体的学年和学期</AlertTitle>
              <AlertDescription>
                批量教务操作需要明确的学年和学期边界，请先在左侧筛选栏选定。
              </AlertDescription>
            </Alert>
          )}

          {mode === "selection" && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="xbk-batch-action" className="text-xs text-text-secondary">
                  调度模式
                </Label>
                <Select
                  value={selectionAction}
                  onValueChange={(val) => {
                    setSelectionAction(val as typeof selectionAction);
                    clearPreviews();
                  }}
                >
                  <SelectTrigger id="xbk-batch-action" className="mt-1 h-[var(--ws-control-height)] text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="assign">批量分配 / 退选（未选）</SelectItem>
                    <SelectItem value="swap">两名学生原子互换课程</SelectItem>
                    <SelectItem value="reassign_course">按原课程整批改课</SelectItem>
                    <SelectItem value="auto_assign">未选学生自动分配余量课程</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {selectionAction === "reassign_course" && (
                <div>
                  <Label htmlFor="xbk-batch-src-course" className="text-xs text-text-secondary">
                    原课程代码
                  </Label>
                  <Input
                    id="xbk-batch-src-course"
                    className="mt-1 h-[var(--ws-control-height)] font-mono text-sm"
                    value={sourceCourseCode}
                    onChange={(e) => {
                      setSourceCourseCode(e.target.value);
                      clearPreviews();
                    }}
                    placeholder="需要被替换的原课程代码"
                  />
                </div>
              )}

              {(selectionAction === "assign" ||
                selectionAction === "reassign_course") && (
                <div>
                  <Label htmlFor="xbk-batch-dst-course" className="text-xs text-text-secondary">
                    目标课程代码（填「未选」表示退选）
                  </Label>
                  <Input
                    id="xbk-batch-dst-course"
                    className="mt-1 h-[var(--ws-control-height)] font-mono text-sm"
                    value={targetCourseCode}
                    onChange={(e) => {
                      setTargetCourseCode(e.target.value);
                      clearPreviews();
                    }}
                    placeholder="如 101 或 未选"
                  />
                </div>
              )}

              {selectionAction !== "auto_assign" && (
                <div>
                  <Label htmlFor="xbk-batch-students" className="text-xs text-text-secondary">
                    学号列表（空格或逗号分隔{selectionAction === "reassign_course" ? "，留空则匹配全部选该课学生" : ""}）
                  </Label>
                  <Input
                    id="xbk-batch-students"
                    className="mt-1 h-[var(--ws-control-height)] font-mono text-sm"
                    value={studentText}
                    onChange={(e) => {
                      setStudentText(e.target.value);
                      clearPreviews();
                    }}
                    placeholder="如 20260101, 20260102"
                  />
                </div>
              )}
            </div>
          )}

          {mode === "transfer" && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="xbk-transfer-students" className="text-xs text-text-secondary">
                  待转班学号（空格或逗号分隔）
                </Label>
                <Input
                  id="xbk-transfer-students"
                  className="mt-1 h-[var(--ws-control-height)] font-mono text-sm"
                  value={studentText}
                  onChange={(e) => {
                    setStudentText(e.target.value);
                    clearPreviews();
                  }}
                  placeholder="如 20260101, 20260102"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="xbk-transfer-grade" className="text-xs text-text-secondary">
                    目标年级（留空保持原年级）
                  </Label>
                  <Select
                    value={targetGrade || "__keep__"}
                    onValueChange={(v) => {
                      setTargetGrade(v === "__keep__" ? "" : v);
                      clearPreviews();
                    }}
                  >
                    <SelectTrigger id="xbk-transfer-grade" className="mt-1 h-[var(--ws-control-height)] text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__keep__">保持原年级</SelectItem>
                      {XBK_GRADES.map((g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="xbk-transfer-class" className="text-xs text-text-secondary">
                    目标班级
                  </Label>
                  <Input
                    id="xbk-transfer-class"
                    className="mt-1 h-[var(--ws-control-height)] text-sm"
                    value={targetClassName}
                    onChange={(e) => {
                      setTargetClassName(e.target.value);
                      clearPreviews();
                    }}
                    placeholder="如 2班"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="xbk-transfer-policy" className="text-xs text-text-secondary">
                  目标班课程名额冲突策略
                </Label>
                <Select
                  value={conflictPolicy}
                  onValueChange={(v) => {
                    setConflictPolicy(v as "reject" | "unselect");
                    clearPreviews();
                  }}
                >
                  <SelectTrigger id="xbk-transfer-policy" className="mt-1 h-[var(--ws-control-height)] text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="reject">遇到满员课程时阻止转班 (409)</SelectItem>
                    <SelectItem value="unselect">自动退掉冲突选课并转入目标班</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {mode === "clone" && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="xbk-clone-year" className="text-xs text-text-secondary">
                    目标学年
                  </Label>
                  <Input
                    id="xbk-clone-year"
                    className="mt-1 h-[var(--ws-control-height)] font-mono text-sm"
                    value={targetYear}
                    onChange={(e) => {
                      setTargetYear(e.target.value);
                      clearPreviews();
                    }}
                    placeholder="如 2027-2028"
                  />
                </div>
                <div>
                  <Label htmlFor="xbk-clone-term" className="text-xs text-text-secondary">
                    目标学期
                  </Label>
                  <Select
                    value={targetTerm}
                    onValueChange={(v) => {
                      setTargetTerm(v);
                      clearPreviews();
                    }}
                  >
                    <SelectTrigger id="xbk-clone-term" className="mt-1 h-[var(--ws-control-height)] text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from(new Set([...termOptions, "上学期", "下学期"])).map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={includeStudents}
                    onCheckedChange={(v) => {
                      setIncludeStudents(v === true);
                      clearPreviews();
                    }}
                  />
                  复制学生名册
                </label>
                <label className="inline-flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={includeCourses}
                    onCheckedChange={(v) => {
                      setIncludeCourses(v === true);
                      clearPreviews();
                    }}
                  />
                  复制课程目录
                </label>
                <label className="inline-flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={promoteGrade}
                    onCheckedChange={(v) => {
                      setPromoteGrade(v === true);
                      clearPreviews();
                    }}
                  />
                  自动升年级（高一→高二→高三，高三毕业跳过）
                </label>
              </div>

              <div>
                <Label htmlFor="xbk-clone-policy" className="text-xs text-text-secondary">
                  目标周期已存在记录时
                </Label>
                <Select
                  value={cloneConflictPolicy}
                  onValueChange={(v) => {
                    setCloneConflictPolicy(v as "skip" | "overwrite");
                    clearPreviews();
                  }}
                >
                  <SelectTrigger id="xbk-clone-policy" className="mt-1 h-[var(--ws-control-height)] text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="skip">保留目标周期已有记录（跳过）</SelectItem>
                    <SelectItem value="overwrite">覆盖目标周期同名学号/代码</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {error && (
            <Alert variant="destructive" role="alert">
              <AlertTitle>操作未完成</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {selectionPreview && (
            <div className="space-y-2 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-text-base">预演结果</span>
                <div className="flex gap-2 font-mono tabular-nums">
                  <Badge variant="primary">预计变更 {selectionPreview.affected}</Badge>
                  <Badge variant="neutral">跳过 {selectionPreview.skipped}</Badge>
                </div>
              </div>
              {selectionPreview.warnings.map((w, i) => (
                <p key={i} className="text-warning">
                  • {w}
                </p>
              ))}
              {selectionPreview.items.length > 0 && (
                <>
                  {selectionPreview.items.length > 30 && (
                    <p className="text-text-tertiary">
                      仅展示前 30 条，共 {selectionPreview.items.length} 条
                    </p>
                  )}
                  <div className="max-h-40 overflow-auto rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
                    <table className="w-full text-left">
                      <thead className="bg-[var(--ws-color-surface-2)] text-text-secondary">
                        <tr>
                          <th className="px-2 py-1">学生</th>
                          <th className="px-2 py-1">年级/班级</th>
                          <th className="px-2 py-1">原课程</th>
                          <th className="px-2 py-1">目标课程</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
                        {selectionPreview.items.slice(0, 30).map((item) => (
                          <tr key={item.student_no}>
                            <td className="px-2 py-1">
                              {item.name} ({item.student_no})
                            </td>
                            <td className="px-2 py-1 text-text-secondary">
                              {[item.grade, item.class_name].filter(Boolean).join(" ") || "—"}
                            </td>
                            <td className="px-2 py-1 font-mono">
                              {item.from_course || "未选"}
                            </td>
                            <td className="px-2 py-1 font-mono text-primary">
                              {item.to_course}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {transferPreview && (
            <div className="space-y-2 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-text-base">转班预演：</span>
                <Badge variant="primary">可移动 {transferPreview.moved} 人</Badge>
                <Badge variant="warning">将退课 {transferPreview.unselected} 人</Badge>
                <Badge variant="neutral">未变动 {transferPreview.unchanged} 人</Badge>
              </div>
              {transferPreview.conflicts.map((c) => (
                <p key={c.student_no} className="text-warning">
                  • {c.name} ({c.student_no})：{c.current_course} — {c.reason}
                </p>
              ))}
            </div>
          )}

          {clonePreview && (
            <div className="space-y-1.5 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
              <p className="font-medium text-text-base">复制预演</p>
              <p className="font-mono tabular-nums text-text-secondary">
                学生：新增 {clonePreview.students_copied} / 覆盖{" "}
                {clonePreview.students_overwritten} / 跳过{" "}
                {clonePreview.students_skipped} / 高三毕业跳过{" "}
                {clonePreview.graduated_skipped}
              </p>
              <p className="font-mono tabular-nums text-text-secondary">
                课程：新增 {clonePreview.courses_copied} / 覆盖{" "}
                {clonePreview.courses_overwritten} / 跳过{" "}
                {clonePreview.courses_skipped}
              </p>
              {clonePreview.warnings.length > 0 && (
                <Alert variant="warning" className="mt-2">
                  <AlertTitle>注意事项</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {clonePreview.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-[var(--ws-color-border-secondary)] pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={submitting}
          >
            取消
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting || !hasPeriod}
            onClick={() => handleAction(true)}
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            预演 (Dry-Run)
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={submitting || !hasPeriod || !hasExecutableChanges}
            onClick={() => handleAction(false)}
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            确认执行
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default XbkBatchOpsModal;
