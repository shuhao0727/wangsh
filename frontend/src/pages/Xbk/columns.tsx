import React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type {
  XbkCourseResultRow,
  XbkCourseRow,
  XbkSelectionRow,
  XbkStudentRow,
  XbkStudentStatus,
} from "@services";
import { formatXbkClassName } from "./className";

export type ColumnDef<T> = {
  title: React.ReactNode;
  dataIndex?: keyof T | string;
  key?: string;
  width?: number;
  ellipsis?: boolean;
  render?: (value: unknown, record: T, index: number) => React.ReactNode;
};

export type ActionKind = "students" | "courses" | "selections";

const toText = (value: unknown) =>
  value === null || value === undefined || value === "" ? "-" : String(value);

const textWidth = (text: string) =>
  [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);

export const calcAutoColWidth = <T,>(
  rows: T[],
  field: string,
  title: string,
  min: number,
  max: number,
): number => {
  const widest = rows.reduce(
    (acc, row) =>
      Math.max(acc, textWidth(String((row as Record<string, unknown>)[field] ?? ""))),
    textWidth(title),
  );
  return Math.min(max, Math.max(min, widest * 8 + 32));
};

export const calcClassColWidth = <T,>(
  rows: T[],
  min: number,
  max: number,
): number => calcAutoColWidth(rows, "class_name", "班级", min, max);

const STATUS_BADGE: Record<
  XbkStudentStatus,
  { label: string; variant: "neutral" | "warning" | "info" }
> = {
  active: { label: "在读", variant: "neutral" },
  suspended: { label: "休学", variant: "warning" },
  exempt: { label: "免修", variant: "info" },
};

const renderStudentStatusBadge = (status: unknown) => {
  const normalized =
    status === "suspended" || status === "exempt" ? status : "active";
  const cfg = STATUS_BADGE[normalized];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
};

const renderCourseCodeCell = (code: unknown) => {
  const text = toText(code);
  if (text === "未选") {
    return <Badge variant="warning">未选</Badge>;
  }
  if (text === "休学" || text === "免修") {
    return <Badge variant="neutral">{text}</Badge>;
  }
  return <span className="font-mono tabular-nums">{text}</span>;
};

export type ColumnData = {
  courseResults: XbkCourseResultRow[];
  students: XbkStudentRow[];
  courses: XbkCourseRow[];
  selections: XbkSelectionRow[];
  suspendedAll: XbkStudentRow[];
  unselectedAll: XbkStudentRow[];
};

export type ColumnCallbacks = {
  canEdit: boolean;
  onDeleteRequest: (onConfirm: () => void) => void;
  handleDeleteRow: (kind: ActionKind, id: number) => Promise<void> | void;
  openEditModal: (kind: ActionKind, record: unknown) => void;
  selectedStudentNos?: ReadonlySet<string>;
  onToggleStudent?: (studentNo: string, checked: boolean) => void;
  onToggleAllStudents?: (studentNos: string[], checked: boolean) => void;
};

function makeSelectionCheckboxCol<T extends { student_no: string }>(
  rows: T[],
  selectedStudentNos: ReadonlySet<string> | undefined,
  onToggleStudent: ((studentNo: string, checked: boolean) => void) | undefined,
  onToggleAllStudents:
    | ((studentNos: string[], checked: boolean) => void)
    | undefined,
  isRowDisabled?: (row: T) => boolean,
): ColumnDef<T> | null {
  if (!selectedStudentNos || !onToggleStudent || !onToggleAllStudents) {
    return null;
  }
  const selectableNos = rows
    .filter((r) => !isRowDisabled?.(r))
    .map((r) => r.student_no)
    .filter(Boolean);
  const selectedCount = selectableNos.filter((no) => selectedStudentNos.has(no)).length;
  const allChecked = selectableNos.length > 0 && selectedCount === selectableNos.length;
  const headerChecked: boolean | "indeterminate" = allChecked
    ? true
    : selectedCount > 0
      ? "indeterminate"
      : false;
  return {
    title: (
      <Checkbox
        aria-label="全选当前页学生"
        checked={headerChecked}
        disabled={selectableNos.length === 0}
        onCheckedChange={(checked) =>
          onToggleAllStudents(selectableNos, checked === true)
        }
      />
    ),
    key: "select",
    width: 44,
    render: (_v, record) => {
      const disabled = Boolean(isRowDisabled?.(record));
      return (
        <Checkbox
          aria-label={
            disabled
              ? `${record.student_no} 非在读状态不可批量选课`
              : `选择学生 ${record.student_no}`
          }
          checked={selectedStudentNos.has(record.student_no)}
          disabled={disabled}
          onCheckedChange={(checked) =>
            onToggleStudent(record.student_no, checked === true)
          }
        />
      );
    },
  };
}

