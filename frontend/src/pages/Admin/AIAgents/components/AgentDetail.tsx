/**
 * AI智能体详情弹窗组件
 */
import React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CheckCircle2,
  CircleX,
  Copy,
  KeyRound,
  Link,
  Loader2,
  Pencil,
  Zap,
} from "lucide-react";
import dayjs from "dayjs";
import { showMessage } from "@/lib/toast";
import { copyTextSafe } from "@/lib/clipboard";
import type { AIAgent } from "@services/znt/types";
import { getAgentTypeMeta, type AgentTestStatus } from "./columns";

interface AgentDetailProps {
  visible: boolean;
  agent: AIAgent | null;
  lastTestResult?: AgentTestStatus;
  onClose: () => void;
  onEdit?: (agent: AIAgent) => void;
  onTestAgent?: (id: number, name: string) => void;
}

const formatApiKey = (agent: AIAgent): string => {
  if (!agent.has_api_key) return "未配置";
  if (agent.api_key_last4) return `****${agent.api_key_last4}`;
  return "已配置";
};

const InfoWell: React.FC<{
  label: string;
  value: React.ReactNode;
  fullWidth?: boolean;
}> = ({ label, value, fullWidth = false }) => (
  <div
    className={`rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3.5 py-2.5 ${
      fullWidth ? "sm:col-span-2" : ""
    }`}
  >
    <dt className="text-xs font-medium text-text-tertiary">{label}</dt>
    <dd className="m-0 mt-1 min-w-0 text-sm text-text-base">{value}</dd>
  </div>
);

