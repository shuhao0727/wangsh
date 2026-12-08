/**
 * 新建任务分析向导 — SSE 流式分析提交流程与取消控制
 */
import { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { agentDataApi } from "@services/agents";
import { showMessage } from "@/lib/toast";
import type { TeacherMark } from "./types";

interface StartStreamParams {
  taskSheet: string;
  agentId: string;
  analysisAgentId: string;
  startDate: string;
  endDate: string;
  className: string;
  customPrompt: string;
  promptTemplateId: string;
  teacherMarks: TeacherMark[];
  bucketSeconds: number;
}

export function useAnalysisStream() {
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [progress, setProgress] = useState(0);
  const [progressSteps, setProgressSteps] = useState<string[]>([]);
  const [partialResults, setPartialResults] = useState<string[]>([]);
  const streamAbortRef = useRef<AbortController | null>(null);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const clearSubmitError = useCallback(() => setSubmitError(""), []);

  const startStream = useCallback(async (params: StartStreamParams) => {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setSubmitError("");
    setSaving(true);
    setProgress(0);
    setProgressSteps(["正在建立分析连接..."]);
    setPartialResults([]);

    try {
      const basePayload = {
        title: (params.taskSheet.trim().split("\n")[0] || "热点问题分析").slice(0, 60),
        task_sheet: params.taskSheet.trim(),
        agent_id: Number(params.agentId),
        analysis_agent_id: params.analysisAgentId ? Number(params.analysisAgentId) : undefined,
        start_at: dayjs(params.startDate).startOf("day").toISOString(),
        end_at: dayjs(params.endDate).endOf("day").toISOString(),
        class_name: params.className.trim() || undefined,
        custom_prompt: params.customPrompt.trim() || undefined,
        prompt_template_id: params.promptTemplateId ? Number(params.promptTemplateId) : undefined,
        teacher_marks: params.teacherMarks
          .filter((m) => m.time)
          .map((m) => ({
            time: dayjs(`${params.startDate} ${m.time}`).toISOString(),
            question: m.question,
          })),
        bucket_seconds: params.bucketSeconds,
      };

      const onEvent = (event: string, payload: Record<string, unknown>) => {
        if (typeof payload.progress === "number") {
          setProgress(Math.max(0, Math.min(100, Math.round(payload.progress))));
        }
        if (typeof payload.message === "string" && payload.message.trim()) {
          setProgressSteps((prev) => [...prev, payload.message as string]);
        }
        if (event === "partial_result" && payload.result && typeof payload.result === "object") {
          const v = payload.result as Record<string, unknown>;
          if (v.theme_count !== undefined) {
            setPartialResults((prev) => [...prev, `已生成 ${String(v.theme_count)} 个热点主题`]);
          } else if (typeof v.executive_summary === "string" && v.executive_summary) {
            setPartialResults((prev) => [...prev, `摘要：${v.executive_summary}`]);
          } else if (v.analysis_agent_status === "skipped") {
            setPartialResults((prev) => [...prev, "深度分析未完成，已保存基础结果"]);
          }
        }
      };

      const res = await agentDataApi.saveHotQuestionAnalysisStream(
        basePayload,
        { onEvent },
        controller.signal,
      );

      if (controller.signal.aborted) {
        setSaving(false);
        return;
      }

      if (!res.success) {
        const msg = res.message || "分析失败，请检查配置后重试";
        setSubmitError(msg);
        showMessage.error(msg);
        setSaving(false);
        return;
      }

      const data = (res.data ?? {}) as { id?: number; view?: string };
      setProgress(100);
      setProgressSteps((prev) => [...prev, "分析完成，正在跳转结果报告..."]);
      redirectTimerRef.current = window.setTimeout(() => {
        window.location.href = `/task-analysis/hot/${data.id}`;
      }, 600);
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        setSaving(false);
        return;
      }
      const msg = err instanceof Error ? err.message : "分析请求异常，请稍后重试";
      setSubmitError(msg);
      showMessage.error(msg);
      setSaving(false);
      setProgress(0);
      setProgressSteps([]);
      setPartialResults([]);
    }
  }, []);

  const cancelStream = useCallback(() => {
    streamAbortRef.current?.abort();
    if (redirectTimerRef.current !== null) {
      window.clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    setSaving(false);
    setProgress(0);
    setProgressSteps([]);
    setPartialResults([]);
    showMessage.info("已取消本次分析");
  }, []);

  return {
    saving,
    submitError,
    setSubmitError,
    clearSubmitError,
    progress,
    progressSteps,
    partialResults,
    startStream,
    cancelStream,
  };
}
