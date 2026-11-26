import React, { useRef, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import type { ExamQuestionPublic, QuestionGradeResult } from "@/services/it/exam";
import { itExamApi } from "@/services/it/exam";

interface OfficeUploadPanelProps {
  question: ExamQuestionPublic;
  attemptId?: number;
  uploadedFilename?: string;
  grade?: QuestionGradeResult;
  uploading: boolean;
  disabled?: boolean;
  onUploadFile: (file: File) => void;
}

const OfficeUploadPanel: React.FC<OfficeUploadPanelProps> = ({
  question,
  attemptId,
  uploadedFilename,
  grade,
  uploading,
  disabled = false,
  onUploadFile,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const isAccess = question.question_type === "op_access";
  const acceptStr = isAccess ? ".accdb,.mdb,.zip" : ".xlsx,.zip";
  const formatHint = isAccess ? ".accdb / .zip" : ".xlsx / .zip";
  const softwareLabel = isAccess ? "Access 数据库" : "Excel / WPS 表格";
  const isZipAsset = Boolean(question.asset_filename?.toLowerCase().endsWith(".zip"));

  const stepResults = grade?.step_results || [];
  const passedStepCount = stepResults.filter((st) => st.is_correct).length;
  const gradeTone = !grade
    ? "neutral"
    : grade.earned_score >= grade.max_score && grade.max_score > 0
      ? "success"
      : grade.earned_score > 0
        ? "warning"
        : "error";

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || disabled || uploading) return;
    const f = files[0];
    if (f.size > 15 * 1024 * 1024) {
      showMessage.error("文件大小不能超过 15MB");
      return;
    }
    onUploadFile(f);
  };

  return (
    <div className="space-y-5">
      {/* 可选评分要点清单（若题库下发了 rubric_steps 且尚未出判分明细） */}
      {question.rubric_steps && question.rubric_steps.length > 0 && stepResults.length === 0 && (
        <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] px-4 py-2.5 text-xs">
            <span className="font-semibold text-text-base">操作核对要点</span>
            <span className="font-mono tabular-nums text-text-tertiary">
              共 {question.rubric_steps.length} 步
            </span>
          </div>
          <ol className="divide-y divide-[var(--ws-color-border-secondary)] text-xs">
            {question.rubric_steps.map((step) => (
              <li key={step.index} className="flex items-start justify-between gap-4 px-4 py-2.5">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--ws-color-primary-soft)] font-mono text-xs font-semibold tabular-nums text-primary">
                    {step.index}
                  </span>
                  <span className="leading-relaxed text-text-secondary">{step.desc}</span>
                </div>
                <span className="shrink-0 font-mono tabular-nums text-text-tertiary">
                  {step.score} 分
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* 两步操作流：下载素材 -> 上传作答 */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* 步骤 1：素材下载 */}
        <section className="it-exam-soft-block flex flex-col justify-between gap-4 p-5">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-text-base">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-xs font-semibold tabular-nums text-primary-foreground">
                  1
                </span>
                <span>下载操作素材</span>
              </div>
              <span
                className={
                  "inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-medium " +
                  (isAccess
                    ? "border-[color-mix(in_srgb,var(--ws-color-indigo)_24%,transparent)] bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]"
                    : "border-[color-mix(in_srgb,var(--ws-color-info)_24%,transparent)] bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]")
                }
              >
                {softwareLabel}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-text-secondary">
              {isZipAsset
                ? "请先下载压缩包并完整解压，在本地软件中按题目步骤完成操作并保存。"
                : "下载题目原始素材到本地软件中，按上述操作要求编辑保存后再上传。"}
            </p>
          </div>

          {question.has_asset ? (
            <Button
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height)] w-full justify-center border-[var(--ws-color-border)] bg-surface px-3.5 text-xs shadow-none hover:border-[color-mix(in_srgb,var(--ws-color-primary)_42%,var(--ws-color-border))] hover:bg-[var(--ws-color-hover-bg)]"
              onClick={() => void itExamApi.downloadAsset(question.id, question.asset_filename || "asset.zip", attemptId)}
            >
              <Download className="mr-1.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate">下载 {question.asset_filename}</span>
            </Button>
          ) : (
            <div className="flex h-[var(--ws-control-height)] items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-surface px-3 text-xs text-text-tertiary">
              暂无可下载素材
            </div>
          )}
        </section>

        {/* 步骤 2：文件上传 / 拖拽区 */}
        <section
          className={
            "it-exam-dropzone flex flex-col justify-between gap-4 p-5 " +
            (dragging ? "it-exam-dropzone-active " : "") +
            (disabled ? "opacity-75" : "")
          }
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && !uploading) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
        >
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-text-base">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-xs font-semibold tabular-nums text-primary-foreground">
                  2
                </span>
                <span>提交作答文件</span>
              </div>
              <span className="rounded-sm border border-[var(--ws-color-border-secondary)] bg-surface px-2 py-0.5 font-mono text-xs tabular-nums text-text-tertiary">
                {formatHint} · ≤ 15MB
              </span>
            </div>
            <p className="text-xs leading-relaxed text-text-secondary">
              {dragging
                ? "松开鼠标即可立即上传文件并触发自动检测。"
                : disabled
                  ? "本组作答已提交锁定，当前仅可查看上传文件与判分明细。"
                  : "可将保存好的文件拖拽至此区域，或点击下方按钮选择本地文件。"}
            </p>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept={acceptStr}
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Button
            size="sm"
            className="h-[var(--ws-control-height)] w-full justify-center px-3.5 text-xs shadow-none"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 shrink-0 animate-spin" />
            ) : (
              <Upload className="mr-1.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">
              {uploading
                ? "正在上传并评分..."
                : uploadedFilename
                  ? "重新上传：" + uploadedFilename
                  : "选择或拖拽文件上传"}
            </span>
          </Button>
        </section>
      </div>

      {/* 已上传文件状态条 */}
      {uploadedFilename && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[color-mix(in_srgb,var(--ws-color-primary)_26%,transparent)] bg-[var(--ws-color-primary-soft)] px-4 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-primary">
            <FileSpreadsheet className="h-4 w-4 shrink-0" />
            <span className="font-medium text-text-secondary">当前作答文件：</span>
            <span className="truncate font-mono font-medium text-primary" title={uploadedFilename}>
              {uploadedFilename}
            </span>
          </div>
          <span className="shrink-0 font-medium text-primary">
            {uploading ? "判分中" : grade ? "已完成检测" : "已保存草稿"}
          </span>
        </div>
      )}

      {/* 判分反馈明细 */}
      {stepResults.length > 0 && grade && (
        <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-semibold text-text-base">操作步骤判分明细</span>
              <span className="font-mono tabular-nums text-text-tertiary">
                通过 {passedStepCount} / {stepResults.length} 步
              </span>
            </div>
            <span
              className={
                "inline-flex items-center rounded-sm border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums " +
                (gradeTone === "success"
                  ? "border-[color-mix(in_srgb,var(--ws-color-success)_32%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                  : gradeTone === "warning"
                    ? "border-[color-mix(in_srgb,var(--ws-color-warning)_32%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                    : "border-[color-mix(in_srgb,var(--ws-color-error)_32%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive")
              }
            >
              得分 {grade.earned_score} / {grade.max_score} 分
            </span>
          </div>
          <ul className="divide-y divide-[var(--ws-color-border-secondary)]">
            {stepResults.map((st) => (
              <li
                key={st.index}
                className="flex items-start justify-between gap-4 px-4 py-3 transition-colors hover:bg-[var(--ws-table-row-hover)]"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {st.is_correct ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-medium leading-relaxed text-text-base">
                      <span className="mr-1.5 font-mono text-xs font-semibold tabular-nums text-text-tertiary">
                        步骤 {st.index}
                      </span>
                      {st.desc}
                    </div>
                    {st.comment && (
                      <div className="text-xs leading-relaxed text-text-secondary">{st.comment}</div>
                    )}
                  </div>
                </div>
                <span
                  className={
                    "shrink-0 rounded-sm border px-2 py-0.5 font-mono text-xs font-medium tabular-nums " +
                    (st.is_correct
                      ? "border-[color-mix(in_srgb,var(--ws-color-success)_26%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                      : "border-[color-mix(in_srgb,var(--ws-color-error)_26%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive")
                  }
                >
                  {st.earned_score} / {st.max_score} 分
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default OfficeUploadPanel;
