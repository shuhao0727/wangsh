import React, { useRef, useEffect, useState, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css"; // Import KaTeX CSS
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ArrowDown,
  ArrowUpRight,
  Bot,
  Check,
  Copy,
  GitBranch,
  Loader2,
  PanelLeftOpen,
  RotateCcw,
  SendHorizonal,
  Sparkles,
  Square,
  User,
} from "lucide-react";
import dayjs from "dayjs";
import type { ChatAreaProps, Message, WorkflowGroup, Agent } from "./types";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import { logger } from "@services/logger";
import { TimerDisplay } from "@components/TimerDisplay";
import { normalizeMarkdown } from "@utils/normalizeMarkdown";
import { sanitizeReasoningContent } from "./utils/reasoningContentFilter";
import { WoodlandTutorSprig } from "@/features/woodland/WoodlandIllustrations";
import "./ChatArea.css";

const workflowMessagePrefixes = [
  "工作流启动",
  "工作流节点：",
  "节点完成：",
  "工作流错误：",
];

export const isWorkflowEventContent = (content: string) =>
  workflowMessagePrefixes.some((prefix) => content.startsWith(prefix));

const extractNodeText = (node: React.ReactNode): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
};

const CodeBlock: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const language = useMemo(() => {
    const child = Array.isArray(children) ? children[0] : children;
    if (React.isValidElement<{ className?: string }>(child)) {
      const match = /language-([\w-]+)/.exec(child.props.className || "");
      if (match?.[1]) return match[1];
    }
    return "code";
  }, [children]);

  const handleCopy = () => {
    const text = extractNodeText(children).replace(/\n$/, "");
    if (!text) return;
    const markCopied = () => {
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    };
    void copyTextSafe(text).then((ok) => {
      if (ok) {
        markCopied();
      } else {
        showMessage.error("复制失败");
      }
    });
  };

  return (
    <div className="ai-code-block">
      <div className="ai-code-header">
        <span className="ai-code-lang">{language}</span>
        <button
          type="button"
          className={`ai-code-copy-btn ${copied ? "ai-code-copy-btn--copied" : ""}`}
          onClick={handleCopy}
          aria-label="复制代码"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>已复制</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>复制</span>
            </>
          )}
        </button>
      </div>
      <pre className="ai-code-pre">{children}</pre>
    </div>
  );
};

interface WelcomePromptItem {
  tag: string;
  title: string;
  text: string;
}

const buildWelcomePrompts = (agent: Agent | null): WelcomePromptItem[] => {
  const signature = `${agent?.name || ""} ${agent?.description || ""}`.toLowerCase();
  if (/python|编程|代码|程序|开发|debug/.test(signature)) {
    return [
      {
        tag: "概念拆解",
        title: "用生活例子讲循环与函数",
        text: "请用一个简单的生活类比，帮我理解 Python 中的循环和函数参数传递，并附一段 10 行以内的示例。",
      },
      {
        tag: "排错思路",
        title: "如何快速定位代码报错",
        text: "请教我一套适合中学生的 Python 调试三步法：遇到 IndexError 或 TypeError 时应该怎么一步步排查？",
      },
      {
        tag: "动手挑战",
        title: "给我出一道入门小编程题",
        text: "请给我出一道适合课堂 5 分钟完成的 Python 列表与条件判断小练习题，先不要直接给答案。",
      },
    ];
  }
  if (/算法|竞赛|oi|数据结构|数学|推理/.test(signature)) {
    return [
      {
        tag: "思路引导",
        title: "拆解一道经典算法题",
        text: "请用「问题抽象 → 暴力思路 → 优化关键」三步法，给我讲解二分查找的适用条件与常见边界坑。",
      },
      {
        tag: "复杂度对比",
        title: "时间复杂度直觉理解",
        text: "请用具体数据规模对比 O(n)、O(n log n) 和 O(n²) 在 1 秒时限下的区别，帮我建立直觉。",
      },
      {
        tag: "随堂测验",
        title: "出一道边界条件辨析题",
        text: "请给我出一道容易写错边界条件的递归或排序小测题，等我作答后再帮我点评。",
      },
    ];
  }
  return [
    {
      tag: "入门拆解",
      title: "用通俗方式讲解核心概念",
      text: `你好！请结合「${agent?.name || "当前主题"}」的专长，用通俗易懂的例子给我介绍今天最值得掌握的 3 个核心知识点。`,
    },
    {
      tag: "对比理解",
      title: "梳理易混概念的区别",
      text: "学习这部分内容时，同学们最容易混淆哪些概念？请用一张简明对比表帮我厘清。",
    },
    {
      tag: "互动小测",
      title: "出 2 道循序渐进的思考题",
      text: "请根据由浅入深的顺序给我出 2 道课堂思考题，先不要直接揭晓答案，等我回答后再引导我。",
    },
  ];
};

