import { api } from "../api";
import type { AxiosRequestConfig } from "axios";

export type PublicTypstNoteListItem = {
  id: number;
  title: string;
  summary?: string;
  category_path?: string;
  source_path?: string;
  updated_at: string;
  compiled_at?: string | null;
  pdf_ready?: boolean;
};

export type PublicTypstNote = {
  id: number;
  title: string;
  summary?: string;
  toc?: unknown[];
  updated_at: string;
  compiled_at?: string | null;
  pdf_ready?: boolean;
};

export type PublicTypstNoteRequestOptions = {
  signal?: AbortSignal;
  silent?: boolean;
  /** 显式忽略未编译缓存，强制重新向服务端检查 PDF 是否已编译 */
  forceRecheck?: boolean;
  /** 关联的版本键（通常为 note.updated_at），用于缓存未编译状态与成功后的清理 */
  cacheVersionKey?: string;
};

type SilentAxiosConfig = AxiosRequestConfig & { silent?: boolean };

type AxiosErrorLike = {
  code?: unknown;
  name?: unknown;
  message?: unknown;
  response?: {
    status?: unknown;
    data?: unknown;
  };
};

export type TypstPdfError = Error & {
  status?: number;
  response?: unknown;
  fromCache?: boolean;
};

const MAX_UNCOMPILED_CACHE_SIZE = 200;
const uncompiledPdfCache = new Map<string, string>();

const buildUncompiledCacheKey = (
  id: number,
  cacheKey?: string | number,
  explicitVersionKey?: string,
): string | null => {
  const raw =
    typeof explicitVersionKey === "string" && explicitVersionKey.trim()
      ? explicitVersionKey.trim()
      : typeof cacheKey === "string" && cacheKey.trim()
        ? cacheKey.trim()
        : "";
  return raw ? `${id}:${raw}` : null;
};

const setUncompiledCache = (key: string, message: string): void => {
  if (uncompiledPdfCache.has(key)) {
    uncompiledPdfCache.delete(key);
  } else if (uncompiledPdfCache.size >= MAX_UNCOMPILED_CACHE_SIZE) {
    const oldest = uncompiledPdfCache.keys().next().value;
    if (oldest !== undefined) uncompiledPdfCache.delete(oldest);
  }
  uncompiledPdfCache.set(key, message);
};

export const clearUncompiledPdfCache = (id?: number): void => {
  if (typeof id !== "number") {
    uncompiledPdfCache.clear();
    return;
  }
  const prefix = `${id}:`;
  for (const key of Array.from(uncompiledPdfCache.keys())) {
    if (key.startsWith(prefix)) {
      uncompiledPdfCache.delete(key);
    }
  }
};

export const createUncompiledPdfError = (
  message = "PDF 暂未生成，请联系管理员编译",
  options?: { fromCache?: boolean; response?: unknown },
): TypstPdfError => {
  const err = new Error(message) as TypstPdfError;
  err.status = 404;
  if (options?.response !== undefined) err.response = options.response;
  if (options?.fromCache) err.fromCache = true;
  return err;
};

export const isCanceledTypstRequest = (err: unknown): boolean => {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; name?: unknown };
  return (
    e.code === "ERR_CANCELED" ||
    e.name === "CanceledError" ||
    e.name === "AbortError"
  );
};

export const isUncompiledPdfError = (
  status: number | null,
  message: string,
): boolean =>
  (status === 404 && !message.includes("内容不存在")) ||
  /PDF 暂未生成|暂未编译|未编译|(?:请.*编译)/.test(message);

