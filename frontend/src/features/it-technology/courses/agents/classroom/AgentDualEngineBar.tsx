import React, { useEffect, useRef, useState } from "react";
import { Bot, CheckCircle2, CloudOff, Play, RefreshCw, Square, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useOptionalAuth } from "@hooks/useAuth";
import { useStreamEngine } from "@/pages/AIAgents/hooks/useStreamEngine";
import { api, getCookieToken, getStoredAccessToken } from "@services/api";
import { config } from "@services/config";

interface ActiveAgentSummary {
  id: number;
  name: string;
  description?: string | null;
}

interface AgentDualEngineBarProps {
  lessonLabel: string;
  defaultPrompt: string;
  offlineAnswer: string;
  className?: string;
}

/**
 * 第三门《AI 智能体》离线/真模型双引擎对比条：
 * - 默认始终运行离线教学引擎（零网络请求，访客可用）
 * - 仅在已登录且主动触发连接时请求 /api/v1/ai-agents/active 与 /api/v1/ai-agents/stream
 * - 未启用或未配置站内模型时明确告知，绝不伪造或冒充真模型回复
 */
export const AgentDualEngineBar: React.FC<AgentDualEngineBarProps> = ({
  lessonLabel,
  defaultPrompt,
  offlineAnswer,
  className,
}) => {
  const auth = useOptionalAuth();
  const isAuthenticated = Boolean(auth && !auth.isLoading && auth.isAuthenticated);
  const { startStream, stopStream } = useStreamEngine();

  const [engineMode, setEngineMode] = useState<"offline" | "live">("offline");
  const [loadingAgents, setLoadingAgents] = useState(false);
  const [agentsChecked, setAgentsChecked] = useState(false);
  const [agents, setAgents] = useState<ActiveAgentSummary[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);

  const [promptText, setPromptText] = useState(defaultPrompt);
  const prevDefaultPromptRef = useRef(defaultPrompt);
  const prevLessonLabelRef = useRef(lessonLabel);
  const userEditedPromptRef = useRef(false);
  const userStoppedRef = useRef(false);
  const [liveStreaming, setLiveStreaming] = useState(false);
  const [liveAnswer, setLiveAnswer] = useState("");
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveStopped, setLiveStopped] = useState(false);

  useEffect(() => {
    const lessonChanged = prevLessonLabelRef.current !== lessonLabel;
    if (lessonChanged) {
      prevLessonLabelRef.current = lessonLabel;
      prevDefaultPromptRef.current = defaultPrompt;
      userEditedPromptRef.current = false;
      setPromptText(defaultPrompt);
      return;
    }
    if (prevDefaultPromptRef.current !== defaultPrompt) {
      prevDefaultPromptRef.current = defaultPrompt;
      if (!userEditedPromptRef.current) {
        setPromptText(defaultPrompt);
      }
    }
  }, [defaultPrompt, lessonLabel]);

  useEffect(() => () => stopStream("unmount"), [stopStream]);

  const handleLoadActiveAgents = async () => {
    if (!isAuthenticated) return;
    setLoadingAgents(true);
    setUnavailableReason(null);
    setLiveError(null);
    try {
      const resp = await api.get("/ai-agents/active");
      const rawRows = Array.isArray(resp.data) ? resp.data : [];
      const parsed: ActiveAgentSummary[] = rawRows
        .map((row: { id?: unknown; name?: unknown; agent_name?: unknown; description?: unknown }) => ({
          id: Number(row?.id || 0),
          name: String(row?.name || row?.agent_name || `智能体 #${row?.id ?? ""}`),
          description: typeof row?.description === "string" ? row.description : null,
        }))
        .filter((row) => Number.isFinite(row.id) && row.id > 0);
      setAgents(parsed);
      setAgentsChecked(true);
      if (parsed.length === 0) {
        setSelectedAgentId(null);
        setUnavailableReason("站内暂未启用可用的真模型智能体，已保留离线教学引擎演示（绝不冒充真模型回复）。");
      } else {
        setSelectedAgentId((prev) => (prev && parsed.some((a) => a.id === prev) ? prev : parsed[0].id));
        setEngineMode("live");
      }
    } catch {
      setAgents([]);
      setAgentsChecked(true);
      setUnavailableReason("暂未连接到站内智能体配置服务，已保留离线教学引擎演示。");
    } finally {
      setLoadingAgents(false);
    }
  };

  const handleSendToLiveAgent = async () => {
    if (!isAuthenticated || !selectedAgentId || liveStreaming) return;
    const message = promptText.trim();
    if (!message) {
      setLiveError("请先输入需要对比测试的提问内容。");
      setLiveStopped(false);
      return;
    }
    userStoppedRef.current = false;
    setLiveStreaming(true);
    setLiveAnswer("");
    setLiveError(null);
    setLiveStopped(false);

    const token = getStoredAccessToken() || getCookieToken();
    const userDisplay =
      (auth as { user?: { full_name?: string | null; username?: string | null } } | null)?.user?.full_name ||
      (auth as { user?: { username?: string | null } } | null)?.user?.username ||
      "student";

    await startStream({
      url: `${config.apiUrl}/ai-agents/stream`,
      body: {
        agent_id: selectedAgentId,
        message,
        user: userDisplay,
        inputs: {},
      },
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      callbacks: {
        onDelta: (text) => {
          setLiveAnswer(text);
        },
        onEnd: (fullText) => {
          userStoppedRef.current = false;
          setLiveAnswer(fullText.trim() || "（站内模型返回空响应）");
          setLiveStopped(false);
          setLiveStreaming(false);
        },
        onError: (errText, partialText) => {
          if (partialText && partialText.trim()) {
            setLiveAnswer(partialText);
          }
          if (userStoppedRef.current || errText === "已停止生成") {
            userStoppedRef.current = false;
            setLiveError(null);
            setLiveStopped(true);
            setLiveStreaming(false);
            return;
          }
          setLiveStopped(false);
          setLiveError(errText || "站内真模型未配置完整或请求失败（离线引擎仍可用，绝不冒充真模型回复）。");
          setLiveStreaming(false);
        },
      },
    });
  };

  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs space-y-3",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ws-color-primary-soft)] px-2 py-1 font-semibold text-[var(--ws-color-primary)]">
            {engineMode === "live" ? <Wifi className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
            <span>{lessonLabel} · 双引擎模式</span>
          </span>
          <span className="text-[var(--ws-color-text-secondary)]">
            {engineMode === "offline"
              ? "当前运行：离线确定性教学引擎（0 网络依赖）"
              : "当前对比：离线教学引擎 vs 站内真实大模型"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={engineMode === "offline" ? "default" : "outline"}
            onClick={() => {
              if (liveStreaming) {
                userStoppedRef.current = true;
                stopStream("user_stop");
                setLiveStreaming(false);
              }
              setLiveAnswer("");
              setLiveError(null);
              setLiveStopped(false);
              setEngineMode("offline");
            }}
            className="h-7 px-2.5 text-xs"
          >
            离线教学引擎
          </Button>
          <Button
            type="button"
            size="sm"
            variant={engineMode === "live" ? "default" : "outline"}
            disabled={!isAuthenticated || loadingAgents}
            onClick={() => {
              if (agentsChecked && agents.length > 0) {
                setEngineMode("live");
              } else {
                void handleLoadActiveAgents();
              }
            }}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            <RefreshCw className={cn("h-3 w-3", loadingAgents && "animate-spin")} />
            <span>{loadingAgents ? "探测中..." : "接入站内真模型"}</span>
          </Button>
        </div>
      </div>

      {!isAuthenticated && (
        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-[var(--ws-color-text-secondary)]">
          当前以访客模式运行纯本地离线引擎（零网络请求）。登录学生或教师账号后，可一键连接站内真模型实测对照。
        </div>
      )}

      {isAuthenticated && unavailableReason && (
        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] px-3 py-2 text-[var(--ws-color-text)]">
          {unavailableReason}
        </div>
      )}

      {isAuthenticated && engineMode === "live" && agents.length > 0 && (
        <div className="space-y-3 border-t border-[var(--ws-color-border-secondary)] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="dual-engine-agent-select" className="font-medium text-[var(--ws-color-text)]">
              站内智能体：
            </label>
            <select
              id="dual-engine-agent-select"
              value={selectedAgentId ?? ""}
              onChange={(e) => setSelectedAgentId(Number(e.target.value))}
              className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1 text-xs text-[var(--ws-color-text)]"
            >
              {agents.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {ag.name}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleLoadActiveAgents()}
              disabled={loadingAgents}
              className="h-7 px-2 text-xs"
            >
              刷新列表
            </Button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={promptText}
              onChange={(e) => {
                userEditedPromptRef.current = true;
                setPromptText(e.target.value);
              }}
              aria-label="真模型对比提问词"
              className="flex-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs text-[var(--ws-color-text)]"
            />
            {liveStreaming ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  userStoppedRef.current = true;
                  stopStream("user_stop");
                  setLiveStreaming(false);
                  setLiveError(null);
                  setLiveStopped(true);
                }}
                className="h-8 gap-1 px-3 text-xs"
              >
                <Square className="h-3 w-3" />
                停止生成
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={() => void handleSendToLiveAgent()} className="h-8 gap-1 px-3 text-xs">
                <Play className="h-3 w-3" />
                发往真模型对比
              </Button>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-3">
              <div className="flex items-center gap-1 font-semibold text-[var(--ws-color-primary)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>离线确定性引擎输出</span>
              </div>
              <p className="m-0 whitespace-pre-wrap leading-relaxed text-[var(--ws-color-text)]">{offlineAnswer}</p>
            </div>

            <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
              <div className="flex items-center gap-1 font-semibold text-[var(--ws-color-indigo)]">
                <Bot className="h-3.5 w-3.5" />
                <span>站内真实大模型输出 {liveStreaming ? "（生成中...）" : ""}</span>
              </div>
              {liveError ? (
                <p role="alert" className="m-0 leading-relaxed text-[var(--ws-color-error)]">{liveError}</p>
              ) : (
                <div className="space-y-1">
                  <p className="m-0 whitespace-pre-wrap leading-relaxed text-[var(--ws-color-text)]">
                    {liveAnswer ||
                      (liveStopped
                        ? "已停止生成，可随时重新发送对比。"
                        : "点击「发往真模型对比」，即可查看真实大模型回复与离线引擎差异。")}
                  </p>
                  {liveStopped && liveAnswer && (
                    <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">（已停止生成）</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
