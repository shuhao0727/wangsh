import { api } from "../api";

export type XbkScope = "students" | "courses" | "selections";
export type XbkStudentStatus = "active" | "suspended" | "exempt";
export type XbkExportType =
  | "course-selection"
  | "teacher-distribution"
  | "distribution";
export type XbkExportScope =
  | "students"
  | "courses"
  | "selections"
  | "course_results"
  | "unselected"
  | "suspended";

export interface XbkListResponse<T> {
  total: number;
  items: T[];
}

export interface XbkStudentRow {
  id: number;
  year: string;
  term: string;
  grade?: string | null;
  class_name: string;
  student_no: string;
  name: string;
  gender?: string | null;
  status?: XbkStudentStatus;
}

export interface XbkCourseRow {
  id: number;
  year: string;
  term: string;
  grade?: string | null;
  course_code: string;
  course_name: string;
  teacher?: string | null;
  quota: number;
  location?: string | null;
}

export interface XbkSelectionRow {
  id: number;
  year: string;
  term: string;
  /** 选课写入时的年级快照，不随学生转年级变化 */
  grade?: string | null;
  /** 学生当前所在年级；列表筛选按此口径，展示优先使用它 */
  student_grade?: string | null;
  student_status?: XbkStudentStatus | null;
  student_no: string;
  name?: string | null;
  course_code: string;
}

export interface XbkCourseResultRow {
  id: number;
  year: string;
  term: string;
  grade?: string | null;
  class_name?: string | null;
  student_status?: XbkStudentStatus | null;
  student_no: string;
  student_name?: string | null;
  course_code: string;
  course_name?: string | null;
  teacher?: string | null;
  location?: string | null;
}

export interface XbkSummary {
  students: number;
  active_students?: number;
  courses: number;
  selections: number;
  no_selection_students: number;
  unselected_count: number;
  suspended_count: number;
  suspended_only_count?: number;
  exempt_count?: number;
  completion_rate?: number;
  overbooked_bucket_count?: number;
}

export interface XbkCourseStatItem {
  course_code: string;
  course_name?: string | null;
  teacher?: string | null;
  location?: string | null;
  grade?: string | null;
  count: number;
  quota?: number;
  class_count?: number;
  allowed_total?: number;
  remaining?: number;
  fill_rate?: number;
  full_class_count?: number;
  overbooked_class_count?: number;
  /** 容量口径：per_grade_class / unset_grade / cross_grade */
  capacity_basis?: string | null;
}

export interface XbkClassStatItem {
  grade?: string | null;
  class_name: string;
  count: number;
  active_count?: number;
  selected_count?: number;
  unselected_count?: number;
  suspended_count?: number;
  suspended_only_count?: number;
  exempt_count?: number;
  completion_rate?: number;
}

export interface XbkCapacityMatrixClass {
  grade?: string | null;
  class_name: string;
  active_count: number;
}

export interface XbkCapacityMatrixCourse {
  course_code: string;
  course_name: string;
  grade?: string | null;
  quota: number;
}

export interface XbkCapacityMatrixCell {
  grade?: string | null;
  class_name: string;
  course_code: string;
  used: number;
  quota: number;
  remaining: number;
  status: "available" | "tight" | "full" | "overbooked" | "empty" | "ineligible";
}

export interface XbkCapacityMatrixResponse {
  classes: XbkCapacityMatrixClass[];
  courses: XbkCapacityMatrixCourse[];
  cells: XbkCapacityMatrixCell[];
}

export interface XbkMeta {
  years: string[];
  terms: string[];
  classes: string[];
}

export interface XbkImportPreview {
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  insert_count?: number;
  update_count?: number;
  total_errors?: number;
  columns: string[];
  preview: Record<string, any>[];
  errors: { row: number; errors: string[] }[];
}

export interface XbkImportResult {
  total_rows: number;
  processed: number;
  inserted: number;
  updated: number;
  skipped: number;
  invalid: number;
  total_errors?: number;
  applied_year?: string | null;
  applied_term?: string | null;
  errors: { row: number; errors: string[] }[];
}

export type XbkCourseSelectionWorkbookChangedAction =
  | "select"
  | "set_unselected";
export type XbkCourseSelectionWorkbookConfirmStatus =
  | "applied"
  | "already_applied"
  | "no_changes";

export interface XbkCourseSelectionWorkbookChangedRow {
  sheet: string;
  row: number;
  grade: string;
  class_name: string;
  student_no: string;
  name: string;
  baseline_course: string | null;
  submitted_course: string | null;
  target_course: string | null;
  action: XbkCourseSelectionWorkbookChangedAction;
}