const ThinkingBubble = () => (
  <div className="ws-thinking-pill" role="status" aria-live="polite">
    <span className="ws-thinking-dots" aria-hidden="true">
      <span className="ws-thinking-dot" />
      <span className="ws-thinking-dot" />
      <span className="ws-thinking-dot" />
    </span>
    <span>正在推演思路…</span>
  </div>
);

// Markdown components definition (stable reference)
const markdownComponents: Components = {
  p: ({ children }) => <p>{children}</p>,
  h1: ({ children }) => <h1>{children}</h1>,
  h2: ({ children }) => <h2>{children}</h2>,
  h3: ({ children }) => <h3>{children}</h3>,
  h4: ({ children }) => <h4>{children}</h4>,
  ul: ({ children }) => <ul>{children}</ul>,
  ol: ({ children }) => <ol>{children}</ol>,
  li: ({ children }) => <li>{children}</li>,
  blockquote: ({ children }) => <blockquote>{children}</blockquote>,
  code: ({ className, children }) => <code className={className}>{children}</code>,
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-[var(--ws-color-primary)] underline decoration-[color-mix(in_srgb,var(--ws-color-primary)_35%,transparent)] underline-offset-2 hover:decoration-[var(--ws-color-primary)]"
    >
      {children}
    </a>
  ),
  hr: () => <hr />,
};

