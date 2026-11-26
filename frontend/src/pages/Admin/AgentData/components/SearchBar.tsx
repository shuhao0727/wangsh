/**
 * 搜索栏 — 桌面单行一体化筛选工具条：关键词 + 班级/学年/智能体 + 学号/姓名 + 日期范围 + 查询/重置
 * 所有控件统一 --ws-control-height (36px) 与 13px/12px 字号，1280px–1920px 全程单行不折行。
 */

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HoverTip } from "@components/Common/HoverTip";
import { RotateCcw, Search, X } from "lucide-react";
import type { SearchFilterParams } from "@services/znt/types";
import { agentDataApi } from "@services/agents";
import { cn } from "@/lib/utils";

interface SearchBarProps {
  searchParams: SearchFilterParams;
  onSearch: (params: SearchFilterParams) => void;
  onReset: () => void;
  actionSlot?: React.ReactNode;
  className?: string;
}

const DEFAULT_FILTER_OPTIONS = {
  grades: [] as string[],
  classNames: [] as string[],
  agentNames: [] as string[],
};

type FormState = {
  keyword: string;
  student_id: string;
  student_name: string;
  class_name: string;
  grade: string;
  agent_name: string;
  start_date: string;
  end_date: string;
};

const EMPTY_FORM: FormState = {
  keyword: "",
  student_id: "",
  student_name: "",
  class_name: "",
  grade: "",
  agent_name: "",
  start_date: "",
  end_date: "",
};