export const publicTypstNotesApi = {
  list: async (
    params?: { skip?: number; limit?: number; search?: string },
    options?: PublicTypstNoteRequestOptions,
  ) => {
    const config: SilentAxiosConfig = {
      params: { ...(params || {}), _ts: Date.now() },
      headers: { "Cache-Control": "no-cache" },
      ...(options?.signal ? { signal: options.signal } : {}),
      ...(options?.silent ? { silent: true } : {}),
    };
    const res = await api.get("/public/informatics/typst-notes", config);
    return res.data as unknown as PublicTypstNoteListItem[];
  },

  get: async (id: number, options?: PublicTypstNoteRequestOptions) => {
    const config: SilentAxiosConfig = {
      params: { _ts: Date.now() },
      headers: { "Cache-Control": "no-cache" },
      ...(options?.signal ? { signal: options.signal } : {}),
      ...(options?.silent ? { silent: true } : {}),
    };
    const res = await api.get(`/public/informatics/typst-notes/${id}`, config);
    return res.data as unknown as PublicTypstNote;
  },

  exportPdf: async (
    id: number,
    cacheKey?: string | number,
    options?: PublicTypstNoteRequestOptions,
  ) => {
    const versionCacheKey = buildUncompiledCacheKey(
      id,
      cacheKey,
      options?.cacheVersionKey,
    );
    if (!options?.forceRecheck && versionCacheKey) {
      const cachedMessage = uncompiledPdfCache.get(versionCacheKey);
      if (cachedMessage) {
        throw createUncompiledPdfError(cachedMessage, { fromCache: true });
      }
    }

    try {
      const config: SilentAxiosConfig = {
        params: { v: cacheKey ?? Date.now() },
        responseType: "blob",
        headers: { "Cache-Control": "no-cache" },
        // 未编译讲义在公开端点按契约返回 404，默认静默拦截器红字日志，交由阅读器状态卡展示
        silent: options?.silent ?? true,
        ...(options?.signal ? { signal: options.signal } : {}),
      };
      const res = await api.get(
        `/public/informatics/typst-notes/${id}/export.pdf`,
        config,
      );
      clearUncompiledPdfCache(id);
      return res.data as unknown as Blob;
    } catch (err: unknown) {
      if (isCanceledTypstRequest(err)) {
        throw err;
      }
      const e = (err && typeof err === "object" ? err : {}) as AxiosErrorLike;
      const status = typeof e.response?.status === "number" ? e.response.status : null;
      const blob = e.response?.data;
      let parsedMessage: string | null = null;
      if (blob instanceof Blob) {
        try {
          const text = (await blob.text()).trim();
          if (text) {
            try {
              const obj = JSON.parse(text) as { detail?: unknown };
              parsedMessage =
                typeof obj?.detail === "string" && obj.detail.trim()
                  ? obj.detail.trim()
                  : text;
            } catch {
              parsedMessage = text;
            }
          }
        } catch {
          parsedMessage = null;
        }
      }
      const resolvedMessage =
        parsedMessage ||
        (typeof e.message === "string" && e.message.trim() ? e.message.trim() : "");
      if (versionCacheKey && isUncompiledPdfError(status, resolvedMessage)) {
        setUncompiledCache(
          versionCacheKey,
          resolvedMessage || "PDF 暂未生成，请联系管理员编译",
        );
      }
      if (parsedMessage) {
        const nextErr = new Error(parsedMessage) as TypstPdfError;
        if (typeof status === "number") nextErr.status = status;
        if (e.response) nextErr.response = e.response;
        throw nextErr;
      }
      throw err;
    }
  },

  exportTyp: async (id: number, options?: PublicTypstNoteRequestOptions) => {
    const config: SilentAxiosConfig = {
      params: { v: Date.now() },
      responseType: "blob",
      headers: { "Cache-Control": "no-cache" },
      ...(options?.signal ? { signal: options.signal } : {}),
      ...(options?.silent ? { silent: true } : {}),
    };
    const res = await api.get(
      `/public/informatics/typst-notes/${id}/export.typ`,
      config,
    );
    return res.data as unknown as Blob;
  },

  listStyles: async () => {
    const res = await api.get("/public/informatics/typst-style");
    return res.data as unknown as string[];
  },
};
