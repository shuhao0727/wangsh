import React from "react";
import { AdminFilterBar } from "@components/Admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, RefreshCw, RotateCcw, Search, Trash2, X } from "lucide-react";
import { AgentTypeValues } from "@services/znt/types";
import { cn } from "@/lib/utils";

export type AgentStatusFilter = "all" | "active" | "inactive";

interface SearchBarProps {
  searchKeyword: string;
  selectedType: string;
  selectedStatus: AgentStatusFilter;
  selectedRowKeys: React.Key[];
  isRefreshing?: boolean;
  onSearchChange: (value: string) => void;
  onSearch: (value: string) => void;
  onTypeChange: (value: string) => void;
  onStatusChange: (value: AgentStatusFilter) => void;
  onRefresh: () => void;
  onReset: () => void;
  onBatchDelete: () => void;
  onAddAgent: () => void;
  className?: string;
}

const SearchBar: React.FC<SearchBarProps> = ({
  searchKeyword,
  selectedType,
  selectedStatus,
  selectedRowKeys,
  isRefreshing = false,
  onSearchChange,
  onSearch,
  onTypeChange,
  onStatusChange,
  onRefresh,
  onReset,
  onBatchDelete,
  onAddAgent,
  className,
}) => {
  const hasFilters =
    Boolean(searchKeyword.trim()) ||
    selectedType !== "all" ||
    selectedStatus !== "all";

  return (
    <AdminFilterBar
      className={cn("px-0", className)}
      searchSlot={
        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
            aria-hidden="true"
          />
          <Input
            aria-label="搜索智能体名称"
            placeholder="搜索智能体名称或描述..."
            value={searchKeyword}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onSearch((e.currentTarget as HTMLInputElement).value);
              }
            }}
            className={
              searchKeyword
                ? "pl-[var(--ws-search-input-padding-start)] pr-9"
                : "pl-[var(--ws-search-input-padding-start)]"
            }
          />
          {searchKeyword ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="absolute right-1 top-1/2 h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] -translate-y-1/2 p-0 text-text-tertiary hover:text-text-base"
              aria-label="清空搜索"
              title="清空搜索"
              onClick={() => {
                onSearchChange("");
                onSearch("");
              }}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      }
      filterSlot={
        <>
          <Select value={selectedType} onValueChange={onTypeChange}>
            <SelectTrigger aria-label="智能体类型" className="w-36">
              <SelectValue placeholder="全部类型" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-sm">全部类型</SelectItem>
              <SelectItem value={AgentTypeValues.GENERAL} className="text-sm">通用智能体</SelectItem>
              <SelectItem value={AgentTypeValues.DIFY} className="text-sm">Dify智能体</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={selectedStatus}
            onValueChange={(value) => onStatusChange(value as AgentStatusFilter)}
          >
            <SelectTrigger aria-label="启用状态" className="w-32">
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-sm">全部状态</SelectItem>
              <SelectItem value="active" className="text-sm">已启用</SelectItem>
              <SelectItem value="inactive" className="text-sm">已停用</SelectItem>
            </SelectContent>
          </Select>

          {hasFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onReset}
              aria-label="重置筛选"
              title="重置筛选"
              className="text-text-secondary hover:text-primary"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          ) : null}
        </>
      }
      bulkSlot={
        selectedRowKeys.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            className="border-transparent bg-error-soft text-destructive hover:bg-destructive hover:text-destructive-foreground"
            onClick={onBatchDelete}
          >
            <Trash2 className="h-4 w-4" />
            批量删除 ({selectedRowKeys.length})
          </Button>
        ) : undefined
      }
      actionSlot={
        <>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="刷新列表"
            title="刷新列表"
            className="text-text-secondary hover:text-primary"
          >
            <RefreshCw
              className={cn("h-4 w-4", isRefreshing && "animate-spin")}
            />
          </Button>
          <Button type="button" onClick={onAddAgent}>
            <Plus className="h-4 w-4" />
            新建智能体
          </Button>
        </>
      }
    />
  );
};

export default SearchBar;