const SearchBar: React.FC<SearchBarProps> = ({
  searchParams,
  onSearch,
  onReset,
  actionSlot,
  className,
}) => {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [filterOptions, setFilterOptions] = useState(DEFAULT_FILTER_OPTIONS);

  useEffect(() => {
    void agentDataApi.getFilterOptions().then((res) => {
      if (res.success) {
        setFilterOptions({
          grades: res.data.grades || [],
          classNames: res.data.class_names || [],
          agentNames: res.data.agent_names || [],
        });
      }
    });
  }, []);

  useEffect(() => {
    setForm({
      keyword: searchParams.keyword || "",
      student_id: searchParams.student_id || "",
      student_name: searchParams.student_name || "",
      class_name: searchParams.class_name || "",
      grade: searchParams.grade || "",
      agent_name: searchParams.agent_name || "",
      start_date: searchParams.start_date || "",
      end_date: searchParams.end_date || "",
    });
  }, [searchParams]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSearch = () => {
    const params: SearchFilterParams = {
      keyword: form.keyword || undefined,
      student_id: form.student_id || undefined,
      student_name: form.student_name || undefined,
      class_name: form.class_name || undefined,
      grade: form.grade || undefined,
      agent_name: form.agent_name || undefined,
      page: 1,
      page_size: searchParams.page_size || 20,
    };
    if (form.start_date && form.end_date) {
      params.start_date = form.start_date;
      params.end_date = form.end_date;
    }
    onSearch(params);
  };

  const handleReset = () => {
    setForm(EMPTY_FORM);
    onReset();
  };

  const hasDateRange = Boolean(form.start_date || form.end_date);

  return (
    <div
      className={cn(
        "ws-admin-filter-bar flex flex-none flex-wrap items-center gap-1.5 xl:flex-nowrap",
        className,
      )}
      role="search"
      aria-label="使用记录筛选"
    >
      {/* 关键词搜索 */}
      <div className="relative min-w-[7.5rem] flex-1">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary"
          aria-hidden="true"
        />
        <Input
          id="usage-filter-keyword"
          aria-label="搜索问题或回答"
          placeholder="搜索问题或回答..."
          value={form.keyword}
          onChange={(e) => setField("keyword", e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSearch();
          }}
          className={cn(
            "h-[var(--ws-control-height)] pl-8 text-sm",
            form.keyword ? "pr-7" : "pr-2.5",
          )}
        />
        {form.keyword ? (
          <button
            type="button"
            aria-label="清空关键词"
            title="清空关键词"
            onClick={() => setField("keyword", "")}
            className="absolute right-1.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-surface-3)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {/* 班级 / 学年 / 智能体 */}
      <Select
        value={form.class_name || "__none__"}
        onValueChange={(v) => setField("class_name", v === "__none__" ? "" : v)}
      >
        <SelectTrigger
          id="usage-filter-class"
          aria-label="班级"
          className="h-[var(--ws-control-height)] w-[6.375rem] shrink-0 px-2.5 text-sm 2xl:w-[7.25rem]"
        >
          <SelectValue placeholder="班级" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__" className="text-sm">
            全部班级
          </SelectItem>
          {filterOptions.classNames.map((c) => (
            <SelectItem key={c} value={c} className="text-sm">
              {c}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={form.grade || "__none__"}
        onValueChange={(v) => setField("grade", v === "__none__" ? "" : v)}
      >
        <SelectTrigger
          id="usage-filter-year"
          aria-label="学年"
          className="h-[var(--ws-control-height)] w-[6.375rem] shrink-0 px-2.5 text-sm 2xl:w-[6.75rem]"
        >
          <SelectValue placeholder="学年" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__" className="text-sm">
            全部学年
          </SelectItem>
          {filterOptions.grades.map((g) => (
            <SelectItem key={g} value={g} className="text-sm">
              {g}级
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={form.agent_name || "__none__"}
        onValueChange={(v) => setField("agent_name", v === "__none__" ? "" : v)}
      >
        <SelectTrigger
          id="usage-filter-agent"
          aria-label="智能体"
          className="h-[var(--ws-control-height)] w-[7.75rem] shrink-0 px-2.5 text-sm 2xl:w-[8.75rem]"
        >
          <SelectValue placeholder="智能体" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__" className="text-sm">
            全部智能体
          </SelectItem>
          {filterOptions.agentNames.map((a) => (
            <SelectItem key={a} value={a} className="text-sm">
              {a}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* 学号 / 姓名 */}
      <Input
        id="usage-filter-student"
        aria-label="学号"
        placeholder="学号"
        value={form.student_id}
        onChange={(e) => setField("student_id", e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSearch();
        }}
        className="h-[var(--ws-control-height)] w-[5.25rem] shrink-0 px-2.5 font-mono text-sm tabular-nums placeholder:font-sans 2xl:w-[6.5rem]"
      />

      <Input
        id="usage-filter-name"
        aria-label="姓名"
        placeholder="姓名"
        value={form.student_name}
        onChange={(e) => setField("student_name", e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSearch();
        }}
        className="h-[var(--ws-control-height)] w-[4.5rem] shrink-0 px-2.5 text-sm 2xl:w-[5.5rem]"
      />

      {/* 使用日期范围（使用原生日期选择图标，不再叠放重复图标） */}
      <div
        className="inline-flex h-[var(--ws-control-height)] shrink-0 items-center rounded-sm border border-[var(--ws-control-border)] bg-[var(--ws-control-bg)] px-1.5 transition-colors hover:border-[var(--ws-color-border-strong)] focus-within:border-primary focus-within:bg-surface focus-within:ring-2 focus-within:ring-[var(--ws-color-primary-light)]"
        role="group"
        aria-label="使用日期范围"
      >
        <Input
          type="date"
          aria-label="开始日期"
          value={form.start_date}
          onChange={(e) => setField("start_date", e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSearch();
          }}
          className="h-full w-[7.75rem] border-0 bg-transparent px-1 font-mono text-xs tabular-nums shadow-none focus-visible:bg-transparent focus-visible:ring-0 2xl:w-[8.125rem]"
        />
        <span className="shrink-0 px-0.5 text-xs text-text-tertiary">至</span>
        <Input
          type="date"
          aria-label="结束日期"
          value={form.end_date}
          onChange={(e) => setField("end_date", e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSearch();
          }}
          className="h-full w-[7.75rem] border-0 bg-transparent px-1 font-mono text-xs tabular-nums shadow-none focus-visible:bg-transparent focus-visible:ring-0 2xl:w-[8.125rem]"
        />
        {hasDateRange ? (
          <button
            type="button"
            aria-label="清空日期范围"
            title="清空日期范围"
            onClick={() =>
              setForm((prev) => ({ ...prev, start_date: "", end_date: "" }))
            }
            className="ml-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-surface-3)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {/* 查询 / 重置 */}
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          onClick={handleSearch}
          className="h-[var(--ws-control-height)] shrink-0 px-3 text-sm"
        >
          <Search className="h-3.5 w-3.5" />
          查询
        </Button>
        <HoverTip title="重置筛选">
          <Button
            type="button"
            variant="ghost"
            onClick={handleReset}
            aria-label="重置筛选"
            title="重置筛选"
            className="h-[var(--ws-control-height)] w-[var(--ws-control-height)] shrink-0 px-0 text-sm text-text-secondary hover:bg-surface-2 hover:text-primary 2xl:w-auto 2xl:px-2.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">重置</span>
          </Button>
        </HoverTip>
        {actionSlot}
      </div>
    </div>
  );
};

export default SearchBar;
