import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Loader2,
  Settings2,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  xbkDataApi,
  type XbkCourseResultRow,
  type XbkCourseRow,
  type XbkExportType,
  type XbkPublicConfig,
  type XbkScope,
  type XbkSelectionRow,
  type XbkStudentRow,
} from "@services";
import {
  useInvalidateXbk,
  useXbkListData,
  useXbkMeta,
  useXbkSummary,
} from "@/hooks/queries/useXbkQueries";
import { showMessage } from "@/lib/toast";
import { type ColumnDef as TanStackColumnDef, type RowSelectionState, useAppTable } from "@/lib/table";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import {
  FULL_ACADEMIC_YEAR_RE,
  formatAcademicYear,
  getCurrentAcademicYear,
  normalizeAcademicYear,
} from "../academicYear";
import { formatXbkClassName, sortXbkClassNames } from "../className";
import { buildXbkColumns, type ColumnDef } from "../columns";
import { useXbkPagination } from "../hooks/useXbkPagination";
import { useXbkFilters } from "../hooks/useXbkFilters";
import type { XbkTab } from "../types";
import { triggerBlobDownload } from "../utils/download";
import { extractXbkAsyncErrorMessage, extractXbkErrorMessage } from "../utils/error";
import { XbkAnalyticsView } from "./XbkAnalyticsView";
import { XbkBatchOpsModal, type XbkBatchModalMode } from "./XbkBatchOpsModal";
import { XbkCourseSelectionWorkbookModal } from "./XbkCourseSelectionWorkbookModal";
import { XbkDeleteModal } from "./XbkDeleteModal";
import { XbkEditModal } from "./XbkEditModal";
import { XbkExportModal } from "./XbkExportModal";
import XbkFilterBar from "./XbkFilterBar";
import {
  XbkHeaderKpis,
  type XbkKpiJumpTarget,
  XbkPrimaryHeaderActions,
  XbkWorkspaceToolbar,
} from "./XbkHeaderAndToolbar";
import { XbkImportModal } from "./XbkImportModal";

const FILTER_ALL = "__all__";
const CURRENT_ACADEMIC_YEAR = getCurrentAcademicYear();
const CURRENT_ACADEMIC_START = Number(CURRENT_ACADEMIC_YEAR.slice(0, 4));

const TAB_LABELS: Record<XbkTab, string> = {
  course_results: "选课总表",
  students: "学生名册",
  courses: "课程目录",
  unselected: "未选名单",
  suspended: "休学/免修",
  analytics: "统计与容量矩阵",
};

type RowKey<T> = string | ((record: T) => string);

const readValue = (record: Record<string, unknown>, dataIndex?: string) =>
  dataIndex ? record[dataIndex] : undefined;

const getCourseResultRowKey = (record: XbkCourseResultRow) =>
  [
    record.year,
    record.term,
    record.grade ?? "",
    record.class_name ?? "",
    record.student_no,
    record.course_code,
    record.course_name ?? "",
  ].join("::");

function LegacyConfigDataTable<T extends Record<string, unknown>>({
  columns,
  data,
  rowKey,
  loading = false,
  selectedStudentNos,
}: {
  columns: ColumnDef<T>[];
  data: T[];
  rowKey: RowKey<T>;
  loading?: boolean;
  selectedStudentNos?: ReadonlySet<string>;
}) {
  const resolveRowId = useCallback(
    (record: T, index: number) =>
      typeof rowKey === "function"
        ? rowKey(record)
        : String(record[rowKey as keyof T] ?? index),
    [rowKey],
  );

  const rowSelection = useMemo<RowSelectionState>(() => {
    if (!selectedStudentNos || selectedStudentNos.size === 0) return {};
    const next: RowSelectionState = {};
    data.forEach((record, index) => {
      const no = record.student_no;
      if (typeof no === "string" && selectedStudentNos.has(no)) {
        next[resolveRowId(record, index)] = true;
      }
    });
    return next;
  }, [data, resolveRowId, selectedStudentNos]);

  const tableColumns = useMemo<TanStackColumnDef<T>[]>(
    () =>
      columns.map((col, index) => ({
        id: String(col.key || col.dataIndex || index),
        header: () => col.title,
        size: typeof col.width === "number" ? col.width : undefined,
        accessorFn: (record: T) =>
          readValue(record, col.dataIndex as string | undefined),
        meta: col.ellipsis
          ? { cellClassName: "max-w-0 overflow-hidden" }
          : undefined,
        cell: ({ row }) => {
          const value = readValue(
            row.original,
            col.dataIndex as string | undefined,
          );
          const rendered = col.render
            ? col.render(value, row.original, row.index)
            : value === null || value === undefined || value === ""
              ? "-"
              : String(value);
          if (col.ellipsis && !col.render) {
            return <span className="xbk-cell-ellipsis">{rendered}</span>;
          }
          return rendered;
        },
      })),
    [columns],
  );

  const table = useAppTable({
    data,
    columns: tableColumns,
    getRowId: resolveRowId,
    state: { rowSelection },
  });

  return (
    <DataTable
      table={table}
      className="xbk-data-table"
      tableClassName="xbk-table-native min-w-max"
      tableScrollContainer={false}
      stickyHeader
      emptyState={
        loading ? (
          <div className="py-10 text-center text-sm text-text-tertiary">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              正在加载...
            </span>
          </div>
        ) : undefined
      }
    />
  );
}