export function buildXbkColumns(
  data: ColumnData,
  callbacks: ColumnCallbacks,
): {
  courseResultColumns: ColumnDef<XbkCourseResultRow>[];
  studentColumns: ColumnDef<XbkStudentRow>[];
  courseColumns: ColumnDef<XbkCourseRow>[];
  selectionColumns: ColumnDef<XbkSelectionRow>[];
  unselectedColumns: ColumnDef<XbkStudentRow>[];
  suspendedColumns: ColumnDef<XbkStudentRow>[];
} {
  const {
    courseResults,
    students,
    courses,
    selections,
    suspendedAll,
    unselectedAll,
  } = data;
  const {
    canEdit,
    onDeleteRequest,
    handleDeleteRow,
    openEditModal,
    selectedStudentNos,
    onToggleStudent,
    onToggleAllStudents,
  } = callbacks;

  const makeActionCol = (
    kind: "students" | "courses" | "selections",
  ): ColumnDef<XbkStudentRow | XbkCourseRow | XbkSelectionRow> => ({
    title: "操作",
    key: "actions",
    render: (_: unknown, record: any) => {
      const isVirtualSelection =
        kind === "selections" && Number(record?.id || 0) <= 0;
      const isInactive =
        kind === "selections" &&
        (record?.student_status === "suspended" ||
          record?.student_status === "exempt" ||
          record?.course_code === "休学" ||
          record?.course_code === "免修");
      return (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-3"
            disabled={isInactive}
            onClick={() => openEditModal(kind, record)}
          >
            {isVirtualSelection ? "分配" : "编辑"}
          </Button>
          {!isVirtualSelection ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-3 border-[color-mix(in_srgb,var(--ws-color-error)_30%,transparent)] text-destructive hover:bg-error-soft"
              onClick={() => {
                onDeleteRequest(() => {
                  void handleDeleteRow(kind, record.id);
                });
              }}
            >
              删除
            </Button>
          ) : null}
        </div>
      );
    },
  });

  const courseResultColumns: ColumnDef<XbkCourseResultRow>[] = (() => {
    const cols: ColumnDef<XbkCourseResultRow>[] = [];
    if (canEdit) {
      const selectCol = makeSelectionCheckboxCol(
        courseResults,
        selectedStudentNos,
        onToggleStudent,
        onToggleAllStudents,
        (record) =>
          record.student_status === "suspended" ||
          record.student_status === "exempt" ||
          record.course_code === "休学" ||
          record.course_code === "免修",
      );
      if (selectCol) cols.push(selectCol);
    }
    cols.push(
      {
        title: "年级",
        dataIndex: "grade",
        width: calcAutoColWidth(courseResults, "grade", "年级", 76, 120),
        render: (v) => toText(v),
      },
      {
        title: "班级",
        dataIndex: "class_name",
        width: calcClassColWidth(courseResults, 110, 220),
        ellipsis: true,
        render: (_v, r) => formatXbkClassName(r.grade ?? "", r.class_name ?? ""),
      },
      {
        title: "学号",
        dataIndex: "student_no",
        width: calcAutoColWidth(courseResults, "student_no", "学号", 104, 200),
        ellipsis: true,
        render: (v) => <span className="font-mono tabular-nums">{toText(v)}</span>,
      },
      {
        title: "姓名",
        dataIndex: "student_name",
        width: calcAutoColWidth(courseResults, "student_name", "姓名", 96, 180),
        ellipsis: true,
        render: (v) => toText(v),
      },
      {
        title: "课程代码",
        dataIndex: "course_code",
        width: calcAutoColWidth(courseResults, "course_code", "课程代码", 96, 200),
        render: (v) => renderCourseCodeCell(v),
      },
      {
        title: "课程名称",
        dataIndex: "course_name",
        width: calcAutoColWidth(courseResults, "course_name", "课程名称", 140, 360),
        ellipsis: true,
        render: (v) => <span className="xbk-cell-ellipsis">{(v as string) || "-"}</span>,
      },
      {
        title: "负责人",
        dataIndex: "teacher",
        width: calcAutoColWidth(courseResults, "teacher", "负责人", 92, 220),
        ellipsis: true,
        render: (v) => toText(v),
      },
      {
        title: "地点",
        dataIndex: "location",
        width: calcAutoColWidth(courseResults, "location", "地点", 108, 280),
        ellipsis: true,
        render: (v) => <span className="xbk-cell-ellipsis">{(v as string) || "-"}</span>,
      },
    );
    if (canEdit) {
      cols.push({
        title: "操作",
        key: "actions",
        render: (_v, record) => {
          const isInactive =
            record.student_status === "suspended" ||
            record.student_status === "exempt" ||
            record.course_code === "休学" ||
            record.course_code === "免修";
          return (
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-3"
              disabled={isInactive}
              onClick={() => openEditModal("selections", record)}
            >
              调课
            </Button>
          );
        },
      });
    }
    return cols;
  })();

  const studentColumns: ColumnDef<XbkStudentRow>[] = (() => {
    const cols: ColumnDef<XbkStudentRow>[] = [];
    if (canEdit) {
      const selectCol = makeSelectionCheckboxCol(
        students,
        selectedStudentNos,
        onToggleStudent,
        onToggleAllStudents,
      );
      if (selectCol) cols.push(selectCol);
    }
    cols.push(
      {
        title: "年级",
        dataIndex: "grade",
        width: calcAutoColWidth(students, "grade", "年级", 76, 120),
        render: (v) => toText(v),
      },
      {
        title: "班级",
        dataIndex: "class_name",
        width: calcClassColWidth(students, 110, 220),
        ellipsis: true,
        render: (_v, r) => formatXbkClassName(r.grade ?? "", r.class_name ?? ""),
      },
      {
        title: "学号",
        dataIndex: "student_no",
        width: calcAutoColWidth(students, "student_no", "学号", 104, 200),
        ellipsis: true,
        render: (v) => <span className="font-mono tabular-nums">{toText(v)}</span>,
      },
      {
        title: "姓名",
        dataIndex: "name",
        width: calcAutoColWidth(students, "name", "姓名", 96, 180),
        ellipsis: true,
      },
      {
        title: "性别",
        dataIndex: "gender",
        width: calcAutoColWidth(students, "gender", "性别", 72, 110),
        render: (v) => toText(v),
      },
      {
        title: "状态",
        dataIndex: "status",
        width: 88,
        render: (v) => renderStudentStatusBadge(v),
      },
    );
    if (canEdit) {
      cols.push(makeActionCol("students") as ColumnDef<XbkStudentRow>);
    }
    return cols;
  })();

  const courseColumns: ColumnDef<XbkCourseRow>[] = (() => {
    const cols: ColumnDef<XbkCourseRow>[] = [
      {
        title: "学年",
        dataIndex: "year",
        width: calcAutoColWidth(courses, "year", "学年", 104, 140),
        render: (v) => <span className="font-mono tabular-nums">{toText(v)}</span>,
      },
      {
        title: "学期",
        dataIndex: "term",
        width: calcAutoColWidth(courses, "term", "学期", 84, 140),
      },
      {
        title: "年级",
        dataIndex: "grade",
        width: calcAutoColWidth(courses, "grade", "年级", 76, 120),
        render: (v) => toText(v || "不限"),
      },
      {
        title: "代码",
        dataIndex: "course_code",
        width: calcAutoColWidth(courses, "course_code", "代码", 96, 200),
        render: (v) => <span className="font-mono tabular-nums">{toText(v)}</span>,
      },
      {
        title: "课程名称",
        dataIndex: "course_name",
        width: calcAutoColWidth(courses, "course_name", "课程名称", 150, 340),
        ellipsis: true,
        render: (v) => <span className="xbk-cell-ellipsis">{(v as string) || "-"}</span>,
      },
      {
        title: "负责人",
        dataIndex: "teacher",
        width: calcAutoColWidth(courses, "teacher", "负责人", 92, 220),
        ellipsis: true,
        render: (v) => <span className="xbk-cell-ellipsis">{(v as string) || "-"}</span>,
      },
      {
        title: "班限",
        dataIndex: "quota",
        width: 80,
        render: (v) => {
          const quota = typeof v === "number" && Number.isFinite(v) ? v : null;
          return (
            <Badge
              variant={quota !== null ? "primary" : "neutral"}
              className="font-mono tabular-nums"
            >
              {quota !== null ? quota : "不限"}
            </Badge>
          );
        },
      },
      {
        title: "地点",
        dataIndex: "location",
        width: calcAutoColWidth(courses, "location", "地点", 108, 280),
        ellipsis: true,
        render: (v) => <span className="xbk-cell-ellipsis">{(v as string) || "-"}</span>,
      },
    ];
    if (canEdit) cols.push(makeActionCol("courses") as ColumnDef<XbkCourseRow>);
    return cols;
  })();

  const selectionColumns: ColumnDef<XbkSelectionRow>[] = [
    { title: "学年", dataIndex: "year", width: 110 },
    { title: "学期", dataIndex: "term", width: 88 },
    {
      title: "年级",
      dataIndex: "grade",
      width: 88,
      render: (_v, record) => toText(record.student_grade ?? record.grade),
    },
    {
      title: "学号",
      dataIndex: "student_no",
      width: 120,
      render: (v) => <span className="font-mono tabular-nums">{toText(v)}</span>,
    },
    {
      title: "姓名",
      dataIndex: "name",
      width: 110,
      render: (v) => toText(v),
    },
    {
      title: "课程代码",
      dataIndex: "course_code",
      width: 110,
      render: (v) => renderCourseCodeCell(v),
    },
    ...(canEdit ? [makeActionCol("selections") as ColumnDef<XbkSelectionRow>] : []),
  ];

  const makeRosterCols = (
    rows: XbkStudentRow[],
    includeStatus: boolean,
  ): ColumnDef<XbkStudentRow>[] => {
    const cols: ColumnDef<XbkStudentRow>[] = [];
    if (canEdit) {
      const selectCol = makeSelectionCheckboxCol(
        rows,
        selectedStudentNos,
        onToggleStudent,
        onToggleAllStudents,
      );
      if (selectCol) cols.push(selectCol);
    }
    cols.push(
      {
        title: "年级",
        dataIndex: "grade",
        width: calcAutoColWidth(rows, "grade", "年级", 76, 120),
        render: (v) => toText(v),
      },
      {
        title: "班级",
        dataIndex: "class_name",
        width: calcClassColWidth(rows, 110, 220),
        ellipsis: true,
        render: (_v, r) => formatXbkClassName(r.grade ?? "", r.class_name ?? ""),
      },
      {
        title: "学号",
        dataIndex: "student_no",
        width: calcAutoColWidth(rows, "student_no", "学号", 104, 200),
        ellipsis: true,
        render: (v) => <span className="font-mono tabular-nums">{toText(v)}</span>,
      },
      {
        title: "姓名",
        dataIndex: "name",
        width: calcAutoColWidth(rows, "name", "姓名", 96, 180),
        ellipsis: true,
      },
      {
        title: "性别",
        dataIndex: "gender",
        width: calcAutoColWidth(rows, "gender", "性别", 72, 110),
        render: (v) => toText(v),
      },
    );
    if (includeStatus) {
      cols.push({
        title: "状态",
        dataIndex: "status",
        width: 88,
        render: (v) => renderStudentStatusBadge(v),
      });
    }
    if (canEdit && !includeStatus) {
      cols.push({
        title: "操作",
        key: "actions",
        render: (_v, record) => (
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-3"
            onClick={() => openEditModal("selections", record)}
          >
            补录选课
          </Button>
        ),
      });
    } else if (canEdit && includeStatus) {
      cols.push({
        title: "操作",
        key: "actions",
        render: (_v, record) => (
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-3"
            onClick={() => openEditModal("students", record)}
          >
            调整状态
          </Button>
        ),
      });
    }
    return cols;
  };

  return {
    courseResultColumns,
    studentColumns,
    courseColumns,
    selectionColumns,
    unselectedColumns: makeRosterCols(unselectedAll, false),
    suspendedColumns: makeRosterCols(suspendedAll, true),
  };
}
