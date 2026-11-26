import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockSetOption = vi.fn();
const mockResize = vi.fn();
const mockDispose = vi.fn();
const mockOn = vi.fn();

vi.mock("@/lib/echarts", () => ({
  echarts: {
    init: vi.fn(() => ({
      setOption: mockSetOption,
      resize: mockResize,
      dispose: mockDispose,
      on: mockOn,
    })),
  },
  readChartPalette: vi.fn(() => ({
    primary: "#0d9488",
    primarySoft: "rgba(13,148,136,0.15)",
    success: "#16a34a",
    warning: "#d97706",
    text: "#111827",
    textSecondary: "#6b7280",
    border: "#e5e7eb",
  })),
}));

const mockUpdateAdminQuestion = vi.fn();
const mockListAdminQuestions = vi.fn();
const mockGetAdminAnalytics = vi.fn();
const mockExportAdminAnalyticsExcel = vi.fn();
const mockDownloadAsset = vi.fn();

vi.mock("@/services/it/exam", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/it/exam")>();
  return {
    ...actual,
    itExamApi: {
      ...actual.itExamApi,
      updateAdminQuestion: (...args: unknown[]) => mockUpdateAdminQuestion(...args),
      listAdminQuestions: (...args: unknown[]) => mockListAdminQuestions(...args),
      getAdminAnalytics: (...args: unknown[]) => mockGetAdminAnalytics(...args),
      exportAdminAnalyticsExcel: (...args: unknown[]) => mockExportAdminAnalyticsExcel(...args),
      downloadAsset: (...args: unknown[]) => mockDownloadAsset(...args),
    },
  };
});

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

import StudentRecordsView, { formatTrendTooltipPlainText } from "./StudentRecordsView";
import OfficeUploadPanel from "./OfficeUploadPanel";
import AnalyticsTab, {
  RECORD_PAGE_SIZE,
  UNSET_STUDY_YEAR_TOKEN,
  encodeClassScopeKey,
  resolveAnalyticsScope,
} from "@/pages/Admin/ITTechnology/itExam/AnalyticsTab";
import QuestionBankTab from "@/pages/Admin/ITTechnology/itExam/QuestionBankTab";