export interface XbkWorkbenchProps {
  isStaff: boolean;
  canEdit: boolean;
  isSuperAdmin: boolean;
  publicConfig: XbkPublicConfig;
}

export const XbkWorkbench: React.FC<XbkWorkbenchProps> = ({
  isStaff,
  canEdit,
  isSuperAdmin,
  publicConfig,
}) => {
  const navigate = useNavigate();
  const invalidateXbk = useInvalidateXbk();
  const {
    activeTab,
    setActiveTab,
    filters,
    setFilters,
    resetFilters: resetUrlFilters,
  } = useXbkFilters();
  const { pg, setPg, updatePg } = useXbkPagination();

  const [yearDraft, setYearDraft] = useState(filters.year ?? "");
  const [analyticsSubView, setAnalyticsSubView] = useState<"courses" | "classes" | "matrix">("courses");
  const [analyticsSubViewSignal, setAnalyticsSubViewSignal] = useState(0);
  useEffect(() => {
    setYearDraft(filters.year ?? "");
  }, [filters.year]);

  const activePage = pg[activeTab].page;
  const activePageSize = pg[activeTab].size;

  const metaQuery = useXbkMeta(filters, true);
  const summaryQuery = useXbkSummary(filters, true);
  const listQuery = useXbkListData(
    activeTab,
    filters,
    activePage,
    activePageSize,
    true,
  );

  const [refreshing, setRefreshing] = useState(false);
  const [exportingCurrent, setExportingCurrent] = useState(false);
  const exportCurrentLock = useRef(false);

  const [importVisible, setImportVisible] = useState(false);
  const [importScope, setImportScope] = useState<XbkScope>("students");
  const [workbookImportVisible, setWorkbookImportVisible] = useState(false);
  const [exportVisible, setExportVisible] = useState(false);
  const [exportType, setExportType] =
    useState<XbkExportType>("course-selection");
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  const [editKind, setEditKind] = useState<XbkScope>("students");
  const [editMode, setEditMode] = useState<"create" | "edit">("create");
  const [editRecord, setEditRecord] = useState<
    XbkStudentRow | XbkCourseRow | XbkSelectionRow | XbkCourseResultRow | null
  >(null);

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchModalMode, setBatchModalMode] =
    useState<XbkBatchModalMode>("selection");
  const [selectedStudentNos, setSelectedStudentNos] = useState<Set<string>>(
    () => new Set(),
  );

  const [confirmState, setConfirmState] = useState<{
    message: string;
    onOk: () => void;
  } | null>(null);

  useEffect(() => {
    setPg((prev) => ({
      course_results: { ...prev.course_results, page: 1 },
      students: { ...prev.students, page: 1 },
      courses: { ...prev.courses, page: 1 },
      unselected: { ...prev.unselected, page: 1 },
      suspended: { ...prev.suspended, page: 1 },
      analytics: { ...prev.analytics, page: 1 },
    }));
    setSelectedStudentNos(new Set());
  }, [
    filters.year,
    filters.term,
    filters.grade,
    filters.class_name,
    filters.status,
    filters.course_code,
    filters.selection_status,
    filters.search_text,
    setPg,
  ]);

  useEffect(() => {
    if (activeTab === "analytics" || !listQuery.data) return;
    const total = listQuery.data.total;
    const size = pg[activeTab].size;
    const page = pg[activeTab].page;
    const lastPage = Math.max(1, Math.ceil(total / size));
    const updates: { total?: number; page?: number } = {};
    if (pg[activeTab].total !== total) updates.total = total;
    if (page > lastPage) updates.page = lastPage;
    if (updates.total !== undefined || updates.page !== undefined) {
      updatePg(activeTab, updates);
    }
  }, [activeTab, listQuery.data, pg, updatePg]);

  const meta = metaQuery.data ?? { years: [], terms: [], classes: [] };
  const summary = summaryQuery.isError ? null : summaryQuery.data;

  const listItems = useMemo(
    () => (listQuery.isError ? [] : listQuery.data?.items ?? []),
    [listQuery.data?.items, listQuery.isError],
  );
  const courseResults = useMemo(
    () =>
      activeTab === "course_results"
        ? (listItems as XbkCourseResultRow[])
        : [],
    [activeTab, listItems],
  );
  const students = useMemo(
    () => (activeTab === "students" ? (listItems as XbkStudentRow[]) : []),
    [activeTab, listItems],
  );
  const courses = useMemo(
    () => (activeTab === "courses" ? (listItems as XbkCourseRow[]) : []),
    [activeTab, listItems],
  );
  const unselectedAll = useMemo(
    () => (activeTab === "unselected" ? (listItems as XbkStudentRow[]) : []),
    [activeTab, listItems],
  );
  const suspendedAll = useMemo(
    () => (activeTab === "suspended" ? (listItems as XbkStudentRow[]) : []),
    [activeTab, listItems],
  );

  const years = useMemo(() => {
    const recent = [0, 1, 2].map((offset) =>
      formatAcademicYear(CURRENT_ACADEMIC_START - offset),
    );
    const values = Array.from(
      new Set([...meta.years, ...recent].map((y) => String(y).trim()).filter(Boolean)),
    ).sort((a, b) => b.localeCompare(a));
    const selectedYear = filters.year?.trim();
    if (selectedYear && !values.includes(selectedYear)) values.unshift(selectedYear);
    return values;
  }, [filters.year, meta.years]);

  const termOptions = useMemo(() => {
    const source = meta.terms.length > 0 ? meta.terms : ["上学期", "下学期"];
    const values = Array.from(
      new Set(source.map((t) => String(t).trim()).filter(Boolean)),
    );
    const selectedTerm = filters.term?.trim();
    if (selectedTerm && !values.includes(selectedTerm)) values.unshift(selectedTerm);
    return values;
  }, [filters.term, meta.terms]);

  const allClasses = useMemo(() => {
    const source =
      meta.classes.length > 0
        ? meta.classes
        : [...students, ...unselectedAll, ...suspendedAll]
            .map((item) => item.class_name)
            .filter(Boolean);
    return sortXbkClassNames(
      Array.from(
        new Set(source.map((name) => String(name).trim()).filter(Boolean)),
      ),
    );
  }, [meta.classes, students, suspendedAll, unselectedAll]);

  const classOptions = useMemo(
    () =>
      allClasses.map((className) => ({
        value: className,
        label: formatXbkClassName(filters.grade, className),
      })),
    [allClasses, filters.grade],
  );

  useEffect(() => {
    if (
      metaQuery.isError ||
      metaQuery.isPending ||
      metaQuery.isPlaceholderData ||
      !filters.class_name
    ) {
      return;
    }
    if (allClasses.includes(filters.class_name)) return;
    setFilters((prev) =>
      prev.class_name ? { ...prev, class_name: undefined } : prev,
    );
  }, [
    allClasses,
    filters.class_name,
    metaQuery.isError,
    metaQuery.isPending,
    metaQuery.isPlaceholderData,
    setFilters,
  ]);

  const resetFilters = () => {
    setYearDraft(CURRENT_ACADEMIC_YEAR);
    resetUrlFilters();
  };

  const commitYear = useCallback(
    (raw: string) => {
      if (!raw.trim()) {
        setFilters((prev) =>
          prev.year ? { ...prev, year: undefined, class_name: undefined } : prev,
        );
        return;
      }
      const normalized = normalizeAcademicYear(raw);
      if (!normalized) return;
      setFilters((prev) =>
        prev.year === normalized
          ? prev
          : { ...prev, year: normalized, class_name: undefined },
      );
    },
    [setFilters],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const results = await Promise.all([
        metaQuery.refetch(),
        summaryQuery.refetch(),
        activeTab === "analytics" ? invalidateXbk().then(() => ({ isError: false })) : listQuery.refetch(),
      ]);
      if (results.every((r) => !r.isError)) showMessage.success("已刷新");
    } finally {
      setRefreshing(false);
    }
  }, [activeTab, invalidateXbk, listQuery, metaQuery, summaryQuery]);

  const handleExportCurrentTable = useCallback(async () => {
    if (activeTab === "analytics" || exportCurrentLock.current) return;
    exportCurrentLock.current = true;
    setExportingCurrent(true);
    try {
      const blob = await xbkDataApi.exportCurrentTable({
        scope: activeTab,
        year: filters.year,
        term: filters.term,
        grade: filters.grade,
        class_name: activeTab === "courses" ? undefined : filters.class_name,
        search_text: filters.search_text || undefined,
        status: activeTab === "students" ? filters.status : undefined,
        course_code: activeTab === "course_results" ? filters.course_code : undefined,
        selection_status:
          activeTab === "course_results" ? filters.selection_status : undefined,
        format: "xlsx",
      });
      const filenameParts = [
        "xbk",
        activeTab,
        filters.year || "all",
        filters.term || "",
        filters.grade || "",
        activeTab === "courses" ? "" : filters.class_name || "",
        activeTab === "students" ? filters.status || "" : "",
        activeTab === "course_results" ? filters.selection_status || "" : "",
      ].filter(Boolean);
      triggerBlobDownload(blob, `${filenameParts.join("_")}.xlsx`);
      showMessage.success("已导出当前筛选的全部结果");
    } catch (e) {
      showMessage.error(
        await extractXbkAsyncErrorMessage(e, "导出失败", {
          forbidden: "没有导出权限，请使用管理员账号登录",
        }),
      );
    } finally {
      exportCurrentLock.current = false;
      setExportingCurrent(false);
    }
  }, [activeTab, filters]);

  const handleKpiJump = useCallback(
    (target: XbkKpiJumpTarget) => {
      setSelectedStudentNos(new Set());
      setActiveTab(target.tab);
      updatePg(target.tab, { page: 1 });
      if (target.selectionStatus) {
        setFilters((prev) =>
          prev.selection_status === target.selectionStatus
            ? prev
            : { ...prev, selection_status: target.selectionStatus },
        );
      }
      if (target.analyticsSubView) {
        setAnalyticsSubView(target.analyticsSubView);
        setAnalyticsSubViewSignal((n) => n + 1);
      }
    },
    [setActiveTab, setFilters, updatePg],
  );

  const openCreateModal = useCallback(
    (kind: XbkScope) => {
      if (!canEdit) return;
      setEditKind(kind);
      setEditMode("create");
      setEditRecord(null);
      setEditVisible(true);
    },
    [canEdit],
  );

  const openImportModal = useCallback(
    (scope: XbkScope) => {
      if (!canEdit) return;
      setImportScope(scope);
      setImportVisible(true);
    },
    [canEdit],
  );

  const openExportModal = useCallback(
    (type: XbkExportType) => {
      if (!canEdit) return;
      setExportType(type);
      setExportVisible(true);
    },
    [canEdit],
  );

  const openBatchModal = useCallback(
    (mode: XbkBatchModalMode) => {
      if (!canEdit) return;
      setBatchModalMode(mode);
      setBatchModalOpen(true);
    },
    [canEdit],
  );

  const openEditModal = useCallback(
    (kind: XbkScope, record: unknown) => {
      if (!canEdit) return;
      const rec = record as Record<string, any>;
      const isVirtual =
        kind === "selections" &&
        (activeTab === "unselected" || Number(rec?.id || 0) <= 0);
      setEditKind(kind);
      setEditMode(isVirtual ? "create" : "edit");
      if (kind === "selections") {
        const cleanedCode =
          rec?.course_code === "休学" ||
          rec?.course_code === "免修" ||
          rec?.course_code === "休学或其他" ||
          rec?.course_code === "未选"
            ? ""
            : rec?.course_code || "";
        setEditRecord({
          ...rec,
          name: rec?.student_name ?? rec?.name ?? "",
          course_code: cleanedCode,
        } as XbkSelectionRow);
      } else {
        setEditRecord(rec as XbkStudentRow | XbkCourseRow);
      }
      setEditVisible(true);
    },
    [activeTab, canEdit],
  );

  const handleDeleteRow = useCallback(
    async (kind: XbkScope, id: number) => {
      if (!canEdit) return;
      try {
        if (kind === "students") await xbkDataApi.deleteStudent(id);
        else if (kind === "courses") await xbkDataApi.deleteCourse(id);
        else await xbkDataApi.deleteSelection(id);
        await invalidateXbk();
        showMessage.success("删除成功");
      } catch (e) {
        showMessage.error(extractXbkErrorMessage(e, "删除失败"));
      }
    },
    [canEdit, invalidateXbk],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.shiftKey) return;
      const target = e.target;
      if (
        document.querySelector('[role="dialog"], dialog[open]') ||
        (target instanceof Element &&
          target.closest('input, textarea, [contenteditable="true"]'))
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r") {
        e.preventDefault();
        void handleRefresh();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
        if (canEdit) {
          e.preventDefault();
          openImportModal(
            activeTab === "courses"
              ? "courses"
              : activeTab === "course_results"
                ? "selections"
                : "students",
          );
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
        if (canEdit) {
          e.preventDefault();
          openExportModal("course-selection");
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, canEdit, handleRefresh, openExportModal, openImportModal]);

  const toggleStudent = useCallback((studentNo: string, checked: boolean) => {
    setSelectedStudentNos((prev) => {
      const next = new Set(prev);
      if (checked) next.add(studentNo);
      else next.delete(studentNo);
      return next;
    });
  }, []);

  const toggleAllStudents = useCallback(
    (studentNos: string[], checked: boolean) => {
      setSelectedStudentNos((prev) => {
        const next = new Set(prev);
        for (const no of studentNos) {
          if (checked) next.add(no);
          else next.delete(no);
        }
        return next;
      });
    },
    [],
  );

  const columns = useMemo(
    () =>
      buildXbkColumns(
        {
          courseResults,
          students,
          courses,
          selections: [],
          suspendedAll,
          unselectedAll,
        },
        {
          canEdit,
          onDeleteRequest: (onConfirm) =>
            setConfirmState({ message: "确认删除该记录？", onOk: onConfirm }),
          handleDeleteRow,
          openEditModal,
          selectedStudentNos,
          onToggleStudent: toggleStudent,
          onToggleAllStudents: toggleAllStudents,
        },
      ),
    [
      canEdit,
      courseResults,
      courses,
      handleDeleteRow,
      openEditModal,
      selectedStudentNos,
      students,
      suspendedAll,
      toggleAllStudents,
      toggleStudent,
      unselectedAll,
    ],
  );

  const activeDataError = activeTab !== "analytics" && listQuery.isError;
  const hasAnyError = metaQuery.isError || summaryQuery.isError || activeDataError;
  const isInitialLoading = activeTab !== "analytics" && listQuery.isPending;

  const renderTable = (tab: Exclude<XbkTab, "analytics">) => {
    if (listQuery.isError) {
      return (
        <div className="px-4 py-10 text-center text-sm text-text-secondary">
          {listQuery.isFetching ? "正在重新加载..." : "列表加载失败，暂不显示数据。"}
        </div>
      );
    }

    const config =
      tab === "course_results"
        ? {
            columns: columns.courseResultColumns,
            data: courseResults,
            rowKey: getCourseResultRowKey,
          }
        : tab === "students"
          ? { columns: columns.studentColumns, data: students, rowKey: "id" as const }
          : tab === "courses"
            ? { columns: columns.courseColumns, data: courses, rowKey: "id" as const }
            : tab === "unselected"
              ? {
                  columns: columns.unselectedColumns,
                  data: unselectedAll,
                  rowKey: "id" as const,
                }
              : {
                  columns: columns.suspendedColumns,
                  data: suspendedAll,
                  rowKey: "id" as const,
                };

    return (
      <div className="xbk-table-frame">
        <div className="xbk-table-scroll">
          <LegacyConfigDataTable
            columns={config.columns as unknown as ColumnDef<Record<string, unknown>>[]}
            data={config.data as unknown as Record<string, unknown>[]}
            rowKey={config.rowKey as RowKey<Record<string, unknown>>}
            loading={isInitialLoading}
            selectedStudentNos={selectedStudentNos}
          />
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="xbk-page">
        <XbkFilterBar
          yearDraft={yearDraft}
          onYearDraftChange={setYearDraft}
          onYearCommit={commitYear}
          years={years}
          filters={filters}
          setFilters={setFilters}
          termOptions={termOptions}
          classOptions={classOptions}
          allValue={FILTER_ALL}
          normalizeYear={normalizeAcademicYear}
          isFullYear={(value) => FULL_ACADEMIC_YEAR_RE.test(value)}
          activeTab={activeTab}
          onReset={resetFilters}
        />

        <div className="xbk-main">
          {publicConfig.enabled === false && isStaff && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--ws-color-border)] bg-warning-soft px-4 py-2 text-sm text-text-base"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                {canEdit
                  ? "当前前台未开放，仅管理员可见与维护"
                  : "当前前台未开放，仅教职工与管理员可只读查阅"}
              </span>
              {isSuperAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-[var(--ws-control-height-sm)]"
                  onClick={() => void navigate("/admin/personal-programs")}
                >
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                  前往程序管理
                </Button>
              )}
            </div>
          )}

          {hasAnyError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-error bg-error-soft p-3 text-sm text-text-base"
            >
              <div>
                <p className="font-medium">
                  {[
                    metaQuery.isError && "筛选选项加载失败",
                    summaryQuery.isError && "统计数据加载失败",
                    activeDataError && `${TAB_LABELS[activeTab]}加载失败`,
                  ]
                    .filter(Boolean)
                    .join("；")}
                </p>
                <p className="mt-0.5 text-xs text-text-secondary">
                  加载失败不代表没有数据，请重试。
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleRefresh()}
                disabled={refreshing || listQuery.isFetching}
              >
                {refreshing ? "正在重试..." : "重试加载"}
              </Button>
            </div>
          )}

          {canEdit && selectedStudentNos.size > 0 && (
            <div className="xbk-batch-bar">
              <span className="text-xs font-medium text-text-base">
                已选中{" "}
                <strong className="font-mono text-primary tabular-nums">
                  {selectedStudentNos.size}
                </strong>{" "}
                名学生
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => openBatchModal("selection")}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                  批量选课 / 对调
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => openBatchModal("transfer")}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  批量转班
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setSelectedStudentNos(new Set())}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  清空选择
                </Button>
              </div>
            </div>
          )}

          <div className="xbk-table-card">
            <div className="xbk-header-bar">
              <XbkHeaderKpis
                summary={summary}
                summaryLoading={summaryQuery.isPending}
                onKpiJump={handleKpiJump}
              />
              <XbkPrimaryHeaderActions
                canEdit={canEdit}
                activeTab={activeTab}
                dataLoading={listQuery.isFetching}
                onOpenCreate={openCreateModal}
                onOpenImport={openImportModal}
                onOpenWorkbookImport={() => setWorkbookImportVisible(true)}
              />
            </div>

            <Tabs
              value={activeTab}
              onValueChange={(tab) => {
                const next = tab as XbkTab;
                setSelectedStudentNos(new Set());
                setActiveTab(next);
                updatePg(next, { page: 1 });
              }}
              className="xbk-tabs-root"
            >
              <div className="xbk-workspace-row">
                <TabsList className="xbk-tabs-list">
                  {(Object.keys(TAB_LABELS) as XbkTab[]).map((tab) => (
                    <TabsTrigger
                      key={tab}
                      value={tab}
                      className="xbk-tab-trigger"
                    >
                      {TAB_LABELS[tab]}
                    </TabsTrigger>
                  ))}
                </TabsList>

                <XbkWorkspaceToolbar
                  canEdit={canEdit}
                  activeTab={activeTab}
                  dataLoading={listQuery.isFetching}
                  refreshing={refreshing}
                  exportingCurrent={exportingCurrent}
                  onRefresh={() => void handleRefresh()}
                  onOpenExport={openExportModal}
                  onExportCurrent={() => void handleExportCurrentTable()}
                  onOpenBatchModal={openBatchModal}
                  onOpenDelete={() => setDeleteVisible(true)}
                />
              </div>

              {(
                [
                  "course_results",
                  "students",
                  "courses",
                  "unselected",
                  "suspended",
                ] as const
              ).map((tab) => (
                <TabsContent key={tab} value={tab} className="xbk-tab-panel">
                  {renderTable(tab)}
                </TabsContent>
              ))}

              <TabsContent value="analytics" className="xbk-tab-panel">
                <XbkAnalyticsView
                  filters={filters}
                  initialSubView={analyticsSubView}
                  subViewSignal={analyticsSubViewSignal}
                />
              </TabsContent>
            </Tabs>

            {activeTab !== "analytics" && !listQuery.isError && (
              <div className="xbk-table-pagination">
                <DataTablePagination
                  currentPage={pg[activeTab].page}
                  totalPages={Math.max(
                    1,
                    Math.ceil(pg[activeTab].total / pg[activeTab].size),
                  )}
                  total={pg[activeTab].total}
                  pageSize={pg[activeTab].size}
                  pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
                  onPageChange={(page, size) =>
                    updatePg(activeTab, {
                      page,
                      ...(typeof size === "number" ? { size } : {}),
                    })
                  }
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {canEdit && (
        <>
          <XbkCourseSelectionWorkbookModal
            open={workbookImportVisible}
            onCancel={() => setWorkbookImportVisible(false)}
            onSuccess={async () => {
              await invalidateXbk();
            }}
            filters={{
              year: filters.year,
              term: filters.term,
              grade: filters.grade,
            }}
          />
          <XbkImportModal
            open={importVisible}
            scope={importScope}
            onCancel={() => setImportVisible(false)}
            onSuccess={async ({ year, term, grade }) => {
              const nextYear = year ?? filters.year;
              const nextTerm = term ?? filters.term;
              const shouldClearGrade =
                Boolean(filters.grade) && grade !== filters.grade;
              setYearDraft(nextYear ?? "");
              if (
                nextYear !== filters.year ||
                nextTerm !== filters.term ||
                shouldClearGrade
              ) {
                setFilters((prev) => ({
                  ...prev,
                  year: nextYear,
                  term: nextTerm,
                  ...(shouldClearGrade
                    ? { grade: undefined, class_name: undefined }
                    : {}),
                }));
              }
              await invalidateXbk();
            }}
            filters={{
              year: filters.year,
              term: filters.term,
              grade: filters.grade,
            }}
            termOptions={termOptions}
          />
          <XbkExportModal
            open={exportVisible}
            exportType={exportType}
            onCancel={() => setExportVisible(false)}
            filters={{
              year: filters.year,
              term: filters.term,
              grade: filters.grade,
              class_name: filters.class_name,
            }}
          />
          <XbkDeleteModal
            open={deleteVisible}
            onCancel={() => setDeleteVisible(false)}
            onSuccess={async () => {
              setDeleteVisible(false);
              await invalidateXbk();
            }}
            filters={{
              year: filters.year,
              term: filters.term,
              grade: filters.grade,
              class_name: filters.class_name,
            }}
          />
          <XbkEditModal
            open={editVisible}
            onCancel={() => setEditVisible(false)}
            onSuccess={async () => {
              setEditVisible(false);
              await invalidateXbk();
            }}
            kind={editKind}
            mode={editMode}
            targetId={editKind === "selections" ? null : (editRecord?.id ?? null)}
            initialValues={editRecord}
            filters={{
              year: filters.year,
              term: filters.term,
              grade: filters.grade,
            }}
            meta={meta}
          />
          <XbkBatchOpsModal
            open={batchModalOpen}
            mode={batchModalMode}
            onCancel={() => setBatchModalOpen(false)}
            onSuccess={async () => {
              setBatchModalOpen(false);
              setSelectedStudentNos(new Set());
              await invalidateXbk();
            }}
            filters={filters}
            initialStudentNos={Array.from(selectedStudentNos)}
            classes={allClasses}
            termOptions={termOptions}
          />
        </>
      )}

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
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
    </>
  );
};

export default XbkWorkbench;
