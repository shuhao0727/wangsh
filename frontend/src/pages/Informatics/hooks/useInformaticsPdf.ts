import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearUncompiledPdfCache,
  isCanceledTypstRequest,
  publicTypstNotesApi,
  type PublicTypstNote,
  type PublicTypstNoteListItem,
  type TypstPdfError,
} from "@services";
import type { PdfLoadStatus } from "../types";

type NoteSummaryLike = Pick<
  PublicTypstNoteListItem | PublicTypstNote,
  "id" | "updated_at" | "compiled_at" | "pdf_ready"
>;

export function useInformaticsPdf(
  note: NoteSummaryLike | null,
  options?: { onNoteRefreshed?: (detail: PublicTypstNote) => void },
) {
  const [status, setStatus] = useState<PdfLoadStatus>("idle");
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [recheckNonce, setRecheckNonce] = useState(0);

  const noteRef = useRef(note);
  noteRef.current = note;
  const onRefreshedRef = useRef(options?.onNoteRefreshed);
  onRefreshedRef.current = options?.onNoteRefreshed;

  const noteId = note?.id ?? null;
  const noteVersion = note?.compiled_at || note?.updated_at || "";
  const cacheVersionKey = note?.updated_at || "";
  const pdfReady = note?.pdf_ready;

  useEffect(() => {
    setRecheckNonce(0);
  }, [noteId]);

  useEffect(() => {
    if (!noteId) {
      setPdfData(null);
      setStatus("idle");
      setErrorMessage("");
      return;
    }
    if (pdfReady === false && recheckNonce === 0) {
      setPdfData(null);
      setErrorMessage("PDF 暂未生成，请联系管理员编译");
      setStatus("uncompiled");
      return;
    }

    const controller = new AbortController();
    let active = true;
    setStatus("loading");
    setErrorMessage("");

    const load = async () => {
      try {
        const blob = await publicTypstNotesApi.fetchReaderPdf(noteId, noteVersion, {
          signal: controller.signal,
          silent: true,
          forceRecheck: recheckNonce > 0,
          cacheVersionKey,
        });
        const buf = await blob.arrayBuffer();
        if (!active || controller.signal.aborted) return;
        setPdfData(new Uint8Array(buf));
        setStatus("ready");
        setErrorMessage("");
      } catch (err: unknown) {
        if (!active || controller.signal.aborted || isCanceledTypstRequest(err)) {
          return;
        }
        const pdfErr = err as TypstPdfError;
        setPdfData(null);
        setStatus(pdfErr.kind || "error");
        setErrorMessage(pdfErr.message || "加载 PDF 失败");
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [cacheVersionKey, noteId, noteVersion, pdfReady, recheckNonce]);

  const recheck = useCallback(async () => {
    const cur = noteRef.current;
    const targetId = cur?.id;
    if (!targetId) return;
    clearUncompiledPdfCache(targetId);
    setStatus("loading");
    try {
      const fresh = await publicTypstNotesApi.get(targetId, { silent: true });
      if (noteRef.current?.id !== targetId) return;
      onRefreshedRef.current?.(fresh);
      if (fresh.pdf_ready === false) {
        setPdfData(null);
        setStatus("uncompiled");
        setErrorMessage("PDF 暂未生成，请联系管理员编译");
        return;
      }
    } catch {
      if (noteRef.current?.id !== targetId) return;
      // Let the direct /pdf fetch below classify any error accurately
    }
    if (noteRef.current?.id !== targetId) return;
    setRecheckNonce((n) => n + 1);
  }, []);

  return {
    status,
    pdfData,
    errorMessage,
    recheck,
  };
}
