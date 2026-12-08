import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { XBK_GRADES, type XbkGrade } from "../grades";
import type { XbkFilterState, XbkTab } from "../types";
import type { XbkStudentStatus } from "@services";

export type XbkFilterBarProps = {
  yearDraft: string;
  onYearDraftChange: (value: string) => void;
  onYearCommit: (value: string) => void;
  years: string[];
  filters: XbkFilterState;
  setFilters: (
    updater: XbkFilterState | ((prev: XbkFilterState) => XbkFilterState),
  ) => void;
  termOptions: string[];
  classOptions: { value: string; label: string }[];
  allValue: string;
  normalizeYear: (value: string) => string | null | undefined;
  isFullYear: (value: string) => boolean;
  activeTab: XbkTab;
  onReset: () => void;
};

const SEARCH_PLACEHOLDERS: Record<XbkTab, string> = {
  course_results: "学号、姓名、班级、课程...",
  students: "学号、姓名或班级...",
  courses: "课程代码、名称、教师或地点...",
  unselected: "学号、姓名或班级...",
  suspended: "学号、姓名或班级...",
  analytics: "搜索...",
};

const XbkFilterBar: React.FC<XbkFilterBarProps> = ({
  yearDraft,
  onYearDraftChange,
  onYearCommit,
  years,
  filters,
  setFilters,
  termOptions,
  classOptions,
  allValue,
  normalizeYear,
  isFullYear,
  activeTab,
  onReset,
}) => {
  const [searchDraft, setSearchDraft] = useState(filters.search_text || "");
  const searchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSearchDraft(filters.search_text || "");
  }, [filters.search_text]);

  useEffect(
    () => () => {
      if (searchTimerRef.current !== null) {
        window.clearTimeout(searchTimerRef.current);
      }
    },
    [],
  );

  const commitSearch = (rawValue: string) => {
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    const nextValue = rawValue || undefined;
    setFilters((prev) =>
      prev.search_text === nextValue
        ? prev
        : { ...prev, search_text: nextValue },
    );
  };

  return (
    <Card className="xbk-sidebar-card">
      <div className="xbk-filter-body">
        <div className="xbk-filter-field">
          <label htmlFor="xbk-filter-year">学年</label>
          <div className="xbk-year-combobox">
            <Input
              id="xbk-filter-year"
              className="h-[var(--ws-control-height)] text-sm font-mono tabular-nums"
              aria-label="学年"
              placeholder="如 2026-2027"
              value={yearDraft}
              onChange={(e) => {
                const next = e.target.value;
                onYearDraftChange(next);
                if (isFullYear(next.trim())) {
                  onYearCommit(next);
                }
              }}
              onBlur={() => {
                const normalized = normalizeYear(yearDraft);
                if (normalized) {
                  onYearDraftChange(normalized);
                  onYearCommit(normalized);
                } else if (!yearDraft.trim()) {
                  onYearDraftChange("");
                  onYearCommit("");
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="xbk-year-combobox-trigger"
                  aria-label="选择已有学年"
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-64 overflow-y-auto">
                <DropdownMenuItem
                  onSelect={() => {
                    onYearDraftChange("");
                    setFilters((prev) => ({
                      ...prev,
                      year: undefined,
                      class_name: undefined,
                    }));
                  }}
                >
                  全部学年
                </DropdownMenuItem>
                {years.map((year) => (
                  <DropdownMenuItem
                    key={year}
                    onSelect={() => {
                      onYearDraftChange(year);
                      setFilters((prev) => ({
                        ...prev,
                        year,
                        class_name: undefined,
                      }));
                    }}
                  >
                    {year}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {yearDraft.trim() && !normalizeYear(yearDraft) ? (
            <p className="col-span-2 mt-1 whitespace-nowrap text-xs text-[var(--ws-color-warning)]">
              格式：YYYY-YYYY
            </p>
          ) : null}
        </div>

        <div className="xbk-filter-field">
          <label htmlFor="xbk-filter-term">学期</label>
          <Select
            value={filters.term || allValue}
            onValueChange={(value) =>
              setFilters((prev) => ({
                ...prev,
                term: value === allValue ? undefined : value,
              }))
            }
          >
            <SelectTrigger
              id="xbk-filter-term"
              className="h-[var(--ws-control-height)] text-sm"
              aria-label="学期"
            >
              <SelectValue placeholder="选择学期" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={allValue}>全部学期</SelectItem>
              {termOptions.map((term) => (
                <SelectItem key={term} value={term}>
                  {term}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="xbk-filter-field">
          <label htmlFor="xbk-filter-grade">年级</label>
          <Select
            value={filters.grade || allValue}
            onValueChange={(value) =>
              setFilters((prev) => ({
                ...prev,
                grade:
                  value === allValue ? undefined : (value as XbkGrade),
                class_name: undefined,
              }))
            }
          >
            <SelectTrigger
              id="xbk-filter-grade"
              className="h-[var(--ws-control-height)] text-sm"
              aria-label="年级"
            >
              <SelectValue placeholder="选择年级" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={allValue}>全部年级</SelectItem>
              {XBK_GRADES.map((grade) => (
                <SelectItem key={grade} value={grade}>
                  {grade}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {activeTab !== "courses" && (
          <div className="xbk-filter-field">
            <label htmlFor="xbk-filter-class">班级</label>
            <Select
              value={filters.class_name || allValue}
              onValueChange={(value) =>
                setFilters((prev) => ({
                  ...prev,
                  class_name: value === allValue ? undefined : value,
                }))
              }
            >
              <SelectTrigger
                id="xbk-filter-class"
                className="h-[var(--ws-control-height)] text-sm"
                aria-label="班级"
              >
                <SelectValue placeholder="选择班级" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={allValue}>全部班级</SelectItem>
                {classOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {activeTab === "students" && (
          <div className="xbk-filter-field">
            <label htmlFor="xbk-filter-status">状态</label>
            <Select
              value={filters.status || allValue}
              onValueChange={(value) =>
                setFilters((prev) => ({
                  ...prev,
                  status:
                    value === allValue
                      ? undefined
                      : (value as XbkStudentStatus),
                }))
              }
            >
              <SelectTrigger
                id="xbk-filter-status"
                className="h-[var(--ws-control-height)] text-sm"
                aria-label="学生状态"
              >
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={allValue}>全部状态</SelectItem>
                <SelectItem value="active">在读</SelectItem>
                <SelectItem value="suspended">休学</SelectItem>
                <SelectItem value="exempt">免修</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {activeTab === "course_results" && (
          <div className="xbk-filter-field">
            <label htmlFor="xbk-filter-selection-status">选课</label>
            <Select
              value={filters.selection_status || allValue}
              onValueChange={(value) =>
                setFilters((prev) => ({
                  ...prev,
                  selection_status:
                    value === allValue
                      ? undefined
                      : (value as XbkFilterState["selection_status"]),
                }))
              }
            >
              <SelectTrigger
                id="xbk-filter-selection-status"
                className="h-[var(--ws-control-height)] text-sm"
                aria-label="选课状态"
              >
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={allValue}>全部</SelectItem>
                <SelectItem value="selected">已选</SelectItem>
                <SelectItem value="unselected">未选</SelectItem>
                <SelectItem value="suspended">休学/免修</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {activeTab !== "analytics" && (
          <div className="xbk-filter-field">
            <label htmlFor="xbk-filter-search">搜索</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
              <Input
                id="xbk-filter-search"
                aria-label="搜索"
                className="h-[var(--ws-control-height)] text-sm pl-[var(--ws-search-input-padding-start)]"
                value={searchDraft}
                placeholder={SEARCH_PLACEHOLDERS[activeTab]}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchDraft(next);
                  if (searchTimerRef.current !== null) {
                    window.clearTimeout(searchTimerRef.current);
                  }
                  if (!next) {
                    commitSearch("");
                    return;
                  }
                  searchTimerRef.current = window.setTimeout(() => {
                    commitSearch(next);
                  }, 150);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitSearch(searchDraft);
                  }
                }}
                onBlur={() => {
                  if (searchTimerRef.current !== null || searchDraft !== (filters.search_text || "")) {
                    commitSearch(searchDraft);
                  }
                }}
              />
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-border">
          <Button
            variant="ghost"
            size="sm"
            className="w-full h-[var(--ws-control-height)] text-sm"
            onClick={() => {
              if (searchTimerRef.current !== null) {
                window.clearTimeout(searchTimerRef.current);
                searchTimerRef.current = null;
              }
              setSearchDraft("");
              onReset();
            }}
          >
            重置筛选
          </Button>
        </div>
      </div>
    </Card>
  );
};

export default XbkFilterBar;