export interface XbkCourseSelectionWorkbookPreviewResponse {
  plan_id: string;
  preview_token: string;
  token_version: number;
  expires_at: string;
  year: string;
  term: string;
  baseline_id: string;
  scope_grade?: string | null;
  scope_class?: string | null;
  total_rows: number;
  changed: number;
  unchanged: number;
  changed_rows: XbkCourseSelectionWorkbookChangedRow[];
  notice: string;
}

export interface XbkCourseSelectionWorkbookConfirmResponse {
  plan_id: string;
  status: XbkCourseSelectionWorkbookConfirmStatus;
  changed: number;
  inserted: number;
  updated: number;
}

export interface XbkCourseSelectionWorkbookPreviewParams {
  year: string;
  term: string;
  file: File;
}

export interface XbkCourseSelectionWorkbookConfirmParams
  extends XbkCourseSelectionWorkbookPreviewParams {
  preview_token: string;
}

export interface XbkPublicLookupRequest {
  year: string;
  term: string;
  student_no: string;
  name: string;
}

export interface XbkPublicLookupResponse {
  year: string;
  term: string;
  grade?: string | null;
  class_name: string;
  student_no: string;
  name: string;
  status: XbkStudentStatus;
  selection_status: string;
  course_code?: string | null;
  course_name?: string | null;
  teacher?: string | null;
  location?: string | null;
}

export interface XbkByStudentSelectionUpsert {
  year: string;
  term: string;
  student_no: string;
  course_code: string;
}

export interface XbkBatchSelectionRequest {
  year: string;
  term: string;
  action: "assign" | "swap" | "reassign_course" | "auto_assign";
  student_nos?: string[];
  target_course_code?: string;
  source_course_code?: string;
  grade?: string;
  class_name?: string;
  dry_run?: boolean;
}

export interface XbkBatchSelectionItem {
  student_no: string;
  name: string;
  grade?: string | null;
  class_name: string;
  from_course?: string | null;
  to_course: string;
}

export interface XbkBatchSelectionResponse {
  action: string;
  dry_run: boolean;
  total_candidates: number;
  affected: number;
  inserted: number;
  updated: number;
  skipped: number;
  items: XbkBatchSelectionItem[];
  warnings: string[];
}

export interface XbkBatchTransferRequest {
  year: string;
  term: string;
  student_nos: string[];
  target_class_name: string;
  target_grade?: string;
  on_capacity_conflict?: "reject" | "unselect";
  dry_run?: boolean;
}

export interface XbkTransferConflictItem {
  student_no: string;
  name: string;
  current_course: string;
  reason: string;
}

export interface XbkBatchTransferResponse {
  dry_run: boolean;
  moved: number;
  unselected: number;
  unchanged: number;
  conflicts: XbkTransferConflictItem[];
}

export interface XbkPeriodCloneRequest {
  source_year: string;
  source_term: string;
  target_year: string;
  target_term: string;
  include_students?: boolean;
  include_courses?: boolean;
  promote_grade?: boolean;
  conflict_policy?: "skip" | "overwrite";
  dry_run?: boolean;
}

export interface XbkPeriodCloneResponse {
  dry_run: boolean;
  students_copied: number;
  students_overwritten: number;
  students_skipped: number;
  graduated_skipped: number;
  courses_copied: number;
  courses_overwritten: number;
  courses_skipped: number;
  warnings: string[];
}

