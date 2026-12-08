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
  category_path?: string;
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

export type TypstPdfErrorKind =
  | "uncompiled"
  | "not_found"
  | "error";

export type TypstPdfError = Error & {
  status?: number;
  kind?: TypstPdfErrorKind;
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
  err.kind = "uncompiled";
  if (options?.response !== undefined) err.response = options.response;
  if (options?.fromCache) err.fromCache = true;
  return err;
};

export const isUncompiledPdfError = (status: number | null, message: string): boolean => {
  if (status !== 404) return false;
  return /PDF|编译|未生成/i.test(message);
};

export const classifyTypstPdfError = (
  status: number | null,
  message: string,
): TypstPdfErrorKind => {
  if (isUncompiledPdfError(status, message)) return "uncompiled";
  if (status === 404) return "not_found";
  return "error";
};

export const isCanceledTypstRequest = (err: unknown): boolean => {
  if (!err || typeof err !== "object") return false;
  const e = err as AxiosErrorLike;
  return (
    e.code === "ERR_CANCELED" ||
    e.name === "AbortError" ||
    e.name === "CanceledError"
  );
};

async function extractErrorMessage(err: unknown): Promise<{ status: number | null; message: string; response?: unknown }> {
  const e = (err && typeof err === "object" ? err : {}) as AxiosErrorLike;
  const status = typeof e.response?.status === "number" ? e.response.status : null;
  const rawData = e.response?.data;
  let parsedMessage = "";

  if (rawData instanceof Blob) {
    try {
      const text = (await rawData.text()).trim();
      if (text) {
        try {
          const obj = JSON.parse(text) as { detail?: unknown };
          parsedMessage = typeof obj?.detail === "string" && obj.detail.trim() ? obj.detail.trim() : text;
        } catch {
          parsedMessage = text;
        }
      }
    } catch {
      parsedMessage = "";
    }
  } else if (rawData && typeof rawData === "object") {
    const detail = (rawData as { detail?: unknown }).detail;
    if (typeof detail === "string" && detail.trim()) {
      parsedMessage = detail.trim();
    }
  }

  const fallback = typeof e.message === "string" && e.message.trim() ? e.message.trim() : "";
  return {
    status,
    message: parsedMessage || fallback,
    response: e.response,
  };
}

export const publicTypstNotesApi = {
  list: async (
    params?: { skip?: number; limit?: number; search?: string; category?: string },
    options?: PublicTypstNoteRequestOptions,
  ) => {
    const queryParams = { limit: 500, ...params };
    const config: SilentAxiosConfig = {
      params: queryParams,
      ...(options?.signal ? { signal: options.signal } : {}),
      ...(options?.silent ? { silent: true } : {}),
    };
    const res = await api.get("/public/informatics/typst-notes", config);
    return res.data as unknown as PublicTypstNoteListItem[];
  },

  get: async (id: number, options?: PublicTypstNoteRequestOptions) => {
    const config: SilentAxiosConfig = {
      ...(options?.signal ? { signal: options.signal } : {}),
      ...(options?.silent ? { silent: true } : {}),
    };
    const res = await api.get(`/public/informatics/typst-notes/${id}`, config);
    return res.data as unknown as PublicTypstNote;
  },

  fetchReaderPdf: async (
    id: number,
    cacheKey?: string | number,
    options?: PublicTypstNoteRequestOptions,
  ): Promise<Blob> => {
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
        responseType: "blob",
        silent: options?.silent ?? true,
        ...(options?.signal ? { signal: options.signal } : {}),
      };
      const res = await api.get(`/public/informatics/typst-notes/${id}/pdf`, config);
      clearUncompiledPdfCache(id);
      return res.data as unknown as Blob;
    } catch (err: unknown) {
      if (isCanceledTypstRequest(err)) {
        throw err;
      }
      const { status, message, response } = await extractErrorMessage(err);
      const kind = classifyTypstPdfError(status, message);
      if (versionCacheKey && kind === "uncompiled") {
        setUncompiledCache(versionCacheKey, message || "PDF 暂未生成，请联系管理员编译");
      }
      const nextErr = new Error(message || "加载 PDF 失败") as TypstPdfError;
      if (typeof status === "number") nextErr.status = status;
      nextErr.kind = kind;
      if (response) nextErr.response = response;
      throw nextErr;
    }
  },
};
