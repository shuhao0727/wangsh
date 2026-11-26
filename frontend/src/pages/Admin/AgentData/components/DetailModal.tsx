/**
 * 智能体数据详情弹窗
 */
import React from "react";
import dayjs from "dayjs";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bot,
  Calendar,
  Clock3,
  Loader2,
  MessageSquare,
  User,
  Zap,
} from "lucide-react";

import type {
  AgentUsageDisplayRecord,
  UsageConversationMessage,
} from "./usageRecordPreview";
import { useConversationMessages } from "@hooks/queries/useAgentDataQuery";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type BadgeVariant = React.ComponentProps<typeof Badge>["variant"];

interface DetailModalProps {
  visible: boolean;
  record: AgentUsageDisplayRecord | null;
  onClose: () => void;
}

const formatResponseTime = (ms?: number) => {
  if (ms === null || ms === undefined || ms <= 0) return "未知";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
};

const formatDateTime = (value?: string) =>
  value ? dayjs(value).format("YYYY-MM-DD HH:mm:ss") : "—";

const displayText = (value?: string | number | null) => {
  if (value === null || value === undefined) return "—";
  const text = String(value).trim();
  return text || "—";
};

const normalizeMessageContent = (value?: string | null) => {
  return typeof value === "string" && value.trim() ? value : "—";
};

const isConversationMessage = (
  value: unknown,
): value is UsageConversationMessage => {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<UsageConversationMessage>;
  return (
    (typeof message.id === "number" || typeof message.id === "string") &&
    typeof message.message_type === "string" &&
    typeof message.content === "string"
  );
};

const agentTypeConfig: Record<string, { text: string; variant: BadgeVariant }> = {
  general: { text: "通用智能体", variant: "info" },
  openai: { text: "OpenAI 智能体", variant: "indigo" },
  dify: { text: "Dify 智能体", variant: "violet" },
  anthropic: { text: "Anthropic 智能体", variant: "warning" },
  custom: { text: "自定义智能体", variant: "success" },
  azure: { text: "Azure 智能体", variant: "cyan" },
  system: { text: "系统智能体", variant: "neutral" },
};

const MetaField: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-xs text-text-tertiary">{label}</dt>
    <dd className="m-0 mt-1 min-w-0 truncate text-sm font-medium text-text-base">
      {children}
    </dd>
  </div>
);

const MarkdownContent: React.FC<{ content: string }> = ({ content }) => (
  <div
    className={[
      "max-w-none break-words text-base leading-7 text-text-base",
      "[&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
      "[&_blockquote]:my-2.5 [&_blockquote]:rounded-r-sm [&_blockquote]:border-l-2 [&_blockquote]:border-primary [&_blockquote]:bg-surface [&_blockquote]:px-3 [&_blockquote]:py-1.5 [&_blockquote]:text-text-secondary",
      "[&_code]:rounded [&_code]:bg-[var(--ws-color-surface-3)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_code]:text-[var(--ws-color-primary-active)]",
      "[&_h1]:mb-2 [&_h1]:mt-3 [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:leading-snug [&_h1:first-child]:mt-0",
      "[&_h2]:mb-2 [&_h2]:mt-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:leading-snug [&_h2:first-child]:mt-0",
      "[&_h3]:mb-1.5 [&_h3]:mt-2.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:leading-snug [&_h3:first-child]:mt-0",
      "[&_h4]:mb-1.5 [&_h4]:mt-2 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:leading-snug",
      "[&_hr]:my-3 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-[var(--ws-color-border-secondary)]",
      "[&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5",
      "[&_p]:mb-2.5 [&_p:last-child]:mb-0",
      "[&_pre]:my-2.5 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:rounded-[var(--ws-radius-sm)] [&_pre]:bg-[var(--ws-color-code-bg)] [&_pre]:px-3.5 [&_pre]:py-3 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:leading-6 [&_pre]:text-[var(--ws-color-code-text)] [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-xs [&_pre_code]:text-inherit",
      "[&_table]:my-2.5 [&_table]:w-full [&_table]:border-collapse [&_table]:text-xs [&_td]:border [&_td]:border-[var(--ws-color-border-secondary)] [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-[var(--ws-color-border-secondary)] [&_th]:bg-surface-2 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold",
      "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5",
    ].join(" ")}
  >
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
  </div>
);

