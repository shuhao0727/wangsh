import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
  Check,
  Copy,
  Loader2,
  SendHorizonal,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import { openLessonsApi } from "@/services/it/openLessons";

interface TutorMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  error?: boolean;
}

interface OpenLessonTutorDrawerProps {
  lessonCode: string;
  lessonTitle: string;
  agentName: string;
  open: boolean;
  onClose: () => void;
}

const getGuestClientId = (): string => {
  const key = "ws_open_lesson_cid";
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const next = `ol_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    sessionStorage.setItem(key, next);
    return next;
  } catch {
    return `ol_${Date.now().toString(36)}`;
  }
};

export const OpenLessonTutorDrawer: React.FC<OpenLessonTutorDrawerProps> = ({
  lessonCode,
  lessonTitle,
  agentName,
  open,
  onClose,
}) => {
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const clientIdRef = useRef<string>(getGuestClientId());

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setMessages((prev) => prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)));
  };

  const handleCopy = async (id: string, content: string) => {
    const ok = await copyTextSafe(content);
    if (!ok) {
      showMessage.error("复制失败");
      return;
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;

    const history = messages
      .filter((m) => !m.error && m.content.trim())
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsg: TutorMessage = { id: `u_${Date.now()}`, role: "user", content: text };
    const assistantId = `a_${Date.now() + 1}`;
    const assistantMsg: TutorMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      streaming: true,
    };

    setInput("");
    setSending(true);
    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await openLessonsApi.streamTutorChat(
        lessonCode,
        { message: text, history, client_id: clientIdRef.current },
        {
          onDelta: (chunk) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
            );
          },
          onDone: () => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, streaming: false, content: m.content || "（无返回内容）" }
                  : m,
              ),
            );
          },
          onError: (errMsg) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      streaming: false,
                      error: true,
                      content: m.content ? `${m.content}\n\n> ${errMsg}` : errMsg,
                    }
                  : m,
              ),
            );
          },
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, streaming: false, error: true, content: "网络异常，请稍后重试" }
              : m,
          ),
        );
      }
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <aside
      aria-label="公开课 AI 学习助教"
      className="flex h-full w-full max-w-md shrink-0 flex-col border-l border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-[var(--ws-color-text)]">
              {agentName}
            </div>
            <div className="truncate text-xs text-[var(--ws-color-text-tertiary)]">
              {lessonTitle} · 课堂助教
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && !sending && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              title="清空对话"
              aria-label="清空对话"
              onClick={() => setMessages([])}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            title="收起助教"
            aria-label="收起助教"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-sm text-[var(--ws-color-text-secondary)]">
            <p className="font-medium text-[var(--ws-color-text)]">
              你好！我是本课 AI 学习助教「{agentName}」
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
              做实验或查资料遇到问题时，可以直接在这里提问，无需离开当前课件页面。
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={
                  msg.role === "user"
                    ? "max-w-[88%] rounded-[var(--ws-radius-md)] bg-[var(--ws-color-primary)] px-3.5 py-2.5 text-sm leading-relaxed text-white whitespace-pre-wrap"
                    : `group relative max-w-[95%] rounded-[var(--ws-radius-md)] border px-3.5 py-2.5 text-sm leading-relaxed ${
                        msg.error
                          ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]"
                      }`
                }
              >
                {msg.role === "user" ? (
                  msg.content
                ) : (
                  <div className="max-w-none break-words text-sm leading-relaxed text-[var(--ws-color-text)] [&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-4 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-[var(--ws-radius-sm)] [&_pre]:bg-[var(--ws-color-code-bg)] [&_pre]:p-2.5 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:text-[var(--ws-color-code-text)] [&_code]:rounded [&_code]:bg-[var(--ws-color-surface-3)] [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_pre_code]:bg-transparent [&_pre_code]:p-0">
                    {msg.content ? (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ws-color-text-tertiary)]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        思考中…
                      </span>
                    )}
                  </div>
                )}
              </div>
              {msg.role === "assistant" && !msg.streaming && msg.content && (
                <button
                  type="button"
                  onClick={() => void handleCopy(msg.id, msg.content)}
                  className="mt-1 inline-flex items-center gap-1 text-xs text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-text)]"
                >
                  {copiedId === msg.id ? (
                    <>
                      <Check className="h-3 w-3 text-[var(--ws-color-success)]" />
                      已复制
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      复制
                    </>
                  )}
                </button>
              )}
            </div>
          ))
        )}
      </div>

      <div className="border-t border-[var(--ws-color-border-secondary)] p-3">
        <div className="flex items-end gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="输入你的问题（Enter 发送，Shift+Enter 换行）"
            rows={2}
            className="min-h-11 max-h-32 resize-none text-sm"
            disabled={sending}
          />
          {sending ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-10 shrink-0"
              onClick={handleStop}
              title="停止生成"
              aria-label="停止生成"
            >
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              className="h-10 w-10 shrink-0"
              disabled={!input.trim()}
              onClick={() => void handleSend()}
              title="发送"
              aria-label="发送"
            >
              <SendHorizonal className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
};
