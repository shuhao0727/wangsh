import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { itExamApi } from "./exam";

describe("itExamApi timeout policy", () => {
  let getSpy: ReturnType<typeof vi.spyOn>;
  let postSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    getSpy = vi.spyOn(api.client, "get");
    postSpy = vi.spyOn(api.client, "post");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses 60s timeout for large attempt detail, draw, active attempt, asset and export calls", async () => {
    const createObjectURL = vi.fn(() => "blob:test");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(window.URL, "createObjectURL", { value: createObjectURL, configurable: true });
    Object.defineProperty(window.URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true });

    const fakeDetail = { attempt_id: 7, items: [] };
    const fakeDraw = { attempt_id: 8, questions: [] };
    getSpy
      .mockResolvedValueOnce({ data: fakeDetail })
      .mockResolvedValueOnce({ data: fakeDetail })
      .mockResolvedValueOnce({ data: { attempt: fakeDraw } })
      .mockResolvedValueOnce({ data: new Blob(["ok"]) })
      .mockResolvedValueOnce({ data: new Blob(["xlsx"]) });
    postSpy.mockResolvedValueOnce({ data: fakeDraw });

    await itExamApi.getAdminAttemptDetail(7);
    expect(getSpy).toHaveBeenNthCalledWith(1, "/admin/it/exam/attempts/7", { timeout: 60_000 });

    await itExamApi.getAttemptDetail(7, { silent: false });
    expect(getSpy).toHaveBeenNthCalledWith(2, "/it/exam/attempts/7", {
      timeout: 60_000,
      silent: false,
    });

    await itExamApi.getActiveAttempt("mock_paper", 7);
    expect(getSpy).toHaveBeenNthCalledWith(3, "/it/exam/attempts/active", {
      params: { mode: "mock_paper", attempt_id: 7 },
      timeout: 60_000,
      silent: true,
    });

    await itExamApi.downloadAsset(12, "demo.xlsx", 7);
    expect(getSpy).toHaveBeenNthCalledWith(4, "/it/exam/questions/12/asset", {
      params: { attempt_id: 7 },
      responseType: "blob",
      timeout: 60_000,
    });

    await itExamApi.exportAdminAnalyticsExcel({ class_name: "高一(1)班" });
    expect(getSpy).toHaveBeenNthCalledWith(5, "/admin/it/exam/analytics/export", {
      params: { class_name: "高一(1)班" },
      responseType: "blob",
      timeout: 60_000,
    });

    await itExamApi.draw({ mode: "mock_paper", paper_code: "513-26" });
    expect(postSpy).toHaveBeenNthCalledWith(
      1,
      "/it/exam/draw",
      { mode: "mock_paper", paper_code: "513-26" },
      { timeout: 60_000 },
    );
  });

  it("uses 120s timeout for grading and office upload endpoints", async () => {
    postSpy
      .mockResolvedValueOnce({ data: { earned_score: 2 } })
      .mockResolvedValueOnce({ data: { earned_score: 10 } })
      .mockResolvedValueOnce({ data: { attempt_id: 7, earned_score: 88 } });

    await itExamApi.checkQuestion(101, "A", 7);
    expect(postSpy).toHaveBeenNthCalledWith(
      1,
      "/it/exam/questions/101/check",
      { question_id: 101, answer: "A" },
      { params: { attempt_id: 7 }, timeout: 120_000 },
    );

    const file = new File(["dummy"], "demo.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    await itExamApi.uploadGradeOffice(102, file, 7);
    expect(postSpy).toHaveBeenNthCalledWith(
      2,
      "/it/exam/questions/102/upload-grade",
      expect.any(FormData),
      { headers: { "Content-Type": "multipart/form-data" }, timeout: 120_000 },
    );

    await itExamApi.submitAttempt(7, { duration_seconds: 600, answers: { "101": "A" } });
    expect(postSpy).toHaveBeenNthCalledWith(
      3,
      "/it/exam/attempts/7/submit",
      { duration_seconds: 600, answers: { "101": "A" } },
      { timeout: 120_000 },
    );
  });
});