const ConversationRow: React.FC<{ message: UsageConversationMessage }> = ({
  message,
}) => {
  const isQuestion = message.message_type === "question";
  const content = normalizeMessageContent(message.content);

  if (isQuestion) {
    return (
      <article className="flex justify-end">
        <div className="flex max-w-[85%] flex-col items-end sm:max-w-[78%]">
          <div className="mb-1.5 flex items-center gap-1.5 px-0.5 text-xs text-text-tertiary">
            <span className="font-medium text-text-secondary">问题</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatDateTime(message.created_at)}
            </span>
            <span
              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
              aria-hidden="true"
            >
              <User className="h-3 w-3" />
            </span>
          </div>
          <div className="rounded-[var(--ws-radius-md)] rounded-tr-[0.3125rem] border border-[var(--ws-color-primary-light)] bg-[image:var(--ws-bubble-user-bg)] px-4 py-3">
            <p className="m-0 whitespace-pre-wrap break-words text-base leading-7 text-text-base">
              {content}
            </p>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="flex justify-start">
      <div className="flex w-full max-w-[94%] flex-col items-start sm:max-w-[90%]">
        <div className="mb-1.5 flex items-center gap-1.5 px-0.5 text-xs text-text-tertiary">
          <span
            className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--ws-radius-sm)] bg-primary-soft text-primary"
            aria-hidden="true"
          >
            <Bot className="h-3 w-3" />
          </span>
          <span className="font-medium text-text-base">回答</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {formatDateTime(message.created_at)}
          </span>
        </div>
        <div className="w-full rounded-[var(--ws-radius-md)] rounded-tl-[0.3125rem] border border-[var(--ws-color-border-secondary)] bg-surface-2 px-4 py-3.5">
          <MarkdownContent content={content} />
        </div>
      </div>
    </article>
  );
};

