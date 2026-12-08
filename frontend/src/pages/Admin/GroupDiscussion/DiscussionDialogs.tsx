import React from "react";
import { Copy, Loader2, Search, Sparkles, X } from "lucide-react";
import LazyMarkdownContent from "@components/Common/LazyMarkdownContent";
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { User } from "@services/users";
import type { GroupDiscussionMember } from "@services/agents";
import {
  COMPARE_ANALYSIS_TEMPLATES,
  MUTE_DURATION_OPTIONS,
  getAvatarTone,
  getInitial,
  type CompareFormState,
} from "./constants";

interface AgentSelectItem {
  id: number;
  name?: string | null;
  agent_name?: string | null;
  agent_type?: string | null;
}

export interface CompareState {
  loading: boolean;
  result: string;
  lastAnalysisId: number | null;
  useCache: boolean;
}

export interface MuteDialogState {
  visible: boolean;
  target: GroupDiscussionMember | null;
  durationType: "10m" | "1h" | "24h" | "custom";
  customMinutes: number;
  loading: boolean;
}

export interface ProfileDialogState {
  visible: boolean;
  title: string;
  content: string;
}

interface CompareAnalysisDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedCount: number;
  agents: AgentSelectItem[];
  compareForm: CompareFormState;
  setCompareForm: React.Dispatch<React.SetStateAction<CompareFormState>>;
  compareState: CompareState;
  setCompareState: React.Dispatch<React.SetStateAction<CompareState>>;
  onStartCompare: () => void;
  onCopyText: (text: string) => void;
}

