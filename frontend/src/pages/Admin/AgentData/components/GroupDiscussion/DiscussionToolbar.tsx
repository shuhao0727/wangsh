/** 小组讨论管理页顶部工具栏：日期范围、关键词、智能体筛选、导出与学生端开关。 */
import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { Download, Loader2, RotateCcw, Search, X } from "lucide-react";

export type DiscussionToolbarProps = {
  dateRange: [string, string];
  keyword: string;
  onKeywordChange: (value: string) => void;
  agents: { id: number; name?: string; agent_name?: string }[];
  selectedAgentId: number | null;
  onAgentChange: (value: number | null) => void;
  isLoading: boolean;
  isFetching?: boolean;
  exportLoading: boolean;
  onExport: () => void;
  frontendVisible: boolean;
  /** 切换学生端弹窗可见性：由主组件负责请求、提示与缓存失效。 */
  onFrontendVisibleChange: (enabled: boolean) => void | Promise<void>;
  /** 日期范围变化：回到第一页并重新拉取。 */
  onDateRangeChange: (range: [string, string]) => void;
  onResetPage: () => void;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  /** 当前筛选下的会话总数，用于控制导出入口展示。 */
  total: number;
  frontendVisibleLoading: boolean;
};

const DiscussionToolbar: React.FC<DiscussionToolbarProps> = ({
  dateRange,
  keyword,
  onKeywordChange,
  agents,
  selectedAgentId,
  onAgentChange,
  isLoading,
  isFetching = false,
  exportLoading,
  onExport,
  frontendVisible,
  onFrontendVisibleChange,
  frontendVisibleLoading,
  onDateRangeChange,
  onResetPage,
  hasActiveFilters = false,
  onResetFilters,
  total,
}) => (
  <div
    className="ws-admin-filter-bar flex flex-none flex-wrap items-center justify-between gap-2.5"
    role="toolbar"
    aria-label="小组讨论工具栏"
  >
    <form
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
      role="search"
      aria-label="小组讨论筛选"
      onSubmit={(event) => {
        event.preventDefault();
        onResetPage();
      }}
    >
      <div
        className="flex h-[var(--ws-control-height)] shrink-0 items-center gap-1 rounded-sm border border-[var(--ws-control-border)] bg-[var(--ws-control-bg)] px-1.5 transition-colors hover:border-[var(--ws-color-border-strong)] focus-within:border-primary focus-within:bg-surface focus-within:ring-2 focus-within:ring-[var(--ws-color-primary-light)]"
        role="group"
        aria-label="讨论日期范围"
      >
        <Input
          type="date"
          aria-label="开始日期"
          className="h-full w-[7.45rem] border-0 bg-transparent px-1 font-mono text-xs tabular-nums text-text-base shadow-none focus-visible:bg-transparent focus-visible:ring-0"
          value={dateRange[0]}
          onChange={(e) => onDateRangeChange([e.target.value, dateRange[1]])}
        />
        <span className="shrink-0 text-xs text-text-tertiary" aria-hidden="true">
          至
        </span>
        <Input
          type="date"
          aria-label="结束日期"
          className="h-full w-[7.45rem] border-0 bg-transparent px-1 font-mono text-xs tabular-nums text-text-base shadow-none focus-visible:bg-transparent focus-visible:ring-0"
          value={dateRange[1]}
          onChange={(e) => onDateRangeChange([dateRange[0], e.target.value])}
        />
      </div>

      <div className="relative min-w-[11.5rem] flex-1 sm:max-w-[19rem]">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
          aria-hidden="true"
        />
        <Input
          aria-label="搜索班级、组号或组名"
          className={cn(
            "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)]",
            keyword && "pr-8",
          )}
          value={keyword}
          onChange={(e) => onKeywordChange(e.target.value)}
          placeholder="搜索班级、组号或组名"
        />
        {keyword ? (
          <button
            type="button"
            aria-label="清空关键词"
            title="清空关键词"
            onClick={() => onKeywordChange("")}
            className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-surface-3)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      <Select
        value={selectedAgentId ? String(selectedAgentId) : "__none__"}
        onValueChange={(value) => onAgentChange(value === "__none__" ? null : Number(value))}
      >
        <SelectTrigger
          aria-label="分析智能体"
          className="h-[var(--ws-control-height)] w-40 shrink-0 text-sm"
        >
          <SelectValue placeholder="分析智能体" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__" className="text-sm">
            不指定智能体
          </SelectItem>
          {(agents || []).map((agent) => (
            <SelectItem key={agent.id} value={String(agent.id)} className="text-sm">
              {agent.agent_name || agent.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        className="h-[var(--ws-control-height)] shrink-0"
        type="submit"
        disabled={isLoading}
      >
        {isLoading || isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        查询
      </Button>

      {hasActiveFilters && onResetFilters ? (
        <Button
          type="button"
          variant="ghost"
          className="h-[var(--ws-control-height)] shrink-0 px-2.5 text-sm text-text-secondary hover:text-primary"
          onClick={onResetFilters}
          aria-label="重置筛选条件"
          title="重置筛选条件"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重置
        </Button>
      ) : null}
    </form>

    <div className="flex shrink-0 flex-wrap items-center gap-2">
      {total > 0 ? (
        <Button
          type="button"
          variant="outline"
          className="h-[var(--ws-control-height)] shrink-0"
          disabled={exportLoading}
          onClick={onExport}
          aria-label="导出讨论会话"
          title="导出当前筛选范围内的讨论会话为 Excel"
        >
          {exportLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          导出
        </Button>
      ) : null}

      <label
        className="inline-flex h-[var(--ws-control-height)] shrink-0 cursor-pointer items-center gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-surface px-3 text-xs font-medium text-text-secondary transition-colors hover:border-[var(--ws-color-border)]"
        title="控制学生在 AI 智能体页是否可见小组讨论入口"
      >
        <span
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full transition-colors",
            frontendVisible ? "bg-success" : "bg-[var(--ws-color-text-tertiary)] opacity-40",
          )}
          aria-hidden="true"
        />
        <span>学生端弹窗</span>
        <Switch
          aria-label="切换学生端弹窗可见性"
          checked={frontendVisible}
          disabled={frontendVisibleLoading}
          onCheckedChange={onFrontendVisibleChange}
        />
        {frontendVisibleLoading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-text-tertiary" />
        ) : null}
      </label>
    </div>
  </div>
);

export default DiscussionToolbar;
