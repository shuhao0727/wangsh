/**
 * AI 智能体工作台 — 停靠式小组讨论侧边面板
 */
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { Loader2, RefreshCw, Users } from "lucide-react";
import { showMessage } from "@/lib/toast";
import { groupDiscussionApi, type GroupDiscussionMessageListResponse } from "@services/agents";
import { config as appConfig } from "@services";
import { getStoredAccessToken } from "@services/api";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ClassroomDockPane } from "./ClassroomDock";
import { useClassroomDockPanel } from "./ClassroomDockContext";
import "./ChatArea.css";
import {
  clearStoredDiscussionSession,
  mergeMessages,
  readStoredDiscussionSession,
  scrollDiscussionListToBottom,
  writeStoredDiscussionSession,
  type DiscussionMessage,
  type MessageLoadResult,
} from "./groupDiscussion/storage";
import { useGroupMembersAdmin } from "./groupDiscussion/useGroupMembersAdmin";
import { useGroupDiscovery } from "./groupDiscussion/useGroupDiscovery";
import { JoinOrCreateGroupView } from "./groupDiscussion/JoinOrCreateGroupView";
import { DiscussionChatView } from "./groupDiscussion/DiscussionChatView";
import { MembersSheetAndInviteDialog } from "./groupDiscussion/MembersSheetAndInviteDialog";

// SSE 断开后的兜底轮询：3 秒起，连续失败退避到 30 秒。
const POLL_BASE_MS = 3000;
const POLL_MAX_MS = 30000;
const MESSAGE_PAGE_LIMIT = 200;

type Props = {
  isAuthenticated: boolean;
  isStudent: boolean;
  isAdmin: boolean;
  userId?: number;
  className?: string;
};