const AgentDetail: React.FC<AgentDetailProps> = ({
  visible,
  agent,
  lastTestResult,
  onClose,
  onEdit,
  onTestAgent,
}) => {
  if (!agent) return null;

  const displayName = agent.name || agent.agent_name || "未命名智能体";
  const isActive = Boolean(agent.status ?? agent.is_active);
  const typeMeta = getAgentTypeMeta(agent.agent_type);
  const isTesting = lastTestResult?.state === "testing";

  return (
    <Dialog open={visible} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-2 pr-6">
            <DialogTitle>智能体详情</DialogTitle>
            <span className="rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-tertiary">
              #{agent.id}
            </span>
          </div>
          <DialogDescription>
            查看智能体基础资料、接入地址与凭证状态。
          </DialogDescription>
        </DialogHeader>

        {/* 顶部 C1 柔玉摘要栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--ws-radius-sm)] bg-[image:var(--ws-well-grad)] px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`grid h-10 w-10 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] ${typeMeta.avatarClassName}`}
              aria-hidden="true"
            >
              {typeMeta.avatarIcon}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-text-base">
                {displayName}
              </div>
              {agent.model_name ? (
                <div className="mt-0.5 truncate font-mono text-xs text-text-secondary">
                  {agent.model_name}
                </div>
              ) : agent.api_endpoint ? (
                <div className="mt-0.5 truncate font-mono text-xs text-text-tertiary">
                  {agent.api_endpoint.replace(/^https?:\/\//i, "")}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={typeMeta.variant} className="gap-1">
              {typeMeta.icon}
              {typeMeta.fullText}
            </Badge>
            <Badge
              variant={agent.visibility === "backend_only" ? "neutral" : "info"}
              className="font-normal"
            >
              {agent.visibility === "backend_only" ? "仅后台" : "学生可见"}
            </Badge>
            <Badge
              variant={isActive ? "success" : "neutral"}
              className="gap-1.5"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isActive ? "bg-success" : "bg-text-tertiary opacity-60"
                }`}
                aria-hidden="true"
              />
              {isActive ? "启用" : "停用"}
            </Badge>
          </div>
        </div>

        {/* 最近一次连接测试反馈横幅 */}
        {lastTestResult ? (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-[var(--ws-radius-sm)] px-3.5 py-2.5 text-xs ${
              lastTestResult.state === "testing"
                ? "bg-primary-soft text-primary"
                : lastTestResult.state === "success"
                  ? "bg-success-soft text-text-base"
                  : "bg-error-soft text-destructive"
            }`}
          >
            {lastTestResult.state === "testing" ? (
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" />
            ) : lastTestResult.state === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            ) : (
              <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                <span>
                  {lastTestResult.state === "testing"
                    ? "正在测试连接..."
                    : lastTestResult.state === "success"
                      ? "连接测试通过"
                      : "连接测试失败"}
                </span>
                {typeof lastTestResult.responseTime === "number" ? (
                  <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                    {lastTestResult.responseTime.toFixed(0)}ms
                  </span>
                ) : null}
                {lastTestResult.testedAt ? (
                  <span className="ml-auto font-mono tabular-nums text-text-tertiary">
                    {dayjs(lastTestResult.testedAt).format("HH:mm:ss")}
                  </span>
                ) : null}
              </div>
              {lastTestResult.message ? (
                <p className="m-0 break-words text-text-secondary">
                  {lastTestResult.message}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* C1 柔玉键值对信息井 */}
        <dl className="m-0 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <InfoWell
            label="智能体 ID"
            value={
              <span className="font-mono text-xs tabular-nums text-text-base">
                #{agent.id}
              </span>
            }
          />
          <InfoWell
            label="创建时间"
            value={
              <span className="font-mono text-xs tabular-nums text-text-secondary">
                {dayjs(agent.created_at).format("YYYY-MM-DD HH:mm")}
              </span>
            }
          />

          {agent.model_name ? (
            <InfoWell
              label="模型标识"
              value={
                <span className="break-all font-mono text-xs text-text-base">
                  {agent.model_name}
                </span>
              }
            />
          ) : null}

          <InfoWell
            label="API 密钥"
            fullWidth={!agent.model_name}
            value={
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={agent.has_api_key ? "info" : "warning"}
                  className="gap-1.5 font-mono font-normal"
                >
                  <KeyRound className="h-3 w-3" />
                  {formatApiKey(agent)}
                </Badge>
                <span className="text-xs text-text-tertiary">
                  {agent.has_api_key
                    ? "密钥已加密保存，仅展示末 4 位"
                    : "尚未配置访问密钥"}
                </span>
              </div>
            }
          />

          {agent.api_endpoint ? (
            <InfoWell
              label="API 地址"
              fullWidth
              value={
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Link
                      className="h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <code
                      title={agent.api_endpoint}
                      className="truncate font-mono text-xs text-text-base"
                    >
                      {agent.api_endpoint}
                    </code>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] shrink-0 p-0 text-text-secondary hover:bg-surface hover:text-primary"
                    aria-label="复制 API 地址"
                    title="复制 API 地址"
                    onClick={async () => {
                      const ok = await copyTextSafe(agent.api_endpoint || "");
                      if (ok) {
                        showMessage.success("API地址已复制");
                      } else {
                        showMessage.error("复制失败");
                      }
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              }
            />
          ) : null}

          <InfoWell
            label="描述"
            fullWidth
            value={
              agent.description?.trim() ? (
                <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">
                  {agent.description}
                </p>
              ) : (
                <span className="text-xs text-text-tertiary">暂无描述</span>
              )
            }
          />

          {agent.system_prompt?.trim() ? (
            <InfoWell
              label="系统提示词"
              fullWidth
              value={
                <pre className="m-0 max-h-28 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-text-secondary">
                  {agent.system_prompt}
                </pre>
              }
            />
          ) : null}

          {agent.is_deleted || agent.deleted_at ? (
            <InfoWell
              label="删除记录"
              fullWidth
              value={
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="danger">已标记删除</Badge>
                  {agent.deleted_at ? (
                    <span className="font-mono text-xs tabular-nums text-text-tertiary">
                      {dayjs(agent.deleted_at).format("YYYY-MM-DD HH:mm")}
                    </span>
                  ) : null}
                </div>
              }
            />
          ) : null}
        </dl>

        <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-3.5 sm:justify-between sm:space-x-0">
          <div className="flex flex-wrap items-center gap-2">
            {onTestAgent ? (
              <Button
                type="button"
                variant="outline"
                disabled={isTesting}
                onClick={() => onTestAgent(agent.id, displayName)}
              >
                {isTesting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Zap className="h-4 w-4" />
                )}
                测试连接
              </Button>
            ) : null}
            {onEdit ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onClose();
                  onEdit(agent);
                }}
              >
                <Pencil className="h-4 w-4" />
                编辑配置
              </Button>
            ) : null}
          </div>
          <Button type="button" variant="outline" onClick={onClose}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AgentDetail;