describe("IT Exam frontend review fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders trend tooltip via plain text richText mode without raw HTML tags", () => {
    const title = '<img src=x onerror=alert(1)>2026套卷';
    const text = formatTrendTooltipPlainText(title, 88.5);
    expect(text).toBe(title + "\n得分率：88.5%");
    expect(text).not.toContain("<br/>");
    expect(text).not.toContain("<b>");

    render(
      <StudentRecordsView
        overview={null}
        records={{
          attempts: [
            {
              id: 1,
              mode: "mock_paper",
              title,
              earned_score: 88,
              total_score: 100,
              duration_seconds: 120,
              submitted_at: "2026-11-22T01:00:00Z",
              ai_summary: undefined,
            },
          ],
          wrong_book: [
            {
              question_id: 375,
              section_type: "operation",
              question_type: "op_python",
              title: "Python 编程填空：2023BB50（#375）",
              knowledge_tag: "9. Python 编程填空核心考点",
              wrong_count: 2,
              last_score: 0,
              max_score: 10,
              last_feedback: "",
              last_practiced_at: "2026-11-22T01:00:00Z",
            },
          ],
          module_mastery: [],
        }}
        loading={false}
        onStartWrongRetry={vi.fn()}
        onResolveWrongItem={vi.fn()}
        onReviewAttempt={vi.fn()}
        onPracticeModule={vi.fn()}
      />,
    );

    const trendOption = mockSetOption.mock.calls[0]?.[0];
    expect(trendOption?.tooltip?.renderMode).toBe("richText");
    const rendered = trendOption?.tooltip?.formatter?.([{ dataIndex: 0 }]);
    expect(rendered).toBe(title + "\n得分率：88%");
  });

  it("passes exact questionId and questionType when retrying a single wrong-book item", () => {
    const onRetry = vi.fn();
    render(
      <StudentRecordsView
        overview={null}
        records={{
          attempts: [],
          wrong_book: [
            {
              question_id: 375,
              section_type: "operation",
              question_type: "op_python",
              title: "Python 编程填空：2023BB50（#375）",
              knowledge_tag: "9. Python 编程填空核心考点",
              wrong_count: 1,
              last_score: 0,
              max_score: 10,
              last_feedback: "",
              last_practiced_at: "2026-11-22T01:00:00Z",
            },
          ],
          module_mastery: [],
        }}
        loading={false}
        onStartWrongRetry={onRetry}
        onResolveWrongItem={vi.fn()}
        onReviewAttempt={vi.fn()}
        onPracticeModule={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /重做/ }));
    expect(onRetry).toHaveBeenCalledWith({ questionId: 375, questionType: "op_python" });
  });

  it("disambiguates same-named classes across study years (including unset year) and requests server pagination in AnalyticsTab", async () => {
    expect(resolveAnalyticsScope("", encodeClassScopeKey("2025", "高一1班"))).toEqual({
      study_year: "2025",
      class_name: "高一1班",
    });
    expect(resolveAnalyticsScope("", encodeClassScopeKey("", "高一1班"))).toEqual({
      study_year: UNSET_STUDY_YEAR_TOKEN,
      class_name: "高一1班",
    });
    expect(resolveAnalyticsScope("2026", "")).toEqual({
      study_year: "2026",
      class_name: undefined,
    });

    mockGetAdminAnalytics.mockResolvedValue({
      summary: { total_submissions: 45, avg_score_percent: 80, max_score_percent: 90, pass_rate: 100 },
      total_records: 45,
      page: 1,
      page_size: RECORD_PAGE_SIZE,
      available_classes: [
        { study_year: "", class_name: "高一1班" },
        { study_year: "2025", class_name: "高一1班" },
        { study_year: "2026", class_name: "高一1班" },
      ],
      study_years: ["2026", "2025"],
      student_records: [
        {
          attempt_id: 101,
          user_id: 1,
          student_id: "S001",
          full_name: "张三",
          class_name: "高一1班",
          study_year: "",
          mode: "mock_random",
          title: "模拟考1",
          earned_score: 80,
          total_score: 100,
          score_percent: 80,
          duration_seconds: 1200,
          submitted_at: "2026-11-22T01:00:00Z",
        },
      ],
      top_wrong_questions: [],
      module_mastery: [],
      daily_trend: [],
    });

    render(<AnalyticsTab />);
    await waitFor(() =>
      expect(mockGetAdminAnalytics).toHaveBeenCalledWith({
        study_year: undefined,
        class_name: undefined,
        mode: undefined,
        page: 1,
        page_size: RECORD_PAGE_SIZE,
      }),
    );

    if (!HTMLElement.prototype.hasPointerCapture) {
      HTMLElement.prototype.hasPointerCapture = () => false;
    }
    if (!HTMLElement.prototype.scrollIntoView) {
      HTMLElement.prototype.scrollIntoView = () => {};
    }
    const classSelect = screen.getByRole("combobox", { name: "按班级筛选" });
    fireEvent.click(classSelect);
    fireEvent.click(await screen.findByRole("option", { name: "未设学年 · 高一1班" }));

    await waitFor(() =>
      expect(mockGetAdminAnalytics).toHaveBeenLastCalledWith({
        study_year: UNSET_STUDY_YEAR_TOKEN,
        class_name: "高一1班",
        mode: undefined,
        page: 1,
        page_size: RECORD_PAGE_SIZE,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /下一页/ }));
    await waitFor(() =>
      expect(mockGetAdminAnalytics).toHaveBeenLastCalledWith({
        study_year: UNSET_STUDY_YEAR_TOKEN,
        class_name: "高一1班",
        mode: undefined,
        page: 2,
        page_size: RECORD_PAGE_SIZE,
      }),
    );
  });

  it("forwards attemptId when downloading Office assets from OfficeUploadPanel", () => {
    render(
      <OfficeUploadPanel
        question={{
          id: 88,
          section_type: "operation",
          question_type: "op_access",
          title: "Access 题",
          difficulty: 2,
          score: 10,
          stem_md: "删除记录",
          blank_labels: [],
          has_asset: true,
          asset_filename: "图书.accdb",
          source_refs: [],
          appear_count: 1,
        }}
        attemptId={777}
        uploading={false}
        onUploadFile={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /下载 图书.accdb/ }));
    expect(mockDownloadAsset).toHaveBeenCalledWith(88, "图书.accdb", 777);
  });

  it("preserves Office grading_rubric_json baseline when editing question title in QuestionBankTab", async () => {
    const baselineRubric = {
      initial_sha256: "sha256-baseline-xyz",
      initial_sheets: ["Sheet1"],
      initial_snapshot: { rows_digest: "digest-1" },
      steps: [{ index: 1, score: 10, desc: "按成绩降序排序", checks: ["sort"] }],
    };
    mockListAdminQuestions.mockResolvedValue({
      total: 1,
      page: 1,
      size: 20,
      items: [
        {
          id: 501,
          section_type: "operation",
          question_type: "op_excel",
          title: "学生成绩统计表",
          knowledge_tag: "10. Excel 与 Access 操作高频考点",
          difficulty: 3,
          score: 10,
          stem_md: "按成绩降序排序",
          code_template: null,
          options_json: null,
          answer_json: { steps: baselineRubric.steps },
          grading_rubric_json: baselineRubric,
          analysis_md: "解析",
          source_refs: ["401-27"],
          appear_count: 1,
          asset_filename: "学生成绩统计表.xlsx",
          has_asset: true,
          is_active: true,
        },
      ],
    });
    mockUpdateAdminQuestion.mockResolvedValue({ deduplicated: false });

    render(<QuestionBankTab />);
    await waitFor(() => expect(screen.getByText("学生成绩统计表")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: /编辑/ }));
    const titleInput = screen.getByDisplayValue("学生成绩统计表");
    fireEvent.change(titleInput, { target: { value: "学生成绩统计表（修订）" } });
    fireEvent.click(screen.getByRole("button", { name: /保存母题/ }));

    await waitFor(() => expect(mockUpdateAdminQuestion).toHaveBeenCalledTimes(1));
    const [, sentPayload] = mockUpdateAdminQuestion.mock.calls[0];
    expect(sentPayload.title).toBe("学生成绩统计表（修订）");
    expect(sentPayload.difficulty).toBe(3);
    expect(sentPayload.grading_rubric_json).toEqual(baselineRubric);
  });
});
