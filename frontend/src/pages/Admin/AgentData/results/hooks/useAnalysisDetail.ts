import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { isAxiosError } from "axios";
import { api } from "@services/api";
import type { TaskAnalysisDetail } from "../../types";

const HOT_DETAIL_PATH = "/ai-agents/analysis/hot-questions";

export function useAnalysisDetail() {
  const { analysisId } = useParams<{ analysisId: string }>();
  const id = /^\d+$/.test(analysisId ?? "") ? Number(analysisId) : 0;
  const validId = Number.isSafeInteger(id) && id > 0;
  const [reloadKey, setReloadKey] = useState(0);

  const request = useMemo(() => ({ id, reloadKey } as const), [id, reloadKey]);
  const [result, setResult] = useState<{
    request: typeof request;
    detail: TaskAnalysisDetail | null;
    error: string | null;
  }>();

  useEffect(() => {
    if (!validId) return;
    const controller = new AbortController();
    const { signal } = controller;

    void (async () => {
      try {
        const { data } = await api.client.get<TaskAnalysisDetail>(
          `${HOT_DETAIL_PATH}/${request.id}`,
          { signal },
        );
        if (!signal.aborted) setResult({ request, detail: data, error: null });
      } catch (cause) {
        if (signal.aborted) return;
        const status = isAxiosError(cause) ? cause.response?.status : undefined;
        const error =
          status === 404
            ? "记录不存在"
            : status === 503
              ? "服务暂不可用，请稍后重试"
              : "获取热点分析失败";
        setResult({ request, detail: null, error });
      }
    })();
    return () => controller.abort();
  }, [request, validId]);

  const retry = useCallback(() => {
    if (!validId) return;
    setReloadKey((count) => count + 1);
  }, [validId]);

  const current = result?.request === request ? result : undefined;
  return {
    loading: validId && !current,
    detail: current?.detail ?? null,
    error: validId ? current?.error : "记录不存在",
    retry,
  };
}
