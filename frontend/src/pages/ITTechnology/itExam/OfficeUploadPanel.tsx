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
  const isZipAsset = Boolean(question.asset_filename?.toLowerCase().endsWith(".zip"));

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
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="it-exam-soft-block flex flex-col justify-between gap-2.5 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-text-base">
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-white">1</span>
              操作素材
            </span>
            {isZipAsset && <span className="font-normal text-text-tertiary">下载后先解压</span>}
          </div>
          {question.has_asset ? (
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => void itExamApi.downloadAsset(question.id, question.asset_filename || "asset.zip", attemptId)}
            >
              <Download className="mr-1.5 h-4 w-4" />
              下载 {question.asset_filename}
            </Button>
          ) : (
            <div className="text-xs text-text-tertiary">暂无可下载素材</div>
          )}
        </div>

        <div
          className={
            "it-exam-dropzone flex flex-col justify-between gap-2.5 p-3.5 " +
            (dragging ? "it-exam-dropzone-active" : "")
          }
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-text-base">
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-white">2</span>
              提交作答
            </span>
            <span className="font-normal text-text-tertiary">{formatHint} · ≤15MB</span>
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
            className="w-full"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-1.5 h-4 w-4" />
            )}
            {uploading ? "正在评分..." : uploadedFilename ? "重新上传：" + uploadedFilename : "选择或拖拽文件上传"}
          </Button>
        </div>
      </div>

      {uploadedFilename && (
        <div className="flex items-center gap-2 rounded-md bg-[var(--ws-color-primary-soft)] px-3 py-2 text-xs text-primary">
          <FileSpreadsheet className="h-4 w-4 shrink-0" />
          <span>已上传：{uploadedFilename}</span>
        </div>
      )}

      {grade?.step_results && grade.step_results.length > 0 && (
        <div className="border-t border-border-secondary pt-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-text-base">
            <span>判分明细</span>
            <span className="text-primary">
              得分 {grade.earned_score} / {grade.max_score}
            </span>
          </div>
          <ul className="divide-y divide-border-secondary text-xs">
            {grade.step_results.map((st) => (
              <li key={st.index} className="flex items-start justify-between gap-3 py-2">
                <div className="flex items-start gap-2">
                  {st.is_correct ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ws-color-success)]" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                  )}
                  <div>
                    <div className="font-medium text-text-base">
                      步骤 {st.index}：{st.desc}
                    </div>
                    {st.comment && <div className="mt-0.5 text-text-secondary">{st.comment}</div>}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-text-secondary">
                  {st.earned_score}/{st.max_score} 分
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