const DetailModal: React.FC<DetailModalProps> = ({
  visible,
  record,
  onClose,
}) => {
  const {
    data: conversationMessages,
    isLoading: conversationLoading,
    isError: conversationError,
  } = useConversationMessages(record?.session_id, visible && !record?.preview);

  if (!record) return null;

  const user = record.user;
  const agent = record.moxing;
  const normalizedType = (agent?.agent_type || "").trim().toLowerCase();
  const atConfig = normalizedType ? agentTypeConfig[normalizedType] : undefined;
  const previewMessages = record.preview?.messages;
  const embeddedMessages = Array.isArray(previewMessages)
    ? previewMessages.filter(isConversationMessage)
    : [];
  const messages: UsageConversationMessage[] =
    embeddedMessages.length > 0
      ? embeddedMessages
      : ((conversationMessages ?? []) as UsageConversationMessage[]);
  const displayMessages: UsageConversationMessage[] =
    messages.length > 0
      ? messages
      : [
          {
            id: "question",
            message_type: "question",
            content: record.question || "暂无问题内容",
            created_at: record.used_at,
          },
          {
            id: "answer",
            message_type: "answer",
            content: record.answer || "暂无回答内容",
            created_at: record.used_at,
          },
        ];

  return (
    <Dialog open={visible} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[88vh] min-h-[26rem] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:w-full sm:max-w-4xl">
        <DialogHeader className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-surface px-6 py-4 pr-12 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="flex items-center gap-2 text-xl font-semibold leading-snug text-text-base">
              <Zap className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              智能体使用记录详情
            </DialogTitle>
            {record.id > 0 ? (
              <span className="rounded-sm bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-tertiary">
                #{record.id}
              </span>
            ) : null}
            {record.preview ? (
              <Badge variant="neutral" className="text-xs font-normal">
                开发预览记录
              </Badge>
            ) : null}
          </div>
          <DialogDescription className="text-sm text-text-secondary">
            查看学生、智能体和完整对话。
          </DialogDescription>
        </DialogHeader>

        {/* 扁平发丝线分隔的顶部元信息带（无嵌套卡片） */}
        <section
          className="shrink-0 space-y-3 border-b border-[var(--ws-color-border-secondary)] bg-surface-2 px-6 py-3.5"
          aria-label="记录元信息"
        >
          <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                <User className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                学生信息
              </div>
              {user ? (
                <dl className="m-0 mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                  <MetaField label="姓名">
                    <span title={user.name}>{displayText(user.name)}</span>
                  </MetaField>
                  <MetaField label="学号">
                    <span
                      className="font-mono text-xs tabular-nums"
                      title={user.student_id}
                    >
                      {displayText(user.student_id)}
                    </span>
                  </MetaField>
                  <MetaField label="班级">
                    <span title={user.class_name}>
                      {displayText(user.class_name)}
                    </span>
                  </MetaField>
                </dl>
              ) : (
                <Alert
                  variant="warning"
                  className="mt-2 rounded-[var(--ws-radius-sm)] px-3 py-2"
                >
                  <AlertTitle className="text-xs">用户信息未关联</AlertTitle>
                  <AlertDescription className="text-xs">
                    此记录未关联到具体的用户信息。
                  </AlertDescription>
                </Alert>
              )}
            </div>

            <div className="min-w-0 border-t border-[var(--ws-color-border-secondary)] pt-3 md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                <Bot
                  className="h-3.5 w-3.5 text-[var(--ws-color-indigo)]"
                  aria-hidden="true"
                />
                智能体信息
              </div>
              {agent ? (
                <dl className="m-0 mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
                  <MetaField label="名称">
                    <span title={agent.agent_name}>
                      {displayText(agent.agent_name)}
                    </span>
                  </MetaField>
                  <MetaField label="类型">
                    {atConfig ? (
                      <Badge variant={atConfig.variant} className="text-xs font-medium">
                        {atConfig.text}
                      </Badge>
                    ) : (
                      <Badge variant="neutral" className="text-xs font-medium">
                        {agent.agent_type?.trim() || "其他类型"}
                      </Badge>
                    )}
                  </MetaField>
                </dl>
              ) : (
                <Alert
                  variant="warning"
                  className="mt-2 rounded-[var(--ws-radius-sm)] px-3 py-2"
                >
                  <AlertTitle className="text-xs">智能体信息未关联</AlertTitle>
                  <AlertDescription className="text-xs">
                    此记录未关联到具体的智能体信息。
                  </AlertDescription>
                </Alert>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-2.5 text-xs text-text-secondary">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Calendar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {formatDateTime(record.used_at)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3
                className="h-3.5 w-3.5 text-[var(--ws-color-warning)]"
                aria-hidden="true"
              />
              <span>响应耗时</span>
              <span className="font-mono font-medium tabular-nums text-text-base">
                {formatResponseTime(record.response_time_ms)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-text-secondary">
              <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>共</span>
              <span className="font-mono font-medium tabular-nums text-text-base">
                {displayMessages.length.toLocaleString("zh-CN")}
              </span>
              <span>条对话</span>
            </span>
          </div>
        </section>

        {/* 下方完整对话流：舒适上下留白 + 问题/回答视觉清晰区分 */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface px-6 py-5">
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-text-base">
                <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                对话内容
              </div>
              {conversationLoading && embeddedMessages.length === 0 ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  正在加载完整会话...
                </span>
              ) : null}
            </div>

            {conversationError ? (
              <Alert
                variant="destructive"
                className="rounded-[var(--ws-radius-sm)] px-3.5 py-2.5"
              >
                <AlertTitle className="text-xs">完整对话加载失败</AlertTitle>
                <AlertDescription className="text-xs">
                  当前显示使用记录中保存的问题与回答。
                </AlertDescription>
              </Alert>
            ) : null}

            {conversationLoading && embeddedMessages.length === 0 ? (
              <div
                className="flex h-36 items-center justify-center"
                role="status"
                aria-label="正在加载完整对话"
              >
                <Loader2 className="h-5 w-5 animate-spin text-text-tertiary" />
              </div>
            ) : (
              <div className="space-y-5">
                {displayMessages.map((message) => (
                  <ConversationRow key={message.id} message={message} />
                ))}
              </div>
            )}
          </section>
        </div>

        <DialogFooter className="shrink-0 items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-surface px-6 py-3 sm:justify-between sm:space-x-0">
          {record.session_id ? (
            <span
              className="min-w-0 truncate font-mono text-xs tabular-nums text-text-tertiary"
              title={`会话 ID：${record.session_id}`}
            >
              会话 {record.session_id}
            </span>
          ) : (
            <span aria-hidden="true" />
          )}
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-[var(--ws-control-height)] min-w-24 shrink-0 text-sm"
          >
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DetailModal;