export const xbkDataApi = {
  getMeta: async (
    params: { year?: string; term?: string; grade?: string; scope?: "filter" } = {},
  ): Promise<XbkMeta> => {
    const res = await api.client.get("/xbk/data/meta", { params });
    return res.data as XbkMeta;
  },

  publicLookup: async (
    payload: XbkPublicLookupRequest,
  ): Promise<XbkPublicLookupResponse> => {
    const res = await api.client.post("/xbk/public/lookup", payload);
    return res.data as XbkPublicLookupResponse;
  },

  getMySelection: async (params: {
    year: string;
    term: string;
  }): Promise<XbkPublicLookupResponse> => {
    const res = await api.client.get("/xbk/public/my-selection", { params });
    return res.data as XbkPublicLookupResponse;
  },

  downloadTemplate: async (params: {
    scope: XbkScope;
    grade?: string;
  }): Promise<Blob> => {
    const res = await api.client.get("/xbk/import/template", {
      params,
      responseType: "blob",
      timeout: 60_000,
    });
    return res.data as Blob;
  },

  previewImport: async (params: {
    scope: XbkScope;
    year?: string;
    term?: string;
    grade?: string;
    file: File;
  }): Promise<XbkImportPreview> => {
    const form = new FormData();
    form.append("file", params.file);
    const res = await api.client.post("/xbk/import/preview", form, {
      params: {
        scope: params.scope,
        year: params.year,
        term: params.term,
        grade: params.grade,
      },
      timeout: 120_000,
    });
    return res.data as XbkImportPreview;
  },

  previewCourseSelectionWorkbook: async (
    params: XbkCourseSelectionWorkbookPreviewParams,
  ): Promise<XbkCourseSelectionWorkbookPreviewResponse> => {
    const form = new FormData();
    form.append("year", params.year);
    form.append("term", params.term);
    form.append("file", params.file);
    const res = await api.client.post(
      "/xbk/course-selection-workbook/preview",
      form,
      { timeout: 120_000 },
    );
    return res.data as XbkCourseSelectionWorkbookPreviewResponse;
  },

  confirmCourseSelectionWorkbook: async (
    params: XbkCourseSelectionWorkbookConfirmParams,
  ): Promise<XbkCourseSelectionWorkbookConfirmResponse> => {
    const form = new FormData();
    form.append("year", params.year);
    form.append("term", params.term);
    form.append("preview_token", params.preview_token);
    form.append("file", params.file);
    const res = await api.client.post(
      "/xbk/course-selection-workbook/confirm",
      form,
      { timeout: 120_000 },
    );
    return res.data as XbkCourseSelectionWorkbookConfirmResponse;
  },

  listStudents: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
    status?: XbkStudentStatus;
    search_text?: string;
    page?: number;
    size?: number;
  }): Promise<XbkListResponse<XbkStudentRow>> => {
    const res = await api.client.get("/xbk/data/students", { params });
    return res.data as XbkListResponse<XbkStudentRow>;
  },

  listCourses: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    search_text?: string;
    page?: number;
    size?: number;
  }): Promise<XbkListResponse<XbkCourseRow>> => {
    const res = await api.client.get("/xbk/data/courses", { params });
    return res.data as XbkListResponse<XbkCourseRow>;
  },

  createStudent: async (
    payload: Omit<XbkStudentRow, "id">,
  ): Promise<XbkStudentRow> => {
    const res = await api.client.post("/xbk/data/students", payload);
    return res.data as XbkStudentRow;
  },
  updateStudent: async (
    id: number,
    payload: Omit<XbkStudentRow, "id">,
  ): Promise<XbkStudentRow> => {
    const res = await api.client.put(`/xbk/data/students/${id}`, payload);
    return res.data as XbkStudentRow;
  },
  deleteStudent: async (id: number): Promise<void> => {
    await api.client.delete(`/xbk/data/students/${id}`);
  },

  createCourse: async (
    payload: Omit<XbkCourseRow, "id">,
  ): Promise<XbkCourseRow> => {
    const res = await api.client.post("/xbk/data/courses", payload);
    return res.data as XbkCourseRow;
  },
  updateCourse: async (
    id: number,
    payload: Omit<XbkCourseRow, "id">,
  ): Promise<XbkCourseRow> => {
    const res = await api.client.put(`/xbk/data/courses/${id}`, payload);
    return res.data as XbkCourseRow;
  },
  deleteCourse: async (id: number): Promise<void> => {
    await api.client.delete(`/xbk/data/courses/${id}`);
  },

  createSelection: async (
    payload: Omit<XbkSelectionRow, "id">,
  ): Promise<XbkSelectionRow> => {
    const res = await api.client.post("/xbk/data/selections", payload);
    return res.data as XbkSelectionRow;
  },
  updateSelection: async (
    id: number,
    payload: Omit<XbkSelectionRow, "id">,
  ): Promise<XbkSelectionRow> => {
    const res = await api.client.put(`/xbk/data/selections/${id}`, payload);
    return res.data as XbkSelectionRow;
  },
  upsertSelectionByStudent: async (
    payload: XbkByStudentSelectionUpsert,
  ): Promise<XbkSelectionRow> => {
    const res = await api.client.put("/xbk/data/selections/by-student", payload);
    return res.data as XbkSelectionRow;
  },
  deleteSelection: async (id: number): Promise<void> => {
    await api.client.delete(`/xbk/data/selections/${id}`);
  },

  batchSelections: async (
    payload: XbkBatchSelectionRequest,
  ): Promise<XbkBatchSelectionResponse> => {
    const res = await api.client.post("/xbk/data/selections/batch", payload, {
      timeout: 120_000,
    });
    return res.data as XbkBatchSelectionResponse;
  },

  batchTransferStudents: async (
    payload: XbkBatchTransferRequest,
  ): Promise<XbkBatchTransferResponse> => {
    const res = await api.client.post("/xbk/data/students/batch-transfer", payload, {
      timeout: 120_000,
    });
    return res.data as XbkBatchTransferResponse;
  },

  clonePeriod: async (
    payload: XbkPeriodCloneRequest,
  ): Promise<XbkPeriodCloneResponse> => {
    const res = await api.client.post("/xbk/data/periods/clone", payload, {
      timeout: 120_000,
    });
    return res.data as XbkPeriodCloneResponse;
  },

  listSelections: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
    course_code?: string;
    selection_status?: string;
    search_text?: string;
    page?: number;
    size?: number;
  }): Promise<XbkListResponse<XbkSelectionRow>> => {
    const res = await api.client.get("/xbk/data/selections", { params });
    return res.data as XbkListResponse<XbkSelectionRow>;
  },

  listCourseResults: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
    course_code?: string;
    selection_status?: string;
    search_text?: string;
    page?: number;
    size?: number;
  }): Promise<XbkListResponse<XbkCourseResultRow>> => {
    const res = await api.client.get("/xbk/data/course-results", { params });
    return res.data as XbkListResponse<XbkCourseResultRow>;
  },

  deleteData: async (params: {
    scope: "all" | XbkScope;
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
  }): Promise<{ deleted: number }> => {
    const res = await api.client.delete("/xbk/data", { params });
    return res.data as { deleted: number };
  },

  importData: async (params: {
    scope: XbkScope;
    year?: string;
    term?: string;
    grade?: string;
    skip_invalid?: boolean;
    file: File;
  }): Promise<XbkImportResult> => {
    const form = new FormData();
    form.append("file", params.file);
    const res = await api.client.post("/xbk/import", form, {
      params: {
        scope: params.scope,
        year: params.year,
        term: params.term,
        grade: params.grade,
        skip_invalid: params.skip_invalid ?? true,
      },
      timeout: 120_000,
    });
    return res.data as XbkImportResult;
  },

  exportData: async (params: {
    scope: XbkExportScope;
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
    search_text?: string;
    status?: XbkStudentStatus;
    course_code?: string;
    selection_status?: "selected" | "unselected" | "suspended";
    format?: "xlsx";
  }): Promise<Blob> => {
    const res = await api.client.get("/xbk/export", {
      params,
      responseType: "blob",
      timeout: 120_000,
    });
    return res.data as Blob;
  },

  exportCurrentTable: async (params: {
    scope: XbkExportScope;
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
    search_text?: string;
    status?: XbkStudentStatus;
    course_code?: string;
    selection_status?: "selected" | "unselected" | "suspended";
    format?: "xlsx";
  }): Promise<Blob> => {
    const res = await api.client.get("/xbk/export", {
      params,
      responseType: "blob",
      timeout: 120_000,
    });
    return res.data as Blob;
  },

  exportTables: async (params: {
    export_type: XbkExportType;
    year: string;
    term: string;
    grade?: string;
    class_name?: string;
  }): Promise<Blob> => {
    const res = await api.client.get(`/xbk/export/${params.export_type}`, {
      params: {
        year: params.year,
        term: params.term,
        grade: params.grade,
        class_name: params.class_name,
      },
      responseType: "blob",
      timeout: 120_000,
    });
    return res.data as Blob;
  },

  getSummary: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
  }): Promise<XbkSummary> => {
    const res = await api.client.get("/xbk/analysis/summary", { params });
    return res.data as XbkSummary;
  },

  getCourseStats: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
  }): Promise<{ items: XbkCourseStatItem[] }> => {
    const res = await api.client.get("/xbk/analysis/course-stats", { params });
    return res.data as { items: XbkCourseStatItem[] };
  },

  getClassStats: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
  }): Promise<{ items: XbkClassStatItem[] }> => {
    const res = await api.client.get("/xbk/analysis/class-stats", { params });
    return res.data as { items: XbkClassStatItem[] };
  },

  getCapacityMatrix: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
  }): Promise<XbkCapacityMatrixResponse> => {
    const res = await api.client.get("/xbk/analysis/capacity-matrix", { params });
    return res.data as XbkCapacityMatrixResponse;
  },

  getStudentsWithoutSelection: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
    search_text?: string;
    page?: number;
    size?: number;
  }): Promise<{ total?: number; items: XbkStudentRow[] }> => {
    const res = await api.client.get(
      "/xbk/analysis/students-without-selection",
      { params },
    );
    return res.data as { total?: number; items: XbkStudentRow[] };
  },

  getStudentsWithEmptySelection: async (params: {
    year?: string;
    term?: string;
    grade?: string;
    class_name?: string;
    search_text?: string;
    page?: number;
    size?: number;
  }): Promise<{ total?: number; items: XbkStudentRow[] }> => {
    const res = await api.client.get(
      "/xbk/analysis/students-with-empty-selection",
      { params },
    );
    return res.data as { total?: number; items: XbkStudentRow[] };
  },
};
