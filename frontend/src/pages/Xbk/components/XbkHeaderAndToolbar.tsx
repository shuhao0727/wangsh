import React from "react";
import {
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  ClipboardList,
  CopyPlus,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Users,
  Wand2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { XbkExportType, XbkScope, XbkSummary } from "@services";
import type { XbkTab } from "../types";

export interface XbkHeaderAndToolbarProps {
  summary: XbkSummary | null | undefined;
  summaryLoading: boolean;
  canEdit: boolean;
  activeTab: XbkTab;
  dataLoading: boolean;
  refreshing: boolean;
  exportingCurrent: boolean;
  onRefresh: () => void;
  onOpenCreate: (kind: XbkScope) => void;
  onOpenImport: (scope: XbkScope) => void;
  onOpenWorkbookImport: () => void;
  onOpenExport: (type: XbkExportType) => void;
  onExportCurrent: () => void;
  onOpenBatchModal: (mode: "selection" | "transfer" | "clone") => void;
  onOpenDelete: () => void;
}

export type XbkKpiJumpTarget = {
  tab: XbkTab;
  selectionStatus?: "selected";
  analyticsSubView?: "courses" | "classes" | "matrix";
};

export const XbkHeaderKpis: React.FC<{
  summary: XbkSummary | null | undefined;
  summaryLoading: boolean;
  onKpiJump?: (target: XbkKpiJumpTarget) => void;
}> = ({ summary, summaryLoading, onKpiJump }) => {
  const showDash = summaryLoading || !summary;
  const students = summary?.students ?? 0;
  const courses = summary?.courses ?? 0;
  const selections = summary?.selections ?? 0;
  const unselected = summary?.unselected_count ?? 0;
  const suspended = summary?.suspended_count ?? 0;
  const overbooked = summary?.overbooked_bucket_count ?? 0;

  return (
    <div className="xbk-kpis">
      <button
        type="button"
        className="xbk-kpi-item xbk-kpi-btn"
        onClick={() => onKpiJump?.({ tab: "students" })}
        title="查看学生名册"
      >
        <span className="label">学生</span>
        <span className="value">{showDash ? "—" : students}</span>
      </button>
      <button
        type="button"
        className="xbk-kpi-item xbk-kpi-btn"
        onClick={() => onKpiJump?.({ tab: "courses" })}
        title="查看课程目录"
      >
        <span className="label">课程</span>
        <span className="value">{showDash ? "—" : courses}</span>
      </button>
      <button
        type="button"
        className="xbk-kpi-item xbk-kpi-btn"
        onClick={() =>
          onKpiJump?.({ tab: "course_results", selectionStatus: "selected" })
        }
        title="筛选已选学生"
      >
        <span className="label">已选</span>
        <span className="value">
          {showDash ? "—" : selections}
          {!showDash && typeof summary?.completion_rate === "number" && (
            <span className="ml-1 text-xs font-normal text-text-tertiary">
              ({summary.completion_rate}%)
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        className={`xbk-kpi-item xbk-kpi-btn ${unselected > 0 ? "warn" : ""}`}
        onClick={() => onKpiJump?.({ tab: "unselected" })}
        title="查看未选学生名单"
      >
        <span className="label">未选</span>
        <span className="value">{showDash ? "—" : unselected}</span>
      </button>
      <button
        type="button"
        className="xbk-kpi-item xbk-kpi-btn"
        onClick={() => onKpiJump?.({ tab: "suspended" })}
        title="查看休学/免修学生名单"
      >
        <span className="label">休学/免修</span>
        <span className="value">{showDash ? "—" : suspended}</span>
      </button>
      {!showDash && overbooked > 0 && (
        <button
          type="button"
          className="xbk-kpi-item xbk-kpi-btn"
          onClick={() =>
            onKpiJump?.({ tab: "analytics", analyticsSubView: "matrix" })
          }
          title="查看超额班级容量矩阵"
        >
          <Badge variant="danger" className="font-mono tabular-nums">
            超额 {overbooked}
          </Badge>
        </button>
      )}
    </div>
  );
};

export const XbkPrimaryHeaderActions: React.FC<
  Pick<
    XbkHeaderAndToolbarProps,
    | "canEdit"
    | "activeTab"
    | "dataLoading"
    | "onOpenCreate"
    | "onOpenImport"
    | "onOpenWorkbookImport"
  >
> = ({
  canEdit,
  activeTab,
  dataLoading,
  onOpenCreate,
  onOpenImport,
  onOpenWorkbookImport,
}) => {
  if (!canEdit) return null;

  const createKind: XbkScope | null =
    activeTab === "students"
      ? "students"
      : activeTab === "courses"
        ? "courses"
        : activeTab === "course_results"
          ? "selections"
          : null;

  return (
    <div className="xbk-toolbar-group">
      {createKind && (
        <Button
          size="sm"
          onClick={() => onOpenCreate(createKind)}
          disabled={dataLoading}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {createKind === "selections" ? "分配选课" : "新增"}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" aria-label="导入数据菜单">
            <Upload className="h-4 w-4" aria-hidden="true" />
            导入
            <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onOpenWorkbookImport}>
            <FileSpreadsheet className="mr-2 h-4 w-4" aria-hidden="true" />
            导入学生选课表
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onOpenImport("students")}>
            <Users className="mr-2 h-4 w-4" aria-hidden="true" />
            导入学生名单
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onOpenImport("courses")}>
            <BookOpen className="mr-2 h-4 w-4" aria-hidden="true" />
            导入课程目录
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onOpenImport("selections")}>
            <ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />
            导入选课记录
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

export const XbkWorkspaceToolbar: React.FC<
  Pick<
    XbkHeaderAndToolbarProps,
    | "canEdit"
    | "activeTab"
    | "dataLoading"
    | "refreshing"
    | "exportingCurrent"
    | "onRefresh"
    | "onOpenExport"
    | "onExportCurrent"
    | "onOpenBatchModal"
    | "onOpenDelete"
  >
> = ({
  canEdit,
  activeTab,
  dataLoading,
  refreshing,
  exportingCurrent,
  onRefresh,
  onOpenExport,
  onExportCurrent,
  onOpenBatchModal,
  onOpenDelete,
}) => (
  <div className="xbk-toolbar" role="toolbar" aria-label="选课数据操作">
    {canEdit && (
      <div className="xbk-toolbar-group">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              aria-label="导出报表菜单"
              disabled={exportingCurrent}
            >
              {exportingCurrent ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              {exportingCurrent ? "导出中…" : "导出"}
              <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onOpenExport("course-selection")}>
              <FileSpreadsheet className="mr-2 h-4 w-4" aria-hidden="true" />
              导出学生选课表（可回导）
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpenExport("distribution")}>
              <Users className="mr-2 h-4 w-4" aria-hidden="true" />
              导出各班分发表
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpenExport("teacher-distribution")}>
              <BookOpen className="mr-2 h-4 w-4" aria-hidden="true" />
              导出教师分发表
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={exportingCurrent || activeTab === "analytics"}
              onSelect={onExportCurrent}
            >
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              {activeTab === "analytics"
                ? "统计视图不支持当前表导出"
                : "导出当前筛选结果"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" aria-label="教务工具菜单">
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              教务工具
              <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onOpenBatchModal("selection")}>
              <ArrowLeftRight className="mr-2 h-4 w-4" aria-hidden="true" />
              批量选课 / 对调 / 自动分配
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpenBatchModal("transfer")}>
              <Users className="mr-2 h-4 w-4" aria-hidden="true" />
              批量转班与容量校验
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpenBatchModal("clone")}>
              <CopyPlus className="mr-2 h-4 w-4" aria-hidden="true" />
              新学期复制与升年级
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={onOpenDelete}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              删除数据（彻底删除）
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    )}

    <div className="xbk-toolbar-group xbk-toolbar-maintenance">
      <Button
        variant="ghost"
        size="sm"
        onClick={onRefresh}
        disabled={dataLoading || refreshing}
      >
        {dataLoading || refreshing ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        )}
        刷新
      </Button>
    </div>
  </div>
);