// Memoized MessageBubble component
const MessageBubble = React.memo<{
  message: Message;
  currentAgent: Agent | null;
  workflowGroups?: WorkflowGroup[];
  userDisplayName?: string;
  isThinking?: boolean;
}>(({ message, currentAgent, workflowGroups, userDisplayName, isThinking }) => {
  const formatTimestamp = (timestamp: string) => {
    return dayjs(timestamp).format("HH:mm");
  };

  const isUser = message.sender === "user";
  const displayContent = isUser
    ? message.content
    : sanitizeReasoningContent(message.content || "");
  const displayName = userDisplayName?.trim() || "我";

  const renderWorkflowGroups = () => {
    if (!workflowGroups || workflowGroups.length === 0) return null;
    return (
      <div className="mb-3 space-y-2">
        {workflowGroups.map((group) => {
          const nodes = group.nodes || [];
          const count = nodes.length;
          const times = nodes
            .flatMap((n) => [n.startedAt, n.finishedAt])
            .filter(Boolean)
            .map((t) => dayjs(String(t)));
          let durationText = "--";
          if (times.length > 0) {
            const minTime = times.reduce(
              (min, t) => (t.isBefore(min) ? t : min),
              times[0],
            );
            const maxTime = times.reduce(
              (max, t) => (t.isAfter(max) ? t : max),
              times[0],
            );
            const seconds = Math.max(0, maxTime.diff(minTime, "second"));
            durationText = `${seconds}s`;
          }
          return (
            <details
              key={group.id}
              open
              className="overflow-hidden rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]"
            >
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                <GitBranch className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                <span className="font-medium text-[var(--ws-color-text)]">{group.label}</span>
                <span className="tabular-nums text-[var(--ws-color-text-tertiary)]">节点 {count}</span>
                <span className="tabular-nums text-[var(--ws-color-text-tertiary)]">耗时 {durationText}</span>
              </summary>
              <div className="border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-2">
                {nodes.length === 0 ? (
                  <p className="m-0 text-xs text-[var(--ws-color-text-tertiary)]">暂无节点</p>
                ) : (
                  <div className="border-l-2 border-[var(--ws-color-border-secondary)] pl-3">
                    {nodes.map((n) => (
                      <div key={n.id} className="flex items-center gap-2.5 py-1 text-xs">
                        <Badge
                          variant={
                            n.status === "finished"
                              ? "success"
                              : n.status === "error"
                                ? "danger"
                                : "info"
                          }
                          className="min-w-12 justify-center border-none"
                        >
                          {n.status === "finished"
                            ? "完成"
                            : n.status === "error"
                              ? "错误"
                              : "执行中"}
                        </Badge>

                        <span className="min-w-24 font-medium text-[var(--ws-color-text)]">
                          {n.name}
                        </span>

                        <span className="text-[var(--ws-color-text-tertiary)] tabular-nums">
                          {n.startedAt ? dayjs(n.startedAt).format("HH:mm:ss") : ""}
                          {n.finishedAt
                            ? ` → ${dayjs(n.finishedAt).format("HH:mm:ss")}`
                            : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </details>
          );
        })}
      </div>
    );
  };

  if (isUser) {
    return (
      <div className="message-bubble-container user">
        <div className="message-content-wrapper user">
          <Avatar className="mt-0.5 h-7 w-7 shrink-0 rounded-full">
            <AvatarFallback
              aria-label="用户头像"
              className="rounded-full bg-[var(--ws-color-primary)] text-xs text-primary-foreground"
            >
              <User className="h-3.5 w-3.5" />
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="mb-1 flex items-center justify-end gap-1.5 px-0.5 text-xs text-[var(--ws-color-text-tertiary)]">
              <span className="font-medium text-[var(--ws-color-text-secondary)]">
                {displayName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {formatTimestamp(message.timestamp)}
              </span>
            </div>
            <div className="message-bubble user">
              <div className="whitespace-pre-wrap break-words text-base leading-[1.72] text-[var(--ws-color-text)]">
                {message.content}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="message-bubble-container agent">
      <div className="message-content-wrapper agent">
        <Avatar className="mt-0.5 h-7 w-7 shrink-0 rounded-[var(--ws-radius-sm)]">
          <AvatarFallback
            aria-label={`${currentAgent?.name || "智能体"}头像`}
            className="rounded-[var(--ws-radius-sm)] text-primary-foreground"
            style={{ backgroundColor: currentAgent?.color }}
          >
            {currentAgent?.icon}
          </AvatarFallback>
        </Avatar>
        <div className="message-bubble agent">
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="text-xs font-medium text-[var(--ws-color-text)]">
              {currentAgent?.name}
            </span>
            <span className="text-xs text-[var(--ws-color-text-tertiary)]" aria-hidden="true">·</span>
            <span className="text-xs text-[var(--ws-color-text-tertiary)] tabular-nums">
              {formatTimestamp(message.timestamp)}
            </span>
          </div>
          {renderWorkflowGroups()}
          {isThinking ? (
            <div className="py-1" style={{ color: currentAgent?.color }}>
              <ThinkingBubble />
            </div>
          ) : displayContent ? (
            <div className="markdown-body">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[rehypeKatex]}
                components={markdownComponents}
              >
                {normalizeMarkdown(displayContent)}
              </ReactMarkdown>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.message.id === nextProps.message.id &&
    prevProps.message.content === nextProps.message.content &&
    prevProps.isThinking === nextProps.isThinking &&
    prevProps.workflowGroups === nextProps.workflowGroups &&
    prevProps.currentAgent?.id === nextProps.currentAgent?.id
  );
});

const ChatArea: React.FC<ChatAreaProps> = ({
  currentAgent,
  messages,
  workflowGroups,
  inputMessage,
  historyVisible,
  historyLoading = false,
  agentsLoadState = "loading",
  isAuthenticated,
  isStudent: _isStudent,
  userDisplayName,
  isStreaming,
  streamingContent,
  currentStreamingMessageId,
  streamStartTime,
  headerTools,
  statusBanner,
  onStopStream,
  onRetryLoadAgents,
  onSendMessage,
  onInputChange,
  onToggleSidebar,
}) => {
  const messageListRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isAutoScrollPausedRef = useRef(false);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const prevScrollMetaRef = useRef<{
    agentId: string | null;
    firstId: string | null;
    count: number;
  }>({
    agentId: null,
    firstId: null,
    count: 0,
  });

  // 按 messageId 建 Map 稳定 workflowGroups 引用，恢复 MessageBubble 的 React.memo
  const workflowGroupsByMessageId = useMemo(() => {
    const map = new Map<string, WorkflowGroup[]>();
    for (const group of workflowGroups ?? []) {
      if (!group.messageId) continue;
      const existing = map.get(group.messageId);
      if (existing) {
        existing.push(group);
      } else {
        map.set(group.messageId, [group]);
      }
    }
    return map;
  }, [workflowGroups]);

  const streamingWorkflows = currentStreamingMessageId
    ? workflowGroupsByMessageId.get(currentStreamingMessageId)
    : undefined;

  // 获取当前智能体的可见消息
  const visibleMessages = useMemo(() => {
    if (!currentAgent) return [];
    const currentAgentIdStr = String(currentAgent.id);
    return messages.filter(
      (msg) =>
        String(msg.agentId) === currentAgentIdStr &&
        !(msg.sender !== "user" && isWorkflowEventContent(msg.content)),
    );
  }, [messages, currentAgent]);

  // 空对话或仅有初始合成欢迎语时展示 C1 清岚引导画布（历史加载期间不闪烁）
  const isWelcomeOnly =
    visibleMessages.length === 1 &&
    visibleMessages[0].sender === "agent" &&
    visibleMessages[0].id.startsWith("welcome-");
  const showWelcomeState =
    Boolean(currentAgent) &&
    !isStreaming &&
    !historyLoading &&
    (visibleMessages.length === 0 || isWelcomeOnly);

  const currentAgentId = currentAgent?.id ?? null;
  const firstMessageId = visibleMessages[0]?.id ?? null;
  const visibleCount = visibleMessages.length;

  const handleMessageScroll = () => {
    const el = messageListRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distance <= 48;
    isAutoScrollPausedRef.current = !atBottom;
    setShowScrollToBottom(!atBottom && !showWelcomeState && !historyLoading);
  };

  const handleScrollToBottom = () => {
    isAutoScrollPausedRef.current = false;
    setShowScrollToBottom(false);
    const el = messageListRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  };

  // 智能滚动策略：切换历史会话/首次载入历史时从顶部第 1 轮自然阅读；流式输出上滚暂停吸底；同会话追加新消息时滚到底部
  useEffect(() => {
    const container = messageListRef.current;
    const prev = prevScrollMetaRef.current;
    const agentChanged = prev.agentId !== currentAgentId;
    const sessionChanged = prev.firstId !== firstMessageId;
    const loadedFromEmpty = prev.count === 0 && visibleCount > 0;
    const sameConversationAppended =
      !agentChanged &&
      prev.count > 0 &&
      prev.firstId === firstMessageId &&
      visibleCount > prev.count;

    if (agentChanged || sessionChanged || showWelcomeState) {
      isAutoScrollPausedRef.current = false;
      setShowScrollToBottom(false);
    }

    if (container) {
      if (isStreaming) {
        if (!isAutoScrollPausedRef.current) {
          container.scrollTop = container.scrollHeight;
        }
      } else if (showWelcomeState || agentChanged || loadedFromEmpty || sessionChanged) {
        container.scrollTop = 0;
      } else if (sameConversationAppended) {
        isAutoScrollPausedRef.current = false;
        setShowScrollToBottom(false);
        container.scrollTop = container.scrollHeight;
      }
    }

    prevScrollMetaRef.current = {
      agentId: currentAgentId,
      firstId: firstMessageId,
      count: visibleCount,
    };
  }, [
    currentAgentId,
    firstMessageId,
    visibleCount,
    showWelcomeState,
    isStreaming,
    streamingContent,
  ]);

  // 多行输入随内容平滑增高（上限 160px），清空后自动回弹单行
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [inputMessage]);

  // 处理键盘事件（兼容中文输入法选词回车不误发）
  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.key === "Process") {
      return;
    }
    logger.debug("ChatArea.handleKeyPress", {
      key: e.key,
      shiftKey: e.shiftKey,
      isAuthenticated,
    });

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (isStreaming) return;
      logger.debug("ChatArea.handleKeyPress: onSendMessage");
      onSendMessage();
    }
  };

  const handleSendMessageWithAuth = () => {
    logger.debug("ChatArea.handleSendMessageWithAuth", {
      isAuthenticated,
    });
    logger.debug("ChatArea: onSendMessage");
    onSendMessage();
  };

  return (
    <TooltipProvider delayDuration={120}>
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-surface)]">
        {/* 对话顶栏：桌面端精简为 h-12 (3rem)，与左侧边栏顶栏严格齐平并减轻双顶栏叠压 */}
        <div className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-1.5 sm:h-12 sm:flex-nowrap sm:py-0">
          <div className="flex min-w-0 items-center gap-2.5">
            {!historyVisible && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 rounded-[var(--ws-radius-sm)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)] hover:text-[var(--ws-color-text)]"
                    aria-label="显示侧边栏"
                    onClick={onToggleSidebar}
                  >
                    <PanelLeftOpen className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>显示侧边栏</TooltipContent>
              </Tooltip>
            )}
            {currentAgent ? (
              <>
                <Avatar className="h-7 w-7 shrink-0 rounded-[var(--ws-radius-sm)]">
                  <AvatarFallback
                    aria-label={`${currentAgent.name || "智能体"}头像`}
                    className="rounded-[var(--ws-radius-sm)] text-primary-foreground"
                    style={{ backgroundColor: currentAgent.color }}
                  >
                    {currentAgent.icon}
                  </AvatarFallback>
                </Avatar>
                <span className="truncate text-base font-medium tracking-tight text-[var(--ws-color-text)]">
                  {currentAgent.name}
                </span>
                <span
                  title={currentAgent.status === "online" ? "在线" : "离线"}
                  className="inline-flex shrink-0 items-center gap-1.5 text-xs text-[var(--ws-color-text-tertiary)]"
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      currentAgent.status === "online"
                        ? "bg-[var(--ws-color-success)]"
                        : "bg-[var(--ws-color-border)]"
                    }`}
                  />
                  <span>
                    {currentAgent.status === "online" ? "在线" : "离线"}
                  </span>
                </span>
              </>
            ) : (
              <div className="flex items-center gap-2.5">
                <Skeleton className="h-7 w-7 rounded-[var(--ws-radius-sm)]" />
                <Skeleton className="h-4 w-24 rounded-sm" />
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
            {isStreaming && (
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="inline-flex h-8 items-center rounded-full bg-[var(--ws-color-primary-soft)] px-2.5 text-xs font-medium text-[var(--ws-color-primary)] tabular-nums">
                  <TimerDisplay
                    startTime={streamStartTime || null}
                    isRunning={true}
                    prefix="生成中 "
                  />
                </span>
              </div>
            )}
            {headerTools ? (
              <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">{headerTools}</div>
            ) : null}
          </div>
        </div>

        {/* 历史状态提示条置于顶栏下方，不破坏左右顶栏水平对齐 */}
        {statusBanner}

        {/* 消息画布（纯白画布，无多余灰色外框） */}
        {!currentAgent ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center bg-[var(--ws-color-surface)] px-6 text-center">
            {agentsLoadState === "error" ? (
              <>
                <Bot className="h-7 w-7 text-[var(--ws-color-error)]" />
                <span className="mt-3 block text-sm font-medium text-[var(--ws-color-text)]">
                  加载智能体列表失败
                </span>
                <span className="mt-1 block text-xs text-[var(--ws-color-text-secondary)]">
                  请检查网络或服务状态后重试
                </span>
                {onRetryLoadAgents && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onRetryLoadAgents}
                    className="mt-4 h-[var(--ws-control-height)] rounded-[var(--ws-radius-sm)] px-3 text-sm"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    重新加载
                  </Button>
                )}
              </>
            ) : agentsLoadState === "empty" ? (
              <>
                <Bot className="h-7 w-7 text-[var(--ws-color-text-tertiary)]" />
                <span className="mt-3 block text-sm text-[var(--ws-color-text-secondary)]">
                  暂无可用智能体，请联系管理员启用
                </span>
              </>
            ) : (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-[var(--ws-color-primary)]" />
                <span className="mt-3 block text-sm text-[var(--ws-color-text-secondary)]">
                  正在加载智能体...
                </span>
              </>
            )}
          </div>
        ) : (
          <>
            <div
              ref={messageListRef}
              onScroll={handleMessageScroll}
              className="min-h-0 flex-1 overflow-y-auto bg-[var(--ws-color-surface)] px-5 pt-8 pb-10 sm:px-8"
            >
              <div
                className={`ai-chat-column flex min-h-full flex-col ${
                  showWelcomeState ? "" : "gap-6"
                }`}
              >
                {historyLoading ? (
                  <div
                    role="status"
                    aria-label="加载历史对话"
                    className="space-y-4 py-4"
                  >
                    <Skeleton className="h-12 w-2/3 rounded-[var(--ws-radius-md)]" />
                    <Skeleton className="ml-auto h-10 w-1/2 rounded-[var(--ws-radius-md)]" />
                    <Skeleton className="h-20 w-3/4 rounded-[var(--ws-radius-md)]" />
                  </div>
                ) : showWelcomeState ? (
                  <div className="ai-welcome-canvas my-auto flex flex-col items-center justify-center py-10 text-center">
                    <div className="relative mb-4 flex items-center justify-center">
                      <WoodlandTutorSprig className="pointer-events-none absolute h-12 w-36 opacity-85" />
                      <div
                        className="ai-welcome-badge relative z-10 flex h-12 w-12 items-center justify-center rounded-[var(--ws-radius-md)]"
                        style={{ color: currentAgent.color }}
                      >
                        <span className="scale-110">{currentAgent.icon}</span>
                      </div>
                    </div>
                    <h2 className="m-0 text-base font-medium tracking-tight text-[var(--ws-color-text)]">
                      {currentAgent.name}
                    </h2>
                    <p className="mt-1.5 mb-0 max-w-md text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                      {currentAgent.description ||
                        (isWelcomeOnly
                          ? visibleMessages[0].content
                          : "输入你的问题，开启学习对话")}
                    </p>
                    <div
                      className="ai-prompt-grid ws-stagger-grid mt-6 w-full max-w-2xl"
                      aria-label="提问灵感建议"
                    >
                      {buildWelcomePrompts(currentAgent).map((prompt) => (
                        <button
                          key={prompt.title}
                          type="button"
                          className="ai-prompt-card ws-spring-card"
                          onClick={() => {
                            onInputChange(prompt.text);
                            textareaRef.current?.focus();
                          }}
                        >
                          <div className="ai-prompt-card-top">
                            <span className="ai-prompt-tag">
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                              {prompt.tag}
                            </span>
                            <ArrowUpRight className="ai-prompt-arrow h-3.5 w-3.5" aria-hidden="true" />
                          </div>
                          <span className="ai-prompt-title">{prompt.title}</span>
                          <span className="ai-prompt-excerpt">{prompt.text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    {visibleMessages.map((message) => (
                      <MessageBubble
                        key={message.id}
                        message={message}
                        currentAgent={currentAgent}
                        workflowGroups={workflowGroupsByMessageId.get(message.id)}
                        userDisplayName={userDisplayName}
                      />
                    ))}
                    {isStreaming && (
                      <MessageBubble
                        message={{
                          id: "streaming-temp",
                          content: streamingContent || "",
                          sender: "agent",
                          timestamp: new Date().toISOString(),
                          agentId: currentAgent.id,
                        }}
                        currentAgent={currentAgent}
                        workflowGroups={streamingWorkflows}
                        userDisplayName={userDisplayName}
                        isThinking={
                          !streamingContent &&
                          (!streamingWorkflows ||
                            streamingWorkflows.every((group) => group.nodes.length === 0))
                        }
                      />
                    )}
                  </>
                )}
              </div>
            </div>

            {/* 精雕宽幅悬浮输入条 */}
            <div className="relative shrink-0 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 pt-3 pb-4 sm:px-8">
              {showScrollToBottom && (
                <div className="pointer-events-none absolute inset-x-0 -top-11 z-10 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleScrollToBottom}
                    aria-label="回到底部"
                    className="pointer-events-auto h-8 rounded-full border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 text-xs text-[var(--ws-color-text-secondary)] shadow-sm hover:bg-[var(--ws-color-surface-2)] hover:text-[var(--ws-color-text)]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    回到底部
                  </Button>
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 -top-6 h-6 bg-linear-to-t from-[var(--ws-color-surface)] to-transparent"
              />
              <div className="ai-chat-column">
                <div className="ai-composer-well px-3.5 pt-2.5 pb-2.5">
                  <Textarea
                    ref={textareaRef}
                    id="message-input"
                    aria-label="输入消息"
                    value={inputMessage}
                    onChange={(e) => onInputChange(e.target.value)}
                    placeholder={`向 ${currentAgent.name} 发送消息...`}
                    rows={1}
                    onKeyDown={handleKeyPress}
                    className="min-h-[2.5rem] max-h-40 w-full resize-none border-0 bg-transparent px-1 py-1 text-base leading-relaxed text-[var(--ws-color-text)] shadow-none placeholder:text-[var(--ws-color-text-tertiary)] hover:border-transparent focus-visible:border-transparent focus-visible:ring-0"
                  />
                  <div className="mt-1.5 flex items-center justify-between gap-3 px-1">
                    <span className="text-xs text-[var(--ws-color-text-tertiary)]">
                      {isStreaming
                        ? "正在生成回复，可随时停止"
                        : !isAuthenticated
                          ? "未登录 · 发送时将引导登录"
                          : "Enter 发送 · Shift + Enter 换行"}
                    </span>
                    {isStreaming ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={onStopStream}
                        aria-label="停止生成"
                        className="h-[var(--ws-control-height)] rounded-[var(--ws-radius-sm)] border-[var(--ws-color-border)] bg-error-soft px-3 text-sm font-medium text-destructive hover:border-destructive hover:bg-destructive hover:text-destructive-foreground"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                        停止生成
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={handleSendMessageWithAuth}
                        disabled={!inputMessage.trim()}
                        className="h-[var(--ws-control-height)] rounded-[var(--ws-radius-sm)] px-3.5 text-sm font-medium"
                      >
                        <SendHorizonal className="h-3.5 w-3.5" />
                        发送
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </TooltipProvider>
  );
};

export default ChatArea;