const GroupDiscussionPanel: React.FC<Props> = ({
  isAuthenticated,
  isStudent,
  isAdmin,
  userId,
  className,
}) => {
  const { open, setOpen, openPanel: handleOpen } = useClassroomDockPanel("discussion");
  const [initialStored] = useState(() => readStoredDiscussionSession(userId));
  const [view, setView] = useState<"intro" | "chat">("intro");
  const [sessionId, setSessionId] = useState<number | null>(initialStored.sessionId);
  const [currentGroup, setCurrentGroup] = useState({ no: initialStored.groupNo, name: initialStored.groupName });
  const prevUserIdRef = useRef<number | undefined>(userId);

  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const readMessagesRef = useRef<(() => Promise<MessageLoadResult>) | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatRefreshing, setChatRefreshing] = useState(false);
  const [lastSendTime, setLastSendTime] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const afterIdRef = useRef(0);
  const sendingRef = useRef<symbol | null>(null);
  const chatRefreshingRef = useRef(false);
  const [confirmState, setConfirmState] = useState<{ message: string; onOk: () => void } | null>(null);

  const handleJoined = useCallback(
    (data: { session_id: number; group_no: string; group_name?: string | null }) => {
      setSessionId(data.session_id);
      setCurrentGroup({ no: data.group_no, name: data.group_name || "" });
      writeStoredDiscussionSession(userId, data.session_id, data.group_no, data.group_name || "");
      showMessage.success(`成功加入 ${data.group_no} 组`);
      setMessages([]);
      afterIdRef.current = 0;
      setView("chat");
    },
    [userId],
  );

  const discovery = useGroupDiscovery({
    open,
    view,
    isAuthenticated,
    isAdmin,
    initialGroupNo: initialStored.groupNo,
    onJoined: handleJoined,
  });
  const { clearJoinLock, fetchGroups, recordLastJoinedGroup, resetDiscoveryState } = discovery;

  const membersAdmin = useGroupMembersAdmin({ isAdmin, sessionId });
  const { closeMembersModals, resetMembersAdmin } = membersAdmin;

  const canUse = isAuthenticated && discovery.config.enabled && (isStudent || isAdmin);

  const clearDiscussionSessionState = useCallback(
    (options?: { clearStorage?: boolean }) => {
      setSessionId(null);
      setCurrentGroup({ no: "", name: "" });
      clearJoinLock();
      setView("intro");
      setMessages([]);
      setDraft("");
      sendingRef.current = null;
      setSending(false);
      setChatRefreshing(false);
      afterIdRef.current = 0;
      if (options?.clearStorage ?? true) clearStoredDiscussionSession(userId);
    },
    [clearJoinLock, userId],
  );

  useEffect(() => {
    if (prevUserIdRef.current === userId) return;
    prevUserIdRef.current = userId;
    const nextStored = readStoredDiscussionSession(userId);
    resetDiscoveryState(nextStored.groupNo);
    resetMembersAdmin();
    setMessages([]);
    setDraft("");
    sendingRef.current = null;
    setSending(false);
    setChatRefreshing(false);
    afterIdRef.current = 0;
    setSessionId(nextStored.sessionId);
    setCurrentGroup({ no: nextStored.groupNo, name: nextStored.groupName });
    setView(nextStored.sessionId ? "chat" : "intro");
  }, [resetDiscoveryState, resetMembersAdmin, userId]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || !sessionId || sendingRef.current) return;

    const now = Date.now();
    const rateMs = (discovery.config.rate_limit_seconds || 5) * 1000;
    if (!isAdmin && now - lastSendTime < rateMs) {
      showMessage.warning(`请等待 ${Math.ceil((rateMs - (now - lastSendTime)) / 1000)} 秒后再发送`);
      return;
    }

    const request = Symbol();
    sendingRef.current = request;
    setSending(true);
    try {
      const res = await groupDiscussionApi.sendMessage({ sessionId, content: text });
      if (sendingRef.current !== request) return;
      if (res.success) {
        setDraft("");
        setLastSendTime(Date.now());
        // 先显示自己的消息，读取游标由连续的 REST/SSE 消息页推进。
        setMessages((prev) => mergeMessages(prev, [res.data], userId));
        scrollDiscussionListToBottom(listRef);
      } else {
        showMessage.error(res.message);
      }
    } finally {
      if (sendingRef.current === request) {
        sendingRef.current = null;
        setSending(false);
      }
    }
  };

  const handleExit = useCallback(() => {
    if (currentGroup.no) recordLastJoinedGroup(currentGroup.no);
    clearDiscussionSessionState({ clearStorage: true });
    void fetchGroups();
  }, [clearDiscussionSessionState, currentGroup.no, fetchGroups, recordLastJoinedGroup]);

  // "forbidden"/"missing" 是终态：调用方必须停止轮询；"error" 为可重试的临时失败。
  const loadMessages = useCallback(
    async (sid: number, signal: AbortSignal): Promise<MessageLoadResult> => {
      let afterId = afterIdRef.current;
      for (;;) {
        const res = await groupDiscussionApi.listMessages({
          sessionId: sid,
          afterId,
          limit: MESSAGE_PAGE_LIMIT,
          signal,
        });
        if (signal.aborted) return "error";
        if (!res.success) {
          if (res.forbidden || res.missing) {
            showMessage.warning(res.forbidden ? "你已不在该讨论组" : "讨论组已被删除");
            handleExit();
            return res.forbidden ? "forbidden" : "missing";
          }
          return "error";
        }
        const { items, next_after_id } = res.data;
        if (items.length === 0) return "ok";
        setMessages((prev) => mergeMessages(prev, items, userId));
        afterIdRef.current = Math.max(afterIdRef.current, next_after_id);
        scrollDiscussionListToBottom(listRef);
        if (items.length < MESSAGE_PAGE_LIMIT) return "ok";
        afterId = next_after_id;
      }
    },
    [userId, handleExit],
  );

  // 订阅/轮询副作用经 ref 读取最新回调，避免筛选或面板开关变化引起 SSE 重连。
  const handleExitRef = useRef(handleExit);
  const loadMessagesRef = useRef(loadMessages);
  useEffect(() => {
    handleExitRef.current = handleExit;
    loadMessagesRef.current = loadMessages;
  }, [handleExit, loadMessages]);

  useEffect(() => {
    if (isAuthenticated) return;
    resetDiscoveryState("");
    setOpen(false);
    closeMembersModals();
    clearDiscussionSessionState({ clearStorage: true });
  }, [isAuthenticated, clearDiscussionSessionState, closeMembersModals, resetDiscoveryState, setOpen]);

  const handleManualRefresh = useCallback(async () => {
    if (view === "intro") {
      await fetchGroups();
      return;
    }
    const readMessages = readMessagesRef.current;
    if (!readMessages || chatRefreshingRef.current) return;
    chatRefreshingRef.current = true;
    setChatRefreshing(true);
    try {
      if ((await readMessages()) === "error" && readMessagesRef.current === readMessages) {
        showMessage.error("刷新失败，请稍后重试");
      }
    } finally {
      chatRefreshingRef.current = false;
      setChatRefreshing(false);
    }
  }, [view, fetchGroups]);

  useEffect(() => {
    if (!open || !isAuthenticated) return;
    if (sessionId) {
      setView("chat");
      return;
    }
    setView("intro");
    void fetchGroups();
  }, [open, isAuthenticated, sessionId, fetchGroups]);

  useEffect(() => {
    // 面板关闭时不该继续占用 SSE/轮询：重开时会带 after_id 续传。
    if (!open || !isAuthenticated || view !== "chat" || !sessionId) return;

    const token = getStoredAccessToken() || "";
    const sseUrl = `${appConfig.apiUrl}/ai-agents/group-discussion/stream?session_id=${sessionId}&after_id=${afterIdRef.current}${token ? `&token=${encodeURIComponent(token)}` : ""}`;
    let eventSource: EventSource | null = null;
    let fallbackActive = false;
    let pollTimer: number | null = null;
    let pollDelay = POLL_BASE_MS;
    const controller = new AbortController();
    let pendingRead: Promise<MessageLoadResult> | null = null;
    const readMessages = () => {
      pendingRead ??= loadMessagesRef.current(sessionId, controller.signal).finally(() => {
        pendingRead = null;
      });
      return pendingRead;
    };
    readMessagesRef.current = readMessages;

    const stopPolling = () => {
      fallbackActive = false;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const startFallbackPolling = () => {
      if (fallbackActive) return;
      fallbackActive = true;
      const poll = async () => {
        if (!fallbackActive) return;
        const result = await readMessages();
        if (!fallbackActive) return;
        if (result === "forbidden" || result === "missing") {
          stopPolling();
          return;
        }
        pollDelay = result === "error" ? Math.min(pollDelay * 2, POLL_MAX_MS) : POLL_BASE_MS;
        pollTimer = window.setTimeout(poll, pollDelay);
      };
      void poll();
    };

    try {
      eventSource = new EventSource(sseUrl, { withCredentials: true });
      eventSource.addEventListener("access_revoked", () => {
        controller.abort();
        showMessage.warning("你已被移出讨论组");
        stopPolling();
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
        handleExitRef.current();
      });
      eventSource.onmessage = (event) => {
        try {
          const { items, next_after_id } = JSON.parse(event.data) as GroupDiscussionMessageListResponse;
          if (items?.length) {
            setMessages((prev) => mergeMessages(prev, items, userId));
            afterIdRef.current = Math.max(afterIdRef.current, next_after_id);
            scrollDiscussionListToBottom(listRef);
          }
        } catch {}
      };
      eventSource.onerror = () => {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
        startFallbackPolling();
      };
    } catch {
      startFallbackPolling();
    }

    return () => {
      controller.abort();
      readMessagesRef.current = null;
      stopPolling();
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
    };
  }, [open, isAuthenticated, view, sessionId, userId]);

  if (!canUse) return null;
  const hasJoinedGroup = Boolean(sessionId);

  return (
    <>
      <button
        type="button"
        aria-pressed={open}
        title={hasJoinedGroup && currentGroup.no ? `当前在 ${currentGroup.no} 组` : "打开小组讨论"}
        onClick={() => (open ? setOpen(false) : handleOpen())}
        className={cn("ai-dock-chip ai-dock-chip--discussion", open && "ai-dock-chip--active")}
      >
        <Users className="h-3.5 w-3.5 shrink-0" />
        <span>小组讨论</span>
        {hasJoinedGroup && (
          <span aria-hidden="true" className="ai-dock-dot bg-[var(--ws-color-success)]" />
        )}
      </button>

      <ClassroomDockPane
        open={open}
        title="小组讨论"
        icon={<Users className="h-3.5 w-3.5" />}
        onClose={() => setOpen(false)}
        headerActions={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="刷新"
            className="ai-c1-panel-action h-8 w-8"
            disabled={view !== "intro" && (!sessionId || chatRefreshing)}
            onClick={() => {
              void handleManualRefresh();
            }}
          >
            {(view === "intro" ? discovery.groupsLoading : chatRefreshing) ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
        }
      >
        <div className="flex-1 overflow-hidden bg-[var(--ws-color-surface)]">
          {view === "intro" ? (
            <JoinOrCreateGroupView isAdmin={isAdmin} className={className} discovery={discovery} />
          ) : (
            <DiscussionChatView
              currentGroup={currentGroup}
              isAdmin={isAdmin}
              rateLimitSeconds={discovery.config.rate_limit_seconds}
              messages={messages}
              listRef={listRef}
              draft={draft}
              sending={sending}
              onDraftChange={setDraft}
              onSend={() => {
                void handleSend();
              }}
              onExit={handleExit}
              onOpenMembers={() => membersAdmin.setMembersDrawerOpen(true)}
            />
          )}
        </div>
      </ClassroomDockPane>

      {ReactDOM.createPortal(
        <>
          {isAdmin ? (
            <MembersSheetAndInviteDialog
              membersAdmin={membersAdmin}
              onRequestKickMember={(targetUserId) => {
                setConfirmState({
                  message: "确认移除该成员吗？",
                  onOk: () => {
                    void membersAdmin.handleKick(targetUserId);
                  },
                });
              }}
            />
          ) : null}

          <ConfirmDialog
            open={confirmState !== null}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) setConfirmState(null);
            }}
            title="确认操作"
            description={confirmState?.message ?? ""}
            confirmText="确认"
            variant="destructive"
            onConfirm={() => {
              confirmState?.onOk();
              setConfirmState(null);
            }}
          />
        </>,
        document.body,
      )}
    </>
  );
};

export default GroupDiscussionPanel;