export const CompareAnalysisDialog: React.FC<CompareAnalysisDialogProps> = ({
  open,
  onOpenChange,
  selectedCount,
  agents,
  compareForm,
  setCompareForm,
  compareState,
  setCompareState,
  onStartCompare,
  onCopyText,
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex h-[90vh] w-[92vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
      <DialogHeader className="border-b border-[var(--ws-color-border-secondary)] bg-surface-2 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2.5 pr-6">
          <DialogTitle className="text-base font-medium text-text-base">深度分析</DialogTitle>
          <Badge
            variant={compareForm.analysisType === "cross_system" ? "violet" : "indigo"}
            className="font-mono tabular-nums"
          >
            已选 {selectedCount} 个会话
          </Badge>
        </div>
        <DialogDescription className="sr-only">
          对已选小组讨论会话执行横向比较或跨系统深度分析。
        </DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 overflow-y-auto bg-surface px-6 py-5">
        <div className="divide-y divide-[var(--ws-color-border-secondary)]">
          <div className="space-y-4 pb-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-5">
                <label
                  htmlFor="gd-compare-agent"
                  className="block text-xs font-medium text-text-secondary"
                >
                  使用智能体
                </label>
                <Select
                  value={compareForm.agentId || "__none__"}
                  onValueChange={(value) =>
                    setCompareForm((prev) => ({
                      ...prev,
                      agentId: value === "__none__" ? "" : value,
                    }))
                  }
                >
                  <SelectTrigger
                    id="gd-compare-agent"
                    className="h-[var(--ws-control-height)] text-sm"
                  >
                    <SelectValue placeholder="请选择智能体" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="text-sm">
                      请选择智能体
                    </SelectItem>
                    {agents.map((agent) => (
                      <SelectItem key={agent.id} value={String(agent.id)} className="text-sm">
                        {`${agent.agent_name || agent.name}（${agent.agent_type}）`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-3">
                <label
                  htmlFor="gd-compare-bucket"
                  className="block text-xs font-medium text-text-secondary"
                >
                  时间桶
                </label>
                <Select
                  value={String(compareForm.bucketSeconds)}
                  onValueChange={(value) =>
                    setCompareForm((prev) => ({ ...prev, bucketSeconds: Number(value) }))
                  }
                >
                  <SelectTrigger
                    id="gd-compare-bucket"
                    className="h-[var(--ws-control-height)] font-mono text-sm tabular-nums"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="180" className="text-sm">
                      3 分钟
                    </SelectItem>
                    <SelectItem value="300" className="text-sm">
                      5 分钟
                    </SelectItem>
                    <SelectItem value="600" className="text-sm">
                      10 分钟
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-4">
                <label
                  htmlFor="gd-compare-type"
                  className="block text-xs font-medium text-text-secondary"
                >
                  分析类型
                </label>
                <Select
                  value={compareForm.analysisType}
                  onValueChange={(value) =>
                    setCompareForm((prev) => ({ ...prev, analysisType: value }))
                  }
                >
                  <SelectTrigger
                    id="gd-compare-type"
                    className="h-[var(--ws-control-height)] text-sm"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="learning_compare" className="text-sm">
                      横向对比分析
                    </SelectItem>
                    <SelectItem value="cross_system" className="text-sm">
                      跨系统关联分析
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-text-tertiary">预设模板</span>
                {COMPARE_ANALYSIS_TEMPLATES.map((tpl) => (
                  <Button
                    key={tpl.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setCompareForm((prev) => ({ ...prev, prompt: tpl.prompt }))}
                  >
                    {tpl.label}
                  </Button>
                ))}
                {compareForm.prompt ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-text-tertiary hover:text-text-base"
                    onClick={() => setCompareForm((prev) => ({ ...prev, prompt: "" }))}
                  >
                    清空
                  </Button>
                ) : null}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
                <span>使用缓存</span>
                <Switch
                  aria-label="切换对比分析缓存"
                  checked={compareState.useCache}
                  onCheckedChange={(checked) =>
                    setCompareState((prev) => ({ ...prev, useCache: checked }))
                  }
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gd-compare-prompt"
                className="block text-xs font-medium text-text-secondary"
              >
                自定义 Prompt（可选，留空使用默认模板）
              </label>
              <Textarea
                id="gd-compare-prompt"
                rows={4}
                placeholder="输入你的分析指令..."
                value={compareForm.prompt}
                onChange={(e) =>
                  setCompareForm((prev) => ({ ...prev, prompt: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="pt-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h4 className="m-0 text-sm font-medium text-text-base">分析结果</h4>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!compareState.result}
                onClick={() => onCopyText(compareState.result)}
              >
                <Copy className="h-3.5 w-3.5" />
                复制
              </Button>
            </div>

            {compareState.loading ? (
              <div className="flex items-center gap-3 rounded-[var(--ws-radius-sm)] bg-primary-soft px-4 py-4 text-sm text-primary">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span>
                  正在调用智能体分析，请耐心等待（可能需要{" "}
                  <span className="font-mono tabular-nums">30–120</span> 秒）...
                </span>
              </div>
            ) : compareState.result ? (
              <div className="overflow-x-auto rounded-[var(--ws-radius-sm)] bg-surface-2 p-4">
                <LazyMarkdownContent content={compareState.result} className="text-sm leading-6" />
              </div>
            ) : (
              <p className="m-0 text-sm text-text-tertiary">
                暂无结果，请点击右下角「开始分析」
              </p>
            )}
          </div>
        </div>
      </div>

      <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-footer-bg)] px-6 py-3.5 sm:space-x-0">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          关闭
        </Button>
        <Button type="button" onClick={onStartCompare} disabled={compareState.loading}>
          {compareState.loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          开始分析
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

interface MuteMemberDialogProps {
  muteState: MuteDialogState;
  setMuteState: React.Dispatch<React.SetStateAction<MuteDialogState>>;
  onConfirmMute: () => void;
}

export const MuteMemberDialog: React.FC<MuteMemberDialogProps> = ({
  muteState,
  setMuteState,
  onConfirmMute,
}) => (
  <Dialog
    open={muteState.visible}
    onOpenChange={(open) => !open && setMuteState((prev) => ({ ...prev, visible: false }))}
  >
    <DialogContent className="w-[92vw] sm:max-w-md">
      <DialogHeader>
        <DialogTitle>禁言成员</DialogTitle>
        <DialogDescription className="sr-only">
          设置当前小组成员的禁言时长。
        </DialogDescription>
      </DialogHeader>

      {muteState.target ? (
        <div className="flex items-center gap-3 rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-3.5 py-2.5">
          <span
            className={cn(
              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-medium select-none",
              getAvatarTone(muteState.target.user_id),
            )}
            aria-hidden="true"
          >
            {getInitial(muteState.target.full_name || muteState.target.username)}
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-text-base">
              {muteState.target.full_name || muteState.target.username || "未知成员"}
            </div>
            <div className="mt-0.5 truncate font-mono text-xs tabular-nums text-text-tertiary">
              ID #{muteState.target.user_id}
              {muteState.target.student_id ? ` · 学号 ${muteState.target.student_id}` : ""}
            </div>
          </div>
        </div>
      ) : null}

      <div className="space-y-3">
        <p className="m-0 text-xs font-medium text-text-secondary">选择禁言时长</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="禁言时长">
          {MUTE_DURATION_OPTIONS.map((option) => {
            const checked = muteState.durationType === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-[var(--ws-radius-sm)] border px-3 py-2.5 transition-colors",
                  checked
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-[var(--ws-color-border-secondary)] bg-surface text-text-base hover:border-[var(--ws-color-border)] hover:bg-surface-2",
                )}
              >
                <input
                  type="radio"
                  name="mute-duration"
                  value={option.value}
                  checked={checked}
                  className="mt-0.5 accent-primary"
                  onChange={(e) => {
                    const value = e.target.value as "10m" | "1h" | "24h" | "custom";
                    const minutes =
                      value === "10m"
                        ? 10
                        : value === "1h"
                          ? 60
                          : value === "24h"
                            ? 1440
                            : muteState.customMinutes;
                    setMuteState((prev) => ({
                      ...prev,
                      durationType: value,
                      customMinutes: minutes,
                    }));
                  }}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium leading-tight">{option.label}</span>
                  <span className="mt-0.5 block text-xs text-text-tertiary">{option.desc}</span>
                </span>
              </label>
            );
          })}
        </div>

        {muteState.durationType === "custom" ? (
          <div className="flex items-center gap-2 pt-1">
            <label
              htmlFor="gd-mute-custom-minutes"
              className="text-xs font-medium text-text-secondary"
            >
              自定义时长
            </label>
            <Input
              id="gd-mute-custom-minutes"
              type="number"
              className="h-[var(--ws-control-height)] w-28 font-mono tabular-nums"
              min={1}
              value={muteState.customMinutes}
              onChange={(e) => {
                const next = Number(e.target.value);
                setMuteState((prev) => ({
                  ...prev,
                  customMinutes: Number.isFinite(next) && next > 0 ? next : 1,
                }));
              }}
            />
            <span className="text-sm text-text-tertiary">分钟</span>
          </div>
        ) : null}
      </div>

      <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:space-x-0">
        <Button
          type="button"
          variant="outline"
          onClick={() => setMuteState((prev) => ({ ...prev, visible: false }))}
        >
          取消
        </Button>
        <Button type="button" onClick={onConfirmMute} disabled={muteState.loading}>
          {muteState.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          确认禁言
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

interface AddMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  keyword: string;
  onKeywordChange: (value: string) => void;
  onClearSearch: () => void;
  loading: boolean;
  users: User[];
  selectedUserId: number | null;
  onSelectUser: (id: number) => void;
  submitting: boolean;
  onConfirmAdd: () => void;
}

export const AddMemberDialog: React.FC<AddMemberDialogProps> = ({
  open,
  onOpenChange,
  keyword,
  onKeywordChange,
  onClearSearch,
  loading,
  users,
  selectedUserId,
  onSelectUser,
  submitting,
  onConfirmAdd,
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="w-[92vw] sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>添加成员</DialogTitle>
        <DialogDescription className="sr-only">
          搜索并选择用户添加到当前讨论会话。
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="gd-user-search" className="block text-xs font-medium text-text-secondary">
            搜索用户（姓名 / 学号）
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
              aria-hidden="true"
            />
            <Input
              id="gd-user-search"
              placeholder="输入姓名或学号搜索"
              className={cn(
                "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)]",
                keyword && "pr-8",
              )}
              value={keyword}
              onChange={(e) => onKeywordChange(e.target.value)}
            />
            {keyword ? (
              <button
                type="button"
                aria-label="清空搜索"
                title="清空搜索"
                onClick={onClearSearch}
                className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-surface-3)] hover:text-text-base"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-surface">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-text-tertiary">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>搜索中...</span>
            </div>
          ) : users.length === 0 ? (
            <div className="py-8 text-center text-sm text-text-tertiary">
              {keyword.trim() ? "未找到匹配用户" : "请输入姓名或学号关键词进行搜索"}
            </div>
          ) : (
            <div className="divide-y divide-[var(--ws-color-border-secondary)]">
              {users.map((user) => {
                const selected = selectedUserId === user.id;
                const secondaryId = user.student_id || user.username || "-";
                return (
                  <button
                    key={user.id}
                    type="button"
                    className={cn(
                      "relative flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      selected
                        ? "bg-primary-soft text-primary before:absolute before:inset-y-1.5 before:left-0.5 before:w-[0.1875rem] before:rounded-full before:bg-primary"
                        : "bg-transparent hover:bg-[var(--ws-table-row-hover)]",
                    )}
                    onClick={() => onSelectUser(user.id)}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cn(
                          "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium select-none",
                          getAvatarTone(user.id),
                        )}
                        aria-hidden="true"
                      >
                        {getInitial(user.full_name || user.username)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-text-base">
                          {user.full_name || "-"}
                        </div>
                        <div className="truncate font-mono text-xs tabular-nums text-text-tertiary">
                          {secondaryId}
                        </div>
                      </div>
                    </div>
                    {selected ? (
                      <Badge variant="primary" className="shrink-0">
                        已选
                      </Badge>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:space-x-0">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          取消
        </Button>
        <Button type="button" onClick={onConfirmAdd} disabled={!selectedUserId || submitting}>
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          添加
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

interface StudentLearningProfileDialogProps {
  profileDialog: ProfileDialogState;
  onClose: () => void;
  onCopyText: (text: string) => void;
}

export const StudentLearningProfileDialog: React.FC<StudentLearningProfileDialogProps> = ({
  profileDialog,
  onClose,
  onCopyText,
}) => (
  <Dialog open={profileDialog.visible} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="w-[92vw] sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>{profileDialog.title || "学习画像"}</DialogTitle>
        <DialogDescription className="sr-only">
          查看或复制生成的学生学习画像分析报告。
        </DialogDescription>
      </DialogHeader>
      <div className="max-h-[60vh] overflow-y-auto rounded-[var(--ws-radius-sm)] bg-surface-2 p-4">
        {profileDialog.content ? (
          <div className="overflow-x-auto">
            <LazyMarkdownContent content={profileDialog.content} className="text-sm leading-6" />
          </div>
        ) : (
          <p className="m-0 text-sm text-text-tertiary">暂无内容</p>
        )}
      </div>
      <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:space-x-0">
        {profileDialog.content ? (
          <Button type="button" variant="outline" onClick={() => onCopyText(profileDialog.content)}>
            <Copy className="h-3.5 w-3.5" />
            复制内容
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={onClose}>
          关闭
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
